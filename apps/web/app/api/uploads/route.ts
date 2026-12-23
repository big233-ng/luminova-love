import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, stat, statfs, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { NextResponse, type NextRequest } from 'next/server';
import { signUploadFile, verifyUploadToken } from '@/lib/upload-signing';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const MB = 1024 * 1024;
const GB = 1024 * MB;

type UploadKind = 'image' | 'audio' | 'snap' | 'video' | 'library';

const LIBRARY_VIDEO_EXT = [
  'mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', 'mpg', 'mpeg', 'ts', 'wmv', 'flv', '3gp', 'ogv',
];
const LIBRARY_AUDIO_EXT = ['mp3', 'm4a', 'wav', 'flac', 'aac', 'opus', 'ogg', 'weba'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif'];

interface KindConfig {
  label: string;
  maxBytes: number;
  maxPerWindow: number;
  windowMs: number;
  /** Allowed stored extensions (including `enc` for encrypted envelopes). */
  extensions: Set<string>;
  /** Whether client-side encrypted envelopes are accepted for this kind. */
  allowEncrypted: boolean;
}

const KINDS: Record<UploadKind, KindConfig> = {
  image: {
    label: 'photo',
    maxBytes: 15 * MB,
    maxPerWindow: 30,
    windowMs: 10 * 60_000,
    extensions: new Set([...IMAGE_EXT, 'enc']),
    allowEncrypted: true,
  },
  audio: {
    label: 'voice note',
    maxBytes: 25 * MB,
    maxPerWindow: 30,
    windowMs: 10 * 60_000,
    extensions: new Set([...LIBRARY_AUDIO_EXT, 'webm', 'enc']),
    allowEncrypted: true,
  },
  snap: {
    label: 'snap',
    maxBytes: 100 * MB,
    maxPerWindow: 40,
    windowMs: 10 * 60_000,
    extensions: new Set([...IMAGE_EXT, 'mp4', 'webm', 'mov', 'enc']),
    allowEncrypted: true,
  },
  video: {
    label: 'video',
    maxBytes: 100 * MB,
    maxPerWindow: 30,
    windowMs: 10 * 60_000,
    extensions: new Set(['mp4', 'webm', 'mov', 'enc']),
    allowEncrypted: true,
  },
  library: {
    label: 'library file',
    maxBytes: 4 * GB,
    maxPerWindow: 6,
    windowMs: 60 * 60_000,
    extensions: new Set([...LIBRARY_VIDEO_EXT, ...LIBRARY_AUDIO_EXT]),
    allowEncrypted: false,
  },
};

/** Daily storage budget per room so one member cannot fill the shared disk. */
const DAILY_ROOM_BYTES = 4 * GB;
/** Keep at least this much free disk for the database / deploy runtime. */
const MIN_FREE_DISK_BYTES = 250 * MB;

class UploadError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

// ------------------------------------------------------------- rate limits --
// Single Node process (Render starter, Next start) — lightweight in-memory
// sliding windows are enough to stop anonymous / runaway uploads.
const rateBuckets = new Map<string, number[]>();
const dailyUsage = new Map<string, { day: string; bytes: number }>();

function prune(map: Map<string, unknown>, max: number): void {
  while (map.size > max) {
    const first = map.keys().next().value;
    if (first === undefined) break;
    map.delete(first);
  }
}

function checkRate(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(key) ?? []).filter((time) => now - time < windowMs);
  if (hits.length >= limit) {
    rateBuckets.set(key, hits);
    return false;
  }
  hits.push(now);
  rateBuckets.delete(key);
  rateBuckets.set(key, hits);
  prune(rateBuckets, 5000);
  return true;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function remainingDailyBytes(roomId: string): number {
  const entry = dailyUsage.get(roomId);
  if (!entry || entry.day !== today()) return DAILY_ROOM_BYTES;
  return Math.max(0, DAILY_ROOM_BYTES - entry.bytes);
}

function recordDailyBytes(roomId: string, bytes: number): void {
  const day = today();
  const entry = dailyUsage.get(roomId);
  const next = entry && entry.day === day ? entry.bytes + bytes : bytes;
  dailyUsage.set(roomId, { day, bytes: next });
  prune(dailyUsage, 2000);
}

// -------------------------------------------------------------- file types --
const CONTAINERS_BY_EXT: Record<string, string[]> = {
  jpg: ['jpeg'],
  jpeg: ['jpeg'],
  png: ['png'],
  webp: ['webp'],
  gif: ['gif'],
  mp4: ['mp4'],
  m4v: ['mp4'],
  mov: ['mp4'],
  '3gp': ['mp4'],
  webm: ['ebml'],
  mkv: ['ebml'],
  weba: ['ebml', 'ogg'],
  ogg: ['ogg'],
  ogv: ['ogg'],
  opus: ['ogg', 'ebml'],
  mp3: ['mp3'],
  m4a: ['mp4'],
  wav: ['wav'],
  flac: ['flac'],
  aac: ['aac', 'mp3'],
  ts: ['mpegts'],
  mpg: ['mpeg', 'mp4'],
  mpeg: ['mpeg', 'mp4'],
  avi: ['avi'],
  wmv: ['asf'],
  flv: ['flv'],
  enc: ['enc'],
};

const ENCRYPTED_HEADER_MIME = /^(image|video|audio)\/[\w.+-]+$/i;

function detectContainer(head: Buffer): string | null {
  if (head.length >= 7 && head.subarray(0, 7).toString('latin1') === 'LNVENC1') return 'enc';
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'png';
  if (head.length >= 6) {
    const sig = head.subarray(0, 6).toString('latin1');
    if (sig === 'GIF87a' || sig === 'GIF89a') return 'gif';
  }
  if (head.length >= 12) {
    const riff = head.subarray(0, 4).toString('latin1');
    if (riff === 'RIFF') {
      const kind = head.subarray(8, 12).toString('latin1');
      if (kind === 'WEBP') return 'webp';
      if (kind === 'WAVE') return 'wav';
      if (kind === 'AVI ') return 'avi';
    }
  }
  if (head.length >= 12 && head.subarray(4, 8).toString('latin1') === 'ftyp') return 'mp4';
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'ebml';
  if (head.length >= 4 && head.subarray(0, 4).toString('latin1') === 'OggS') return 'ogg';
  if (head.length >= 4 && head.subarray(0, 4).toString('latin1') === 'fLaC') return 'flac';
  if (head.length >= 3 && head.subarray(0, 3).toString('latin1') === 'ID3') return 'mp3';
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0) {
    // Frame sync: ADTS AAC has layer bits 00, MPEG audio has a real layer.
    const layer = (head[1] >> 1) & 0x03;
    return layer === 0 ? 'aac' : 'mp3';
  }
  if (head.length >= 4 && head[0] === 0x46 && head[1] === 0x4c && head[2] === 0x56 && head[3] === 0x01) return 'flv';
  if (head.length >= 4 && head[0] === 0x30 && head[1] === 0x26 && head[2] === 0xb2 && head[3] === 0x75) return 'asf';
  if (head.length >= 4 && head[0] === 0 && head[1] === 0 && head[2] === 1 && (head[3] === 0xba || head[3] === 0xb3)) {
    return 'mpeg';
  }
  if (head.length >= 1 && head[0] === 0x47) return 'mpegts';
  return null;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/x-msvideo': 'avi',
  'video/mpeg': 'mpeg',
  'video/mp2t': 'ts',
  'video/x-ms-wmv': 'wmv',
  'video/x-flv': 'flv',
  'video/3gpp': '3gp',
  'video/ogg': 'ogv',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
  'audio/aac': 'aac',
  'audio/opus': 'opus',
  'audio/ogg': 'ogg',
  'audio/webm': 'weba',
};

function safeDecode(value: string | null): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolveExtension(rawName: string, contentType: string, cfg: KindConfig): string {
  const fromName = rawName.includes('.') ? rawName.split('.').pop()?.toLowerCase() ?? '' : '';
  if (cfg.extensions.has(fromName)) return fromName;
  const type = (contentType || '').split(';')[0].trim().toLowerCase();
  const fromType = MIME_TO_EXT[type];
  if (fromType && cfg.extensions.has(fromType)) return fromType;
  return '';
}

async function uploadsDir(): Promise<string> {
  const candidates = [
    process.env.UPLOAD_DIR,
    path.join(process.cwd(), 'data', 'uploads'),
    path.join(tmpdir(), 'luminova-uploads'),
  ].filter((value): value is string => Boolean(value));

  for (const dir of candidates) {
    try {
      await mkdir(dir, { recursive: true });
      return dir;
    } catch {
      // Try the next location (e.g. read-only deployment filesystem).
    }
  }
  throw new Error('No writable upload directory is available on the server.');
}

async function hasFreeSpace(dir: string, needed: number): Promise<boolean> {
  try {
    const fsInfo = await statfs(dir);
    const available = Number(fsInfo.bavail) * Number(fsInfo.bsize);
    return available > needed + MIN_FREE_DISK_BYTES;
  } catch {
    // statfs is unavailable on some older kernels — don't block uploads.
    return true;
  }
}

/**
 * Streams the request body to disk while enforcing the per-kind byte limit
 * and validating the first bytes against the declared file type (magic
 * numbers), so a renamed executable/HTML page can never be stored or served
 * as media.
 */
function createGuard(cfg: KindConfig, ext: string, limit: number, encrypted: boolean) {
  let head = Buffer.alloc(0);
  let validated = false;
  let size = 0;

  const validateHead = (final: boolean) => {
    if (validated) return;
    const container = detectContainer(head);
    const allowed = CONTAINERS_BY_EXT[ext] ?? [];
    const laterBytesMayHelp = !final && (head.length < 16 || (container === 'enc' && head.length < 8 + (head[7] ?? 0)));
    if (!container) {
      if (laterBytesMayHelp) return;
      throw new UploadError(`That ${cfg.label} doesn't look like a valid media file.`);
    }
    if (!allowed.includes(container)) {
      throw new UploadError(`That file type doesn't match a ${ext.toUpperCase()} ${cfg.label}.`);
    }
    if (ext === 'enc') {
      if (!encrypted || !cfg.allowEncrypted) {
        throw new UploadError(`This upload kind does not accept encrypted files.`);
      }
      if (head.length < 8) {
        if (!final) return;
        throw new UploadError('The encrypted photo is incomplete.');
      }
      const mimeLen = head[7];
      if (mimeLen < 3 || mimeLen > 120) throw new UploadError('The encrypted media header is invalid.');
      if (head.length < 8 + mimeLen) {
        if (!final) return;
        throw new UploadError('The encrypted media header is incomplete.');
      }
      const mime = head.subarray(8, 8 + mimeLen).toString('latin1');
      if (!ENCRYPTED_HEADER_MIME.test(mime)) throw new UploadError('The encrypted media header is invalid.');
    } else if (encrypted) {
      throw new UploadError('Encrypted uploads must use the .enc envelope.');
    }
    validated = true;
  };

  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      try {
        size += chunk.length;
        if (size > limit) {
          const mb = Math.round(limit / MB);
          const text = limit >= GB ? `${(limit / GB).toFixed(0)} GB` : `${mb} MB`;
          callback(new UploadError(`That ${cfg.label} is too large (max ${text}).`, 413));
          return;
        }
        if (!validated) {
          const room = 8 + 120 - head.length;
          if (room > 0) head = Buffer.concat([head, chunk.subarray(0, room)]);
          validateHead(false);
        }
        callback(null, chunk);
      } catch (error) {
        callback(error instanceof Error ? error : new Error('Invalid upload.'));
      }
    },
    flush(callback) {
      try {
        validateHead(true);
        if (size <= 0) throw new UploadError('The upload was empty.');
        callback();
      } catch (error) {
        callback(error instanceof Error ? error : new Error('Invalid upload.'));
      }
    },
  });
}

export async function POST(request: NextRequest) {
  let partial: string | null = null;
  try {
    // 1. Authorization: only a room member with a valid, unexpired token.
    const header = request.headers.get('authorization') ?? '';
    const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
    const claims = verifyUploadToken(token);
    if (!claims) {
      return NextResponse.json(
        { ok: false, error: 'Upload not authorized. Reopen the room and try again.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    // 2. Declared kind, encryption flag and file name.
    const kindRaw = (request.headers.get('x-upload-kind') ?? 'image').toLowerCase() as UploadKind;
    const cfg = KINDS[kindRaw];
    if (!cfg) {
      return NextResponse.json({ ok: false, error: 'Unknown upload type.' }, { status: 400 });
    }
    const encrypted = request.headers.get('x-content-encrypted') === '1';
    if (encrypted && !cfg.allowEncrypted) {
      return NextResponse.json({ ok: false, error: 'Encrypted uploads are not supported for this file.' }, { status: 400 });
    }
    const contentType = request.headers.get('content-type') ?? '';
    const rawName = safeDecode(request.headers.get('x-file-name') ?? '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .trim()
      .slice(0, 180);
    const ext = encrypted ? 'enc' : resolveExtension(rawName, contentType, cfg);
    if (!ext) {
      return NextResponse.json(
        { ok: false, error: `That file type is not allowed as a ${cfg.label}.` },
        { status: 400 },
      );
    }
    if (!cfg.extensions.has(ext)) {
      return NextResponse.json({ ok: false, error: `That file type is not allowed as a ${cfg.label}.` }, { status: 400 });
    }
    const displayName = rawName || `${kindRaw}.${ext}`;

    // 3. Size + quota checks before touching the disk.
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > cfg.maxBytes) {
      const limitText = cfg.maxBytes >= GB ? `${(cfg.maxBytes / GB).toFixed(0)} GB` : `${Math.round(cfg.maxBytes / MB)} MB`;
      return NextResponse.json(
        { ok: false, error: `That ${cfg.label} is too large (max ${limitText}).` },
        { status: 413 },
      );
    }
    if (Number.isFinite(declared) && declared > remainingDailyBytes(claims.roomId)) {
      return NextResponse.json(
        { ok: false, error: 'Your room reached its daily upload limit. Try again tomorrow.' },
        { status: 429 },
      );
    }
    if (!checkRate(`${claims.userId}:${kindRaw}`, cfg.maxPerWindow, cfg.windowMs)) {
      return NextResponse.json(
        { ok: false, error: 'Too many uploads in a short time. Wait a moment and try again.' },
        { status: 429 },
      );
    }
    if (!request.body) {
      return NextResponse.json({ ok: false, error: 'No file was received.' }, { status: 400 });
    }

    const dir = await uploadsDir();
    if (Number.isFinite(declared) && declared > 0 && !(await hasFreeSpace(dir, declared))) {
      return NextResponse.json(
        { ok: false, error: 'The shared storage is almost full. Try a smaller file or clear old uploads.' },
        { status: 507 },
      );
    }

    // 4. Stream to a `.part` file, validate magic bytes along the way, then rename.
    const id = randomBytes(12).toString('hex');
    const filename = `${id}.${ext}`;
    const target = path.join(dir, filename);
    partial = `${target}.part`;
    const nodeStream = Readable.fromWeb(request.body as Parameters<typeof Readable.fromWeb>[0]);
    const guard = createGuard(cfg, ext, cfg.maxBytes, encrypted);
    await pipeline(nodeStream, guard, createWriteStream(partial));
    await rename(partial, target);
    partial = null;

    const info = await stat(target);
    if (!info.size) {
      await unlink(target).catch(() => undefined);
      return NextResponse.json({ ok: false, error: 'The upload was empty.' }, { status: 400 });
    }
    recordDailyBytes(claims.roomId, info.size);

    const signature = signUploadFile(filename);
    const origin = request.nextUrl.origin;
    return NextResponse.json({
      ok: true,
      url: `/api/uploads/${filename}?s=${signature}`,
      absoluteUrl: `${origin}/api/uploads/${filename}?s=${signature}`,
      filename: displayName,
      size: info.size,
      encrypted,
      contentType: encrypted ? 'application/octet-stream' : contentType || undefined,
    });
  } catch (error) {
    if (partial) await unlink(partial).catch(() => undefined);
    if (error instanceof UploadError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    console.error('[uploads:post] Error:', error);
    return NextResponse.json(
      { ok: false, error: 'The upload could not be saved on the server. Try again, or paste a link instead.' },
      { status: 500 },
    );
  }
}

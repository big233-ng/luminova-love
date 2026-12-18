import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const ALLOWED_EXT = new Set([
  'mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', 'mpg', 'mpeg', 'ts', 'wmv', 'flv', '3gp', 'ogv', 'ogg',
  'mp3', 'm4a', 'wav', 'flac', 'aac', 'opus', 'weba',
  // Chat media (photo / GIF messages).
  'jpg', 'jpeg', 'png', 'webp', 'gif',
]);

const MAX_BYTES = 4 * 1024 * 1024 * 1024; // 4 GB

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

function extFor(file: File): string {
  const fromName = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() ?? '' : '';
  if (ALLOWED_EXT.has(fromName)) return fromName;
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/')) {
    if (type.includes('png')) return 'png';
    if (type.includes('webp')) return 'webp';
    if (type.includes('gif')) return 'gif';
    return 'jpg';
  }
  if (type.startsWith('audio/')) {
    if (type.includes('mpeg')) return 'mp3';
    if (type.includes('mp4') || type.includes('m4a')) return 'm4a';
    if (type.includes('webm')) return 'weba';
    if (type.includes('wav')) return 'wav';
    if (type.includes('ogg')) return 'ogg';
    if (type.includes('flac')) return 'flac';
    return 'mp3';
  }
  if (type.includes('webm')) return 'webm';
  if (type.includes('quicktime')) return 'mov';
  if (type.includes('matroska')) return 'mkv';
  return 'mp4';
}

/**
 * Streams a movie / episode / song uploaded from the couple's device (Android
 * Downloads, Files, camera roll, desktop) straight to disk on the shared
 * server so both partners can play the exact same file in sync.
 */
export async function POST(request: NextRequest) {
  try {
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      return NextResponse.json({ ok: false, error: 'That file is too large for the shared library (4 GB max).' }, { status: 413 });
    }
    if (!request.body) {
      return NextResponse.json({ ok: false, error: 'No file was received.' }, { status: 400 });
    }

    const rawName = decodeURIComponent(request.headers.get('x-file-name') ?? 'video.mp4')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 180) || 'video.mp4';
    const ext = ALLOWED_EXT.has(rawName.split('.').pop()?.toLowerCase() ?? '')
      ? (rawName.split('.').pop() as string).toLowerCase()
      : extFor({ name: rawName, type: request.headers.get('content-type') ?? '' } as unknown as File);

    const dir = await uploadsDir();
    const id = randomBytes(12).toString('hex');
    const filename = `${id}.${ext}`;
    const target = path.join(dir, filename);
    const partial = `${target}.part`;

    const nodeStream = Readable.fromWeb(request.body as Parameters<typeof Readable.fromWeb>[0]);
    let size = 0;
    let tooBig = false;
    nodeStream.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BYTES) tooBig = true;
    });

    await pipeline(nodeStream, createWriteStream(partial));

    if (tooBig) {
      const { unlink } = await import('node:fs/promises');
      await unlink(partial).catch(() => undefined);
      return NextResponse.json({ ok: false, error: 'That file is too large for the shared library (4 GB max).' }, { status: 413 });
    }

    const { rename } = await import('node:fs/promises');
    await rename(partial, target);
    const info = await stat(target);
    if (!info.size) {
      const { unlink } = await import('node:fs/promises');
      await unlink(target).catch(() => undefined);
      return NextResponse.json({ ok: false, error: 'The upload was empty.' }, { status: 400 });
    }

    const origin = request.nextUrl.origin;
    return NextResponse.json({
      ok: true,
      url: `/api/uploads/${filename}`,
      absoluteUrl: `${origin}/api/uploads/${filename}`,
      filename: rawName,
      size: info.size,
      contentType: request.headers.get('content-type') ?? undefined,
    });
  } catch (error) {
    console.error('[uploads:post] Error:', error);
    return NextResponse.json(
      { ok: false, error: 'The upload could not be saved on the server. Try again, or paste a link instead.' },
      { status: 500 },
    );
  }
}

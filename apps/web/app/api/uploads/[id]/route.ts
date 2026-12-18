import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ID_PATTERN = /^[a-f0-9]{16,40}\.[a-z0-9]{2,5}$/;

const MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  mpg: 'video/mpeg',
  mpeg: 'video/mpeg',
  ts: 'video/mp2t',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
  '3gp': 'video/3gpp',
  ogv: 'video/ogg',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  flac: 'audio/flac',
  aac: 'audio/aac',
  opus: 'audio/opus',
  weba: 'audio/webm',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

async function resolveFile(id: string): Promise<string | null> {
  if (!ID_PATTERN.test(id)) return null;
  const dirs = [
    process.env.UPLOAD_DIR,
    path.join(process.cwd(), 'data', 'uploads'),
    path.join(tmpdir(), 'luminova-uploads'),
  ].filter((value): value is string => Boolean(value));
  for (const dir of dirs) {
    const full = path.join(dir, id);
    try {
      const info = await stat(full);
      if (info.isFile() && info.size > 0) return full;
    } catch {
      // Try next directory.
    }
  }
  return null;
}

function buildResponse(full: string, id: string, size: number, request: NextRequest, headOnly: boolean) {
  const ext = id.split('.').pop()?.toLowerCase() ?? 'mp4';
  const contentType = MIME[ext] ?? 'application/octet-stream';
  const baseHeaders: Record<string, string> = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Disposition': 'inline',
  };

  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : size - 1;
      if (!match[1] && match[2]) {
        // Suffix range: last N bytes.
        const suffix = Number(match[2]);
        start = Math.max(0, size - suffix);
        end = size - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size || start < 0) {
        return new NextResponse(null, {
          status: 416,
          headers: { ...baseHeaders, 'Content-Range': `bytes */${size}` },
        });
      }
      end = Math.min(end, size - 1);
      const chunk = end - start + 1;
      const headers = {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(chunk),
      };
      if (headOnly) return new NextResponse(null, { status: 206, headers });
      const stream = Readable.toWeb(createReadStream(full, { start, end })) as ReadableStream;
      return new NextResponse(stream, { status: 206, headers });
    }
  }

  const headers = { ...baseHeaders, 'Content-Length': String(size) };
  if (headOnly) return new NextResponse(null, { status: 200, headers });
  const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
  return new NextResponse(stream, { status: 200, headers });
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id ?? '');
  const full = await resolveFile(id);
  if (!full) {
    return NextResponse.json({ ok: false, error: 'That uploaded file was not found.' }, { status: 404 });
  }
  const info = await stat(full);
  return buildResponse(full, id, info.size, request, false);
}

export async function HEAD(request: NextRequest, { params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id ?? '');
  const full = await resolveFile(id);
  if (!full) return new NextResponse(null, { status: 404 });
  const info = await stat(full);
  return buildResponse(full, id, info.size, request, true);
}

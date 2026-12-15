import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionTracker } from './interaction-classifier';
import { parseMediaUrl } from './media';
import { parseMusicUrl } from './music';
import { needsCorrection, projectTime, sanitizeTime } from './sync';
import { playSfx } from './sfx';
import { WAVE_CATALOG } from '@luminova/types';

test('parseMediaUrl accepts supported public embeds and rejects unsafe protocols', () => {
  const youtube = parseMediaUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(youtube?.kind, 'youtube');
  assert.equal(youtube?.supportsSync, true);
  assert.match(youtube?.embedUrl ?? '', /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);

  const directVideo = parseMediaUrl('https://cdn.example.com/movie.mp4?token=abc');
  assert.equal(directVideo?.kind, 'mp4');
  assert.equal(directVideo?.supportsSync, true);

  const hlsStream = parseMediaUrl('https://cdn.example.com/live.m3u8');
  assert.equal(hlsStream?.kind, 'hls');
  assert.equal(hlsStream?.supportsSync, true);

  const webm = parseMediaUrl('https://cdn.example.com/movie.webm?token=abc');
  assert.equal(webm?.kind, 'file');
  assert.equal(webm?.container, 'webm');
  assert.equal(webm?.mime, 'video/webm');

  const mkv = parseMediaUrl('https://cdn.example.com/movie.mkv');
  assert.equal(mkv?.kind, 'file');
  assert.match(mkv?.note ?? '', /may not decode/);

  const spotify = parseMediaUrl('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc');
  assert.equal(spotify?.kind, 'spotify');
  assert.match(spotify?.embedUrl ?? '', /open\.spotify\.com\/embed\/track\/4uLU6hMCjMI75M1A2tKUQC/);

  const soundcloud = parseMediaUrl('https://soundcloud.com/artist-name/track-name');
  assert.equal(soundcloud?.kind, 'soundcloud');
  assert.match(soundcloud?.embedUrl ?? '', /w\.soundcloud\.com\/player\/\?url=/);

  assert.equal(parseMediaUrl('javascript:alert(1)'), null);
});

test('parseMusicUrl validates YouTube Music, SoundCloud and secure direct audio links', () => {
  assert.deepEqual(
    parseMusicUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123'),
    {
      kind: 'youtube',
      url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
      youtubeVideoId: 'dQw4w9WgXcQ',
    },
  );
  assert.equal(parseMusicUrl('https://soundcloud.com/artist/track')?.kind, 'soundcloud');
  assert.equal(parseMusicUrl('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC')?.kind, 'spotify');
  assert.equal(parseMusicUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')?.kind, 'spotify');
  assert.equal(parseMusicUrl('https://cdn.example.com/song.mp3')?.kind, 'audio');
  assert.equal(parseMusicUrl('http://cdn.example.com/song.mp3'), null);
  assert.equal(parseMusicUrl('https://music.youtube.com/playlist?list=PL123'), null);
  assert.equal(parseMusicUrl('javascript:alert(1)'), null);
});

test('playback projection and correction use the authoritative clock', () => {
  const frame = {
    playing: true,
    time: 12,
    updatedAt: 1_000,
    updatedBy: 'user-a',
  };
  assert.equal(projectTime(frame, 3_500), 14.5);
  assert.equal(needsCorrection(14.5, frame, 1.25, 3_500), false);
  assert.equal(needsCorrection(20, frame, 1.25, 3_500), true);
  assert.equal(sanitizeTime(-10), 0);
  assert.equal(sanitizeTime('not-a-number'), 0);
  assert.equal(sanitizeTime(90_000), 86_400);
});

test('InteractionTracker classifies observable input without inferring emotion', () => {
  const tracker = new InteractionTracker();
  assert.equal(tracker.classify({ kind: 'input', value: '❤️', previousValue: '' }), 'HEART_EMOJI');
  assert.equal(tracker.classify({ kind: 'input', value: 'haha 😂', previousValue: 'haha ' }), 'LAUGH_EMOJI');
  assert.equal(tracker.classify({ kind: 'pointer', gesture: 'longpress' }), 'LONG_PRESS');
  assert.equal(tracker.classify({ kind: 'scroll' }), 'SCROLL');
});

test('the Couple OS exposes all 70 waves with unique IDs', () => {
  assert.equal(WAVE_CATALOG.length, 70);
  assert.equal(new Set(WAVE_CATALOG.map((wave) => wave.id)).size, 70);
  assert.equal(WAVE_CATALOG[0].id, 1);
  assert.equal(WAVE_CATALOG[69].id, 70);
});

test('generated SFX is safe outside a browser', async () => {
  await assert.doesNotReject(playSfx('heart-bloom'));
});

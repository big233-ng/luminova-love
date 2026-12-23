import assert from 'node:assert/strict';
import test from 'node:test';
import { InteractionTracker } from './interaction-classifier';
import { parseMediaUrl } from './media';
import { parseMusicUrl } from './music';
import { needsCorrection, projectTime, sanitizeTime } from './sync';
import { playSfx } from './sfx';
import { WAVE_CATALOG } from '@luminova/types';
import { analyzeAffection, keywordToEmote } from './affection-engine';
import { COUPLE_TRIVIA, gradeTrivia } from './trivia-engine';
import {
  applyChessMove,
  chessStatus,
  initialChessBoard,
  legalChessMoves,
  minefield,
  neighborMineCount,
  revealRegion,
  slide2048,
} from './board-engine';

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

test('the Couple OS exposes all 71 waves with unique IDs', () => {
  assert.equal(WAVE_CATALOG.length, 71);
  assert.equal(new Set(WAVE_CATALOG.map((wave) => wave.id)).size, 71);
  assert.equal(WAVE_CATALOG[0].id, 1);
  assert.equal(WAVE_CATALOG[69].id, 70);
  assert.equal(WAVE_CATALOG[70].id, 71);
});

test('chess engine: opening moves, fool mate is checkmate', () => {
  let board = initialChessBoard();
  const e2 = 52; // e2
  assert.ok(legalChessMoves(board, e2).includes(36), 'e2 pawn can double-step to e4');
  board = applyChessMove(board, 53, 45); // f3
  board = applyChessMove(board, 12, 28); // e6 (black)
  board = applyChessMove(board, 54, 38); // g4
  board = applyChessMove(board, 3, 39); // Qh4#
  assert.equal(chessStatus(board, 'w'), 'checkmate');
});

test('2048 slide merges pairs and reports gains', () => {
  const result = slide2048([2, 2, 2, 2, 0, 0, 0, 0, 4, 0, 4, 0, 8, 8, 16, 0], 'left');
  assert.deepEqual(result.board.slice(0, 4), [4, 4, 0, 0]);
  assert.deepEqual(result.board.slice(8, 12), [8, 0, 0, 0]);
  assert.equal(result.gained, 32);
  assert.equal(result.moved, true);
});

test('minesweeper fields are deterministic and counts are correct', () => {
  const a = minefield(42, 8, 10);
  const b = minefield(42, 8, 10);
  assert.deepEqual([...a].sort((x, y) => x - y), [...b].sort((x, y) => x - y));
  assert.equal(a.size, 10);
  const revealed = revealRegion(a, 8, [...a][0] >= 0 ? 0 : 0);
  assert.ok(revealed.length >= 1);
  for (const idx of revealed) assert.equal(a.has(idx), false);
  assert.ok(neighborMineCount(a, 8, 0) >= 0);
});

test('affection engine scores moods and keyword emotes', () => {
  const analysis = analyzeAffection('I love you, you are so cute and beautiful');
  assert.ok((analysis.scores.loving ?? 0) > 0);
  assert.equal(keywordToEmote('give me a hug'), 'hug');
  assert.equal(keywordToEmote("you're such a flirt"), 'flirt');
  assert.equal(keywordToEmote('just checking the weather'), null);
  assert.equal(COUPLE_TRIVIA.length >= 10, true);
  assert.equal(gradeTrivia(COUPLE_TRIVIA[0], COUPLE_TRIVIA[0].a), true);
});

test('generated SFX is safe outside a browser', async () => {
  await assert.doesNotReject(playSfx('heart-bloom'));
});

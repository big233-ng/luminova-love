/**
 * Pure board-game engines: chess, 2048 sliding tiles, and minesweeper fields.
 * All functions are deterministic and side-effect free so web/mobile/server
 * can share identical rules. Chess covers full piece movement with check,
 * checkmate and stalemate detection (pawn promotion auto-queens; castling
 * and en-passant are intentionally omitted for couples-play simplicity).
 */

export type ChessColor = 'w' | 'b';
/** Board is 64 cells, row 0 = rank 8. Codes look like 'wP', 'bK', 'wQ' (colour + piece). */
export type ChessBoard = Array<string | null>;
export type ChessStatus = 'playing' | 'check' | 'checkmate' | 'stalemate';

const KNIGHT_DELTAS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_DELTAS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SLIDER_DIRS: Record<string, Array<[number, number]>> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
};

const xy = (idx: number): [number, number] => [idx % 8, Math.floor(idx / 8)];
const idxOf = (x: number, y: number): number => y * 8 + x;
const inBoard = (x: number, y: number): boolean => x >= 0 && x < 8 && y >= 0 && y < 8;
const colorOf = (code: string | null): ChessColor | null => (code ? (code[0] as ChessColor) : null);
const typeOf = (code: string | null): string => (code ? code[1] : '');

export function initialChessBoard(): ChessBoard {
  const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  const board: ChessBoard = Array(64).fill(null);
  back.forEach((t, x) => {
    board[idxOf(x, 0)] = `b${t}`;
    board[idxOf(x, 1)] = 'bP';
    board[idxOf(x, 6)] = 'wP';
    board[idxOf(x, 7)] = `w${t}`;
  });
  return board;
}

export function isSquareAttacked(board: ChessBoard, target: number, byColor: ChessColor): boolean {
  const [tx, ty] = xy(target);
  // Pawns: a white pawn attacks upward (dy=-1), so it sits one row below the target.
  const pawnRow = byColor === 'w' ? ty + 1 : ty - 1;
  for (const dx of [-1, 1]) {
    if (inBoard(tx + dx, pawnRow) && board[idxOf(tx + dx, pawnRow)] === `${byColor}P`) return true;
  }
  for (const [dx, dy] of KNIGHT_DELTAS) {
    if (inBoard(tx + dx, ty + dy) && board[idxOf(tx + dx, ty + dy)] === `${byColor}N`) return true;
  }
  for (const [dx, dy] of KING_DELTAS) {
    if (inBoard(tx + dx, ty + dy) && board[idxOf(tx + dx, ty + dy)] === `${byColor}K`) return true;
  }
  const rays: Array<[number, number, string]> = [
    ...SLIDER_DIRS.b.map(([dx, dy]) => [dx, dy, 'B'] as [number, number, string]),
    ...SLIDER_DIRS.r.map(([dx, dy]) => [dx, dy, 'R'] as [number, number, string]),
  ];
  for (const [dx, dy, slider] of rays) {
    let x = tx + dx;
    let y = ty + dy;
    while (inBoard(x, y)) {
      const code = board[idxOf(x, y)];
      if (code) {
        if (colorOf(code) === byColor && (typeOf(code) === slider || typeOf(code) === 'Q')) return true;
        break;
      }
      x += dx;
      y += dy;
    }
  }
  return false;
}

function pseudoMoves(board: ChessBoard, from: number): number[] {
  const code = board[from];
  if (!code) return [];
  const color = colorOf(code) as ChessColor;
  const type = typeOf(code);
  const [x, y] = xy(from);
  const moves: number[] = [];
  const targetOk = (nx: number, ny: number) => {
    if (!inBoard(nx, ny)) return false;
    const occ = board[idxOf(nx, ny)];
    return !occ || colorOf(occ) !== color;
  };
  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (inBoard(x, y + dir) && !board[idxOf(x, y + dir)]) {
      moves.push(idxOf(x, y + dir));
      if (y === startRow && !board[idxOf(x, y + dir * 2)]) moves.push(idxOf(x, y + dir * 2));
    }
    for (const dx of [-1, 1]) {
      if (inBoard(x + dx, y + dir)) {
        const occ = board[idxOf(x + dx, y + dir)];
        if (occ && colorOf(occ) !== color) moves.push(idxOf(x + dx, y + dir));
      }
    }
    return moves;
  }
  if (type === 'N' || type === 'K') {
    const deltas = type === 'N' ? KNIGHT_DELTAS : KING_DELTAS;
    for (const [dx, dy] of deltas) if (targetOk(x + dx, y + dy)) moves.push(idxOf(x + dx, y + dy));
    return moves;
  }
  for (const [dx, dy] of SLIDER_DIRS[type] ?? []) {
    let nx = x + dx;
    let ny = y + dy;
    while (targetOk(nx, ny)) {
      moves.push(idxOf(nx, ny));
      if (board[idxOf(nx, ny)]) break;
      nx += dx;
      ny += dy;
    }
  }
  return moves;
}

export function applyChessMove(board: ChessBoard, from: number, to: number): ChessBoard {
  const next = [...board];
  const code = next[from];
  if (!code) return next;
  next[to] = code;
  next[from] = null;
  const [, ty] = xy(to);
  if (typeOf(code) === 'P' && (ty === 0 || ty === 7)) {
    next[to] = `${colorOf(code)}Q`;
  }
  return next;
}

function kingIndex(board: ChessBoard, color: ChessColor): number {
  return board.findIndex((code) => code === `${color}K`);
}

export function legalChessMoves(board: ChessBoard, from: number): number[] {
  const code = board[from];
  if (!code) return [];
  const color = colorOf(code) as ChessColor;
  const enemy: ChessColor = color === 'w' ? 'b' : 'w';
  return pseudoMoves(board, from).filter((to) => {
    const next = applyChessMove(board, from, to);
    const king = kingIndex(next, color);
    return king >= 0 && !isSquareAttacked(next, king, enemy);
  });
}

export function chessStatus(board: ChessBoard, toMove: ChessColor): ChessStatus {
  const enemy: ChessColor = toMove === 'w' ? 'b' : 'w';
  const king = kingIndex(board, toMove);
  const inCheck = king >= 0 && isSquareAttacked(board, king, enemy);
  let hasMove = false;
  for (let i = 0; i < 64 && !hasMove; i++) {
    if (board[i] && colorOf(board[i]) === toMove && legalChessMoves(board, i).length) hasMove = true;
  }
  if (!hasMove) return inCheck ? 'checkmate' : 'stalemate';
  return inCheck ? 'check' : 'playing';
}

export function chessNotation(from: number, to: number): string {
  const files = 'abcdefgh';
  const name = (idx: number) => `${files[idx % 8]}${8 - Math.floor(idx / 8)}`;
  return `${name(from)}→${name(to)}`;
}

// ------------------------------------------------------------------ 2048 ----

export type SlideDirection = 'up' | 'down' | 'left' | 'right';

function slideLine(line: number[]): { line: number[]; gained: number; moved: boolean } {
  const compact = line.filter((v) => v !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < compact.length; i++) {
    if (compact[i] === compact[i + 1]) {
      out.push(compact[i] * 2);
      gained += compact[i] * 2;
      i++;
    } else {
      out.push(compact[i]);
    }
  }
  while (out.length < 4) out.push(0);
  const moved = out.some((v, i) => v !== line[i]);
  return { line: out, gained, moved };
}

export function slide2048(board: number[], dir: SlideDirection): { board: number[]; gained: number; moved: boolean } {
  const next = Array(16).fill(0);
  let gained = 0;
  let moved = false;
  for (let lineIdx = 0; lineIdx < 4; lineIdx++) {
    let coords: Array<[number, number]>;
    if (dir === 'left') coords = [[0, lineIdx], [1, lineIdx], [2, lineIdx], [3, lineIdx]].map(([x, y]) => [x, y] as [number, number]);
    else if (dir === 'right') coords = [[3, lineIdx], [2, lineIdx], [1, lineIdx], [0, lineIdx]].map(([x, y]) => [x, y] as [number, number]);
    else if (dir === 'up') coords = [[lineIdx, 0], [lineIdx, 1], [lineIdx, 2], [lineIdx, 3]].map(([x, y]) => [x, y] as [number, number]);
    else coords = [[lineIdx, 3], [lineIdx, 2], [lineIdx, 1], [lineIdx, 0]].map(([x, y]) => [x, y] as [number, number]);
    const input = coords.map(([x, y]) => board[y * 4 + x] ?? 0);
    const result = slideLine(input);
    gained += result.gained;
    if (result.moved) moved = true;
    result.line.forEach((v, i) => {
      const [x, y] = coords[i];
      next[y * 4 + x] = v;
    });
  }
  return { board: next, gained, moved };
}

export function has2048Moves(board: number[]): boolean {
  if (board.some((v) => v === 0)) return true;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = board[y * 4 + x];
      if (x < 3 && board[y * 4 + x + 1] === v) return true;
      if (y < 3 && board[(y + 1) * 4 + x] === v) return true;
    }
  }
  return false;
}

export function spawn2048Tile(board: number[], random: () => number): number[] {
  const empty = board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  if (!empty.length) return [...board];
  const next = [...board];
  const pick = empty[Math.floor(random() * empty.length)];
  next[pick] = random() < 0.9 ? 2 : 4;
  return next;
}

// ------------------------------------------------------------ minesweeper ---

export function minefield(seed: number, size = 8, mines = 10): Set<number> {
  let state = (seed >>> 0) || 1;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const cells = Array.from({ length: size * size }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return new Set(cells.slice(0, mines));
}

export function neighborMineCount(mines: Set<number>, size: number, idx: number): number {
  const x = idx % size;
  const y = Math.floor(idx / size);
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < size && ny >= 0 && ny < size && mines.has(ny * size + nx)) count++;
    }
  }
  return count;
}

export function revealRegion(mines: Set<number>, size: number, start: number): number[] {
  if (mines.has(start)) return [start];
  const revealed = new Set<number>();
  const stack = [start];
  while (stack.length) {
    const idx = stack.pop() as number;
    if (revealed.has(idx)) continue;
    revealed.add(idx);
    if (neighborMineCount(mines, size, idx) === 0) {
      const x = idx % size;
      const y = Math.floor(idx / size);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
            const nIdx = ny * size + nx;
            if (!revealed.has(nIdx) && !mines.has(nIdx)) stack.push(nIdx);
          }
        }
      }
    }
  }
  return [...revealed];
}

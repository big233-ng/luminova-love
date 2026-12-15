'use client';

import { useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface PuzzlesPanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const solvedBoard = [1, 2, 3, 4, 5, 6, 7, 8, 0];

function shuffleSolvable(): number[] {
  const board = [...solvedBoard];
  let empty = 8;
  for (let step = 0; step < 36; step += 1) {
    const row = Math.floor(empty / 3);
    const col = empty % 3;
    const neighbors: number[] = [];
    if (row > 0) neighbors.push(empty - 3);
    if (row < 2) neighbors.push(empty + 3);
    if (col > 0) neighbors.push(empty - 1);
    if (col < 2) neighbors.push(empty + 1);
    const pick = neighbors[Math.floor(Math.random() * neighbors.length)] ?? empty;
    [board[empty], board[pick]] = [board[pick], board[empty]];
    empty = pick;
  }
  return board;
}

/** Wave 66: Cooperative 3x3 sliding-tile puzzle synced in realtime. */
export function PuzzlesPanel({ wave, userName, onUpdate, onAction }: PuzzlesPanelProps) {
  const board = (wave?.state?.board as number[] | undefined) ?? [1, 2, 3, 4, 5, 6, 7, 0, 8];
  const moves = Number(wave?.state?.moves ?? 0);
  const solvedCount = Number(wave?.state?.solvedCount ?? 0);

  const isSolved = useMemo(
    () => board.length === 9 && board.every((v, idx) => v === solvedBoard[idx]),
    [board],
  );

  const moveTile = useCallback(
    (index: number) => {
      const empty = board.indexOf(0);
      if (empty < 0) return;
      const r1 = Math.floor(index / 3);
      const c1 = index % 3;
      const r2 = Math.floor(empty / 3);
      const c2 = empty % 3;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;
      const next = [...board];
      [next[index], next[empty]] = [next[empty], next[index]];
      const nowSolved = next.every((v, idx) => v === solvedBoard[idx]);
      onUpdate({
        board: next,
        moves: moves + 1,
        lastMovedBy: userName,
        solvedCount: nowSolved && !isSolved ? solvedCount + 1 : solvedCount,
      });
      onAction(nowSolved ? 'HEART_EMOJI' : 'GAME_ACTION');
    },
    [board, isSolved, moves, onAction, onUpdate, solvedCount, userName],
  );

  const reset = useCallback(() => {
    onUpdate({ board: shuffleSolvable(), moves: 0 });
    onAction('TAP');
  }, [onAction, onUpdate]);

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">
          {isSolved ? '🎉 Solved together!' : `Moves: ${moves}`} · Cleared {solvedCount}×
        </span>
        <button onClick={reset} className="rounded-lg bg-white/10 px-2.5 py-1 text-xs hover:bg-white/15">
          Shuffle
        </button>
      </div>

      <div className="mx-auto grid max-w-[200px] grid-cols-3 gap-1.5">
        {board.map((tile, idx) => (
          <motion.button
            key={`${idx}-${tile}`}
            whileTap={tile !== 0 ? { scale: 0.92 } : undefined}
            onClick={() => moveTile(idx)}
            disabled={tile === 0}
            className={`aspect-square rounded-xl text-base font-semibold transition ${
              tile === 0
                ? 'border border-dashed border-white/10 bg-transparent'
                : isSolved
                  ? 'border border-mint/40 bg-mint/20 text-mint'
                  : 'border border-white/15 bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            {tile === 0 ? '' : tile}
          </motion.button>
        ))}
      </div>
    </div>
  );
}

'use client';

import { useCallback } from 'react';
import { motion } from 'framer-motion';
import type { InteractionAction, WaveState } from '@luminova/types';

interface GardenPlot {
  id: string;
  species: string;
  emoji: string;
  stage: number; // 0: seed, 1: sprout, 2: bud, 3: bloom
  wateredBy: string;
  updatedAt: number;
}

interface GardenPanelProps {
  wave: WaveState | null;
  userName: string;
  onUpdate: (patch: Record<string, unknown>) => void;
  onAction: (action: InteractionAction) => void;
}

const seeds = [
  { species: 'Rose', emoji: '🌹' },
  { species: 'Sunflower', emoji: '🌻' },
  { species: 'Tulip', emoji: '🌷' },
  { species: 'Lotus', emoji: '🪷' },
];

const stageIcons = ['🌰', '🌱', '🌿', '💐'];
const stageLabels = ['Seed', 'Sprout', 'Bud', 'Full Bloom'];

/** Wave 62: Shared couple garden with planting, watering, and harvesting. */
export function GardenPanel({ wave, userName, onUpdate, onAction }: GardenPanelProps) {
  const plots = (wave?.state?.plots as GardenPlot[] | undefined) ?? [];
  const harvested = Number(wave?.state?.harvested ?? 0);

  const plant = useCallback(
    (species: string, emoji: string) => {
      if (plots.length >= 6) return;
      const next: GardenPlot = {
        id: `plot-${Date.now()}`,
        species,
        emoji,
        stage: 0,
        wateredBy: userName,
        updatedAt: Date.now(),
      };
      onUpdate({ plots: [...plots, next] });
      onAction('WORLD_DECORATE');
    },
    [onAction, onUpdate, plots, userName],
  );

  const water = useCallback(
    (id: string) => {
      const next = plots.map((plot) =>
        plot.id === id
          ? { ...plot, stage: Math.min(3, plot.stage + 1), wateredBy: userName, updatedAt: Date.now() }
          : plot,
      );
      onUpdate({ plots: next });
      onAction('TAP');
    },
    [onAction, onUpdate, plots, userName],
  );

  const harvest = useCallback(
    (id: string) => {
      onUpdate({
        plots: plots.filter((plot) => plot.id !== id),
        harvested: harvested + 1,
      });
      onAction('HEART_EMOJI');
    },
    [harvested, onAction, onUpdate, plots],
  );

  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/75">Shared garden ({plots.length}/6 plots)</span>
        <span className="text-mint">💐 {harvested} harvested</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {seeds.map((seed) => (
          <button
            key={seed.species}
            disabled={plots.length >= 6}
            onClick={() => plant(seed.species, seed.emoji)}
            className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs hover:bg-white/10 disabled:opacity-40"
          >
            + {seed.emoji} {seed.species}
          </button>
        ))}
      </div>

      {plots.length === 0 ? (
        <p className="rounded-xl bg-white/[0.03] p-4 text-center text-xs text-white/45">
          Plant a seed above and take turns watering it together.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {plots.map((plot) => (
            <motion.div
              key={plot.id}
              layout
              className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-center"
            >
              <div className="text-2xl">{plot.stage === 3 ? plot.emoji : stageIcons[plot.stage]}</div>
              <p className="mt-1 text-xs font-medium">{plot.species}</p>
              <p className="text-[10px] text-white/45">{stageLabels[plot.stage]}</p>
              {plot.stage < 3 ? (
                <button
                  onClick={() => water(plot.id)}
                  className="mt-2 w-full rounded-lg bg-sky-500/20 py-1 text-[11px] text-sky-200 hover:bg-sky-500/30"
                >
                  💧 Water
                </button>
              ) : (
                <button
                  onClick={() => harvest(plot.id)}
                  className="mt-2 w-full rounded-lg bg-mint/20 py-1 text-[11px] text-mint hover:bg-mint/30"
                >
                  ✨ Harvest
                </button>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface GifResult {
  id: string;
  url: string;
  preview: string;
  title: string;
}

const TENOR_KEY = process.env.NEXT_PUBLIC_TENOR_API_KEY;

const GIF_URL_RE = /^https?:\/\/\S+\.(gif|webp)(\?\S*)?$/i;

/** True when a pasted message is a direct GIF/image URL. */
export function isGifUrl(text: string): boolean {
  return GIF_URL_RE.test(text.trim());
}

/**
 * GIF picker. With NEXT_PUBLIC_TENOR_API_KEY set it searches Tenor; without a
 * key it still lets you paste any GIF link and explains how to enable search.
 */
export function GifPicker({ onPick }: { onPick: (url: string) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GifResult[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'nokey'>(TENOR_KEY ? 'idle' : 'nokey');
  const [pasted, setPasted] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (term: string) => {
      if (!TENOR_KEY) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setStatus('loading');
      try {
        const endpoint = term.trim()
          ? `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(term.trim())}&key=${TENOR_KEY}&limit=24&media_filter=tinygif,gif`
          : `https://tenor.googleapis.com/v2/featured?key=${TENOR_KEY}&limit=24&media_filter=tinygif,gif`;
        const res = await fetch(endpoint, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          results?: Array<{
            id: string;
            content_description?: string;
            media_formats?: Record<string, { url?: string }>;
          }>;
        };
        setResults(
          (data.results ?? [])
            .map((item) => {
              const formats = item.media_formats ?? {};
              const full = formats.gif?.url ?? formats.tinygif?.url ?? '';
              const preview = formats.tinygif?.url ?? formats.gif?.url ?? '';
              return { id: item.id, url: full, preview, title: item.content_description ?? 'gif' };
            })
            .filter((item) => item.url),
        );
        setStatus('idle');
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
        setStatus('error');
      }
    },
    [],
  );

  useEffect(() => {
    void load('');
    return () => abortRef.current?.abort();
  }, [load]);

  useEffect(() => {
    if (!TENOR_KEY) return;
    const timer = setTimeout(() => void load(query), query ? 350 : 0);
    return () => clearTimeout(timer);
  }, [query, load]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-2 px-3 pt-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={TENOR_KEY ? 'Search GIFs (hug, kiss, laughing…)' : 'Paste a GIF link (https://…/hug.gif)'}
          className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs text-white outline-none placeholder:text-white/35 focus:border-[#FF5CF0]/60"
          autoCapitalize="none"
        />
      </div>

      {!TENOR_KEY && (
        <div className="mx-3 mt-2 flex gap-2">
          <input
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            placeholder="https://media.tenor.com/…/hug.gif"
            className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs text-white outline-none placeholder:text-white/35 focus:border-[#FF5CF0]/60"
            autoCapitalize="none"
          />
          <button
            type="button"
            disabled={!isGifUrl(pasted)}
            onClick={() => onPick(pasted.trim())}
            className="btn-primary rounded-full px-3 py-1.5 text-xs disabled:opacity-40"
          >
            Send
          </button>
        </div>
      )}

      {TENOR_KEY ? (
        <div className="scroll-thin grid min-h-0 flex-1 grid-cols-3 content-start gap-1.5 overflow-y-auto p-3">
          {results.map((gif) => (
            <button
              key={gif.id}
              type="button"
              onClick={() => onPick(gif.url)}
              title={gif.title}
              className="group relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-white/5 transition hover:border-[#FF5CF0]/50 active:scale-95"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={gif.preview} alt={gif.title} loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
          {status === 'loading' && results.length === 0 && (
            <p className="col-span-full py-6 text-center text-xs text-white/40">Finding GIFs…</p>
          )}
          {status === 'error' && (
            <p className="col-span-full py-6 text-center text-xs text-white/40">
              Couldn’t load GIFs. Check your connection and try again.
            </p>
          )}
        </div>
      ) : (
        <div className="mx-3 my-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3 text-[11px] leading-relaxed text-white/50">
          GIF search needs a free Tenor API key. Set <code className="text-white/75">NEXT_PUBLIC_TENOR_API_KEY</code>{' '}
          in the environment and rebuild, or paste a direct GIF link above. Stickers work right now in the ✨ tab.
        </div>
      )}
    </div>
  );
}

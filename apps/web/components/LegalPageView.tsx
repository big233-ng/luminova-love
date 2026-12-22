import Link from 'next/link';
import type { LegalSection } from '@/lib/legal';

/** Shared layout for /legal, /privacy and /terms. */
export function LegalPageView({
  eyebrow,
  title,
  intro,
  chips,
  sections,
  updated = 'December 2026',
}: {
  eyebrow: string;
  title: string;
  intro: string;
  chips: string[];
  sections: LegalSection[];
  updated?: string;
}) {
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-10 sm:px-8">
      <Link
        href="/"
        className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
      >
        <span aria-hidden="true">&larr;</span> Back to Luminova
      </Link>

      <header className="mt-8">
        <p className="font-hand text-2xl text-rose-200/80">{eyebrow}</p>
        <h1 className="mt-1 font-heading text-4xl font-semibold sm:text-5xl">{title}</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/60">
          {intro} Last updated {updated}.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          {chips.map((chip) => (
            <span key={chip} className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-white/70">
              {chip}
            </span>
          ))}
        </div>
      </header>

      <div className="mt-8 space-y-4">
        {sections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            className="scroll-mt-24 rounded-3xl border border-white/10 bg-white/[0.045] p-5 sm:p-6"
          >
            <h2 className="font-heading text-lg font-semibold text-white">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph.slice(0, 40)} className="mt-2.5 text-sm leading-relaxed text-white/65">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <div className="mt-8 flex flex-col items-start gap-3 rounded-3xl border border-rose-300/20 bg-rose-400/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-white/70">
          Want the short version? Your words are yours, the key stays with you, and we never host the movies.
        </p>
        <Link
          href="/"
          className="rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
        >
          Back to our space
        </Link>
      </div>
    </main>
  );
}

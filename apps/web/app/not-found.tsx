import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-3xl border border-white/12 bg-white/[0.05] p-7 text-center shadow-2xl backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-fuchsia-400/15 text-3xl" aria-hidden="true">
          🫧
        </div>
        <p className="mt-4 font-hand text-2xl text-rose-200/80">nothing here, just us</p>
        <h1 className="mt-1 font-heading text-2xl font-semibold">This page wandered off</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          The link may be mistyped or the room may have been closed. Your saved spaces are waiting on the home page.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link
            href="/"
            className="rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Back home
          </Link>
          <Link
            href="/legal"
            className="rounded-full border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white/80 transition hover:bg-white/10"
          >
            Privacy &amp; terms
          </Link>
        </div>
      </div>
    </main>
  );
}

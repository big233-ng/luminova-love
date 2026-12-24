'use client';

import { useEffect, useState } from 'react';

const SAVER_KEY = 'luminova.dataSaver';
const LOW_PERF_KEY = 'luminova.autoLowPerf';
const CHANGE_EVENT = 'luminova:data-saver-change';

function readSaver(): boolean {
  try {
    return window.localStorage.getItem(SAVER_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Adapts the shell to the actual device at runtime.
 *
 *   data-screen = xs | sm | md | lg | xl   (shortest side aware)
 *   data-touch  = 1 | 0                   (coarse pointer)
 *   data-perf   = full | low              (CSS drops blur, aurora, shadows)
 *   data-saver  = 1 | 0                   (user/connection data-usage mode)
 *
 * Low-power profiling: modest CPUs/RAM, Save-Data headers, prefers-reduced-motion,
 * or a real FPS sample below ~24fps for two windows automatically switches to
 * low-power mode (the aurora/blur layers are the first thing to go). Users can
 * also flip data-saver on/off from the room top bar (see PerfToggle).
 */
export function DeviceProfile() {
  useEffect(() => {
    const root = document.documentElement;
    let autoLow = false;
    try {
      autoLow = window.sessionStorage.getItem(LOW_PERF_KEY) === '1';
    } catch {
      /* storage blocked */
    }

    const Apply = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const shortSide = Math.min(width, height);
      const screen =
        shortSide < 380 ? 'xs' : shortSide < 640 ? 'sm' : shortSide < 1024 ? 'md' : shortSide < 1280 ? 'lg' : 'xl';
      root.dataset.screen = screen;
      root.dataset.touch = window.matchMedia?.('(pointer: coarse)').matches ? '1' : '0';
      root.dataset.orientation = width >= height ? 'landscape' : 'portrait';
      // Platform hint lets CSS lean into Android WebView ergonomics without
      // shipping Android-only hacks to iPhone or desktop browsers.
      const ua = navigator.userAgent || '';
      root.dataset.platform = /Android/i.test(ua)
        ? 'android'
        : /iPhone|iPad|iPod/i.test(ua)
          ? 'ios'
          : 'web';
      const standalone = window.matchMedia?.('(display-mode: standalone)').matches ||
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
      root.dataset.standalone = standalone ? '1' : '0';
      const nav = navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean; effectiveType?: string };
      };
      const cores = nav.hardwareConcurrency ?? 8;
      const memory = nav.deviceMemory ?? 8;
      const saveData = Boolean(nav.connection?.saveData);
      const slowNet = /(^|-)2g$/.test(nav.connection?.effectiveType ?? '');
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      const userSaver = readSaver();
      const lowPerf = cores <= 4 || memory <= 3 || saveData || slowNet || reducedMotion || autoLow;
      root.dataset.perf = lowPerf || userSaver ? 'low' : 'full';
      root.dataset.saver = userSaver || saveData ? '1' : '0';
      root.style.setProperty('--vh', `${height * 0.01}px`);
      root.style.setProperty('--screen-w', `${width}px`);
      root.style.setProperty('--screen-h', `${height}px`);
    };
    Apply();
    const onResize = () => Apply();
    const onStorage = () => Apply();
    const onToggle = () => Apply();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANGE_EVENT, onToggle);

    // Visual viewport: tells the Android WebView keyboard apart from a normal
    // resize so floating chrome (chat launcher, drawers) can hide or shrink to
    // the visible area instead of hiding behind the keyboard.
    const vv = window.visualViewport;
    const onViewport = () => {
      Apply();
      const height = vv?.height ?? window.innerHeight;
      const top = vv?.offsetTop ?? 0;
      root.style.setProperty('--vvh', `${height}px`);
      root.style.setProperty('--vv-top', `${top}px`);
      root.dataset.keyboard =
        vv && window.innerHeight - vv.height > 150 && window.matchMedia?.('(pointer: coarse)').matches ? '1' : '0';
    };
    vv?.addEventListener('resize', onViewport);
    vv?.addEventListener('scroll', onViewport);
    onViewport();

    // FPS probe: only runs on devices not already known to be low-end, and
    // stops after it decides. Two consecutive slow windows (~5s) is not a
    // one-off GC pause; a single 2.5s window is cheap (one rAF counter).
    let raf = 0;
    let probeTimer = 0;
    let slowWindows = 0;
    let disposeProbe: (() => void) | null = null;
    const startProbe = () => {
      if (root.dataset.perf === 'low') return;
      let frames = 0;
      let windowStart = performance.now();
      const tick = (now: number) => {
        frames += 1;
        if (now - windowStart >= 2500) {
          const fps = (frames * 1000) / (now - windowStart);
          frames = 0;
          windowStart = now;
          if (!document.hidden && fps < 24) {
            slowWindows += 1;
            if (slowWindows >= 2) {
              autoLow = true;
              try {
                window.sessionStorage.setItem(LOW_PERF_KEY, '1');
              } catch {
                /* ignore */
              }
              Apply();
              disposeProbe?.();
              return;
            }
          } else {
            slowWindows = 0;
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      disposeProbe = () => {
        cancelAnimationFrame(raf);
      };
    };
    probeTimer = window.setTimeout(startProbe, 4000);

    return () => {
      window.clearTimeout(probeTimer);
      disposeProbe?.();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(CHANGE_EVENT, onToggle);
      vv?.removeEventListener('resize', onViewport);
      vv?.removeEventListener('scroll', onViewport);
    };
  }, []);

  return null;
}

export function toggleDataSaver(): boolean {
  let next = false;
  try {
    next = window.localStorage.getItem(SAVER_KEY) !== '1';
    window.localStorage.setItem(SAVER_KEY, next ? '1' : '0');
  } catch {
    /* storage blocked: toggling is best-effort */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return next;
}

export function isDataSaverOn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SAVER_KEY) === '1';
  } catch {
    return false;
  }
}

/** Compact data-usage toggle for the room top bar. */
export function PerfToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(isDataSaverOn());
    const sync = () => setOn(isDataSaverOn());
    window.addEventListener(CHANGE_EVENT, sync);
    return () => window.removeEventListener(CHANGE_EVENT, sync);
  }, []);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => setOn(toggleDataSaver())}
      title={on ? 'Data-usage mode is on: fewer effects and no heavy backgrounds' : 'Data-usage mode: lighter pages on metered connections'}
      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
        on
          ? 'border-emerald-300/50 bg-emerald-400/15 text-emerald-100'
          : 'border-white/10 bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
      }`}
    >
      <span aria-hidden="true">{on ? '📶' : '🌐'}</span>
      <span>{on ? 'Data saver on' : 'Data saver'}</span>
    </button>
  );
}

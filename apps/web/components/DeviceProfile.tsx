'use client';

import { useEffect } from 'react';

/**
 * Adapts the shell to the actual device at runtime.
 *
 * CSS breakpoints only know the viewport width; they cannot tell a 320px
 * Android phone from a narrow desktop window, or a touch screen from a mouse.
 * This sets a few data attributes / CSS variables on <html> so globals.css can
 * tune spacing, radii and control sizes for the real screen:
 *
 *   data-screen = xs | sm | md | lg | xl   (shortest side aware)
 *   data-touch  = 1 | 0                   (coarse pointer)
 *   --vh        = 1% of the visual viewport height (rotates/resizes live)
 */
export function DeviceProfile() {
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const shortSide = Math.min(width, height);
      const screen =
        shortSide < 380 ? 'xs' : shortSide < 640 ? 'sm' : shortSide < 1024 ? 'md' : shortSide < 1280 ? 'lg' : 'xl';
      root.dataset.screen = screen;
      root.dataset.touch = window.matchMedia?.('(pointer: coarse)').matches ? '1' : '0';
      root.dataset.orientation = width >= height ? 'landscape' : 'portrait';
      root.style.setProperty('--vh', `${height * 0.01}px`);
      root.style.setProperty('--screen-w', `${width}px`);
      root.style.setProperty('--screen-h', `${height}px`);
    };
    apply();
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    return () => {
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
    };
  }, []);

  return null;
}

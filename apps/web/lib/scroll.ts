/**
 * Scrolls an element into view and makes sure we actually arrive.
 *
 * Some embedded browsers and "reduce motion" settings silently ignore smooth
 * scrolling, leaving the page where it was - which looks like auto-scroll is
 * broken. After a short grace period we check the position and jump instantly
 * if the smooth scroll never happened.
 */
export function scrollToElement(
  element: Element | null | undefined,
  options: { block?: ScrollLogicalPosition; inline?: ScrollLogicalPosition; offset?: number } = {},
): void {
  if (!element || typeof window === 'undefined') return;
  const { block = 'start', inline = 'nearest', offset = 0 } = options;

  const jump = () => {
    if (offset) {
      const top = element.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, top) });
    } else {
      element.scrollIntoView({ block, inline });
    }
  };

  try {
    element.scrollIntoView({ behavior: 'smooth', block, inline });
  } catch {
    jump();
    return;
  }

  window.setTimeout(() => {
    const rect = element.getBoundingClientRect();
    const distance = block === 'start'
      ? rect.top - offset
      : block === 'end'
        ? rect.bottom - window.innerHeight
        : rect.top;
    const horizontal = inline === 'center'
      ? rect.left + rect.width / 2 - window.innerWidth / 2
      : 0;
    // Still far from where it should be -> smooth scrolling was ignored.
    if (Math.abs(distance) > 140 || Math.abs(horizontal) > 220) jump();
  }, 550);
}

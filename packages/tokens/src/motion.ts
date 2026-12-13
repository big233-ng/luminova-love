/** Shared motion tokens. Web uses Framer Motion variants; mobile mirrors durations. */
export const easing = {
  spring: [0.34, 1.56, 0.64, 1] as [number, number, number, number],
  easeOut: [0.16, 1, 0.3, 1] as [number, number, number, number],
  soft: [0.4, 0, 0.2, 1] as [number, number, number, number],
};

export const duration = {
  micro: 0.18,
  fast: 0.28,
  normal: 0.38,
  slow: 0.65,
  ambient: 4,
};

export const variants = {
  fadeUp: {
    hidden: { opacity: 0, y: 18 },
    show: { opacity: 1, y: 0, transition: { duration: duration.normal, ease: easing.easeOut } },
  },
  pop: {
    hidden: { opacity: 0, scale: 0.86 },
    show: { opacity: 1, scale: 1, transition: { duration: duration.fast, ease: easing.spring } },
  },
  cardIn: {
    hidden: { opacity: 0, y: 24, scale: 0.97 },
    show: (i: number = 0) => ({
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { duration: duration.normal, ease: easing.easeOut, delay: i * 0.06 },
    }),
  },
  heartbeat: {
    rest: { scale: 1 },
    beat: { scale: 1.12, transition: { duration: 0.16, ease: easing.spring } },
  },
  float: {
    rest: { y: 0, opacity: 0.9 },
    drift: { y: -26, opacity: 0, transition: { duration: 1.4, ease: 'easeOut' } },
  },
};

export const particleKeyframes = {
  sparkle: ['scale(0.6)', 'scale(1.15)', 'scale(0.6)'],
  pop: ['scale(0)', 'scale(1.2)', 'scale(1)'],
  floatUp: ['translateY(0)', 'translateY(-48px)'],
};

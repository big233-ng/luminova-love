'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { colors, gradients, radii } from '@luminova/tokens';

export function GlassPanel({
  children,
  className = '',
  delay = 0,
  padded = true,
  id,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  padded?: boolean;
  id?: string;
}) {
  return (
    <motion.div
      id={id}
      initial={{ opacity: 0, y: 22, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.42, delay, ease: [0.16, 1, 0.3, 1] }}
      className={`${padded ? 'p-5' : ''} ${className}`}
      style={{
        background: gradients.glass,
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        border: `1px solid ${colors.glassBorder}`,
        borderRadius: radii.lg,
        boxShadow: '0 18px 46px rgba(8,4,20,0.4)',
      }}
    >
      {children}
    </motion.div>
  );
}

export function NeonButton({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  type = 'button',
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  return (
    <motion.button
      type={type}
      onClick={onClick}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -2, scale: 1.02 }}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      className={`rounded-2xl px-5 py-3 font-semibold text-white disabled:opacity-40 ${className}`}
      style={{
        background: variant === 'primary' ? gradients.button : colors.glass,
        border: `1px solid ${variant === 'primary' ? 'rgba(255,255,255,0.28)' : colors.glassBorder}`,
        boxShadow: variant === 'primary' ? '0 10px 30px rgba(255,77,103,0.32)' : 'none',
        borderRadius: radii.md,
      }}
    >
      {children}
    </motion.button>
  );
}

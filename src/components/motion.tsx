"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/** Quick, small easing shared by every panel animation. */
export const EASE = [0.22, 1, 0.36, 1] as const;

/** A number that slides in gently when its value changes. Plain text when motion is reduced. */
export function AnimatedValue({ value, className }: { value: string; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <span className={className}>{value}</span>;
  return (
    <span className={`relative inline-block ${className ?? ""}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          className="inline-block"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: EASE }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Fade and lift in on mount, fade out on unmount (inside an AnimatePresence). */
export const rise = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: 0.2, ease: EASE },
} as const;

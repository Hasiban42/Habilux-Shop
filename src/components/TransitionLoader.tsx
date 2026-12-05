import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export interface TransitionOverlayProps {
  visible: boolean;
  accentColor?: string;
  isDark?: boolean;
  contained?: boolean;
}

export const TransitionOverlay: React.FC<TransitionOverlayProps> = ({
  visible,
  accentColor = '#EA580C',
  isDark = false,
  contained = false,
}) => {
  const shouldReduceMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-label="Loading"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.08, ease: 'easeOut' }}
          className={`${
            contained ? 'absolute inset-0' : 'fixed inset-0'
          } z-50 flex items-center justify-center backdrop-blur-[1.5px] ${
            isDark ? 'bg-zinc-950/20' : 'bg-white/25'
          }`}
        >
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.86 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.09, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-9 h-9 flex items-center justify-center"
          >
            <span
              className="absolute -inset-1 rounded-full blur-md opacity-25"
              style={{ backgroundColor: accentColor }}
            />
            <span
              className="absolute inset-0 rounded-full border-[2.5px]"
              style={{
                borderColor: isDark
                  ? 'rgba(255,255,255,0.16)'
                  : `${accentColor}26`,
              }}
            />
            <motion.span
              className="absolute inset-0 rounded-full border-[2.5px] border-transparent"
              style={{
                borderTopColor: accentColor,
                borderRightColor: accentColor,
              }}
              animate={shouldReduceMotion ? undefined : { rotate: 360 }}
              transition={{ duration: 0.45, repeat: Infinity, ease: 'linear' }}
            />
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface TriggerOptions {
  durationMs?: number;
  switchAtMs?: number;
  accentColor?: string;
  onSwitch?: () => void;
}

export function useTransitionFeedback(defaultAccent = '#EA580C') {
  const [state, setState] = useState<{
    active: boolean;
    accentColor: string;
  }>({
    active: false,
    accentColor: defaultAccent,
  });

  const switchTimerRef = useRef<number | null>(null);
  const doneTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (switchTimerRef.current !== null) {
      window.clearTimeout(switchTimerRef.current);
      switchTimerRef.current = null;
    }
    if (doneTimerRef.current !== null) {
      window.clearTimeout(doneTimerRef.current);
      doneTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const triggerTransition = useCallback(
    ({
      durationMs = 170,
      switchAtMs,
      accentColor,
      onSwitch,
    }: TriggerOptions) => {
      clearTimers();
      const clampedDuration = Math.min(450, Math.max(110, durationMs));
      const applyDelay =
        switchAtMs !== undefined
          ? Math.min(clampedDuration - 25, Math.max(0, switchAtMs))
          : Math.round(clampedDuration * 0.38);

      setState({
        active: true,
        accentColor: accentColor || defaultAccent,
      });

      if (onSwitch) {
        switchTimerRef.current = window.setTimeout(() => {
          onSwitch();
        }, applyDelay);
      }

      doneTimerRef.current = window.setTimeout(() => {
        setState((prev) => ({ ...prev, active: false }));
      }, clampedDuration);
    },
    [clearTimers, defaultAccent]
  );

  return {
    transitionActive: state.active,
    transitionAccent: state.accentColor,
    triggerTransition,
  };
}

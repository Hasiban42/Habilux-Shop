import React, { useCallback, useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface FlyerCarouselProps {
  images: string[];
  brandName: string;
  accent: string;
  isDark: boolean;
  aspectClass?: string;
}

const slideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? '104%' : '-104%',
    opacity: 1,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? '-104%' : '104%',
    opacity: 1,
  }),
};

function SlideImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-neutral-100 to-neutral-200 text-neutral-400 p-6 text-center">
        <Package className="w-10 h-10 mb-2 opacity-60" />
        <span className="text-xs font-medium">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailed(true)}
      className="w-full h-full object-cover select-none pointer-events-none"
    />
  );
}

export const FlyerCarousel: React.FC<FlyerCarouselProps> = ({
  images,
  brandName,
  accent,
  isDark,
  aspectClass = 'aspect-[4/4.2] sm:aspect-[16/10]',
}) => {
  const shouldReduceMotion = useReducedMotion();
  const validImages = images.length > 0 ? images : [''];
  const [[activeIndex, direction], setSlide] = useState<[number, number]>([0, 1]);
  const [isPaused, setIsPaused] = useState(false);

  const total = validImages.length;
  const safeIndex = ((activeIndex % total) + total) % total;

  useEffect(() => {
    setSlide([0, 1]);
  }, [images.length]);

  const paginate = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      setSlide(([prev]) => [prev + delta, delta]);
    },
    [total]
  );

  const jumpTo = useCallback(
    (targetIdx: number) => {
      if (total <= 1) return;
      setSlide(([prev]) => {
        const currentMod = ((prev % total) + total) % total;
        if (currentMod === targetIdx) return [prev, 1];
        const diff = targetIdx - currentMod;
        return [prev + diff, diff >= 0 ? 1 : -1];
      });
    },
    [total]
  );

  // Auto-advance every 3.4 seconds smoothly like a promotional flyer
  useEffect(() => {
    if (total <= 1 || isPaused || shouldReduceMotion) return;
    const interval = window.setInterval(() => {
      paginate(1);
    }, 3400);
    return () => window.clearInterval(interval);
  }, [total, isPaused, shouldReduceMotion, paginate]);

  const currentSrc = validImages[safeIndex];

  return (
    <div
      className="space-y-2.5"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => {
        window.setTimeout(() => setIsPaused(false), 2200);
      }}
    >
      {/* Outer slide viewport (unbordered) so each bordered card slides in/out as a complete framed flyer */}
      <div
        className={`relative w-full ${aspectClass} overflow-hidden select-none touch-pan-y`}
      >
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.div
            key={`${safeIndex}-${currentSrc}`}
            custom={direction}
            variants={shouldReduceMotion ? undefined : slideVariants}
            initial={shouldReduceMotion ? { opacity: 0 } : 'enter'}
            animate={shouldReduceMotion ? { opacity: 1 } : 'center'}
            exit={shouldReduceMotion ? { opacity: 0 } : 'exit'}
            transition={{
              x: { type: 'spring', stiffness: 260, damping: 28 },
              opacity: { duration: 0.25 },
            }}
            drag={total > 1 ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.22}
            onDragEnd={(_e, info) => {
              if (total <= 1) return;
              const swipeThreshold = 40;
              if (info.offset.x < -swipeThreshold || info.velocity.x < -280) {
                paginate(1);
              } else if (
                info.offset.x > swipeThreshold ||
                info.velocity.x > 280
              ) {
                paginate(-1);
              }
            }}
            style={{ borderColor: accent }}
            className={`absolute inset-0 rounded-2xl overflow-hidden border-2 cursor-grab active:cursor-grabbing ${
              isDark ? 'bg-zinc-950' : 'bg-neutral-100'
            }`}
          >
            <SlideImage
              src={currentSrc}
              alt={`${brandName} product photo ${safeIndex + 1}`}
            />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Minimal external slide indicator dots below the photo frame */}
      {total > 1 && (
        <div className="flex items-center justify-center gap-1.5 pt-0.5">
          {validImages.map((_, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => jumpTo(idx)}
                aria-label={`View photo ${idx + 1}`}
                className="h-2 rounded-full transition-all duration-300 cursor-pointer"
                style={{
                  width: active ? '24px' : '8px',
                  backgroundColor: active
                    ? accent
                    : isDark
                      ? 'rgba(255,255,255,0.25)'
                      : 'rgba(0,0,0,0.18)',
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

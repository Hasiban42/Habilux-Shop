import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  Loader2,
  Lock,
  MessageCircle,
  Minus,
  Package,
  Phone,
  Play,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  Star,
  Tag,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { getThemeMeta } from '../themes';
import { getDefaultAvatarForReviewer } from '../data/reviewPresets';
import type {
  ButtonAnimationType,
  ButtonGlowIntensity,
  ConfirmButtonShape,
  HighlightOffer,
  HighlightOfferPlacement,
  LandingPage,
  Order,
  PublicPluginConfig,
} from '../types';
import { downloadOrderVoucherPdf } from '../utils/voucherPdf';
import { FlyerCarousel } from './FlyerCarousel';
import { TransitionOverlay, useTransitionFeedback } from './TransitionLoader';

const ReviewerAvatar: React.FC<{
  name: string;
  avatarUrl?: string;
  gender?: 'male' | 'female';
  index: number;
  accent: string;
}> = ({ name, avatarUrl, gender, index, accent }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src = avatarUrl || getDefaultAvatarForReviewer(name, index, gender);

  if (!src || imgFailed) {
    return (
      <div
        className="w-10 h-10 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0"
        style={{ backgroundColor: accent }}
      >
        {name.slice(0, 1)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className="w-10 h-10 rounded-full object-cover shrink-0 border"
      style={{ borderColor: `${accent}44` }}
    />
  );
};

interface LandingPageViewProps {
  page: LandingPage;
  plugins: PublicPluginConfig | null;
  highlightOffers?: HighlightOffer[];
  previewMode?: boolean;
  embeddedPreview?: boolean;
  focusSection?: string | null;
  onExitPreview?: () => void;
}

interface DuplicatePreviousOrder {
  id: string;
  variantName: string;
  quantity: number;
  unitOfferPrice?: number;
  grandTotal: number;
  status: string;
  createdAt: string;
}

interface DuplicateModalData {
  title: string;
  message: string;
  callPhone: string;
  whatsappNumber: string;
  cooldownHours?: number;
  previousOrder?: DuplicatePreviousOrder | null;
}

function toBnDigits(input: string | number): string {
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(input).replace(/\d/g, (d) => bn[Number(d)] ?? d);
}

function parseVideoEmbedUrl(raw: string): { type: 'youtube' | 'mp4'; src: string } | null {
  const url = raw.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname.includes('youtube.com') ||
      parsed.hostname.includes('youtu.be')
    ) {
      let videoId = '';
      if (parsed.hostname.includes('youtu.be')) {
        videoId = parsed.pathname.replace('/', '').split('/')[0];
      } else if (parsed.pathname.includes('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
      if (videoId) {
        return {
          type: 'youtube',
          src: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?rel=0`,
        };
      }
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { type: 'mp4', src: url };
    }
  } catch {
    if (url.startsWith('/')) {
      return { type: 'mp4', src: url };
    }
  }
  return null;
}

function SafeImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-neutral-100 to-neutral-200 text-neutral-400 p-4 text-center ${className || ''}`}
      >
        <Package className="w-8 h-8 mb-1.5 opacity-60" />
        <span className="text-xs font-medium line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

interface AnimatedOrderButtonProps {
  label: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  loading?: boolean;
  accent: string;
  variant?: 'hero-sway' | 'dark-bordered' | 'checkout-solid';
  animationType?: ButtonAnimationType;
  glowIntensity?: 'soft' | 'strong' | 'none';
  icon?: 'cart' | 'lock';
  shape?: ConfirmButtonShape;
  className?: string;
}

const AnimatedOrderButton: React.FC<AnimatedOrderButtonProps> = ({
  label,
  onClick,
  type = 'button',
  disabled = false,
  loading = false,
  accent,
  variant = 'hero-sway',
  animationType,
  glowIntensity = 'strong',
  icon = 'cart',
  shape = 'pill',
  className = '',
}) => {
  const shouldReduceMotion = useReducedMotion();

  const isDarkBtn = variant === 'dark-bordered';
  const rawAnim: ButtonAnimationType =
    animationType || (isDarkBtn ? 'tap-press' : variant === 'checkout-solid' ? 'ripple-ring' : 'sway');
  const resolvedAnim: 'sway' | 'tap-press' | 'heartbeat' | 'ripple-ring' | 'shimmer' | 'none' =
    rawAnim === 'bounce'
      ? 'tap-press'
      : rawAnim === 'pulse-glow'
        ? 'heartbeat'
        : rawAnim;

  const showSheen =
    !disabled &&
    !shouldReduceMotion &&
    resolvedAnim !== 'none' &&
    (!isDarkBtn || resolvedAnim === 'shimmer' || resolvedAnim === 'tap-press');

  const animateProps =
    disabled || shouldReduceMotion || resolvedAnim === 'none' || resolvedAnim === 'shimmer'
      ? undefined
      : resolvedAnim === 'sway'
        ? { x: [0, -5, 5, -3, 3, 0] }
        : resolvedAnim === 'tap-press'
          ? { scale: [1, 1, 0.945, 1.03, 1], y: [0, 0, 2, -1, 0] }
          : resolvedAnim === 'heartbeat'
            ? { scale: [1, 1.04, 1, 1.028, 1] }
            : { scale: [1, 1.015, 1] };

  const transitionProps =
    disabled || shouldReduceMotion || !animateProps
      ? undefined
      : resolvedAnim === 'sway'
        ? { duration: 2.2, repeat: Infinity, repeatDelay: 0.7, ease: 'easeInOut' as const }
        : resolvedAnim === 'tap-press'
          ? { duration: 2.2, times: [0, 0.52, 0.68, 0.84, 1], repeat: Infinity, ease: 'easeInOut' as const }
          : resolvedAnim === 'heartbeat'
            ? { duration: 2.3, times: [0, 0.16, 0.32, 0.48, 1], repeat: Infinity, ease: 'easeInOut' as const }
            : { duration: 1.7, repeat: Infinity, ease: 'easeInOut' as const };

  const radiusClass =
    shape === 'rounded-rect'
      ? 'rounded-xl'
      : shape === 'soft-box'
        ? 'rounded-2xl'
        : 'rounded-full';

  const glowShadow =
    glowIntensity === 'none'
      ? '0 4px 14px -4px rgba(0, 0, 0, 0.18)'
      : glowIntensity === 'soft'
        ? `0 10px 22px -8px ${accent}66, 0 0 12px -2px ${accent}33, inset 0 1px 0 rgba(255,255,255,0.22)`
        : `0 14px 30px -6px ${accent}88, 0 0 22px -2px ${accent}52, inset 0 1px 0 rgba(255,255,255,0.3)`;

  const buttonNode = (
    <motion.button
      type={type}
      disabled={disabled}
      onClick={onClick}
      animate={animateProps}
      transition={transitionProps}
      whileHover={disabled || shouldReduceMotion ? undefined : { scale: 1.025, y: -1 }}
      whileTap={disabled || shouldReduceMotion ? undefined : { scale: 0.96 }}
      style={
        !isDarkBtn
          ? {
              background: `linear-gradient(135deg, ${accent}, ${accent}E6)`,
              boxShadow: glowShadow,
            }
          : {
              borderColor: accent,
              boxShadow: glowShadow,
            }
      }
      className={`relative overflow-hidden ${radiusClass} ${
        variant === 'hero-sway'
          ? 'w-auto inline-flex mx-auto py-3 sm:py-3.5 px-8 sm:px-10 text-base sm:text-lg'
          : 'w-full py-3.5 sm:py-4 px-7 text-lg sm:text-xl'
      } font-bold flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer tabular-nums transition-shadow ${
        !isDarkBtn
          ? 'text-white'
          : 'bg-neutral-950 text-white border-2 hover:bg-neutral-900'
      } ${className}`}
    >
      {showSheen && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden animate-cta-sheen"
        >
          <span className="block h-full w-2/5 mx-auto bg-gradient-to-r from-transparent via-white/35 to-transparent -skew-x-12" />
        </span>
      )}

      {!disabled && !shouldReduceMotion && resolvedAnim === 'tap-press' && (
        <motion.span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${radiusClass} bg-white/25`}
          animate={{ opacity: [0, 0, 0.35, 0, 0], scale: [0.85, 0.85, 1.04, 1.08, 1.08] }}
          transition={{ duration: 2.2, times: [0, 0.54, 0.7, 0.88, 1], repeat: Infinity, ease: 'easeOut' }}
        />
      )}

      {loading ? (
        <Loader2 className="w-5 h-5 shrink-0 animate-spin relative z-10" />
      ) : icon === 'lock' ? (
        <Lock className="w-5 h-5 shrink-0 relative z-10" />
      ) : (
        <motion.span
          className="inline-flex shrink-0 relative z-10"
          animate={
            disabled || shouldReduceMotion || resolvedAnim === 'none'
              ? undefined
              : { y: [0, -2, 0] }
          }
          transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6" />
        </motion.span>
      )}

      <span className="relative z-10">{label}</span>

      {icon === 'cart' && (
        <motion.span
          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 relative z-10 ${
            !isDarkBtn ? 'bg-white text-neutral-900' : 'text-white'
          }`}
          style={isDarkBtn ? { backgroundColor: accent } : undefined}
          animate={
            disabled || shouldReduceMotion || resolvedAnim === 'none'
              ? undefined
              : { x: [0, 4, 0] }
          }
          transition={{
            duration: 1.3,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        >
          <ArrowRight className="w-4 h-4" />
        </motion.span>
      )}
    </motion.button>
  );

  if (!disabled && !shouldReduceMotion && resolvedAnim === 'ripple-ring') {
    return (
      <span
        className={
          variant === 'hero-sway'
            ? 'relative inline-flex mx-auto'
            : 'relative block w-full'
        }
      >
        <motion.span
          aria-hidden="true"
          style={{ borderColor: accent }}
          className={`pointer-events-none absolute inset-0 ${radiusClass} border-2`}
          animate={{ scale: [1, 1.075], opacity: [0.65, 0] }}
          transition={{ duration: 1.7, repeat: Infinity, ease: 'easeOut' }}
        />
        {buttonNode}
      </span>
    );
  }

  return buttonNode;
};

function DiagonalCrossPrice({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <span className={`relative inline-block px-1.5 ${className}`}>
      <span>{text}</span>
      <motion.svg
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-0.5 inset-y-0 w-[calc(100%+4px)] h-full overflow-visible"
        animate={
          shouldReduceMotion
            ? undefined
            : { scale: [1, 1.035, 1] }
        }
        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <motion.path
          d="M4 8 Q 48 16 96 34"
          fill="none"
          stroke="#EF4444"
          strokeWidth="3.2"
          strokeLinecap="round"
          initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0.5 }}
          animate={
            shouldReduceMotion
              ? { pathLength: 1, opacity: 1 }
              : {
                  pathLength: [0, 1, 1, 1],
                  opacity: [0.45, 1, 1, 0.75],
                }
          }
          transition={{
            duration: 3.4,
            times: [0, 0.22, 0.85, 1],
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
        <motion.path
          d="M4 33 Q 52 24 96 6"
          fill="none"
          stroke="#EF4444"
          strokeWidth="3.2"
          strokeLinecap="round"
          initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0.5 }}
          animate={
            shouldReduceMotion
              ? { pathLength: 1, opacity: 1 }
              : {
                  pathLength: [0, 0, 1, 1, 1],
                  opacity: [0.45, 0.45, 1, 1, 0.75],
                }
          }
          transition={{
            duration: 3.4,
            times: [0, 0.12, 0.34, 0.85, 1],
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      </motion.svg>
    </span>
  );
}

const HighlightOfferCard: React.FC<{
  offer: HighlightOffer;
  selected: boolean;
  busy?: boolean;
  onToggle: () => void;
  accent: string;
  isDark: boolean;
}> = ({ offer, selected, busy = false, onToggle, accent, isDark }) => {
  const shouldReduceMotion = useReducedMotion();
  const regularPrice = Math.max(offer.regularPrice, offer.offerPrice);
  const savings = Math.max(0, regularPrice - offer.offerPrice);
  const confirmationText =
    offer.confirmationNote?.trim() ||
    `${offer.title} আপনার অর্ডারে যোগ হয়েছে! মূল প্রোডাক্টের সাথে একই পার্সেলে, একই ডেলিভারি চার্জে অফার দামে পাবেন।`;

  return (
    <motion.div
      layout
      initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`rounded-2xl border-2 p-3.5 sm:p-4 space-y-3 transition-all ${
        selected ? 'border-solid' : 'border-dashed'
      }`}
      style={{
        borderColor: selected
          ? '#059669'
          : isDark
            ? `${accent}88`
            : `${accent}85`,
        backgroundColor: selected
          ? isDark
            ? 'rgba(5, 150, 105, 0.10)'
            : '#FFFFFF'
          : isDark
            ? 'rgba(39, 28, 20, 0.72)'
            : '#FFF9F4',
        boxShadow: selected
          ? isDark
            ? '0 8px 24px -10px rgba(16, 185, 129, 0.25)'
            : '0 8px 22px -12px rgba(5, 150, 105, 0.24)'
          : undefined,
      }}
    >
      {offer.badgeText?.trim() && (
        <div
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
          style={{
            backgroundColor: isDark ? `${accent}30` : `${accent}18`,
            color: accent,
          }}
        >
          <span>{offer.badgeText}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-xl bg-white border border-neutral-200 p-1 shrink-0 overflow-hidden">
            <SafeImage
              src={offer.image}
              alt={offer.title}
              className="w-full h-full object-contain rounded-lg"
            />
          </div>
          <div
            className={`font-bold text-sm sm:text-base leading-snug ${
              isDark ? 'text-zinc-100' : 'text-neutral-900'
            }`}
          >
            {offer.title}
          </div>
        </div>

        <div className="text-right shrink-0 tabular-nums space-y-0.5">
          <div
            className={`text-lg sm:text-xl font-extrabold leading-none ${
              isDark ? 'text-emerald-400' : 'text-emerald-700'
            }`}
          >
            {toBnDigits(offer.offerPrice)} টাকা
          </div>
          {regularPrice > offer.offerPrice && (
            <div
              className={`text-xs sm:text-sm ${
                isDark ? 'text-zinc-400' : 'text-neutral-500'
              }`}
            >
              <DiagonalCrossPrice text={`${toBnDigits(regularPrice)} টাকা`} />
            </div>
          )}
          {savings > 0 && (
            <div
              className={`relative overflow-hidden inline-flex items-center px-2.5 py-0.5 rounded-md bg-gradient-to-r from-rose-600 via-red-500 to-rose-600 text-white text-[11px] font-bold shadow-xs ${
                !shouldReduceMotion ? 'animate-badge-pulse' : ''
              }`}
            >
              {!shouldReduceMotion && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden animate-cta-sheen"
                >
                  <span className="block h-full w-1/2 mx-auto bg-gradient-to-r from-transparent via-white/55 to-transparent -skew-x-12" />
                </span>
              )}
              <span className="relative z-10">
                {toBnDigits(savings)} টাকা কম
              </span>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {selected ? (
          <motion.div
            key="selected-confirmation"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.22 }}
            className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-semibold leading-relaxed ${
              isDark
                ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                : 'bg-emerald-50/90 border-emerald-200 text-emerald-800'
            }`}
          >
            {busy ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>অর্ডার আপডেট হচ্ছে...</span>
              </span>
            ) : (
              <span>{confirmationText}</span>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="unselected-cta"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="border-t border-dashed pt-2.5 flex items-center justify-between gap-2.5"
            style={{
              borderColor: isDark ? `${accent}55` : `${accent}50`,
            }}
          >
            <span
              className="text-xs sm:text-sm font-bold leading-snug"
              style={{ color: accent }}
            >
              {offer.promptText}
            </span>

            <div className="relative inline-flex shrink-0">
              {!busy && !shouldReduceMotion && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-xl border-2 border-emerald-500/70 animate-offer-halo"
                />
              )}
              <motion.button
                type="button"
                disabled={busy}
                whileTap={
                  busy || shouldReduceMotion ? undefined : { scale: 0.96 }
                }
                onClick={onToggle}
                className={`relative overflow-hidden px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border-2 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-75 disabled:cursor-wait shadow-[0_4px_14px_-4px_rgba(5,150,105,0.35)] ${
                  !busy && !shouldReduceMotion ? 'animate-offer-invite' : ''
                } ${
                  isDark
                    ? 'bg-zinc-900 border-emerald-500 text-emerald-400 hover:bg-emerald-950/60'
                    : 'bg-white border-emerald-600 text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                {!busy && !shouldReduceMotion && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden animate-cta-sheen"
                  >
                    <span className="block h-full w-1/3 mx-auto bg-gradient-to-r from-transparent via-emerald-400/25 to-transparent -skew-x-12" />
                  </span>
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {busy && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                  <span>
                    {busy ? 'আপডেট হচ্ছে...' : offer.buttonText}
                  </span>
                </span>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  page,
  plugins,
  highlightOffers = [],
  previewMode = false,
  embeddedPreview = false,
  focusSection = null,
  onExitPreview,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const themeMeta = getThemeMeta(page.theme);
  const isDark = themeMeta.isDark;
  const accent = page.accentColor || themeMeta.defaultAccent;
  const effectiveLayout = page.layoutVariant || themeMeta.layoutVariant || 'classic-center';
  const brandDisplayMode = page.brandDisplayMode || 'watermark';
  const headlineTextColor = page.headlineTextColor?.trim() || (isDark ? '#F4F4F5' : '#111827');
  const highlightColor = page.headlineHighlightColor?.trim() || accent;
  const highlightStyle = page.headlineHighlightStyle || 'color';
  const heroCtaAnimation: ButtonAnimationType =
    page.heroCtaAnimation || page.buttonAnimation || 'sway';
  const midCtaAnimation: ButtonAnimationType =
    page.midCtaAnimation || (heroCtaAnimation === 'tap-press' ? 'ripple-ring' : 'tap-press');
  const confirmCtaAnimation: ButtonAnimationType =
    page.confirmCtaAnimation || 'ripple-ring';
  const heroCtaGlow: ButtonGlowIntensity =
    page.heroCtaGlow || page.buttonGlowIntensity || 'strong';
  const midCtaGlow: ButtonGlowIntensity =
    page.midCtaGlow || page.buttonGlowIntensity || 'strong';
  const confirmCtaGlow: ButtonGlowIntensity =
    page.confirmCtaGlow || page.buttonGlowIntensity || 'strong';
  const showHeroCta = page.showHeroCta ?? true;
  const heroCtaColor = page.heroCtaColor || accent;
  const showMidCta = page.showMidCta ?? true;
  const midCtaText = page.midCtaText || page.ctaText;
  const midCtaColor = page.midCtaColor || accent;
  const midCtaStyle = page.midCtaStyle === 'solid' ? 'checkout-solid' : 'dark-bordered';
  const confirmCtaText = page.confirmCtaText || 'কনফার্ম অর্ডার';
  const confirmCtaColor = page.confirmCtaColor || accent;
  const confirmCtaShape: ConfirmButtonShape = page.confirmCtaShape || 'rounded-rect';

  const billingLang = page.billingLanguage || 'both';
  const billingCopy = useMemo(() => {
    if (billingLang === 'en') {
      return {
        quantityLabel: 'Quantity:',
        freeLabel: 'Free',
        billingHeading: 'Billing details',
        nameLabel: 'First name',
        namePlaceholder: 'Enter your full name',
        phoneLabel: 'Phone',
        phonePlaceholder: '01XXXXXXXXX',
        addressLabel: 'Street address',
        addressPlaceholder: 'House number, road, area & district',
        shippingHeading: 'Shipping',
        orderSummaryTitle: 'Your order',
        colProduct: 'Product',
        colSubtotal: 'Subtotal',
        rowRegular: 'Regular Price',
        rowDiscount: 'Discount',
        rowOffer: 'Offer Price',
        rowDelivery: 'Delivery Charge',
        rowTotal: 'Subtotal',
        bkashLabel: 'bKash Payment Gateway',
        bkashTrxPlaceholder: 'bKash TrxID (Optional)',
        codLabel: 'Cash on delivery',
      };
    }
    if (billingLang === 'bn') {
      return {
        quantityLabel: 'পরিমাণ:',
        freeLabel: 'ফ্রি',
        billingHeading: 'ক্রেতার তথ্য',
        nameLabel: 'আপনার নাম',
        namePlaceholder: 'আপনার সম্পূর্ণ নাম লিখুন',
        phoneLabel: 'মোবাইল নাম্বার',
        phonePlaceholder: '01XXXXXXXXX',
        addressLabel: 'আপনার সম্পূর্ণ ঠিকানা',
        addressPlaceholder: 'বাসা নং, রোড, এলাকা, থানা ও জেলা লিখুন',
        shippingHeading: 'ডেলিভারি এরিয়া নির্বাচন করুন',
        orderSummaryTitle: 'আপনার অর্ডার সামারি',
        colProduct: 'পণ্য',
        colSubtotal: 'মোট',
        rowRegular: 'রেগুলার মূল্য',
        rowDiscount: 'ডিসকাউন্ট ছাড়',
        rowOffer: 'অফার মূল্য',
        rowDelivery: 'ডেলিভারি চার্জ',
        rowTotal: 'সর্বমোট বিল',
        bkashLabel: 'বিকাশ পেমেন্ট',
        bkashTrxPlaceholder: 'বিকাশ TrxID (ঐচ্ছিক)',
        codLabel: 'ক্যাশ অন ডেলিভারি (পণ্য হাতে পেয়ে টাকা দিন)',
      };
    }
    if (billingLang === 'custom') {
      return {
        quantityLabel: 'পরিমাণ (Quantity):',
        freeLabel: 'ফ্রি',
        billingHeading: page.billingHeading?.trim() || 'আপনার তথ্য দিন',
        nameLabel: page.billingNameLabel?.trim() || 'আপনার নাম',
        namePlaceholder: 'আপনার সম্পূর্ণ নাম লিখুন',
        phoneLabel: page.billingPhoneLabel?.trim() || 'মোবাইল নাম্বার',
        phonePlaceholder: '01XXXXXXXXX',
        addressLabel: page.billingAddressLabel?.trim() || 'আপনার সম্পূর্ণ ঠিকানা',
        addressPlaceholder: 'বাসা নং, রোড, এলাকা, থানা ও জেলা লিখুন',
        shippingHeading: 'ডেলিভারি এরিয়া',
        orderSummaryTitle: page.orderSummaryTitle?.trim() || 'আপনার অর্ডার সামারি',
        colProduct: 'পণ্য',
        colSubtotal: 'মূল্য',
        rowRegular: 'রেগুলার মূল্য',
        rowDiscount: 'ডিসকাউন্ট ছাড়',
        rowOffer: 'অফার মূল্য',
        rowDelivery: 'ডেলিভারি চার্জ',
        rowTotal: 'সর্বমোট বিল',
        bkashLabel: 'বিকাশ পেমেন্ট (bKash)',
        bkashTrxPlaceholder: 'bKash TrxID (ঐচ্ছিক)',
        codLabel: 'ক্যাশ অন ডেলিভারি',
      };
    }
    // 'both': Smart bilingual matching (Bengali & English blended naturally where suitable)
    return {
      quantityLabel: 'পরিমাণ (Quantity):',
      freeLabel: 'ফ্রি',
      billingHeading: 'Billing details',
      nameLabel: 'First name',
      namePlaceholder: 'আপনার সম্পূর্ণ নাম লিখুন',
      phoneLabel: 'Phone',
      phonePlaceholder: '01XXXXXXXXX',
      addressLabel: 'Street address',
      addressPlaceholder:
        'House number and street name (যেমন: বাড়ি ১২, রোড ৪, মিরপুর ১০, ঢাকা)',
      shippingHeading: 'Shipping',
      orderSummaryTitle: 'Your order',
      colProduct: 'Product',
      colSubtotal: 'Subtotal',
      rowRegular: 'Regular Price',
      rowDiscount: 'Discount',
      rowOffer: 'Offer Price',
      rowDelivery: 'Delivery Charge',
      rowTotal: 'Subtotal',
      bkashLabel: 'bKash Payment Gateway',
      bkashTrxPlaceholder: 'bKash TrxID (ঐচ্ছিক)',
      codLabel: 'Cash on delivery',
    };
  }, [
    billingLang,
    page.billingHeading,
    page.billingNameLabel,
    page.billingPhoneLabel,
    page.billingAddressLabel,
    page.orderSummaryTitle,
  ]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const checkoutRef = useRef<HTMLDivElement | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    page.variants[0]?.id || ''
  );
  const [selectedOfferIds, setSelectedOfferIds] = useState<string[]>([]);
  const [togglingOfferId, setTogglingOfferId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [shippingZone, setShippingZone] = useState<'inside' | 'outside'>('inside');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'bkash'>(
    page.codEnabled ? 'cod' : 'bkash'
  );
  const [bkashTrxId, setBkashTrxId] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [streetAddress, setStreetAddress] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [orderSuccessModalOpen, setOrderSuccessModalOpen] = useState(false);
  const [downloadingVoucher, setDownloadingVoucher] = useState(false);
  const [voucherDownloaded, setVoucherDownloaded] = useState(false);
  const [voucherError, setVoucherError] = useState('');
  const [duplicateModal, setDuplicateModal] = useState<DuplicateModalData | null>(null);
  const [zoomState, setZoomState] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [infoModal, setInfoModal] = useState<'highlights' | 'reviews' | null>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [liveStockOverrides, setLiveStockOverrides] = useState<
    Record<string, number>
  >({});
  const {
    transitionActive,
    transitionAccent,
    triggerTransition,
  } = useTransitionFeedback(accent);

  useEffect(() => {
    if (!transitionActive && togglingOfferId) {
      setTogglingOfferId(null);
    }
  }, [transitionActive, togglingOfferId]);

  // Sync variant selection if page changes
  useEffect(() => {
    setSelectedVariantId(page.variants[0]?.id || '');
    setSelectedOfferIds([]);
    setQuantity(1);
    setLiveStockOverrides({});
    setConfirmedOrder(null);
    setOrderSuccessModalOpen(false);
    setVoucherDownloaded(false);
    setVoucherError('');
    setFormError('');
    setCouponInput('');
    setAppliedCouponCode('');
    setCouponFeedback(null);
  }, [page.id]);

  // Clear overrides if admin live-edits variants in preview
  useEffect(() => {
    setLiveStockOverrides({});
    if (
      page.variants.length > 0 &&
      !page.variants.some((v) => v.id === selectedVariantId)
    ) {
      setSelectedVariantId(page.variants[0].id);
    }
  }, [page.variants, selectedVariantId]);

  // Keep selected highlight offer IDs valid against active offers list
  useEffect(() => {
    const validIds = new Set(
      (highlightOffers || []).filter((o) => o.enabled).map((o) => o.id)
    );
    setSelectedOfferIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [highlightOffers]);

  // Scroll smoothly inside embedded preview when admin focuses a section
  useEffect(() => {
    if (!embeddedPreview || !focusSection || !containerRef.current) return;
    const el = containerRef.current.querySelector(
      `[data-preview-section="${focusSection}"]`
    );
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [embeddedPreview, focusSection]);

  // Live countdown timer state
  const [secondsLeft, setSecondsLeft] = useState<number>(
    Math.max(1, page.countdownHours || 12) * 3600 + 24 * 60 + 26
  );

  useEffect(() => {
    setSecondsLeft(Math.max(1, page.countdownHours || 12) * 3600 + 24 * 60 + 26);
  }, [page.id, page.countdownHours]);

  useEffect(() => {
    if (!page.countdownEnabled) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 12 * 3600));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [page.countdownEnabled]);

  // Sticky mobile bar visibility
  useEffect(() => {
    if (!plugins?.stickyOrderBar.enabled) {
      setShowStickyBar(false);
      return;
    }
    const handleScroll = () => {
      const y = window.scrollY;
      const checkoutTop = checkoutRef.current?.offsetTop ?? 99999;
      setShowStickyBar(y > 260 && y + window.innerHeight < checkoutTop + 180);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [plugins?.stickyOrderBar.enabled]);

  // Optional Meta Pixel ViewContent hook
  useEffect(() => {
    if (!plugins?.pixelTracking?.enabled) return;
    const win = window as unknown as {
      fbq?: (...args: unknown[]) => void;
    };
    if (plugins.pixelTracking.metaPixelId && typeof win.fbq === 'function') {
      win.fbq('track', 'ViewContent', {
        content_name: page.brandName,
        value: page.variants[0]?.offerPrice || 0,
        currency: 'BDT',
      });
    }
  }, [page.id, page.brandName, page.variants, plugins?.pixelTracking]);

  const liveVariants = useMemo(
    () =>
      page.variants.map((v) =>
        liveStockOverrides[v.id] !== undefined
          ? { ...v, stock: liveStockOverrides[v.id] }
          : v
      ),
    [page.variants, liveStockOverrides]
  );

  const activeVariant = useMemo(
    () =>
      liveVariants.find((v) => v.id === selectedVariantId) || liveVariants[0],
    [liveVariants, selectedVariantId]
  );

  const galleryImages = useMemo(() => {
    if (page.heroImages.length > 0) return page.heroImages;
    if (activeVariant?.image) return [activeVariant.image];
    return [];
  }, [page.heroImages, activeVariant?.image]);

  const activeHighlightOffers = useMemo(
    () => (highlightOffers || []).filter((o) => o.enabled),
    [highlightOffers]
  );

  const selectedAddons = useMemo(
    () => activeHighlightOffers.filter((o) => selectedOfferIds.includes(o.id)),
    [activeHighlightOffers, selectedOfferIds]
  );

  const toggleHighlightOffer = (offerId: string) => {
    setTogglingOfferId(offerId);
    triggerTransition({
      durationMs: 180,
      accentColor: '#059669',
      onSwitch: () => {
        setSelectedOfferIds((prev) =>
          prev.includes(offerId)
            ? prev.filter((id) => id !== offerId)
            : [...prev, offerId]
        );
        setTogglingOfferId(null);
      },
    });
  };

  const renderOffersAt = (placement: HighlightOfferPlacement) => {
    const matched = activeHighlightOffers.filter(
      (o) => o.placement === placement
    );
    if (matched.length === 0) return null;
    return (
      <div className="space-y-3">
        {matched.map((offer) => (
          <HighlightOfferCard
            key={offer.id}
            offer={offer}
            selected={selectedOfferIds.includes(offer.id)}
            busy={togglingOfferId === offer.id}
            onToggle={() => toggleHighlightOffer(offer.id)}
            accent={accent}
            isDark={isDark}
          />
        ))}
      </div>
    );
  };

  const unitRegular = activeVariant?.regularPrice || 0;
  const unitOffer = activeVariant?.offerPrice || 0;
  const unitSavings = Math.max(0, unitRegular - unitOffer);
  const savingsPct =
    unitRegular > 0 ? Math.round((unitSavings / unitRegular) * 100) : 0;

  const mainRegularTotal = unitRegular * quantity;
  const mainOfferSubtotal = unitOffer * quantity;
  const addonRegularTotal = selectedAddons.reduce(
    (sum, item) => sum + Math.max(item.regularPrice, item.offerPrice),
    0
  );
  const addonOfferTotal = selectedAddons.reduce(
    (sum, item) => sum + Math.max(0, item.offerPrice),
    0
  );
  const addonDiscountTotal = selectedAddons.reduce(
    (sum, item) => sum + Math.max(0, item.regularPrice - item.offerPrice),
    0
  );

  const combinedRegularTotal = mainRegularTotal + addonRegularTotal;
  const offerSubtotalBeforeCoupon = mainOfferSubtotal + addonOfferTotal;
  const couponCfg = plugins?.couponCode;
  const couponDiscount = useMemo(() => {
    if (!couponCfg?.enabled || !appliedCouponCode) return 0;
    if (couponCfg.code.trim().toUpperCase() !== appliedCouponCode) return 0;
    if (offerSubtotalBeforeCoupon < Math.max(0, Number(couponCfg.minOrderAmount) || 0)) {
      return 0;
    }
    if (couponCfg.discountType === 'percent') {
      const pct = Math.min(100, Math.max(0, Number(couponCfg.discountValue) || 0));
      return Math.round((offerSubtotalBeforeCoupon * pct) / 100);
    }
    return Math.min(
      offerSubtotalBeforeCoupon,
      Math.max(0, Math.round(Number(couponCfg.discountValue) || 0))
    );
  }, [couponCfg, appliedCouponCode, offerSubtotalBeforeCoupon]);

  const offerSubtotal = Math.max(0, offerSubtotalBeforeCoupon - couponDiscount);
  const discountTotal = unitSavings * quantity + addonDiscountTotal + couponDiscount;
  const rawShippingFee =
    shippingZone === 'outside' ? page.shippingOutsideFee : page.shippingInsideFee;
  const shippingFee =
    page.freeShippingThreshold > 0 && offerSubtotal >= page.freeShippingThreshold
      ? 0
      : rawShippingFee;
  const grandTotal = offerSubtotal + shippingFee;

  const handleApplyCoupon = () => {
    if (!couponCfg?.enabled) return;
    const entered = couponInput.trim().toUpperCase();
    const target = couponCfg.code.trim().toUpperCase();
    if (!entered) {
      setCouponFeedback({ type: 'error', text: 'প্রোমো কোড লিখুন।' });
      return;
    }
    if (entered !== target) {
      setAppliedCouponCode('');
      setCouponFeedback({ type: 'error', text: 'সঠিক কুপন কোড নয়।' });
      return;
    }
    const minReq = Math.max(0, Number(couponCfg.minOrderAmount) || 0);
    if (offerSubtotalBeforeCoupon < minReq) {
      setAppliedCouponCode('');
      setCouponFeedback({
        type: 'error',
        text: `এই কুপনের জন্য কমপক্ষে ${minReq.toLocaleString()}${page.currencySymbol} অর্ডার প্রয়োজন।`,
      });
      return;
    }
    setAppliedCouponCode(target);
    setCouponFeedback({
      type: 'success',
      text: `কুপন "${target}" যুক্ত হয়েছে!`,
    });
  };

  const countdownParts = useMemo(() => {
    const hrs = Math.floor(secondsLeft / 3600);
    const mins = Math.floor((secondsLeft % 3600) / 60);
    const secs = secondsLeft % 60;
    return {
      hrs: String(hrs).padStart(2, '0'),
      mins: String(mins).padStart(2, '0'),
      secs: String(secs).padStart(2, '0'),
    };
  }, [secondsLeft]);

  const videoEmbed = useMemo(() => parseVideoEmbedUrl(page.videoUrl), [page.videoUrl]);

  const scrollToCheckout = () => {
    checkoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderHighlightedHeadline = () => {
    const highlight = page.headlineHighlight?.trim();
    if (!highlight || !page.headline.includes(highlight)) {
      return <span>{page.headline}</span>;
    }
    const parts = page.headline.split(highlight);
    const renderSpan = () => {
      if (highlightStyle === 'badge') {
        return (
          <span
            style={{
              color: highlightColor,
              backgroundColor: `${highlightColor}1A`,
              boxShadow: `0 0 0 1px ${highlightColor}38`,
            }}
            className="inline-block px-2.5 py-0.5 mx-0.5 rounded-xl font-extrabold"
          >
            {highlight}
          </span>
        );
      }
      if (highlightStyle === 'underline') {
        return (
          <span
            style={{ color: highlightColor }}
            className="relative inline-block font-extrabold"
          >
            {highlight}
            <span
              aria-hidden="true"
              className="absolute left-0 right-0 -bottom-0.5 h-[3.5px] rounded-full opacity-85"
              style={{ backgroundColor: highlightColor }}
            />
          </span>
        );
      }
      if (highlightStyle === 'gradient') {
        const secondStop =
          highlightColor.toLowerCase() === accent.toLowerCase() ? '#F59E0B' : accent;
        return (
          <span
            className="inline-block font-extrabold bg-clip-text text-transparent"
            style={{
              backgroundImage: `linear-gradient(120deg, ${highlightColor}, ${secondStop})`,
            }}
          >
            {highlight}
          </span>
        );
      }
      return (
        <span style={{ color: highlightColor }} className="relative inline-block">
          {highlight}
        </span>
      );
    };

    return (
      <>
        {parts[0]}
        {renderSpan()}
        {parts.slice(1).join(highlight)}
      </>
    );
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!activeVariant) {
      setFormError('অনুগ্রহ করে একটি পণ্যের ভ্যারিয়েন্ট নির্বাচন করুন।');
      return;
    }
    if (activeVariant.stock < quantity) {
      setFormError('দুঃখিত, নির্বাচিত ভ্যারিয়েন্টের পর্যাপ্ত স্টক নেই।');
      return;
    }
    if (!customerName.trim()) {
      setFormError('অনুগ্রহ করে আপনার নাম লিখুন।');
      return;
    }
    if (!customerPhone.trim()) {
      setFormError('অনুগ্রহ করে আপনার মোবাইল নাম্বার লিখুন।');
      return;
    }
    if (!streetAddress.trim()) {
      setFormError('অনুগ্রহ করে আপনার ডেলিভারি ঠিকানা লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageId: page.id,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          streetAddress: streetAddress.trim(),
          countryRegion: 'Bangladesh',
          variantId: activeVariant.id,
          quantity,
          selectedOfferIds,
          couponCode: couponDiscount > 0 ? appliedCouponCode : undefined,
          shippingZone,
          paymentMethod,
          bkashTrxId: bkashTrxId.trim(),
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setFormError(
          `সার্ভার API সংযোগ পাওয়া যায়নি। সরাসরি অর্ডার করতে কল করুন: ${page.brandPhone}`
        );
        return;
      }

      const data = await response.json();

      if (response.status === 409 && data.code === 'DUPLICATE_ACTIVE_ORDER') {
        setDuplicateModal({
          title: data.title,
          message: data.message,
          callPhone: data.callPhone || page.brandPhone,
          whatsappNumber: data.whatsappNumber || page.whatsappNumber,
          cooldownHours: data.cooldownHours,
          previousOrder: data.previousOrder || null,
        });
        return;
      }

      if (!response.ok) {
        setFormError(data.error || 'অর্ডার সাবমিট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
        return;
      }

      if (typeof data.updatedVariantStock === 'number' && activeVariant) {
        setLiveStockOverrides((prev) => ({
          ...prev,
          [activeVariant.id]: Math.max(0, data.updatedVariantStock),
        }));
      }
      setConfirmedOrder(data.order as Order);
      setVoucherDownloaded(false);
      setVoucherError('');
      setOrderSuccessModalOpen(true);
    } catch {
      setFormError('নেটওয়ার্ক সমস্যা হয়েছে। দয়া করে ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadVoucher = async () => {
    if (!confirmedOrder || downloadingVoucher) return;
    setDownloadingVoucher(true);
    setVoucherError('');
    try {
      await downloadOrderVoucherPdf(confirmedOrder, page);
      setVoucherDownloaded(true);
    } catch {
      setVoucherError('ভাউচার পিডিএফ তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setDownloadingVoucher(false);
    }
  };

  const canvasStyle: React.CSSProperties = {
    backgroundColor: isDark
      ? '#09090B'
      : page.theme === 'emerald-trust'
        ? '#FAF9F6'
        : page.theme === 'cobalt-direct'
          ? '#F8FAFC'
          : page.theme === 'crimson-flash'
            ? '#FFFBF7'
            : page.theme === 'minimal-nordic'
              ? '#FAFAFA'
              : '#FFFFFF',
    color: isDark ? '#F4F4F5' : '#111827',
  };

  const cardClass = isDark
    ? 'bg-zinc-900/95 border border-zinc-800 text-zinc-100'
    : 'bg-white border border-neutral-200/90 text-neutral-900 shadow-sm';

  const glassCardClass = isDark
    ? 'relative overflow-hidden bg-zinc-900/75 backdrop-blur-md border border-white/10 text-zinc-100 shadow-lg'
    : 'relative overflow-hidden bg-white/85 backdrop-blur-md border border-neutral-200/90 text-neutral-900 shadow-md';

  const subtleSurfaceClass = isDark
    ? 'bg-zinc-900/90 backdrop-blur-md border border-zinc-800'
    : page.theme === 'emerald-trust'
      ? 'bg-emerald-50/75 backdrop-blur-md border border-emerald-900/10'
      : page.theme === 'cobalt-direct'
        ? 'bg-blue-50/65 backdrop-blur-md border border-blue-900/10'
        : page.theme === 'crimson-flash'
          ? 'bg-red-50/65 backdrop-blur-md border border-red-900/10'
          : page.theme === 'minimal-nordic'
            ? 'bg-slate-100/80 backdrop-blur-md border border-slate-200'
            : 'bg-orange-50/65 backdrop-blur-md border border-orange-900/10';

  const inputClass = isDark
    ? 'w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-base text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2'
    : 'w-full rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-base text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2';

  const toWaDigits = (num: string) => {
    const d = num.replace(/[^\d]/g, '');
    return d.startsWith('0') && d.length === 11 ? `88${d}` : d;
  };
  const whatsappHref = `https://wa.me/${toWaDigits(page.whatsappNumber)}`;
  const telHref = `tel:${page.brandPhone.replace(/[^\d+]/g, '')}`;

  const isEditorialSerif =
    page.theme === 'emerald-trust' || page.theme === 'obsidian-luxury';

  const sectionRevealProps = shouldReduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 14 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.1 },
        transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] as const },
      };

  return (
    <div
      ref={containerRef}
      style={canvasStyle}
      className={`relative min-h-screen font-bengali ${embeddedPreview ? 'pb-8' : 'pb-20 md:pb-10'}`}
    >
      {/* Preview Banner ONLY shown when admin explicitly previews full-screen from Admin Studio */}
      {previewMode && !embeddedPreview && onExitPreview && (
        <div className="sticky top-0 z-50 bg-neutral-950 text-white px-4 py-2.5 flex items-center justify-between border-b border-neutral-800 text-sm">
          <div className="flex items-center gap-3">
            <span className="font-medium">প্রিভিউ মোড: {page.brandName}</span>
            <span className="text-neutral-400 hidden sm:inline">
              থিম: {themeMeta.name} · লিংক: /p/{page.slug}
            </span>
          </div>
          <button
            type="button"
            onClick={onExitPreview}
            className="px-3.5 py-1.5 rounded-lg bg-white text-neutral-900 font-semibold text-xs hover:bg-neutral-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            অ্যাডমিন প্যানেলে ফিরুন
          </button>
        </div>
      )}

      {/* Top Promo Announcement Banner Plugin */}
      {plugins?.promoBanner?.enabled && plugins.promoBanner.text && (
        <div
          style={{
            backgroundColor: plugins.promoBanner.bgColor || '#111827',
            color: plugins.promoBanner.textColor || '#FFFFFF',
          }}
          className="px-4 py-2 text-center text-xs sm:text-sm font-medium border-b border-black/10"
        >
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-center gap-2">
            <span>{plugins.promoBanner.text}</span>
          </div>
        </div>
      )}

      {/* Refined Ultra-Compact Watermark Brand Signature */}
      {brandDisplayMode !== 'hidden' && (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-2 flex items-center justify-between">
          {brandDisplayMode === 'watermark' ? (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-[0.18em] border select-none ${
                isDark
                  ? 'border-white/10 bg-white/[0.03] text-zinc-400/80'
                  : 'border-neutral-900/10 bg-neutral-900/[0.025] text-neutral-500/80'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full opacity-75"
                style={{ backgroundColor: accent }}
              />
              <span>{page.brandName}</span>
            </span>
          ) : (
            <span
              className={`text-[11px] font-semibold tracking-wider opacity-60 ${
                isDark ? 'text-zinc-400' : 'text-neutral-500'
              }`}
            >
              {page.brandName}
            </span>
          )}
        </div>
      )}

      {/* Main Single-Product Conversion Container (Compact Rhythm) */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-1 space-y-3.5 sm:space-y-4">
        {/* 1. Special Offer Kicker + Main Headline + Curved Underline */}
        <motion.section
          data-preview-section="hero"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="text-center space-y-2.5"
        >
          {page.kickerText && (
            <motion.div
              initial={shouldReduceMotion ? false : { scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.32 }}
              className={`relative overflow-hidden inline-flex items-center gap-2 px-4 py-1 rounded-full text-xs sm:text-sm font-semibold ${
                isDark
                  ? 'bg-zinc-900 border border-zinc-700 text-zinc-100'
                  : 'bg-neutral-950 text-white'
              }`}
            >
              {!shouldReduceMotion && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden animate-cta-sheen"
                >
                  <span className="block h-full w-1/3 mx-auto bg-gradient-to-r from-transparent via-white/25 to-transparent -skew-x-12" />
                </span>
              )}
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: accent }}
              />
              <span>{page.kickerText}</span>
            </motion.div>
          )}

          <h1
            className={`mx-auto max-w-3xl text-[clamp(1.75rem,4.1vw,2.95rem)] font-bold leading-[1.22] tracking-tight ${
              isEditorialSerif ? 'font-display-serif' : ''
            }`}
            style={{ color: headlineTextColor, textWrap: 'balance' }}
          >
            {renderHighlightedHeadline()}
          </h1>

          {/* Graceful curved underline right below headline, followed immediately by product flyer */}
          <div className="flex justify-center pt-0.5">
            <svg
              viewBox="0 0 280 20"
              className="w-56 sm:w-72 h-4"
              fill="none"
              aria-hidden="true"
            >
              <motion.path
                d="M6 16C74 2 206 2 274 16"
                stroke={highlightColor}
                strokeWidth="4.2"
                strokeLinecap="round"
                initial={shouldReduceMotion ? false : { pathLength: 0, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.85, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
          </div>
        </motion.section>

        {/* 2. Pure Animated Flyer Showcase — Layout-Aware per Theme / Layout Variant */}
        <motion.section
          data-preview-section="media"
          initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className={
            effectiveLayout === 'split-left' || effectiveLayout === 'split-right'
              ? `${cardClass} rounded-3xl p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch`
              : effectiveLayout === 'editorial-minimal'
                ? `${cardClass} rounded-3xl p-3.5 sm:p-6 space-y-4`
                : `${cardClass} rounded-2xl p-3.5 sm:p-5 space-y-4`
          }
        >
          {(effectiveLayout === 'split-left' || effectiveLayout === 'split-right') ? (
            <>
              <div
                className={`lg:col-span-7 ${
                  effectiveLayout === 'split-right' ? 'lg:order-2' : 'lg:order-1'
                }`}
              >
                <FlyerCarousel
                  images={galleryImages}
                  brandName={page.brandName}
                  accent={accent}
                  isDark={isDark}
                  aspectClass="aspect-[4/4.2] lg:aspect-[4/3.5]"
                />
              </div>
              <div
                className={`lg:col-span-5 flex flex-col justify-between gap-4 py-1 ${
                  effectiveLayout === 'split-right' ? 'lg:order-1' : 'lg:order-2'
                }`}
              >
                <div className="space-y-3">
                  <div
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider"
                    style={{ backgroundColor: `${accent}15`, color: accent }}
                  >
                    Direct Offer · Limited Stock
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold leading-snug">
                    {activeVariant?.name || page.brandName}
                  </h2>
                  <div className="flex items-baseline gap-3 tabular-nums">
                    <span
                      className="text-3xl font-extrabold"
                      style={{ color: accent }}
                    >
                      {toBnDigits(unitOffer)} {page.currencySymbol}
                    </span>
                    {unitRegular > unitOffer && (
                      <DiagonalCrossPrice
                        text={`${toBnDigits(unitRegular)} ${page.currencySymbol}`}
                        className={`text-lg font-bold ${
                          isDark ? 'text-zinc-400' : 'text-neutral-500'
                        }`}
                      />
                    )}
                  </div>
                  {page.subheadline && (
                    <p
                      className={`text-xs sm:text-sm leading-relaxed ${
                        isDark ? 'text-zinc-300' : 'text-neutral-600'
                      }`}
                    >
                      {page.subheadline}
                    </p>
                  )}
                  <ul
                    className={`space-y-2 pt-2 border-t ${
                      isDark ? 'border-zinc-800' : 'border-neutral-200'
                    }`}
                  >
                    {page.features.slice(0, 3).map((feat, idx) => (
                      <li
                        key={idx}
                        className={`flex items-start gap-2 text-sm ${
                          isDark ? 'text-zinc-200' : 'text-neutral-700'
                        }`}
                      >
                        <Check className="w-4 h-4 mt-0.5 shrink-0" style={{ color: accent }} />
                        <span>{feat.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2.5">
                  {showHeroCta && (
                    <AnimatedOrderButton
                      label={page.ctaText}
                      onClick={scrollToCheckout}
                      accent={heroCtaColor}
                      variant="hero-sway"
                      animationType={heroCtaAnimation}
                      glowIntensity={heroCtaGlow}
                      className="w-full"
                    />
                  )}
                  <div
                    className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs ${
                      isDark ? 'text-zinc-400' : 'text-neutral-600'
                    }`}
                  >
                    {page.trustPoints.map((pt, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5" style={{ color: accent }} />
                        {pt}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : effectiveLayout === 'editorial-minimal' ? (
            <>
              {/* Editorial Compact Header Ribbon: Variant + Live Offer Price */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 pb-3 border-b ${
                  isDark ? 'border-zinc-800' : 'border-neutral-200/80'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
                    {page.kickerText || 'Exclusive Edition'}
                  </div>
                  <div className="font-bold text-base sm:text-lg truncate">
                    {activeVariant?.name || page.brandName}
                  </div>
                </div>
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  {unitRegular > unitOffer && (
                    <DiagonalCrossPrice
                      text={`${toBnDigits(unitRegular)}${page.currencySymbol}`}
                      className="text-sm font-semibold opacity-60"
                    />
                  )}
                  <span
                    className="text-2xl sm:text-3xl font-extrabold"
                    style={{ color: accent }}
                  >
                    {toBnDigits(unitOffer)} {page.currencySymbol}
                  </span>
                </div>
              </div>

              <div className="max-w-3xl mx-auto">
                <FlyerCarousel
                  images={galleryImages}
                  brandName={page.brandName}
                  accent={accent}
                  isDark={isDark}
                  aspectClass="aspect-[4/4.2] sm:aspect-[16/9.5]"
                />
              </div>

              <div className="max-w-lg mx-auto flex flex-col items-center space-y-2.5 text-center pt-1">
                {showHeroCta && (
                  <AnimatedOrderButton
                    label={page.ctaText}
                    onClick={scrollToCheckout}
                    accent={heroCtaColor}
                    variant="hero-sway"
                    animationType={heroCtaAnimation}
                    glowIntensity={heroCtaGlow}
                  />
                )}

                <div
                  className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs sm:text-sm ${
                    isDark ? 'text-zinc-300' : 'text-neutral-600'
                  }`}
                >
                  {page.trustPoints.map((pt, i) => (
                    <span key={i} className="inline-flex items-center gap-1.5">
                      <Check className="w-4 h-4" style={{ color: accent }} />
                      <span>{pt}</span>
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="max-w-3xl mx-auto">
                <FlyerCarousel
                  images={galleryImages}
                  brandName={page.brandName}
                  accent={accent}
                  isDark={isDark}
                  aspectClass="aspect-[4/4.2] sm:aspect-[16/10]"
                />
              </div>

              <div className="max-w-lg mx-auto flex flex-col items-center space-y-2 text-center">
                {showHeroCta && (
                  <AnimatedOrderButton
                    label={page.ctaText}
                    onClick={scrollToCheckout}
                    accent={heroCtaColor}
                    variant="hero-sway"
                    animationType={heroCtaAnimation}
                    glowIntensity={heroCtaGlow}
                  />
                )}

                <div
                  className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs sm:text-sm ${
                    isDark ? 'text-zinc-300' : 'text-neutral-600'
                  }`}
                >
                  {page.trustPoints.map((pt, i) => (
                    <span key={i} className="inline-flex items-center gap-1.5">
                      <Check className="w-4 h-4" style={{ color: accent }} />
                      <span>{pt}</span>
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
        </motion.section>

        {/* 3. Optional Product Video Showcase */}
        {videoEmbed && (
          <motion.section
            {...sectionRevealProps}
            className={`${cardClass} rounded-2xl p-4 sm:p-5 space-y-3`}
          >
            <div className="flex items-center justify-center gap-2 text-base font-bold">
              <Play className="w-5 h-5" style={{ color: accent }} />
              <span>প্রোডাক্ট ভিডিও রিভিউ দেখুন</span>
            </div>
            <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
              {videoEmbed.type === 'youtube' ? (
                <iframe
                  src={videoEmbed.src}
                  title={`${page.brandName} Product Video`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  src={videoEmbed.src}
                  controls
                  className="w-full h-full object-contain"
                />
              )}
            </div>
          </motion.section>
        )}

        {/* 4. Compact Premium Countdown + Regular (Hand-Drawn Curved X) vs Offer Price + Dark Bouncing Button */}
        <motion.section
          data-preview-section="offer"
          {...sectionRevealProps}
          className={`${glassCardClass} rounded-3xl p-3.5 sm:p-5 text-center space-y-3`}
          style={{
            borderColor: isDark ? 'rgba(255,255,255,0.12)' : `${accent}35`,
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 inset-x-10 h-40 rounded-full blur-3xl opacity-20"
            style={{ backgroundColor: accent }}
          />

          {page.countdownEnabled && (() => {
            const countdownBadgeText = (page.countdownLabel ?? 'LIMITED TIME OFFER').trim();
            const countdownLang = page.countdownLanguage === 'en' ? 'en' : 'bn';
            return (
              <div className="relative z-10 space-y-2.5">
                <div className="flex flex-col items-center gap-1">
                  {countdownBadgeText && (
                    <div
                      className="relative overflow-hidden inline-flex items-center justify-center px-4 py-1.5 rounded-full text-white font-extrabold text-xs sm:text-sm tracking-wider shadow-md"
                      style={{ backgroundColor: accent }}
                    >
                      <span>{countdownBadgeText}</span>
                    </div>
                  )}
                  <p
                    className={`text-xs font-medium ${
                      isDark ? 'text-zinc-300' : 'text-neutral-600'
                    }`}
                  >
                    অফার শেষ হওয়ার আগেই অর্ডার কনফার্ম করুন — স্টক সীমিত!
                  </p>
                </div>

                {/* Crisp, slightly shorter countdown boxes with bold readable numbers */}
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5 max-w-[290px] mx-auto">
                  {[
                    { val: countdownParts.hrs, label: countdownLang === 'en' ? 'Hours' : 'ঘণ্টা' },
                    { val: countdownParts.mins, label: countdownLang === 'en' ? 'Minutes' : 'মিনিট' },
                    { val: countdownParts.secs, label: countdownLang === 'en' ? 'Seconds' : 'সেকেন্ড' },
                  ].map((box, idx) => (
                    <motion.div
                      key={box.label}
                      animate={
                        idx === 2 && !shouldReduceMotion
                          ? { scale: [1, 1.04, 1] }
                          : undefined
                      }
                      transition={{ duration: 1, repeat: Infinity }}
                      style={{
                        background: `linear-gradient(155deg, ${accent}, ${accent}DD)`,
                        boxShadow: `0 6px 16px -6px ${accent}75`,
                      }}
                      className="relative overflow-hidden rounded-xl py-1.5 sm:py-2 px-2 text-white border border-white/25"
                    >
                      <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/10" />
                      <div className="relative z-10 text-2xl sm:text-3xl font-bold tabular-nums leading-none tracking-tight">
                        {countdownLang === 'en' ? box.val : toBnDigits(box.val)}
                      </div>
                      <div className="relative z-10 text-[10px] sm:text-[11px] font-medium opacity-95 mt-0.5 leading-tight">
                        {box.label}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Price Comparison with Curved Hand-Drawn X Cross */}
          <div className="relative z-10 space-y-2">
            {unitSavings > 0 && (
              <motion.div
                animate={shouldReduceMotion ? undefined : { scale: [1, 1.03, 1] }}
                transition={{ duration: 2.2, repeat: Infinity }}
                className="inline-flex items-center gap-2 px-3.5 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-bold shadow-sm tabular-nums"
              >
                <span>
                  এখনই অর্ডারে {toBnDigits(unitSavings)} টাকা সাশ্রয়
                  {savingsPct > 0 ? ` (${toBnDigits(savingsPct)}% ছাড়!)` : '!'}
                </span>
              </motion.div>
            )}

            <div
              className={`pt-2.5 border-t ${
                isDark ? 'border-zinc-800' : 'border-neutral-200/80'
              } grid grid-cols-2 divide-x ${
                isDark ? 'divide-zinc-800' : 'divide-neutral-200/80'
              } max-w-xl mx-auto items-center`}
            >
              <div className="px-2 space-y-0.5">
                <div
                  className={`text-xs sm:text-sm font-medium ${
                    isDark ? 'text-zinc-300' : 'text-neutral-600'
                  }`}
                >
                  রেগুলার মূল্য:
                </div>
                <div
                  className={`text-xl sm:text-3xl font-semibold tabular-nums ${
                    isDark ? 'text-zinc-300' : 'text-neutral-600'
                  }`}
                >
                  <DiagonalCrossPrice text={`${toBnDigits(unitRegular)} টাকা`} />
                </div>
              </div>
              <div className="px-2 space-y-0.5">
                <div
                  className={`text-xs sm:text-sm font-semibold ${
                    isDark ? 'text-zinc-200' : 'text-neutral-700'
                  }`}
                >
                  আজকের অফার মূল্য:
                </div>
                <div
                  className="text-2xl sm:text-4xl font-bold tabular-nums"
                  style={{ color: accent }}
                >
                  {toBnDigits(unitOffer)} টাকা
                </div>
              </div>
            </div>
          </div>

          {showMidCta && (
            <div className="relative z-10 max-w-lg mx-auto space-y-1.5">
              <p
                className={`max-w-[270px] sm:max-w-xs mx-auto text-[11px] sm:text-xs font-medium opacity-75 flex items-center justify-center gap-1 ${
                  isDark ? 'text-zinc-300' : 'text-neutral-700'
                }`}
              >
                <span>এই অফারটি নিতে এখনই অর্ডার করুন</span>
                <motion.span
                  animate={shouldReduceMotion ? undefined : { y: [0, 2.5, 0] }}
                  transition={{ duration: 1.3, repeat: Infinity }}
                >
                  <ArrowDown className="w-3.5 h-3.5 shrink-0" style={{ color: midCtaColor }} />
                </motion.span>
              </p>
              <AnimatedOrderButton
                label={midCtaText}
                onClick={scrollToCheckout}
                accent={midCtaColor}
                variant={midCtaStyle}
                animationType={midCtaAnimation}
                glowIntensity={midCtaGlow}
                className="rounded-full"
              />
            </div>
          )}
        </motion.section>

        {activeHighlightOffers.some((o) => o.placement === 'below-offer-box') && (
          <section className="max-w-3xl mx-auto">
            {renderOffersAt('below-offer-box')}
          </section>
        )}

        {/* 5. Compact Direct Call & WhatsApp Support Bar (Directly Under Dark Order Button & Above Order Form) */}
        <motion.section
          data-preview-section="support"
          {...sectionRevealProps}
          className={`${subtleSurfaceClass} max-w-lg mx-auto rounded-3xl px-3.5 py-2.5 sm:px-4 sm:py-3 text-center space-y-2`}
        >
          <p className="text-xs sm:text-sm font-bold">
            অর্ডার নিয়ে কোনো প্রশ্ন? সরাসরি কথা বলুন
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <motion.a
              whileHover={shouldReduceMotion ? undefined : { scale: 1.018, y: -1 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
              href={telHref}
              style={{
                backgroundColor: accent,
                boxShadow:
                  heroCtaGlow === 'none' && midCtaGlow === 'none'
                    ? undefined
                    : `0 8px 20px -8px ${accent}75`,
              }}
              className="relative overflow-hidden flex items-center gap-2 px-3 py-2 rounded-full text-white hover:opacity-95 transition-opacity"
            >
              <span className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" style={{ color: accent }} />
              </span>
              <span className="text-left min-w-0">
                <span className="block text-[10px] sm:text-[11px] opacity-90 leading-tight truncate">
                  কল করুন
                </span>
                <span className="block text-xs sm:text-sm font-bold font-mono-tabular leading-tight truncate">
                  {page.brandPhone}
                </span>
              </span>
            </motion.a>

            <motion.a
              whileHover={shouldReduceMotion ? undefined : { scale: 1.018, y: -1 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              style={{
                boxShadow:
                  heroCtaGlow === 'none' && midCtaGlow === 'none'
                    ? undefined
                    : '0 8px 20px -8px rgba(5, 150, 105, 0.55)',
              }}
              className="relative overflow-hidden flex items-center gap-2 px-3 py-2 rounded-full bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
            >
              <span className="w-8 h-8 rounded-full bg-white flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4 text-emerald-600" />
              </span>
              <span className="text-left min-w-0">
                <span className="block text-[10px] sm:text-[11px] opacity-90 leading-tight truncate">
                  হোয়াটসঅ্যাপ করুন
                </span>
                <span className="block text-xs sm:text-sm font-bold font-mono-tabular leading-tight truncate">
                  {page.whatsappNumber}
                </span>
              </span>
            </motion.a>
          </div>
        </motion.section>

        {/* 6. Checkout Form */}
        <motion.section
          data-preview-section="checkout"
          {...sectionRevealProps}
          ref={checkoutRef}
          id="checkout-section"
          className="space-y-3"
        >
          <div className="text-center space-y-1.5">
            {page.checkoutSubtitle && (
              <span
                className="inline-block px-3.5 py-1 rounded-full text-xs font-bold"
                style={{
                  backgroundColor: isDark ? '#27272A' : `${accent}18`,
                  color: accent,
                }}
              >
                {page.checkoutSubtitle}
              </span>
            )}
            <h2
              className={`text-2xl sm:text-3xl font-semibold tracking-tight ${
                isEditorialSerif ? 'font-display-serif' : ''
              }`}
            >
              {page.checkoutTitle}
            </h2>
            <div className="flex justify-center">
              <motion.div
                animate={shouldReduceMotion ? undefined : { y: [0, 4, 0] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                className="w-9 h-9 rounded-full text-white flex items-center justify-center shadow"
                style={{ backgroundColor: accent }}
              >
                <ArrowDown className="w-4 h-4" />
              </motion.div>
            </div>
          </div>

          {confirmedOrder ? (
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className={`${cardClass} rounded-2xl p-5 sm:p-7 max-w-2xl mx-auto space-y-5`}
            >
              <div className="text-center space-y-2.5">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-bold text-emerald-700">
                  ধন্যবাদ! আপনার অর্ডারটি সফলভাবে গৃহীত হয়েছে
                </h3>
                <p className={isDark ? 'text-zinc-300' : 'text-neutral-600'}>
                  অর্ডার আইডি:{' '}
                  <span className="font-mono-tabular font-bold">
                    #{confirmedOrder.id}
                  </span>{' '}
                  — আমাদের প্রতিনিধি খুব শীঘ্রই কল করে অর্ডারটি কনফার্ম করবেন।
                </p>
              </div>

              <div
                className={`rounded-xl border p-4 space-y-2 text-sm ${
                  isDark
                    ? 'bg-zinc-950 border-zinc-800'
                    : 'bg-neutral-50 border-neutral-200'
                }`}
              >
                <div className="flex justify-between">
                  <span className="text-neutral-500">ক্রেতার নাম:</span>
                  <span className="font-semibold">{confirmedOrder.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">মোবাইল:</span>
                  <span className="font-mono-tabular font-semibold">
                    {confirmedOrder.customerPhone}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-neutral-500 shrink-0">পণ্য:</span>
                  <div className="text-right space-y-0.5">
                    <div className="font-semibold">
                      {confirmedOrder.variantName} ({confirmedOrder.unitOfferPrice}
                      {page.currencySymbol}) × {confirmedOrder.quantity}
                    </div>
                    {(confirmedOrder.addonItems || []).map((addon) => (
                      <div
                        key={addon.id}
                        className="text-xs font-semibold text-emerald-600"
                      >
                        + {addon.title} ({addon.offerPrice}
                        {page.currencySymbol}) × {addon.quantity}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">ঠিকানা:</span>
                  <span className="font-medium text-right max-w-xs">
                    {confirmedOrder.streetAddress}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-neutral-200/70 text-base font-bold">
                  <span>সর্বমোট পরিশোধযোগ্য:</span>
                  <span className="tabular-nums" style={{ color: accent }}>
                    {confirmedOrder.grandTotal.toLocaleString()} {page.currencySymbol}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                {plugins?.whatsappConfirm?.enabled && (
                  <a
                    href={`${whatsappHref}?text=${encodeURIComponent(
                      `Hello ${page.brandName}, I placed order #${confirmedOrder.id} for ${confirmedOrder.variantName} (${confirmedOrder.unitOfferPrice}${page.currencySymbol}) × ${confirmedOrder.quantity}${
                        confirmedOrder.addonItems?.length
                          ? ` + ${confirmedOrder.addonItems
                              .map((a) => `${a.title} (${a.offerPrice}${page.currencySymbol})`)
                              .join(' + ')}`
                          : ''
                      }, Total: ${confirmedOrder.grandTotal}${page.currencySymbol}.`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 text-white font-semibold text-center hover:bg-emerald-700 transition-colors"
                  >
                    হোয়াটসঅ্যাপে অর্ডার কনফার্ম করুন
                  </a>
                )}
                <button
                  type="button"
                  disabled={downloadingVoucher}
                  onClick={handleDownloadVoucher}
                  style={{ backgroundColor: accent }}
                  className="flex-1 py-3 px-4 rounded-xl text-white font-bold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60 cursor-pointer"
                >
                  {downloadingVoucher ? (
                    <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {downloadingVoucher
                      ? 'ভাউচার তৈরি হচ্ছে...'
                      : 'অর্ডার ভাউচার ডাউনলোড (PDF)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrderSuccessModalOpen(true)}
                  className={`py-3 px-4 rounded-xl font-semibold border cursor-pointer ${
                    isDark
                      ? 'border-zinc-700 hover:bg-zinc-800'
                      : 'border-neutral-300 hover:bg-neutral-50'
                  }`}
                >
                  কনফার্মেশন পপআপ দেখুন
                </button>
              </div>
            </motion.div>
          ) : (
            <form
              onSubmit={handlePlaceOrder}
              className={`${cardClass} rounded-2xl p-3.5 sm:p-6 max-w-3xl mx-auto space-y-4`}
            >
              {/* Compact Single-Line Highlighted Social Proof Bar */}
              {page.socialProofText && (
                <div
                  className={`relative overflow-hidden rounded-xl px-2 sm:px-4 py-1.5 text-center text-[10.5px] min-[375px]:text-[11.5px] sm:text-sm font-semibold border flex items-center justify-center gap-1.5 ${
                    isDark
                      ? 'bg-zinc-950 border-amber-500/30 text-amber-200'
                      : 'bg-orange-50 border-orange-200/90 text-neutral-900 shadow-xs'
                  }`}
                >
                  {!shouldReduceMotion && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden animate-cta-sheen"
                    >
                      <span className="block h-full w-1/3 mx-auto bg-gradient-to-r from-transparent via-white/50 to-transparent -skew-x-12" />
                    </span>
                  )}
                  <span className="relative z-10 leading-tight">
                    {page.socialProofText.split(/([০-৯0-9]+\+?\s*(?:জন)?)/g).map((part, i) =>
                      /^[০-৯0-9]+\+?\s*(?:জন)?$/.test(part) ? (
                        <span
                          key={i}
                          className="font-bold"
                          style={{ color: accent }}
                        >
                          {part}
                        </span>
                      ) : (
                        <React.Fragment key={i}>{part}</React.Fragment>
                      )
                    )}
                  </span>
                </div>
              )}

              {/* Variant Selector */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold">
                    প্রোডাক্ট ও ভ্যারিয়েন্ট নির্বাচন করুন
                  </h3>
                  {activeVariant && (
                    <span
                      className={`text-xs font-medium tabular-nums ${
                        activeVariant.stock > 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {activeVariant.stock > 0
                        ? `স্টকে আছে: ${activeVariant.stock}টি`
                        : 'স্টক শেষ'}
                    </span>
                  )}
                </div>

                {/* Low-Stock Urgency Alert Plugin */}
                {plugins?.urgencyAlerts?.enabled &&
                  activeVariant &&
                  activeVariant.stock > 0 &&
                  activeVariant.stock <=
                    Math.max(1, plugins.urgencyAlerts.lowStockThreshold || 12) && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 flex items-center gap-2">
                      <Flame className="w-4 h-4 text-orange-600 shrink-0" />
                      <span>
                        {plugins.urgencyAlerts.lowStockLabel.replaceAll(
                          '{stock}',
                          String(activeVariant.stock)
                        )}
                      </span>
                    </div>
                  )}

                <div className="space-y-2.5">
                  {liveVariants.map((variant) => {
                    const isSelected = variant.id === activeVariant?.id;
                    const savings = Math.max(
                      0,
                      variant.regularPrice - variant.offerPrice
                    );
                    const outOfStock = variant.stock <= 0;
                    return (
                      <motion.div
                        key={variant.id}
                        whileHover={
                          outOfStock || shouldReduceMotion
                            ? undefined
                            : { y: -1 }
                        }
                        whileTap={
                          outOfStock || shouldReduceMotion
                            ? undefined
                            : { scale: 0.995 }
                        }
                        onClick={() => {
                          if (outOfStock || variant.id === activeVariant?.id) return;
                          triggerTransition({
                            durationMs: 180,
                            accentColor: accent,
                            onSwitch: () => setSelectedVariantId(variant.id),
                          });
                        }}
                        className={`rounded-2xl border-2 p-3 sm:p-3.5 flex items-center justify-between gap-3 transition-colors ${
                          outOfStock
                            ? 'opacity-60 cursor-not-allowed border-neutral-200'
                            : 'cursor-pointer'
                        }`}
                        style={{
                          borderColor: isSelected
                            ? accent
                            : isDark
                              ? '#27272A'
                              : '#E5E7EB',
                          backgroundColor: isSelected
                            ? isDark
                              ? 'rgba(255,255,255,0.03)'
                              : `${accent}08`
                            : 'transparent',
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0"
                            style={{
                              borderColor: isSelected ? accent : '#9CA3AF',
                            }}
                          >
                            {isSelected && (
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: accent }}
                              />
                            )}
                          </span>

                          <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden bg-white border border-neutral-200 shrink-0">
                            <SafeImage
                              src={variant.image}
                              alt={variant.name}
                              className="w-full h-full object-contain p-1"
                            />
                            <button
                              type="button"
                              aria-label="Zoom product photo"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setZoomState({
                                  images: page.variants.map((v) => v.image),
                                  index: page.variants.findIndex(
                                    (v) => v.id === variant.id
                                  ),
                                  title: variant.name,
                                });
                              }}
                              style={{ backgroundColor: accent }}
                              className="absolute bottom-0.5 right-0.5 w-6 h-6 rounded-full text-white flex items-center justify-center shadow hover:scale-105 transition-transform cursor-pointer"
                            >
                              <Search className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="min-w-0 space-y-0.5">
                            <div className="font-bold text-sm sm:text-base leading-snug">
                              {variant.name}
                            </div>
                            <div
                              className={`text-xs tabular-nums ${
                                isDark ? 'text-zinc-400' : 'text-neutral-500'
                              }`}
                            >
                              {outOfStock
                                ? 'স্টক শেষ'
                                : `× ${isSelected ? quantity : 1}`}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 space-y-0.5 tabular-nums">
                          <div
                            className="text-lg font-bold"
                            style={{ color: accent }}
                          >
                            {variant.offerPrice.toLocaleString()}
                            {page.currencySymbol}
                          </div>
                          {variant.regularPrice > variant.offerPrice && (
                            <div
                              className={`text-xs ${
                                isDark ? 'text-zinc-400' : 'text-neutral-600'
                              }`}
                            >
                              <DiagonalCrossPrice
                                text={`${variant.regularPrice.toLocaleString()}${page.currencySymbol}`}
                              />
                            </div>
                          )}
                          {savings > 0 && (
                            <div className="inline-block text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                              Save {savings.toLocaleString()} Taka
                            </div>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>

                {/* Quantity Stepper */}
                {activeVariant && activeVariant.stock > 0 && (
                  <div className="flex items-center justify-between pt-1">
                    <span
                      className={`text-sm font-medium ${
                        isDark ? 'text-zinc-300' : 'text-neutral-700'
                      }`}
                    >
                      {billingCopy.quantityLabel}
                    </span>
                    <div
                      className={`inline-flex items-center rounded-xl border ${
                        isDark
                          ? 'border-zinc-700 bg-zinc-950'
                          : 'border-neutral-300 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (quantity <= 1) return;
                          triggerTransition({
                            durationMs: 140,
                            accentColor: accent,
                            onSwitch: () => setQuantity((q) => Math.max(1, q - 1)),
                          });
                        }}
                        className="w-9 h-9 flex items-center justify-center hover:opacity-75 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-9 text-center font-bold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const maxQty = Math.min(activeVariant.stock, 20);
                          if (quantity >= maxQty) return;
                          triggerTransition({
                            durationMs: 140,
                            accentColor: accent,
                            onSwitch: () =>
                              setQuantity((q) =>
                                Math.min(activeVariant.stock, 20, q + 1)
                              ),
                          });
                        }}
                        className="w-9 h-9 flex items-center justify-center hover:opacity-75 cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {renderOffersAt('below-variants')}

              {/* Billing Details */}
              <div className="space-y-3.5 pt-2 border-t border-neutral-200/70">
                <h3 className="text-lg sm:text-xl font-bold">{billingCopy.billingHeading}</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="block text-sm font-semibold">
                      {billingCopy.nameLabel} <span style={{ color: accent }}>*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={billingCopy.namePlaceholder}
                      className={inputClass}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-sm font-semibold">
                      {billingCopy.phoneLabel} <span style={{ color: accent }}>*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder={billingCopy.phonePlaceholder}
                      className={`${inputClass} font-mono-tabular`}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-semibold">
                    {billingCopy.addressLabel} <span style={{ color: accent }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={streetAddress}
                    onChange={(e) => setStreetAddress(e.target.value)}
                    placeholder={billingCopy.addressPlaceholder}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Shipping Zone Selector */}
              <div className="space-y-2.5 pt-2 border-t border-neutral-200/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg sm:text-xl font-bold">{billingCopy.shippingHeading}</h3>
                  {plugins?.promoBanner?.enabled &&
                    plugins.promoBanner.showFreeShippingProgress &&
                    page.freeShippingThreshold > 0 && (
                      <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                        {offerSubtotal >= page.freeShippingThreshold
                          ? 'ফ্রি ডেলিভারি আনলক হয়েছে!'
                          : `আর মাত্র ${(page.freeShippingThreshold - offerSubtotal).toLocaleString()}${page.currencySymbol} যোগ করলে ফ্রি ডেলিভারি`}
                      </span>
                    )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      {
                        key: 'inside' as const,
                        label: page.shippingInsideLabel,
                        fee: page.shippingInsideFee,
                      },
                      {
                        key: 'outside' as const,
                        label: page.shippingOutsideLabel,
                        fee: page.shippingOutsideFee,
                      },
                    ] as const
                  ).map((zone) => {
                    const selected = shippingZone === zone.key;
                    const isFree =
                      page.freeShippingThreshold > 0 &&
                      offerSubtotal >= page.freeShippingThreshold;
                    return (
                      <motion.button
                        key={zone.key}
                        type="button"
                        whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                        onClick={() => {
                          if (shippingZone === zone.key) return;
                          triggerTransition({
                            durationMs: 160,
                            accentColor: accent,
                            onSwitch: () => setShippingZone(zone.key),
                          });
                        }}
                        className="rounded-2xl border-2 p-3 sm:p-3.5 text-center space-y-0.5 transition-colors cursor-pointer"
                        style={{
                          borderColor: selected
                            ? accent
                            : isDark
                              ? '#27272A'
                              : '#E5E7EB',
                          backgroundColor: selected
                            ? isDark
                              ? 'rgba(255,255,255,0.03)'
                              : `${accent}0A`
                            : 'transparent',
                        }}
                      >
                        <div className="text-sm sm:text-base font-bold">
                          {zone.label}
                        </div>
                        <div
                          className="text-lg font-bold tabular-nums"
                          style={{ color: accent }}
                        >
                          {isFree ? billingCopy.freeLabel : `${zone.fee}${page.currencySymbol}`}
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Your Order Summary Table */}
              <div className="space-y-3 pt-2 border-t border-neutral-200/70">
                <h3 className="text-lg sm:text-xl font-bold">{billingCopy.orderSummaryTitle}</h3>

                {renderOffersAt('above-order-summary')}

                <div
                  className={`rounded-2xl overflow-hidden border ${
                    isDark ? 'border-zinc-800' : 'border-neutral-200'
                  }`}
                >
                  <div className="bg-neutral-950 text-white px-4 py-2.5 flex items-center justify-between text-sm font-bold">
                    <span>{billingCopy.colProduct}</span>
                    <span>{billingCopy.colSubtotal}</span>
                  </div>

                  {activeVariant && (
                    <div
                      className={`divide-y ${
                        isDark ? 'divide-zinc-800' : 'divide-neutral-200'
                      }`}
                    >
                      <div className="p-3.5 flex items-center justify-between gap-2.5 sm:gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <SafeImage
                            src={activeVariant.image}
                            alt={activeVariant.name}
                            className="w-12 h-12 rounded-lg object-contain bg-white border border-neutral-200 p-0.5 shrink-0"
                          />
                          <div className="min-w-0 font-semibold text-sm leading-snug">
                            {activeVariant.name}
                          </div>
                        </div>
                        <div
                          className={`text-xs sm:text-sm font-medium tabular-nums shrink-0 ${
                            isDark ? 'text-zinc-400' : 'text-neutral-500'
                          }`}
                        >
                          × {quantity}
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          {unitRegular > unitOffer && (
                            <div
                              className={`text-xs ${
                                isDark ? 'text-zinc-400' : 'text-neutral-600'
                              }`}
                            >
                              <DiagonalCrossPrice
                                text={`${mainRegularTotal.toLocaleString()}${page.currencySymbol}`}
                              />
                            </div>
                          )}
                          <div className="font-bold">
                            {mainOfferSubtotal.toLocaleString()}
                            {page.currencySymbol}
                          </div>
                        </div>
                      </div>

                      {selectedAddons.map((addon) => {
                        const addonReg = Math.max(addon.regularPrice, addon.offerPrice);
                        const isRemoving = togglingOfferId === addon.id;
                        return (
                          <div
                            key={addon.id}
                            className="p-3.5 flex items-center justify-between gap-2.5 sm:gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <SafeImage
                                src={addon.image}
                                alt={addon.title}
                                className="w-11 h-11 rounded-lg object-contain bg-white border border-neutral-200 p-0.5 shrink-0"
                              />
                              <div className="min-w-0 font-semibold text-sm leading-snug">
                                {addon.title}
                              </div>
                            </div>
                            <div
                              className={`text-xs sm:text-sm font-medium tabular-nums shrink-0 ${
                                isDark ? 'text-zinc-400' : 'text-neutral-500'
                              }`}
                            >
                              × 1
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <div className="text-right tabular-nums">
                                {addonReg > addon.offerPrice && (
                                  <div
                                    className={`text-xs ${
                                      isDark ? 'text-zinc-400' : 'text-neutral-500'
                                    }`}
                                  >
                                    <DiagonalCrossPrice
                                      text={`${addonReg.toLocaleString()}${page.currencySymbol}`}
                                    />
                                  </div>
                                )}
                                <div className="font-bold">
                                  {addon.offerPrice.toLocaleString()}
                                  {page.currencySymbol}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isRemoving}
                                onClick={() => toggleHighlightOffer(addon.id)}
                                aria-label={`${addon.title} বাদ দিন`}
                                title="অর্ডার থেকে বাদ দিন"
                                className={`w-7 h-7 rounded-full border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-70 disabled:cursor-wait ${
                                  isDark
                                    ? 'border-rose-500/60 bg-zinc-900 hover:bg-rose-950/60 text-rose-400'
                                    : 'border-rose-300 bg-white hover:bg-rose-50 text-rose-500'
                                }`}
                              >
                                {isRemoving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <X className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {/* Checkout Coupon Code Input */}
                      {couponCfg?.enabled && couponCfg.code.trim() && (
                        <div className="px-4 py-2.5 space-y-2 bg-neutral-50/70">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold inline-flex items-center gap-1.5 text-neutral-700">
                              <Tag className="w-3.5 h-3.5" style={{ color: accent }} />
                              <span>কুপন কোড</span>
                            </span>
                            {couponCfg.helperText && (
                              <span className="text-[11px] text-neutral-500">
                                {couponCfg.helperText}
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={couponInput}
                              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                              placeholder={`কোড লিখুন (যেমন: ${couponCfg.code})`}
                              className="flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-mono-tabular uppercase text-neutral-900"
                            />
                            {appliedCouponCode ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setAppliedCouponCode('');
                                  setCouponInput('');
                                  setCouponFeedback(null);
                                }}
                                className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-neutral-700 cursor-pointer"
                              >
                                সরান
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={handleApplyCoupon}
                                style={{ backgroundColor: accent }}
                                className="px-3.5 py-1.5 rounded-lg text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                              >
                                অ্যাপ্লাই
                              </button>
                            )}
                          </div>
                          {couponFeedback && (
                            <p
                              className={`text-[11px] font-semibold ${
                                couponFeedback.type === 'success'
                                  ? 'text-emerald-700'
                                  : 'text-red-600'
                              }`}
                            >
                              {couponFeedback.text}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="px-4 py-2 flex justify-between text-sm tabular-nums">
                        <span className={isDark ? 'text-zinc-400' : 'text-neutral-600'}>
                          {billingCopy.rowRegular}
                        </span>
                        <span className={isDark ? 'text-zinc-300' : 'text-neutral-600'}>
                          <DiagonalCrossPrice
                            text={`${combinedRegularTotal.toLocaleString()}${page.currencySymbol}`}
                          />
                        </span>
                      </div>

                      {couponDiscount > 0 && (
                        <div className="px-4 py-2 flex justify-between text-sm tabular-nums text-fuchsia-700 font-semibold">
                          <span>কুপন ছাড় ({appliedCouponCode})</span>
                          <span>
                            − {couponDiscount.toLocaleString()}
                            {page.currencySymbol}
                          </span>
                        </div>
                      )}

                      {discountTotal > 0 && (
                        <div className="px-4 py-2 flex justify-between text-sm tabular-nums text-emerald-600 font-medium">
                          <span>{billingCopy.rowDiscount}</span>
                          <span>
                            − {discountTotal.toLocaleString()}
                            {page.currencySymbol}
                          </span>
                        </div>
                      )}

                      <div className="px-4 py-2 flex justify-between text-sm tabular-nums">
                        <span className={isDark ? 'text-zinc-400' : 'text-neutral-600'}>
                          {billingCopy.rowOffer}
                        </span>
                        <span className="font-semibold">
                          {offerSubtotal.toLocaleString()}
                          {page.currencySymbol}
                        </span>
                      </div>

                      <div className="px-4 py-2 flex justify-between text-sm tabular-nums">
                        <span className={isDark ? 'text-zinc-400' : 'text-neutral-600'}>
                          {billingCopy.rowDelivery}
                        </span>
                        <span className="font-semibold">
                          {shippingFee}
                          {page.currencySymbol}
                        </span>
                      </div>

                      <div
                        className="px-4 py-3 flex justify-between items-center text-base sm:text-lg font-bold tabular-nums"
                        style={{
                          backgroundColor: isDark ? '#18181B' : `${accent}0F`,
                        }}
                      >
                        <span>{billingCopy.rowTotal}</span>
                        <span style={{ color: accent }}>
                          {grandTotal.toLocaleString()}
                          {page.currencySymbol}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Payment Options */}
              <div className="space-y-2.5">
                {page.bkashEnabled && (
                  <div
                    onClick={() => {
                      if (paymentMethod === 'bkash') return;
                      triggerTransition({
                        durationMs: 150,
                        accentColor: '#E2136E',
                        onSwitch: () => setPaymentMethod('bkash'),
                      });
                    }}
                    className="rounded-2xl border-2 p-3.5 cursor-pointer space-y-2 transition-all"
                    style={{
                      borderColor:
                        paymentMethod === 'bkash'
                          ? '#E2136E'
                          : isDark
                            ? '#27272A'
                            : '#E5E7EB',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span
                          className="w-5 h-5 rounded-full border-2 flex items-center justify-center"
                          style={{
                            borderColor:
                              paymentMethod === 'bkash' ? '#E2136E' : '#9CA3AF',
                          }}
                        >
                          {paymentMethod === 'bkash' && (
                            <span className="w-2.5 h-2.5 rounded-full bg-[#E2136E]" />
                          )}
                        </span>
                        <span className="font-bold text-sm sm:text-base">
                          {billingCopy.bkashLabel}
                        </span>
                      </div>
                      <span className="text-xs font-extrabold text-[#E2136E]">
                        bKash
                      </span>
                    </div>

                    {paymentMethod === 'bkash' && (
                      <div className="space-y-2 pt-1 pl-8">
                        <p
                          className={`text-xs ${
                            isDark ? 'text-zinc-400' : 'text-neutral-600'
                          }`}
                        >
                          {page.bkashNote}{' '}
                          {page.bkashNumber && (
                            <span className="font-mono-tabular font-bold">
                              ({page.bkashNumber})
                            </span>
                          )}
                        </p>
                        <input
                          type="text"
                          value={bkashTrxId}
                          onChange={(e) => setBkashTrxId(e.target.value)}
                          placeholder={billingCopy.bkashTrxPlaceholder}
                          className={`${inputClass} py-2 text-sm font-mono-tabular`}
                        />
                      </div>
                    )}
                  </div>
                )}

                {page.codEnabled && (
                  <div
                    onClick={() => {
                      if (paymentMethod === 'cod') return;
                      triggerTransition({
                        durationMs: 150,
                        accentColor: accent,
                        onSwitch: () => setPaymentMethod('cod'),
                      });
                    }}
                    className="rounded-2xl border-2 p-3.5 cursor-pointer space-y-2 transition-all"
                    style={{
                      borderColor:
                        paymentMethod === 'cod'
                          ? accent
                          : isDark
                            ? '#27272A'
                            : '#E5E7EB',
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-5 h-5 rounded-full border-2 flex items-center justify-center"
                        style={{
                          borderColor: paymentMethod === 'cod' ? accent : '#9CA3AF',
                        }}
                      >
                        {paymentMethod === 'cod' && (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: accent }}
                          />
                        )}
                      </span>
                      <span className="font-bold text-sm sm:text-base">
                        {billingCopy.codLabel}
                      </span>
                    </div>
                    {page.codNote && (
                      <div
                        className={`ml-8 rounded-lg px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                          isDark
                            ? 'bg-zinc-950 text-zinc-300'
                            : 'bg-neutral-100 text-neutral-700'
                        }`}
                      >
                        {page.codNote}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {renderOffersAt('before-confirm-btn')}

              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700">
                  {formError}
                </div>
              )}

              <AnimatedOrderButton
                type="submit"
                loading={submitting}
                disabled={submitting || !activeVariant || activeVariant.stock <= 0}
                accent={confirmCtaColor}
                variant="checkout-solid"
                animationType={confirmCtaAnimation}
                glowIntensity={confirmCtaGlow}
                icon="lock"
                shape={confirmCtaShape}
                label={
                  submitting
                    ? 'অর্ডার প্রসেস হচ্ছে...'
                    : `${confirmCtaText} ${grandTotal.toLocaleString()}${page.currencySymbol}`
                }
              />
            </form>
          )}
        </motion.section>

        {/* 7. Compact Interactive Buttons Below Confirm Order (Product Highlights & Customer Reviews) */}
        {(page.features.length > 0 ||
          page.faqs.length > 0 ||
          page.reviews.length > 0) && (
          <motion.section
            data-preview-section="proof"
            {...sectionRevealProps}
            className="max-w-3xl mx-auto grid grid-cols-2 gap-2.5 sm:gap-3 pt-0.5"
          >
            {(page.features.length > 0 || page.faqs.length > 0) && (
              <motion.button
                type="button"
                whileHover={shouldReduceMotion ? undefined : { y: -1.5, scale: 1.01 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                onClick={() => setInfoModal('highlights')}
                className={`${glassCardClass} rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                  page.reviews.length === 0 ? 'col-span-2' : ''
                }`}
                style={{
                  borderColor: isDark ? 'rgba(255,255,255,0.14)' : `${accent}38`,
                }}
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs"
                    style={{ backgroundColor: accent }}
                  >
                    <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] sm:text-sm font-bold leading-snug">
                      পণ্যের হাইলাইট
                    </div>
                    <div
                      className={`text-[10px] sm:text-xs leading-tight ${
                        isDark ? 'text-zinc-400' : 'text-neutral-600'
                      }`}
                    >
                      বৈশিষ্ট্য ও বিস্তারিত
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className="w-4 h-4 shrink-0 opacity-70"
                  style={{ color: accent }}
                />
              </motion.button>
            )}

            {page.reviews.length > 0 && (
              <motion.button
                type="button"
                whileHover={shouldReduceMotion ? undefined : { y: -1.5, scale: 1.01 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                onClick={() => setInfoModal('reviews')}
                className={`${glassCardClass} rounded-2xl px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                  page.features.length === 0 && page.faqs.length === 0
                    ? 'col-span-2'
                    : ''
                }`}
                style={{
                  borderColor: isDark ? 'rgba(255,255,255,0.14)' : `${accent}38`,
                }}
              >
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Star className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] sm:text-sm font-bold leading-snug">
                      ক্রেতাদের রিভিউ
                    </div>
                    <div
                      className={`text-[10px] sm:text-xs leading-tight ${
                        isDark ? 'text-zinc-400' : 'text-neutral-600'
                      }`}
                    >
                      ★★★★★ ({toBnDigits(page.reviews.length)}+ মতামত)
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className="w-4 h-4 shrink-0 opacity-70"
                  style={{ color: accent }}
                />
              </motion.button>
            )}
          </motion.section>
        )}
      </main>

      {/* Quiet Compact Public Footer (Page ends cleanly right below Confirm Order & info buttons) */}
      <footer
        className={`mt-5 py-4 border-t text-center text-xs ${
          isDark
            ? 'border-zinc-800 text-zinc-400'
            : 'border-neutral-200 text-neutral-600'
        }`}
      >
        <div className="max-w-5xl mx-auto px-4 space-y-0.5">
          <p className="font-semibold">{page.brandName}</p>
          <p>
            © {new Date().getFullYear()} {page.brandName}. All rights reserved. ·
            হেল্পলাইন: {page.brandPhone}
          </p>
        </div>
      </footer>

      {/* Mobile Sticky Bottom CTA Bar (<= 15% mobile viewport cap) */}
      <AnimatePresence>
        {showStickyBar && !confirmedOrder && (
          <motion.div
            initial={shouldReduceMotion ? false : { y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={shouldReduceMotion ? undefined : { y: 80, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className={`fixed bottom-0 inset-x-0 z-40 md:hidden border-t px-4 py-2.5 flex items-center justify-between gap-3 ${
              isDark
                ? 'bg-zinc-950/95 border-zinc-800 text-white'
                : 'bg-white/95 border-neutral-200 text-neutral-900'
            } backdrop-blur-sm`}
          >
            <div className="min-w-0 tabular-nums">
              <div className="text-xs text-neutral-500 truncate">
                {activeVariant?.name}
              </div>
              <div className="text-base font-bold" style={{ color: accent }}>
                {toBnDigits(unitOffer)} {page.currencySymbol}
              </div>
            </div>
            <motion.button
              type="button"
              onClick={scrollToCheckout}
              animate={
                shouldReduceMotion || heroCtaAnimation === 'none'
                  ? undefined
                  : { scale: [1, 1.045, 1] }
              }
              transition={{ duration: 2, repeat: Infinity }}
              style={{
                background: `linear-gradient(135deg, ${heroCtaColor}, ${heroCtaColor}E6)`,
                boxShadow:
                  heroCtaGlow === 'none'
                    ? undefined
                    : `0 10px 24px -6px ${heroCtaColor}85, 0 0 14px -2px ${heroCtaColor}45`,
              }}
              className="px-6 py-2.5 rounded-full text-white font-bold text-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              {plugins?.stickyOrderBar.label || page.ctaText}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Variant Image Zoom Lightbox Modal */}
      <AnimatePresence>
        {zoomState && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoomState(null)}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={shouldReduceMotion ? false : { scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { scale: 0.94, opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-2xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setZoomState(null)}
                aria-label="Close zoom view"
                className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-neutral-900/80 text-white flex items-center justify-center hover:bg-neutral-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="relative aspect-square bg-white flex items-center justify-center p-4">
                <SafeImage
                  src={zoomState.images[zoomState.index] || ''}
                  alt={zoomState.title}
                  className="max-h-full max-w-full object-contain"
                />

                {zoomState.images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomState((prev) =>
                          prev
                            ? {
                                ...prev,
                                index:
                                  (prev.index - 1 + prev.images.length) %
                                  prev.images.length,
                              }
                            : prev
                        )
                      }
                      aria-label="Previous image"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-neutral-900/75 text-white flex items-center justify-center hover:bg-neutral-900 cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setZoomState((prev) =>
                          prev
                            ? {
                                ...prev,
                                index: (prev.index + 1) % prev.images.length,
                              }
                            : prev
                        )
                      }
                      aria-label="Next image"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-neutral-900/75 text-white flex items-center justify-center hover:bg-neutral-900 cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>

              <div className="px-5 py-3 bg-neutral-50 border-t border-neutral-200 text-sm font-semibold text-neutral-800 text-center">
                {zoomState.title}
                {zoomState.images.length > 1
                  ? ` (${zoomState.index + 1}/${zoomState.images.length})`
                  : ''}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Duplicate / Active Order Protection Modal */}
      <AnimatePresence>
        {duplicateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={shouldReduceMotion ? false : { scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={shouldReduceMotion ? undefined : { scale: 0.92, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="relative max-w-md w-full bg-white text-neutral-900 rounded-3xl p-6 sm:p-7 shadow-2xl text-center space-y-5"
            >
              <button
                type="button"
                onClick={() => setDuplicateModal(null)}
                aria-label="Close modal"
                className="absolute top-4 right-4 w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="w-16 h-16 rounded-full bg-orange-50 flex items-center justify-center mx-auto">
                <Package className="w-8 h-8 text-amber-700" />
              </div>

              <div className="space-y-2">
                <h3 className="text-xl sm:text-2xl font-bold text-neutral-900">
                  {duplicateModal.title}
                </h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  {duplicateModal.message}
                </p>
              </div>

              {/* Compact Summary Preview (Previous + New Order) */}
              <div className="rounded-2xl bg-neutral-50 border border-neutral-200 p-3 text-left text-xs space-y-1.5">
                {duplicateModal.previousOrder && (
                  <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-neutral-200/80">
                    <span className="text-neutral-500 shrink-0">আগের অর্ডার:</span>
                    <span className="font-semibold text-neutral-800 text-right">
                      #{duplicateModal.previousOrder.id} ·{' '}
                      {duplicateModal.previousOrder.variantName}
                      {duplicateModal.previousOrder.unitOfferPrice !== undefined
                        ? ` (${duplicateModal.previousOrder.unitOfferPrice.toLocaleString()}${page.currencySymbol})`
                        : ''}{' '}
                      × {duplicateModal.previousOrder.quantity} (মোট:{' '}
                      {duplicateModal.previousOrder.grandTotal.toLocaleString()}
                      {page.currencySymbol})
                    </span>
                  </div>
                )}
                <div className="flex items-start justify-between gap-2">
                  <span className="text-neutral-500 shrink-0">নতুন অর্ডার:</span>
                  <span className="font-semibold text-neutral-900 text-right">
                    {activeVariant?.name || page.brandName} (
                    {unitOffer.toLocaleString()}
                    {page.currencySymbol}) × {quantity} (মোট:{' '}
                    {grandTotal.toLocaleString()}
                    {page.currencySymbol})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <a
                  href={`tel:${duplicateModal.callPhone.replace(/[^\d+]/g, '')}`}
                  className="py-3 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm flex flex-col items-center justify-center transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-4 h-4" /> Call Now
                  </span>
                  <span className="text-xs font-mono-tabular mt-0.5">
                    {duplicateModal.callPhone}
                  </span>
                </a>
                <a
                  href={`https://wa.me/${toWaDigits(duplicateModal.whatsappNumber)}?text=${encodeURIComponent(
                    (() => {
                      const shippingLabel =
                        shippingZone === 'outside'
                          ? page.shippingOutsideLabel
                          : page.shippingInsideLabel;
                      const payText =
                        paymentMethod === 'bkash'
                          ? `bKash${bkashTrxId.trim() ? ` (${bkashTrxId.trim()})` : ''}`
                          : 'Cash on Delivery';

                      const lines = [
                        `আসসালামু আলাইকুম ${page.brandName}, আমি আরেকটি নতুন অর্ডার কনফার্ম করতে চাচ্ছি (সাইটে আগের অর্ডার চলমান দেখাচ্ছে)।`,
                        '',
                        '📌 *নতুন অর্ডারের সামারি:*',
                        `• পণ্য: ${activeVariant?.name || page.brandName} (${unitOffer}${page.currencySymbol})`,
                        `• পরিমাণ: ${quantity} টি`,
                        `• ডেলিভারি: ${shippingLabel} ${shippingFee}${page.currencySymbol}`,
                        `• সর্বমোট বিল: ${grandTotal}${page.currencySymbol} (${payText})`,
                        `• নাম: ${customerName.trim()}`,
                        `• মোবাইল: ${customerPhone.trim()}`,
                        `• ঠিকানা: ${streetAddress.trim()}`,
                      ];

                      if (duplicateModal.previousOrder) {
                        const prev = duplicateModal.previousOrder;
                        const prevDate = new Date(prev.createdAt).toLocaleString(
                          'en-GB',
                          {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          }
                        );
                        const prevUnitPrice =
                          prev.unitOfferPrice !== undefined
                            ? ` (${prev.unitOfferPrice}${page.currencySymbol})`
                            : '';
                        lines.push(
                          '',
                          '🕒 *আগের অর্ডারের হিস্ট্রি:*',
                          `• অর্ডার আইডি: #${prev.id}`,
                          `• পণ্য: ${prev.variantName}${prevUnitPrice} × ${prev.quantity}`,
                          `• মোট বিল: ${prev.grandTotal}${page.currencySymbol}`,
                          `• স্ট্যাটাস: ${prev.status.toUpperCase()}`,
                          `• সময়: ${prevDate}`
                        );
                      }

                      return lines.join('\n');
                    })()
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex flex-col items-center justify-center transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4" /> WhatsApp
                  </span>
                  <span className="text-xs font-mono-tabular mt-0.5">
                    {duplicateModal.whatsappNumber}
                  </span>
                </a>
              </div>

              <button
                type="button"
                onClick={() => setDuplicateModal(null)}
                className="w-full py-3 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-neutral-800 font-bold text-sm cursor-pointer"
              >
                ঠিক আছে
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive Highlights / Reviews Modal */}
      <AnimatePresence>
        {infoModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setInfoModal(null)}
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={shouldReduceMotion ? false : { scale: 0.94, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { scale: 0.94, opacity: 0, y: 12 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className={`relative max-w-2xl w-full max-h-[85vh] flex flex-col rounded-3xl overflow-hidden shadow-2xl border ${
                isDark
                  ? 'bg-zinc-900 border-zinc-800 text-zinc-100'
                  : 'bg-white border-neutral-200 text-neutral-900'
              }`}
            >
              {/* Modal Top Bar + Quick Switch Tabs */}
              <div
                className={`px-4 sm:px-6 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
                  isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-neutral-200 bg-neutral-50/80'
                }`}
              >
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/5">
                  {(page.features.length > 0 || page.faqs.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (infoModal === 'highlights') return;
                        setInfoModal('highlights');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        infoModal === 'highlights'
                          ? 'text-white shadow-xs'
                          : isDark
                            ? 'text-zinc-300 hover:text-white'
                            : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                      style={
                        infoModal === 'highlights'
                          ? { backgroundColor: accent }
                          : undefined
                      }
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>হাইলাইট ও FAQ</span>
                    </button>
                  )}
                  {page.reviews.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (infoModal === 'reviews') return;
                        setInfoModal('reviews');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        infoModal === 'reviews'
                          ? 'bg-amber-500 text-white shadow-xs'
                          : isDark
                            ? 'text-zinc-300 hover:text-white'
                            : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5 fill-current" />
                      <span>রিভিউ ({toBnDigits(page.reviews.length)})</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setInfoModal(null)}
                  aria-label="Close details"
                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                    isDark
                      ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                      : 'bg-neutral-200/80 hover:bg-neutral-300 text-neutral-700'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Modal Content */}
              <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
                {infoModal === 'highlights' && (
                  <>
                    {page.features.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-lg sm:text-xl font-bold">
                          {page.featuresTitle || 'কেন এই পণ্যটি আপনার সেরা পছন্দ?'}
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {page.features.map((feat, idx) => (
                            <div
                              key={idx}
                              className={`${glassCardClass} rounded-2xl p-3.5 sm:p-4 flex items-start gap-3`}
                              style={{
                                borderColor: isDark
                                  ? 'rgba(255,255,255,0.1)'
                                  : `${accent}28`,
                              }}
                            >
                              <div
                                className="w-8 h-8 rounded-lg text-white font-bold text-xs flex items-center justify-center shrink-0 tabular-nums"
                                style={{ backgroundColor: accent }}
                              >
                                {toBnDigits(`0${idx + 1}`)}
                              </div>
                              <div className="space-y-1">
                                <h4 className="text-sm sm:text-base font-bold leading-snug">
                                  {feat.title}
                                </h4>
                                <p
                                  className={`text-xs sm:text-sm leading-relaxed ${
                                    isDark ? 'text-zinc-300' : 'text-neutral-600'
                                  }`}
                                >
                                  {feat.detail}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {page.faqs.length > 0 && (
                      <div className="space-y-2.5 pt-2 border-t border-neutral-200/60">
                        <h3 className="text-base sm:text-lg font-bold">
                          সাধারণ জিজ্ঞাসা (FAQ)
                        </h3>
                        <div className="divide-y divide-neutral-200/60">
                          {page.faqs.map((faq, idx) => {
                            const isOpen = openFaqIdx === idx;
                            return (
                              <div key={idx} className="py-2.5 first:pt-0 last:pb-0">
                                <button
                                  type="button"
                                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                                  className="w-full flex items-center justify-between gap-3 text-left font-semibold text-sm cursor-pointer"
                                >
                                  <span>{faq.question}</span>
                                  <ChevronDown
                                    className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                                      isOpen ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                                {isOpen && (
                                  <p
                                    className={`mt-1.5 text-xs sm:text-sm leading-relaxed ${
                                      isDark ? 'text-zinc-400' : 'text-neutral-600'
                                    }`}
                                  >
                                    {faq.answer}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {infoModal === 'reviews' && (
                  <div className="space-y-3">
                    <h3 className="text-lg sm:text-xl font-bold">
                      সম্মানিত ক্রেতাদের মতামত
                    </h3>
                    <div className="grid grid-cols-1 gap-3">
                      {page.reviews.map((rev, i) => (
                        <div
                          key={i}
                          className={`${glassCardClass} rounded-2xl p-4 space-y-2.5`}
                          style={{
                            borderColor: isDark
                              ? 'rgba(255,255,255,0.12)'
                              : `${accent}26`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <ReviewerAvatar
                                name={rev.name}
                                avatarUrl={rev.avatarUrl}
                                gender={rev.gender}
                                index={i}
                                accent={accent}
                              />
                              <div>
                                <div className="font-bold text-sm">
                                  {rev.name}
                                </div>
                                <div
                                  className={`text-xs ${
                                    isDark ? 'text-zinc-400' : 'text-neutral-500'
                                  }`}
                                >
                                  {rev.location} · Verified Buyer
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-0.5 text-amber-500 shrink-0">
                              {Array.from({
                                length: Math.min(5, Math.max(1, rev.rating)),
                              }).map((_, s) => (
                                <Star key={s} className="w-4 h-4 fill-current" />
                              ))}
                            </div>
                          </div>

                          <p
                            className={`text-sm leading-relaxed ${
                              isDark ? 'text-zinc-200' : 'text-neutral-700'
                            }`}
                          >
                            “{rev.comment}”
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer CTA */}
              <div
                className={`px-4 sm:px-6 py-3 border-t flex items-center justify-end gap-2.5 shrink-0 ${
                  isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-neutral-200 bg-neutral-50/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setInfoModal(null);
                    scrollToCheckout();
                  }}
                  style={{ backgroundColor: accent }}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-white font-bold text-sm cursor-pointer hover:opacity-95 transition-opacity"
                >
                  এখনই অর্ডার করুন
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-Viewport Order Confirmation Modal (Stays on Landing Page, Perfectly Centered Regardless of Scroll) */}
      <AnimatePresence>
        {orderSuccessModalOpen && confirmedOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOrderSuccessModalOpen(false)}
            className={`${
              embeddedPreview ? 'absolute inset-0' : 'fixed inset-0'
            } z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5`}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="order-confirm-modal-title"
              initial={shouldReduceMotion ? false : { scale: 0.93, opacity: 0, y: 14 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { scale: 0.94, opacity: 0, y: 10 }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className={`relative max-w-lg w-full max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl border ${
                isDark
                  ? 'bg-zinc-900 border-zinc-800 text-zinc-100'
                  : 'bg-white border-neutral-200 text-neutral-900'
              }`}
            >
              {/* Brand Accent Top Strip */}
              <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />

              <button
                type="button"
                onClick={() => setOrderSuccessModalOpen(false)}
                aria-label="Close confirmation popup"
                className={`absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                  isDark
                    ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                    : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-600'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div className="p-5 sm:p-7 space-y-4">
                {/* Brand & Success Header */}
                <div className="text-center space-y-2 pt-1">
                  <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-bold tracking-wide border"
                    style={{
                      backgroundColor: isDark ? '#18181B' : `${accent}12`,
                      borderColor: `${accent}35`,
                      color: accent,
                    }}
                  >
                    <span>{page.brandName}</span>
                    {page.shopAddress && (
                      <>
                        <span>·</span>
                        <span className={isDark ? 'text-zinc-300' : 'text-neutral-600'}>
                          {page.shopAddress}
                        </span>
                      </>
                    )}
                  </div>

                  <motion.div
                    initial={shouldReduceMotion ? false : { scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                    className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto"
                  >
                    <CheckCircle2 className="w-8 h-8" />
                  </motion.div>

                  <h3
                    id="order-confirm-modal-title"
                    className="text-xl sm:text-2xl font-bold text-emerald-600 leading-snug"
                  >
                    আপনার অর্ডারটি কনফার্ম করা হয়েছে!
                  </h3>

                  <p
                    className={`text-xs sm:text-sm leading-relaxed ${
                      isDark ? 'text-zinc-300' : 'text-neutral-600'
                    }`}
                  >
                    অর্ডার আইডি{' '}
                    <span className="font-mono-tabular font-bold text-emerald-600">
                      #{confirmedOrder.id}
                    </span>{' '}
                    — আমাদের প্রতিনিধি খুব শীঘ্রই কল করে ডেলিভারি নিশ্চিত করবেন।
                  </p>
                </div>

                {/* Voucher-Style Complete Order Breakdown Card */}
                <div
                  className={`rounded-2xl border p-4 space-y-2.5 text-xs sm:text-sm ${
                    isDark
                      ? 'bg-zinc-950/90 border-zinc-800'
                      : 'bg-neutral-50/90 border-neutral-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-200/70">
                    <span className="font-bold text-xs uppercase tracking-wider opacity-75">
                      অর্ডার সামারি ও ভাউচার তথ্য
                    </span>
                    <span className="text-[11px] font-mono-tabular opacity-70">
                      {new Date(confirmedOrder.createdAt).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3">
                    <span className={isDark ? 'text-zinc-400' : 'text-neutral-500'}>
                      ক্রেতার নাম:
                    </span>
                    <span className="font-semibold text-right">
                      {confirmedOrder.customerName}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3">
                    <span className={isDark ? 'text-zinc-400' : 'text-neutral-500'}>
                      মোবাইল নাম্বার:
                    </span>
                    <span className="font-mono-tabular font-semibold text-right">
                      {confirmedOrder.customerPhone}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3">
                    <span
                      className={`shrink-0 ${
                        isDark ? 'text-zinc-400' : 'text-neutral-500'
                      }`}
                    >
                      ডেলিভারি ঠিকানা:
                    </span>
                    <span className="font-medium text-right break-words">
                      {confirmedOrder.streetAddress}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-neutral-200/70 flex justify-between gap-3">
                    <span
                      className={`shrink-0 ${
                        isDark ? 'text-zinc-400' : 'text-neutral-500'
                      }`}
                    >
                      পণ্য ও পরিমাণ:
                    </span>
                    <div className="text-right tabular-nums space-y-0.5">
                      <div className="font-semibold">
                        {confirmedOrder.variantName} ({confirmedOrder.unitOfferPrice.toLocaleString()}
                        {page.currencySymbol}) × {confirmedOrder.quantity} টি
                      </div>
                      {(confirmedOrder.addonItems || []).map((addon) => (
                        <div
                          key={addon.id}
                          className="text-xs font-semibold text-emerald-600"
                        >
                          + {addon.title} ({addon.offerPrice.toLocaleString()}
                          {page.currencySymbol}) × {addon.quantity} টি
                        </div>
                      ))}
                    </div>
                  </div>

                  {confirmedOrder.discountTotal > 0 && (
                    <div className="flex justify-between gap-3 text-emerald-600 font-medium tabular-nums">
                      <span>ডিসকাউন্ট সাশ্রয়:</span>
                      <span>
                        − {confirmedOrder.discountTotal.toLocaleString()}
                        {page.currencySymbol}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between gap-3 tabular-nums">
                    <span className={isDark ? 'text-zinc-400' : 'text-neutral-500'}>
                      ডেলিভারি চার্জ ({confirmedOrder.shippingLabel.replace(/:\s*$/, '')}):
                    </span>
                    <span className="font-semibold">
                      {confirmedOrder.shippingFee > 0
                        ? `${confirmedOrder.shippingFee.toLocaleString()}${page.currencySymbol}`
                        : 'ফ্রি'}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3">
                    <span className={isDark ? 'text-zinc-400' : 'text-neutral-500'}>
                      পেমেন্ট মাধ্যম:
                    </span>
                    <span className="font-semibold text-right">
                      {confirmedOrder.paymentMethod === 'bkash'
                        ? `bKash${confirmedOrder.bkashTrxId ? ` (${confirmedOrder.bkashTrxId})` : ''}`
                        : 'Cash on Delivery'}
                    </span>
                  </div>

                  <div
                    className="mt-1 pt-2.5 border-t border-neutral-200/80 flex items-center justify-between text-base font-bold tabular-nums"
                  >
                    <span>সর্বমোট বিল:</span>
                    <span className="text-lg" style={{ color: accent }}>
                      {confirmedOrder.grandTotal.toLocaleString()} {page.currencySymbol}
                    </span>
                  </div>
                </div>

                {voucherError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700 text-center">
                    {voucherError}
                  </div>
                )}

                {voucherDownloaded && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-800 text-center">
                    ✓ {page.brandName}-এর অর্ডার ভাউচারটি PDF আকারে ডাউনলোড হয়েছে!
                  </div>
                )}

                {/* Voucher PDF Download & Optional WhatsApp Actions */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={downloadingVoucher}
                    onClick={handleDownloadVoucher}
                    style={{ backgroundColor: accent }}
                    className="w-full py-3.5 px-5 rounded-2xl text-white font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-md hover:opacity-95 transition-opacity disabled:opacity-60 cursor-pointer"
                  >
                    {downloadingVoucher ? (
                      <Loader2 className="w-5 h-5 shrink-0 animate-spin" />
                    ) : (
                      <Download className="w-5 h-5 shrink-0" />
                    )}
                    <span>
                      {downloadingVoucher
                        ? 'ভাউচার PDF তৈরি হচ্ছে...'
                        : voucherDownloaded
                          ? 'ভাউচার আবার ডাউনলোড করুন (PDF)'
                          : 'অর্ডার ভাউচার ডাউনলোড করুন (PDF)'}
                    </span>
                  </button>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    {plugins?.whatsappConfirm?.enabled && (
                      <a
                        href={`${whatsappHref}?text=${encodeURIComponent(
                          `আসসালামু আলাইকুম ${page.brandName}, আমি অর্ডার #${confirmedOrder.id} কনফার্ম করেছি।\nপণ্য: ${confirmedOrder.variantName} (${confirmedOrder.unitOfferPrice}${page.currencySymbol}) × ${confirmedOrder.quantity} টি${
                            confirmedOrder.addonItems?.length
                              ? `\nঅতিরিক্ত অফার: ${confirmedOrder.addonItems
                                  .map((a) => `${a.title} (${a.offerPrice}${page.currencySymbol})`)
                                  .join(', ')}`
                              : ''
                          }\nসর্বমোট বিল: ${confirmedOrder.grandTotal}${page.currencySymbol}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>হোয়াটসঅ্যাপে পাঠান</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => setOrderSuccessModalOpen(false)}
                      className={`flex-1 py-2.5 px-4 rounded-xl font-semibold text-xs sm:text-sm border cursor-pointer ${
                        isDark
                          ? 'border-zinc-700 hover:bg-zinc-800 text-zinc-200'
                          : 'border-neutral-300 hover:bg-neutral-50 text-neutral-700'
                      }`}
                    >
                      পেজে ফিরে যান
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Theme-Matched Frosted Blur Transition Overlay for Option Changes */}
      <TransitionOverlay
        visible={transitionActive || submitting || downloadingVoucher}
        accentColor={transitionAccent}
        isDark={isDark}
        contained={embeddedPreview}
      />
    </div>
  );
};

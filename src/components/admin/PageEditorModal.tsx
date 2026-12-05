import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Monitor,
  Palette,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_REVIEW_AVATARS,
  getDefaultAvatarForReviewer,
  REVIEW_PERSONAS,
  UNIVERSAL_REVIEW_PRESETS,
} from '../../data/reviewPresets';
import { LANDING_THEMES } from '../../themes';
import type {
  BillingLanguage,
  BrandDisplayMode,
  ButtonAnimationType,
  ButtonGlowIntensity,
  ConfirmButtonShape,
  HeadlineHighlightStyle,
  HighlightOffer,
  LandingPage,
  LayoutVariant,
  PageFeature,
  PageReview,
  ProductVariant,
  ThemeId,
} from '../../types';
import { prepareImageDataUrl } from '../../utils/imageUpload';
import { LandingPageView } from '../LandingPageView';
import { TransitionOverlay, useTransitionFeedback } from '../TransitionLoader';
import { ConfirmActionModal } from './ConfirmActionModal';

interface PageEditorModalProps {
  page: LandingPage;
  isNew: boolean;
  authToken: string;
  highlightOffers?: HighlightOffer[];
  serverUndoCount?: number;
  onCancel: () => void;
  onSaved: (saved: LandingPage, nextUndoCounts?: Record<string, number>) => void;
  onPreview: (draft: LandingPage) => void;
  onServerUndo?: (pageId: string) => Promise<{
    page: LandingPage;
    pageUndoCounts?: Record<string, number>;
    message?: string;
  } | null>;
  onServerReset?: (pageId: string) => Promise<{
    page: LandingPage;
    pageUndoCounts?: Record<string, number>;
    message?: string;
  } | null>;
}

type EditorTab = 'theme' | 'buttons' | 'content' | 'variants' | 'shipping' | 'proof';
type PreviewSection = 'hero' | 'media' | 'offer' | 'support' | 'checkout' | 'proof';

const TAB_TO_PREVIEW_SECTION: Record<EditorTab, PreviewSection> = {
  theme: 'hero',
  buttons: 'media',
  content: 'support',
  variants: 'offer',
  shipping: 'checkout',
  proof: 'proof',
};

const QUICK_COLOR_SWATCHES = [
  { label: 'Flame Orange', hex: '#EA580C' },
  { label: 'Emerald', hex: '#059669' },
  { label: 'Royal Blue', hex: '#2563EB' },
  { label: 'Crimson', hex: '#DC2626' },
  { label: 'Gold Amber', hex: '#D97706' },
  { label: 'Jet Black', hex: '#111827' },
];

export const PageEditorModal: React.FC<PageEditorModalProps> = ({
  page,
  isNew,
  authToken,
  highlightOffers = [],
  serverUndoCount = 0,
  onCancel,
  onSaved,
  onPreview,
  onServerUndo,
  onServerReset,
}) => {
  const draftStorageKey = `habilux_page_draft_${isNew ? 'new' : page.id}`;
  const [initialSnapshot, setInitialSnapshot] = useState<string>(() =>
    JSON.stringify(page)
  );
  const [draft, setDraft] = useState<LandingPage>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedRaw = window.localStorage.getItem(draftStorageKey);
        if (savedRaw) {
          const parsed = JSON.parse(savedRaw) as LandingPage;
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.variants)) {
            return parsed;
          }
        }
      } catch {
        // Ignore corrupted local draft
      }
    }
    return JSON.parse(JSON.stringify(page)) as LandingPage;
  });
  const [undoStack, setUndoStack] = useState<LandingPage[]>([]);
  const lastTrackedDraftRef = React.useRef<string>(JSON.stringify(draft));
  const skipHistoryTrackRef = React.useRef<boolean>(false);
  const [confirmExitUnsaved, setConfirmExitUnsaved] = useState(false);
  const [confirmResetModal, setConfirmResetModal] = useState(false);
  const [undoResetBusy, setUndoResetBusy] = useState(false);
  const [editorNotice, setEditorNotice] = useState<string>('');
  const [activeTab, setActiveTab] = useState<EditorTab>('theme');
  const [previewSection, setPreviewSection] = useState<PreviewSection>('hero');
  const [previewDevice, setPreviewDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [showLivePreview, setShowLivePreview] = useState(true);

  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [newHeroUrl, setNewHeroUrl] = useState('');

  React.useEffect(() => {
    const serialized = JSON.stringify(draft);
    if (typeof window !== 'undefined') {
      try {
        if (serialized !== initialSnapshot) {
          window.localStorage.setItem(draftStorageKey, serialized);
        } else {
          window.localStorage.removeItem(draftStorageKey);
        }
      } catch {
        // Ignore quota errors on large local drafts
      }
    }

    if (skipHistoryTrackRef.current) {
      skipHistoryTrackRef.current = false;
      lastTrackedDraftRef.current = serialized;
      return;
    }

    if (serialized === lastTrackedDraftRef.current) {
      return;
    }

    const previousSnapshot = lastTrackedDraftRef.current;
    const timer = window.setTimeout(() => {
      try {
        const prevObj = JSON.parse(previousSnapshot) as LandingPage;
        setUndoStack((prev) => [prevObj, ...prev].slice(0, 25));
      } catch {
        // Ignore invalid JSON
      }
      lastTrackedDraftRef.current = serialized;
    }, 350);

    return () => window.clearTimeout(timer);
  }, [draft, draftStorageKey, initialSnapshot]);

  const clearLocalDraft = () => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // Ignore storage failures
    }
  };

  const [quickGender, setQuickGender] = useState<'male' | 'female'>('male');
  const [quickPersonaIdx, setQuickPersonaIdx] = useState(0);
  const [quickName, setQuickName] = useState(REVIEW_PERSONAS[0].name);
  const [quickLocation, setQuickLocation] = useState(REVIEW_PERSONAS[0].location);
  const [quickAvatarUrl, setQuickAvatarUrl] = useState(REVIEW_PERSONAS[0].avatarUrl);
  const [quickRating, setQuickRating] = useState(5);
  const [quickComment, setQuickComment] = useState('');

  type EditorTrashEntry =
    | {
        id: string;
        type: 'heroImage';
        title: string;
        subtitle: string;
        payload: { url: string; index: number };
      }
    | {
        id: string;
        type: 'variant';
        title: string;
        subtitle: string;
        payload: { variant: ProductVariant; index: number };
      }
    | {
        id: string;
        type: 'feature';
        title: string;
        subtitle: string;
        payload: { feature: PageFeature; index: number };
      }
    | {
        id: string;
        type: 'review';
        title: string;
        subtitle: string;
        payload: { review: PageReview; index: number };
      }
    | {
        id: string;
        type: 'faq';
        title: string;
        subtitle: string;
        payload: { faq: { question: string; answer: string }; index: number };
      };

  const [editorTrash, setEditorTrash] = useState<EditorTrashEntry[]>([]);
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    | { type: 'heroImage'; index: number; label: string }
    | { type: 'variant'; index: number; label: string }
    | { type: 'feature'; index: number; label: string }
    | { type: 'review'; index: number; label: string }
    | { type: 'faq'; index: number; label: string }
    | null
  >(null);

  const { transitionActive, transitionAccent, triggerTransition } =
    useTransitionFeedback(draft.accentColor || '#111827');

  const updateField = <K extends keyof LandingPage>(
    key: K,
    value: LandingPage[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const selectTab = (tab: EditorTab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    setPreviewSection(TAB_TO_PREVIEW_SECTION[tab]);
  };

  const handleThemeSelect = (
    themeId: ThemeId,
    defaultAccent: string,
    defaultLayout: LayoutVariant
  ) => {
    if (draft.theme === themeId) return;
    triggerTransition({
      durationMs: 170,
      accentColor: defaultAccent,
      onSwitch: () =>
        setDraft((prev) => ({
          ...prev,
          theme: themeId,
          layoutVariant: defaultLayout,
          accentColor: defaultAccent,
          headlineTextColor: '',
          headlineHighlightColor:
            !prev.headlineHighlightColor ||
            prev.headlineHighlightColor === prev.accentColor
              ? defaultAccent
              : prev.headlineHighlightColor,
          heroCtaColor:
            !prev.heroCtaColor || prev.heroCtaColor === prev.accentColor
              ? defaultAccent
              : prev.heroCtaColor,
          midCtaColor:
            !prev.midCtaColor || prev.midCtaColor === prev.accentColor
              ? defaultAccent
              : prev.midCtaColor,
          confirmCtaColor:
            !prev.confirmCtaColor || prev.confirmCtaColor === prev.accentColor
              ? defaultAccent
              : prev.confirmCtaColor,
        })),
    });
  };

  const handleFileUpload = async (
    file: File,
    onSuccess: (url: string) => void,
    key: string
  ) => {
    if (!file) return;
    setUploadingKey(key);
    setError('');
    try {
      const dataUrl = await prepareImageDataUrl(file);
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ dataUrl }),
      });
      const text = await res.text();
      let json: { url?: string; error?: string } = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = {};
      }
      if (!res.ok || !json.url) {
        setError(json.error || 'ছবি আপলোড করা যায়নি। দয়া করে ছোট সাইজের ছবি চেষ্টা করুন।');
        return;
      }
      onSuccess(json.url);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Image upload failed. Please try again.'
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const isDirty = isNew || JSON.stringify(draft) !== initialSnapshot;

  const handleRequestCancel = () => {
    if (isDirty && !saving) {
      setConfirmExitUnsaved(true);
      return;
    }
    clearLocalDraft();
    onCancel();
  };

  const handleUndoInEditor = async () => {
    setError('');
    setEditorNotice('');
    if (undoStack.length > 0) {
      const [prevDraft, ...rest] = undoStack;
      setUndoStack(rest);
      skipHistoryTrackRef.current = true;
      setDraft(prevDraft);
      setEditorNotice('সর্বশেষ এডিটটি আনডু করা হয়েছে।');
      return;
    }
    if (!isNew && serverUndoCount > 0 && onServerUndo) {
      setUndoResetBusy(true);
      try {
        const result = await onServerUndo(draft.id);
        if (result?.page) {
          skipHistoryTrackRef.current = true;
          const nextSnap = JSON.stringify(result.page);
          setInitialSnapshot(nextSnap);
          setDraft(JSON.parse(nextSnap) as LandingPage);
          setUndoStack([]);
          clearLocalDraft();
          setEditorNotice(
            result.message || 'আগের সেভ করা অবস্থায় আনডু করা হয়েছে।'
          );
        }
      } finally {
        setUndoResetBusy(false);
      }
    }
  };

  const handleResetInEditor = async () => {
    setError('');
    setEditorNotice('');
    if (isNew || !onServerReset) {
      setUndoStack((prev) => [JSON.parse(JSON.stringify(draft)) as LandingPage, ...prev].slice(0, 25));
      skipHistoryTrackRef.current = true;
      setDraft(JSON.parse(initialSnapshot) as LandingPage);
      setConfirmResetModal(false);
      setEditorNotice('শুরুর অবস্থায় রিসেট হয়েছে। চাইলে আনডু করতে পারবেন।');
      return;
    }

    setUndoResetBusy(true);
    try {
      const result = await onServerReset(draft.id);
      if (result?.page) {
        skipHistoryTrackRef.current = true;
        const nextSnap = JSON.stringify(result.page);
        setInitialSnapshot(nextSnap);
        setDraft(JSON.parse(nextSnap) as LandingPage);
        setUndoStack([]);
        clearLocalDraft();
        setConfirmResetModal(false);
        setEditorNotice(
          result.message || 'পেজটি ডিফল্ট টেমপ্লেটে রিসেট হয়েছে।'
        );
      }
    } finally {
      setUndoResetBusy(false);
    }
  };

  const handleSave = async () => {
    setError('');
    if (!draft.brandName.trim()) {
      setError('Brand Name / শপের নাম দিতে হবে।');
      return;
    }
    if (!draft.headline.trim()) {
      setError('Main Headline / মূল হেডলাইন দিতে হবে।');
      return;
    }
    if (draft.variants.length === 0) {
      setError('কমপক্ষে একটি প্রোডাক্ট ভ্যারিয়েন্ট থাকতে হবে।');
      return;
    }

    setSaving(true);
    try {
      const endpoint = isNew
        ? '/api/admin/pages'
        : `/api/admin/pages/${draft.id}`;
      const method = isNew ? 'POST' : 'PUT';
      const res = await fetch(endpoint, {
        method,
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save landing page.');
        return;
      }
      clearLocalDraft();
      onSaved(data.page, data.pageUndoCounts);
    } catch {
      setError('Network error saving landing page.');
    } finally {
      setSaving(false);
    }
  };

  const updateVariant = (idx: number, patch: Partial<ProductVariant>) => {
    setDraft((prev) => {
      const next = [...prev.variants];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, variants: next };
    });
  };

  const addVariant = () => {
    setDraft((prev) => ({
      ...prev,
      variants: [
            ...prev.variants,
            {
              id: `var-${Date.now().toString(36)}`,
              name: `${prev.brandName} - Edition ${prev.variants.length + 1}`,
              sku: `SKU-${prev.variants.length + 101}`,
              image:
                prev.variants[0]?.image ||
                '/src/assets/images/anchor_clock_black_1795409090018.jpg',
              regularPrice: 1490,
              offerPrice: 999,
              stock: 25,
            },
          ],
        }));
  };

  const executePendingDelete = () => {
    if (!pendingDelete) return;
    const makeId = () => `edtrash-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    if (pendingDelete.type === 'heroImage') {
      const idx = pendingDelete.index;
      const url = draft.heroImages[idx];
      if (url !== undefined) {
        setEditorTrash((prev) => [
          {
            id: makeId(),
            type: 'heroImage',
            title: `স্লাইডার ছবি #${idx + 1}`,
            subtitle: url.slice(0, 60),
            payload: { url, index: idx },
          },
          ...prev,
        ]);
        updateField(
          'heroImages',
          draft.heroImages.filter((_, i) => i !== idx)
        );
      }
    } else if (pendingDelete.type === 'variant') {
      const idx = pendingDelete.index;
      const target = draft.variants[idx];
      if (target && draft.variants.length > 1) {
        setEditorTrash((prev) => [
          {
            id: makeId(),
            type: 'variant',
            title: target.name || `ভ্যারিয়েন্ট #${idx + 1}`,
            subtitle: `${target.offerPrice}${draft.currencySymbol} · স্টক: ${target.stock}`,
            payload: { variant: { ...target }, index: idx },
          },
          ...prev,
        ]);
        updateField(
          'variants',
          draft.variants.filter((_, i) => i !== idx)
        );
      }
    } else if (pendingDelete.type === 'feature') {
      const idx = pendingDelete.index;
      const target = draft.features[idx];
      if (target) {
        setEditorTrash((prev) => [
          {
            id: makeId(),
            type: 'feature',
            title: target.title || `হাইলাইট #${idx + 1}`,
            subtitle: target.detail || '',
            payload: { feature: { ...target }, index: idx },
          },
          ...prev,
        ]);
        updateField(
          'features',
          draft.features.filter((_, i) => i !== idx)
        );
      }
    } else if (pendingDelete.type === 'review') {
      const idx = pendingDelete.index;
      const target = draft.reviews[idx];
      if (target) {
        setEditorTrash((prev) => [
          {
            id: makeId(),
            type: 'review',
            title: `${target.name} (${target.location})`,
            subtitle: target.comment.slice(0, 70),
            payload: { review: { ...target }, index: idx },
          },
          ...prev,
        ]);
        updateField(
          'reviews',
          draft.reviews.filter((_, i) => i !== idx)
        );
      }
    } else if (pendingDelete.type === 'faq') {
      const idx = pendingDelete.index;
      const target = draft.faqs[idx];
      if (target) {
        setEditorTrash((prev) => [
          {
            id: makeId(),
            type: 'faq',
            title: target.question || `FAQ #${idx + 1}`,
            subtitle: target.answer.slice(0, 70),
            payload: { faq: { ...target }, index: idx },
          },
          ...prev,
        ]);
        updateField(
          'faqs',
          draft.faqs.filter((_, i) => i !== idx)
        );
      }
    }

    setPendingDelete(null);
  };

  const restoreEditorTrashItem = (entry: EditorTrashEntry) => {
    setDraft((prev) => {
      if (entry.type === 'heroImage') {
        const next = [...prev.heroImages];
        next.splice(Math.min(entry.payload.index, next.length), 0, entry.payload.url);
        return { ...prev, heroImages: next };
      }
      if (entry.type === 'variant') {
        const next = [...prev.variants];
        next.splice(Math.min(entry.payload.index, next.length), 0, entry.payload.variant);
        return { ...prev, variants: next };
      }
      if (entry.type === 'feature') {
        const next = [...prev.features];
        next.splice(Math.min(entry.payload.index, next.length), 0, entry.payload.feature);
        return { ...prev, features: next };
      }
      if (entry.type === 'review') {
        const next = [...prev.reviews];
        next.splice(Math.min(entry.payload.index, next.length), 0, entry.payload.review);
        return { ...prev, reviews: next };
      }
      const next = [...prev.faqs];
      next.splice(Math.min(entry.payload.index, next.length), 0, entry.payload.faq);
      return { ...prev, faqs: next };
    });
    setEditorTrash((prev) => prev.filter((item) => item.id !== entry.id));
  };

  const tabs: { id: EditorTab; label: string; spot: string }[] = [
    { id: 'theme', label: '১. থিম, লেআউট ও হেডলাইন', spot: 'উপরের অংশ' },
    { id: 'buttons', label: '২. বাটন, গ্লো ও অ্যানিমেশন', spot: 'বাটন স্টাইল' },
    { id: 'content', label: '৩. ছবি, অফার ও হোয়াটসঅ্যাপ', spot: 'ছবি ও সাপোর্ট' },
    { id: 'variants', label: '৪. দাম, ডিসকাউন্ট ও স্টক', spot: 'মূল্য ও স্টক' },
    { id: 'shipping', label: '৫. চেকআউট ও বিলিং ভাষা', spot: 'অর্ডার ফর্ম' },
    { id: 'proof', label: '৬. হাইলাইট, রিভিউ ও FAQ', spot: 'নিচের বাটন' },
  ];

  const previewJumpItems: { section: PreviewSection; label: string }[] = [
    { section: 'hero', label: 'হেডলাইন' },
    { section: 'media', label: 'ছবি ও বাটন ১' },
    { section: 'offer', label: 'অফার, দাম ও বাটন ২' },
    { section: 'support', label: 'হোয়াটসঅ্যাপ ও কল' },
    { section: 'checkout', label: 'অর্ডার ফর্ম ও কনফার্ম' },
    { section: 'proof', label: 'হাইলাইট ও রিভিউ' },
  ];

  const showHeroCta = draft.showHeroCta ?? true;
  const heroCtaColor = draft.heroCtaColor || draft.accentColor;
  const showMidCta = draft.showMidCta ?? true;
  const midCtaText = draft.midCtaText || draft.ctaText;
  const midCtaColor = draft.midCtaColor || draft.accentColor;
  const midCtaStyle = draft.midCtaStyle === 'solid' ? 'solid' : 'dark';
  const confirmCtaText = draft.confirmCtaText || 'কনফার্ম অর্ডার';
  const confirmCtaColor = draft.confirmCtaColor || draft.accentColor;
  const confirmCtaShape: ConfirmButtonShape = draft.confirmCtaShape || 'rounded-rect';
  const currentHighlightColor = draft.headlineHighlightColor || draft.accentColor;
  const currentHighlightStyle: HeadlineHighlightStyle =
    draft.headlineHighlightStyle || 'color';
  const normalizeAnimChoice = (anim?: ButtonAnimationType): ButtonAnimationType =>
    anim === 'bounce' ? 'tap-press' : anim === 'pulse-glow' ? 'heartbeat' : anim || 'sway';
  const heroCtaAnimation: ButtonAnimationType = normalizeAnimChoice(
    draft.heroCtaAnimation || draft.buttonAnimation || 'sway'
  );
  const midCtaAnimation: ButtonAnimationType = normalizeAnimChoice(
    draft.midCtaAnimation || (heroCtaAnimation === 'tap-press' ? 'ripple-ring' : 'tap-press')
  );
  const confirmCtaAnimation: ButtonAnimationType = normalizeAnimChoice(
    draft.confirmCtaAnimation || 'ripple-ring'
  );
  const heroCtaGlow: ButtonGlowIntensity =
    draft.heroCtaGlow || draft.buttonGlowIntensity || 'strong';
  const midCtaGlow: ButtonGlowIntensity =
    draft.midCtaGlow || draft.buttonGlowIntensity || 'strong';
  const confirmCtaGlow: ButtonGlowIntensity =
    draft.confirmCtaGlow || draft.buttonGlowIntensity || 'strong';
  const currentBrandDisplayMode: BrandDisplayMode =
    draft.brandDisplayMode || 'watermark';
  const currentBillingLang: BillingLanguage = draft.billingLanguage || 'both';

  const headlinePhraseSuggestions = React.useMemo(() => {
    const words = draft.headline
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2);
    const suggestions: string[] = [];
    for (let i = 0; i < words.length - 1; i++) {
      suggestions.push(`${words[i]} ${words[i + 1]}`);
    }
    words.forEach((w) => {
      if (!suggestions.includes(w)) suggestions.push(w);
    });
    return Array.from(new Set(suggestions)).slice(0, 6);
  }, [draft.headline]);

  return (
    <div className="fixed inset-0 z-40 bg-neutral-100 flex flex-col">
      {/* Dedicated Full-Page Studio Top Bar */}
      <header className="bg-white border-b border-neutral-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleRequestCancel}
            className="px-3 py-2 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-xs font-semibold text-neutral-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>ফিরে যান</span>
          </button>
          <div className="min-w-0 flex items-center gap-2">
            <h2 className="text-sm sm:text-base font-bold text-neutral-900 truncate">
              {isNew ? 'নতুন ল্যান্ডিং পেজ' : draft.brandName || 'ল্যান্ডিং পেজ এডিট'}
            </h2>
            {isDirty && (
              <span className="text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                · সেভ বাকি
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-1 p-1 rounded-lg bg-neutral-100 border border-neutral-200">
            <button
              type="button"
              onClick={() => {
                if (showLivePreview && previewDevice === 'mobile') return;
                setShowLivePreview(true);
                setPreviewDevice('mobile');
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                showLivePreview && previewDevice === 'mobile'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" /> মোবাইল
            </button>
            <button
              type="button"
              onClick={() => {
                if (showLivePreview && previewDevice === 'desktop') return;
                setShowLivePreview(true);
                setPreviewDevice('desktop');
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                showLivePreview && previewDevice === 'desktop'
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" /> ডেস্কটপ
            </button>
            <button
              type="button"
              onClick={() => setShowLivePreview((prev) => !prev)}
              className="px-2 py-1 rounded-md text-xs font-semibold text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1 cursor-pointer"
              title={showLivePreview ? 'প্রিভিউ লুকান' : 'লাইভ প্রিভিউ দেখান'}
            >
              {showLivePreview ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={
              undoResetBusy ||
              (undoStack.length === 0 && (isNew || serverUndoCount === 0))
            }
            onClick={handleUndoInEditor}
            title="আগের পরিবর্তন আনডু করুন"
            className="px-2.5 sm:px-3 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>
              আনডু
              {undoStack.length > 0
                ? ` (${undoStack.length})`
                : !isNew && serverUndoCount > 0
                  ? ` (${serverUndoCount})`
                  : ''}
            </span>
          </button>

          <button
            type="button"
            disabled={undoResetBusy || saving}
            onClick={() => setConfirmResetModal(true)}
            title="এই পেজটি ডিফল্ট ডিজাইনে রিসেট করুন"
            className="px-2.5 sm:px-3 py-2 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-xs font-bold text-rose-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>রিসেট</span>
          </button>

          {editorTrash.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTrashModal(true)}
              className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ডিলিট বক্স ({editorTrash.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onPreview(draft)}
            className="px-3 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">ফুল প্রিভিউ</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-4 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{saving ? 'সেভ হচ্ছে...' : 'পেজ সেভ করুন'}</span>
          </button>
        </div>
      </header>

      {/* Split-Screen Workspace: Left Controls + Right Live Visual Preview */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* LEFT PANE: Visual Position-Mapped Editor */}
        <div
          className={`${
            showLivePreview ? 'lg:w-[54%] xl:w-[50%]' : 'w-full max-w-5xl mx-auto'
          } h-full overflow-y-auto p-4 sm:p-6 space-y-5`}
        >
          {editorNotice && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-800 flex items-center justify-between gap-2">
              <span>{editorNotice}</span>
              <button
                type="button"
                onClick={() => setEditorNotice('')}
                className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          {/* Section Switch Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`text-left px-3 py-2.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-neutral-900 text-white border-neutral-900 shadow-sm'
                      : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  <div className="text-xs font-bold leading-snug">{tab.label}</div>
                </button>
              );
            })}
          </div>

          {/* Active Section Form Container */}
          <div className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-6 space-y-6 shadow-xs">
            {/* TAB 1: THEME, LAYOUT, HEADLINE HIGHLIGHT & BRAND WATERMARK */}
            {activeTab === 'theme' && (
              <div className="space-y-6">
                {/* Section 1: Theme & Layout Style */}
                <div className="space-y-3.5">
                  <h3 className="text-sm font-bold text-neutral-900">
                    ১. থিম ও পেজ লেআউট
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {LANDING_THEMES.map((theme) => {
                      const selected = draft.theme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() =>
                            handleThemeSelect(
                              theme.id,
                              theme.defaultAccent,
                              theme.layoutVariant
                            )
                          }
                          className={`text-left rounded-xl border-2 p-3 transition-all cursor-pointer ${
                            selected
                              ? 'border-neutral-900 bg-neutral-50 shadow-xs'
                              : 'border-neutral-200 hover:border-neutral-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className="w-9 h-9 rounded-lg border border-black/10 flex items-center justify-center shrink-0"
                                style={{ backgroundColor: theme.previewBg }}
                              >
                                <span
                                  className="w-4 h-4 rounded-full"
                                  style={{ backgroundColor: theme.defaultAccent }}
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-neutral-900 truncate">
                                  {theme.bengaliName}
                                </div>
                                <div className="text-[11px] text-neutral-500 truncate">
                                  লেআউট: {theme.layoutLabel}
                                </div>
                              </div>
                            </div>
                            {selected && (
                              <span className="w-5 h-5 rounded-full bg-neutral-900 text-white flex items-center justify-center shrink-0">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Layout Override Switcher */}
                  <div className="space-y-1.5 pt-1">
                    <label className="block text-xs font-semibold text-neutral-700">
                      ছবি ও কন্টেন্টের লেআউট স্টাইল (যেকোনো থিমে বদলানো যাবে)
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'classic-center', label: 'সেন্টার শোকেস' },
                          { id: 'split-left', label: 'বামে ছবি + ডানে দাম' },
                          { id: 'split-right', label: 'বামে দাম + ডানে ছবি' },
                          { id: 'editorial-minimal', label: 'মিনিমাল রিবন' },
                        ] as const
                      ).map((lay) => {
                        const activeLay =
                          (draft.layoutVariant ||
                            LANDING_THEMES.find((t) => t.id === draft.theme)
                              ?.layoutVariant ||
                            'classic-center') === lay.id;
                        return (
                          <button
                            key={lay.id}
                            type="button"
                            onClick={() => updateField('layoutVariant', lay.id)}
                            className={`px-2.5 py-2 rounded-lg text-[11px] font-bold border text-center transition-colors cursor-pointer ${
                              activeLay
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                            }`}
                          >
                            {lay.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Section 2: Headline, Color & Highlight Studio */}
                <div className="pt-5 border-t border-neutral-200 space-y-4">
                  <h3 className="text-sm font-bold text-neutral-900">
                    ২. হেডলাইন ও হাইলাইট
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        উপরের ব্যাজ লেখা
                      </label>
                      <input
                        type="text"
                        value={draft.kickerText}
                        onChange={(e) => updateField('kickerText', e.target.value)}
                        placeholder="স্পেশাল অফার"
                        className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        হাইলাইট অংশ
                      </label>
                      <input
                        type="text"
                        value={draft.headlineHighlight}
                        onChange={(e) =>
                          updateField('headlineHighlight', e.target.value)
                        }
                        placeholder="যেমন: ৯৯৯ টাকায়"
                        className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-semibold"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        মূল হেডলাইন
                      </label>
                      <input
                        type="text"
                        value={draft.headline}
                        onChange={(e) => updateField('headline', e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-bold"
                      />
                      {headlinePhraseSuggestions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[11px] text-neutral-500">
                            ১-ক্লিকে হাইলাইট বেছে নিন:
                          </span>
                          {headlinePhraseSuggestions.map((phrase) => {
                            const isActive =
                              draft.headlineHighlight.trim() === phrase;
                            return (
                              <button
                                key={phrase}
                                type="button"
                                onClick={() =>
                                  updateField('headlineHighlight', phrase)
                                }
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                                  isActive
                                    ? 'bg-neutral-900 text-white border-neutral-900'
                                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                                }`}
                              >
                                {phrase}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Headline Color & Highlight Style Controls */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        মূল হেডলাইনের রঙ
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={
                            draft.headlineTextColor?.trim() ||
                            (draft.theme === 'obsidian-luxury'
                              ? '#F4F4F5'
                              : '#111827')
                          }
                          onChange={(e) =>
                            updateField('headlineTextColor', e.target.value)
                          }
                          className="h-9 w-11 rounded border border-neutral-300 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => updateField('headlineTextColor', '')}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                            !draft.headlineTextColor
                              ? 'bg-neutral-900 text-white border-neutral-900'
                              : 'bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                          }`}
                        >
                          অটো থিম রঙ
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        হাইলাইট অংশের রঙ
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={currentHighlightColor}
                          onChange={(e) =>
                            updateField('headlineHighlightColor', e.target.value)
                          }
                          className="h-9 w-11 rounded border border-neutral-300 cursor-pointer"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_COLOR_SWATCHES.map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              title={sw.label}
                              onClick={() =>
                                updateField('headlineHighlightColor', sw.hex)
                              }
                              style={{ backgroundColor: sw.hex }}
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                currentHighlightColor.toLowerCase() ===
                                sw.hex.toLowerCase()
                                  ? 'border-neutral-900 scale-110'
                                  : 'border-white shadow-xs'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        হাইলাইট প্রেজেন্টেশন স্টাইল
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(
                          [
                            { id: 'color', label: 'শুধু রঙিন লেখা' },
                            { id: 'badge', label: 'রঙিন গ্লো বক্স' },
                            { id: 'underline', label: 'রঙিন আন্ডারলাইন' },
                            { id: 'gradient', label: 'ডুয়াল গ্রেডিয়েন্ট' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() =>
                              updateField('headlineHighlightStyle', st.id)
                            }
                            className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                              currentHighlightStyle === st.id
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        ছোট বিবরণ
                      </label>
                      <textarea
                        rows={2}
                        value={draft.subheadline}
                        onChange={(e) => updateField('subheadline', e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 3: Brand Name Watermark, Accent & URL */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-5 border-t border-neutral-200">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      শপ / ব্র্যান্ডের নাম
                    </label>
                    <input
                      type="text"
                      value={draft.brandName}
                      onChange={(e) => updateField('brandName', e.target.value)}
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      উপরে শপের নাম দেখানোর ধরন
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'watermark', label: 'ছোট ওয়াটারমার্ক' },
                          { id: 'minimal', label: 'মিনিমাল লেখা' },
                          { id: 'hidden', label: 'উপরে লুকান' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => updateField('brandDisplayMode', mode.id)}
                          className={`px-2 py-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            currentBrandDisplayMode === mode.id
                              ? 'bg-neutral-900 text-white border-neutral-900'
                              : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      পেজ লিংক নাম
                    </label>
                    <input
                      type="text"
                      value={draft.slug}
                      onChange={(e) => updateField('slug', e.target.value)}
                      placeholder="royal-anchor-wall-clock"
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-mono-tabular"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      প্রাইমারি অ্যাকসেন্ট কালার
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={draft.accentColor}
                        onChange={(e) => updateField('accentColor', e.target.value)}
                        className="h-9 w-11 rounded border border-neutral-300 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={draft.accentColor}
                        onChange={(e) => updateField('accentColor', e.target.value)}
                        className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm font-mono-tabular"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      শপের ঠিকানা (PDF ভাউচারে দেখাবে)
                    </label>
                    <input
                      type="text"
                      value={draft.shopAddress || ''}
                      onChange={(e) => updateField('shopAddress', e.target.value)}
                      placeholder="যেমন: মিরপুর ১০, ঢাকা-১২১৬, বাংলাদেশ"
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      পেজ স্ট্যাটাস
                    </label>
                    <select
                      value={draft.status}
                      onChange={(e) => {
                        const nextStatus =
                          e.target.value === 'draft' ? 'draft' : 'active';
                        updateField('status', nextStatus);
                      }}
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm bg-white"
                    >
                      <option value="active">Active (লাইভ আছে)</option>
                      <option value="draft">Draft (লুকানো থাকবে)</option>
                    </select>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.isDefault}
                    onChange={(e) => updateField('isDefault', e.target.checked)}
                    className="w-4 h-4 rounded accent-neutral-900"
                  />
                  <span>এটিকে মেইন হোমপেজ (/) হিসেবে সেট করুন</span>
                </label>
              </div>
            )}

            {/* TAB 2: ORDER BUTTONS, GLOW & ANIMATION CONTROL */}
            {activeTab === 'buttons' && (
              <div className="space-y-5">
                <h3 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-orange-600" />
                  অর্ডার বাটন ও অ্যানিমেশন
                </h3>

                {/* Button 1: Hero CTA below product photos */}
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-neutral-900">
                      বাটন ১: ছবির নিচের অর্ডার বাটন
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showHeroCta}
                        onChange={(e) => updateField('showHeroCta', e.target.checked)}
                        className="w-4 h-4 accent-neutral-900"
                      />
                      <span>দেখান</span>
                    </label>
                  </div>

                  {showHeroCta && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          বাটনের লেখা
                        </label>
                        <input
                          type="text"
                          value={draft.ctaText}
                          onChange={(e) => updateField('ctaText', e.target.value)}
                          placeholder="অর্ডার করুন"
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          অ্যানিমেশন স্টাইল
                        </label>
                        <select
                          value={heroCtaAnimation}
                          onChange={(e) =>
                            updateField(
                              'heroCtaAnimation',
                              e.target.value as ButtonAnimationType
                            )
                          }
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium"
                        >
                          <option value="sway">ডানে-বামে দোলা (Sway)</option>
                          <option value="tap-press">ক্লিক প্রেস হিন্ট (Tap / Click)</option>
                          <option value="ripple-ring">ক্লিক ওয়েভ রিং (Cyclic Wave)</option>
                          <option value="heartbeat">হার্টবিট পালস (Double Tap)</option>
                          <option value="shimmer">গ্লাস শিমার (Light Sweep)</option>
                          <option value="none">অ্যানিমেশন ছাড়া (Static)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          নিচের শ্যাডো গ্লো
                        </label>
                        <select
                          value={heroCtaGlow}
                          onChange={(e) =>
                            updateField(
                              'heroCtaGlow',
                              e.target.value as ButtonGlowIntensity
                            )
                          }
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium"
                        >
                          <option value="strong">হাই শ্যাডো গ্লো (Strong)</option>
                          <option value="soft">হালকা শ্যাডো গ্লো (Soft)</option>
                          <option value="none">শ্যাডো গ্লো নেই (বন্ধ)</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          বাটনের কালার
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={heroCtaColor}
                            onChange={(e) =>
                              updateField('heroCtaColor', e.target.value)
                            }
                            className="h-9 w-11 rounded border border-neutral-300 cursor-pointer"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_COLOR_SWATCHES.map((sw) => (
                              <button
                                key={sw.hex}
                                type="button"
                                title={sw.label}
                                onClick={() => updateField('heroCtaColor', sw.hex)}
                                style={{ backgroundColor: sw.hex }}
                                className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                  heroCtaColor.toLowerCase() === sw.hex.toLowerCase()
                                    ? 'border-neutral-900 scale-110'
                                    : 'border-white shadow-xs'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Button 2: Mid Offer Section Dark/Solid CTA */}
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-neutral-900">
                      বাটন ২: অফার অংশের বড় অর্ডার বাটন
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showMidCta}
                        onChange={(e) => updateField('showMidCta', e.target.checked)}
                        className="w-4 h-4 accent-neutral-900"
                      />
                      <span>দেখান</span>
                    </label>
                  </div>

                  {showMidCta && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          বাটনের লেখা
                        </label>
                        <input
                          type="text"
                          value={midCtaText}
                          onChange={(e) => updateField('midCtaText', e.target.value)}
                          placeholder="অর্ডার করুন"
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          বাটনের ধরন
                        </label>
                        <select
                          value={midCtaStyle}
                          onChange={(e) => {
                            const nextStyle = e.target.value === 'solid' ? 'solid' : 'dark';
                            updateField('midCtaStyle', nextStyle);
                          }}
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        >
                          <option value="dark">কালো বাটন + রঙিন বর্ডার (Dark)</option>
                          <option value="solid">পুরো রঙিন বাটন (Solid Color)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          অ্যানিমেশন স্টাইল
                        </label>
                        <select
                          value={midCtaAnimation}
                          onChange={(e) =>
                            updateField(
                              'midCtaAnimation',
                              e.target.value as ButtonAnimationType
                            )
                          }
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium"
                        >
                          <option value="tap-press">ক্লিক প্রেস হিন্ট (Tap / Click)</option>
                          <option value="ripple-ring">ক্লিক ওয়েভ রিং (Cyclic Wave)</option>
                          <option value="heartbeat">হার্টবিট পালস (Double Tap)</option>
                          <option value="shimmer">গ্লাস শিমার (Light Sweep)</option>
                          <option value="sway">ডানে-বামে দোলা (Sway)</option>
                          <option value="none">অ্যানিমেশন ছাড়া (Static)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          নিচের শ্যাডো গ্লো
                        </label>
                        <select
                          value={midCtaGlow}
                          onChange={(e) =>
                            updateField(
                              'midCtaGlow',
                              e.target.value as ButtonGlowIntensity
                            )
                          }
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium"
                        >
                          <option value="strong">হাই শ্যাডো গ্লো (Strong)</option>
                          <option value="soft">হালকা শ্যাডো গ্লো (Soft)</option>
                          <option value="none">শ্যাডো গ্লো নেই (বন্ধ)</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          বর্ডার / বাটন কালার
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={midCtaColor}
                            onChange={(e) =>
                              updateField('midCtaColor', e.target.value)
                            }
                            className="h-9 w-11 rounded border border-neutral-300 cursor-pointer"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_COLOR_SWATCHES.map((sw) => (
                              <button
                                key={sw.hex}
                                type="button"
                                title={sw.label}
                                onClick={() => updateField('midCtaColor', sw.hex)}
                                style={{ backgroundColor: sw.hex }}
                                className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                  midCtaColor.toLowerCase() === sw.hex.toLowerCase()
                                    ? 'border-neutral-900 scale-110'
                                    : 'border-white shadow-xs'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Button 3: Checkout Submit Confirm CTA */}
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3">
                  <div className="text-xs font-bold text-neutral-900">
                    বাটন ৩: কনফার্ম অর্ডার বাটন
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-neutral-700">
                        কনফার্ম বাটনের লেখা
                      </label>
                      <input
                        type="text"
                        value={confirmCtaText}
                        onChange={(e) => updateField('confirmCtaText', e.target.value)}
                        placeholder="কনফার্ম অর্ডার"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-neutral-700">
                        কনফার্ম বাটনের কালার
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={confirmCtaColor}
                          onChange={(e) =>
                            updateField('confirmCtaColor', e.target.value)
                          }
                          className="h-9 w-11 rounded border border-neutral-300 cursor-pointer"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_COLOR_SWATCHES.map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              title={sw.label}
                              onClick={() => updateField('confirmCtaColor', sw.hex)}
                              style={{ backgroundColor: sw.hex }}
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                confirmCtaColor.toLowerCase() === sw.hex.toLowerCase()
                                  ? 'border-neutral-900 scale-110'
                                  : 'border-white shadow-xs'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-neutral-700">
                        কনফার্ম বাটনের অ্যানিমেশন
                      </label>
                      <select
                        value={confirmCtaAnimation}
                        onChange={(e) =>
                          updateField(
                            'confirmCtaAnimation',
                            e.target.value as ButtonAnimationType
                          )
                        }
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium"
                      >
                        <option value="ripple-ring">ক্লিক ওয়েভ রিং (Cyclic Wave)</option>
                        <option value="tap-press">ক্লিক প্রেস হিন্ট (Tap / Click)</option>
                        <option value="heartbeat">হার্টবিট পালস (Double Tap)</option>
                        <option value="shimmer">গ্লাস শিমার (Light Sweep)</option>
                        <option value="sway">ডানে-বামে দোলা (Sway)</option>
                        <option value="none">অ্যানিমেশন ছাড়া (Static)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-neutral-700">
                        নিচের শ্যাডো গ্লো
                      </label>
                      <select
                        value={confirmCtaGlow}
                        onChange={(e) =>
                          updateField(
                            'confirmCtaGlow',
                            e.target.value as ButtonGlowIntensity
                          )
                        }
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium"
                      >
                        <option value="strong">হাই শ্যাডো গ্লো (Strong)</option>
                        <option value="soft">হালকা শ্যাডো গ্লো (Soft)</option>
                        <option value="none">শ্যাডো গ্লো নেই (বন্ধ)</option>
                      </select>
                    </div>
                  </div>
                  <div className="pt-1 space-y-1.5">
                    <label className="block text-[11px] font-semibold text-neutral-700">
                      কনফার্ম বাটনের শেপ (আকার)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          {
                            id: 'rounded-rect',
                            label: 'চারকোনা + হালকা রাউন্ড',
                            hint: 'ক্লাসিক স্টাইল (আগের মতো)',
                            previewRadius: 'rounded-md',
                          },
                          {
                            id: 'soft-box',
                            label: 'মাঝারি রাউন্ড বক্স',
                            hint: 'মসৃণ বক্স শেপ',
                            previewRadius: 'rounded-xl',
                          },
                          {
                            id: 'pill',
                            label: 'পুরো গোল (Round)',
                            hint: 'পিল বা গোল শেপ',
                            previewRadius: 'rounded-full',
                          },
                        ] as const
                      ).map((opt) => {
                        const selected = confirmCtaShape === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateField('confirmCtaShape', opt.id)}
                            className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-all cursor-pointer ${
                              selected
                                ? 'border-neutral-900 bg-white ring-1 ring-neutral-900 shadow-xs'
                                : 'border-neutral-200 bg-white/70 hover:border-neutral-300'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: confirmCtaColor }}
                              className={`w-8 h-5 shrink-0 ${opt.previewRadius} shadow-xs`}
                            />
                            <span className="min-w-0">
                              <span className="block text-[11px] font-bold text-neutral-900 truncate">
                                {opt.label}
                              </span>
                              <span className="block text-[10px] text-neutral-500 truncate">
                                {opt.hint}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: PHOTOS, WHATSAPP/CALL SUPPORT & OFFER SETTINGS */}
            {activeTab === 'content' && (
              <div className="space-y-6">
                {/* Per-Landing Page WhatsApp & Call Numbers */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <PhoneCall className="w-4 h-4 text-emerald-700 shrink-0" />
                    <h3 className="text-xs sm:text-sm font-bold text-neutral-900">
                      WhatsApp ও কল নাম্বার
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-700">
                        WhatsApp নাম্বার (এই পেজের জন্য)
                      </label>
                      <input
                        type="text"
                        value={draft.whatsappNumber}
                        onChange={(e) => updateField('whatsappNumber', e.target.value)}
                        placeholder="01881123353"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-mono-tabular font-bold"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-neutral-700">
                        হেল্পলাইন / সরাসরি কল নাম্বার
                      </label>
                      <input
                        type="text"
                        value={draft.brandPhone}
                        onChange={(e) => updateField('brandPhone', e.target.value)}
                        placeholder="01881123353"
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-mono-tabular font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Offer Timer, Social Proof & Video */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      সোশ্যাল প্রুফ লেখা (ফর্মের উপরে ফ্লেম ব্যানার)
                    </label>
                    <input
                      type="text"
                      value={draft.socialProofText}
                      onChange={(e) =>
                        updateField('socialProofText', e.target.value)
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-2.5 sm:col-span-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-neutral-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.countdownEnabled}
                          onChange={(e) =>
                            updateField('countdownEnabled', e.target.checked)
                          }
                          className="w-4 h-4 accent-neutral-900"
                        />
                        <span>অফার কাউন্টডাউন টাইমার চালু রাখুন</span>
                      </label>
                      {draft.countdownEnabled && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-neutral-600">সময়:</span>
                          <input
                            type="number"
                            min={1}
                            max={72}
                            value={draft.countdownHours}
                            onChange={(e) =>
                              updateField(
                                'countdownHours',
                                Math.max(1, Number(e.target.value) || 12)
                              )
                            }
                            className="w-16 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                          />
                          <span className="text-xs text-neutral-500">ঘণ্টা</span>
                        </div>
                      )}
                    </div>

                    {draft.countdownEnabled && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-neutral-200/80">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-neutral-700">
                            টাইমার উপরের ব্যাজের লেখা (যেমন: অফার অফার অফার)
                          </label>
                          <input
                            type="text"
                            value={draft.countdownLabel ?? 'LIMITED TIME OFFER'}
                            onChange={(e) =>
                              updateField('countdownLabel', e.target.value)
                            }
                            placeholder="LIMITED TIME OFFER / লিমিটেড টাইম অফার / অফার অফার অফার"
                            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs sm:text-sm font-medium"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-neutral-700">
                            টাইমারের ভাষা (সংখ্যা ও ঘণ্টা/মিনিট/সেকেন্ড)
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                { id: 'bn', label: 'বাংলা (১২ ঘণ্টা)' },
                                { id: 'en', label: 'English (12 Hours)' },
                              ] as const
                            ).map((langOpt) => {
                              const active =
                                (draft.countdownLanguage || 'bn') === langOpt.id;
                              return (
                                <button
                                  key={langOpt.id}
                                  type="button"
                                  onClick={() =>
                                    updateField('countdownLanguage', langOpt.id)
                                  }
                                  className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                                    active
                                      ? 'border-neutral-900 bg-neutral-900 text-white shadow-xs'
                                      : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'
                                  }`}
                                >
                                  {langOpt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      প্রোডাক্ট ভিডিও লিংক (YouTube / MP4 — ঐচ্ছিক)
                    </label>
                    <input
                      type="url"
                      value={draft.videoUrl}
                      onChange={(e) => updateField('videoUrl', e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                {/* Hero Showcase Images */}
                <div className="pt-4 border-t border-neutral-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-neutral-900">
                      প্রোডাক্টের স্লাইডার ছবি
                    </h3>
                    <label className="px-3.5 py-1.5 rounded-lg border border-neutral-300 hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingKey === 'hero' ? 'Uploading...' : 'নতুন ছবি আপলোড'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            handleFileUpload(
                              file,
                              (url) =>
                                updateField('heroImages', [
                                  ...draft.heroImages,
                                  url,
                                ]),
                              'hero'
                            );
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {draft.heroImages.map((img, i) => (
                      <div
                        key={`${img}-${i}`}
                        className="relative group rounded-xl border border-neutral-200 overflow-hidden aspect-[3/4] bg-neutral-100"
                      >
                        <img
                          src={img}
                          alt={`Hero ${i + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              type: 'heroImage',
                              index: i,
                              label: `স্লাইডার ছবি #${i + 1}`,
                            })
                          }
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-red-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer"
                          aria-label="Remove image"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newHeroUrl}
                      onChange={(e) => setNewHeroUrl(e.target.value)}
                      placeholder="অথবা ছবির লিংক পেস্ট করুন (/src/assets/... বা https://...)"
                      className="flex-1 rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newHeroUrl.trim()) return;
                        const nextUrl = newHeroUrl.trim();
                        updateField('heroImages', [
                          ...draft.heroImages,
                          nextUrl,
                        ]);
                        setNewHeroUrl('');
                      }}
                      className="px-4 py-2 rounded-lg border border-neutral-300 hover:bg-neutral-50 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      লিংক যোগ করুন
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: VARIANTS, PRICING, DISCOUNT & STOCK */}
            {activeTab === 'variants' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-neutral-900">
                    দাম, ডিসকাউন্ট, ভ্যারিয়েন্ট ও স্টক
                  </h3>
                  <button
                    type="button"
                    onClick={addVariant}
                    className="px-3.5 py-2 rounded-lg bg-neutral-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>নতুন ভ্যারিয়েন্ট</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {draft.variants.map((variant, idx) => {
                    const savings = Math.max(
                      0,
                      variant.regularPrice - variant.offerPrice
                    );
                    const pct =
                      variant.regularPrice > 0
                        ? Math.round((savings / variant.regularPrice) * 100)
                        : 0;
                    return (
                      <div
                        key={variant.id}
                        className="rounded-xl border border-neutral-200 p-4 space-y-4 bg-neutral-50/50"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-14 h-14 rounded-lg border border-neutral-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                              {variant.image ? (
                                <img
                                  src={variant.image}
                                  alt={variant.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain p-1"
                                />
                              ) : (
                                <ImageIcon className="w-6 h-6 text-neutral-400" />
                              )}
                            </div>
                            <label className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                              <Upload className="w-3.5 h-3.5" />
                              <span>
                                {uploadingKey === `var-${idx}`
                                  ? 'Uploading...'
                                  : 'ভ্যারিয়েন্ট ছবি'}
                              </span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    handleFileUpload(
                                      file,
                                      (url) => updateVariant(idx, { image: url }),
                                      `var-${idx}`
                                    );
                                  }
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {savings > 0 && (
                              <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 text-xs font-bold tabular-nums">
                                ডিসকাউন্ট: {pct}% ({savings}
                                {draft.currencySymbol} ছাড়)
                              </span>
                            )}
                          </div>

                          {draft.variants.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  type: 'variant',
                                  index: idx,
                                  label: variant.name || `ভ্যারিয়েন্ট #${idx + 1}`,
                                })
                              }
                              className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                              aria-label="Delete variant"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="block text-xs font-semibold text-neutral-700">
                              প্রোডাক্ট / ভ্যারিয়েন্ট নাম
                            </label>
                            <input
                              type="text"
                              value={variant.name}
                              onChange={(e) =>
                                updateVariant(idx, { name: e.target.value })
                              }
                              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-xs font-semibold text-neutral-700">
                              রেগুলার দাম ({draft.currencySymbol})
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={variant.regularPrice}
                              onChange={(e) =>
                                updateVariant(idx, {
                                  regularPrice: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-xs font-semibold text-neutral-700">
                              অফার দাম ({draft.currencySymbol})
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={variant.offerPrice}
                              onChange={(e) =>
                                updateVariant(idx, {
                                  offerPrice: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums font-bold"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-xs font-semibold text-neutral-700">
                              স্টক (পিস)
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                value={variant.stock}
                                onChange={(e) =>
                                  updateVariant(idx, {
                                    stock: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm tabular-nums font-bold"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateVariant(idx, { stock: variant.stock + 10 })
                                }
                                className="px-2 py-2 rounded-lg border border-neutral-300 bg-white text-xs font-semibold hover:bg-neutral-100 cursor-pointer shrink-0"
                              >
                                +10
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="block text-xs font-semibold text-neutral-700">
                              SKU কোড
                            </label>
                            <input
                              type="text"
                              value={variant.sku}
                              onChange={(e) =>
                                updateVariant(idx, { sku: e.target.value })
                              }
                              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-mono-tabular"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-xs font-semibold text-neutral-700">
                              ছবির URL
                            </label>
                            <input
                              type="text"
                              value={variant.image}
                              onChange={(e) =>
                                updateVariant(idx, { image: e.target.value })
                              }
                              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 5: SHIPPING, CHECKOUT FORM LANGUAGE & PAYMENTS */}
            {activeTab === 'shipping' && (
              <div className="space-y-6">
                {/* Billing Details Language Selector */}
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-neutral-900">
                    চেকআউট ফর্মের ভাষা
                  </h3>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'bn', label: 'শুধু বাংলা' },
                        { id: 'en', label: 'English Only' },
                        { id: 'both', label: 'বাংলা ও ইংরেজি' },
                        { id: 'custom', label: 'কাস্টম লিখুন' },
                      ] as const
                    ).map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => updateField('billingLanguage', lang.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                          currentBillingLang === lang.id
                            ? 'bg-neutral-900 text-white border-neutral-900'
                            : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                        }`}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>

                  {currentBillingLang === 'custom' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-neutral-200">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          বিলিং সেকশনের শিরোনাম
                        </label>
                        <input
                          type="text"
                          value={draft.billingHeading || ''}
                          onChange={(e) =>
                            updateField('billingHeading', e.target.value)
                          }
                          placeholder="আপনার তথ্য দিন"
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          অর্ডার সামারি শিরোনাম
                        </label>
                        <input
                          type="text"
                          value={draft.orderSummaryTitle || ''}
                          onChange={(e) =>
                            updateField('orderSummaryTitle', e.target.value)
                          }
                          placeholder="আপনার অর্ডার সামারি"
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          নাম ফিল্ডের লেখা
                        </label>
                        <input
                          type="text"
                          value={draft.billingNameLabel || ''}
                          onChange={(e) =>
                            updateField('billingNameLabel', e.target.value)
                          }
                          placeholder="আপনার নাম"
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          মোবাইল ফিল্ডের লেখা
                        </label>
                        <input
                          type="text"
                          value={draft.billingPhoneLabel || ''}
                          onChange={(e) =>
                            updateField('billingPhoneLabel', e.target.value)
                          }
                          placeholder="মোবাইল নাম্বার"
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <label className="block text-[11px] font-semibold text-neutral-700">
                          ঠিকানা ফিল্ডের লেখা
                        </label>
                        <input
                          type="text"
                          value={draft.billingAddressLabel || ''}
                          onChange={(e) =>
                            updateField('billingAddressLabel', e.target.value)
                          }
                          placeholder="আপনার সম্পূর্ণ ঠিকানা"
                          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      ফর্মের উপরের ট্যাগ
                    </label>
                    <input
                      type="text"
                      value={draft.checkoutSubtitle}
                      onChange={(e) =>
                        updateField('checkoutSubtitle', e.target.value)
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      অর্ডার ফর্মের শিরোনাম
                    </label>
                    <input
                      type="text"
                      value={draft.checkoutTitle}
                      onChange={(e) =>
                        updateField('checkoutTitle', e.target.value)
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 border-t border-neutral-200">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      ঢাকার ভিতরে লেখা
                    </label>
                    <input
                      type="text"
                      value={draft.shippingInsideLabel}
                      onChange={(e) =>
                        updateField('shippingInsideLabel', e.target.value)
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      ঢাকার ভিতরে চার্জ ({draft.currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draft.shippingInsideFee}
                      onChange={(e) =>
                        updateField(
                          'shippingInsideFee',
                          Number(e.target.value) || 0
                        )
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      ফ্রি ডেলিভারি (০ = বন্ধ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draft.freeShippingThreshold}
                      onChange={(e) =>
                        updateField(
                          'freeShippingThreshold',
                          Number(e.target.value) || 0
                        )
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      ঢাকার বাইরে লেখা
                    </label>
                    <input
                      type="text"
                      value={draft.shippingOutsideLabel}
                      onChange={(e) =>
                        updateField('shippingOutsideLabel', e.target.value)
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      ঢাকার বাইরে চার্জ ({draft.currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draft.shippingOutsideFee}
                      onChange={(e) =>
                        updateField(
                          'shippingOutsideFee',
                          Number(e.target.value) || 0
                        )
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-neutral-700">
                      টাকার চিহ্ন (Currency)
                    </label>
                    <input
                      type="text"
                      value={draft.currencySymbol}
                      onChange={(e) =>
                        updateField('currencySymbol', e.target.value)
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-neutral-200 grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-3 p-4 rounded-xl border border-neutral-200">
                    <label className="flex items-center justify-between font-bold text-sm cursor-pointer">
                      <span>ক্যাশ অন ডেলিভারি (COD)</span>
                      <input
                        type="checkbox"
                        checked={draft.codEnabled}
                        onChange={(e) =>
                          updateField('codEnabled', e.target.checked)
                        }
                        className="w-4 h-4 accent-neutral-900"
                      />
                    </label>
                    <textarea
                      rows={2}
                      value={draft.codNote}
                      onChange={(e) => updateField('codNote', e.target.value)}
                      placeholder="COD note shown at checkout"
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="space-y-3 p-4 rounded-xl border border-neutral-200">
                    <label className="flex items-center justify-between font-bold text-sm cursor-pointer">
                      <span>bKash পেমেন্ট অপশন</span>
                      <input
                        type="checkbox"
                        checked={draft.bkashEnabled}
                        onChange={(e) =>
                          updateField('bkashEnabled', e.target.checked)
                        }
                        className="w-4 h-4 accent-neutral-900"
                      />
                    </label>
                    <input
                      type="text"
                      value={draft.bkashNumber}
                      onChange={(e) => updateField('bkashNumber', e.target.value)}
                      placeholder="Merchant / Personal bKash Number"
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
                    />
                    <input
                      type="text"
                      value={draft.bkashNote}
                      onChange={(e) => updateField('bkashNote', e.target.value)}
                      placeholder="Instructions for bKash checkout"
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: HIGHLIGHTS, REVIEWS & FAQ */}
            {activeTab === 'proof' && (
              <div className="space-y-6">
                {/* Features */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-neutral-900">
                      প্রোডাক্ট হাইলাইট
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateField('features', [
                          ...draft.features,
                          { title: 'নতুন বৈশিষ্ট্য', detail: 'বিস্তারিত বর্ণনা লিখুন' },
                        ])
                      }
                      className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-neutral-50"
                    >
                      <Plus className="w-3.5 h-3.5" /> হাইলাইট যোগ করুন
                    </button>
                  </div>
                  <input
                    type="text"
                    value={draft.featuresTitle}
                    onChange={(e) => updateField('featuresTitle', e.target.value)}
                    placeholder="Section title (e.g. কেন এই প্রোডাক্টটি সেরা?)"
                    className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-semibold"
                  />
                  <div className="space-y-2.5">
                    {draft.features.map((feat, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start p-3 rounded-xl border border-neutral-200 bg-neutral-50/50"
                      >
                        <input
                          type="text"
                          value={feat.title}
                          onChange={(e) => {
                            const next = [...draft.features];
                            next[idx] = { ...next[idx], title: e.target.value };
                            updateField('features', next);
                          }}
                          placeholder="Highlight title"
                          className="sm:col-span-4 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          value={feat.detail}
                          onChange={(e) => {
                            const next = [...draft.features];
                            next[idx] = { ...next[idx], detail: e.target.value };
                            updateField('features', next);
                          }}
                          placeholder="Highlight description"
                          className="sm:col-span-7 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              type: 'feature',
                              index: idx,
                              label: feat.title || `হাইলাইট #${idx + 1}`,
                            })
                          }
                          className="sm:col-span-1 p-2 text-red-600 hover:bg-red-50 rounded-lg justify-self-end cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Customer Reviews */}
                <div className="space-y-4 pt-5 border-t border-neutral-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-neutral-900">
                      ক্রেতাদের রিভিউ ({draft.reviews.length}টি)
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        const existingComments = new Set(
                          draft.reviews.map((r) => r.comment.trim())
                        );
                        const toAdd = UNIVERSAL_REVIEW_PRESETS.slice(0, 4).filter(
                          (p) => !existingComments.has(p.comment.trim())
                        );
                        if (toAdd.length > 0) {
                          updateField('reviews', [
                            ...draft.reviews,
                            ...toAdd.map((r) => ({ ...r })),
                          ]);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-orange-300 bg-orange-50 text-orange-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-orange-100"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> ৪টি ডিফল্ট রিভিউ যোগ
                    </button>
                  </div>

                  {/* Default Universal Reviews Selector Library */}
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-neutral-800">
                        ডিফল্ট রিভিউ লাইব্রেরি
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {UNIVERSAL_REVIEW_PRESETS.map((preset, pIdx) => {
                        const isSelected = draft.reviews.some(
                          (r) => r.comment.trim() === preset.comment.trim()
                        );
                        const togglePreset = () => {
                          if (isSelected) {
                            updateField(
                              'reviews',
                              draft.reviews.filter(
                                (r) => r.comment.trim() !== preset.comment.trim()
                              )
                            );
                          } else {
                            updateField('reviews', [...draft.reviews, { ...preset }]);
                          }
                        };
                        return (
                          <button
                            key={pIdx}
                            type="button"
                            onClick={togglePreset}
                            className={`text-left p-2.5 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                              isSelected
                                ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/30'
                                : 'border-neutral-200 bg-white hover:border-neutral-300'
                            }`}
                          >
                            <img
                              src={preset.avatarUrl}
                              alt={preset.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover shrink-0 border border-neutral-200"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-bold text-neutral-900 truncate">
                                  {preset.name} ·{' '}
                                  <span className="font-normal text-neutral-500">
                                    {preset.location}
                                  </span>
                                </span>
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                                    isSelected
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'border-neutral-300 bg-white'
                                  }`}
                                >
                                  {isSelected && <Check className="w-3 h-3" />}
                                </span>
                              </div>
                              <p className="text-[11px] text-neutral-600 line-clamp-2 mt-0.5 leading-relaxed">
                                “{preset.comment}”
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick Add Custom Review with Auto Persona + Avatar */}
                  <div className="rounded-xl border border-neutral-200 bg-white p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-neutral-900">
                        দ্রুত নতুন রিভিউ যোগ করুন (নাম ও ছবি অটো সেট থাকবে — শুধু রিভিউ লিখুন)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(['male', 'female'] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => {
                              setQuickGender(g);
                              const pool = REVIEW_PERSONAS.filter((p) => p.gender === g);
                              const pick = pool[0] || REVIEW_PERSONAS[0];
                              setQuickName(pick.name);
                              setQuickLocation(pick.location);
                              setQuickAvatarUrl(pick.avatarUrl);
                              setQuickPersonaIdx(0);
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                              quickGender === g
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                            }`}
                          >
                            {g === 'male' ? 'ছেলে প্রোফাইল' : 'মেয়ে প্রোফাইল'}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const pool = REVIEW_PERSONAS.filter(
                              (p) => p.gender === quickGender
                            );
                            const nextIdx = (quickPersonaIdx + 1) % pool.length;
                            const pick = pool[nextIdx] || REVIEW_PERSONAS[0];
                            setQuickPersonaIdx(nextIdx);
                            setQuickName(pick.name);
                            setQuickLocation(pick.location);
                            setQuickAvatarUrl(pick.avatarUrl);
                          }}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold border border-neutral-200 text-neutral-700 hover:bg-neutral-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" /> অন্য নাম/ছবি
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-4 flex items-center gap-2.5">
                        <img
                          src={quickAvatarUrl}
                          alt={quickName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-neutral-300 shrink-0"
                        />
                        <input
                          type="text"
                          value={quickName}
                          onChange={(e) => setQuickName(e.target.value)}
                          placeholder="ক্রেতার নাম"
                          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <input
                        type="text"
                        value={quickLocation}
                        onChange={(e) => setQuickLocation(e.target.value)}
                        placeholder="এলাকা / জেলা"
                        className="sm:col-span-3 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                      />
                      <select
                        value={quickRating}
                        onChange={(e) => setQuickRating(Number(e.target.value))}
                        className="sm:col-span-2 rounded-lg border border-neutral-300 px-2.5 py-2 text-sm bg-white"
                      >
                        <option value={5}>★★★★★ (৫)</option>
                        <option value={4}>★★★★☆ (৪)</option>
                        <option value={3}>★★★☆☆ (৩)</option>
                      </select>
                      <div className="sm:col-span-3 flex items-center gap-1.5">
                        {DEFAULT_REVIEW_AVATARS[quickGender].map((url, aIdx) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setQuickAvatarUrl(url)}
                            title={`ছবি ${aIdx + 1}`}
                            className={`w-9 h-9 rounded-full overflow-hidden border-2 cursor-pointer shrink-0 ${
                              quickAvatarUrl === url
                                ? 'border-orange-500 ring-2 ring-orange-200'
                                : 'border-neutral-200 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={url}
                              alt="Avatar option"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={quickComment}
                        onChange={(e) => setQuickComment(e.target.value)}
                        placeholder="এখানে ক্রেতার রিভিউ লিখুন (যেমন: প্রোডাক্ট হাতে পেয়েছি, মান খুবই ভালো...)"
                        className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const trimmedComment = quickComment.trim();
                          if (!trimmedComment) return;
                          const newReview: PageReview = {
                            name: quickName.trim() || 'সম্মানিত ক্রেতা',
                            location: quickLocation.trim() || 'বাংলাদেশ',
                            rating: quickRating,
                            gender: quickGender,
                            avatarUrl: quickAvatarUrl,
                            comment: trimmedComment,
                          };
                          updateField('reviews', [...draft.reviews, newReview]);
                          setQuickComment('');
                          const nextPersona =
                            REVIEW_PERSONAS[
                              (draft.reviews.length + 1) % REVIEW_PERSONAS.length
                            ];
                          setQuickGender(nextPersona.gender);
                          setQuickName(nextPersona.name);
                          setQuickLocation(nextPersona.location);
                          setQuickAvatarUrl(nextPersona.avatarUrl);
                        }}
                        disabled={!quickComment.trim()}
                        className="px-4 py-2 rounded-lg bg-neutral-900 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" /> রিভিউ যোগ করুন
                      </button>
                    </div>
                  </div>

                  {/* Active Reviews List on This Landing Page */}
                  <div className="space-y-2.5">
                    {draft.reviews.map((rev, idx) => {
                      const resolvedAvatar =
                        rev.avatarUrl ||
                        getDefaultAvatarForReviewer(rev.name, idx, rev.gender);
                      const resolvedGender: 'male' | 'female' = rev.gender || 'male';
                      return (
                        <div
                          key={idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 rounded-xl border border-neutral-200 bg-neutral-50/50"
                        >
                          <div className="sm:col-span-3 flex items-center gap-2">
                            <button
                              type="button"
                              title="ছবি/জেন্ডার পরিবর্তন করতে ক্লিক করুন"
                              onClick={() => {
                                const nextGender: 'male' | 'female' =
                                  resolvedGender === 'male' ? 'female' : 'male';
                                const pool = DEFAULT_REVIEW_AVATARS[nextGender];
                                const next = [...draft.reviews];
                                next[idx] = {
                                  ...next[idx],
                                  gender: nextGender,
                                  avatarUrl: pool[idx % pool.length],
                                };
                                updateField('reviews', next);
                              }}
                              className="relative w-9 h-9 rounded-full overflow-hidden border border-neutral-300 shrink-0 cursor-pointer"
                            >
                              <img
                                src={resolvedAvatar}
                                alt={rev.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <input
                              type="text"
                              value={rev.name}
                              onChange={(e) => {
                                const next = [...draft.reviews];
                                next[idx] = { ...next[idx], name: e.target.value };
                                updateField('reviews', next);
                              }}
                              placeholder="Name"
                              className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-sm"
                            />
                          </div>
                          <input
                            type="text"
                            value={rev.location}
                            onChange={(e) => {
                              const next = [...draft.reviews];
                              next[idx] = { ...next[idx], location: e.target.value };
                              updateField('reviews', next);
                            }}
                            placeholder="Location"
                            className="sm:col-span-2 rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-sm"
                          />
                          <input
                            type="text"
                            value={rev.comment}
                            onChange={(e) => {
                              const next = [...draft.reviews];
                              next[idx] = { ...next[idx], comment: e.target.value };
                              updateField('reviews', next);
                            }}
                            placeholder="Review text"
                            className="sm:col-span-6 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                type: 'review',
                                index: idx,
                                label: `${rev.name} (${rev.location})`,
                              })
                            }
                            className="sm:col-span-1 p-2 text-red-600 hover:bg-red-50 rounded-lg justify-self-end cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* FAQs */}
                <div className="space-y-3 pt-4 border-t border-neutral-200">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-neutral-900">
                      সাধারণ প্রশ্নোত্তর (FAQ)
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateField('faqs', [
                          ...draft.faqs,
                          { question: 'প্রশ্ন লিখুন', answer: 'উত্তর লিখুন' },
                        ])
                      }
                      className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> প্রশ্ন যোগ করুন
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {draft.faqs.map((faq, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start p-3 rounded-xl border border-neutral-200 bg-neutral-50/50"
                      >
                        <input
                          type="text"
                          value={faq.question}
                          onChange={(e) => {
                            const next = [...draft.faqs];
                            next[idx] = { ...next[idx], question: e.target.value };
                            updateField('faqs', next);
                          }}
                          placeholder="Question"
                          className="sm:col-span-5 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          value={faq.answer}
                          onChange={(e) => {
                            const next = [...draft.faqs];
                            next[idx] = { ...next[idx], answer: e.target.value };
                            updateField('faqs', next);
                          }}
                          placeholder="Answer"
                          className="sm:col-span-6 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              type: 'faq',
                              index: idx,
                              label: faq.question || `FAQ #${idx + 1}`,
                            })
                          }
                          className="sm:col-span-1 p-2 text-red-600 hover:bg-red-50 rounded-lg justify-self-end cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: Real-Time Interactive Visual Preview */}
        {showLivePreview && (
          <div className="hidden lg:flex lg:w-[46%] xl:w-[50%] h-full flex-col bg-neutral-200/80 border-l border-neutral-200">
            <div className="bg-white/95 backdrop-blur-sm border-b border-neutral-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-neutral-900">
                  লাইভ প্রিভিউ (সেকশনে ক্লিক করে অবস্থান দেখুন):
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {previewJumpItems.map((item) => (
                  <button
                    key={item.section}
                    type="button"
                    onClick={() => {
                      if (previewSection === item.section) return;
                      setPreviewSection(item.section);
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      previewSection === item.section
                        ? 'bg-neutral-900 text-white'
                        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center items-start">
              <div
                className={`bg-white shadow-2xl border border-neutral-300 overflow-hidden transition-all ${
                  previewDevice === 'mobile'
                    ? 'w-[390px] rounded-[2rem] ring-8 ring-neutral-900/90'
                    : 'w-full max-w-4xl rounded-2xl'
                }`}
              >
                <LandingPageView
                  page={draft}
                  plugins={null}
                  highlightOffers={highlightOffers.filter(
                    (o) =>
                      o.enabled &&
                      (o.targetMode === 'all' || o.targetPageIds.includes(draft.id))
                  )}
                  embeddedPreview
                  focusSection={previewSection}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {showTrashModal && (
        <div
          onClick={() => setShowTrashModal(false)}
          className="fixed inset-0 z-[65] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 font-bengali"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-neutral-200 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
          >
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-neutral-900">
                ডিলিট বক্স ({editorTrash.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowTrashModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                aria-label="Close trash box"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto divide-y divide-neutral-200 space-y-1">
              {editorTrash.length === 0 ? (
                <div className="py-10 text-center text-sm text-neutral-500">
                  এডিটর ডিলিট বক্স খালি আছে।
                </div>
              ) : (
                editorTrash.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-neutral-900 truncate">
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div className="text-[11px] text-neutral-500 truncate">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => restoreEditorTrashItem(item)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>আনডু</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditorTrash((prev) =>
                            prev.filter((t) => t.id !== item.id)
                          )
                        }
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label="Clear from trash"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(pendingDelete)}
        title="আইটেমটি ডিলিট করবেন?"
        itemLabel={pendingDelete?.label}
        description="ডিলিট করলে এটি এডিটর ডিলিট বক্সে জমা থাকবে। চাইলে যেকোনো সময় ডিলিট বক্স থেকে ১ ক্লিকে আনডু করতে পারবেন।"
        confirmLabel="হ্যাঁ, ডিলিট করুন"
        onCancel={() => setPendingDelete(null)}
        onConfirm={executePendingDelete}
      />

      <ConfirmActionModal
        open={confirmResetModal}
        title="এই ল্যান্ডিং পেজটি ডিফল্ট ডিজাইনে রিসেট করবেন?"
        itemLabel={draft.brandName || 'নতুন ল্যান্ডিং পেজ'}
        description="রিসেট করলে পেজটির ডিজাইন, ছবি ও অপশন ডিফল্ট টেমপ্লেটে ফিরবে। চিন্তার কিছু নেই — আগের সংস্করণ সেভ থাকবে, চাইলে ১ ক্লিকে আনডু করতে পারবেন।"
        confirmLabel="হ্যাঁ, রিসেট করুন"
        busy={undoResetBusy}
        onCancel={() => setConfirmResetModal(false)}
        onConfirm={handleResetInEditor}
      />

      <ConfirmActionModal
        open={confirmExitUnsaved}
        title="পরিবর্তনগুলো সেভ না করেই ফিরে যাবেন?"
        description="আপনি এই পেজে কিছু পরিবর্তন করেছেন যা এখনো সেভ করা হয়নি। বের হয়ে গেলে অসংরক্ষিত পরিবর্তনগুলো হারিয়ে যাবে।"
        confirmLabel="সেভ ছাড়াই বের হন"
        cancelLabel="থাকুন ও সেভ করুন"
        onCancel={() => setConfirmExitUnsaved(false)}
        onConfirm={() => {
          setConfirmExitUnsaved(false);
          clearLocalDraft();
          onCancel();
        }}
      />

      <TransitionOverlay
        visible={transitionActive || saving || undoResetBusy || Boolean(uploadingKey)}
        accentColor={transitionAccent}
      />
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Eye,
  Gift,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  HighlightOffer,
  HighlightOfferPlacement,
  LandingPage,
} from '../../types';
import { prepareImageDataUrl } from '../../utils/imageUpload';
import { TransitionOverlay } from '../TransitionLoader';
import { ConfirmActionModal } from './ConfirmActionModal';

interface HighlightOffersTabProps {
  offers: HighlightOffer[];
  pages: LandingPage[];
  authToken: string;
  onOffersChanged: (nextOffers: HighlightOffer[]) => void;
}

const PLACEMENT_OPTIONS: {
  value: HighlightOfferPlacement;
  title: string;
  hint: string;
}[] = [
  {
    value: 'above-order-summary',
    title: 'Your order টেবিলের উপরে',
    hint: 'অর্ডার সারাংশ টেবিলের ঠিক উপরে',
  },
  {
    value: 'below-variants',
    title: 'ভ্যারিয়েন্ট ও পরিমাণের নিচে',
    hint: 'পণ্য সিলেক্ট করার পরপরই',
  },
  {
    value: 'before-confirm-btn',
    title: 'কনফার্ম বাটনের উপরে',
    hint: 'অর্ডার কনফার্ম বাটনের ঠিক আগে',
  },
  {
    value: 'below-offer-box',
    title: 'অফার টাইমার কার্ডের নিচে',
    hint: 'টাইমার কার্ডের পর ফর্মের শুরুতে',
  },
];

function toBnDigits(input: string | number): string {
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(input).replace(/\d/g, (d) => bn[Number(d)] ?? d);
}

interface OfferDraftState {
  id?: string;
  enabled: boolean;
  badgeText: string;
  title: string;
  image: string;
  regularPrice: number;
  offerPrice: number;
  promptText: string;
  buttonText: string;
  selectedButtonText: string;
  confirmationNote: string;
  placement: HighlightOfferPlacement;
  targetMode: 'all' | 'selected';
  targetPageIds: string[];
}

function createEmptyOfferDraft(pages: LandingPage[]): OfferDraftState {
  return {
    enabled: true,
    badgeText: '🎁 বিশেষ অফার · শুধু এই অর্ডারে',
    title: '',
    image: '/src/assets/images/anchor_clock_black_1795409090018.jpg',
    regularPrice: 750,
    offerPrice: 550,
    promptText: 'মূল প্রোডাক্টের সাথে এটিও নেবেন?',
    buttonText: 'হ্যাঁ, এটিও নেব',
    selectedButtonText: 'যোগ করা হয়েছে',
    confirmationNote: '',
    placement: 'above-order-summary',
    targetMode: 'all',
    targetPageIds: pages[0] ? [pages[0].id] : [],
  };
}

function createSampleOfferDraft(pages: LandingPage[]): OfferDraftState {
  return {
    enabled: true,
    badgeText: '🎁 বিশেষ অফার · শুধু এই অর্ডারে',
    title: 'যশোরের খাঁটি খেজুরের ঝোলা গুড় ১ কেজি',
    image: '/src/assets/images/anchor_clock_brown_1795409089239.jpg',
    regularPrice: 750,
    offerPrice: 550,
    promptText: 'ঘড়ির সাথে গুড়ও নেবেন?',
    buttonText: 'হ্যাঁ, গুড়ও নেব',
    selectedButtonText: 'যোগ করা হয়েছে',
    confirmationNote:
      'গুড় আপনার অর্ডারে যোগ হয়েছে! ঘড়ির সাথে একই পার্সেলে, একই ডেলিভারি চার্জে অফার দামে পাবেন।',
    placement: 'above-order-summary',
    targetMode: 'all',
    targetPageIds: pages[0] ? [pages[0].id] : [],
  };
}

export const HighlightOffersTab: React.FC<HighlightOffersTabProps> = ({
  offers,
  pages,
  authToken,
  onOffersChanged,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<OfferDraftState>(() =>
    createEmptyOfferDraft(pages)
  );
  const [previewSelected, setPreviewSelected] = useState(false);
  const [previewToggling, setPreviewToggling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] =
    useState<HighlightOffer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeCount = useMemo(
    () => offers.filter((o) => o.enabled).length,
    [offers]
  );

  const openCreateModal = (sample = false) => {
    setFormError('');
    setPreviewSelected(false);
    setPreviewToggling(false);
    setDraft(sample ? createSampleOfferDraft(pages) : createEmptyOfferDraft(pages));
    setModalOpen(true);
  };

  const openEditModal = (offer: HighlightOffer) => {
    setFormError('');
    setPreviewSelected(false);
    setPreviewToggling(false);
    setDraft({
      id: offer.id,
      enabled: offer.enabled,
      badgeText: offer.badgeText,
      title: offer.title,
      image: offer.image,
      regularPrice: offer.regularPrice,
      offerPrice: offer.offerPrice,
      promptText: offer.promptText,
      buttonText: offer.buttonText,
      selectedButtonText: offer.selectedButtonText,
      confirmationNote: offer.confirmationNote || '',
      placement: offer.placement,
      targetMode: offer.targetMode,
      targetPageIds: Array.isArray(offer.targetPageIds)
        ? [...offer.targetPageIds]
        : [],
    });
    setModalOpen(true);
  };

  const handleUploadImage = async (file: File) => {
    setFormError('');
    setUploadingImage(true);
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
      let data: { url?: string; error?: string } = {};
      try {
        data = JSON.parse(text);
      } catch {
        data = {};
      }
      if (!res.ok || !data.url) {
        setFormError(data.error || 'ছবি আপলোড করা যায়নি। দয়া করে ছোট সাইজের ছবি দিন।');
        return;
      }
      setDraft((prev) => ({ ...prev, image: data.url! }));
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? err.message
          : 'ছবি আপলোড করতে সমস্যা হয়েছে।'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!draft.title.trim()) {
      setFormError('হাইলাইট অফার প্রোডাক্টের নাম লিখুন।');
      return;
    }
    if (draft.offerPrice <= 0) {
      setFormError('অফার মূল্য ০ টাকার বেশি হতে হবে।');
      return;
    }
    if (draft.targetMode === 'selected' && draft.targetPageIds.length === 0) {
      setFormError('কমপক্ষে একটি ল্যান্ডিং পেজ সিলেক্ট করুন অথবা "সব ল্যান্ডিং পেজে দেখাবে" বেছে নিন।');
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(draft.id);
      const endpoint = isEdit
        ? `/api/admin/offers/${draft.id}`
        : '/api/admin/offers';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'হাইলাইট অফার সেভ করা যায়নি।');
        return;
      }
      if (Array.isArray(data.highlightOffers)) {
        onOffersChanged(data.highlightOffers as HighlightOffer[]);
      }
      setModalOpen(false);
      setNotice({
        type: 'success',
        text: isEdit
          ? `“${draft.title}” হাইলাইট অফারটি আপডেট হয়েছে এবং লাইভ পেজে সেট হয়েছে!`
          : `“${draft.title}” নতুন হাইলাইট অফার তৈরি হয়েছে এবং লাইভ পেজে যুক্ত হয়েছে!`,
      });
    } catch {
      setFormError('নেটওয়ার্ক সমস্যার কারণে সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (offer: HighlightOffer) => {
    setTogglingId(offer.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/offers/${offer.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ enabled: !offer.enabled }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.highlightOffers)) {
        onOffersChanged(data.highlightOffers as HighlightOffer[]);
      } else {
        setNotice({
          type: 'error',
          text: data.error || 'স্ট্যাটাস পরিবর্তন করা যায়নি।',
        });
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleDuplicateOffer = async (offer: HighlightOffer) => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/offers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          ...offer,
          id: undefined,
          title: `${offer.title} (কপি)`,
          enabled: false,
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.highlightOffers)) {
        onOffersChanged(data.highlightOffers as HighlightOffer[]);
        setNotice({
          type: 'success',
          text: `“${offer.title}” কপি করা হয়েছে (এখন অফ অবস্থায় আছে)।`,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOffer = async () => {
    if (!confirmDeleteTarget) return;
    setDeleting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/offers/${confirmDeleteTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.highlightOffers)) {
        onOffersChanged(data.highlightOffers as HighlightOffer[]);
        setNotice({
          type: 'success',
          text: `“${confirmDeleteTarget.title}” হাইলাইট অফারটি ডিলিট করা হয়েছে।`,
        });
        setConfirmDeleteTarget(null);
      } else {
        setNotice({
          type: 'error',
          text: data.error || 'অফারটি ডিলিট করা যায়নি।',
        });
      }
    } finally {
      setDeleting(false);
    }
  };

  const previewRegular = Math.max(draft.regularPrice || 0, draft.offerPrice || 0);
  const previewSavings = Math.max(0, previewRegular - (draft.offerPrice || 0));

  const getPlacementLabel = (placement: HighlightOfferPlacement) => {
    const found = PLACEMENT_OPTIONS.find((p) => p.value === placement);
    return found ? found.title.replace(' (Recommended)', '') : placement;
  };

  const getTargetSummary = (offer: HighlightOffer) => {
    if (offer.targetMode === 'all') {
      return `সব ল্যান্ডিং পেজ (${pages.length}টি)`;
    }
    const matched = pages.filter((p) => offer.targetPageIds.includes(p.id));
    if (matched.length === 0) return 'কোনো পেজ সিলেক্ট করা নেই';
    if (matched.length <= 2) return matched.map((p) => p.brandName).join(', ');
    return `${matched[0].brandName}, ${matched[1].brandName} +${matched.length - 2}টি`;
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-xl font-bold text-neutral-900">
            হাইলাইট অফার
          </h2>
          <span className="text-xs font-semibold text-neutral-500 tabular-nums">
            {activeCount}টি চালু
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateModal(true)}
            className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-orange-600" />
            <span>স্যাম্পল দেখুন</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal(false)}
            className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন অফার</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Offer List or Empty State */}
      {offers.length === 0 ? (
        <div className="bg-white border border-dashed border-neutral-300 rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center mx-auto">
            <Gift className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-neutral-900">
            কোনো হাইলাইট অফার নেই
          </h3>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openCreateModal(true)}
              className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>স্যাম্পল অফার</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(false)}
              className="px-4 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>নতুন তৈরি</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {offers.map((offer) => {
            const savings = Math.max(0, offer.regularPrice - offer.offerPrice);
            return (
              <div
                key={offer.id}
                className={`rounded-2xl border bg-white p-5 flex flex-col justify-between gap-4 transition-colors ${
                  offer.enabled
                    ? 'border-neutral-200'
                    : 'border-neutral-200 opacity-75 bg-neutral-50/70'
                }`}
              >
                <div className="space-y-3">
                  {/* Top unboxed status */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-orange-700 truncate">
                      {offer.badgeText}
                    </span>
                    <button
                      type="button"
                      disabled={togglingId === offer.id}
                      onClick={() => void handleToggleEnabled(offer)}
                      className={`font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-65 cursor-pointer shrink-0 ${
                        offer.enabled
                          ? 'text-emerald-700 hover:text-emerald-800'
                          : 'text-neutral-500 hover:text-neutral-800'
                      }`}
                    >
                      {togglingId === offer.id && (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      )}
                      <span>
                        {togglingId === offer.id
                          ? 'আপডেট হচ্ছে...'
                          : offer.enabled
                            ? '● চালু'
                            : '○ বন্ধ'}
                      </span>
                    </button>
                  </div>

                  {/* Product row */}
                  <div className="flex items-center gap-3.5">
                    <div className="w-16 h-16 rounded-xl border border-neutral-200 bg-neutral-50 overflow-hidden shrink-0 p-1">
                      <img
                        src={offer.image}
                        alt={offer.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain rounded-lg"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="font-bold text-sm sm:text-base text-neutral-900 leading-snug">
                        {offer.title}
                      </h3>
                      <div className="flex items-center gap-2 flex-wrap tabular-nums text-xs">
                        <span className="text-base font-extrabold text-emerald-700">
                          {offer.offerPrice.toLocaleString()} টাকা
                        </span>
                        {offer.regularPrice > offer.offerPrice && (
                          <span className="text-neutral-400 line-through">
                            {offer.regularPrice.toLocaleString()} টাকা
                          </span>
                        )}
                        {savings > 0 && (
                          <span className="text-rose-600 font-semibold">
                            · {savings.toLocaleString()} টাকা ছাড়
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Clean single-line metadata */}
                  <div className="text-xs text-neutral-500 truncate">
                    {getPlacementLabel(offer.placement)} · {getTargetSummary(offer)}
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={() => openEditModal(offer)}
                    className="px-3.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>এডিট</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving || Boolean(togglingId)}
                    onClick={() => void handleDuplicateOffer(offer)}
                    className="px-3 py-1.5 rounded-lg border border-neutral-300 hover:bg-neutral-50 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>কপি</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTarget(offer)}
                    className="ml-auto p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                    aria-label="Delete highlight offer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Highlight Offer Modal with Live Interactive Card Preview */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-neutral-200 flex flex-col"
          >
            <div className="sticky top-0 z-10 bg-white border-b border-neutral-200 px-5 py-4 flex items-center justify-between gap-3">
              <h3 className="text-base sm:text-lg font-bold text-neutral-900">
                {draft.id ? 'হাইলাইট অফার এডিট' : 'নতুন হাইলাইট অফার'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg hover:bg-neutral-100 text-neutral-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOffer} className="p-5 space-y-5">
              {/* Live Interactive Card Preview (Exact Landing Page Visual) */}
              <div className="rounded-2xl bg-neutral-50 border border-neutral-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-neutral-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-orange-600" />
                    <span>লাইভ কার্ড প্রিভিউ (বাটনে ক্লিক করে টেস্ট করুন)</span>
                  </span>
                  {previewSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewToggling(true);
                        window.setTimeout(() => {
                          setPreviewSelected(false);
                          setPreviewToggling(false);
                        }, 180);
                      }}
                      className="inline-flex items-center gap-1 text-emerald-700 hover:text-rose-600 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>অর্ডারে যুক্ত আছে · রিসেট করুন</span>
                    </button>
                  )}
                </div>

                <div
                  className={`max-w-md mx-auto rounded-2xl border-2 p-3.5 sm:p-4 space-y-3 transition-all ${
                    previewSelected
                      ? 'border-solid border-emerald-600 bg-white shadow-[0_8px_22px_-12px_rgba(5,150,105,0.24)]'
                      : 'border-dashed border-orange-400 bg-[#FFF9F4]'
                  }`}
                >
                  {draft.badgeText.trim() && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100/80 text-orange-700 text-xs font-bold">
                      <span>{draft.badgeText}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-16 h-16 rounded-xl bg-white border border-neutral-200 p-1 shrink-0 overflow-hidden">
                        <img
                          src={draft.image}
                          alt={draft.title || 'Offer preview'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain rounded-lg"
                        />
                      </div>
                      <div className="font-bold text-sm sm:text-base text-neutral-900 leading-snug">
                        {draft.title.trim() || 'আপনার অফার প্রোডাক্টের নাম'}
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums space-y-0.5">
                      <div className="text-lg font-extrabold text-emerald-700 leading-none">
                        {toBnDigits(draft.offerPrice || 0)} টাকা
                      </div>
                      {previewRegular > (draft.offerPrice || 0) && (
                        <div className="text-xs text-neutral-500 line-through">
                          {toBnDigits(previewRegular)} টাকা
                        </div>
                      )}
                      {previewSavings > 0 && (
                        <div className="relative overflow-hidden inline-flex items-center px-2.5 py-0.5 rounded-md bg-gradient-to-r from-rose-600 via-red-500 to-rose-600 text-white text-[10px] font-bold shadow-xs animate-badge-pulse">
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 overflow-hidden animate-cta-sheen"
                          >
                            <span className="block h-full w-1/2 mx-auto bg-gradient-to-r from-transparent via-white/55 to-transparent -skew-x-12" />
                          </span>
                          <span className="relative z-10">
                            {toBnDigits(previewSavings)} টাকা কম
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {previewSelected ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-xs sm:text-sm font-semibold leading-relaxed text-emerald-800">
                      {previewToggling ? (
                        <span className="inline-flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span>অর্ডার আপডেট হচ্ছে...</span>
                        </span>
                      ) : (
                        <span>
                          {draft.confirmationNote.trim() ||
                            `${draft.title.trim() || 'এই প্রোডাক্টটি'} আপনার অর্ডারে যোগ হয়েছে! মূল প্রোডাক্টের সাথে একই পার্সেলে, একই ডেলিভারি চার্জে অফার দামে পাবেন।`}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="border-t border-dashed border-orange-300/80 pt-2.5 flex items-center justify-between gap-2.5">
                      <span className="text-xs sm:text-sm font-bold text-orange-700">
                        {draft.promptText || 'মূল প্রোডাক্টের সাথে এটিও নেবেন?'}
                      </span>
                      <div className="relative inline-flex shrink-0">
                        {!previewToggling && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-xl border-2 border-emerald-500/70 animate-offer-halo"
                          />
                        )}
                        <button
                          type="button"
                          disabled={previewToggling}
                          onClick={() => {
                            setPreviewToggling(true);
                            window.setTimeout(() => {
                              setPreviewSelected(true);
                              setPreviewToggling(false);
                            }, 180);
                          }}
                          className={`relative overflow-hidden px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold border-2 border-emerald-600 bg-white text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1.5 transition-colors disabled:opacity-75 cursor-pointer shrink-0 shadow-[0_4px_14px_-4px_rgba(5,150,105,0.35)] ${
                            !previewToggling ? 'animate-offer-invite' : ''
                          }`}
                        >
                          {!previewToggling && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 overflow-hidden animate-cta-sheen"
                            >
                              <span className="block h-full w-1/3 mx-auto bg-gradient-to-r from-transparent via-emerald-400/25 to-transparent -skew-x-12" />
                            </span>
                          )}
                          <span className="relative z-10 inline-flex items-center gap-1.5">
                            {previewToggling && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            <span>
                              {previewToggling
                                ? 'আপডেট হচ্ছে...'
                                : draft.buttonText || 'হ্যাঁ, এটিও নেব'}
                            </span>
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs sm:text-sm font-semibold text-red-700">
                  {formError}
                </div>
              )}

              {/* Product Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-bold text-neutral-700">
                    হাইলাইট প্রোডাক্টের নাম *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.title}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="যেমন: যশোরের খাঁটি খেজুরের ঝোলা গুড় ১ কেজি"
                    className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-neutral-700">
                    উপরের হাইলাইট ব্যাজ লেখা
                  </label>
                  <input
                    type="text"
                    value={draft.badgeText}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, badgeText: e.target.value }))
                    }
                    placeholder="🎁 বিশেষ অফার · শুধু এই অর্ডারে"
                    className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-neutral-700">
                    প্রোডাক্টের ছবি (আপলোড বা লিংক)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={draft.image}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, image: e.target.value }))
                      }
                      placeholder="/uploads/... বা https://..."
                      className="flex-1 rounded-xl border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
                    />
                    <label className="px-3 py-2 rounded-xl border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0">
                      {uploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingImage ? 'আপলোড...' : 'আপলোড'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void handleUploadImage(file);
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-neutral-700">
                    রেগুলার মূল্য (টাকা)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.regularPrice}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        regularPrice: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-neutral-700">
                    স্পেশাল অফার মূল্য (টাকা) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={draft.offerPrice}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        offerPrice: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-neutral-700">
                    প্রশ্ন লেখা
                  </label>
                  <input
                    type="text"
                    value={draft.promptText}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, promptText: e.target.value }))
                    }
                    placeholder="যেমন: ঘড়ির সাথে গুড়ও নেবেন?"
                    className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-neutral-700">
                      বাটনের লেখা
                    </label>
                    <input
                      type="text"
                      value={draft.buttonText}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, buttonText: e.target.value }))
                      }
                      placeholder="হ্যাঁ, এটিও নেব"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-neutral-700">
                      যোগ হওয়ার পরের লেখা
                    </label>
                    <input
                      type="text"
                      value={draft.selectedButtonText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          selectedButtonText: e.target.value,
                        }))
                      }
                      placeholder="যোগ করা হয়েছে"
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-bold text-neutral-700">
                    যোগ হওয়ার পরের মেসেজ
                  </label>
                  <input
                    type="text"
                    value={draft.confirmationNote}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        confirmationNote: e.target.value,
                      }))
                    }
                    placeholder="ফাঁকা রাখলে স্বয়ংক্রিয় মেসেজ দেখাবে"
                    className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Placement Selector */}
              <div className="space-y-2 pt-2 border-t border-neutral-200">
                <label className="block text-xs font-bold text-neutral-800">
                  অবস্থান নির্বাচন
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PLACEMENT_OPTIONS.map((opt) => {
                    const active = draft.placement === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, placement: opt.value }))
                        }
                        className={`text-left rounded-xl border-2 p-3 transition-all cursor-pointer ${
                          active
                            ? 'border-orange-500 bg-orange-50/70'
                            : 'border-neutral-200 hover:border-neutral-300 bg-white'
                        }`}
                      >
                        <div className="text-xs font-bold text-neutral-900">
                          {opt.title}
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                          {opt.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Landing Page Targeting */}
              <div className="space-y-2.5 pt-2 border-t border-neutral-200">
                <label className="block text-xs font-bold text-neutral-800">
                  কোন কোন ল্যান্ডিং পেজে দেখাবে?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, targetMode: 'all' }))
                    }
                    className={`text-left rounded-xl border-2 p-3 cursor-pointer ${
                      draft.targetMode === 'all'
                        ? 'border-neutral-900 bg-neutral-50'
                        : 'border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-neutral-900">
                      সব ল্যান্ডিং পেজে দেখাবে
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      আগের ও ভবিষ্যতে তৈরি সব নতুন ল্যান্ডিং পেজে অটো দেখাবে
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        targetMode: 'selected',
                        targetPageIds:
                          prev.targetPageIds.length > 0
                            ? prev.targetPageIds
                            : pages[0]
                              ? [pages[0].id]
                              : [],
                      }))
                    }
                    className={`text-left rounded-xl border-2 p-3 cursor-pointer ${
                      draft.targetMode === 'selected'
                        ? 'border-neutral-900 bg-neutral-50'
                        : 'border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-neutral-900">
                      শুধু নির্দিষ্ট ল্যান্ডিং পেজ বেছে নিন
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      আপনার পছন্দমতো পেজে আলাদাভাবে চালু রাখুন
                    </div>
                  </button>
                </div>

                {draft.targetMode === 'selected' && (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                    {pages.map((p) => {
                      const checked = draft.targetPageIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                            checked
                              ? 'border-orange-400 bg-white font-bold text-neutral-900'
                              : 'border-neutral-200 bg-white/60 text-neutral-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const isChecked = e.target.checked;
                              setDraft((prev) => ({
                                ...prev,
                                targetPageIds: isChecked
                                  ? [...prev.targetPageIds, p.id]
                                  : prev.targetPageIds.filter((id) => id !== p.id),
                              }));
                            }}
                            className="rounded border-neutral-300 accent-orange-600"
                          />
                          <span className="truncate">{p.brandName}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Active Toggle & Save Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-200">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>অফারটি এখনই লাইভ পেজে চালু রাখুন</span>
                </label>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-neutral-300 hover:bg-neutral-50 text-xs font-bold text-neutral-700 cursor-pointer"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {saving
                        ? 'সেভ হচ্ছে...'
                        : draft.id
                          ? 'পরিবর্তন সেভ করুন'
                          : 'হাইলাইট অফার তৈরি করুন'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmDeleteTarget)}
        title="হাইলাইট অফারটি ডিলিট করবেন?"
        itemLabel={confirmDeleteTarget?.title}
        description="ডিলিট করলে এই হাইলাইট অফারটি সব ল্যান্ডিং পেজ থেকে সরে যাবে। আগের অর্ডারগুলোর হিসাব অক্ষত থাকবে।"
        confirmLabel="হ্যাঁ, ডিলিট করুন"
        busy={deleting}
        onCancel={() => setConfirmDeleteTarget(null)}
        onConfirm={handleDeleteOffer}
      />

      <TransitionOverlay
        visible={saving || deleting || uploadingImage || Boolean(togglingId)}
        accentColor="#EA580C"
      />
    </div>
  );
};

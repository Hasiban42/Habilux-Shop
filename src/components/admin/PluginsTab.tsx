import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  CheckCircle2,
  Loader2,
  MessageSquare,
  PhoneCall,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type { PluginSettings } from '../../types';
import { TransitionOverlay } from '../TransitionLoader';
import { ConfirmActionModal } from './ConfirmActionModal';

interface PluginsTabProps {
  plugins: PluginSettings;
  authToken: string;
  onUpdated: (next: PluginSettings) => void;
}

export const PluginsTab: React.FC<PluginsTabProps> = ({
  plugins,
  authToken,
  onUpdated,
}) => {
  const [draft, setDraft] = useState<PluginSettings>(() =>
    JSON.parse(JSON.stringify(plugins))
  );

  useEffect(() => {
    setDraft(JSON.parse(JSON.stringify(plugins)));
  }, [plugins]);
  const [newBotToken, setNewBotToken] = useState('');
  const [blockedPhoneInput, setBlockedPhoneInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmRemovePhone, setConfirmRemovePhone] = useState<string | null>(null);
  const [deletedPhonesTrash, setDeletedPhonesTrash] = useState<string[]>([]);

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const payload: PluginSettings = {
        ...draft,
        telegram: {
          ...draft.telegram,
          botToken: newBotToken.trim() ? newBotToken.trim() : undefined,
        },
      };
      const res = await fetch('/api/admin/plugins', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Failed to save plugins.' });
        return;
      }
      setDraft(data.plugins);
      setNewBotToken('');
      onUpdated(data.plugins);
      setNotice({
        type: 'success',
        text: 'Plugin settings saved successfully.',
      });
    } catch {
      setNotice({ type: 'error', text: 'Network error saving plugin settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestTelegram = async () => {
    setTestingTg(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/plugins/telegram/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          botToken: newBotToken.trim(),
          chatId: draft.telegram.chatId.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Telegram test failed.' });
        return;
      }
      setNotice({
        type: 'success',
        text: data.message || 'Test order receipt sent to your Telegram!',
      });
    } catch {
      setNotice({ type: 'error', text: 'Could not reach Telegram API.' });
    } finally {
      setTestingTg(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-neutral-900">
          প্লাগিন ও ইন্টিগ্রেশন
        </h2>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          <span>{saving ? 'সেভ হচ্ছে...' : 'সব সেভ করুন'}</span>
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* 1. Telegram Bot Order Notifier */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-neutral-900">
                  টেলিগ্রাম অর্ডার নোটিফিকেশন
                </h3>
                <p className="text-xs text-neutral-500">
                  নতুন অর্ডার এলেই টেলিগ্রামে মেসেজ যাবে
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={draft.telegram.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    telegram: { ...prev.telegram, enabled: e.target.checked },
                  }))
                }
                className="w-4 h-4 accent-neutral-900"
              />
              <span>{draft.telegram.enabled ? 'চালু' : 'বন্ধ'}</span>
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-neutral-100">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-neutral-700">
                  বট টোকেন
                </label>
                {draft.telegram.botTokenConfigured && (
                  <span className="text-[11px] font-mono-tabular text-emerald-700">
                    সেভ আছে: {draft.telegram.botTokenPreview}
                  </span>
                )}
              </div>
              <input
                type="password"
                value={newBotToken}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewBotToken(val);
                  if (val.trim() && !draft.telegram.enabled && !draft.telegram.botTokenConfigured) {
                    setDraft((prev) => ({
                      ...prev,
                      telegram: { ...prev.telegram, enabled: true },
                    }));
                  }
                }}
                placeholder={
                  draft.telegram.botTokenConfigured
                    ? 'আগের টোকেন রাখতে ফাঁকা রাখুন'
                    : 'টোকেন লিখুন'
                }
                className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-mono-tabular"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                টেলিগ্রাম চ্যাট আইডি
              </label>
              <input
                type="text"
                value={draft.telegram.chatId}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => ({
                    ...prev,
                    telegram: {
                      ...prev.telegram,
                      chatId: val,
                      enabled:
                        val.trim() && !prev.telegram.enabled && !prev.telegram.chatId.trim()
                          ? true
                          : prev.telegram.enabled,
                    },
                  }));
                }}
                placeholder="চ্যাট বা গ্রুপ আইডি"
                className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm font-mono-tabular"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                রিসিট মেসেজ টেমপ্লেট
              </label>
              <textarea
                rows={5}
                value={draft.telegram.customTemplate}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    telegram: {
                      ...prev.telegram,
                      customTemplate: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-mono-tabular"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.telegram.notifyOnStatusChange}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      telegram: {
                        ...prev.telegram,
                        notifyOnStatusChange: e.target.checked,
                      },
                    }))
                  }
                  className="w-4 h-4 accent-neutral-900"
                />
                <span>স্ট্যাটাস বদলালে মেসেজ যাবে</span>
              </label>

              <button
                type="button"
                disabled={testingTg}
                onClick={handleTestTelegram}
                className="px-3.5 py-2 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {testingTg ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{testingTg ? 'পাঠানো হচ্ছে...' : 'টেস্ট পাঠান'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 2. Duplicate & Fraud Order Guard */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-neutral-900">
                  ডুপ্লিকেট অর্ডার প্রতিরোধ
                </h3>
                <p className="text-xs text-neutral-500">
                  একই নাম্বার থেকে বারবার ভুয়া অর্ডার আটকাবে
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={draft.duplicateGuard.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    duplicateGuard: {
                      ...prev.duplicateGuard,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="w-4 h-4 accent-neutral-900"
              />
              <span>{draft.duplicateGuard.enabled ? 'চালু' : 'বন্ধ'}</span>
            </label>
          </div>

          <div className="space-y-3 pt-2 border-t border-neutral-100">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  সময়সীমা (ঘণ্টা)
                </label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={draft.duplicateGuard.cooldownHours}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      duplicateGuard: {
                        ...prev.duplicateGuard,
                        cooldownHours: Number(e.target.value) || 24,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.duplicateGuard.blockActiveStatuses}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        duplicateGuard: {
                          ...prev.duplicateGuard,
                          blockActiveStatuses: e.target.checked,
                        },
                      }))
                    }
                    className="w-4 h-4 accent-neutral-900"
                  />
                  <span>চলমান অর্ডার থাকলে ব্লক</span>
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                সতর্কতা শিরোনাম
              </label>
              <input
                type="text"
                value={draft.duplicateGuard.modalTitle}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    duplicateGuard: {
                      ...prev.duplicateGuard,
                      modalTitle: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                সতর্কতা মেসেজ
              </label>
              <textarea
                rows={2}
                value={draft.duplicateGuard.modalMessage}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    duplicateGuard: {
                      ...prev.duplicateGuard,
                      modalMessage: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-neutral-700">
                ব্লক করা নাম্বার
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={blockedPhoneInput}
                  onChange={(e) => setBlockedPhoneInput(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-mono-tabular"
                />
                <button
                  type="button"
                  onClick={() => {
                    const nextPhone = blockedPhoneInput.trim();
                    if (!nextPhone) return;
                    setDraft((prev) => ({
                      ...prev,
                      duplicateGuard: {
                        ...prev.duplicateGuard,
                        blockedPhones: Array.from(
                          new Set([
                            ...prev.duplicateGuard.blockedPhones,
                            nextPhone,
                          ])
                        ),
                      },
                    }));
                    setBlockedPhoneInput('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold hover:bg-neutral-50 cursor-pointer"
                >
                  ব্লক করুন
                </button>
              </div>
              {draft.duplicateGuard.blockedPhones.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  {draft.duplicateGuard.blockedPhones.map((ph) => (
                    <button
                      key={ph}
                      type="button"
                      onClick={() => setConfirmRemovePhone(ph)}
                      className="px-2.5 py-1 rounded-md border border-red-200 bg-red-50 text-red-700 font-mono-tabular hover:bg-red-100 cursor-pointer"
                    >
                      {ph} ×
                    </button>
                  ))}
                </div>
              )}

              {deletedPhonesTrash.length > 0 && (
                <div className="mt-2 rounded-xl border border-neutral-200 bg-neutral-50 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-600">
                    <span className="inline-flex items-center gap-1">
                      <Trash2 className="w-3 h-3" /> আনডু করুন:
                    </span>
                    <button
                      type="button"
                      onClick={() => setDeletedPhonesTrash([])}
                      className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
                    >
                      খালি করুন
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {deletedPhonesTrash.map((ph) => (
                      <button
                        key={ph}
                        type="button"
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            duplicateGuard: {
                              ...prev.duplicateGuard,
                              blockedPhones: Array.from(
                                new Set([...prev.duplicateGuard.blockedPhones, ph])
                              ),
                            },
                          }));
                          setDeletedPhonesTrash((prev) =>
                            prev.filter((p) => p !== ph)
                          );
                        }}
                        className="px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-mono-tabular font-semibold inline-flex items-center gap-1 hover:bg-emerald-100 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{ph}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Meta / TikTok / GTM Pixel Tracking */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-neutral-900">
                  অ্যাড পিক্সেল ট্র্যাকিং
                </h3>
                <p className="text-xs text-neutral-500">
                  Meta, TikTok ও Google Tag Manager
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={draft.pixelTracking.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    pixelTracking: {
                      ...prev.pixelTracking,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="w-4 h-4 accent-neutral-900"
              />
              <span>{draft.pixelTracking.enabled ? 'চালু' : 'বন্ধ'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-neutral-100">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                Meta Pixel ID
              </label>
              <input
                type="text"
                value={draft.pixelTracking.metaPixelId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    pixelTracking: {
                      ...prev.pixelTracking,
                      metaPixelId: e.target.value,
                    },
                  }))
                }
                placeholder="পিক্সেল আইডি"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                TikTok Pixel ID
              </label>
              <input
                type="text"
                value={draft.pixelTracking.tiktokPixelId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    pixelTracking: {
                      ...prev.pixelTracking,
                      tiktokPixelId: e.target.value,
                    },
                  }))
                }
                placeholder="টিকটক আইডি"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                GTM ID
              </label>
              <input
                type="text"
                value={draft.pixelTracking.gtmId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    pixelTracking: {
                      ...prev.pixelTracking,
                      gtmId: e.target.value,
                    },
                  }))
                }
                placeholder="GTM আইডি"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
          </div>
        </div>

        {/* 4. Checkout UX & Confirmation Utilities */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-neutral-900">
                চেকআউট ও কনফার্মেশন সুবিধা
              </h3>
              <p className="text-xs text-neutral-500">
                নাম্বার যাচাই, হোয়াটসঅ্যাপ ও স্টিকি অর্ডার বাটন
              </p>
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <PhoneCall className="w-4 h-4 text-neutral-500" />
                <div>
                  <div className="text-sm font-semibold text-neutral-900">
                    ১১ ডিজিট ফোন যাচাই
                  </div>
                  <div className="text-xs text-neutral-500">
                    অর্ডারের আগে সঠিক বাংলাদেশি নাম্বার যাচাই করবে
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.bdPhoneValidator.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    bdPhoneValidator: {
                      ...prev.bdPhoneValidator,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="w-4 h-4 accent-neutral-900 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <MessageSquare className="w-4 h-4 text-neutral-500" />
                <div>
                  <div className="text-sm font-semibold text-neutral-900">
                    হোয়াটসঅ্যাপ কুইক কনফার্ম
                  </div>
                  <div className="text-xs text-neutral-500">
                    অর্ডার তালিকা থেকে সরাসরি হোয়াটসঅ্যাপ মেসেজ বাটন
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.whatsappConfirm.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    whatsappConfirm: {
                      ...prev.whatsappConfirm,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="w-4 h-4 accent-neutral-900 cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-neutral-900">
                    মোবাইল স্টিকি অর্ডার বার
                  </div>
                  <div className="text-xs text-neutral-500">
                    স্ক্রিনের নিচে অর্ডার স্ক্রল বাটন দেখাবে
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.stickyOrderBar.enabled}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      stickyOrderBar: {
                        ...prev.stickyOrderBar,
                        enabled: e.target.checked,
                      },
                    }))
                  }
                  className="w-4 h-4 accent-neutral-900 cursor-pointer"
                />
              </div>
              {draft.stickyOrderBar.enabled && (
                <input
                  type="text"
                  value={draft.stickyOrderBar.label}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      stickyOrderBar: {
                        ...prev.stickyOrderBar,
                        label: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-neutral-300 px-3 py-1.5 text-sm"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(confirmRemovePhone)}
        title="ব্লক তালিকা থেকে নাম্বারটি সরাবেন?"
        itemLabel={confirmRemovePhone || undefined}
        description="এটি ডিলিট বক্সে থাকবে এবং চাইলে আনডু করে আবার ব্লক তালিকায় ফিরিয়ে আনতে পারবেন।"
        confirmLabel="হ্যাঁ, সরান"
        onCancel={() => setConfirmRemovePhone(null)}
        onConfirm={() => {
          if (!confirmRemovePhone) return;
          const ph = confirmRemovePhone;
          setDraft((prev) => ({
            ...prev,
            duplicateGuard: {
              ...prev.duplicateGuard,
              blockedPhones: prev.duplicateGuard.blockedPhones.filter(
                (p) => p !== ph
              ),
            },
          }));
          setDeletedPhonesTrash((prev) => Array.from(new Set([ph, ...prev])));
          setConfirmRemovePhone(null);
        }}
      />
      <TransitionOverlay
        visible={saving || testingTg}
        accentColor="#111827"
      />
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
  Loader2,
  LogOut,
  Megaphone,
  PhoneCall,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Smartphone,
  Tag,
  Timer,
  Trash2,
} from 'lucide-react';
import type { ExtraTelegramBot, PluginSettings } from '../../types';
import {
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  type GoogleAccountSummary,
} from '../../utils/googleWorkspaceAuth';
import { TransitionOverlay } from '../TransitionLoader';
import { ConfirmActionModal } from './ConfirmActionModal';
import { GoogleSignInButton } from './GoogleSignInButton';

interface PluginsTabProps {
  plugins: PluginSettings;
  authToken: string;
  onUpdated: (next: PluginSettings) => void;
}

type PluginCategory = 'all' | 'messaging' | 'export' | 'security' | 'storefront';

type PluginKey =
  | 'telegram'
  | 'googleSheetsExport'
  | 'orderConsolidator'
  | 'duplicateGuard'
  | 'bdPhoneValidator'
  | 'pixelTracking'
  | 'stickyOrderBar'
  | 'promoBanner'
  | 'couponCode'
  | 'urgencyAlerts';

interface PluginMeta {
  key: PluginKey;
  title: string;
  subtitle: string;
  category: Exclude<PluginCategory, 'all'>;
}

const PLUGIN_LIST: PluginMeta[] = [
  {
    key: 'telegram',
    title: 'টেলিগ্রাম অর্ডার নোটিফিকেশন',
    subtitle: 'নতুন অর্ডার ও স্ট্যাটাস আপডেট টেলিগ্রামে পাঠাবে',
    category: 'messaging',
  },
  {
    key: 'googleSheetsExport',
    title: 'গুগল শিট ও এক্সেল এক্সপোর্ট',
    subtitle: 'ডিজাইনসহ গুগল শিট, এক্সেল ও কুরিয়ার প্যাকিং রিপোর্ট তৈরি',
    category: 'export',
  },
  {
    key: 'orderConsolidator',
    title: 'অর্ডার একত্রকরণ ও প্যাকিং',
    subtitle: 'একই ক্রেতার একাধিক অর্ডার ও মোট প্যাকিং হিসাব একসাথে দেখাবে',
    category: 'export',
  },
  {
    key: 'duplicateGuard',
    title: 'ডুপ্লিকেট ও ভুয়া অর্ডার প্রতিরোধ',
    subtitle: 'একই নাম্বার থেকে বারবার অপ্রয়োজনীয় অর্ডার আটকাবে',
    category: 'security',
  },
  {
    key: 'bdPhoneValidator',
    title: '১১ ডিজিট মোবাইল যাচাই',
    subtitle: 'চেকআউটে সঠিক ০১ দিয়ে ১১ ডিজিটের বাংলাদেশি নাম্বার যাচাই',
    category: 'security',
  },
  {
    key: 'pixelTracking',
    title: 'অ্যাড পিক্সেল ও GTM ট্র্যাকিং',
    subtitle: 'Meta Pixel, TikTok Pixel এবং Google Tag Manager',
    category: 'security',
  },
  {
    key: 'stickyOrderBar',
    title: 'মোবাইল স্টিকি অর্ডার বার',
    subtitle: 'মোবাইলের নিচে দ্রুত অর্ডার ফর্মে যাওয়ার ফ্লোটিং বাটন',
    category: 'storefront',
  },
  {
    key: 'promoBanner',
    title: 'প্রোমো ব্যানার ও ফ্রি ডেলিভারি বার',
    subtitle: 'ল্যান্ডিং পেজের উপরে অফার অ্যানাউন্সমেন্ট ও ফ্রি ডেলিভারি লক্ষ্য',
    category: 'storefront',
  },
  {
    key: 'couponCode',
    title: 'ডিসকাউন্ট কুপন কোড',
    subtitle: 'চেকআউট ফর্মে ক্রেতাদের প্রোমো কোড ছাড়ের সুবিধা',
    category: 'storefront',
  },
  {
    key: 'urgencyAlerts',
    title: 'লো-স্টক ও আর্জেন্সি অ্যালার্ট',
    subtitle: 'স্টক কমে গেলে পণ্যের নিচে সতর্কতামূলক ব্যাজ দেখাবে',
    category: 'storefront',
  },
];

const CATEGORY_TABS: Array<{ id: PluginCategory; label: string }> = [
  { id: 'all', label: 'সব প্লাগিন' },
  { id: 'messaging', label: 'টেলিগ্রাম ও মেসেজিং' },
  { id: 'export', label: 'গুগল শিট ও অর্ডার' },
  { id: 'security', label: 'সুরক্ষা ও পিক্সেল' },
  { id: 'storefront', label: 'অফার ও স্টোরফ্রন্ট' },
];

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

  const [category, setCategory] = useState<PluginCategory>('all');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({
    telegram: true,
  });

  // Secret input fields (kept empty so stored tokens remain hidden/server-side)
  const [newBotToken, setNewBotToken] = useState('');
  const [clearPrimaryBotToken, setClearPrimaryBotToken] = useState(false);
  const [extraBotTokens, setExtraBotTokens] = useState<Record<string, string>>({});
  const [clearExtraBotTokens, setClearExtraBotTokens] = useState<Record<string, boolean>>({});
  const [showSecrets, setShowSecrets] = useState(false);

  const [blockedPhoneInput, setBlockedPhoneInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testingTgBotId, setTestingTgBotId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmRemovePhone, setConfirmRemovePhone] = useState<string | null>(null);
  const [deletedPhonesTrash, setDeletedPhonesTrash] = useState<string[]>([]);

  // Google Workspace Sign-In state for Google Sheets connector card
  const [googleUser, setGoogleUser] = useState<GoogleAccountSummary | null>(null);
  const [hasGoogleToken, setHasGoogleToken] = useState(false);
  const [googleAuthBusy, setGoogleAuthBusy] = useState(false);

  useEffect(() => {
    const unsub = initGoogleAuth((user, hasTok) => {
      setGoogleUser(user);
      setHasGoogleToken(hasTok);
    });
    return unsub;
  }, []);

  const toggleExpand = (key: PluginKey) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isPluginEnabled = (key: PluginKey): boolean => {
    switch (key) {
      case 'telegram':
        return draft.telegram.enabled;
      case 'googleSheetsExport':
        return draft.googleSheetsExport.enabled;
      case 'orderConsolidator':
        return draft.orderConsolidator.enabled;
      case 'duplicateGuard':
        return draft.duplicateGuard.enabled;
      case 'bdPhoneValidator':
        return draft.bdPhoneValidator.enabled;
      case 'pixelTracking':
        return draft.pixelTracking.enabled;
      case 'stickyOrderBar':
        return draft.stickyOrderBar.enabled;
      case 'promoBanner':
        return draft.promoBanner.enabled;
      case 'couponCode':
        return draft.couponCode.enabled;
      case 'urgencyAlerts':
        return draft.urgencyAlerts.enabled;
    }
  };

  const setPluginEnabled = (key: PluginKey, enabled: boolean) => {
    setDraft((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        enabled,
      },
    }));
  };

  const handleAddExtraBot = () => {
    const nextNum = (draft.telegram.extraBots || []).length + 2;
    const newBot: ExtraTelegramBot = {
      id: `tg-bot-${Date.now().toString(36)}`,
      label: `টেলিগ্রাম বট ${nextNum}`,
      enabled: true,
      chatId: '',
      notifyOnStatusChange: draft.telegram.notifyOnStatusChange,
    };
    setDraft((prev) => ({
      ...prev,
      telegram: {
        ...prev.telegram,
        extraBots: [...(prev.telegram.extraBots || []), newBot],
      },
    }));
  };

  const handleRemoveExtraBot = (botId: string) => {
    setDraft((prev) => ({
      ...prev,
      telegram: {
        ...prev.telegram,
        extraBots: (prev.telegram.extraBots || []).filter((b) => b.id !== botId),
      },
    }));
    setExtraBotTokens((prev) => {
      const next = { ...prev };
      delete next[botId];
      return next;
    });
    setClearExtraBotTokens((prev) => {
      const next = { ...prev };
      delete next[botId];
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const payload: PluginSettings = {
        ...draft,
        telegram: {
          ...draft.telegram,
          botToken: newBotToken.trim() ? newBotToken.trim() : undefined,
          clearBotToken: clearPrimaryBotToken || undefined,
          extraBots: (draft.telegram.extraBots || []).map((bot) => ({
            ...bot,
            botToken: extraBotTokens[bot.id]?.trim()
              ? extraBotTokens[bot.id].trim()
              : undefined,
            clearBotToken: clearExtraBotTokens[bot.id] || undefined,
          })),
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
        setNotice({ type: 'error', text: data.error || 'প্লাগিন সেভ করা যায়নি।' });
        return;
      }
      setDraft(data.plugins);
      setNewBotToken('');
      setClearPrimaryBotToken(false);
      setExtraBotTokens({});
      setClearExtraBotTokens({});
      onUpdated(data.plugins);
      setNotice({
        type: 'success',
        text: 'সব প্লাগিন সেটিংস ও API কী সফলভাবে সেভ হয়েছে।',
      });
    } catch {
      setNotice({ type: 'error', text: 'নেটওয়ার্ক সমস্যার কারণে সেভ হয়নি।' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestTelegram = async (botId = 'primary', customToken?: string, customChatId?: string) => {
    setTestingTgBotId(botId);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/plugins/telegram/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          botId,
          botToken: (customToken ?? (botId === 'primary' ? newBotToken : extraBotTokens[botId] || '')).trim(),
          chatId: (customChatId ?? draft.telegram.chatId).trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'টেলিগ্রাম টেস্ট ব্যর্থ।' });
        return;
      }
      setNotice({
        type: 'success',
        text: data.message || 'টেলিগ্রামে টেস্ট মেসেজ পাঠানো হয়েছে!',
      });
    } catch {
      setNotice({ type: 'error', text: 'টেলিগ্রাম সার্ভারের সাথে যোগাযোগ করা যায়নি।' });
    } finally {
      setTestingTgBotId(null);
    }
  };

  const handleGoogleConnect = async () => {
    setGoogleAuthBusy(true);
    setNotice(null);
    try {
      const { user } = await googleSignIn();
      setGoogleUser(user);
      setHasGoogleToken(true);
      setNotice({
        type: 'success',
        text: `Google অ্যাকাউন্ট (${user.email}) কানেক্ট হয়েছে। এখন অর্ডার তালিকা থেকে সরাসরি Google Sheets এ এক্সপোর্ট করতে পারবেন।`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Google Sign-In সম্পন্ন হয়নি।',
      });
    } finally {
      setGoogleAuthBusy(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    setGoogleAuthBusy(true);
    try {
      await googleSignOut();
      setGoogleUser(null);
      setHasGoogleToken(false);
    } finally {
      setGoogleAuthBusy(false);
    }
  };

  const renderPluginIcon = (key: PluginKey) => {
    switch (key) {
      case 'telegram':
        return <Bell className="w-5 h-5 text-sky-600" />;
      case 'googleSheetsExport':
        return <FileSpreadsheet className="w-5 h-5 text-green-700" />;
      case 'orderConsolidator':
        return <Layers className="w-5 h-5 text-indigo-600" />;
      case 'duplicateGuard':
        return <ShieldAlert className="w-5 h-5 text-amber-600" />;
      case 'bdPhoneValidator':
        return <PhoneCall className="w-5 h-5 text-neutral-700" />;
      case 'pixelTracking':
        return <Activity className="w-5 h-5 text-violet-600" />;
      case 'stickyOrderBar':
        return <Smartphone className="w-5 h-5 text-rose-600" />;
      case 'promoBanner':
        return <Megaphone className="w-5 h-5 text-orange-600" />;
      case 'couponCode':
        return <Tag className="w-5 h-5 text-fuchsia-600" />;
      case 'urgencyAlerts':
        return <Timer className="w-5 h-5 text-red-600" />;
    }
  };

  const renderPluginSettingsBody = (key: PluginKey) => {
    switch (key) {
      case 'telegram': {
        const extraBots = draft.telegram.extraBots || [];
        return (
          <div className="space-y-4 pt-4 border-t border-neutral-100">
            {/* Primary Bot Card */}
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-neutral-900">
                  বট ১ — প্রাইমারি টেলিগ্রাম বট
                </span>
                <button
                  type="button"
                  onClick={() => setShowSecrets((v) => !v)}
                  className="text-[11px] font-semibold text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1 cursor-pointer"
                >
                  {showSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showSecrets ? 'লুকান' : 'টোকেন দেখুন'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-neutral-700">
                      Bot Token
                    </label>
                    {draft.telegram.botTokenConfigured && !clearPrimaryBotToken && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono-tabular text-emerald-700">
                          সেভ: {draft.telegram.botTokenPreview}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setClearPrimaryBotToken(true);
                            setNewBotToken('');
                          }}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          মুছুন
                        </button>
                      </div>
                    )}
                    {clearPrimaryBotToken && (
                      <button
                        type="button"
                        onClick={() => setClearPrimaryBotToken(false)}
                        className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
                      >
                        সেভ করলে মুছবে (ফিরান)
                      </button>
                    )}
                  </div>
                  <input
                    type={showSecrets ? 'text' : 'password'}
                    value={newBotToken}
                    onChange={(e) => {
                      setNewBotToken(e.target.value);
                      if (e.target.value.trim()) setClearPrimaryBotToken(false);
                    }}
                    placeholder={
                      draft.telegram.botTokenConfigured && !clearPrimaryBotToken
                        ? 'নতুন Bot Token দিলে বদলে যাবে'
                        : 'BotFather Token লিখুন'
                    }
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-neutral-700">
                    Telegram Chat ID
                  </label>
                  <input
                    type="text"
                    value={draft.telegram.chatId}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        telegram: { ...prev.telegram, chatId: e.target.value },
                      }))
                    }
                    placeholder="যেমন: -100123456789"
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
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
                  disabled={testingTgBotId !== null}
                  onClick={() => void handleTestTelegram('primary', newBotToken, draft.telegram.chatId)}
                  className="px-3.5 py-2 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  {testingTgBotId === 'primary' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{testingTgBotId === 'primary' ? 'পাঠানো হচ্ছে...' : 'প্রাইমারি টেস্ট'}</span>
                </button>
              </div>
            </div>

            {/* Extra Bots Section */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-neutral-800">
                  অতিরিক্ত টেলিগ্রাম বট ({extraBots.length}টি)
                </span>
                <button
                  type="button"
                  onClick={handleAddExtraBot}
                  className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>নতুন বট যোগ করুন</span>
                </button>
              </div>

              {extraBots.map((bot, idx) => {
                const isClearing = Boolean(clearExtraBotTokens[bot.id]);
                const typedToken = extraBotTokens[bot.id] || '';
                return (
                  <div
                    key={bot.id}
                    className="rounded-xl border border-neutral-200 bg-white p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={bot.label}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            telegram: {
                              ...prev.telegram,
                              extraBots: (prev.telegram.extraBots || []).map((b) =>
                                b.id === bot.id ? { ...b, label: e.target.value } : b
                              ),
                            },
                          }))
                        }
                        placeholder={`টেলিগ্রাম বট ${idx + 2}`}
                        className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-bold text-neutral-900 w-48 sm:w-60"
                      />

                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bot.enabled}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                telegram: {
                                  ...prev.telegram,
                                  extraBots: (prev.telegram.extraBots || []).map((b) =>
                                    b.id === bot.id ? { ...b, enabled: e.target.checked } : b
                                  ),
                                },
                              }))
                            }
                            className="w-3.5 h-3.5 accent-neutral-900"
                          />
                          <span>{bot.enabled ? 'চালু' : 'বন্ধ'}</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraBot(bot.id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Remove Telegram bot"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="block text-xs font-semibold text-neutral-700">
                            Bot Token
                          </label>
                          {bot.botTokenConfigured && !isClearing && (
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-mono-tabular text-emerald-700">
                                সেভ: {bot.botTokenPreview}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setClearExtraBotTokens((prev) => ({ ...prev, [bot.id]: true }));
                                  setExtraBotTokens((prev) => ({ ...prev, [bot.id]: '' }));
                                }}
                                className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                              >
                                মুছুন
                              </button>
                            </div>
                          )}
                          {isClearing && (
                            <button
                              type="button"
                              onClick={() =>
                                setClearExtraBotTokens((prev) => ({ ...prev, [bot.id]: false }))
                              }
                              className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
                            >
                              ফিরিয়ে আনুন
                            </button>
                          )}
                        </div>
                        <input
                          type={showSecrets ? 'text' : 'password'}
                          value={typedToken}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExtraBotTokens((prev) => ({ ...prev, [bot.id]: val }));
                            if (val.trim()) {
                              setClearExtraBotTokens((prev) => ({ ...prev, [bot.id]: false }));
                            }
                          }}
                          placeholder={
                            bot.botTokenConfigured && !isClearing
                              ? 'নতুন Bot Token দিলে বদলে যাবে'
                              : 'BotFather Token লিখুন'
                          }
                          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-neutral-700">
                          Telegram Chat ID
                        </label>
                        <input
                          type="text"
                          value={bot.chatId}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              telegram: {
                                ...prev.telegram,
                                extraBots: (prev.telegram.extraBots || []).map((b) =>
                                  b.id === bot.id ? { ...b, chatId: e.target.value } : b
                                ),
                              },
                            }))
                          }
                          placeholder="যেমন: -100987654321"
                          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bot.notifyOnStatusChange}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              telegram: {
                                ...prev.telegram,
                                extraBots: (prev.telegram.extraBots || []).map((b) =>
                                  b.id === bot.id
                                    ? { ...b, notifyOnStatusChange: e.target.checked }
                                    : b
                                ),
                              },
                            }))
                          }
                          className="w-4 h-4 accent-neutral-900"
                        />
                        <span>স্ট্যাটাস বদলালে এই বটে মেসেজ যাবে</span>
                      </label>

                      <button
                        type="button"
                        disabled={testingTgBotId !== null}
                        onClick={() => void handleTestTelegram(bot.id, typedToken, bot.chatId)}
                        className="px-3 py-1.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        {testingTgBotId === bot.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{testingTgBotId === bot.id ? 'পাঠানো হচ্ছে...' : 'টেস্ট পাঠান'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                রিসিট মেসেজ টেমপ্লেট (সব বটে ব্যবহৃত হবে)
              </label>
              <textarea
                rows={4}
                value={draft.telegram.customTemplate}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    telegram: { ...prev.telegram, customTemplate: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
          </div>
        );
      }

      case 'googleSheetsExport':
        return (
          <div className="space-y-4 pt-4 border-t border-neutral-100">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100">
              <div className="text-xs">
                {googleUser ? (
                  <div className="space-y-0.5">
                    <div className="font-semibold text-emerald-800">
                      কানেক্টেড: {googleUser.displayName}
                    </div>
                    <div className="text-neutral-500">
                      {googleUser.email}
                      {hasGoogleToken ? ' · অ্যাক্সেস সচল' : ' · এক্সপোর্টের সময় সাইন-ইন রিফ্রেশ হবে'}
                    </div>
                  </div>
                ) : (
                  <div className="text-neutral-600">
                    সরাসরি গুগল শিটে এক্সপোর্ট করতে আপনার Google অ্যাকাউন্ট কানেক্ট করুন।
                  </div>
                )}
              </div>
              {googleUser ? (
                <button
                  type="button"
                  disabled={googleAuthBusy}
                  onClick={handleGoogleDisconnect}
                  className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>সাইন আউট</span>
                </button>
              ) : (
                <GoogleSignInButton
                  onClick={handleGoogleConnect}
                  loading={googleAuthBusy}
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  নতুন শিটের নাম (Title)
                </label>
                <input
                  type="text"
                  value={draft.googleSheetsExport.defaultSpreadsheetTitle}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      googleSheetsExport: {
                        ...prev.googleSheetsExport,
                        defaultSpreadsheetTitle: e.target.value,
                      },
                    }))
                  }
                  placeholder="Orders Report"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  ডিফল্ট Spreadsheet ID (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={draft.googleSheetsExport.defaultSpreadsheetId}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      googleSheetsExport: {
                        ...prev.googleSheetsExport,
                        defaultSpreadsheetId: e.target.value,
                      },
                    }))
                  }
                  placeholder="খালি রাখলে প্রতিবার নতুন শিট তৈরি হবে"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-neutral-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.googleSheetsExport.includeSummaryTab}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        googleSheetsExport: {
                          ...prev.googleSheetsExport,
                          includeSummaryTab: e.target.checked,
                        },
                      }))
                    }
                    className="w-4 h-4 accent-neutral-900"
                  />
                  <span>Order Summary ট্যাব</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.googleSheetsExport.includeCourierTab}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        googleSheetsExport: {
                          ...prev.googleSheetsExport,
                          includeCourierTab: e.target.checked,
                        },
                      }))
                    }
                    className="w-4 h-4 accent-neutral-900"
                  />
                  <span>Courier Packing ট্যাব</span>
                </label>
              </div>

              {draft.googleSheetsExport.lastSpreadsheetUrl && (
                <a
                  href={draft.googleSheetsExport.lastSpreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1"
                >
                  <span>সর্বশেষ শিট দেখুন</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        );

      case 'orderConsolidator':
        return (
          <div className="space-y-3 pt-4 border-t border-neutral-100 text-xs">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 font-medium text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.orderConsolidator.mergeSamePhone}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      orderConsolidator: {
                        ...prev.orderConsolidator,
                        mergeSamePhone: e.target.checked,
                      },
                    }))
                  }
                  className="w-4 h-4 accent-neutral-900"
                />
                <span>একই ফোন নাম্বারের অর্ডার একসাথে মার্জ করবে</span>
              </label>

              <label className="inline-flex items-center gap-2 font-medium text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.orderConsolidator.includeAddonsInPacking}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      orderConsolidator: {
                        ...prev.orderConsolidator,
                        includeAddonsInPacking: e.target.checked,
                      },
                    }))
                  }
                  className="w-4 h-4 accent-neutral-900"
                />
                <span>অ্যাড-অন পণ্য প্যাকিং তালিকায় যুক্ত থাকবে</span>
              </label>
            </div>

            <div className="max-w-xs space-y-1">
              <label className="block font-semibold text-neutral-700">
                ডিফল্ট হিসাবের আওতা
              </label>
              <select
                value={draft.orderConsolidator.defaultStatusScope}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    orderConsolidator: {
                      ...prev.orderConsolidator,
                      defaultStatusScope:
                        e.target.value === 'all'
                          ? 'all'
                          : e.target.value === 'active'
                            ? 'active'
                            : 'pending-confirmed',
                    },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs bg-white"
              >
                <option value="pending-confirmed">শুধু পেন্ডিং ও কনফার্মড অর্ডার</option>
                <option value="active">সব চলমান অর্ডার (Pending → Shipped)</option>
                <option value="all">ডেলিভার্ডসহ সব বৈধ অর্ডার</option>
              </select>
            </div>
          </div>
        );

      case 'duplicateGuard':
        return (
          <div className="space-y-3 pt-4 border-t border-neutral-100">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs tabular-nums"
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
                  <span>চলমান অর্ডার থাকলে ব্লক করবে</span>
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
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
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
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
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
                  className="flex-1 rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-mono-tabular"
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
                <div className="pt-2 border-t border-neutral-100 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-neutral-500 font-semibold">
                    <Trash2 className="w-3 h-3" /> আনডু:
                  </span>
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
                      className="px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 font-mono-tabular font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{ph}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );

      case 'bdPhoneValidator':
        return (
          <div className="pt-4 border-t border-neutral-100">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.bdPhoneValidator.strictElevenDigits}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    bdPhoneValidator: {
                      ...prev.bdPhoneValidator,
                      strictElevenDigits: e.target.checked,
                    },
                  }))
                }
                className="w-4 h-4 accent-neutral-900"
              />
              <span>কঠোরভাবে ০১[৩-৯] দিয়ে শুরু ১১ ডিজিট যাচাই করবে</span>
            </label>
          </div>
        );

      case 'pixelTracking':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-neutral-100">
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
                placeholder="1234567890"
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
                placeholder="TikTok ID"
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
                placeholder="GTM-XXXXXX"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular"
              />
            </div>
          </div>
        );

      case 'stickyOrderBar':
        return (
          <div className="space-y-1 pt-4 border-t border-neutral-100">
            <label className="block text-xs font-semibold text-neutral-700">
              স্টিকি বাটনের লেখা
            </label>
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
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
            />
          </div>
        );

      case 'promoBanner':
        return (
          <div className="space-y-3 pt-4 border-t border-neutral-100">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                মূল ঘোষণা বার্তা
              </label>
              <input
                type="text"
                value={draft.promoBanner.text}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    promoBanner: { ...prev.promoBanner, text: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.promoBanner.showFreeShippingProgress}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      promoBanner: {
                        ...prev.promoBanner,
                        showFreeShippingProgress: e.target.checked,
                      },
                    }))
                  }
                  className="w-4 h-4 accent-neutral-900"
                />
                <span>চেকআউটে ফ্রি ডেলিভারি প্রগ্রেস দেখাবে</span>
              </label>
              <div className="flex items-end gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-neutral-600">
                    ব্যাকগ্রাউন্ড
                  </label>
                  <input
                    type="color"
                    value={draft.promoBanner.bgColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        promoBanner: {
                          ...prev.promoBanner,
                          bgColor: e.target.value,
                        },
                      }))
                    }
                    className="w-10 h-8 rounded border border-neutral-300 cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-neutral-600">
                    লেখার রঙ
                  </label>
                  <input
                    type="color"
                    value={draft.promoBanner.textColor}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        promoBanner: {
                          ...prev.promoBanner,
                          textColor: e.target.value,
                        },
                      }))
                    }
                    className="w-10 h-8 rounded border border-neutral-300 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>
        );

      case 'couponCode':
        return (
          <div className="space-y-3 pt-4 border-t border-neutral-100">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  কুপন কোড
                </label>
                <input
                  type="text"
                  value={draft.couponCode.code}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      couponCode: {
                        ...prev.couponCode,
                        code: e.target.value.toUpperCase(),
                      },
                    }))
                  }
                  placeholder="SAVE100"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs font-mono-tabular uppercase font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  ডিসকাউন্ট ধরন
                </label>
                <select
                  value={draft.couponCode.discountType}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      couponCode: {
                        ...prev.couponCode,
                        discountType:
                          e.target.value === 'percent' ? 'percent' : 'fixed',
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="fixed">নির্দিষ্ট টাকা (৳)</option>
                  <option value="percent">শতাংশ (%)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  ছাড়ের পরিমাণ
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.couponCode.discountValue}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      couponCode: {
                        ...prev.couponCode,
                        discountValue: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-neutral-700">
                  সর্বনিম্ন অর্ডার (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.couponCode.minOrderAmount}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      couponCode: {
                        ...prev.couponCode,
                        minOrderAmount: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                চেকআউট সহায়ক লেখা
              </label>
              <input
                type="text"
                value={draft.couponCode.helperText}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    couponCode: {
                      ...prev.couponCode,
                      helperText: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        );

      case 'urgencyAlerts':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-neutral-100">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                স্টক সীমা (পিস)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={draft.urgencyAlerts.lowStockThreshold}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    urgencyAlerts: {
                      ...prev.urgencyAlerts,
                      lowStockThreshold: Number(e.target.value) || 12,
                    },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-semibold text-neutral-700">
                সতর্কতা লেখা (অবশিষ্ট সংখ্যার জন্য {'{stock}'})
              </label>
              <input
                type="text"
                value={draft.urgencyAlerts.lowStockLabel}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    urgencyAlerts: {
                      ...prev.urgencyAlerts,
                      lowStockLabel: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        );
    }
  };

  const visiblePlugins =
    category === 'all'
      ? PLUGIN_LIST
      : PLUGIN_LIST.filter((p) => p.category === category);

  const activeCount = PLUGIN_LIST.filter((p) => isPluginEnabled(p.key)).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-xl font-bold text-neutral-900">
            প্লাগিন ও ইন্টিগ্রেশন
          </h2>
          <span className="text-xs font-semibold text-neutral-500 tabular-nums">
            {activeCount}/{PLUGIN_LIST.length} সক্রিয়
          </span>
        </div>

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

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-100 rounded-xl w-fit">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategory(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              category === tab.id
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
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

      {/* Individual Named Plugin Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {visiblePlugins.map((plugin) => {
          const enabled = isPluginEnabled(plugin.key);
          const expanded = Boolean(expandedKeys[plugin.key]);

          return (
            <div
              key={plugin.key}
              className={`bg-white border rounded-2xl p-5 transition-colors ${
                enabled ? 'border-neutral-300' : 'border-neutral-200 opacity-90'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => toggleExpand(plugin.key)}
                  className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-xl bg-neutral-50 border border-neutral-200 flex items-center justify-center shrink-0">
                    {renderPluginIcon(plugin.key)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-neutral-900 text-sm sm:text-base leading-snug">
                      {plugin.title}
                    </h3>
                    <p className="text-xs text-neutral-500 mt-0.5 line-clamp-1">
                      {plugin.subtitle}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => setPluginEnabled(plugin.key, !enabled)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                      enabled ? 'bg-emerald-600' : 'bg-neutral-300'
                    }`}
                    title={enabled ? 'বন্ধ করুন' : 'চালু করুন'}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleExpand(plugin.key)}
                    className="p-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-neutral-600 cursor-pointer"
                    title={expanded ? 'বন্ধ করুন' : 'সেটিংস খুলুন'}
                  >
                    {expanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {expanded && renderPluginSettingsBody(plugin.key)}
            </div>
          );
        })}
      </div>

      <ConfirmActionModal
        open={Boolean(confirmRemovePhone)}
        title="ব্লক তালিকা থেকে নাম্বারটি সরাবেন?"
        itemLabel={confirmRemovePhone || undefined}
        description="নাম্বারটি চাইলে আনডু করে ফিরিয়ে আনতে পারবেন।"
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
        visible={saving || Boolean(testingTgBotId) || googleAuthBusy}
        accentColor="#111827"
      />
    </div>
  );
};

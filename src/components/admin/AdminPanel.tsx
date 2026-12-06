import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Gift,
  Layers,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Plug,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { UNIVERSAL_REVIEW_PRESETS } from '../../data/reviewPresets';
import { getThemeMeta } from '../../themes';
import type {
  AdminDashboardPayload,
  AdminRole,
  AdminUser,
  HighlightOffer,
  LandingPage,
  Order,
  PluginSettings,
  TrashItem,
  TrashItemType,
} from '../../types';
import {
  type AdminFilterState,
  createDefaultAdminFilter,
} from '../../utils/adminFilters';
import {
  googleAdminSignIn,
  googleSignOut,
  initGoogleAdminAuthListener,
} from '../../utils/googleWorkspaceAuth';
import { LandingPageView } from '../LandingPageView';
import { TransitionOverlay } from '../TransitionLoader';
import { ConfirmActionModal } from './ConfirmActionModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { HighlightOffersTab } from './HighlightOffersTab';
import { OrdersTab } from './OrdersTab';
import { OverviewTab } from './OverviewTab';
import { PageEditorModal } from './PageEditorModal';
import { PluginsTab } from './PluginsTab';
import { TrashBoxTab } from './TrashBoxTab';

const LEGACY_TOKEN_STORAGE_KEY = 'habilux_admin_token';
const ADMIN_TAB_STORAGE_KEY = 'habilux_admin_active_tab';
const ADMIN_FILTER_STORAGE_KEY = 'habilux_admin_filter';
const ADMIN_EDITING_TARGET_KEY = 'habilux_admin_editing_target';

function readPersistedString(key: string): string {
  if (typeof window === 'undefined') return '';
  try {
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal !== null) return fromLocal;
    const fromSession = window.sessionStorage.getItem(key);
    if (fromSession !== null) {
      window.localStorage.setItem(key, fromSession);
      return fromSession;
    }
    return '';
  } catch {
    return '';
  }
}

function writePersistedString(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) {
      window.localStorage.setItem(key, value);
    } else {
      window.localStorage.removeItem(key);
    }
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage failures in restricted browser modes
  }
}

type AdminTab = 'overview' | 'pages' | 'offers' | 'orders' | 'plugins' | 'security' | 'trash';

type DurationPreset =
  | 'unlimited'
  | '15'
  | '30'
  | '60'
  | '180'
  | '360'
  | '720'
  | '1440'
  | '10080'
  | 'custom';

interface DurationSelection {
  preset: DurationPreset;
  customValue: string;
  customUnit: 'minutes' | 'hours' | 'days';
}

const DEFAULT_DURATION_SELECTION: DurationSelection = {
  preset: 'unlimited',
  customValue: '30',
  customUnit: 'minutes',
};

function resolveDurationMinutes(sel: DurationSelection): number | null {
  if (sel.preset === 'unlimited') return null;
  if (sel.preset !== 'custom') {
    const num = Number(sel.preset);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const raw = Number(sel.customValue);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  const multiplier =
    sel.customUnit === 'days' ? 1440 : sel.customUnit === 'hours' ? 60 : 1;
  return Math.min(525600, Math.max(1, Math.round(raw * multiplier)));
}

function formatRemainingAccess(expiresAt?: string | null): {
  label: string;
  expired: boolean;
  isTimed: boolean;
} {
  if (!expiresAt) {
    return { label: 'স্থায়ী (আজীবন)', expired: false, isTimed: false };
  }
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(diffMs)) {
    return { label: 'স্থায়ী (আজীবন)', expired: false, isTimed: false };
  }
  if (diffMs <= 0) {
    return { label: 'মেয়াদ শেষ', expired: true, isTimed: true };
  }
  const totalMins = Math.max(1, Math.ceil(diffMs / 60_000));
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} দিন`);
  if (hours > 0) parts.push(`${hours} ঘণ্টা`);
  if (mins > 0 && days === 0) parts.push(`${mins} মিনিট`);
  return {
    label: `মেয়াদ বাকি: ${parts.join(' ') || '১ মিনিট'}`,
    expired: false,
    isTimed: true,
  };
}

interface AuthStatus {
  loading: boolean;
  configured: boolean;
  ownerEmail: string;
  backupOwnerEmail: string;
  ownerPasswordSet: boolean;
  envPasscodeActive: boolean;
  authenticated: boolean;
  role: AdminRole | null;
  userName: string | null;
  email?: string | null;
  backendUnavailable?: boolean;
}

export const AdminPanel: React.FC = () => {
  const shouldReduceMotion = useReducedMotion();
  // Strictly in-memory session token (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string>('');
  const manualLogoutRef = useRef(false);
  const autoLoginAttemptedRef = useRef(false);
  const persistAuthToken = useCallback((nextToken: string) => {
    setAuthToken(nextToken);
  }, []);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    loading: true,
    configured: true,
    ownerEmail: 'hsaiban523@gmail.com',
    backupOwnerEmail: 'habiburrahman422421@gmail.com',
    ownerPasswordSet: false,
    envPasscodeActive: false,
    authenticated: false,
    role: null,
    userName: null,
    email: null,
    backendUnavailable: false,
  });

  // Login & Team Access Request state
  const [authMode, setAuthMode] = useState<'login' | 'request'>(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('request') === '1' || sp.get('tab') === 'request') {
        return 'request';
      }
    }
    return 'login';
  });
  const [loginEmail, setLoginEmail] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [reqName, setReqName] = useState('');
  const [reqPhone, setReqPhone] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqPassword, setReqPassword] = useState('');
  const [reqNote, setReqNote] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Dashboard state
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [activeTab, setActiveTabState] = useState<AdminTab>(() => {
    const saved = readPersistedString(ADMIN_TAB_STORAGE_KEY) as AdminTab | '';
    const valid: AdminTab[] = ['overview', 'pages', 'offers', 'orders', 'plugins', 'security', 'trash'];
    return saved && valid.includes(saved) ? saved : 'overview';
  });
  const setActiveTab = useCallback((tab: AdminTab) => {
    setActiveTabState(tab);
    writePersistedString(ADMIN_TAB_STORAGE_KEY, tab);
  }, []);
  const [adminFilter, setAdminFilterState] = useState<AdminFilterState>(() => {
    const raw = readPersistedString(ADMIN_FILTER_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<AdminFilterState>;
        if (parsed && typeof parsed === 'object') {
          return { ...createDefaultAdminFilter(), ...parsed };
        }
      } catch {
        // Ignore invalid filter JSON
      }
    }
    return createDefaultAdminFilter();
  });
  const setAdminFilter = useCallback(
    (next: React.SetStateAction<AdminFilterState>) => {
      setAdminFilterState((prev) => {
        const resolved =
          typeof next === 'function'
            ? (next as (p: AdminFilterState) => AdminFilterState)(prev)
            : next;
        try {
          writePersistedString(ADMIN_FILTER_STORAGE_KEY, JSON.stringify(resolved));
        } catch {
          // Ignore storage errors
        }
        return resolved;
      });
    },
    []
  );
  const [dashboard, setDashboard] = useState<AdminDashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [editingPage, setEditingPageState] = useState<{
    page: LandingPage;
    isNew: boolean;
  } | null>(null);
  const setEditingPage = useCallback(
    (next: { page: LandingPage; isNew: boolean } | null) => {
      setEditingPageState(next);
      if (next) {
        writePersistedString(
          ADMIN_EDITING_TARGET_KEY,
          JSON.stringify({ id: next.page.id || '', isNew: next.isNew })
        );
      } else {
        writePersistedString(ADMIN_EDITING_TARGET_KEY, null);
      }
    },
    []
  );
  const editingRestoredRef = useRef(false);
  const [previewDraft, setPreviewDraft] = useState<LandingPage | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [confirmResetPageTarget, setConfirmResetPageTarget] =
    useState<LandingPage | null>(null);
  const [pageActionBusyId, setPageActionBusyId] = useState<string | null>(null);

  // Security password setup/change & Team creation state (Owner-only)
  const [currentPwd, setCurrentPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [confirmNextPwd, setConfirmNextPwd] = useState('');
  const [pwdMessage, setPwdMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [changingPwd, setChangingPwd] = useState(false);

  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamPhone, setNewTeamPhone] = useState('');
  const [newTeamEmail, setNewTeamEmail] = useState('');
  const [newTeamPassword, setNewTeamPassword] = useState('');
  const [newTeamRole, setNewTeamRole] = useState<'admin' | 'co-admin' | 'order-manager'>('co-admin');
  const [newTeamDuration, setNewTeamDuration] = useState<DurationSelection>(
    DEFAULT_DURATION_SELECTION
  );
  const [approvalRoles, setApprovalRoles] = useState<
    Record<string, 'admin' | 'co-admin' | 'order-manager'>
  >({});
  const [approvalDurations, setApprovalDurations] = useState<
    Record<string, DurationSelection>
  >({});
  const [editingDurationUserId, setEditingDurationUserId] = useState<string | null>(null);
  const [editDurationDraft, setEditDurationDraft] = useState<DurationSelection>(
    DEFAULT_DURATION_SELECTION
  );
  const [copiedRequestLink, setCopiedRequestLink] = useState(false);
  const [teamMessage, setTeamMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [teamSubmitting, setTeamSubmitting] = useState(false);
  const [dbBackupBusy, setDbBackupBusy] = useState(false);
  const [dbNotice, setDbNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmDeletePageTarget, setConfirmDeletePageTarget] =
    useState<LandingPage | null>(null);
  const [confirmDeleteUserTarget, setConfirmDeleteUserTarget] =
    useState<AdminUser | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<{
    type: 'success' | 'error';
    text: string;
    showTrashLink?: boolean;
  } | null>(null);
  const [adminResetModalOpen, setAdminResetModalOpen] = useState(false);
  const [adminResetTargets, setAdminResetTargets] = useState({
    orders: true,
    views: false,
    trash: false,
    plugins: false,
    team: false,
    ownerPassword: false,
  });
  const [pageResetModalOpen, setPageResetModalOpen] = useState(false);
  const [pageResetMode, setPageResetMode] = useState<'single-default' | 'all-default'>(
    'single-default'
  );
  const [pageResetTargetId, setPageResetTargetId] = useState('');
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const checkAuthStatus = useCallback(async (token?: string) => {
    try {
      const res = await fetch('/api/admin/status', {
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        setAuthStatus((prev) => ({
          ...prev,
          loading: false,
          backendUnavailable: true,
        }));
        return;
      }
      const data = await res.json();
      if (token && !data.authenticated) {
        persistAuthToken('');
      }
      setAuthStatus({
        loading: false,
        configured: Boolean(data.configured ?? true),
        ownerEmail: data.ownerEmail || 'hsaiban523@gmail.com',
        backupOwnerEmail: data.backupOwnerEmail || 'habiburrahman422421@gmail.com',
        ownerPasswordSet: Boolean(data.ownerPasswordSet),
        envPasscodeActive: Boolean(data.envPasscodeActive),
        authenticated: Boolean(data.authenticated),
        role: data.role || null,
        userName: data.userName || null,
        email: data.email || null,
        backendUnavailable: false,
      });
    } catch {
      setAuthStatus((prev) => ({
        ...prev,
        loading: false,
        backendUnavailable: true,
      }));
    }
  }, [persistAuthToken]);

  const loadDashboard = useCallback(async (token: string, silent = false) => {
    if (!silent) {
      setLoadingDash(true);
    }
    try {
      const res = await fetch('/api/admin/dashboard', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        persistAuthToken('');
        setAuthStatus((prev) => ({
          ...prev,
          authenticated: false,
          role: null,
          userName: null,
          email: null,
        }));
        return;
      }
      if (res.ok) {
        const payload = (await res.json()) as AdminDashboardPayload;
        setDashboard(payload);
      }
    } finally {
      if (!silent) {
        setLoadingDash(false);
      }
    }
  }, [persistAuthToken]);

  useEffect(() => {
    // Ensure any legacy stored bearer token in localStorage/sessionStorage is scrubbed
    writePersistedString(LEGACY_TOKEN_STORAGE_KEY, null);
  }, []);

  useEffect(() => {
    checkAuthStatus(authToken);
  }, [checkAuthStatus, authToken]);

  // Restore verified Gmail session smoothly into memory across page reloads
  useEffect(() => {
    const unsub = initGoogleAdminAuthListener(async (info) => {
      if (!info || authToken || manualLogoutRef.current || autoLoginAttemptedRef.current) {
        return;
      }
      autoLoginAttemptedRef.current = true;
      try {
        const res = await fetch('/api/admin/login/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: info.idToken }),
        });
        if (!res.ok) {
          if (res.status === 403) {
            await googleSignOut().catch(() => undefined);
          }
          return;
        }
        const data = await res.json();
        if (data.token) {
          persistAuthToken(data.token);
          setAuthStatus((prev) => ({
            ...prev,
            loading: false,
            authenticated: true,
            role: data.role || 'owner',
            userName: data.userName || info.user.displayName,
            email: data.email || info.user.email,
          }));
        }
      } catch {
        // Ignore silent restore errors; user can click Sign in with Google
      }
    });
    return unsub;
  }, [authToken, persistAuthToken]);

  useEffect(() => {
    if (authToken && authStatus.authenticated) {
      loadDashboard(authToken);
    }
  }, [authToken, authStatus.authenticated, loadDashboard]);

  useEffect(() => {
    if (!authToken || !authStatus.authenticated) return;
    const interval = setInterval(() => {
      fetch('/api/admin/heartbeat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }, 30000);
    return () => clearInterval(interval);
  }, [authToken, authStatus.authenticated]);

  const handleGoogleAdminLogin = async () => {
    setAuthError('');
    setAuthSuccess('');
    setAuthSubmitting(true);
    manualLogoutRef.current = false;
    try {
      const { user, idToken } = await googleAdminSignIn();
      const res = await fetch('/api/admin/login/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        await googleSignOut().catch(() => undefined);
        setAuthError(
          data.error ||
            `এই জিমেইল (${user.email}) ওনার অ্যাডমিন প্যানেলে অনুমোদিত নয়।`
        );
        return;
      }
      persistAuthToken(data.token);
      setAuthStatus((prev) => ({
        ...prev,
        authenticated: true,
        role: data.role || 'owner',
        userName: data.userName || user.displayName || 'Store Owner',
        email: data.email || user.email,
      }));
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google দিয়ে সাইন ইন করা যায়নি।'
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    if (!loginEmail.trim()) {
      setAuthError('আপনার জিমেইল দিন।');
      return;
    }
    if (!passwordInput) {
      setAuthError('পাসওয়ার্ড দিন।');
      return;
    }
    setAuthSubmitting(true);
    manualLogoutRef.current = false;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: passwordInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'জিমেইল অথবা পাসওয়ার্ড সঠিক নয়।');
        return;
      }
      persistAuthToken(data.token);
      setAuthStatus((prev) => ({
        ...prev,
        authenticated: true,
        role: data.role || 'owner',
        userName: data.userName || 'Store Owner',
        email: data.email || loginEmail.trim(),
      }));
      setPasswordInput('');
      setLoginEmail('');
    } catch {
      setAuthError('নেটওয়ার্ক সমস্যার কারণে সাইন ইন করা যায়নি।');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAccessRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    if (reqName.trim().length < 2) {
      setAuthError('আপনার সঠিক নাম লিখুন।');
      return;
    }
    if (reqPhone.trim().length < 6) {
      setAuthError('সঠিক মোবাইল নাম্বার দিন।');
      return;
    }
    if (!reqEmail.trim()) {
      setAuthError('আপনার জিমেইল অ্যাড্রেস দিন।');
      return;
    }
    if (reqPassword.length < 6) {
      setAuthError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/team/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: reqName.trim(),
          phone: reqPhone.trim(),
          email: reqEmail.trim(),
          password: reqPassword,
          note: reqNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'অ্যাক্সেস রিকোয়েস্ট পাঠানো যায়নি।');
        return;
      }
      setReqName('');
      setReqPhone('');
      setReqEmail('');
      setReqPassword('');
      setReqNote('');
      setAuthSuccess(
        data.message ||
          'আপনার অ্যাক্সেস রিকোয়েস্ট ওনারের কাছে পাঠানো হয়েছে! অনুমোদন হলে লগইন করতে পারবেন।'
      );
      setAuthMode('login');
    } catch {
      setAuthError('নেটওয়ার্ক সমস্যার কারণে রিকোয়েস্ট পাঠানো যায়নি।');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setActionBusy(true);
    manualLogoutRef.current = true;
    try {
      if (authToken) {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        }).catch(() => undefined);
      }
      await googleSignOut().catch(() => undefined);
      persistAuthToken('');
      setEditingPage(null);
      setDashboard(null);
      setActiveTab('overview');
      setAuthStatus((prev) => ({
        ...prev,
        authenticated: false,
        role: null,
        userName: null,
        email: null,
      }));
    } finally {
      setActionBusy(false);
    }
  };

  const createBlankPage = (): LandingPage => {
    const now = new Date().toISOString();
    return {
      id: '',
      slug: `product-${Date.now().toString(36)}`,
      isDefault: false,
      status: 'active',
      theme: 'flame-funnel',
      layoutVariant: 'classic-center',
      accentColor: '#EA580C',
      brandName: 'Habilux Shop',
      brandDisplayMode: 'watermark',
      shopAddress: 'ঢাকা, বাংলাদেশ',
      brandPhone: '01881123353',
      whatsappNumber: '01881123353',
      kickerText: 'স্পেশাল অফার',
      headline: 'মাত্র ৯৯৯ টাকায় প্রিমিয়াম প্রোডাক্ট!',
      headlineHighlight: '৯৯৯ টাকায়',
      headlineTextColor: '',
      headlineHighlightColor: '#EA580C',
      headlineHighlightStyle: 'color',
      subheadline: 'সারা বাংলাদেশে ক্যাশ অন ডেলিভারি — পণ্য দেখে টাকা দিন।',
      ctaText: 'অর্ডার করুন',
      showHeroCta: true,
      heroCtaColor: '#EA580C',
      showMidCta: true,
      midCtaText: 'অর্ডার করুন',
      midCtaColor: '#EA580C',
      midCtaStyle: 'dark',
      confirmCtaText: 'কনফার্ম অর্ডার',
      confirmCtaColor: '#EA580C',
      confirmCtaShape: 'rounded-rect',
      buttonAnimation: 'sway',
      heroCtaAnimation: 'sway',
      midCtaAnimation: 'tap-press',
      confirmCtaAnimation: 'ripple-ring',
      buttonGlowIntensity: 'strong',
      heroCtaGlow: 'strong',
      midCtaGlow: 'strong',
      confirmCtaGlow: 'strong',
      trustPoints: ['ক্যাশ অন ডেলিভারি', 'পণ্য দেখে টাকা দিন'],
      heroImages: ['/src/assets/images/anchor_lifestyle_living_1795409089585.jpg'],
      videoUrl: '',
      countdownEnabled: true,
      countdownHours: 12,
      countdownLanguage: 'bn',
      countdownLabel: 'LIMITED TIME OFFER',
      socialProofText: 'গত ১২ ঘণ্টায় ৩০+ জন এই পণ্যটি অর্ডার করেছেন',
      checkoutTitle: 'অর্ডার করতে নিচের ফরমটি পূরণ করুন',
      checkoutSubtitle: 'শেষ ধাপ',
      billingLanguage: 'both',
      featuresTitle: 'কেন এই পণ্যটি সেরা?',
      features: [
        {
          title: 'প্রিমিয়াম বিল্ড কোয়ালিটি',
          detail: 'দীর্ঘস্থায়ী মেটেরিয়াল এবং নিখুঁত ফিনিশিং।',
        },
        {
          title: 'ছবির সাথে ১০০% মিল',
          detail: 'ডেলিভারি ম্যান থাকা অবস্থায় দেখে যাচাই করে নেওয়ার সুবিধা।',
        },
      ],
      reviews: UNIVERSAL_REVIEW_PRESETS.slice(0, 4).map((r) => ({ ...r })),
      faqs: [
        {
          question: 'কতদিনে ডেলিভারি পাবো?',
          answer: 'ঢাকার ভেতরে ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টা।',
        },
      ],
      variants: [
        {
          id: `var-${Date.now().toString(36)}`,
          name: 'Standard Edition',
          sku: 'SKU-NEW-01',
          image: '/src/assets/images/anchor_clock_black_1795409090018.jpg',
          regularPrice: 1390,
          offerPrice: 999,
          stock: 25,
        },
      ],
      shippingInsideLabel: 'ঢাকার সিটির মধ্যে:',
      shippingInsideFee: 80,
      shippingOutsideLabel: 'ঢাকার বাইরে:',
      shippingOutsideFee: 150,
      freeShippingThreshold: 0,
      codEnabled: true,
      codNote:
        'অর্ডার কনফার্ম করার পরে রিটার্ন বা ক্যান্সেল করলে অবশ্যই ডেলিভারি চার্জ দিতে হবে।',
      bkashEnabled: true,
      bkashNumber: '01805-991434',
      bkashNote: 'বিকাশ পেমেন্ট করতে চাইলে ট্রানজেকশন আইডি দিন।',
      currencySymbol: '৳',
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  };

  const handleSetDefault = async (pageId: string) => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/pages/${pageId}/set-default`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setDashboard((prev) => (prev ? { ...prev, pages: data.pages } : prev));
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleDuplicatePage = async (pageId: string) => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/admin/pages/${pageId}/duplicate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        const copied = data.page as LandingPage;
        setDashboard((prev) =>
          prev ? { ...prev, pages: [copied, ...prev.pages] } : prev
        );
        setSelectedPageId(copied.id);
        setActionNotice({
          type: 'success',
          text: `“${copied.brandName}” নামে একটি নতুন কপি তৈরি হয়েছে।`,
        });
      }
    } finally {
      setActionBusy(false);
    }
  };

  const executeDeletePage = async () => {
    if (!confirmDeletePageTarget) return;
    const target = confirmDeletePageTarget;
    setDeleteBusy(true);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/pages/${target.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setActionNotice({
          type: 'error',
          text: data.error || 'ল্যান্ডিং পেজ ডিলিট করা যায়নি।',
        });
        return;
      }
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              pages: prev.pages.filter((p) => p.id !== target.id),
              trash: data.trashItem
                ? [data.trashItem as TrashItem, ...(prev.trash || [])]
                : prev.trash || [],
            }
          : prev
      );
      if (selectedPageId === target.id) {
        setSelectedPageId(null);
      }
      setConfirmDeletePageTarget(null);
      setActionNotice({
        type: 'success',
        text: `“${target.brandName}” ডিলিট বক্সে পাঠানো হয়েছে — প্রয়োজনে আনডু করুন।`,
        showTrashLink: true,
      });
    } catch {
      setActionNotice({ type: 'error', text: 'নেটওয়ার্ক সমস্যা হয়েছে।' });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleUndoPageApi = useCallback(
    async (pageId: string) => {
      setPageActionBusyId(pageId);
      setActionNotice(null);
      try {
        const res = await fetch(`/api/admin/pages/${pageId}/undo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json();
        if (!res.ok) {
          setActionNotice({
            type: 'error',
            text: data.error || 'আগের অবস্থায় আনডু করা যায়নি।',
          });
          return null;
        }
        const restored = data.page as LandingPage;
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                pages: prev.pages.map((p) => (p.id === restored.id ? restored : p)),
                pageUndoCounts: data.pageUndoCounts ?? prev.pageUndoCounts,
              }
            : prev
        );
        setActionNotice({
          type: 'success',
          text:
            data.message ||
            `“${restored.brandName}” আগের সেভ করা অবস্থায় ফিরিয়ে আনা হয়েছে!`,
        });
        return {
          page: restored,
          pageUndoCounts: data.pageUndoCounts as Record<string, number> | undefined,
          message: data.message as string | undefined,
        };
      } catch {
        setActionNotice({
          type: 'error',
          text: 'নেটওয়ার্ক সমস্যার কারণে আনডু করা যায়নি।',
        });
        return null;
      } finally {
        setPageActionBusyId(null);
      }
    },
    [authToken]
  );

  const handleQuickResetPageApi = useCallback(
    async (pageId: string) => {
      setPageActionBusyId(pageId);
      setActionNotice(null);
      try {
        const res = await fetch(`/api/admin/pages/${pageId}/reset`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await res.json();
        if (!res.ok) {
          setActionNotice({
            type: 'error',
            text: data.error || 'ল্যান্ডিং পেজ রিসেট করা যায়নি।',
          });
          return null;
        }
        const resetPage = data.page as LandingPage;
        setDashboard((prev) =>
          prev
            ? {
                ...prev,
                pages: prev.pages.map((p) =>
                  p.id === resetPage.id ? resetPage : p
                ),
                pageUndoCounts: data.pageUndoCounts ?? prev.pageUndoCounts,
              }
            : prev
        );
        setConfirmResetPageTarget(null);
        setActionNotice({
          type: 'success',
          text:
            data.message ||
            `“${resetPage.brandName}” ডিফল্ট ডিজাইনে রিসেট হয়েছে — প্রয়োজনে আনডু করতে পারবেন।`,
        });
        return {
          page: resetPage,
          pageUndoCounts: data.pageUndoCounts as Record<string, number> | undefined,
          message: data.message as string | undefined,
        };
      } catch {
        setActionNotice({
          type: 'error',
          text: 'নেটওয়ার্ক সমস্যার কারণে রিসেট করা যায়নি।',
        });
        return null;
      } finally {
        setPageActionBusyId(null);
      }
    },
    [authToken]
  );

  const handleCopyAdLink = (slug: string) => {
    const fullUrl = `${window.location.origin}/p/${slug}`;
    navigator.clipboard?.writeText(fullUrl);
    setCopiedSlug(slug);
    window.setTimeout(() => setCopiedSlug(null), 2000);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMessage(null);
    const isFirstTimeSetup = !dashboard?.ownerPasswordSet;
    if (nextPwd.length < 6) {
      setPwdMessage({ type: 'error', text: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
      return;
    }
    if (isFirstTimeSetup && nextPwd !== confirmNextPwd) {
      setPwdMessage({ type: 'error', text: 'দুটি পাসওয়ার্ড মিলছে না।' });
      return;
    }
    setChangingPwd(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: currentPwd,
          newPassword: nextPwd,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwdMessage({ type: 'error', text: data.error || 'পাসওয়ার্ড সেভ করা যায়নি।' });
        return;
      }
      setCurrentPwd('');
      setNextPwd('');
      setConfirmNextPwd('');
      setDashboard((prev) => (prev ? { ...prev, ownerPasswordSet: true } : prev));
      setAuthStatus((prev) => ({ ...prev, ownerPasswordSet: true }));
      setPwdMessage({
        type: 'success',
        text: isFirstTimeSetup
          ? 'ওনার ম্যানুয়াল পাসওয়ার্ড সেট হয়েছে! এখন জিমেইল ও পাসওয়ার্ড দিয়েও লগইন করতে পারবেন।'
          : 'ওনার ম্যানুয়াল পাসওয়ার্ড সফলভাবে আপডেট হয়েছে।',
      });
    } catch {
      setPwdMessage({ type: 'error', text: 'নেটওয়ার্ক সমস্যার কারণে পাসওয়ার্ড আপডেট হয়নি।' });
    } finally {
      setChangingPwd(false);
    }
  };

  const handleClearManualPassword = async () => {
    setPwdMessage(null);
    setChangingPwd(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ clearManualPassword: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwdMessage({ type: 'error', text: data.error || 'বন্ধ করা যায়নি।' });
        return;
      }
      setCurrentPwd('');
      setNextPwd('');
      setConfirmNextPwd('');
      setDashboard((prev) => (prev ? { ...prev, ownerPasswordSet: false } : prev));
      setAuthStatus((prev) => ({ ...prev, ownerPasswordSet: false }));
      setPwdMessage({
        type: 'success',
        text: 'ম্যানুয়াল পাসওয়ার্ড বন্ধ করা হয়েছে। এখন শুধু ওনার Gmail দিয়ে লগইন চালু থাকবে।',
      });
    } catch {
      setPwdMessage({ type: 'error', text: 'নেটওয়ার্ক সমস্যা হয়েছে।' });
    } finally {
      setChangingPwd(false);
    }
  };

  const handleAddTeamUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamMessage(null);
    const mins = resolveDurationMinutes(newTeamDuration);
    if (newTeamDuration.preset === 'custom' && mins === null) {
      setTeamMessage({ type: 'error', text: 'কাস্টম মেয়াদের জন্য সঠিক সংখ্যা লিখুন।' });
      return;
    }
    setTeamSubmitting(true);
    try {
      const res = await fetch('/api/admin/team/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: newTeamName.trim(),
          phone: newTeamPhone.trim(),
          email: newTeamEmail.trim(),
          password: newTeamPassword,
          role: newTeamRole,
          durationMinutes: mins,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTeamMessage({ type: 'error', text: data.error || 'অ্যাক্সেস যুক্ত করা যায়নি।' });
        return;
      }
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              adminUsers: [data.user as AdminUser, ...(prev.adminUsers || [])],
            }
          : prev
      );
      setNewTeamName('');
      setNewTeamPhone('');
      setNewTeamEmail('');
      setNewTeamPassword('');
      setNewTeamDuration(DEFAULT_DURATION_SELECTION);
      setTeamMessage({
        type: 'success',
        text: `${data.user.name}-কে অ্যাডমিন অ্যাক্সেস দেওয়া হয়েছে!`,
      });
      if (authToken) {
        void loadDashboard(authToken, true);
      }
    } catch {
      setTeamMessage({
        type: 'error',
        text: 'নেটওয়ার্ক সমস্যার কারণে অ্যাক্সেস সেভ করা যায়নি। আবার চেষ্টা করুন।',
      });
    } finally {
      setTeamSubmitting(false);
    }
  };

  const handleUpdateTeamUser = async (
    id: string,
    patch: {
      status?: AdminUser['status'];
      role?: AdminUser['role'];
      durationMinutes?: number | null;
      unlimited?: boolean;
    },
    successText?: string
  ) => {
    setActionBusy(true);
    setTeamMessage(null);
    try {
      const res = await fetch(`/api/admin/team/users/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setTeamMessage({
          type: 'error',
          text: data.error || 'টিম মেম্বারের তথ্য আপডেট করা যায়নি।',
        });
        return;
      }
      const updatedUser = data.user as AdminUser;
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              adminUsers: (prev.adminUsers || []).map((u) =>
                u.id === id ? updatedUser : u
              ),
            }
          : prev
      );
      setTeamMessage({
        type: 'success',
        text:
          successText ||
          (patch.status === 'suspended'
            ? `“${updatedUser.name}”-এর অ্যাক্সেস সাময়িকভাবে বন্ধ করা হয়েছে।`
            : patch.status === 'active' && !('durationMinutes' in patch)
              ? `“${updatedUser.name}”-এর অ্যাক্সেস চালু করা হয়েছে।`
              : 'durationMinutes' in patch || patch.unlimited
                ? `“${updatedUser.name}”-এর অ্যাক্সেস মেয়াদ সেভ হয়েছে।`
                : `“${updatedUser.name}”-এর রোল (${updatedUser.role}) আপডেট ও সেভ হয়েছে।`),
      });
      if (authToken) {
        void loadDashboard(authToken, true);
      }
    } catch {
      setTeamMessage({
        type: 'error',
        text: 'নেটওয়ার্ক সমস্যার কারণে আপডেট করা যায়নি।',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRejectTeamRequest = async (user: AdminUser) => {
    setActionBusy(true);
    setTeamMessage(null);
    try {
      const res = await fetch(`/api/admin/team/users/${user.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ action: 'reject' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTeamMessage({
          type: 'error',
          text: data.error || 'রিকোয়েস্ট রিজেক্ট করা যায়নি।',
        });
        return;
      }
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              adminUsers: (prev.adminUsers || []).filter((u) => u.id !== user.id),
            }
          : prev
      );
      setTeamMessage({
        type: 'success',
        text: `“${user.name}”-এর অ্যাক্সেস রিকোয়েস্ট রিজেক্ট করা হয়েছে।`,
      });
      if (authToken) {
        void loadDashboard(authToken, true);
      }
    } catch {
      setTeamMessage({
        type: 'error',
        text: 'নেটওয়ার্ক সমস্যার কারণে রিজেক্ট করা যায়নি।',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportDatabase = async () => {
    setDbBackupBusy(true);
    setDbNotice(null);
    try {
      const res = await fetch('/api/admin/database/export', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setDbNotice({
          type: 'error',
          text: data.error || 'ব্যাকআপ ডাউনলোড করা যায়নি।',
        });
        return;
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `habilux-db-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDbNotice({
        type: 'success',
        text: 'সম্পূর্ণ ডাটাবেজ ব্যাকআপ (ল্যান্ডিং পেজ, অ্যাডমিন ইউজার, অর্ডার ও প্লাগিন) ডাউনলোড হয়েছে।',
      });
    } catch {
      setDbNotice({
        type: 'error',
        text: 'ব্যাকআপ ডাউনলোডে নেটওয়ার্ক সমস্যা হয়েছে।',
      });
    } finally {
      setDbBackupBusy(false);
    }
  };

  const handleImportDatabaseFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 24 * 1024 * 1024) {
      setDbNotice({
        type: 'error',
        text: 'ব্যাকআপ ফাইলের সাইজ সর্বোচ্চ ২৪ এমবির কম হতে হবে।',
      });
      return;
    }
    setDbBackupBusy(true);
    setDbNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/admin/database/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(parsed),
      });
      const rawBody = await res.text();
      let data: { error?: string; message?: string; dashboard?: AdminDashboardPayload } = {};
      try {
        data = JSON.parse(rawBody);
      } catch {
        data = {};
      }
      if (!res.ok) {
        setDbNotice({
          type: 'error',
          text: data.error || 'ব্যাকআপ ফাইল রিস্টোর করা যায়নি।',
        });
        return;
      }
      if (data.dashboard) {
        setDashboard(data.dashboard);
      }
      setDbNotice({
        type: 'success',
        text: data.message || 'ব্যাকআপ ফাইল থেকে সব ডাটা রিস্টোর হয়েছে।',
      });
    } catch {
      setDbNotice({
        type: 'error',
        text: 'সঠিক JSON ব্যাকআপ ফাইল নির্বাচন করুন।',
      });
    } finally {
      setDbBackupBusy(false);
    }
  };

  const executeDeleteTeamUser = async () => {
    if (!confirmDeleteUserTarget) return;
    const target = confirmDeleteUserTarget;
    setDeleteBusy(true);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/team/users/${target.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setActionNotice({
          type: 'error',
          text: data.error || 'টিম মেম্বার ডিলিট করা যায়নি।',
        });
        return;
      }
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              adminUsers: (prev.adminUsers || []).filter((u) => u.id !== target.id),
              trash: data.trashItem
                ? [data.trashItem as TrashItem, ...(prev.trash || [])]
                : prev.trash || [],
            }
          : prev
      );
      setConfirmDeleteUserTarget(null);
      setActionNotice({
        type: 'success',
        text: `“${target.name}” ডিলিট বক্সে পাঠানো হয়েছে — প্রয়োজনে আনডু করুন।`,
        showTrashLink: true,
      });
    } catch {
      setActionNotice({ type: 'error', text: 'নেটওয়ার্ক সমস্যা হয়েছে।' });
    } finally {
      setDeleteBusy(false);
    }
  };

  const openAdminResetPopup = () => {
    setResetError('');
    setResetPasswordInput('');
    setAdminResetTargets({
      orders: true,
      views: false,
      trash: false,
      plugins: false,
      team: false,
      ownerPassword: false,
    });
    setAdminResetModalOpen(true);
  };

  const openPageResetPopup = () => {
    setResetError('');
    setResetPasswordInput('');
    setPageResetMode('single-default');
    setPageResetTargetId(dashboard?.pages[0]?.id || '');
    setPageResetModalOpen(true);
  };

  const executeSelectiveAdminReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    const hasAnyTarget = Object.values(adminResetTargets).some(Boolean);
    if (!hasAnyTarget) {
      setResetError('কমপক্ষে একটি রিসেট অপশন সিলেক্ট করুন।');
      return;
    }
    const requiresPwd = Boolean(dashboard?.ownerPasswordSet);
    if (requiresPwd && !resetPasswordInput.trim()) {
      setResetError('নিরাপত্তার জন্য বর্তমান ওনার পাসওয়ার্ড দিন।');
      return;
    }
    if (!requiresPwd && resetPasswordInput.trim().toUpperCase() !== 'RESET') {
      setResetError('নিশ্চিত করতে বক্সে ইংরেজিতে RESET লিখুন।');
      return;
    }

    setResetBusy(true);
    try {
      const res = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          scope: 'admin-selective',
          targets: adminResetTargets,
          password: requiresPwd ? resetPasswordInput : undefined,
          confirmPhrase: !requiresPwd ? resetPasswordInput.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error || 'অ্যাডমিন প্যানেল রিসেট করা যায়নি।');
        return;
      }

      setAdminResetModalOpen(false);
      setResetPasswordInput('');

      if (data.dashboard) {
        setDashboard(data.dashboard as AdminDashboardPayload);
      }
      setAdminFilter(createDefaultAdminFilter());
      setActiveTab('overview');
      setActionNotice({
        type: 'success',
        text: data.message || 'নির্বাচিত অংশ সফলভাবে রিসেট হয়েছে।',
      });
    } catch {
      setResetError('নেটওয়ার্ক সমস্যার কারণে রিসেট করা যায়নি।');
    } finally {
      setResetBusy(false);
    }
  };

  const executeLandingPageReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    if (pageResetMode === 'single-default' && !pageResetTargetId) {
      setResetError('রিসেট করার জন্য একটি ল্যান্ডিং পেজ সিলেক্ট করুন।');
      return;
    }
    const requiresPwd = Boolean(dashboard?.ownerPasswordSet);
    if (requiresPwd && !resetPasswordInput.trim()) {
      setResetError('নিরাপত্তার জন্য বর্তমান ওনার পাসওয়ার্ড দিন।');
      return;
    }
    if (!requiresPwd && resetPasswordInput.trim().toUpperCase() !== 'RESET') {
      setResetError('নিশ্চিত করতে বক্সে ইংরেজিতে RESET লিখুন।');
      return;
    }

    setResetBusy(true);
    try {
      const res = await fetch('/api/admin/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          scope: 'landing-pages',
          pageMode: pageResetMode,
          pageId: pageResetTargetId,
          password: requiresPwd ? resetPasswordInput : undefined,
          confirmPhrase: !requiresPwd ? resetPasswordInput.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error || 'ল্যান্ডিং পেজ রিসেট করা যায়নি।');
        return;
      }

      setPageResetModalOpen(false);
      setResetPasswordInput('');
      setEditingPage(null);
      if (pageResetMode === 'all-default') {
        setSelectedPageId(null);
      }
      try {
        if (typeof window !== 'undefined') {
          if (pageResetMode === 'single-default' && pageResetTargetId) {
            window.localStorage.removeItem(`habilux_page_draft_${pageResetTargetId}`);
          } else if (pageResetMode === 'all-default') {
            Object.keys(window.localStorage).forEach((key) => {
              if (key.startsWith('habilux_page_draft_')) {
                window.localStorage.removeItem(key);
              }
            });
          }
        }
      } catch {
        // ignore storage errors
      }
      if (data.dashboard) {
        setDashboard(data.dashboard as AdminDashboardPayload);
      }
      setActionNotice({
        type: 'success',
        text: data.message || 'ল্যান্ডিং পেজ সফলভাবে রিসেট হয়েছে।',
      });
    } catch {
      setResetError('নেটওয়ার্ক সমস্যার কারণে ল্যান্ডিং পেজ রিসেট করা যায়নি।');
    } finally {
      setResetBusy(false);
    }
  };

  const metrics = useMemo(() => {
    if (!dashboard) {
      return {
        revenue: 0,
        totalOrders: 0,
        pendingOrders: 0,
        totalViews: 0,
        lowStockCount: 0,
      };
    }
    const validOrders = dashboard.orders.filter(
      (o) => o.status !== 'cancelled' && o.status !== 'returned'
    );
    const revenue = validOrders.reduce((sum, o) => sum + o.grandTotal, 0);
    const pendingOrders = dashboard.orders.filter(
      (o) => o.status === 'pending'
    ).length;
    const totalViews = dashboard.pages.reduce(
      (sum, p) => sum + (p.viewsCount || 0),
      0
    );
    const lowStockCount = dashboard.pages.reduce(
      (sum, p) => sum + p.variants.filter((v) => v.stock <= 10).length,
      0
    );
    return {
      revenue,
      totalOrders: dashboard.orders.length,
      pendingOrders,
      totalViews,
      lowStockCount,
    };
  }, [dashboard]);

  const currentRole: AdminRole =
    dashboard?.currentRole || authStatus.role || 'owner';
  const canEditPages =
    currentRole === 'owner' || currentRole === 'admin' || currentRole === 'co-admin';
  const isOwner = currentRole === 'owner';
  const pendingRequestsCount = (dashboard?.adminUsers || []).filter(
    (u) => u.status === 'pending'
  ).length;

  useEffect(() => {
    if (!isOwner && (activeTab === 'security' || activeTab === 'plugins')) {
      setActiveTab('overview');
    } else if (!canEditPages && activeTab === 'offers') {
      setActiveTab('overview');
    }
  }, [isOwner, canEditPages, activeTab, setActiveTab]);

  useEffect(() => {
    if (!dashboard || !canEditPages || editingRestoredRef.current) return;
    editingRestoredRef.current = true;
    const raw = readPersistedString(ADMIN_EDITING_TARGET_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { id?: string; isNew?: boolean };
      if (parsed.isNew) {
        setEditingPageState({ page: createBlankPage(), isNew: true });
      } else if (parsed.id) {
        const found = dashboard.pages.find((p) => p.id === parsed.id);
        if (found) {
          setEditingPageState({ page: found, isNew: false });
        } else {
          writePersistedString(ADMIN_EDITING_TARGET_KEY, null);
        }
      }
    } catch {
      writePersistedString(ADMIN_EDITING_TARGET_KEY, null);
    }
  }, [dashboard, canEditPages]);

  // Preview Mode overlay when testing a page inside Admin
  if (previewDraft) {
    const matchingOffers = (dashboard?.highlightOffers || []).filter(
      (o) =>
        o.enabled &&
        (o.targetMode === 'all' || o.targetPageIds.includes(previewDraft.id))
    );
    return (
      <LandingPageView
        page={previewDraft}
        plugins={null}
        highlightOffers={matchingOffers}
        previewMode
        onExitPreview={() => setPreviewDraft(null)}
      />
    );
  }

  // Auth loading
  if (authStatus.loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-neutral-500">
          Checking admin workspace...
        </div>
      </div>
    );
  }

  // Unauthenticated: Verified Google Gmail Sign-In + Manual Gmail & Password Login
  if (!authToken || !authStatus.authenticated) {
    return (
      <div className="min-h-screen bg-neutral-100 flex items-center justify-center p-4 font-bengali">
        <div className="max-w-md w-full bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-xl bg-neutral-900 text-white flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-neutral-900">
              ওনার ও অ্যাডমিন প্যানেল লগইন
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500 leading-relaxed">
              অনুমোদিত ওনার জিমেইল অথবা টিম জিমেইল দিয়ে নিরাপদে প্রবেশ করুন।
            </p>
          </div>

          {authError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-700 font-medium">
              {authError}
            </div>
          )}

          {authSuccess && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-800 font-medium">
              {authSuccess}
            </div>
          )}

          {authStatus.backendUnavailable ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-4 text-xs sm:text-sm text-amber-900 space-y-2.5">
              <p className="font-semibold">
                ব্যাকএন্ড সার্ভার (API) সংযুক্ত পাওয়া যায়নি
              </p>
              <p className="leading-relaxed text-amber-800">
                আপনি যদি Netlify-তে শুধু স্ট্যাটিক <code className="px-1 py-0.5 rounded bg-amber-100">dist</code> ফোল্ডার আপলোড করে থাকেন, তবে ল্যান্ডিং পেজ চললেও অ্যাডমিন লগইন চালু হবে না। পূর্ণাঙ্গ অ্যাডমিন প্যানেলের জন্য সাইটটি GitHub বা Netlify CLI দিয়ে ডিপ্লয় করুন।
              </p>
              <button
                type="button"
                onClick={() => {
                  setAuthStatus((prev) => ({ ...prev, loading: true }));
                  checkAuthStatus(authToken);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 text-white px-3 py-1.5 text-xs font-semibold hover:bg-amber-800 cursor-pointer"
              >
                পুনরায় যাচাই করুন
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Switcher between Login & Team Access Request */}
              <div className="grid grid-cols-2 rounded-xl bg-neutral-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                  }}
                  className={`py-2 rounded-lg transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  অ্যাডমিন লগইন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('request');
                    setAuthError('');
                    setAuthSuccess('');
                  }}
                  className={`py-2 rounded-lg transition-colors cursor-pointer ${
                    authMode === 'request'
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  অ্যাক্সেস রিকোয়েস্ট
                </button>
              </div>

              {authMode === 'login' ? (
                <div className="space-y-4">
                  {/* Option 1: Official Google (Gmail) Sign-In */}
                  <div className="space-y-2">
                    <GoogleSignInButton
                      onClick={() => void handleGoogleAdminLogin()}
                      loading={authSubmitting}
                      label="Sign in with Google (Gmail)"
                      fullWidth
                    />
                    <p className="text-[11px] text-center text-neutral-500">
                      অনুমোদিত ওনার বা টিম জিমেইল দিয়ে ১ ক্লিকে প্রবেশ করুন
                    </p>
                  </div>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-neutral-200" />
                    <span className="shrink mx-3 text-[11px] font-semibold text-neutral-400">
                      অথবা ম্যানুয়ালি লগইন করুন
                    </span>
                    <div className="flex-grow border-t border-neutral-200" />
                  </div>

                  {/* Option 2: Manual Gmail + Password Login */}
                  <form onSubmit={handleLogin} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        জিমেইল অ্যাড্রেস
                      </label>
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="example@gmail.com"
                        className="w-full rounded-xl border border-neutral-300 px-4 py-2.5 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-neutral-700">
                        পাসওয়ার্ড
                      </label>
                      <input
                        type="password"
                        required
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="পাসওয়ার্ড লিখুন"
                        className="w-full rounded-xl border border-neutral-300 px-4 py-2.5 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="w-full py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>
                        {authSubmitting ? 'যাচাই হচ্ছে...' : 'জিমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ'}
                      </span>
                    </button>
                  </form>
                </div>
              ) : (
                <form onSubmit={handleAccessRequestSubmit} className="space-y-3">
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    টিম মেম্বার হিসেবে প্যানেলে যুক্ত হতে আপনার তথ্য দিন। ওনার এক্সেপ্ট করলে আপনি লগইন করতে পারবেন।
                  </p>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-neutral-700">
                      আপনার নাম
                    </label>
                    <input
                      type="text"
                      required
                      value={reqName}
                      onChange={(e) => setReqName(e.target.value)}
                      placeholder="পুরো নাম লিখুন"
                      className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-neutral-700">
                      মোবাইল নাম্বার
                    </label>
                    <input
                      type="tel"
                      required
                      value={reqPhone}
                      onChange={(e) => setReqPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm font-mono-tabular"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-neutral-700">
                      জিমেইল অ্যাড্রেস
                    </label>
                    <input
                      type="email"
                      required
                      value={reqEmail}
                      onChange={(e) => setReqEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-neutral-700">
                      পাসওয়ার্ড
                    </label>
                    <input
                      type="password"
                      required
                      value={reqPassword}
                      onChange={(e) => setReqPassword(e.target.value)}
                      placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
                      className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-neutral-700">
                      দায়িত্ব / নোট (ঐচ্ছিক)
                    </label>
                    <input
                      type="text"
                      value={reqNote}
                      onChange={(e) => setReqNote(e.target.value)}
                      placeholder="যেমন: অর্ডার ম্যানেজমেন্ট"
                      className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {authSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    <span>
                      {authSubmitting ? 'পাঠানো হচ্ছে...' : 'অ্যাক্সেস রিকোয়েস্ট পাঠান'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-neutral-100 text-center">
            <a
              href="/"
              className="text-xs text-neutral-500 hover:text-neutral-900 underline"
            >
              পাবলিক ল্যান্ডিং পেজে ফিরে যান
            </a>
          </div>
        </div>

        <TransitionOverlay
          visible={authSubmitting}
          accentColor="#111827"
        />
      </div>
    );
  }

  const trashCount = (dashboard?.trash || []).length;
  const activeOffersCount = (dashboard?.highlightOffers || []).filter((o) => o.enabled).length;
  const pagesCount = (dashboard?.pages || []).length;

  interface SidebarNavItem {
    id: AdminTab;
    emoji: string;
    label: string;
    icon: React.ReactNode;
    iconSurface: string;
    badge?: string | number;
    badgeTone?: 'amber' | 'emerald' | 'rose' | 'neutral';
    group: 'main' | 'system';
    show: boolean;
  }

  const navItems: SidebarNavItem[] = [
    {
      id: 'overview',
      emoji: '📊',
      label: 'ওভারভিউ ও রিপোর্ট',
      icon: <LayoutDashboard className="w-4 h-4" />,
      iconSurface: 'bg-sky-50 text-sky-700 border-sky-200/70',
      group: 'main',
      show: true,
    },
    {
      id: 'pages',
      emoji: '🚀',
      label: 'ল্যান্ডিং পেজ',
      icon: <Layers className="w-4 h-4" />,
      iconSurface: 'bg-orange-50 text-orange-700 border-orange-200/70',
      badge: pagesCount > 0 ? pagesCount : undefined,
      badgeTone: 'neutral',
      group: 'main',
      show: true,
    },
    {
      id: 'offers',
      emoji: '🎁',
      label: 'হাইলাইট অফার',
      icon: <Gift className="w-4 h-4" />,
      iconSurface: 'bg-amber-50 text-amber-700 border-amber-200/70',
      badge: activeOffersCount > 0 ? activeOffersCount : undefined,
      badgeTone: 'emerald',
      group: 'main',
      show: canEditPages,
    },
    {
      id: 'orders',
      emoji: '🛍️',
      label: 'অর্ডার সমূহ',
      icon: <ShoppingBag className="w-4 h-4" />,
      iconSurface: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
      badge:
        metrics.pendingOrders > 0
          ? metrics.pendingOrders
          : metrics.totalOrders > 0
            ? metrics.totalOrders
            : undefined,
      badgeTone: metrics.pendingOrders > 0 ? 'amber' : 'neutral',
      group: 'main',
      show: true,
    },
    {
      id: 'plugins',
      emoji: '🔌',
      label: 'প্লাগিন ও টেলিগ্রাম',
      icon: <Plug className="w-4 h-4" />,
      iconSurface: 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
      group: 'system',
      show: isOwner,
    },
    {
      id: 'security',
      emoji: '🛡️',
      label: 'অ্যাক্সেস ও রিসেট',
      icon: <ShieldCheck className="w-4 h-4" />,
      iconSurface: 'bg-violet-50 text-violet-700 border-violet-200/70',
      badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
      badgeTone: 'amber',
      group: 'system',
      show: isOwner,
    },
    {
      id: 'trash',
      emoji: '🗑️',
      label: 'ডিলিট বক্স',
      icon: <Trash2 className="w-4 h-4" />,
      iconSurface: 'bg-rose-50 text-rose-700 border-rose-200/70',
      badge: trashCount > 0 ? trashCount : undefined,
      badgeTone: 'rose',
      group: 'system',
      show: true,
    },
  ];

  const activeNavItem = navItems.find((n) => n.id === activeTab) || navItems[0];
  const activeSelectedPage =
    (dashboard?.pages || []).find((p) => p.id === selectedPageId) || null;
  const roleDisplayLabel =
    currentRole === 'owner'
      ? 'Owner'
      : currentRole === 'admin'
        ? 'Admin'
        : currentRole === 'co-admin'
          ? 'Co-Admin'
          : 'Order Manager';

  // If Full-Screen Split-Screen Landing Page Studio is open
  if (editingPage) {
    return (
      <PageEditorModal
        page={editingPage.page}
        isNew={editingPage.isNew}
        authToken={authToken}
        highlightOffers={dashboard?.highlightOffers || []}
        serverUndoCount={
          editingPage.isNew
            ? 0
            : dashboard?.pageUndoCounts?.[editingPage.page.id] || 0
        }
        onCancel={() => setEditingPage(null)}
        onPreview={(draft) => setPreviewDraft(draft)}
        onServerUndo={handleUndoPageApi}
        onServerReset={handleQuickResetPageApi}
        onSaved={(saved, nextUndoCounts) => {
          setEditingPage(null);
          setSelectedPageId(saved.id);
          setDashboard((prev) => {
            if (!prev) return prev;
            const exists = prev.pages.some((p) => p.id === saved.id);
            const nextPages = exists
              ? prev.pages.map((p) =>
                  p.id === saved.id
                    ? saved
                    : saved.isDefault
                      ? { ...p, isDefault: false }
                      : p
                )
              : [
                  saved,
                  ...prev.pages.map((p) =>
                    saved.isDefault ? { ...p, isDefault: false } : p
                  ),
                ];
            return {
              ...prev,
              pages: nextPages,
              pageUndoCounts: nextUndoCounts ?? prev.pageUndoCounts,
            };
          });
          setActionNotice({
            type: 'success',
            text: `“${saved.brandName}” সেভ হয়েছে।`,
          });
          if (authToken) {
            void loadDashboard(authToken, true);
          }
        }}
      />
    );
  }

  const handleSelectTab = (tabId: AdminTab) => {
    setMobileSidebarOpen(false);
    if (tabId !== 'pages') {
      setSelectedPageId(null);
    }
    if (activeTab === tabId) return;
    setActiveTab(tabId);
  };

  const renderSidebarGroup = (group: 'main' | 'system', groupTitle: string) => {
    const items = navItems.filter((item) => item.show && item.group === group);
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="px-3 text-[11px] font-semibold text-neutral-400">
          {groupTitle}
        </div>
        <div className="space-y-1">
          {items.map((item) => {
            const active = activeTab === item.id;
            const countColor =
              item.badgeTone === 'amber'
                ? active
                  ? 'text-amber-300'
                  : 'text-amber-700'
                : item.badgeTone === 'emerald'
                  ? active
                    ? 'text-emerald-300'
                    : 'text-emerald-700'
                  : item.badgeTone === 'rose'
                    ? active
                      ? 'text-rose-300'
                      : 'text-rose-600'
                    : active
                      ? 'text-neutral-300'
                      : 'text-neutral-500';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`group w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-700 hover:bg-neutral-100/80 hover:text-neutral-900'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      active
                        ? 'bg-white/15 border-white/15 text-white'
                        : item.iconSurface
                    }`}
                  >
                    {item.icon}
                  </div>
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold truncate">
                    <span aria-hidden="true">{item.emoji}</span>
                    <span className="truncate">{item.label}</span>
                  </span>
                </div>

                {item.badge !== undefined && (
                  <span className={`text-xs font-bold tabular-nums shrink-0 ${countColor}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderSidebarBody = (isDrawer: boolean) => (
    <div className="flex flex-col h-full justify-between">
      <div className="p-4 space-y-5 overflow-y-auto">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-neutral-900 text-white flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-neutral-900 truncate">
                {isOwner ? 'ওনার অ্যাডমিন প্যানেল' : 'টিম অ্যাডমিন প্যানেল'}
              </div>
              <div className="text-[11px] font-medium text-neutral-500 truncate">
                {dashboard?.currentUserEmail || authStatus.email || dashboard?.currentUserName || roleDisplayLabel} ·{' '}
                {roleDisplayLabel}
              </div>
            </div>
          </div>
          {isDrawer && (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="p-2 rounded-xl border border-neutral-200 text-neutral-600 hover:bg-neutral-100 cursor-pointer shrink-0"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="space-y-4">
          {renderSidebarGroup('main', 'স্টোর')}
          {renderSidebarGroup('system', 'সিস্টেম')}
        </nav>
      </div>

      <div className="p-4 border-t border-neutral-200 space-y-2 shrink-0">
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="w-full px-3.5 py-2 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-xs font-semibold text-neutral-700 flex items-center justify-between transition-colors"
        >
          <span>🌐 লাইভ স্টোর</span>
          <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
        </a>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-100/70 text-xs font-semibold text-rose-700 flex items-center justify-between cursor-pointer transition-colors"
        >
          <span>🚪 সাইন আউট</span>
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-100/75 text-neutral-900 flex flex-col lg:flex-row font-bengali">
      {/* Desktop Left Sidebar (Always visible on PC) */}
      <aside className="hidden lg:flex lg:w-72 xl:w-[300px] bg-white border-r border-neutral-200/90 lg:sticky lg:top-0 lg:h-screen shrink-0 shadow-[2px_0_18px_-14px_rgba(0,0,0,0.08)]">
        <div className="w-full h-full">{renderSidebarBody(false)}</div>
      </aside>

      {/* Mobile Slide-Over Left Sidebar Drawer */}
      <AnimatePresence>
        {mobileSidebarOpen && (
          <motion.div
            key="mobile-drawer-backdrop"
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setMobileSidebarOpen(false)}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] lg:hidden flex"
          >
            <motion.aside
              key="mobile-drawer-panel"
              initial={shouldReduceMotion ? false : { x: '-100%' }}
              animate={{ x: 0 }}
              exit={shouldReduceMotion ? undefined : { x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              className="w-[85%] max-w-[310px] h-full bg-white shadow-2xl border-r border-neutral-200 flex flex-col"
            >
              {renderSidebarBody(true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Sticky Bar (Click bar/line to open Left Sidebar matching PC) */}
        <div className="lg:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-neutral-200 px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-[0_2px_10px_-6px_rgba(0,0,0,0.08)]">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="flex-1 min-w-0 flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 px-3 py-2 text-left cursor-pointer transition-colors"
            aria-label="Open sidebar navigation"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-neutral-900 text-white flex items-center justify-center shrink-0">
                <Menu className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-sm font-bold text-neutral-900 truncate">
                {activeNavItem.emoji} {activeNavItem.label}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-500 shrink-0">
              <span>মেনু</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </span>
          </button>

          {canEditPages && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('pages');
                setEditingPage({ page: createBlankPage(), isNew: true });
              }}
              className="px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>নতুন পেজ</span>
            </button>
          )}
        </div>

        {/* Desktop Top Bar Contract */}
        <header className="hidden lg:flex bg-white border-b border-neutral-200 px-8 py-4 items-center justify-between gap-8">
          <div className="flex items-center gap-2 min-w-0 text-sm text-neutral-500">
            <span className="whitespace-nowrap">
              {isOwner ? 'ওনার অ্যাডমিন প্যানেল' : 'অ্যাডমিন'}
            </span>
            <span>/</span>
            <span className="text-neutral-900 font-bold inline-flex items-center gap-1.5 truncate">
              <span>{activeNavItem.emoji}</span>
              <span className="truncate">{activeNavItem.label}</span>
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!isOwner && dashboard?.currentAccessExpiresAt && (
              <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{formatRemainingAccess(dashboard.currentAccessExpiresAt).label}</span>
              </span>
            )}
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>লাইভ স্টোর</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            {canEditPages && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('pages');
                  setSelectedPageId(null);
                  setEditingPage({ page: createBlankPage(), isNew: true });
                }}
                className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন পেজ</span>
              </button>
            )}
          </div>
        </header>

        <div className="p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {actionNotice && (
            <div
              className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border flex flex-wrap items-center justify-between gap-2 ${
                actionNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>{actionNotice.text}</span>
              <div className="flex items-center gap-3">
                {actionNotice.type === 'success' &&
                  actionNotice.showTrashLink &&
                  activeTab !== 'trash' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionNotice(null);
                      setActiveTab('trash');
                    }}
                    className="underline font-bold cursor-pointer"
                  >
                    ডিলিট বক্স খুলুন
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActionNotice(null)}
                  className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {loadingDash || !dashboard ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-2xl bg-neutral-200/70 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeTab}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
              {activeTab === 'overview' && (
                <OverviewTab
                  orders={dashboard.orders}
                  pages={dashboard.pages}
                  filter={adminFilter}
                  onFilterChange={setAdminFilter}
                  canEditPages={canEditPages}
                  copiedSlug={copiedSlug}
                  onCopyAdLink={handleCopyAdLink}
                  onEditPage={(p) => setEditingPage({ page: p, isNew: false })}
                  onOpenPages={() => setActiveTab('pages')}
                  onOpenOrders={(presetPatch) => {
                    if (presetPatch) {
                      setAdminFilter((prev) => ({ ...prev, ...presetPatch }));
                    }
                    setActiveTab('orders');
                  }}
                />
              )}

              {activeTab === 'pages' && (
                <div className="space-y-5">
                  {activeSelectedPage ? (
                    (() => {
                      const theme = getThemeMeta(activeSelectedPage.theme);
                      const totalStock = activeSelectedPage.variants.reduce(
                        (s, v) => s + v.stock,
                        0
                      );
                      const pageOrders = dashboard.orders.filter(
                        (o) =>
                          o.pageId === activeSelectedPage.id &&
                          o.status !== 'cancelled' &&
                          o.status !== 'returned'
                      ).length;
                      const undoCount =
                        dashboard.pageUndoCounts?.[activeSelectedPage.id] || 0;
                      const isPageBusy = pageActionBusyId === activeSelectedPage.id;
                      const liveHref = activeSelectedPage.isDefault
                        ? '/'
                        : `/p/${activeSelectedPage.slug}`;

                      return (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => setSelectedPageId(null)}
                              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-neutral-600 hover:text-neutral-900 cursor-pointer"
                            >
                              <ArrowLeft className="w-4 h-4" />
                              <span>সব ল্যান্ডিং পেজ</span>
                            </button>

                            {canEditPages && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingPage({
                                    page: createBlankPage(),
                                    isNew: true,
                                  })
                                }
                                className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>নতুন পেজ</span>
                              </button>
                            )}
                          </div>

                          <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-5">
                              <div className="w-20 h-24 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100 shrink-0">
                                <img
                                  src={
                                    activeSelectedPage.heroImages[0] ||
                                    activeSelectedPage.variants[0]?.image ||
                                    '/src/assets/images/anchor_clock_black_1795409090018.jpg'
                                  }
                                  alt={activeSelectedPage.brandName}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                                  <span className="font-semibold text-neutral-800">
                                    {activeSelectedPage.brandName}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`font-semibold ${
                                      activeSelectedPage.status === 'active'
                                        ? 'text-emerald-700'
                                        : 'text-neutral-500'
                                    }`}
                                  >
                                    {activeSelectedPage.status === 'active'
                                      ? 'Live'
                                      : 'Draft'}
                                  </span>
                                  {activeSelectedPage.isDefault && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-semibold text-neutral-900">
                                        মেইন পেজ
                                      </span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span>{theme.name}</span>
                                </div>

                                <h2 className="text-lg sm:text-xl font-bold text-neutral-900 leading-snug">
                                  {activeSelectedPage.headline}
                                </h2>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 tabular-nums">
                                  <span>স্টক: {totalStock} পিস</span>
                                  <span aria-hidden="true">·</span>
                                  <span>অর্ডার: {pageOrders}টি</span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    ভিজিট:{' '}
                                    {(
                                      activeSelectedPage.viewsCount || 0
                                    ).toLocaleString('en-US')}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-neutral-100">
                              {canEditPages && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingPage({
                                      page: activeSelectedPage,
                                      isNew: false,
                                    })
                                  }
                                  className="px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                  <span>এডিট ও ডিজাইন</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setPreviewDraft(activeSelectedPage)}
                                className="px-4 py-2.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                                <span>প্রিভিউ</span>
                              </button>

                              <a
                                href={liveHref}
                                target="_blank"
                                rel="noreferrer"
                                className="px-4 py-2.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                              >
                                <ExternalLink className="w-4 h-4" />
                                <span>লাইভ দেখুন</span>
                              </a>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyAdLink(activeSelectedPage.slug)
                                }
                                className="px-3.5 py-2.5 rounded-xl border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                {copiedSlug === activeSelectedPage.slug ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Link2 className="w-3.5 h-3.5 text-neutral-500" />
                                )}
                                <span>
                                  {copiedSlug === activeSelectedPage.slug
                                    ? 'লিংক কপি হয়েছে'
                                    : 'লিংক কপি'}
                                </span>
                              </button>

                              {canEditPages && (
                                <button
                                  type="button"
                                  disabled={activeSelectedPage.isDefault || isPageBusy}
                                  onClick={() =>
                                    handleSetDefault(activeSelectedPage.id)
                                  }
                                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-default"
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      activeSelectedPage.isDefault
                                        ? 'fill-amber-400 text-amber-500'
                                        : 'text-neutral-500'
                                    }`}
                                  />
                                  <span>
                                    {activeSelectedPage.isDefault
                                      ? 'মেইন পেজ চালু'
                                      : 'মেইন পেজ করুন'}
                                  </span>
                                </button>
                              )}

                              {canEditPages && (
                                <button
                                  type="button"
                                  disabled={isPageBusy}
                                  onClick={() =>
                                    handleDuplicatePage(activeSelectedPage.id)
                                  }
                                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 text-xs font-semibold text-neutral-800 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <Copy className="w-3.5 h-3.5 text-neutral-500" />
                                  <span>কপি তৈরি করুন</span>
                                </button>
                              )}

                              {canEditPages && (
                                <button
                                  type="button"
                                  disabled={undoCount === 0 || isPageBusy}
                                  onClick={() =>
                                    void handleUndoPageApi(activeSelectedPage.id)
                                  }
                                  className="px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 text-amber-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  {isPageBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Undo2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    আনডু{undoCount > 0 ? ` (${undoCount})` : ''}
                                  </span>
                                </button>
                              )}

                              {canEditPages && (
                                <button
                                  type="button"
                                  disabled={isPageBusy}
                                  onClick={() =>
                                    setConfirmResetPageTarget(activeSelectedPage)
                                  }
                                  className="px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50/60 hover:bg-rose-100/70 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>ডিফল্ট রিসেট</span>
                                </button>
                              )}

                              {canEditPages && dashboard.pages.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeletePageTarget(activeSelectedPage)
                                  }
                                  className="px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50/50 hover:bg-red-50 text-red-600 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>পেজ ডিলিট</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-baseline gap-2.5">
                          <h2 className="text-xl font-bold text-neutral-900">
                            ল্যান্ডিং পেজ
                          </h2>
                          <span className="text-xs font-semibold text-neutral-500 tabular-nums">
                            {dashboard.pages.length}টি
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {isOwner && (
                            <button
                              type="button"
                              onClick={openPageResetPopup}
                              className="px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>রিসেট</span>
                            </button>
                          )}
                          {canEditPages && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingPage({
                                  page: createBlankPage(),
                                  isNew: true,
                                })
                              }
                              className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <Plus className="w-4 h-4" />
                              <span>নতুন পেজ তৈরি</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {dashboard.pages.map((p) => {
                          const totalStock = p.variants.reduce(
                            (s, v) => s + v.stock,
                            0
                          );
                          const pageOrders = dashboard.orders.filter(
                            (o) =>
                              o.pageId === p.id &&
                              o.status !== 'cancelled' &&
                              o.status !== 'returned'
                          ).length;

                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setSelectedPageId(p.id)}
                              className="group text-left bg-white border border-neutral-200 hover:border-neutral-400 rounded-2xl p-4 sm:p-5 flex items-center gap-4 transition-colors cursor-pointer"
                            >
                              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100 shrink-0">
                                <img
                                  src={
                                    p.heroImages[0] ||
                                    p.variants[0]?.image ||
                                    '/src/assets/images/anchor_clock_black_1795409090018.jpg'
                                  }
                                  alt={p.headline || p.brandName}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <h3 className="font-bold text-sm sm:text-base text-neutral-900 line-clamp-2 leading-snug group-hover:underline">
                                  {p.headline || p.brandName}
                                </h3>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
                                  <span className="font-medium text-neutral-700 truncate">
                                    {p.brandName}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`font-semibold ${
                                      p.status === 'active'
                                        ? 'text-emerald-700'
                                        : 'text-neutral-500'
                                    }`}
                                  >
                                    {p.status === 'active' ? 'Live' : 'Draft'}
                                  </span>
                                  {p.isDefault && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-semibold text-neutral-800">
                                        মেইন
                                      </span>
                                    </>
                                  )}
                                </div>
                                <div className="text-xs text-neutral-500 tabular-nums">
                                  স্টক: {totalStock} · অর্ডার: {pageOrders}
                                </div>
                              </div>

                              <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:text-neutral-700 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeTab === 'offers' && canEditPages && (
                <HighlightOffersTab
                  offers={dashboard.highlightOffers || []}
                  pages={dashboard.pages}
                  authToken={authToken}
                  onOffersChanged={(nextOffers: HighlightOffer[]) =>
                    setDashboard((prev) =>
                      prev ? { ...prev, highlightOffers: nextOffers } : prev
                    )
                  }
                />
              )}

              {activeTab === 'orders' && (
                <OrdersTab
                  orders={dashboard.orders}
                  pages={dashboard.pages}
                  plugins={dashboard.plugins}
                  authToken={authToken}
                  filter={adminFilter}
                  onFilterChange={setAdminFilter}
                  onOrderUpdated={(updated: Order, updatedPages?: LandingPage[]) =>
                    setDashboard((prev) =>
                      prev
                        ? {
                            ...prev,
                            orders: prev.orders.map((o) =>
                              o.id === updated.id ? updated : o
                            ),
                            pages: updatedPages ?? prev.pages,
                          }
                        : prev
                    )
                  }
                  onOrderDeleted={(
                    id: string,
                    trashItem?: TrashItem,
                    updatedPages?: LandingPage[]
                  ) =>
                    setDashboard((prev) =>
                      prev
                        ? {
                            ...prev,
                            orders: prev.orders.filter((o) => o.id !== id),
                            pages: updatedPages ?? prev.pages,
                            trash: trashItem
                              ? [trashItem, ...(prev.trash || [])]
                              : prev.trash || [],
                          }
                        : prev
                    )
                  }
                  onPluginsUpdated={
                    isOwner
                      ? (next: PluginSettings) =>
                          setDashboard((prev) =>
                            prev ? { ...prev, plugins: next } : prev
                          )
                      : undefined
                  }
                />
              )}

              {activeTab === 'plugins' && isOwner && (
                <PluginsTab
                  plugins={dashboard.plugins}
                  authToken={authToken}
                  onUpdated={(next: PluginSettings) =>
                    setDashboard((prev) =>
                      prev ? { ...prev, plugins: next } : prev
                    )
                  }
                />
              )}

              {activeTab === 'security' && isOwner && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Owner Gmail Lock, Login URL & Manual Password Setup/Update */}
                    <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-neutral-900">
                          ওনার জিমেইল ও ম্যানুয়াল পাসওয়ার্ড
                        </h3>
                        <span className="text-[11px] font-bold text-emerald-700">
                          ওনার লক সক্রিয়
                        </span>
                      </div>

                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3.5 py-2.5 space-y-1 text-xs">
                        <div className="text-emerald-900 font-semibold truncate">
                          প্রাইমারি ওনার: {dashboard.ownerEmail || authStatus.ownerEmail}
                        </div>
                        <div className="text-emerald-800 font-medium truncate">
                          ব্যাকআপ ওনার: {dashboard.backupOwnerEmail || authStatus.backupOwnerEmail}
                        </div>
                      </div>

                      <div className="rounded-xl bg-neutral-50 border border-neutral-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono-tabular font-semibold text-neutral-700 truncate">
                          {window.location.origin}/admin
                        </span>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/admin`)}
                          className="text-neutral-600 hover:text-neutral-900 font-semibold shrink-0 cursor-pointer"
                        >
                          কপি
                        </button>
                      </div>

                      {!dashboard.envPasscodeActive && (
                        <form onSubmit={handleChangePassword} className="space-y-3 pt-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-neutral-700">
                              {dashboard.ownerPasswordSet
                                ? 'ম্যানুয়াল লগইন পাসওয়ার্ড পরিবর্তন করুন'
                                : 'প্রথমবার ম্যানুয়াল লগইন পাসওয়ার্ড সেট করুন'}
                            </span>
                            {dashboard.ownerPasswordSet && (
                              <button
                                type="button"
                                disabled={changingPwd}
                                onClick={() => void handleClearManualPassword()}
                                className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                              >
                                পাসওয়ার্ড বন্ধ করুন
                              </button>
                            )}
                          </div>

                          {pwdMessage && (
                            <div
                              className={`rounded-lg px-3 py-2 text-xs font-medium ${
                                pwdMessage.type === 'success'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-red-50 text-red-700 border border-red-200'
                              }`}
                            >
                              {pwdMessage.text}
                            </div>
                          )}

                          {dashboard.ownerPasswordSet && (
                            <input
                              type="password"
                              required
                              value={currentPwd}
                              onChange={(e) => setCurrentPwd(e.target.value)}
                              placeholder="বর্তমান পাসওয়ার্ড"
                              className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                            />
                          )}

                          <input
                            type="password"
                            required
                            value={nextPwd}
                            onChange={(e) => setNextPwd(e.target.value)}
                            placeholder="নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)"
                            className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                          />

                          {!dashboard.ownerPasswordSet && (
                            <input
                              type="password"
                              required
                              value={confirmNextPwd}
                              onChange={(e) => setConfirmNextPwd(e.target.value)}
                              placeholder="নতুন পাসওয়ার্ড আবার লিখুন"
                              className="w-full rounded-lg border border-neutral-300 px-3.5 py-2 text-sm"
                            />
                          )}

                          <button
                            type="submit"
                            disabled={changingPwd}
                            className="px-4 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                          >
                            {changingPwd && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>
                              {changingPwd
                                ? 'সেভ হচ্ছে...'
                                : dashboard.ownerPasswordSet
                                  ? 'পাসওয়ার্ড আপডেট করুন'
                                  : 'পাসওয়ার্ড সেট করুন'}
                            </span>
                          </button>
                        </form>
                      )}
                    </div>

                    {/* System Backup & Restore */}
                    <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-bold text-neutral-900 flex items-center gap-2">
                            <Database className="w-4 h-4 text-neutral-700" />
                            <span>ডেটাবেজ ব্যাকআপ</span>
                          </h3>
                          <span className="text-xs font-semibold text-emerald-700">
                            অটো-সেভ চালু
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5 tabular-nums">
                          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3">
                            <div className="text-[11px] text-neutral-500">টিম</div>
                            <div className="text-base font-bold text-neutral-900">
                              {dashboard.databaseSummary?.teamUsersCount ??
                                (dashboard.adminUsers || []).length}
                            </div>
                          </div>
                          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3">
                            <div className="text-[11px] text-neutral-500">পেজ</div>
                            <div className="text-base font-bold text-neutral-900">
                              {dashboard.databaseSummary?.pagesCount ?? dashboard.pages.length}
                            </div>
                          </div>
                          <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3">
                            <div className="text-[11px] text-neutral-500">অর্ডার</div>
                            <div className="text-base font-bold text-neutral-900">
                              {dashboard.databaseSummary?.ordersCount ?? dashboard.orders.length}
                            </div>
                          </div>
                        </div>

                        {dbNotice && (
                          <div
                            className={`rounded-xl px-3.5 py-2 text-xs font-semibold border ${
                              dbNotice.type === 'success'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-red-50 border-red-200 text-red-700'
                            }`}
                          >
                            {dbNotice.text}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={dbBackupBusy}
                          onClick={handleExportDatabase}
                          className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {dbBackupBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>ব্যাকআপ ডাউনলোড</span>
                        </button>

                        <input
                          ref={restoreFileInputRef}
                          type="file"
                          accept="application/json,.json"
                          onChange={handleImportDatabaseFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={dbBackupBusy}
                          onClick={() => restoreFileInputRef.current?.click()}
                          className="px-4 py-2 rounded-xl border border-neutral-300 hover:bg-neutral-50 text-neutral-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {dbBackupBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>রিস্টোর</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Team Access Management */}
                  <div className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <h3 className="text-base font-bold text-neutral-900 flex items-center gap-2">
                          <Users className="w-4 h-4 text-neutral-700" />
                          <span>টিম অ্যাক্সেস ও রিকোয়েস্ট</span>
                        </h3>
                        <span className="text-xs font-semibold text-neutral-500 tabular-nums">
                          {(dashboard.adminUsers || []).length} জন
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const reqUrl = `${window.location.origin}/admin?request=1`;
                          void navigator.clipboard?.writeText(reqUrl);
                          setCopiedRequestLink(true);
                          window.setTimeout(() => setCopiedRequestLink(false), 2000);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-xs font-semibold text-neutral-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedRequestLink ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedRequestLink ? 'রিকোয়েস্ট লিংক কপি হয়েছে!' : 'রিকোয়েস্ট লিংক কপি করুন'}
                        </span>
                      </button>
                    </div>

                    {teamMessage && (
                      <div
                        className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
                          teamMessage.type === 'success'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {teamMessage.text}
                      </div>
                    )}

                    {/* Pending Access Requests */}
                    {(() => {
                      const pendingUsers = (dashboard.adminUsers || []).filter(
                        (u) => u.status === 'pending'
                      );
                      if (pendingUsers.length === 0) return null;
                      return (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-amber-900">
                              অপেক্ষমাণ অ্যাক্সেস রিকোয়েস্ট ({pendingUsers.length}টি)
                            </span>
                            <span className="text-[11px] font-medium text-amber-800">
                              রোল ও মেয়াদ ঠিক করে এক্সেপ্ট বা রিজেক্ট করুন
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {pendingUsers.map((reqUser) => {
                              const pickedRole = approvalRoles[reqUser.id] || reqUser.role;
                              const pickedDur =
                                approvalDurations[reqUser.id] || DEFAULT_DURATION_SELECTION;
                              return (
                                <div
                                  key={reqUser.id}
                                  className="rounded-xl border border-amber-200 bg-white p-3.5 space-y-3"
                                >
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-2 text-sm">
                                        <span className="font-bold text-neutral-900">
                                          {reqUser.name}
                                        </span>
                                        {reqUser.phone && (
                                          <span className="text-xs font-mono-tabular text-neutral-700 font-semibold">
                                            {reqUser.phone}
                                          </span>
                                        )}
                                        <span className="text-xs font-mono-tabular text-neutral-500">
                                          {reqUser.email}
                                        </span>
                                      </div>
                                      {reqUser.note && (
                                        <p className="text-xs text-neutral-500">{reqUser.note}</p>
                                      )}
                                      <p className="text-[11px] text-neutral-400">
                                        রিকোয়েস্ট: {new Date(reqUser.createdAt).toLocaleString('bn-BD')}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-neutral-100">
                                    <select
                                      value={pickedRole}
                                      onChange={(e) =>
                                        setApprovalRoles((prev) => ({
                                          ...prev,
                                          [reqUser.id]:
                                            e.target.value === 'order-manager'
                                              ? 'order-manager'
                                              : e.target.value === 'admin'
                                                ? 'admin'
                                                : 'co-admin',
                                        }))
                                      }
                                      className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                                    >
                                      <option value="admin">Admin</option>
                                      <option value="co-admin">Co-Admin</option>
                                      <option value="order-manager">Order Manager</option>
                                    </select>

                                    <select
                                      value={pickedDur.preset}
                                      onChange={(e) =>
                                        setApprovalDurations((prev) => ({
                                          ...prev,
                                          [reqUser.id]: {
                                            ...(prev[reqUser.id] || DEFAULT_DURATION_SELECTION),
                                            preset: e.target.value as DurationPreset,
                                          },
                                        }))
                                      }
                                      className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                                    >
                                      <option value="unlimited">স্থায়ী (আজীবন)</option>
                                      <option value="15">১৫ মিনিট</option>
                                      <option value="30">৩০ মিনিট</option>
                                      <option value="60">১ ঘণ্টা</option>
                                      <option value="180">৩ ঘণ্টা</option>
                                      <option value="360">৬ ঘণ্টা</option>
                                      <option value="720">১২ ঘণ্টা</option>
                                      <option value="1440">২৪ ঘণ্টা (১ দিন)</option>
                                      <option value="10080">৭ দিন</option>
                                      <option value="custom">কাস্টম সময়...</option>
                                    </select>

                                    {pickedDur.preset === 'custom' && (
                                      <div className="inline-flex items-center gap-1">
                                        <input
                                          type="number"
                                          min={1}
                                          value={pickedDur.customValue}
                                          onChange={(e) =>
                                            setApprovalDurations((prev) => ({
                                              ...prev,
                                              [reqUser.id]: {
                                                ...(prev[reqUser.id] || DEFAULT_DURATION_SELECTION),
                                                preset: 'custom',
                                                customValue: e.target.value,
                                              },
                                            }))
                                          }
                                          className="w-16 rounded-lg border border-neutral-300 px-2 py-1.5 text-xs font-mono-tabular"
                                        />
                                        <select
                                          value={pickedDur.customUnit}
                                          onChange={(e) =>
                                            setApprovalDurations((prev) => ({
                                              ...prev,
                                              [reqUser.id]: {
                                                ...(prev[reqUser.id] || DEFAULT_DURATION_SELECTION),
                                                preset: 'custom',
                                                customUnit: e.target.value as
                                                  | 'minutes'
                                                  | 'hours'
                                                  | 'days',
                                              },
                                            }))
                                          }
                                          className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 text-xs"
                                        >
                                          <option value="minutes">মিনিট</option>
                                          <option value="hours">ঘণ্টা</option>
                                          <option value="days">দিন</option>
                                        </select>
                                      </div>
                                    )}

                                    <div className="flex items-center gap-2 ml-auto">
                                      <button
                                        type="button"
                                        disabled={actionBusy}
                                        onClick={() => {
                                          const mins = resolveDurationMinutes(pickedDur);
                                          if (pickedDur.preset === 'custom' && mins === null) {
                                            setTeamMessage({
                                              type: 'error',
                                              text: 'কাস্টম মেয়াদের জন্য সঠিক সংখ্যা লিখুন।',
                                            });
                                            return;
                                          }
                                          void handleUpdateTeamUser(
                                            reqUser.id,
                                            {
                                              status: 'active',
                                              role: pickedRole,
                                              durationMinutes: mins,
                                              unlimited: mins === null,
                                            },
                                            `“${reqUser.name}”-কে ${pickedRole === 'admin' ? 'Admin' : pickedRole === 'order-manager' ? 'Order Manager' : 'Co-Admin'} হিসেবে এক্সেপ্ট করা হয়েছে!`
                                          );
                                        }}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                        <span>এক্সেপ্ট</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={actionBusy}
                                        onClick={() => void handleRejectTeamRequest(reqUser)}
                                        className="px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>রিজেক্ট</span>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Direct Add Team Member Form */}
                    <form
                      onSubmit={handleAddTeamUser}
                      className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 space-y-3"
                    >
                      <div className="text-xs font-semibold text-neutral-700 flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>সরাসরি নতুন টিম মেম্বার যোগ করুন</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          value={newTeamName}
                          onChange={(e) => setNewTeamName(e.target.value)}
                          placeholder="নাম"
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          type="tel"
                          value={newTeamPhone}
                          onChange={(e) => setNewTeamPhone(e.target.value)}
                          placeholder="মোবাইল নাম্বার (ঐচ্ছিক)"
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-mono-tabular"
                        />
                        <input
                          type="email"
                          required
                          value={newTeamEmail}
                          onChange={(e) => setNewTeamEmail(e.target.value)}
                          placeholder="জিমেইল (example@gmail.com)"
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          type="password"
                          value={newTeamPassword}
                          onChange={(e) => setNewTeamPassword(e.target.value)}
                          placeholder="পাসওয়ার্ড (ঐচ্ছিক)"
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        />
                        <select
                          value={newTeamRole}
                          onChange={(e) =>
                            setNewTeamRole(
                              e.target.value === 'order-manager'
                                ? 'order-manager'
                                : e.target.value === 'admin'
                                  ? 'admin'
                                  : 'co-admin'
                            )
                          }
                          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                        >
                          <option value="admin">Admin</option>
                          <option value="co-admin">Co-Admin</option>
                          <option value="order-manager">Order Manager</option>
                        </select>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={newTeamDuration.preset}
                            onChange={(e) =>
                              setNewTeamDuration((prev) => ({
                                ...prev,
                                preset: e.target.value as DurationPreset,
                              }))
                            }
                            className="flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="unlimited">স্থায়ী (আজীবন)</option>
                            <option value="15">১৫ মিনিট</option>
                            <option value="30">৩০ মিনিট</option>
                            <option value="60">১ ঘণ্টা</option>
                            <option value="180">৩ ঘণ্টা</option>
                            <option value="360">৬ ঘণ্টা</option>
                            <option value="1440">২৪ ঘণ্টা</option>
                            <option value="10080">৭ দিন</option>
                            <option value="custom">কাস্টম সময়...</option>
                          </select>
                          <button
                            type="submit"
                            disabled={teamSubmitting}
                            className="px-4 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            {teamSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>{teamSubmitting ? 'যোগ হচ্ছে...' : 'যোগ করুন'}</span>
                          </button>
                        </div>
                      </div>

                      {newTeamDuration.preset === 'custom' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                          <span className="font-semibold text-neutral-600">কাস্টম মেয়াদ:</span>
                          <input
                            type="number"
                            min={1}
                            value={newTeamDuration.customValue}
                            onChange={(e) =>
                              setNewTeamDuration((prev) => ({
                                ...prev,
                                customValue: e.target.value,
                              }))
                            }
                            className="w-20 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-mono-tabular"
                          />
                          <select
                            value={newTeamDuration.customUnit}
                            onChange={(e) =>
                              setNewTeamDuration((prev) => ({
                                ...prev,
                                customUnit: e.target.value as 'minutes' | 'hours' | 'days',
                              }))
                            }
                            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="minutes">মিনিট</option>
                            <option value="hours">ঘণ্টা</option>
                            <option value="days">দিন</option>
                          </select>
                        </div>
                      )}
                    </form>

                    {/* Active & Suspended Team Members */}
                    {(() => {
                      const managedUsers = (dashboard.adminUsers || []).filter(
                        (u) => u.status !== 'pending'
                      );
                      if (managedUsers.length === 0) {
                        return (
                          <div className="rounded-xl border border-dashed border-neutral-200 p-5 text-center text-xs text-neutral-500">
                            এখনো কোনো অনুমোদিত টিম মেম্বার নেই।
                          </div>
                        );
                      }
                      return (
                        <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-xl overflow-hidden">
                          {managedUsers.map((user) => {
                            const remaining = formatRemainingAccess(user.accessExpiresAt);
                            const isEditingDur = editingDurationUserId === user.id;
                            return (
                              <div key={user.id} className="p-3.5 bg-white space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div className="space-y-0.5 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap text-sm">
                                      <span className="font-bold text-neutral-900">
                                        {user.name}
                                      </span>
                                      {user.phone && (
                                        <span className="text-xs font-mono-tabular text-neutral-600">
                                          {user.phone}
                                        </span>
                                      )}
                                      <span className="text-xs text-neutral-500 font-mono-tabular">
                                        {user.email}
                                      </span>
                                      <span aria-hidden="true" className="text-neutral-300">
                                        ·
                                      </span>
                                      <span className="text-[11px] font-semibold text-neutral-600">
                                        {user.authType === 'both' ? 'Gmail + পাসওয়ার্ড' : 'শুধু Gmail'}
                                      </span>
                                      <span aria-hidden="true" className="text-neutral-300">
                                        ·
                                      </span>
                                      <span
                                        className={`text-xs font-semibold ${
                                          user.status === 'suspended' || remaining.expired
                                            ? 'text-red-600'
                                            : remaining.isTimed
                                              ? 'text-amber-700'
                                              : 'text-emerald-700'
                                        }`}
                                      >
                                        {user.status === 'suspended'
                                          ? 'বন্ধ'
                                          : remaining.label}
                                      </span>
                                    </div>
                                    {user.note && (
                                      <p className="text-xs text-neutral-500">{user.note}</p>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      disabled={actionBusy}
                                      value={user.role}
                                      onChange={(e) => {
                                        const nextRole =
                                          e.target.value === 'order-manager'
                                            ? 'order-manager'
                                            : e.target.value === 'admin'
                                              ? 'admin'
                                              : 'co-admin';
                                        void handleUpdateTeamUser(user.id, {
                                          role: nextRole,
                                        });
                                      }}
                                      className="rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs bg-white disabled:opacity-60"
                                    >
                                      <option value="admin">Admin</option>
                                      <option value="co-admin">Co-Admin</option>
                                      <option value="order-manager">Order Manager</option>
                                    </select>

                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => {
                                        if (isEditingDur) {
                                          setEditingDurationUserId(null);
                                        } else {
                                          setEditingDurationUserId(user.id);
                                          setEditDurationDraft(DEFAULT_DURATION_SELECTION);
                                        }
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Clock className="w-3.5 h-3.5" />
                                      <span>সময় দিন</span>
                                    </button>

                                    {user.status !== 'active' ? (
                                      <button
                                        type="button"
                                        disabled={actionBusy}
                                        onClick={() => {
                                          void handleUpdateTeamUser(user.id, {
                                            status: 'active',
                                          });
                                        }}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                        <span>চালু করুন</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={actionBusy}
                                        onClick={() => {
                                          void handleUpdateTeamUser(user.id, {
                                            status: 'suspended',
                                          });
                                        }}
                                        className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>বন্ধ করুন</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteUserTarget(user)}
                                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                      aria-label="Delete admin user"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>

                                {isEditingDur && (
                                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100 text-xs">
                                    <span className="font-semibold text-neutral-700">
                                      নতুন মেয়াদ:
                                    </span>
                                    <select
                                      value={editDurationDraft.preset}
                                      onChange={(e) =>
                                        setEditDurationDraft((prev) => ({
                                          ...prev,
                                          preset: e.target.value as DurationPreset,
                                        }))
                                      }
                                      className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs"
                                    >
                                      <option value="unlimited">স্থায়ী (আজীবন)</option>
                                      <option value="15">১৫ মিনিট</option>
                                      <option value="30">৩০ মিনিট</option>
                                      <option value="60">১ ঘণ্টা</option>
                                      <option value="180">৩ ঘণ্টা</option>
                                      <option value="360">৬ ঘণ্টা</option>
                                      <option value="720">১২ ঘণ্টা</option>
                                      <option value="1440">২৪ ঘণ্টা</option>
                                      <option value="10080">৭ দিন</option>
                                      <option value="custom">কাস্টম সময়...</option>
                                    </select>
                                    {editDurationDraft.preset === 'custom' && (
                                      <>
                                        <input
                                          type="number"
                                          min={1}
                                          value={editDurationDraft.customValue}
                                          onChange={(e) =>
                                            setEditDurationDraft((prev) => ({
                                              ...prev,
                                              customValue: e.target.value,
                                            }))
                                          }
                                          className="w-16 rounded-lg border border-neutral-300 px-2 py-1 text-xs font-mono-tabular"
                                        />
                                        <select
                                          value={editDurationDraft.customUnit}
                                          onChange={(e) =>
                                            setEditDurationDraft((prev) => ({
                                              ...prev,
                                              customUnit: e.target.value as
                                                | 'minutes'
                                                | 'hours'
                                                | 'days',
                                            }))
                                          }
                                          className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs"
                                        >
                                          <option value="minutes">মিনিট</option>
                                          <option value="hours">ঘণ্টা</option>
                                          <option value="days">দিন</option>
                                        </select>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() => {
                                        const mins = resolveDurationMinutes(editDurationDraft);
                                        if (editDurationDraft.preset === 'custom' && mins === null) {
                                          setTeamMessage({
                                            type: 'error',
                                            text: 'সঠিক মেয়াদ সংখ্যা লিখুন।',
                                          });
                                          return;
                                        }
                                        void handleUpdateTeamUser(user.id, {
                                          status: 'active',
                                          durationMinutes: mins,
                                          unlimited: mins === null,
                                        }).then(() => setEditingDurationUserId(null));
                                      }}
                                      className="px-3 py-1 rounded-lg bg-neutral-900 text-white font-semibold cursor-pointer"
                                    >
                                      সেভ
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingDurationUserId(null)}
                                      className="px-2.5 py-1 rounded-lg border border-neutral-300 text-neutral-600 cursor-pointer"
                                    >
                                      বাতিল
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Separated Reset Controls */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="bg-white border border-neutral-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-sm sm:text-base font-bold text-neutral-900">
                          অ্যাডমিন হিসাব রিসেট
                        </h3>
                        <p className="text-xs text-neutral-500">
                          অর্ডার, ভিউ বা প্লাগিন রিসেট (পেজ অক্ষত থাকবে)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openAdminResetPopup}
                        className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>রিসেট</span>
                      </button>
                    </div>

                    <div className="bg-white border border-neutral-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-sm sm:text-base font-bold text-neutral-900">
                          ল্যান্ডিং পেজ রিসেট
                        </h3>
                        <p className="text-xs text-neutral-500">
                          নির্দিষ্ট বা সব পেজ ডিফল্টে ফিরিয়ে আনুন
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openPageResetPopup}
                        className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>পেজ রিসেট</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'trash' && (
                <TrashBoxTab
                  items={dashboard.trash || []}
                  currentRole={currentRole}
                  authToken={authToken}
                  onRestored={(
                    trashId: string,
                    result: {
                      restoredType: TrashItemType;
                      data: unknown;
                      pages?: LandingPage[];
                    }
                  ) => {
                    setDashboard((prev) => {
                      if (!prev) return prev;
                      const nextTrash = (prev.trash || []).filter(
                        (item) => item.id !== trashId
                      );
                      if (result.restoredType === 'order' && result.data) {
                        const restoredOrder = result.data as Order;
                        return {
                          ...prev,
                          trash: nextTrash,
                          pages: result.pages ?? prev.pages,
                          orders: [
                            restoredOrder,
                            ...prev.orders.filter((o) => o.id !== restoredOrder.id),
                          ],
                        };
                      }
                      if (result.restoredType === 'page' && result.data) {
                        const restoredPage = result.data as LandingPage;
                        return {
                          ...prev,
                          trash: nextTrash,
                          pages:
                            result.pages ??
                            [
                              restoredPage,
                              ...prev.pages.filter((p) => p.id !== restoredPage.id),
                            ],
                        };
                      }
                      if (result.restoredType === 'team-user' && result.data) {
                        const restoredUser = result.data as AdminUser;
                        return {
                          ...prev,
                          trash: nextTrash,
                          adminUsers: [
                            restoredUser,
                            ...(prev.adminUsers || []).filter(
                              (u) => u.id !== restoredUser.id
                            ),
                          ],
                        };
                      }
                      return { ...prev, trash: nextTrash };
                    });
                  }}
                  onPermanentlyDeleted={(trashId: string) =>
                    setDashboard((prev) =>
                      prev
                        ? {
                            ...prev,
                            trash: (prev.trash || []).filter(
                              (item) => item.id !== trashId
                            ),
                          }
                        : prev
                    )
                  }
                />
              )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(confirmResetPageTarget)}
        title="পেজটি ডিফল্টে রিসেট করবেন?"
        itemLabel={
          confirmResetPageTarget
            ? confirmResetPageTarget.headline || confirmResetPageTarget.brandName
            : undefined
        }
        description="পেজটি শুরুর টেমপ্লেটে ফিরবে, তবে বর্তমান ভার্সন আনডু হিস্ট্রিতে সেভ থাকবে।"
        confirmLabel="হ্যাঁ, রিসেট করুন"
        busy={Boolean(
          confirmResetPageTarget && pageActionBusyId === confirmResetPageTarget.id
        )}
        onCancel={() => setConfirmResetPageTarget(null)}
        onConfirm={() => {
          if (confirmResetPageTarget) {
            void handleQuickResetPageApi(confirmResetPageTarget.id);
          }
        }}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeletePageTarget)}
        title="ল্যান্ডিং পেজটি ডিলিট করবেন?"
        itemLabel={
          confirmDeletePageTarget
            ? confirmDeletePageTarget.headline || confirmDeletePageTarget.brandName
            : undefined
        }
        description="পেজটি ডিলিট বক্সে জমা থাকবে এবং চাইলে পরে ফিরিয়ে আনতে পারবেন।"
        confirmLabel="হ্যাঁ, ডিলিট করুন"
        busy={deleteBusy}
        onCancel={() => setConfirmDeletePageTarget(null)}
        onConfirm={executeDeletePage}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteUserTarget)}
        title="টিম মেম্বার ডিলিট করবেন?"
        itemLabel={
          confirmDeleteUserTarget
            ? `${confirmDeleteUserTarget.name} · ${confirmDeleteUserTarget.email}`
            : undefined
        }
        description="মেম্বারটি ডিলিট বক্সে যাবে এবং চাইলে পরে আবার ফিরিয়ে আনতে পারবেন।"
        confirmLabel="হ্যাঁ, ডিলিট করুন"
        busy={deleteBusy}
        onCancel={() => setConfirmDeleteUserTarget(null)}
        onConfirm={executeDeleteTeamUser}
      />

      {/* Popup 1: Selective Admin Panel Reset */}
      {adminResetModalOpen && (
        <div
          onClick={() => !resetBusy && setAdminResetModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 font-bengali"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-neutral-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900">
                    অ্যাডমিন প্যানেল রিসেট
                  </h3>
                  <p className="text-xs text-neutral-500">
                    ল্যান্ডিং পেজ অক্ষত থাকবে
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setAdminResetModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={executeSelectiveAdminReset} className="p-5 space-y-4">

              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-neutral-700">রিসেট অপশন নির্বাচন করুন:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setAdminResetTargets({
                        orders: true,
                        views: true,
                        trash: true,
                        plugins: false,
                        team: false,
                        ownerPassword: false,
                      })
                    }
                    className="text-neutral-600 hover:text-neutral-900 underline cursor-pointer"
                  >
                    শুধু হিসাব
                  </button>
                  <span className="text-neutral-300">|</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAdminResetTargets({
                        orders: true,
                        views: true,
                        trash: true,
                        plugins: true,
                        team: true,
                        ownerPassword: false,
                      })
                    }
                    className="text-rose-700 hover:text-rose-900 underline cursor-pointer"
                  >
                    সব অ্যাডমিন ডেটা
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-[42vh] overflow-y-auto pr-1">
                {(
                  [
                    {
                      key: 'orders',
                      title: 'অর্ডার ও বিক্রয় হিসাব',
                      desc: 'সব অর্ডার মুছে স্টক সমন্বয় করবে',
                    },
                    {
                      key: 'views',
                      title: 'পেজ ভিজিট সংখ্যা',
                      desc: 'ভিজিট কাউন্টার শূন্য করবে',
                    },
                    {
                      key: 'trash',
                      title: 'ডিলিট বক্স খালি করুন',
                      desc: 'জমা থাকা আইটেম স্থায়ীভাবে মুছবে',
                    },
                    {
                      key: 'plugins',
                      title: 'প্লাগিন সেটিংস',
                      desc: 'টেলিগ্রাম, পিক্সেল ও ফিল্টার রিসেট হবে',
                    },
                    {
                      key: 'team',
                      title: 'টিম মেম্বার অ্যাকাউন্ট',
                      desc: 'সকল টিম অ্যাক্সেস মুছে ফেলবে',
                    },
                  ] as const
                ).map((item) => {
                  const checked = adminResetTargets[item.key];
                  return (
                    <label
                      key={item.key}
                      className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        checked
                          ? 'border-neutral-900 bg-neutral-50'
                          : 'border-neutral-200 hover:bg-neutral-50/70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setAdminResetTargets((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }));
                          setResetError('');
                        }}
                        className="mt-0.5 w-4 h-4 accent-neutral-900 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs sm:text-sm font-bold text-neutral-900">
                          {item.title}
                        </span>
                        <span className="block text-[11px] text-neutral-500 mt-0.5">
                          {item.desc}
                        </span>
                      </span>
                    </label>
                  );
                })}

                {!dashboard?.envPasscodeActive && (
                  <label
                    className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                      adminResetTargets.ownerPassword
                        ? 'border-rose-400 bg-rose-50/60'
                        : 'border-neutral-200 hover:bg-neutral-50/70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={adminResetTargets.ownerPassword}
                      onChange={(e) => {
                        setAdminResetTargets((prev) => ({
                          ...prev,
                          ownerPassword: e.target.checked,
                        }));
                        setResetError('');
                      }}
                      className="mt-0.5 w-4 h-4 accent-rose-600 shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs sm:text-sm font-bold text-rose-950">
                        ওনার মাস্টার পাসওয়ার্ড রিসেট
                      </span>
                      <span className="block text-[11px] text-rose-800/80 mt-0.5">
                        বর্তমান পাসওয়ার্ড মুছে ফেলবে — রিসেটের পর নতুন করে পাসওয়ার্ড সেট করতে হবে।
                      </span>
                    </span>
                  </label>
                )}
              </div>

              {resetError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {resetError}
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-neutral-200">
                <label className="block text-xs font-semibold text-neutral-700">
                  {dashboard?.ownerPasswordSet
                    ? 'নিশ্চিত করতে বর্তমান ওনার পাসওয়ার্ড দিন:'
                    : 'নিশ্চিত করতে বক্সে ইংরেজিতে RESET লিখুন:'}
                </label>
                <input
                  type={dashboard?.ownerPasswordSet ? 'password' : 'text'}
                  required
                  value={resetPasswordInput}
                  onChange={(e) => setResetPasswordInput(e.target.value)}
                  placeholder={dashboard?.ownerPasswordSet ? 'ওনার পাসওয়ার্ড লিখুন' : 'RESET'}
                  className="w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-neutral-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => setAdminResetModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={resetBusy}
                  className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {resetBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>{resetBusy ? 'রিসেট হচ্ছে...' : 'নির্বাচিত অংশ রিসেট করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Popup 2: Independent Landing Page Reset */}
      {pageResetModalOpen && (
        <div
          onClick={() => !resetBusy && setPageResetModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 font-bengali"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-neutral-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900">
                    ল্যান্ডিং পেজ রিসেট
                  </h3>
                  <p className="text-xs text-neutral-500">
                    অর্ডার ও হিসাব অক্ষত থাকবে
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setPageResetModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={executeLandingPageReset} className="p-5 space-y-4">
              <div className="space-y-2.5">
                <label
                  className={`block rounded-xl border p-3.5 cursor-pointer transition-colors space-y-2 ${
                    pageResetMode === 'single-default'
                      ? 'border-neutral-900 bg-neutral-50'
                      : 'border-neutral-200 hover:bg-neutral-50/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="pageResetMode"
                      checked={pageResetMode === 'single-default'}
                      onChange={() => {
                        setPageResetMode('single-default');
                        setResetError('');
                      }}
                      className="accent-neutral-900"
                    />
                    <span className="text-xs sm:text-sm font-bold text-neutral-900">
                      নির্দিষ্ট একটি পেজ ডিফল্টে রিসেট
                    </span>
                  </div>
                  {pageResetMode === 'single-default' && (
                    <div className="pl-6">
                      <select
                        value={pageResetTargetId}
                        onChange={(e) => setPageResetTargetId(e.target.value)}
                        className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold"
                      >
                        {(dashboard?.pages ?? []).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.brandName} — {p.headline.slice(0, 32)}
                            {p.isDefault ? ' (মেইন)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </label>

                <label
                  className={`block rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    pageResetMode === 'all-default'
                      ? 'border-rose-400 bg-rose-50/70'
                      : 'border-neutral-200 hover:bg-neutral-50/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="pageResetMode"
                      checked={pageResetMode === 'all-default'}
                      onChange={() => {
                        setPageResetMode('all-default');
                        setResetError('');
                      }}
                      className="accent-rose-600"
                    />
                    <span className="text-xs sm:text-sm font-bold text-rose-950">
                      সব পেজ শুরুর ডিফল্ট ডিজাইনে ফিরিয়ে আনুন
                    </span>
                  </div>
                </label>
              </div>

              {resetError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                  {resetError}
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-neutral-200">
                <label className="block text-xs font-semibold text-neutral-700">
                  {dashboard?.ownerPasswordSet
                    ? 'নিশ্চিত করতে বর্তমান ওনার পাসওয়ার্ড দিন:'
                    : 'নিশ্চিত করতে বক্সে ইংরেজিতে RESET লিখুন:'}
                </label>
                <input
                  type={dashboard?.ownerPasswordSet ? 'password' : 'text'}
                  required
                  value={resetPasswordInput}
                  onChange={(e) => setResetPasswordInput(e.target.value)}
                  placeholder={dashboard?.ownerPasswordSet ? 'ওনার পাসওয়ার্ড লিখুন' : 'RESET'}
                  className="w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => setPageResetModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={resetBusy}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {resetBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  <span>{resetBusy ? 'রিসেট হচ্ছে...' : 'ল্যান্ডিং পেজ রিসেট করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <TransitionOverlay
        visible={
          actionBusy ||
          deleteBusy ||
          resetBusy ||
          teamSubmitting ||
          loadingDash ||
          dbBackupBusy ||
          changingPwd ||
          Boolean(pageActionBusyId)
        }
        accentColor="#111827"
      />
    </div>
  );
};

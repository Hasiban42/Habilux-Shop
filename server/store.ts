import { getStore } from '@netlify/blobs';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  createDefaultPages,
  createDefaultPlugins,
} from '../src/data/defaultStoreData';
import type {
  AdminRole,
  AdminUser,
  DatabaseSummary,
  ExtraTelegramBot,
  HighlightOffer,
  LandingPage,
  Order,
  PluginSettings,
  PublicPluginConfig,
  TrashItemType,
} from '../src/types';

export const PRIMARY_OWNER_EMAIL = 'hsaiban523@gmail.com';
export const BACKUP_OWNER_EMAIL = 'habiburrahman422421@gmail.com';
export const OWNER_EMAILS = [PRIMARY_OWNER_EMAIL, BACKUP_OWNER_EMAIL] as const;

export interface StoredAdminSession {
  expiry: number;
  role: AdminRole;
  userId?: string;
  userName: string;
  email?: string;
}

export interface StoredAdminUser extends AdminUser {
  passwordHash?: string;
  passwordPlain?: string;
}

export interface StoredTrashItem {
  id: string;
  type: TrashItemType;
  title: string;
  subtitle: string;
  deletedAt: string;
  deletedBy: string;
  payload: Order | LandingPage | StoredAdminUser;
}

export interface DatabaseState {
  ownerEmail?: string;
  sessionSecret?: string;
  adminPasswordHash: string | null;
  adminUsers?: StoredAdminUser[];
  pages: LandingPage[];
  pageHistory?: Record<string, LandingPage[]>;
  orders: Order[];
  highlightOffers?: HighlightOffer[];
  plugins: PluginSettings;
  trash?: StoredTrashItem[];
  lastSavedAt?: string;
}

interface AdminAccessVault {
  ownerEmail?: string;
  sessionSecret?: string;
  adminPasswordHash: string | null;
  adminUsers: StoredAdminUser[];
  updatedAt: string;
}

export function getOwnerEmail(_db?: Pick<DatabaseState, 'ownerEmail'>): string {
  return PRIMARY_OWNER_EMAIL;
}

export function getBackupOwnerEmail(): string {
  return BACKUP_OWNER_EMAIL;
}

export function getOwnerEmails(): string[] {
  return [...OWNER_EMAILS];
}

export function isOwnerEmail(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  return Boolean(
    normalized &&
      OWNER_EMAILS.includes(normalized as (typeof OWNER_EMAILS)[number])
  );
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT ||
      process.env.NETLIFY
  );
}

const BUNDLED_DATA_DIR = path.resolve(process.cwd(), 'data');

function resolveWritableDataDir(): string {
  const customDir = process.env.DATA_DIR?.trim();
  if (customDir) return path.resolve(customDir);
  if (isServerlessRuntime()) {
    return path.join(os.tmpdir(), 'habilux-data');
  }
  return BUNDLED_DATA_DIR;
}

const DATA_DIR = resolveWritableDataDir();
const DB_FILE = path.join(DATA_DIR, 'store.json');
const DB_BACKUP_FILE = path.join(DATA_DIR, 'store.backup.json');
const ADMIN_ACCESS_FILE = path.join(DATA_DIR, 'admin-access.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

export function createInitialState(): DatabaseState {
  const now = new Date().toISOString();
  return {
    ownerEmail: PRIMARY_OWNER_EMAIL,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    adminPasswordHash: null,
    adminUsers: [],
    trash: [],
    highlightOffers: [],
    pageHistory: {},
    pages: createDefaultPages(now),
    orders: [],
    plugins: createDefaultPlugins(),
  };
}

let seedCopied = false;

function ensureDbDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!seedCopied && DATA_DIR !== BUNDLED_DATA_DIR) {
    seedCopied = true;
    const seedFiles = ['store.json', 'store.backup.json', 'admin-access.json'];
    for (const fileName of seedFiles) {
      const src = path.join(BUNDLED_DATA_DIR, fileName);
      const dest = path.join(DATA_DIR, fileName);
      if (fs.existsSync(src) && !fs.existsSync(dest)) {
        try {
          fs.copyFileSync(src, dest);
        } catch {
          // Ignore copy failures if bundled file cannot be read
        }
      }
    }
  }
}

function writeJsonAtomic(targetFile: string, data: unknown): void {
  ensureDbDir();
  const suffix = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const tempPath = `${targetFile}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, targetFile);
}

const NETLIFY_STORE_NAME = 'habilux-store';
const BLOB_KEY_STORE = 'store';
const BLOB_KEY_VAULT = 'admin-access';
const BLOB_KEY_SESSIONS = 'sessions';

export interface PersistedSessionsState {
  active: Record<string, StoredAdminSession>;
  revoked: Record<string, number>;
}

let pendingRemoteStore: DatabaseState | null = null;
let pendingRemoteVault: AdminAccessVault | null = null;
let pendingRemoteSessions: PersistedSessionsState | null = null;

function hasNetlifyBlobsContext(): boolean {
  const g = globalThis as unknown as { netlifyBlobsContext?: unknown };
  return Boolean(process.env.NETLIFY_BLOBS_CONTEXT || g.netlifyBlobsContext);
}

function getRemoteBlobStore() {
  if (!hasNetlifyBlobsContext()) return null;
  try {
    return getStore({ name: NETLIFY_STORE_NAME, consistency: 'strong' });
  } catch {
    return null;
  }
}

export function hasPendingRemoteFlush(): boolean {
  return Boolean(
    pendingRemoteStore || pendingRemoteVault || pendingRemoteSessions
  );
}

export async function hydrateRemoteStore(): Promise<boolean> {
  const store = getRemoteBlobStore();
  if (!store) return false;

  pendingRemoteStore = null;
  pendingRemoteVault = null;
  pendingRemoteSessions = null;

  try {
    ensureDbDir();
    const [remoteStore, remoteVault, remoteSessions] = await Promise.all([
      store.get(BLOB_KEY_STORE, { type: 'json', consistency: 'strong' }).catch(() => null),
      store.get(BLOB_KEY_VAULT, { type: 'json', consistency: 'strong' }).catch(() => null),
      store.get(BLOB_KEY_SESSIONS, { type: 'json', consistency: 'strong' }).catch(() => null),
    ]);

    const parsedStore = remoteStore as DatabaseState | null;
    if (
      parsedStore &&
      typeof parsedStore === 'object' &&
      Array.isArray(parsedStore.pages) &&
      Array.isArray(parsedStore.orders) &&
      parsedStore.plugins
    ) {
      writeJsonAtomic(DB_FILE, parsedStore);
      writeJsonAtomic(DB_BACKUP_FILE, parsedStore);
    } else if (fs.existsSync(DB_FILE)) {
      const localSeed = tryReadDatabaseFile(DB_FILE);
      if (localSeed) {
        pendingRemoteStore = localSeed;
      }
    }

    const parsedVault = remoteVault as Partial<AdminAccessVault> | null;
    if (parsedVault && typeof parsedVault === 'object') {
      writeJsonAtomic(ADMIN_ACCESS_FILE, {
        ownerEmail:
          typeof parsedVault.ownerEmail === 'string'
            ? parsedVault.ownerEmail
            : PRIMARY_OWNER_EMAIL,
        sessionSecret:
          typeof parsedVault.sessionSecret === 'string'
            ? parsedVault.sessionSecret
            : undefined,
        adminPasswordHash:
          typeof parsedVault.adminPasswordHash === 'string'
            ? parsedVault.adminPasswordHash
            : null,
        adminUsers: Array.isArray(parsedVault.adminUsers)
          ? parsedVault.adminUsers
          : [],
        updatedAt:
          typeof parsedVault.updatedAt === 'string'
            ? parsedVault.updatedAt
            : new Date().toISOString(),
      });
    } else if (fs.existsSync(ADMIN_ACCESS_FILE)) {
      const localVault = loadAdminAccessVault();
      if (localVault) {
        pendingRemoteVault = localVault;
      }
    }

    let sessionsHydrated = false;
    if (
      remoteSessions &&
      typeof remoteSessions === 'object' &&
      !Array.isArray(remoteSessions)
    ) {
      writeJsonAtomic(SESSIONS_FILE, remoteSessions);
      sessionsHydrated = true;
    }

    return sessionsHydrated;
  } catch {
    return false;
  }
}

export async function flushRemoteStore(): Promise<void> {
  const storePayload = pendingRemoteStore;
  const vaultPayload = pendingRemoteVault;
  const sessionsPayload = pendingRemoteSessions;
  pendingRemoteStore = null;
  pendingRemoteVault = null;
  pendingRemoteSessions = null;

  if (!storePayload && !vaultPayload && !sessionsPayload) {
    return;
  }

  const store = getRemoteBlobStore();
  if (!store) return;

  const ops: Promise<unknown>[] = [];
  if (storePayload) {
    ops.push(store.setJSON(BLOB_KEY_STORE, storePayload));
  }
  if (vaultPayload) {
    ops.push(store.setJSON(BLOB_KEY_VAULT, vaultPayload));
  }
  if (sessionsPayload) {
    ops.push(store.setJSON(BLOB_KEY_SESSIONS, sessionsPayload));
  }
  await Promise.all(ops);
}

export function mergePluginsWithDefaults(rawPlugins?: Partial<PluginSettings>): PluginSettings {
  const defaults = createDefaultPlugins();
  if (!rawPlugins || typeof rawPlugins !== 'object') {
    return defaults;
  }
  const rawExtraBots = Array.isArray(rawPlugins.telegram?.extraBots)
    ? rawPlugins.telegram.extraBots
    : [];
  return {
    telegram: {
      ...defaults.telegram,
      ...(rawPlugins.telegram || {}),
      extraBots: rawExtraBots.map((bot, idx) => ({
        id: String(bot?.id || `tg-bot-${idx + 2}`),
        label: String(bot?.label || `অতিরিক্ত বট ${idx + 2}`).trim() || `অতিরিক্ত বট ${idx + 2}`,
        enabled: bot?.enabled !== false,
        botToken: typeof bot?.botToken === 'string' ? bot.botToken : '',
        chatId: String(bot?.chatId || '').trim(),
        notifyOnStatusChange: Boolean(bot?.notifyOnStatusChange),
      })),
    },
    whatsappApi: { ...defaults.whatsappApi, ...(rawPlugins.whatsappApi || {}) },
    duplicateGuard: { ...defaults.duplicateGuard, ...(rawPlugins.duplicateGuard || {}) },
    pixelTracking: { ...defaults.pixelTracking, ...(rawPlugins.pixelTracking || {}) },
    bdPhoneValidator: { ...defaults.bdPhoneValidator, ...(rawPlugins.bdPhoneValidator || {}) },
    whatsappConfirm: { ...defaults.whatsappConfirm, ...(rawPlugins.whatsappConfirm || {}) },
    stickyOrderBar: { ...defaults.stickyOrderBar, ...(rawPlugins.stickyOrderBar || {}) },
    orderConsolidator: { ...defaults.orderConsolidator, ...(rawPlugins.orderConsolidator || {}) },
    promoBanner: { ...defaults.promoBanner, ...(rawPlugins.promoBanner || {}) },
    couponCode: { ...defaults.couponCode, ...(rawPlugins.couponCode || {}) },
    urgencyAlerts: { ...defaults.urgencyAlerts, ...(rawPlugins.urgencyAlerts || {}) },
    googleSheetsExport: { ...defaults.googleSheetsExport, ...(rawPlugins.googleSheetsExport || {}) },
  };
}

function tryReadDatabaseFile(filePath: string): DatabaseState | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseState;
    if (!parsed || !Array.isArray(parsed.pages) || !Array.isArray(parsed.orders) || !parsed.plugins) {
      return null;
    }
    parsed.plugins = mergePluginsWithDefaults(parsed.plugins);
    if (!Array.isArray(parsed.adminUsers)) {
      parsed.adminUsers = [];
    }
    if (!Array.isArray(parsed.trash)) {
      parsed.trash = [];
    }
    if (!Array.isArray(parsed.highlightOffers)) {
      parsed.highlightOffers = [];
    }
    if (!parsed.pageHistory || typeof parsed.pageHistory !== 'object') {
      parsed.pageHistory = {};
    }
    return parsed;
  } catch {
    return null;
  }
}

function loadAdminAccessVault(): AdminAccessVault | null {
  if (!fs.existsSync(ADMIN_ACCESS_FILE)) return null;
  try {
    const raw = fs.readFileSync(ADMIN_ACCESS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AdminAccessVault>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ownerEmail: typeof parsed.ownerEmail === 'string' ? parsed.ownerEmail : PRIMARY_OWNER_EMAIL,
      sessionSecret: typeof parsed.sessionSecret === 'string' ? parsed.sessionSecret : undefined,
      adminPasswordHash: typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
      adminUsers: Array.isArray(parsed.adminUsers) ? parsed.adminUsers : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function saveAdminAccessVault(
  state: Pick<DatabaseState, 'ownerEmail' | 'sessionSecret' | 'adminPasswordHash' | 'adminUsers'>
): void {
  const vault: AdminAccessVault = {
    ownerEmail: state.ownerEmail || PRIMARY_OWNER_EMAIL,
    sessionSecret: state.sessionSecret,
    adminPasswordHash: state.adminPasswordHash ?? null,
    adminUsers: Array.isArray(state.adminUsers) ? state.adminUsers : [],
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(ADMIN_ACCESS_FILE, vault);
  pendingRemoteVault = vault;
}

export function clearAdminAccessVault(options: {
  clearUsers?: boolean;
  clearOwnerHash?: boolean;
}): void {
  const current = loadAdminAccessVault() || {
    ownerEmail: PRIMARY_OWNER_EMAIL,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    adminPasswordHash: null,
    adminUsers: [],
    updatedAt: new Date().toISOString(),
  };
  const next: AdminAccessVault = {
    ownerEmail: current.ownerEmail || PRIMARY_OWNER_EMAIL,
    sessionSecret: current.sessionSecret,
    adminPasswordHash: options.clearOwnerHash ? null : current.adminPasswordHash,
    adminUsers: options.clearUsers ? [] : current.adminUsers,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(ADMIN_ACCESS_FILE, next);
  pendingRemoteVault = next;
}

export function loadDb(): DatabaseState {
  ensureDbDir();
  const primary = tryReadDatabaseFile(DB_FILE);
  const backup = primary ? null : tryReadDatabaseFile(DB_BACKUP_FILE);
  let state = primary || backup;
  let recovered = Boolean(!primary && backup);

  if (!state) {
    state = createInitialState();
    recovered = true;
  }

  // Reconcile team access, session secret & owner credential from the dedicated vault so
  // team members and Owner login continuity are never lost on partial resets.
  const vault = loadAdminAccessVault();
  if (vault) {
    if ((!state.adminUsers || state.adminUsers.length === 0) && vault.adminUsers.length > 0) {
      state.adminUsers = vault.adminUsers;
      recovered = true;
    }
    if (!state.adminPasswordHash && vault.adminPasswordHash) {
      state.adminPasswordHash = vault.adminPasswordHash;
      recovered = true;
    }
    if (!state.sessionSecret && vault.sessionSecret) {
      state.sessionSecret = vault.sessionSecret;
      recovered = true;
    }
  } else {
    saveAdminAccessVault(state);
  }

  if (!state.sessionSecret) {
    state.sessionSecret = crypto.randomBytes(32).toString('hex');
    recovered = true;
  }
  if (state.ownerEmail !== PRIMARY_OWNER_EMAIL) {
    state.ownerEmail = PRIMARY_OWNER_EMAIL;
    recovered = true;
  }

  if (recovered) {
    saveDb(state);
  } else if (!fs.existsSync(DB_BACKUP_FILE)) {
    writeJsonAtomic(DB_BACKUP_FILE, state);
  }

  return state;
}

export function pushPageRevisionSnapshot(
  db: DatabaseState,
  page: LandingPage,
  maxPerPage = 12
): void {
  if (!db.pageHistory || typeof db.pageHistory !== 'object') {
    db.pageHistory = {};
  }
  const existingStack = Array.isArray(db.pageHistory[page.id])
    ? db.pageHistory[page.id]
    : [];
  const snapshot = JSON.parse(JSON.stringify(page)) as LandingPage;
  db.pageHistory[page.id] = [snapshot, ...existingStack].slice(0, maxPerPage);
}

export function getPageUndoCounts(db: DatabaseState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of db.pages) {
    const stack = db.pageHistory?.[p.id];
    if (Array.isArray(stack) && stack.length > 0) {
      counts[p.id] = stack.length;
    }
  }
  return counts;
}

export function saveDb(state: DatabaseState): void {
  const snapshot: DatabaseState = {
    ...state,
    adminUsers: Array.isArray(state.adminUsers) ? state.adminUsers : [],
    trash: Array.isArray(state.trash) ? state.trash : [],
    highlightOffers: Array.isArray(state.highlightOffers)
      ? state.highlightOffers
      : [],
    pageHistory:
      state.pageHistory && typeof state.pageHistory === 'object'
        ? state.pageHistory
        : {},
    lastSavedAt: new Date().toISOString(),
  };
  writeJsonAtomic(DB_FILE, snapshot);
  writeJsonAtomic(DB_BACKUP_FILE, snapshot);
  pendingRemoteStore = snapshot;
  saveAdminAccessVault(snapshot);
}

export function mutateDb<T>(mutator: (db: DatabaseState) => T): T {
  const db = loadDb();
  const result = mutator(db);
  saveDb(db);
  return result;
}

export function getDatabaseSummary(db: DatabaseState): DatabaseSummary {
  const team = db.adminUsers || [];
  return {
    pagesCount: db.pages.length,
    ordersCount: db.orders.length,
    offersCount: (db.highlightOffers || []).length,
    teamUsersCount: team.length,
    activeTeamCount: team.filter((u) => u.status === 'active').length,
    pendingTeamCount: team.filter((u) => u.status === 'pending').length,
    trashCount: (db.trash || []).length,
    pluginsCount: Object.keys(db.plugins || {}).length,
    backupActive: fs.existsSync(DB_BACKUP_FILE),
    adminVaultActive: fs.existsSync(ADMIN_ACCESS_FILE),
    lastSavedAt: db.lastSavedAt || null,
    firestoreCollectionsReady: true,
  };
}

export function buildPortableDatabaseExport(db: DatabaseState) {
  return {
    format: 'habilux-db-v1',
    exportedAt: new Date().toISOString(),
    firestoreSchema: {
      collections: [
        'systemConfig',
        'adminUsers',
        'pages',
        'pageHistory',
        'highlightOffers',
        'orders',
        'plugins',
        'trash',
      ],
      note: 'Each top-level key under collections maps 1:1 to a Firestore collection.',
    },
    collections: {
      systemConfig: {
        adminPasswordHash: db.adminPasswordHash,
        lastSavedAt: db.lastSavedAt || new Date().toISOString(),
      },
      adminUsers: db.adminUsers || [],
      pages: db.pages,
      pageHistory: db.pageHistory || {},
      highlightOffers: db.highlightOffers || [],
      orders: db.orders,
      plugins: db.plugins,
      trash: db.trash || [],
    },
  };
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function loadSessionsState(): {
  active: Map<string, StoredAdminSession>;
  revoked: Map<string, number>;
} {
  ensureDbDir();
  const active = new Map<string, StoredAdminSession>();
  const revoked = new Map<string, number>();
  if (!fs.existsSync(SESSIONS_FILE)) {
    return { active, revoked };
  }
  try {
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as
      | Partial<PersistedSessionsState>
      | Record<string, StoredAdminSession>;
    const now = Date.now();
    const rawActive =
      parsed &&
      typeof parsed === 'object' &&
      'active' in parsed &&
      parsed.active &&
      typeof parsed.active === 'object'
        ? (parsed.active as Record<string, StoredAdminSession>)
        : (parsed as Record<string, StoredAdminSession>);

    for (const [token, session] of Object.entries(rawActive || {})) {
      if (session && typeof session.expiry === 'number' && session.expiry > now) {
        active.set(token, session);
      }
    }

    const rawRevoked =
      parsed &&
      typeof parsed === 'object' &&
      'revoked' in parsed &&
      parsed.revoked &&
      typeof parsed.revoked === 'object'
        ? (parsed.revoked as Record<string, number>)
        : {};
    for (const [tokenHash, expiry] of Object.entries(rawRevoked)) {
      if (typeof expiry === 'number' && expiry > now) {
        revoked.set(tokenHash, expiry);
      }
    }
    return { active, revoked };
  } catch {
    return { active, revoked };
  }
}

export function loadSessions(): Map<string, StoredAdminSession> {
  return loadSessionsState().active;
}

export function reloadSessionsIntoMaps(
  activeTarget: Map<string, StoredAdminSession>,
  revokedTarget: Map<string, number>
): void {
  const fresh = loadSessionsState();
  activeTarget.clear();
  for (const [token, session] of fresh.active.entries()) {
    activeTarget.set(token, session);
  }
  revokedTarget.clear();
  for (const [tokenHash, expiry] of fresh.revoked.entries()) {
    revokedTarget.set(tokenHash, expiry);
  }
}

export function saveSessions(
  sessions: Map<string, StoredAdminSession>,
  revokedTokens?: Map<string, number>
): void {
  ensureDbDir();
  const now = Date.now();
  const active: Record<string, StoredAdminSession> = {};
  for (const [token, session] of sessions.entries()) {
    if (session.expiry > now) {
      active[token] = session;
    }
  }
  const revoked: Record<string, number> = {};
  if (revokedTokens) {
    for (const [tokenHash, expiry] of revokedTokens.entries()) {
      if (expiry > now) {
        revoked[tokenHash] = expiry;
      }
    }
  }
  const payload: PersistedSessionsState = { active, revoked };
  writeJsonAtomic(SESSIONS_FILE, payload);
  pendingRemoteSessions = payload;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHash] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const originalBuffer = Buffer.from(originalHash, 'hex');
  if (derived.length !== originalBuffer.length) return false;
  return crypto.timingSafeEqual(derived, originalBuffer);
}

function maskSecretPreview(secret: string): string {
  if (!secret) return '';
  if (secret.length > 8) {
    return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
  }
  return '••••••••';
}

export function sanitizePluginsForAdmin(plugins: PluginSettings): PluginSettings {
  const merged = mergePluginsWithDefaults(plugins);
  const envToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const storedToken = merged.telegram.botToken?.trim() || '';
  const effectiveToken = envToken || storedToken;
  const effectiveChatId =
    merged.telegram.chatId?.trim() || process.env.TELEGRAM_CHAT_ID?.trim() || '';

  const sanitizedExtraBots: ExtraTelegramBot[] = (merged.telegram.extraBots || []).map((bot) => {
    const rawToken = bot.botToken?.trim() || '';
    return {
      id: bot.id,
      label: bot.label,
      enabled: bot.enabled,
      botToken: undefined,
      botTokenConfigured: Boolean(rawToken),
      botTokenPreview: maskSecretPreview(rawToken),
      chatId: bot.chatId,
      notifyOnStatusChange: bot.notifyOnStatusChange,
    };
  });

  const envWaToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const storedWaToken = merged.whatsappApi.accessToken?.trim() || '';
  const effectiveWaToken = envWaToken || storedWaToken;

  const envWaKey = process.env.WHATSAPP_API_KEY?.trim() || '';
  const storedWaKey = merged.whatsappApi.apiKey?.trim() || '';
  const effectiveWaKey = envWaKey || storedWaKey;

  return {
    ...merged,
    telegram: {
      enabled:
        merged.telegram.enabled ||
        Boolean(envToken && effectiveChatId),
      botToken: undefined,
      botTokenConfigured: Boolean(effectiveToken),
      botTokenPreview: maskSecretPreview(effectiveToken),
      chatId: effectiveChatId,
      customTemplate: merged.telegram.customTemplate,
      notifyOnStatusChange: merged.telegram.notifyOnStatusChange,
      extraBots: sanitizedExtraBots,
    },
    whatsappApi: {
      ...merged.whatsappApi,
      accessToken: undefined,
      accessTokenConfigured: Boolean(effectiveWaToken),
      accessTokenPreview: maskSecretPreview(effectiveWaToken),
      apiKey: undefined,
      apiKeyConfigured: Boolean(effectiveWaKey),
      apiKeyPreview: maskSecretPreview(effectiveWaKey),
    },
  };
}

export function sanitizePluginsForPublic(
  plugins: PluginSettings
): PublicPluginConfig {
  const merged = mergePluginsWithDefaults(plugins);
  return {
    duplicateGuardEnabled: merged.duplicateGuard.enabled,
    pixelTracking: merged.pixelTracking,
    bdPhoneValidator: merged.bdPhoneValidator,
    whatsappConfirm: {
      enabled: merged.whatsappConfirm.enabled,
      redirectAfterOrder: merged.whatsappConfirm.redirectAfterOrder,
    },
    stickyOrderBar: merged.stickyOrderBar,
    promoBanner: merged.promoBanner,
    couponCode: {
      enabled: merged.couponCode.enabled,
      code: merged.couponCode.code,
      discountType: merged.couponCode.discountType,
      discountValue: merged.couponCode.discountValue,
      minOrderAmount: merged.couponCode.minOrderAmount,
      helperText: merged.couponCode.helperText,
    },
    urgencyAlerts: merged.urgencyAlerts,
  };
}

export function formatTelegramMessage(
  template: string,
  order: Order,
  extra?: { sku?: string; remainingStock?: number }
): string {
  const addonItems = Array.isArray(order.addonItems) ? order.addonItems : [];
  const addonOfferTotal = addonItems.reduce(
    (sum, item) => sum + Math.max(0, Number(item.offerPrice) || 0) * Math.max(1, Number(item.quantity) || 1),
    0
  );
  const subtotal = order.unitOfferPrice * order.quantity + addonOfferTotal;
  const addonSummary =
    addonItems.length > 0
      ? ` + ${addonItems
          .map((a) => `${a.title} (${a.offerPrice}৳)`)
          .join(' + ')}`
      : '';
  const orderDate = new Date(order.createdAt).toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return template
    .replaceAll('{orderId}', order.id)
    .replaceAll('{orderDate}', orderDate)
    .replaceAll('{brandName}', order.brandName)
    .replaceAll('{product}', `${order.variantName}${addonSummary}`)
    .replaceAll('{sku}', extra?.sku || order.variantId)
    .replaceAll('{quantity}', String(order.quantity))
    .replaceAll('{unitPrice}', String(order.unitOfferPrice))
    .replaceAll('{subtotal}', String(subtotal))
    .replaceAll('{discount}', String(order.discountTotal))
    .replaceAll('{total}', String(order.grandTotal))
    .replaceAll(
      '{remainingStock}',
      extra?.remainingStock !== undefined ? String(extra.remainingStock) : 'N/A'
    )
    .replaceAll(
      '{paymentMethod}',
      order.paymentMethod === 'bkash'
        ? `bKash${order.bkashTrxId ? ` (${order.bkashTrxId})` : ''}`
        : 'Cash on Delivery'
    )
    .replaceAll('{customerName}', order.customerName)
    .replaceAll('{phone}', order.customerPhone)
    .replaceAll('{address}', `${order.streetAddress}, ${order.countryRegion}`)
    .replaceAll('{shipping}', `${order.shippingLabel} ${order.shippingFee}৳`);
}

async function sendSingleTelegramChat(
  token: string,
  chatId: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      disable_web_page_preview: true,
    }),
  });
  const data = (await response.json()) as {
    ok?: boolean;
    description?: string;
  };

  if (response.ok && data.ok) {
    return { ok: true };
  }

  // Fallback to plain text if Telegram Markdown v1 fails on customer-supplied symbols (_, *, [, etc.)
  const desc = data.description || '';
  if (
    response.status === 400 &&
    /parse entities|find end of the entity|can't parse/i.test(desc)
  ) {
    const plainText = text.replace(/[*`]/g, '');
    const retryRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: plainText,
        disable_web_page_preview: true,
      }),
    });
    const retryData = (await retryRes.json()) as {
      ok?: boolean;
      description?: string;
    };
    if (retryRes.ok && retryData.ok) {
      return { ok: true };
    }
    return {
      ok: false,
      error: retryData.description || `Telegram API returned HTTP ${retryRes.status}`,
    };
  }

  return {
    ok: false,
    error: desc || `Telegram API returned HTTP ${response.status}`,
  };
}

export async function sendTestTelegramBot(
  token: string,
  rawChatId: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const chatIds = rawChatId
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  if (!token.trim() || chatIds.length === 0) {
    return {
      ok: false,
      error: 'Telegram Bot Token এবং Chat ID উভয়ই দিতে হবে।',
    };
  }
  try {
    const results = await Promise.all(
      chatIds.map((id) => sendSingleTelegramChat(token.trim(), id, text))
    );
    const failed = results.find((r) => !r.ok);
    if (failed && results.every((r) => !r.ok)) {
      return { ok: false, error: failed.error };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error sending Telegram message',
    };
  }
}

export async function dispatchTelegramNotification(
  plugins: PluginSettings,
  text: string,
  options?: { isStatusChange?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const merged = mergePluginsWithDefaults(plugins);
  const targets: Array<{ token: string; chatId: string }> = [];

  const primaryToken =
    process.env.TELEGRAM_BOT_TOKEN?.trim() ||
    merged.telegram.botToken?.trim() ||
    '';
  const primaryRawChatIds =
    merged.telegram.chatId?.trim() ||
    process.env.TELEGRAM_CHAT_ID?.trim() ||
    '';
  const includePrimary = !options?.isStatusChange || merged.telegram.notifyOnStatusChange;
  if (includePrimary && primaryToken && primaryRawChatIds) {
    for (const id of primaryRawChatIds.split(',').map((s) => s.trim()).filter(Boolean)) {
      targets.push({ token: primaryToken, chatId: id });
    }
  }

  for (const bot of merged.telegram.extraBots || []) {
    if (!bot.enabled) continue;
    if (options?.isStatusChange && !bot.notifyOnStatusChange) continue;
    const tok = bot.botToken?.trim() || '';
    const cids = bot.chatId?.trim() || '';
    if (!tok || !cids) continue;
    for (const id of cids.split(',').map((s) => s.trim()).filter(Boolean)) {
      targets.push({ token: tok, chatId: id });
    }
  }

  if (targets.length === 0) {
    return {
      ok: false,
      error: 'Telegram Bot Token and Chat ID must both be configured.',
    };
  }

  try {
    const results = await Promise.all(
      targets.map((t) => sendSingleTelegramChat(t.token, t.chatId, text))
    );
    const failed = results.find((r) => !r.ok);
    if (failed && results.every((r) => !r.ok)) {
      return { ok: false, error: failed.error };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error sending Telegram message',
    };
  }
}

export function isSafeExternalWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host === '0.0.0.0'
    ) {
      return false;
    }
    const m172 = /^172\.(\d+)\./.exec(host);
    if (m172) {
      const oct = Number(m172[1]);
      if (oct >= 16 && oct <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function formatIntlWhatsappPhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('01') && digits.length === 11) {
    return `88${digits}`;
  }
  return digits;
}

async function sendSingleWhatsappMessage(
  plugins: PluginSettings,
  recipientPhone: string,
  text: string,
  metadata?: { order?: Order; event?: string }
): Promise<{ ok: boolean; error?: string }> {
  const wa = mergePluginsWithDefaults(plugins).whatsappApi;
  const intlPhone = formatIntlWhatsappPhone(recipientPhone);
  if (!intlPhone || intlPhone.length < 10) {
    return { ok: false, error: 'সঠিক হোয়াটসঅ্যাপ নাম্বার পাওয়া যায়নি।' };
  }

  if (wa.provider === 'callmebot') {
    const apiKey =
      process.env.WHATSAPP_API_KEY?.trim() || wa.apiKey?.trim() || '';
    if (!apiKey) {
      return { ok: false, error: 'CallMeBot API Key সেট করা নেই।' };
    }
    const endpoint = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
      intlPhone
    )}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, { method: 'GET' });
    const bodyText = await response.text();
    if (!response.ok || /error|invalid|not registered/i.test(bodyText)) {
      return {
        ok: false,
        error: bodyText.slice(0, 180) || `CallMeBot HTTP ${response.status}`,
      };
    }
    return { ok: true };
  }

  if (wa.provider === 'cloud-api') {
    const phoneNumberId = wa.phoneNumberId?.trim() || '';
    const accessToken =
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() || wa.accessToken?.trim() || '';
    if (!phoneNumberId || !accessToken) {
      return {
        ok: false,
        error: 'Meta WhatsApp Cloud API Phone Number ID এবং Access Token প্রয়োজন।',
      };
    }
    const endpoint = `https://graph.facebook.com/v20.0/${encodeURIComponent(
      phoneNumberId
    )}/messages`;
    const templateName = wa.templateName?.trim();
    const payload = templateName
      ? {
          messaging_product: 'whatsapp',
          to: intlPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: wa.templateLanguage?.trim() || 'en' },
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: intlPhone,
          type: 'text',
          text: {
            preview_url: false,
            body: text,
          },
        };
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as {
      error?: { message?: string };
      messages?: Array<{ id?: string }>;
    };
    if (!response.ok || data.error) {
      return {
        ok: false,
        error: data.error?.message || `Meta Cloud API HTTP ${response.status}`,
      };
    }
    return { ok: true };
  }

  // Custom Gateway / Webhook provider
  const webhookUrl = wa.webhookUrl?.trim() || '';
  if (!isSafeExternalWebhookUrl(webhookUrl)) {
    return {
      ok: false,
      error: 'সঠিক ও নিরাপদ Custom WhatsApp Webhook URL দিন (https://...)।',
    };
  }
  const apiKey =
    process.env.WHATSAPP_API_KEY?.trim() || wa.apiKey?.trim() || '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['x-api-key'] = apiKey;
  }
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event: metadata?.event || 'whatsapp_notification',
      recipientPhone: intlPhone,
      message: text,
      order: metadata?.order || null,
      sentAt: new Date().toISOString(),
    }),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    return {
      ok: false,
      error: errText.slice(0, 180) || `Webhook HTTP ${response.status}`,
    };
  }
  return { ok: true };
}

export async function dispatchWhatsappNotification(
  plugins: PluginSettings,
  text: string,
  options?: {
    recipients?: string[];
    order?: Order;
    event?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  const wa = mergePluginsWithDefaults(plugins).whatsappApi;
  const targets =
    options?.recipients && options.recipients.length > 0
      ? options.recipients
      : wa.adminPhone
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);

  if (targets.length === 0) {
    return {
      ok: false,
      error: 'হোয়াটসঅ্যাপ রিসিভার নাম্বার কনফিগার করা নেই।',
    };
  }

  try {
    const results = await Promise.all(
      targets.map((phone) =>
        sendSingleWhatsappMessage(plugins, phone, text, {
          order: options?.order,
          event: options?.event,
        })
      )
    );
    const failed = results.find((r) => !r.ok);
    if (failed && results.every((r) => !r.ok)) {
      return { ok: false, error: failed.error };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error sending WhatsApp notification',
    };
  }
}

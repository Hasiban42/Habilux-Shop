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
  HighlightOffer,
  LandingPage,
  Order,
  PluginSettings,
  PublicPluginConfig,
  TrashItemType,
} from '../src/types';

export interface StoredAdminSession {
  expiry: number;
  role: AdminRole;
  userId?: string;
  userName: string;
  email?: string;
}

export interface StoredAdminUser extends AdminUser {
  passwordHash: string;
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
  adminPasswordHash: string | null;
  adminUsers: StoredAdminUser[];
  updatedAt: string;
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

function tryReadDatabaseFile(filePath: string): DatabaseState | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseState;
    if (!parsed || !Array.isArray(parsed.pages) || !Array.isArray(parsed.orders) || !parsed.plugins) {
      return null;
    }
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
      adminPasswordHash: typeof parsed.adminPasswordHash === 'string' ? parsed.adminPasswordHash : null,
      adminUsers: Array.isArray(parsed.adminUsers) ? parsed.adminUsers : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function saveAdminAccessVault(state: Pick<DatabaseState, 'adminPasswordHash' | 'adminUsers'>): void {
  const vault: AdminAccessVault = {
    adminPasswordHash: state.adminPasswordHash ?? null,
    adminUsers: Array.isArray(state.adminUsers) ? state.adminUsers : [],
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(ADMIN_ACCESS_FILE, vault);
}

export function clearAdminAccessVault(options: {
  clearUsers?: boolean;
  clearOwnerHash?: boolean;
}): void {
  const current = loadAdminAccessVault() || {
    adminPasswordHash: null,
    adminUsers: [],
    updatedAt: new Date().toISOString(),
  };
  const next: AdminAccessVault = {
    adminPasswordHash: options.clearOwnerHash ? null : current.adminPasswordHash,
    adminUsers: options.clearUsers ? [] : current.adminUsers,
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(ADMIN_ACCESS_FILE, next);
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

  // Reconcile team access & owner credential from the dedicated vault so
  // team members (Admin / Co-Admin / Order Manager) are never lost on partial resets.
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
  } else {
    saveAdminAccessVault(state);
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

export function loadSessions(): Map<string, StoredAdminSession> {
  ensureDbDir();
  if (!fs.existsSync(SESSIONS_FILE)) {
    return new Map();
  }
  try {
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, StoredAdminSession>;
    const now = Date.now();
    const map = new Map<string, StoredAdminSession>();
    for (const [token, session] of Object.entries(parsed)) {
      if (session && typeof session.expiry === 'number' && session.expiry > now) {
        map.set(token, session);
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

export function saveSessions(sessions: Map<string, StoredAdminSession>): void {
  ensureDbDir();
  const now = Date.now();
  const obj: Record<string, StoredAdminSession> = {};
  for (const [token, session] of sessions.entries()) {
    if (session.expiry > now) {
      obj[token] = session;
    }
  }
  writeJsonAtomic(SESSIONS_FILE, obj);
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

export function sanitizePluginsForAdmin(plugins: PluginSettings): PluginSettings {
  const envToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const storedToken = plugins.telegram.botToken?.trim() || '';
  const effectiveToken = envToken || storedToken;
  const effectiveChatId =
    plugins.telegram.chatId?.trim() || process.env.TELEGRAM_CHAT_ID?.trim() || '';
  const preview =
    effectiveToken.length > 8
      ? `${effectiveToken.slice(0, 4)}••••${effectiveToken.slice(-4)}`
      : effectiveToken
        ? '••••••••'
        : '';

  return {
    ...plugins,
    telegram: {
      enabled:
        plugins.telegram.enabled ||
        Boolean(envToken && effectiveChatId),
      botTokenConfigured: Boolean(effectiveToken),
      botTokenPreview: preview,
      chatId: effectiveChatId,
      customTemplate: plugins.telegram.customTemplate,
      notifyOnStatusChange: plugins.telegram.notifyOnStatusChange,
    },
  };
}

export function sanitizePluginsForPublic(
  plugins: PluginSettings
): PublicPluginConfig {
  return {
    duplicateGuardEnabled: plugins.duplicateGuard.enabled,
    pixelTracking: plugins.pixelTracking,
    bdPhoneValidator: plugins.bdPhoneValidator,
    whatsappConfirm: {
      enabled: plugins.whatsappConfirm.enabled,
      redirectAfterOrder: plugins.whatsappConfirm.redirectAfterOrder,
    },
    stickyOrderBar: plugins.stickyOrderBar,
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

export async function dispatchTelegramNotification(
  plugins: PluginSettings,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  const token =
    process.env.TELEGRAM_BOT_TOKEN?.trim() ||
    plugins.telegram.botToken?.trim() ||
    '';
  const rawChatIds =
    plugins.telegram.chatId?.trim() ||
    process.env.TELEGRAM_CHAT_ID?.trim() ||
    '';

  const chatIds = rawChatIds
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (!token || chatIds.length === 0) {
    return {
      ok: false,
      error: 'Telegram Bot Token and Chat ID must both be configured.',
    };
  }

  try {
    const results = await Promise.all(
      chatIds.map((id) => sendSingleTelegramChat(token, id, text))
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

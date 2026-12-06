import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildPortableDatabaseExport,
  clearAdminAccessVault,
  createInitialState,
  dispatchTelegramNotification,
  dispatchWhatsappNotification,
  flushRemoteStore,
  formatTelegramMessage,
  getBackupOwnerEmail,
  getDatabaseSummary,
  getOwnerEmail,
  getOwnerEmails,
  getPageUndoCounts,
  hashPassword,
  hashSessionToken,
  hasPendingRemoteFlush,
  hydrateRemoteStore,
  isOwnerEmail,
  isSafeExternalWebhookUrl,
  isServerlessRuntime,
  loadDb,
  loadSessionsState,
  mergePluginsWithDefaults,
  mutateDb,
  pushPageRevisionSnapshot,
  reloadSessionsIntoMaps,
  sanitizePluginsForAdmin,
  sanitizePluginsForPublic,
  saveDb,
  saveSessions,
  sendTestTelegramBot,
  type StoredAdminSession,
  type StoredAdminUser,
  type StoredTrashItem,
  verifyPassword,
} from './store';
import firebaseConfig from '../firebase-applet-config.json';
import {
  getDefaultAvatarForReviewer,
  inferGenderFromName,
  UNIVERSAL_REVIEW_PRESETS,
} from '../src/data/reviewPresets';
import type {
  AdminRole,
  AdminUser,
  BillingLanguage,
  BrandDisplayMode,
  ButtonAnimationType,
  HeadlineHighlightStyle,
  HighlightOffer,
  HighlightOfferPlacement,
  LandingPage,
  LayoutVariant,
  Order,
  OrderBumpAddon,
  OrderStatus,
  PageReview,
  PluginSettings,
  ThemeId,
  TrashItem,
  TrashItemType,
} from '../src/types';

const BUNDLED_UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads');
const UPLOADS_DIR = isServerlessRuntime()
  ? path.join(os.tmpdir(), 'habilux-uploads')
  : BUNDLED_UPLOADS_DIR;
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

type AdminSession = StoredAdminSession;

const initialSessionsState = loadSessionsState();
const activeSessions = initialSessionsState.active;
const revokedTokens = initialSessionsState.revoked;

function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGoogleFirebaseCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Failed to fetch Google authentication certificates.');
  }
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 1800_000;
  const certs = (await response.json()) as Record<string, string>;
  cachedGoogleCerts = { certs, expiresAt: now + ttlMs };
  return certs;
}

async function verifyFirebaseGoogleIdToken(
  idToken: string
): Promise<{ email: string; name: string } | null> {
  const token = String(idToken || '').trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8')
    ) as { alg?: string; kid?: string };
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      aud?: string;
      iss?: string;
      sub?: string;
      iat?: number;
      exp?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;

    const projectId =
      process.env.FIREBASE_PROJECT_ID?.trim() || firebaseConfig.projectId;
    if (!projectId) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300 ||
      payload.email_verified !== true ||
      typeof payload.email !== 'string'
    ) {
      return null;
    }

    const certs = await getGoogleFirebaseCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    const sigBuffer = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(cert, sigBuffer)) {
      return null;
    }

    const email = payload.email.trim().toLowerCase();
    if (!email || !email.includes('@')) return null;
    return {
      email,
      name: String(payload.name || '').trim(),
    };
  } catch {
    return null;
  }
}

function getSessionSigningSecret(): string {
  const db = loadDb();
  const seed =
    process.env.SESSION_SECRET?.trim() ||
    db.sessionSecret ||
    process.env.ADMIN_PASSCODE?.trim() ||
    'habilux-studio-default-session-secret';
  return crypto.createHash('sha256').update(seed).digest('hex');
}

function signSessionToken(session: AdminSession): string {
  const payload = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function isMemberAccessExpired(member: StoredAdminUser): boolean {
  if (!member.accessExpiresAt) return false;
  const expiresMs = Date.parse(member.accessExpiresAt);
  if (!Number.isFinite(expiresMs)) return false;
  return Date.now() > expiresMs;
}

function computeAccessExpiryIso(rawMinutes: unknown): string | null {
  if (rawMinutes === null || rawMinutes === undefined || rawMinutes === '' || rawMinutes === 0) {
    return null;
  }
  const mins = Number(rawMinutes);
  if (!Number.isFinite(mins) || mins <= 0) return null;
  const clampedMins = Math.min(525600, Math.max(1, Math.round(mins)));
  return new Date(Date.now() + clampedMins * 60_000).toISOString();
}

function verifySignedSessionToken(token: string): AdminSession | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadPart = token.slice(0, dotIdx);
  const sigPart = token.slice(dotIdx + 1);
  if (!payloadPart || !sigPart) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningSecret())
    .update(payloadPart)
    .digest('base64url');

  const a = Buffer.from(sigPart, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadPart, 'base64url').toString('utf8')
    ) as AdminSession;
    if (!parsed || typeof parsed.expiry !== 'number' || Date.now() > parsed.expiry) {
      return null;
    }
    const db = loadDb();
    if (parsed.userId) {
      const member = (db.adminUsers || []).find((u) => u.id === parsed.userId);
      if (
        !member ||
        member.status !== 'active' ||
        member.role !== parsed.role ||
        isMemberAccessExpired(member)
      ) {
        return null;
      }
    } else if (parsed.role === 'owner') {
      if (parsed.email && !isOwnerEmail(parsed.email)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function revokeSingleToken(token: string, expiryMs?: number) {
  const existing = activeSessions.get(token);
  activeSessions.delete(token);
  const exp = Math.max(
    Date.now() + 60_000,
    expiryMs ?? existing?.expiry ?? Date.now() + SESSION_TTL_MS
  );
  revokedTokens.set(hashSessionToken(token), exp);
  saveSessions(activeSessions, revokedTokens);
}

function createSessionToken(
  session: Omit<AdminSession, 'expiry'>,
  accessExpiresAt?: string | null
): string {
  const defaultExp = Date.now() + SESSION_TTL_MS;
  const capExp = accessExpiresAt ? Date.parse(accessExpiresAt) : Number.NaN;
  const expiry =
    Number.isFinite(capExp) && capExp > Date.now()
      ? Math.min(defaultExp, capExp)
      : defaultExp;
  const fullSession: AdminSession = {
    ...session,
    expiry,
  };
  const token = signSessionToken(fullSession);
  activeSessions.set(token, fullSession);
  saveSessions(activeSessions, revokedTokens);
  return token;
}

function getValidSession(token: string | undefined): AdminSession | null {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const revokedUntil = revokedTokens.get(tokenHash);
  if (typeof revokedUntil === 'number') {
    if (revokedUntil > Date.now()) {
      return null;
    }
    revokedTokens.delete(tokenHash);
  }
  const cached = activeSessions.get(token);
  if (cached) {
    if (Date.now() > cached.expiry) {
      activeSessions.delete(token);
      saveSessions(activeSessions, revokedTokens);
      return null;
    }
    if (cached.userId) {
      const db = loadDb();
      const member = (db.adminUsers || []).find((u) => u.id === cached.userId);
      if (
        !member ||
        member.status !== 'active' ||
        member.role !== cached.role ||
        isMemberAccessExpired(member)
      ) {
        activeSessions.delete(token);
        revokedTokens.set(tokenHash, cached.expiry);
        saveSessions(activeSessions, revokedTokens);
        return null;
      }
    } else if (
      cached.role === 'owner' &&
      cached.email &&
      !isOwnerEmail(cached.email)
    ) {
      activeSessions.delete(token);
      revokedTokens.set(tokenHash, cached.expiry);
      saveSessions(activeSessions, revokedTokens);
      return null;
    }
    return cached;
  }
  const verified = verifySignedSessionToken(token);
  if (verified) {
    activeSessions.set(token, verified);
    return verified;
  }
  return null;
}

function revokeUserSessions(userId: string) {
  let changed = false;
  for (const [token, session] of activeSessions.entries()) {
    if (session.userId === userId) {
      activeSessions.delete(token);
      revokedTokens.set(hashSessionToken(token), session.expiry);
      changed = true;
    }
  }
  if (changed) saveSessions(activeSessions, revokedTokens);
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

interface AuthenticatedRequest extends Request {
  adminSession?: AdminSession;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = getValidSession(extractBearerToken(req));
  if (!session) {
    res.status(401).json({ error: 'Unauthorized. Please sign in to the admin panel.' });
    return;
  }
  req.adminSession = session;
  next();
}

function requirePageEditor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const role = req.adminSession?.role;
  if (role !== 'owner' && role !== 'admin' && role !== 'co-admin') {
    res.status(403).json({ error: 'Only Owner, Admin, or Co-Admin can modify landing pages.' });
    return;
  }
  next();
}

function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.adminSession?.role !== 'owner') {
    res.status(403).json({ error: 'Only the primary Store Owner can perform this action.' });
    return;
  }
  next();
}

function toPublicAdminUser(user: StoredAdminUser): AdminUser {
  const { passwordHash, ...rest } = user;
  const now = Date.now();
  const lastActive = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
  const isOnline = Boolean(user.lastActiveAt && (now - lastActive < 90_000));
  const activeMinutesToday = user.activeMinutesToday || 0;
  return {
    ...rest,
    passwordPlain: user.passwordPlain || undefined,
    authType: passwordHash ? 'both' : 'gmail',
    isOnline,
    activeMinutesToday,
  };
}

function canAccessTrashType(role: AdminRole, type: TrashItemType): boolean {
  if (role === 'owner') return true;
  if (role === 'admin' || role === 'co-admin') return type === 'order' || type === 'page';
  return type === 'order';
}

function sanitizeTrashItemForClient(item: StoredTrashItem): TrashItem {
  if (item.type === 'team-user') {
    return {
      ...item,
      payload: toPublicAdminUser(item.payload as StoredAdminUser),
    };
  }
  return item as TrashItem;
}

function pushToTrash(
  db: ReturnType<typeof loadDb>,
  item: StoredTrashItem
): StoredTrashItem {
  const list = Array.isArray(db.trash) ? db.trash : [];
  db.trash = [item, ...list].slice(0, 100);
  return item;
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function sanitizeOptionalHexColor(raw: unknown): string {
  const s = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : '';
}

function sanitizeThemeId(raw: unknown, fallback: ThemeId = 'flame-funnel'): ThemeId {
  const valid: ThemeId[] = [
    'flame-funnel',
    'emerald-trust',
    'obsidian-luxury',
    'cobalt-direct',
    'crimson-flash',
    'minimal-nordic',
  ];
  return valid.includes(raw as ThemeId) ? (raw as ThemeId) : fallback;
}

function sanitizeLayoutVariant(raw: unknown): LayoutVariant | undefined {
  const valid: LayoutVariant[] = [
    'classic-center',
    'split-left',
    'split-right',
    'editorial-minimal',
  ];
  return valid.includes(raw as LayoutVariant) ? (raw as LayoutVariant) : undefined;
}

function sanitizeHighlightStyle(raw: unknown): HeadlineHighlightStyle {
  const valid: HeadlineHighlightStyle[] = ['color', 'badge', 'underline', 'gradient'];
  return valid.includes(raw as HeadlineHighlightStyle)
    ? (raw as HeadlineHighlightStyle)
    : 'color';
}

function sanitizeButtonAnimation(raw: unknown): ButtonAnimationType {
  const valid: ButtonAnimationType[] = [
    'sway',
    'tap-press',
    'heartbeat',
    'ripple-ring',
    'shimmer',
    'pulse-glow',
    'bounce',
    'none',
  ];
  return valid.includes(raw as ButtonAnimationType)
    ? (raw as ButtonAnimationType)
    : 'sway';
}

function sanitizeGlowIntensity(raw: unknown): 'soft' | 'strong' | 'none' {
  return raw === 'soft' || raw === 'none' || raw === 'strong' ? raw : 'strong';
}

function sanitizeBrandDisplayMode(raw: unknown): BrandDisplayMode {
  return raw === 'watermark' || raw === 'minimal' || raw === 'hidden'
    ? raw
    : 'watermark';
}

function sanitizeBillingLanguage(raw: unknown): BillingLanguage {
  return raw === 'bn' || raw === 'en' || raw === 'both' || raw === 'custom'
    ? raw
    : 'both';
}

function sanitizeConfirmButtonShape(
  raw: unknown
): 'rounded-rect' | 'soft-box' | 'pill' {
  return raw === 'rounded-rect' || raw === 'soft-box' || raw === 'pill'
    ? raw
    : 'rounded-rect';
}

function sanitizeCountdownLanguage(raw: unknown): 'bn' | 'en' {
  return raw === 'en' ? 'en' : 'bn';
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  return digits;
}

function slugify(text: string): string {
  const cleaned = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return cleaned || `product-${Date.now().toString(36)}`;
}

function sanitizeImageUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed.length <= 6 * 1024 * 1024 ? trimmed : '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeHighlightOfferPlacement(raw: unknown): HighlightOfferPlacement {
  const valid: HighlightOfferPlacement[] = [
    'above-order-summary',
    'below-variants',
    'before-confirm-btn',
    'below-offer-box',
  ];
  return valid.includes(raw as HighlightOfferPlacement)
    ? (raw as HighlightOfferPlacement)
    : 'above-order-summary';
}

function getActiveHighlightOffersForPage(
  db: ReturnType<typeof loadDb>,
  pageId: string
): HighlightOffer[] {
  const offers = Array.isArray(db.highlightOffers) ? db.highlightOffers : [];
  return offers.filter(
    (offer) =>
      Boolean(offer.enabled) &&
      (offer.targetMode === 'all' ||
        (Array.isArray(offer.targetPageIds) &&
          offer.targetPageIds.includes(pageId)))
  );
}

function buildSanitizedHighlightOffer(
  input: Partial<HighlightOffer>,
  existing?: HighlightOffer
): { ok: true; offer: HighlightOffer } | { ok: false; error: string } {
  const title = String(input.title ?? existing?.title ?? '').trim();
  if (title.length < 2) {
    return { ok: false, error: 'হাইলাইট অফার প্রোডাক্টের নাম লিখুন।' };
  }
  const regularPrice = Math.max(
    0,
    Math.round(Number(input.regularPrice ?? existing?.regularPrice ?? 0) || 0)
  );
  const offerPrice = Math.max(
    0,
    Math.round(Number(input.offerPrice ?? existing?.offerPrice ?? 0) || 0)
  );
  if (offerPrice <= 0) {
    return { ok: false, error: 'সঠিক অফার মূল্য দিন।' };
  }
  const now = new Date().toISOString();
  const targetMode =
    (input.targetMode ?? existing?.targetMode) === 'selected' ? 'selected' : 'all';
  const rawTargetIds = Array.isArray(input.targetPageIds)
    ? input.targetPageIds
    : existing?.targetPageIds || [];
  const targetPageIds = Array.from(
    new Set(rawTargetIds.map((id) => String(id).trim()).filter(Boolean))
  );

  return {
    ok: true,
    offer: {
      id: existing?.id || `offer-${crypto.randomBytes(4).toString('hex')}`,
      enabled: input.enabled ?? existing?.enabled ?? true,
      badgeText:
        String(
          input.badgeText ?? existing?.badgeText ?? '🎁 বিশেষ অফার · শুধু এই অর্ডারে'
        ).trim() || '🎁 বিশেষ অফার · শুধু এই অর্ডারে',
      title: title.slice(0, 140),
      image:
        sanitizeImageUrl(String(input.image ?? existing?.image ?? '')) ||
        '/src/assets/images/anchor_clock_black_1795409090018.jpg',
      regularPrice: Math.max(regularPrice, offerPrice),
      offerPrice,
      promptText:
        String(
          input.promptText ?? existing?.promptText ?? 'এর সাথে এটিও নেবেন?'
        ).trim() || 'এর সাথে এটিও নেবেন?',
      buttonText:
        String(
          input.buttonText ?? existing?.buttonText ?? 'হ্যাঁ, এটিও নেব'
        ).trim() || 'হ্যাঁ, এটিও নেব',
      selectedButtonText:
        String(
          input.selectedButtonText ??
            existing?.selectedButtonText ??
            'যোগ করা হয়েছে'
        ).trim() || 'যোগ করা হয়েছে',
      confirmationNote: String(
        input.confirmationNote ?? existing?.confirmationNote ?? ''
      )
        .trim()
        .slice(0, 260),
      placement: sanitizeHighlightOfferPlacement(
        input.placement ?? existing?.placement
      ),
      targetMode,
      targetPageIds,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    },
  };
}

function sanitizeReviewsList(
  reviews: unknown,
  fallbackToDefaults = false
): PageReview[] {
  const source =
    Array.isArray(reviews) && reviews.length > 0
      ? reviews
      : fallbackToDefaults
        ? UNIVERSAL_REVIEW_PRESETS.slice(0, 4)
        : [];

  return source
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((rev, idx) => {
      const name = String(rev.name || 'সম্মানিত ক্রেতা').trim();
      const gender =
        rev.gender === 'female' || rev.gender === 'male'
          ? rev.gender
          : inferGenderFromName(name);
      const rawAvatar = typeof rev.avatarUrl === 'string' ? sanitizeImageUrl(rev.avatarUrl) : '';
      return {
        name,
        location: String(rev.location || 'বাংলাদেশ').trim(),
        rating: Math.min(5, Math.max(1, Math.round(Number(rev.rating) || 5))),
        comment: String(rev.comment || '').trim(),
        gender,
        avatarUrl: rawAvatar || getDefaultAvatarForReviewer(name, idx, gender),
      };
    });
}

export function createApp() {
  ensureUploadsDir();
  const app = express();

  // Normalize Netlify Functions base prefix so /api/* and /uploads/* always route consistently
  app.use((req, _res, next) => {
    const fnPrefix = '/.netlify/functions/api';
    if (req.url.startsWith(fnPrefix)) {
      const rest = req.url.slice(fnPrefix.length) || '/';
      req.url =
        rest.startsWith('/api/') ||
        rest === '/api' ||
        rest.startsWith('/api?') ||
        rest.startsWith('/uploads/')
          ? rest
          : `/api${rest.startsWith('/') ? rest : `/${rest}`}`;
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));
  app.use('/api', async (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    try {
      const sessionsHydrated = await hydrateRemoteStore();
      if (sessionsHydrated) {
        reloadSessionsIntoMaps(activeSessions, revokedTokens);
      }

      const origJson = res.json.bind(res);
      res.json = ((body?: unknown) => {
        if (hasPendingRemoteFlush()) {
          flushRemoteStore()
            .catch((err) => {
              console.error('Failed to flush remote store:', err);
            })
            .finally(() => {
              origJson(body);
            });
          return res;
        }
        return origJson(body);
      }) as Response['json'];

      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/uploads', express.static(UPLOADS_DIR));
  if (BUNDLED_UPLOADS_DIR !== UPLOADS_DIR && fs.existsSync(BUNDLED_UPLOADS_DIR)) {
    app.use('/uploads', express.static(BUNDLED_UPLOADS_DIR));
  }

  // Public: Default Landing Page
  app.get('/api/public/landing', (_req, res) => {
    const result = mutateDb((db) => {
      const activePages = db.pages.filter((p) => p.status === 'active');
      const page =
        activePages.find((p) => p.isDefault) || activePages[0] || db.pages[0] || null;
      if (!page) return null;
      page.viewsCount = (page.viewsCount || 0) + 1;
      return {
        page,
        plugins: sanitizePluginsForPublic(db.plugins),
        highlightOffers: getActiveHighlightOffersForPage(db, page.id),
      };
    });
    if (!result) {
      res.status(404).json({ error: 'No landing page available.' });
      return;
    }
    res.json(result);
  });

  // Public: Specific Landing Page by Slug
  app.get('/api/public/landing/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const result = mutateDb((db) => {
      const page = db.pages.find(
        (p) => p.slug.toLowerCase() === slug && p.status === 'active'
      );
      if (!page) return null;
      page.viewsCount = (page.viewsCount || 0) + 1;
      return {
        page,
        plugins: sanitizePluginsForPublic(db.plugins),
        highlightOffers: getActiveHighlightOffersForPage(db, page.id),
      };
    });
    if (!result) {
      res.status(404).json({ error: 'Landing page not found or inactive.' });
      return;
    }
    res.json(result);
  });

  // Public: Submit Customer Order
  app.post('/api/orders', async (req, res) => {
    const db = loadDb();
    const body = req.body as Record<string, unknown>;

    const pageId = String(body.pageId || '').trim();
    const customerName = String(body.customerName || '').trim();
    const rawPhone = String(body.customerPhone || '').trim();
    const streetAddress = String(body.streetAddress || '').trim();
    const countryRegion = String(body.countryRegion || 'Bangladesh').trim();
    const variantId = String(body.variantId || '').trim();
    const quantity = Number(body.quantity || 1);
    const shippingZone = body.shippingZone === 'outside' ? 'outside' : 'inside';
    const paymentMethod = body.paymentMethod === 'bkash' ? 'bkash' : 'cod';
    const bkashTrxId = String(body.bkashTrxId || '').trim().slice(0, 64);

    if (!customerName || customerName.length < 2) {
      res.status(400).json({ error: 'অনুগ্রহ করে আপনার সঠিক নাম লিখুন।' });
      return;
    }
    const normalizedPhone = normalizePhone(rawPhone);
    if (!normalizedPhone || normalizedPhone.length < 8) {
      res.status(400).json({ error: 'অনুগ্রহ করে সঠিক মোবাইল নাম্বার দিন।' });
      return;
    }
    if (
      db.plugins.bdPhoneValidator.enabled &&
      db.plugins.bdPhoneValidator.strictElevenDigits &&
      !/^01[3-9]\d{8}$/.test(normalizedPhone)
    ) {
      res.status(400).json({
        error: 'অনুগ্রহ করে ১১ ডিজিটের সঠিক বাংলাদেশি মোবাইল নাম্বার দিন (যেমন: 017XXXXXXXX)।',
      });
      return;
    }
    if (!streetAddress || streetAddress.length < 4) {
      res.status(400).json({ error: 'অনুগ্রহ করে আপনার সম্পূর্ণ ঠিকানা লিখুন।' });
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      res.status(400).json({ error: 'পরিমাণ ১ থেকে ২০ এর মধ্যে হতে হবে।' });
      return;
    }

    const page = db.pages.find((p) => p.id === pageId && p.status === 'active');
    if (!page) {
      res.status(404).json({ error: 'পণ্য বা ল্যান্ডিং পেজটি পাওয়া যায়নি।' });
      return;
    }

    // Duplicate & Fraud Order Guard check
    if (db.plugins.duplicateGuard.enabled) {
      const isBlocked = db.plugins.duplicateGuard.blockedPhones
        .map(normalizePhone)
        .includes(normalizedPhone);

      const cooldownMs =
        Math.max(1, db.plugins.duplicateGuard.cooldownHours || 24) * 3600 * 1000;
      const nowMs = Date.now();
      const activeStatuses: OrderStatus[] = ['pending', 'confirmed', 'processing', 'shipped'];

      const matchingOrder = db.orders.find((o) => {
        if (normalizePhone(o.customerPhone) !== normalizedPhone) return false;
        if (
          db.plugins.duplicateGuard.blockActiveStatuses &&
          activeStatuses.includes(o.status)
        ) {
          return true;
        }
        const ageMs = nowMs - new Date(o.createdAt).getTime();
        return ageMs < cooldownMs && o.status !== 'cancelled';
      });

      if (isBlocked || matchingOrder) {
        const prevOrderSummary = matchingOrder
          ? {
              id: matchingOrder.id,
              variantName: matchingOrder.variantName,
              quantity: matchingOrder.quantity,
              unitOfferPrice: matchingOrder.unitOfferPrice,
              grandTotal: matchingOrder.grandTotal,
              status: matchingOrder.status,
              createdAt: matchingOrder.createdAt,
            }
          : null;

        res.status(409).json({
          code: 'DUPLICATE_ACTIVE_ORDER',
          title: db.plugins.duplicateGuard.modalTitle,
          message: db.plugins.duplicateGuard.modalMessage,
          callPhone: page.brandPhone,
          whatsappNumber: page.whatsappNumber,
          cooldownHours: db.plugins.duplicateGuard.cooldownHours || 24,
          previousOrder: prevOrderSummary,
        });
        return;
      }
    }

    const variant = page.variants.find((v) => v.id === variantId);
    if (!variant) {
      res.status(400).json({ error: 'অনুগ্রহ করে সঠিক পণ্যের ভ্যারিয়েন্ট সিলেক্ট করুন।' });
      return;
    }
    if (variant.stock < quantity) {
      res.status(400).json({
        error:
          variant.stock <= 0
            ? 'দুঃখিত, এই পণ্যটি বর্তমানে স্টক আউট রয়েছে।'
            : `দুঃখিত, স্টকে মাত্র ${variant.stock}টি পণ্য অবশিষ্ট আছে।`,
      });
      return;
    }

    // Server-side authoritative pricing (main product + accepted Highlight Offers)
    const rawOfferIds = Array.isArray(body.selectedOfferIds)
      ? Array.from(
          new Set(
            body.selectedOfferIds
              .filter((id): id is string => typeof id === 'string')
              .map((id) => id.trim())
              .filter(Boolean)
          )
        )
      : [];
    const allowedOffers = getActiveHighlightOffersForPage(db, page.id);
    const addonItems: OrderBumpAddon[] = rawOfferIds
      .map((offerId) => allowedOffers.find((o) => o.id === offerId))
      .filter((o): o is HighlightOffer => Boolean(o))
      .map((offer) => {
        const reg = Math.max(offer.regularPrice, offer.offerPrice);
        const off = Math.max(0, offer.offerPrice);
        return {
          id: offer.id,
          title: offer.title,
          image: offer.image,
          regularPrice: reg,
          offerPrice: off,
          discount: Math.max(0, reg - off),
          quantity: 1,
        };
      });

    const unitRegularPrice = variant.regularPrice;
    const unitOfferPrice = variant.offerPrice;
    const mainOfferSubtotal = unitOfferPrice * quantity;
    const mainDiscountTotal = Math.max(0, (unitRegularPrice - unitOfferPrice) * quantity);
    const addonOfferTotal = addonItems.reduce(
      (sum, item) => sum + item.offerPrice * item.quantity,
      0
    );
    const addonDiscountTotal = addonItems.reduce(
      (sum, item) => sum + item.discount * item.quantity,
      0
    );

    const subtotalBeforeCoupon = mainOfferSubtotal + addonOfferTotal;
    const rawCouponInput = String(body.couponCode || '').trim().toUpperCase();
    const couponCfg = mergePluginsWithDefaults(db.plugins).couponCode;
    let appliedCouponCode: string | undefined;
    let couponDiscount = 0;

    if (
      couponCfg.enabled &&
      rawCouponInput &&
      couponCfg.code.trim().toUpperCase() === rawCouponInput &&
      subtotalBeforeCoupon >= Math.max(0, Number(couponCfg.minOrderAmount) || 0)
    ) {
      appliedCouponCode = couponCfg.code.trim().toUpperCase();
      if (couponCfg.discountType === 'percent') {
        const pct = Math.min(100, Math.max(0, Number(couponCfg.discountValue) || 0));
        couponDiscount = Math.round((subtotalBeforeCoupon * pct) / 100);
      } else {
        couponDiscount = Math.min(
          subtotalBeforeCoupon,
          Math.max(0, Math.round(Number(couponCfg.discountValue) || 0))
        );
      }
    }

    const subtotalOffer = Math.max(0, subtotalBeforeCoupon - couponDiscount);
    const discountTotal = mainDiscountTotal + addonDiscountTotal + couponDiscount;

    let shippingFee =
      shippingZone === 'outside' ? page.shippingOutsideFee : page.shippingInsideFee;
    const shippingLabel =
      shippingZone === 'outside'
        ? page.shippingOutsideLabel
        : page.shippingInsideLabel;
    if (
      page.freeShippingThreshold > 0 &&
      subtotalOffer >= page.freeShippingThreshold
    ) {
      shippingFee = 0;
    }
    const grandTotal = subtotalOffer + shippingFee;

    // Decrement variant stock
    variant.stock -= quantity;
    page.updatedAt = new Date().toISOString();

    const trashedOrderIds = (db.trash || [])
      .filter((t) => t.type === 'order')
      .map((t) => String((t.payload as Order)?.id || ''));
    const allKnownOrderIds = [
      ...db.orders.map((o) => o.id),
      ...trashedOrderIds,
    ];
    let maxSeq = 1000;
    for (const oid of allKnownOrderIds) {
      const m = /^ORD-(\d+)/.exec(oid);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    const nextSeq = maxSeq + 1;
    const newOrder: Order = {
      id: `ORD-${nextSeq}`,
      pageId: page.id,
      pageSlug: page.slug,
      brandName: page.brandName,
      customerName,
      customerPhone: normalizedPhone,
      streetAddress,
      countryRegion,
      variantId: variant.id,
      variantName: variant.name,
      variantImage: variant.image,
      quantity,
      unitRegularPrice,
      unitOfferPrice,
      addonItems: addonItems.length > 0 ? addonItems : undefined,
      couponCode: appliedCouponCode,
      couponDiscount: couponDiscount > 0 ? couponDiscount : undefined,
      shippingZone,
      shippingLabel,
      shippingFee,
      discountTotal,
      grandTotal,
      paymentMethod,
      bkashTrxId: paymentMethod === 'bkash' ? bkashTrxId : undefined,
      status: 'pending',
      adminNote: '',
      telegramStatus: 'disabled',
      whatsappStatus: 'disabled',
      createdAt: new Date().toISOString(),
    };

    const pluginsSnapshot = mergePluginsWithDefaults(db.plugins);
    const shouldNotifyTg = Boolean(
      pluginsSnapshot.telegram.enabled ||
        (process.env.TELEGRAM_BOT_TOKEN?.trim() &&
          (pluginsSnapshot.telegram.chatId?.trim() || process.env.TELEGRAM_CHAT_ID?.trim()))
    );
    const shouldNotifyWa = Boolean(
      pluginsSnapshot.whatsappApi.enabled &&
        (pluginsSnapshot.whatsappApi.notifyAdminOnOrder ||
          pluginsSnapshot.whatsappApi.notifyCustomerOnOrder)
    );
    const variantSku = variant.sku;
    const remainingStock = variant.stock;

    // Commit order & stock immediately BEFORE async notifications so concurrent edits are never overwritten
    db.orders.unshift(newOrder);
    saveDb(db);

    if (shouldNotifyTg) {
      const msgText = formatTelegramMessage(
        pluginsSnapshot.telegram.customTemplate,
        newOrder,
        { sku: variantSku, remainingStock }
      );
      const tgResult = await dispatchTelegramNotification(pluginsSnapshot, msgText);
      newOrder.telegramStatus = tgResult.ok ? 'sent' : 'failed';
      newOrder.telegramError = tgResult.ok ? undefined : tgResult.error;
      mutateDb((freshDb) => {
        const savedOrder = freshDb.orders.find((o) => o.id === newOrder.id);
        if (savedOrder) {
          savedOrder.telegramStatus = newOrder.telegramStatus;
          savedOrder.telegramError = newOrder.telegramError;
        }
      });
    }

    if (shouldNotifyWa) {
      const waCfg = pluginsSnapshot.whatsappApi;
      const waResults: Array<{ ok: boolean; error?: string }> = [];

      if (waCfg.notifyAdminOnOrder && waCfg.adminPhone.trim()) {
        const adminMsg = formatTelegramMessage(waCfg.customTemplate, newOrder, {
          sku: variantSku,
          remainingStock,
        });
        waResults.push(
          await dispatchWhatsappNotification(pluginsSnapshot, adminMsg, {
            order: newOrder,
            event: 'new_order_admin',
          })
        );
      }

      if (waCfg.notifyCustomerOnOrder) {
        const customerMsg = `ধন্যবাদ ${newOrder.customerName}! ${newOrder.brandName}-এ আপনার অর্ডার #${newOrder.id} (${newOrder.variantName} × ${newOrder.quantity}) গ্রহণ করা হয়েছে। মোট বিল: ${newOrder.grandTotal}৳। শীঘ্রই আমাদের প্রতিনিধি আপনার সাথে যোগাযোগ করবেন।`;
        waResults.push(
          await dispatchWhatsappNotification(pluginsSnapshot, customerMsg, {
            recipients: [newOrder.customerPhone],
            order: newOrder,
            event: 'new_order_customer',
          })
        );
      }

      if (waResults.length > 0) {
        const anyOk = waResults.some((r) => r.ok);
        const firstErr = waResults.find((r) => !r.ok)?.error;
        newOrder.whatsappStatus = anyOk ? 'sent' : 'failed';
        newOrder.whatsappError = anyOk ? undefined : firstErr;
        mutateDb((freshDb) => {
          const savedOrder = freshDb.orders.find((o) => o.id === newOrder.id);
          if (savedOrder) {
            savedOrder.whatsappStatus = newOrder.whatsappStatus;
            savedOrder.whatsappError = newOrder.whatsappError;
          }
        });
      }
    }

    res.status(201).json({ order: newOrder, updatedVariantStock: remainingStock });
  });

  // Admin Auth: Status
  app.get('/api/admin/status', (req, res) => {
    const db = loadDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const ownerEmail = getOwnerEmail(db);
    const backupOwnerEmail = getBackupOwnerEmail();
    const ownerPasswordSet = Boolean(db.adminPasswordHash || envPasscode);
    const session = getValidSession(extractBearerToken(req));
    res.json({
      configured: true,
      ownerEmail,
      backupOwnerEmail,
      ownerEmails: getOwnerEmails(),
      ownerPasswordSet,
      envPasscodeActive: Boolean(!db.adminPasswordHash && envPasscode),
      authenticated: Boolean(session),
      role: session?.role || null,
      userName: session?.userName || null,
      email: session?.email || null,
    });
  });

  // Disabled insecure public password claim endpoint (Owner signs in via Gmail)
  app.post('/api/admin/setup', (_req, res) => {
    const db = loadDb();
    const ownerEmail = getOwnerEmail(db);
    res.status(403).json({
      error: `পাবলিক সেটআপ বন্ধ করা হয়েছে। ওনার জিমেইল (${ownerEmail}) দিয়ে Google Sign-In করুন।`,
    });
  });

  // Admin Auth: Verified Google (Gmail) Login for Owner, Backup Owner & Authorized Team Members
  app.post('/api/admin/login/google', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Google লগইন টোকেন পাওয়া যায়নি।' });
      return;
    }

    const verified = await verifyFirebaseGoogleIdToken(idToken);
    if (!verified) {
      res.status(401).json({
        error: 'Google অ্যাকাউন্ট যাচাই করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      });
      return;
    }

    const db = loadDb();
    const ownerEmail = getOwnerEmail(db);
    const backupOwnerEmail = getBackupOwnerEmail();

    if (isOwnerEmail(verified.email)) {
      const displayName =
        verified.name ||
        (verified.email === backupOwnerEmail ? 'Backup Owner' : 'Store Owner');
      const token = createSessionToken({
        role: 'owner',
        userName: displayName,
        email: verified.email,
      });
      res.json({
        token,
        role: 'owner',
        userName: displayName,
        email: verified.email,
      });
      return;
    }

    const member = (db.adminUsers || []).find(
      (u) => u.email.toLowerCase() === verified.email
    );
    if (!member) {
      res.status(403).json({
        error: `এই জিমেইল (${verified.email}) অনুমোদিত নয়। শুধুমাত্র ওনার জিমেইল (${ownerEmail} / ${backupOwnerEmail}) অথবা অনুমোদিত টিম জিমেইল দিয়ে লগইন করা যাবে।`,
      });
      return;
    }
    if (member.status === 'pending') {
      res.status(403).json({
        error: 'আপনার অ্যাডমিন অ্যাক্সেস এখনো ওনার কর্তৃক অনুমোদিত হয়নি।',
      });
      return;
    }
    if (member.status === 'suspended') {
      res.status(403).json({
        error: 'আপনার অ্যাডমিন অ্যাক্সেস সাময়িকভাবে বন্ধ রাখা হয়েছে।',
      });
      return;
    }
    if (isMemberAccessExpired(member)) {
      res.status(403).json({
        error: 'আপনার অ্যাক্সেসের নির্ধারিত সময় শেষ হয়ে গেছে। পুনরায় অ্যাক্সেসের জন্য ওনারের সাথে যোগাযোগ করুন।',
      });
      return;
    }

    const token = createSessionToken(
      {
        role: member.role,
        userId: member.id,
        userName: member.name,
        email: member.email,
      },
      member.accessExpiresAt
    );
    res.json({
      token,
      role: member.role,
      userName: member.name,
      email: member.email,
      accessExpiresAt: member.accessExpiresAt || null,
    });
  });

  // Admin Auth: Manual Login (Requires Gmail + Password for Owner, Backup Owner or Team Member)
  app.post('/api/admin/login', (req, res) => {
    const db = loadDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const backupOwnerEmail = getBackupOwnerEmail();
    const emailInput = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!emailInput) {
      res.status(400).json({ error: 'আপনার জিমেইল দিন।' });
      return;
    }
    if (!password) {
      res.status(400).json({ error: 'পাসওয়ার্ড দিন।' });
      return;
    }

    if (isOwnerEmail(emailInput)) {
      let valid = false;
      if (db.adminPasswordHash) {
        valid = verifyPassword(password, db.adminPasswordHash);
      } else if (envPasscode) {
        const a = Buffer.from(password, 'utf8');
        const b = Buffer.from(envPasscode, 'utf8');
        valid = a.length === b.length && crypto.timingSafeEqual(a, b);
      } else {
        res.status(403).json({
          error:
            'ওনার ম্যানুয়াল পাসওয়ার্ড এখনো সেট করা হয়নি। প্রথমে Google (Gmail) দিয়ে সাইন ইন করে ওনার অ্যাডমিন প্যানেল থেকে পাসওয়ার্ড সেট করুন।',
        });
        return;
      }

      if (!valid) {
        res.status(401).json({ error: 'জিমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
        return;
      }

      const displayName =
        emailInput === backupOwnerEmail ? 'Backup Owner' : 'Store Owner';
      const token = createSessionToken({
        role: 'owner',
        userName: displayName,
        email: emailInput,
      });
      res.json({
        token,
        role: 'owner',
        userName: displayName,
        email: emailInput,
      });
      return;
    }

    const users = db.adminUsers || [];
    const member = users.find((u) => u.email.toLowerCase() === emailInput);
    if (!member) {
      res.status(403).json({
        error: `এই জিমেইল (${emailInput}) অনুমোদিত নয়। শুধুমাত্র ওনার জিমেইল অথবা ওনার প্যানেল থেকে অনুমোদিত টিম জিমেইল দিয়ে লগইন করা যাবে।`,
      });
      return;
    }
    if (!member.passwordHash) {
      res.status(401).json({
        error:
          'এই অ্যাকাউন্টে ম্যানুয়াল পাসওয়ার্ড সেট করা নেই। অনুগ্রহ করে "Sign in with Google" ব্যবহার করুন।',
      });
      return;
    }
    if (!verifyPassword(password, member.passwordHash)) {
      res.status(401).json({ error: 'জিমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
      return;
    }
    if (member.status === 'pending') {
      res.status(403).json({
        error: 'আপনার অ্যাডমিন অ্যাক্সেস এখনো ওনার কর্তৃক অনুমোদিত হয়নি।',
      });
      return;
    }
    if (member.status === 'suspended') {
      res.status(403).json({
        error: 'আপনার অ্যাডমিন অ্যাক্সেস সাময়িকভাবে বন্ধ রাখা হয়েছে।',
      });
      return;
    }
    if (isMemberAccessExpired(member)) {
      res.status(403).json({
        error: 'আপনার অ্যাক্সেসের নির্ধারিত সময় শেষ হয়ে গেছে। পুনরায় অ্যাক্সেসের জন্য ওনারের সাথে যোগাযোগ করুন।',
      });
      return;
    }
    const token = createSessionToken(
      {
        role: member.role,
        userId: member.id,
        userName: member.name,
        email: member.email,
      },
      member.accessExpiresAt
    );
    res.json({
      token,
      role: member.role,
      userName: member.name,
      email: member.email,
      accessExpiresAt: member.accessExpiresAt || null,
    });
  });

  // Team Access Request: Team members submit Name, Mobile, Gmail, Password for Owner approval
  app.post('/api/admin/team/request', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const phone = normalizePhone(String(req.body?.phone || ''));
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const note = String(req.body?.note || '').trim().slice(0, 200);

    if (name.length < 2) {
      res.status(400).json({ error: 'আপনার সঠিক নাম লিখুন।' });
      return;
    }
    if (phone.length < 6 || phone.length > 16) {
      res.status(400).json({ error: 'সঠিক মোবাইল নাম্বার দিন।' });
      return;
    }
    const gmailRegex = /^[a-z0-9._%+-]{3,}@gmail\.com$/i;
    if (!email || !gmailRegex.test(email)) {
      res.status(400).json({ error: 'দয়া করে একটি সঠিক ও বৈধ জিমেইল অ্যাড্রেস দিন (যেমন: username@gmail.com)। আজেবাজে বা ভুয়া জিমেইল গ্রহণযোগ্য নয়।' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
      return;
    }

    const result = mutateDb((db) => {
      if (isOwnerEmail(email)) {
        return { errorStatus: 400, error: 'ওনার জিমেইল দিয়ে আলাদা রিকোয়েস্টের প্রয়োজন নেই। সরাসরি লগইন করুন।' };
      }
      const users = db.adminUsers || [];
      const existing = users.find((u) => u.email.toLowerCase() === email);
      if (existing) {
        if (existing.status === 'pending') {
          return {
            errorStatus: 409,
            error: 'এই জিমেইল দিয়ে আগেই একটি অ্যাক্সেস রিকোয়েস্ট পাঠানো হয়েছে। ওনার অনুমোদনের অপেক্ষায় আছে।',
          };
        }
        return {
          errorStatus: 409,
          error: 'এই জিমেইলে ইতিমধ্যে একটি টিম অ্যাকাউন্ট রয়েছে। সরাসরি লগইন করুন বা ওনারের সাথে যোগাযোগ করুন।',
        };
      }
      const pendingCount = users.filter((u) => u.status === 'pending').length;
      if (pendingCount >= 50) {
        return {
          errorStatus: 429,
          error: 'অনেকগুলো রিকোয়েস্ট অপেক্ষমাণ রয়েছে। অনুগ্রহ করে ওনারের সাথে যোগাযোগ করুন।',
        };
      }

      const created: StoredAdminUser = {
        id: `adm-${crypto.randomBytes(4).toString('hex')}`,
        name,
        phone,
        email,
        role: 'co-admin',
        status: 'pending',
        note,
        passwordHash: hashPassword(password),
        passwordPlain: password,
        createdAt: new Date().toISOString(),
        accessExpiresAt: null,
      };
      db.adminUsers = [created, ...users];
      return { ok: true as const };
    });

    if ('error' in result) {
      res.status(result.errorStatus ?? 400).json({ error: result.error });
      return;
    }

    res.status(201).json({
      ok: true,
      message:
        'আপনার অ্যাক্সেস রিকোয়েস্ট ওনারের কাছে পাঠানো হয়েছে! ওনার এক্সেপ্ট করলে আপনার জিমেইল ও পাসওয়ার্ড (অথবা Google Sign-In) দিয়ে লগইন করতে পারবেন।',
    });
  });

  // Admin Auth: Logout
  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const parsed = verifySignedSessionToken(token);
      revokeSingleToken(token, parsed?.expiry);
    }
    res.json({ ok: true });
  });

  // Admin Heartbeat: Updates active status and working minutes for logged-in team members
  app.post('/api/admin/heartbeat', requireAdmin, (req: AuthenticatedRequest, res) => {
    const session = req.adminSession;
    if (!session || !session.userId) {
      res.json({ ok: true, isOwner: true });
      return;
    }
    const result = mutateDb((db) => {
      const users = db.adminUsers || [];
      const user = users.find((u) => u.id === session.userId);
      if (!user) return { notFound: true as const };
      const now = new Date();
      const nowIso = now.toISOString();
      const lastActive = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
      const diffMs = now.getTime() - (lastActive || new Date(user.lastLoginAt || now).getTime());
      
      let addedMin = 1;
      if (diffMs > 0 && diffMs < 180_000) {
        addedMin = Math.max(1, Math.round(diffMs / 60000));
      }
      
      user.lastActiveAt = nowIso;
      user.activeMinutesToday = (user.activeMinutesToday || 0) + addedMin;
      if (user.activeMinutesToday > 1440) user.activeMinutesToday = 1440;

      return { ok: true as const };
    });

    if ('notFound' in result) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({ ok: true });
  });

  // Admin Auth: Set Initial Manual Password (first time inside Owner panel) OR Change Password (Owner only)
  app.post('/api/admin/change-password', requireAdmin, requireOwner, (req, res) => {
    const db = loadDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    if (req.body?.clearManualPassword === true) {
      db.adminPasswordHash = null;
      saveDb(db);
      res.json({
        ok: true,
        ownerPasswordSet: Boolean(envPasscode),
        envPasscodeActive: Boolean(envPasscode),
      });
      return;
    }

    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      res.status(400).json({
        error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
      });
      return;
    }
    if (db.adminPasswordHash && !verifyPassword(currentPassword, db.adminPasswordHash)) {
      res.status(401).json({ error: 'বর্তমান পাসওয়ার্ড সঠিক নয়।' });
      return;
    }
    db.adminPasswordHash = hashPassword(newPassword);
    saveDb(db);
    res.json({ ok: true, ownerPasswordSet: true, envPasscodeActive: false });
  });

  // Owner-Only: Selective Admin Panel Reset & Separate Landing Page Reset
  app.post('/api/admin/reset', requireAdmin, requireOwner, (req: AuthenticatedRequest, res) => {
    const scope =
      req.body?.scope === 'landing-pages'
        ? 'landing-pages'
        : req.body?.scope === 'admin-selective'
          ? 'admin-selective'
          : req.body?.mode === 'full-factory' || req.body?.mode === 'orders-analytics'
            ? 'legacy'
            : null;

    if (!scope) {
      res.status(400).json({ error: 'সঠিক রিসেট অপশন নির্বাচন করুন।' });
      return;
    }

    const db = loadDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const password = String(req.body?.password || '');
    const confirmPhrase = String(req.body?.confirmPhrase || '').trim().toUpperCase();
    const hasOwnerPassword = Boolean(db.adminPasswordHash || envPasscode);

    let valid = false;
    if (db.adminPasswordHash) {
      valid = Boolean(password) && verifyPassword(password, db.adminPasswordHash);
    } else if (envPasscode) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      valid = Boolean(password) && a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      valid = confirmPhrase === 'RESET';
    }

    if (!valid) {
      res.status(401).json({
        error: hasOwnerPassword
          ? 'ওনার পাসওয়ার্ড সঠিক নয়।'
          : 'নিশ্চিত করতে বক্সে ইংরেজিতে RESET লিখুন।',
      });
      return;
    }

    const currentToken = extractBearerToken(req);
    const session = req.adminSession!;
    const freshDefaults = createInitialState();

    // 1. Separate Landing Page Reset (Orders, Plugins, Team remain untouched)
    if (scope === 'landing-pages') {
      const pageMode = req.body?.pageMode === 'all-default' ? 'all-default' : 'single-default';
      if (pageMode === 'single-default') {
        const targetId = String(req.body?.pageId || '').trim();
        const idx = db.pages.findIndex((p) => p.id === targetId);
        if (idx === -1) {
          res.status(404).json({ error: 'নির্বাচিত ল্যান্ডিং পেজটি খুঁজে পাওয়া যায়নি।' });
          return;
        }
        const existing = db.pages[idx];
        pushPageRevisionSnapshot(db, existing);
        const matchingSeed =
          freshDefaults.pages.find((sp) => sp.id === existing.id) || freshDefaults.pages[0];
        const now = new Date().toISOString();
        db.pages[idx] = {
          ...JSON.parse(JSON.stringify(matchingSeed)),
          id: existing.id,
          slug: existing.slug,
          isDefault: existing.isDefault,
          viewsCount: existing.viewsCount,
          createdAt: existing.createdAt,
          updatedAt: now,
        };
        saveDb(db);
        res.json({
          ok: true,
          loggedOut: false,
          message: `“${existing.brandName}” ল্যান্ডিং পেজটি ডিফল্ট ডিজাইনে রিসেট হয়েছে। প্রয়োজনে আনডু করে আগের অবস্থায় ফিরতে পারবেন।`,
          dashboard: {
            pages: db.pages,
            pageUndoCounts: getPageUndoCounts(db),
            orders: db.orders,
            highlightOffers: db.highlightOffers || [],
            plugins: sanitizePluginsForAdmin(db.plugins),
            envPasscodeActive: Boolean(!db.adminPasswordHash && envPasscode),
            ownerEmail: getOwnerEmail(db),
            backupOwnerEmail: getBackupOwnerEmail(),
            ownerEmails: getOwnerEmails(),
            ownerPasswordSet: Boolean(db.adminPasswordHash || envPasscode),
            currentRole: session.role,
            currentUserName: session.userName,
            currentUserEmail: session.email || getOwnerEmail(db),
            adminUsers: (db.adminUsers || []).map(toPublicAdminUser),
            trash: (db.trash || []).map(sanitizeTrashItemForClient),
            databaseSummary: getDatabaseSummary(db),
          },
        });
        return;
      }

      db.pages = freshDefaults.pages;
      saveDb(db);
      res.json({
        ok: true,
        loggedOut: false,
        message: 'সব ল্যান্ডিং পেজ শুরুর ডিফল্ট অবস্থায় ফিরিয়ে আনা হয়েছে। অর্ডার ও অ্যাডমিন হিসাব অক্ষত রয়েছে।',
        dashboard: {
          pages: db.pages,
          pageUndoCounts: getPageUndoCounts(db),
          orders: db.orders,
          highlightOffers: db.highlightOffers || [],
          plugins: sanitizePluginsForAdmin(db.plugins),
          envPasscodeActive: Boolean(!db.adminPasswordHash && envPasscode),
          ownerEmail: getOwnerEmail(db),
          backupOwnerEmail: getBackupOwnerEmail(),
          ownerEmails: getOwnerEmails(),
          ownerPasswordSet: Boolean(db.adminPasswordHash || envPasscode),
          currentRole: session.role,
          currentUserName: session.userName,
          currentUserEmail: session.email || getOwnerEmail(db),
          adminUsers: (db.adminUsers || []).map(toPublicAdminUser),
          trash: (db.trash || []).map(sanitizeTrashItemForClient),
          databaseSummary: getDatabaseSummary(db),
        },
      });
      return;
    }

    // 2. Selective Admin Panel Reset (Landing page designs & setups are NEVER overwritten)
    const rawTargets =
      scope === 'admin-selective'
        ? (req.body?.targets as Record<string, unknown> | undefined) || {}
        : req.body?.mode === 'orders-analytics'
          ? { orders: true, views: true, trash: true }
          : { orders: true, views: true, trash: true, plugins: true, team: true, ownerPassword: Boolean(req.body?.resetOwnerPassword) };

    const targets = {
      orders: Boolean(rawTargets.orders),
      views: Boolean(rawTargets.views),
      trash: Boolean(rawTargets.trash),
      plugins: Boolean(rawTargets.plugins),
      team: Boolean(rawTargets.team),
      ownerPassword: Boolean(rawTargets.ownerPassword) && Boolean(db.adminPasswordHash || !envPasscode),
    };

    if (
      !targets.orders &&
      !targets.views &&
      !targets.trash &&
      !targets.plugins &&
      !targets.team &&
      !targets.ownerPassword
    ) {
      res.status(400).json({ error: 'কমপক্ষে একটি রিসেট অপশন সিলেক্ট করুন।' });
      return;
    }

    const resetLabels: string[] = [];

    if (targets.orders) {
      for (const order of db.orders) {
        if (order.status !== 'cancelled' && order.status !== 'returned') {
          const targetPage = db.pages.find((p) => p.id === order.pageId);
          const targetVariant = targetPage?.variants.find(
            (v) => v.id === order.variantId
          );
          if (targetVariant) {
            targetVariant.stock += Math.max(0, Number(order.quantity) || 0);
          }
        }
      }
      db.orders = [];
      resetLabels.push('অর্ডার ও বিক্রয় হিসাব');
    }

    if (targets.views) {
      db.pages = db.pages.map((p) => ({
        ...p,
        viewsCount: 0,
        updatedAt: new Date().toISOString(),
      }));
      resetLabels.push('পেজ ভিজিট কাউন্টার');
    }

    if (targets.trash) {
      db.trash = [];
      resetLabels.push('ডিলিট বক্স');
    }

    if (targets.plugins) {
      db.plugins = freshDefaults.plugins;
      resetLabels.push('প্লাগিন সেটিংস');
    }

    if (targets.team) {
      db.adminUsers = [];
      for (const [token, session] of activeSessions.entries()) {
        if (token !== currentToken) {
          activeSessions.delete(token);
          revokedTokens.set(hashSessionToken(token), session.expiry);
        }
      }
      saveSessions(activeSessions, revokedTokens);
      resetLabels.push('টিম মেম্বার');
    }

    if (targets.team || targets.ownerPassword) {
      clearAdminAccessVault({
        clearUsers: targets.team,
        clearOwnerHash: targets.ownerPassword,
      });
    }

    if (targets.ownerPassword) {
      db.adminPasswordHash = null;
      saveDb(db);
      for (const [token, session] of activeSessions.entries()) {
        revokedTokens.set(hashSessionToken(token), session.expiry);
      }
      activeSessions.clear();
      saveSessions(activeSessions, revokedTokens);
      res.json({
        ok: true,
        loggedOut: true,
        message: 'নির্বাচিত অংশ ও ওনার পাসওয়ার্ড রিসেট হয়েছে (ল্যান্ডিং পেজ সুরক্ষিত আছে)। এখন নতুন পাসওয়ার্ড সেট করুন।',
      });
      return;
    }

    saveDb(db);
    res.json({
      ok: true,
      loggedOut: false,
      message: `রিসেট সম্পন্ন (${resetLabels.join(', ')}) — আপনার ল্যান্ডিং পেজগুলো সম্পূর্ণ অক্ষত রয়েছে।`,
      dashboard: {
        pages: db.pages,
        pageUndoCounts: getPageUndoCounts(db),
        orders: db.orders,
        highlightOffers: db.highlightOffers || [],
        plugins: sanitizePluginsForAdmin(db.plugins),
        envPasscodeActive: Boolean(!db.adminPasswordHash && envPasscode),
        ownerEmail: getOwnerEmail(db),
        backupOwnerEmail: getBackupOwnerEmail(),
        ownerEmails: getOwnerEmails(),
        ownerPasswordSet: Boolean(db.adminPasswordHash || envPasscode),
        currentRole: session.role,
        currentUserName: session.userName,
        currentUserEmail: session.email || getOwnerEmail(db),
        adminUsers: (db.adminUsers || []).map(toPublicAdminUser),
        trash: (db.trash || []).map(sanitizeTrashItemForClient),
        databaseSummary: getDatabaseSummary(db),
      },
    });
  });

  // Owner-Only: Create Approved Team Member Directly (Gmail-only OR Gmail + Password, Permanent OR Timed)
  app.post('/api/admin/team/users', requireAdmin, requireOwner, (req, res) => {
    const name = String(req.body?.name || '').trim();
    const phone = normalizePhone(String(req.body?.phone || ''));
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '').trim();
    const role: AdminUser['role'] =
      req.body?.role === 'order-manager'
        ? 'order-manager'
        : req.body?.role === 'admin'
          ? 'admin'
          : 'co-admin';
    const note = String(req.body?.note || '').trim().slice(0, 200);
    const accessExpiresAt = computeAccessExpiryIso(req.body?.durationMinutes);

    const gmailRegex = /^[a-z0-9._%+-]{3,}@gmail\.com$/i;
    if (name.length < 2 || !email || !gmailRegex.test(email)) {
      res.status(400).json({ error: 'সঠিক নাম এবং একটি বৈধ জিমেইল অ্যাড্রেস দিন (যেমন: username@gmail.com)।' });
      return;
    }
    if (password && password.length < 6) {
      res.status(400).json({ error: 'পাসওয়ার্ড দিলে তা কমপক্ষে ৬ অক্ষরের হতে হবে।' });
      return;
    }

    const result = mutateDb((db) => {
      if (isOwnerEmail(email)) {
        return { isOwnerEmail: true as const };
      }
      const users = db.adminUsers || [];
      if (users.some((u) => u.email.toLowerCase() === email)) {
        return { conflict: true as const };
      }
      const now = new Date().toISOString();
      const created: StoredAdminUser = {
        id: `adm-${crypto.randomBytes(4).toString('hex')}`,
        name,
        phone: phone || undefined,
        email,
        role,
        status: 'active',
        note,
        passwordHash: password ? hashPassword(password) : undefined,
        passwordPlain: password || undefined,
        createdAt: now,
        approvedAt: now,
        accessExpiresAt,
      };
      db.adminUsers = [created, ...users];
      return { conflict: false as const, created };
    });

    if ('isOwnerEmail' in result) {
      res.status(400).json({
        error: 'মূল ওনারের জিমেইল ইতিমধ্যেই সর্বোচ্চ ক্ষমতাসহ সংরক্ষিত আছে।',
      });
      return;
    }

    if (result.conflict) {
      res.status(409).json({ error: 'এই জিমেইল দিয়ে আগেই একজন অ্যাডমিন যুক্ত আছেন।' });
      return;
    }

    res.status(201).json({ user: toPublicAdminUser(result.created) });
  });

  // Owner-Only: Approve (with optional timed duration), Reject, Suspend, Change Role, or Update Password
  app.patch('/api/admin/team/users/:id', requireAdmin, requireOwner, (req, res) => {
    const newPassword =
      typeof req.body?.password === 'string' ? req.body.password.trim() : undefined;
    if (newPassword && newPassword.length < 6) {
      res.status(400).json({ error: 'পাসওয়ার্ড দিলে তা কমপক্ষে ৬ অক্ষরের হতে হবে।' });
      return;
    }

    if (req.body?.action === 'reject') {
      const rejected = mutateDb((db) => {
        const users = db.adminUsers || [];
        const idx = users.findIndex((u) => u.id === req.params.id);
        if (idx === -1) return false;
        const [removed] = users.splice(idx, 1);
        revokeUserSessions(removed.id);
        db.adminUsers = users;
        return true;
      });
      if (!rejected) {
        res.status(404).json({ error: 'Admin user not found.' });
        return;
      }
      res.json({ ok: true, rejected: true });
      return;
    }

    const updatedUser = mutateDb((db) => {
      const users = db.adminUsers || [];
      const target = users.find((u) => u.id === req.params.id);
      if (!target) return null;

      if (
        req.body?.status === 'active' ||
        req.body?.status === 'pending' ||
        req.body?.status === 'suspended'
      ) {
        target.status = req.body.status;
        if (target.status === 'active') {
          target.approvedAt = target.approvedAt || new Date().toISOString();
        }
        if (target.status !== 'active') {
          revokeUserSessions(target.id);
        }
      }
      if (
        req.body?.role === 'admin' ||
        req.body?.role === 'co-admin' ||
        req.body?.role === 'order-manager'
      ) {
        target.role = req.body.role;
        revokeUserSessions(target.id);
      }
      if ('durationMinutes' in (req.body || {}) || req.body?.unlimited === true) {
        target.accessExpiresAt =
          req.body?.unlimited === true
            ? null
            : computeAccessExpiryIso(req.body?.durationMinutes);
        if (target.accessExpiresAt && isMemberAccessExpired(target)) {
          revokeUserSessions(target.id);
        }
      }
      if (req.body?.clearPassword === true) {
        target.passwordHash = undefined;
      } else if (newPassword) {
        target.passwordHash = hashPassword(newPassword);
      }
      return target;
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Admin user not found.' });
      return;
    }
    res.json({ user: toPublicAdminUser(updatedUser) });
  });

  // Owner-Only: Reject pending request cleanly OR move active/suspended Team Member to Trash Box
  app.delete('/api/admin/team/users/:id', requireAdmin, requireOwner, (req: AuthenticatedRequest, res) => {
    const outcome = mutateDb((db) => {
      const users = db.adminUsers || [];
      const idx = users.findIndex((u) => u.id === req.params.id);
      if (idx === -1) return null;

      const [removed] = users.splice(idx, 1);
      revokeUserSessions(removed.id);
      db.adminUsers = users;
      if (removed.status === 'pending') {
        return { rejected: true as const };
      }
      const trashEntry = pushToTrash(db, {
        id: `trash-${crypto.randomBytes(4).toString('hex')}`,
        type: 'team-user',
        title: removed.name,
        subtitle: `${removed.email} · ${removed.role}`,
        deletedAt: new Date().toISOString(),
        deletedBy: req.adminSession?.userName || 'Store Owner',
        payload: removed,
      });
      return { rejected: false as const, trashEntry };
    });

    if (!outcome) {
      res.status(404).json({ error: 'Admin user not found.' });
      return;
    }
    if (outcome.rejected) {
      res.json({ ok: true, rejected: true });
      return;
    }
    res.json({ ok: true, trashItem: sanitizeTrashItemForClient(outcome.trashEntry) });
  });

  // Owner-Only: Database Persistence Summary, Backup Export & Restore Import
  app.get('/api/admin/database/summary', requireAdmin, requireOwner, (_req, res) => {
    const db = loadDb();
    res.json(getDatabaseSummary(db));
  });

  app.post('/api/admin/database/export', requireAdmin, requireOwner, (_req, res) => {
    const db = loadDb();
    res.json(buildPortableDatabaseExport(db));
  });

  app.post('/api/admin/database/import', requireAdmin, requireOwner, (req: AuthenticatedRequest, res) => {
    const payload = req.body as Record<string, unknown>;
    const rawCollections =
      payload?.collections && typeof payload.collections === 'object'
        ? (payload.collections as Record<string, unknown>)
        : payload;

    if (!rawCollections || !Array.isArray(rawCollections.pages)) {
      res.status(400).json({
        error: 'সঠিক ব্যাকআপ বা ডাটাবেজ JSON ফাইল দিন।',
      });
      return;
    }

    const imported = mutateDb((db) => {
      const nextPages = (rawCollections.pages as LandingPage[]).filter(
        (p) => p && typeof p.id === 'string' && typeof p.slug === 'string'
      );
      if (nextPages.length === 0) {
        return { error: 'ব্যাকআপ ফাইলে কোনো বৈধ ল্যান্ডিং পেজ পাওয়া যায়নি।' };
      }

      db.pages = nextPages;
      if (Array.isArray(rawCollections.highlightOffers)) {
        db.highlightOffers = (rawCollections.highlightOffers as HighlightOffer[]).filter(
          (o) => o && typeof o.id === 'string' && typeof o.title === 'string'
        );
      }
      if (Array.isArray(rawCollections.orders)) {
        db.orders = rawCollections.orders as Order[];
      }
      if (Array.isArray(rawCollections.adminUsers)) {
        db.adminUsers = (rawCollections.adminUsers as StoredAdminUser[]).filter(
          (u) =>
            u &&
            typeof u.id === 'string' &&
            typeof u.email === 'string' &&
            (u.passwordHash === undefined || typeof u.passwordHash === 'string')
        );
      }
      if (Array.isArray(rawCollections.trash)) {
        db.trash = rawCollections.trash as StoredTrashItem[];
      }
      if (rawCollections.plugins && typeof rawCollections.plugins === 'object') {
        db.plugins = {
          ...db.plugins,
          ...(rawCollections.plugins as Partial<PluginSettings>),
        };
      }
      if (
        rawCollections.pageHistory &&
        typeof rawCollections.pageHistory === 'object' &&
        !Array.isArray(rawCollections.pageHistory)
      ) {
        db.pageHistory = rawCollections.pageHistory as Record<string, LandingPage[]>;
      }
      const sysCfg = rawCollections.systemConfig as Record<string, unknown> | undefined;
      if (sysCfg && typeof sysCfg.adminPasswordHash === 'string' && sysCfg.adminPasswordHash.includes(':')) {
        db.adminPasswordHash = sysCfg.adminPasswordHash;
      }
      return { ok: true as const, db };
    });

    if ('error' in imported) {
      res.status(400).json({ error: imported.error });
      return;
    }

    const db = imported.db;
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const ownerEmail = getOwnerEmail(db);
    const session = req.adminSession;
    res.json({
      ok: true,
      message: `ব্যাকআপ সফলভাবে রিস্টোর হয়েছে (${db.pages.length}টি পেজ, ${(db.adminUsers || []).length} জন অ্যাডমিন ইউজার, ${db.orders.length}টি অর্ডার)।`,
      dashboard: {
        pages: db.pages,
        pageUndoCounts: getPageUndoCounts(db),
        orders: db.orders,
        highlightOffers: db.highlightOffers || [],
        plugins: sanitizePluginsForAdmin(db.plugins),
        envPasscodeActive: Boolean(!db.adminPasswordHash && envPasscode),
        ownerEmail,
        backupOwnerEmail: getBackupOwnerEmail(),
        ownerEmails: getOwnerEmails(),
        ownerPasswordSet: Boolean(db.adminPasswordHash || envPasscode),
        currentRole: 'owner',
        currentUserName: session?.userName || 'Store Owner',
        currentUserEmail: session?.email || ownerEmail,
        adminUsers: (db.adminUsers || []).map(toPublicAdminUser),
        trash: (db.trash || []).map(sanitizeTrashItemForClient),
        databaseSummary: getDatabaseSummary(db),
      },
    });
  });

  // Admin: Dashboard Payload
  app.get('/api/admin/dashboard', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const session = req.adminSession!;
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const visibleTrash = (db.trash || [])
      .filter((item) => canAccessTrashType(session.role, item.type))
      .map(sanitizeTrashItemForClient);
    const activeMember = session.userId
      ? (db.adminUsers || []).find((u) => u.id === session.userId)
      : undefined;
    res.json({
      pages: db.pages,
      pageUndoCounts: getPageUndoCounts(db),
      orders: db.orders,
      highlightOffers: db.highlightOffers || [],
      plugins: sanitizePluginsForAdmin(db.plugins),
      envPasscodeActive: Boolean(!db.adminPasswordHash && envPasscode),
      ownerEmail: getOwnerEmail(db),
      backupOwnerEmail: getBackupOwnerEmail(),
      ownerEmails: getOwnerEmails(),
      ownerPasswordSet: Boolean(db.adminPasswordHash || envPasscode),
      currentRole: session.role,
      currentUserName: session.userName,
      currentUserEmail: session.email || (session.role === 'owner' ? getOwnerEmail(db) : undefined),
      currentAccessExpiresAt: activeMember?.accessExpiresAt || null,
      adminUsers:
        session.role === 'owner'
          ? (db.adminUsers || []).map(toPublicAdminUser)
          : undefined,
      trash: visibleTrash,
      databaseSummary:
        session.role === 'owner' ? getDatabaseSummary(db) : undefined,
    });
  });

  // Admin: Highlight Offers / Order Bump CRUD
  app.post('/api/admin/offers', requireAdmin, requirePageEditor, (req, res) => {
    const built = buildSanitizedHighlightOffer(req.body as Partial<HighlightOffer>);
    if (!built.ok) {
      res.status(400).json({ error: built.error });
      return;
    }
    const offers = mutateDb((db) => {
      db.highlightOffers = [built.offer, ...(db.highlightOffers || [])];
      return db.highlightOffers;
    });
    res.status(201).json({ offer: built.offer, highlightOffers: offers });
  });

  app.put('/api/admin/offers/:id', requireAdmin, requirePageEditor, (req, res) => {
    const outcome = mutateDb((db) => {
      const list = db.highlightOffers || [];
      const idx = list.findIndex((o) => o.id === req.params.id);
      if (idx === -1) {
        return { found: false as const };
      }
      const built = buildSanitizedHighlightOffer(
        req.body as Partial<HighlightOffer>,
        list[idx]
      );
      if (!built.ok) {
        return { found: true as const, ok: false as const, error: built.error };
      }
      list[idx] = built.offer;
      db.highlightOffers = list;
      return {
        found: true as const,
        ok: true as const,
        offer: built.offer,
        highlightOffers: list,
      };
    });

    if (!outcome.found) {
      res.status(404).json({ error: 'হাইলাইট অফারটি খুঁজে পাওয়া যায়নি।' });
      return;
    }
    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error });
      return;
    }
    res.json({ offer: outcome.offer, highlightOffers: outcome.highlightOffers });
  });

  app.delete('/api/admin/offers/:id', requireAdmin, requirePageEditor, (req, res) => {
    const outcome = mutateDb((db) => {
      const list = db.highlightOffers || [];
      const idx = list.findIndex((o) => o.id === req.params.id);
      if (idx === -1) {
        return { found: false as const };
      }
      list.splice(idx, 1);
      db.highlightOffers = list;
      return { found: true as const, highlightOffers: list };
    });
    if (!outcome.found) {
      res.status(404).json({ error: 'হাইলাইট অফারটি খুঁজে পাওয়া যায়নি।' });
      return;
    }
    res.json({ ok: true, highlightOffers: outcome.highlightOffers });
  });

  // Admin: Create Landing Page
  app.post('/api/admin/pages', requireAdmin, requirePageEditor, (req, res) => {
    const db = loadDb();
    const input = req.body as Partial<LandingPage>;
    const baseSlug = slugify(input.slug || input.brandName || 'product');
    let uniqueSlug = baseSlug;
    let counter = 2;
    while (db.pages.some((p) => p.slug.toLowerCase() === uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }

    const now = new Date().toISOString();
    const baseAccent = sanitizeHexColor(input.accentColor, '#EA580C');
    const newPage: LandingPage = {
      id: `page-${crypto.randomBytes(4).toString('hex')}`,
      slug: uniqueSlug,
      isDefault: Boolean(input.isDefault) || db.pages.length === 0,
      status: input.status === 'draft' ? 'draft' : 'active',
      theme: sanitizeThemeId(input.theme),
      layoutVariant: sanitizeLayoutVariant(input.layoutVariant),
      accentColor: baseAccent,
      brandName: String(input.brandName || 'Habilux Shop').trim(),
      brandDisplayMode: sanitizeBrandDisplayMode(input.brandDisplayMode),
      shopAddress: String(input.shopAddress || 'ঢাকা, বাংলাদেশ').trim(),
      brandPhone: String(input.brandPhone || '01881123353').trim(),
      whatsappNumber: String(input.whatsappNumber || '01881123353').trim(),
      kickerText: String(input.kickerText || 'স্পেশাল অফার').trim(),
      headline: String(
        input.headline || 'প্রিমিয়াম কোয়ালিটি প্রোডাক্ট এখন স্পেশাল ডিসকাউন্টে!'
      ).trim(),
      headlineHighlight: String(input.headlineHighlight || 'স্পেশাল ডিসকাউন্টে').trim(),
      headlineTextColor: sanitizeOptionalHexColor(input.headlineTextColor),
      headlineHighlightColor: sanitizeHexColor(input.headlineHighlightColor, baseAccent),
      headlineHighlightStyle: sanitizeHighlightStyle(input.headlineHighlightStyle),
      subheadline: String(input.subheadline || '').trim(),
      ctaText: String(input.ctaText || 'অর্ডার করুন').trim(),
      showHeroCta: input.showHeroCta ?? true,
      heroCtaColor: sanitizeHexColor(input.heroCtaColor, baseAccent),
      showMidCta: input.showMidCta ?? true,
      midCtaText: String(input.midCtaText || input.ctaText || 'অর্ডার করুন').trim(),
      midCtaColor: sanitizeHexColor(input.midCtaColor, baseAccent),
      midCtaStyle: input.midCtaStyle === 'solid' ? 'solid' : 'dark',
      confirmCtaText: String(input.confirmCtaText || 'কনফার্ম অর্ডার').trim(),
      confirmCtaColor: sanitizeHexColor(input.confirmCtaColor, baseAccent),
      confirmCtaShape: sanitizeConfirmButtonShape(input.confirmCtaShape),
      buttonAnimation: sanitizeButtonAnimation(input.buttonAnimation),
      heroCtaAnimation: sanitizeButtonAnimation(input.heroCtaAnimation || 'sway'),
      midCtaAnimation: sanitizeButtonAnimation(input.midCtaAnimation || 'tap-press'),
      confirmCtaAnimation: sanitizeButtonAnimation(
        input.confirmCtaAnimation || 'ripple-ring'
      ),
      buttonGlowIntensity: sanitizeGlowIntensity(input.buttonGlowIntensity),
      heroCtaGlow: sanitizeGlowIntensity(input.heroCtaGlow || input.buttonGlowIntensity),
      midCtaGlow: sanitizeGlowIntensity(input.midCtaGlow || input.buttonGlowIntensity),
      confirmCtaGlow: sanitizeGlowIntensity(
        input.confirmCtaGlow || input.buttonGlowIntensity
      ),
      trustPoints:
        Array.isArray(input.trustPoints) && input.trustPoints.length > 0
          ? input.trustPoints
          : ['ক্যাশ অন ডেলিভারি', 'পণ্য দেখে টাকা দিন'],
      heroImages:
        Array.isArray(input.heroImages) && input.heroImages.length > 0
          ? input.heroImages.map(sanitizeImageUrl).filter(Boolean)
          : ['/src/assets/images/anchor_lifestyle_living_1795409089585.jpg'],
      videoUrl: String(input.videoUrl || '').trim(),
      countdownEnabled: input.countdownEnabled ?? true,
      countdownHours: Number(input.countdownHours ?? 12),
      countdownLanguage: sanitizeCountdownLanguage(input.countdownLanguage),
      countdownLabel:
        input.countdownLabel !== undefined
          ? String(input.countdownLabel).trim()
          : 'LIMITED TIME OFFER',
      socialProofText: String(
        input.socialProofText || 'গত ১২ ঘণ্টায় ৩০+ জন এই পণ্যটি অর্ডার করেছেন'
      ).trim(),
      checkoutTitle: String(
        input.checkoutTitle || 'অর্ডার করতে নিচের ফরমটি পূরণ করুন'
      ).trim(),
      checkoutSubtitle: String(input.checkoutSubtitle || 'শেষ ধাপ').trim(),
      billingLanguage: sanitizeBillingLanguage(input.billingLanguage),
      billingHeading: String(input.billingHeading || '').trim(),
      billingNameLabel: String(input.billingNameLabel || '').trim(),
      billingPhoneLabel: String(input.billingPhoneLabel || '').trim(),
      billingAddressLabel: String(input.billingAddressLabel || '').trim(),
      billingRegionLabel: String(input.billingRegionLabel || '').trim(),
      orderSummaryTitle: String(input.orderSummaryTitle || '').trim(),
      featuresTitle: String(input.featuresTitle || 'পণ্যের বিশেষ বৈশিষ্ট্য').trim(),
      features: Array.isArray(input.features) ? input.features : [],
      reviews: sanitizeReviewsList(input.reviews, true),
      faqs: Array.isArray(input.faqs) ? input.faqs : [],
      variants:
        Array.isArray(input.variants) && input.variants.length > 0
          ? input.variants
          : [
              {
                id: `var-${crypto.randomBytes(3).toString('hex')}`,
                name: 'Standard Edition',
                sku: 'SKU-001',
                image: '/src/assets/images/anchor_clock_black_1795409090018.jpg',
                regularPrice: 1490,
                offerPrice: 990,
                stock: 25,
              },
            ],
      shippingInsideLabel: String(
        input.shippingInsideLabel || 'ঢাকার সিটির মধ্যে:'
      ).trim(),
      shippingInsideFee: Number(input.shippingInsideFee ?? 80),
      shippingOutsideLabel: String(
        input.shippingOutsideLabel || 'ঢাকার বাইরে:'
      ).trim(),
      shippingOutsideFee: Number(input.shippingOutsideFee ?? 150),
      freeShippingThreshold: Number(input.freeShippingThreshold ?? 0),
      codEnabled: input.codEnabled ?? true,
      codNote: String(
        input.codNote ||
          'অর্ডার কনফার্ম করার পরে রিটার্ন বা ক্যান্সেল করলে অবশ্যই ডেলিভারি চার্জ দিতে হবে।'
      ).trim(),
      bkashEnabled: input.bkashEnabled ?? false,
      bkashNumber: String(input.bkashNumber || '').trim(),
      bkashNote: String(input.bkashNote || '').trim(),
      currencySymbol: String(input.currencySymbol || '৳').trim(),
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    if (newPage.isDefault) {
      db.pages.forEach((p) => {
        p.isDefault = false;
      });
    }

    db.pages.unshift(newPage);
    saveDb(db);
    res.status(201).json({ page: newPage });
  });

  // Admin: Update Landing Page
  app.put('/api/admin/pages/:id', requireAdmin, requirePageEditor, (req, res) => {
    const db = loadDb();
    const idx = db.pages.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Landing page not found.' });
      return;
    }

    const existing = db.pages[idx];
    const input = req.body as Partial<LandingPage>;
    const nextSlug = input.slug ? slugify(input.slug) : existing.slug;
    const conflict = db.pages.some(
      (p) => p.id !== existing.id && p.slug.toLowerCase() === nextSlug
    );
    if (conflict) {
      res.status(409).json({ error: 'Another landing page already uses this URL slug.' });
      return;
    }

    const nextAccent = sanitizeHexColor(input.accentColor, existing.accentColor);
    const updated: LandingPage = {
      ...existing,
      ...input,
      id: existing.id,
      slug: nextSlug,
      viewsCount: existing.viewsCount,
      createdAt: existing.createdAt,
      theme: sanitizeThemeId(input.theme, existing.theme),
      layoutVariant:
        input.layoutVariant !== undefined
          ? sanitizeLayoutVariant(input.layoutVariant)
          : existing.layoutVariant,
      brandDisplayMode:
        input.brandDisplayMode !== undefined
          ? sanitizeBrandDisplayMode(input.brandDisplayMode)
          : existing.brandDisplayMode || 'watermark',
      shopAddress:
        input.shopAddress !== undefined
          ? String(input.shopAddress || '').trim() || 'ঢাকা, বাংলাদেশ'
          : existing.shopAddress || 'ঢাকা, বাংলাদেশ',
      accentColor: nextAccent,
      headlineTextColor:
        input.headlineTextColor !== undefined
          ? sanitizeOptionalHexColor(input.headlineTextColor)
          : existing.headlineTextColor || '',
      headlineHighlightColor:
        input.headlineHighlightColor !== undefined
          ? sanitizeHexColor(input.headlineHighlightColor, nextAccent)
          : existing.headlineHighlightColor || nextAccent,
      headlineHighlightStyle:
        input.headlineHighlightStyle !== undefined
          ? sanitizeHighlightStyle(input.headlineHighlightStyle)
          : existing.headlineHighlightStyle || 'color',
      heroCtaColor: sanitizeHexColor(input.heroCtaColor, nextAccent),
      midCtaColor: sanitizeHexColor(input.midCtaColor, nextAccent),
      midCtaStyle: input.midCtaStyle === 'solid' ? 'solid' : 'dark',
      confirmCtaColor: sanitizeHexColor(input.confirmCtaColor, nextAccent),
      confirmCtaShape:
        input.confirmCtaShape !== undefined
          ? sanitizeConfirmButtonShape(input.confirmCtaShape)
          : existing.confirmCtaShape || 'rounded-rect',
      buttonAnimation:
        input.buttonAnimation !== undefined
          ? sanitizeButtonAnimation(input.buttonAnimation)
          : existing.buttonAnimation || 'sway',
      heroCtaAnimation:
        input.heroCtaAnimation !== undefined
          ? sanitizeButtonAnimation(input.heroCtaAnimation)
          : existing.heroCtaAnimation || 'sway',
      midCtaAnimation:
        input.midCtaAnimation !== undefined
          ? sanitizeButtonAnimation(input.midCtaAnimation)
          : existing.midCtaAnimation || 'tap-press',
      confirmCtaAnimation:
        input.confirmCtaAnimation !== undefined
          ? sanitizeButtonAnimation(input.confirmCtaAnimation)
          : existing.confirmCtaAnimation || 'ripple-ring',
      buttonGlowIntensity:
        input.buttonGlowIntensity !== undefined
          ? sanitizeGlowIntensity(input.buttonGlowIntensity)
          : existing.buttonGlowIntensity || 'strong',
      heroCtaGlow:
        input.heroCtaGlow !== undefined
          ? sanitizeGlowIntensity(input.heroCtaGlow)
          : existing.heroCtaGlow || existing.buttonGlowIntensity || 'strong',
      midCtaGlow:
        input.midCtaGlow !== undefined
          ? sanitizeGlowIntensity(input.midCtaGlow)
          : existing.midCtaGlow || existing.buttonGlowIntensity || 'strong',
      confirmCtaGlow:
        input.confirmCtaGlow !== undefined
          ? sanitizeGlowIntensity(input.confirmCtaGlow)
          : existing.confirmCtaGlow || existing.buttonGlowIntensity || 'strong',
      countdownLanguage:
        input.countdownLanguage !== undefined
          ? sanitizeCountdownLanguage(input.countdownLanguage)
          : existing.countdownLanguage || 'bn',
      countdownLabel:
        input.countdownLabel !== undefined
          ? String(input.countdownLabel).trim()
          : existing.countdownLabel ?? 'LIMITED TIME OFFER',
      billingLanguage:
        input.billingLanguage !== undefined
          ? sanitizeBillingLanguage(input.billingLanguage)
          : existing.billingLanguage || 'both',
      billingHeading:
        input.billingHeading !== undefined
          ? String(input.billingHeading || '').trim()
          : existing.billingHeading || '',
      billingNameLabel:
        input.billingNameLabel !== undefined
          ? String(input.billingNameLabel || '').trim()
          : existing.billingNameLabel || '',
      billingPhoneLabel:
        input.billingPhoneLabel !== undefined
          ? String(input.billingPhoneLabel || '').trim()
          : existing.billingPhoneLabel || '',
      billingAddressLabel:
        input.billingAddressLabel !== undefined
          ? String(input.billingAddressLabel || '').trim()
          : existing.billingAddressLabel || '',
      billingRegionLabel:
        input.billingRegionLabel !== undefined
          ? String(input.billingRegionLabel || '').trim()
          : existing.billingRegionLabel || '',
      orderSummaryTitle:
        input.orderSummaryTitle !== undefined
          ? String(input.orderSummaryTitle || '').trim()
          : existing.orderSummaryTitle || '',
      heroImages: Array.isArray(input.heroImages)
        ? input.heroImages.map(sanitizeImageUrl).filter(Boolean)
        : existing.heroImages,
      reviews: Array.isArray(input.reviews)
        ? sanitizeReviewsList(input.reviews, false)
        : existing.reviews,
      variants: Array.isArray(input.variants)
        ? input.variants.map((v, vIdx) => ({
            ...v,
            id: String(v.id || `var-${crypto.randomBytes(3).toString('hex')}-${vIdx}`),
            name: String(v.name || 'Standard Edition').trim(),
            sku: String(v.sku || `SKU-${vIdx + 1}`).trim(),
            image: sanitizeImageUrl(v.image) || existing.variants[0]?.image || '',
            regularPrice: Math.max(0, Math.round(Number(v.regularPrice) || 0)),
            offerPrice: Math.max(0, Math.round(Number(v.offerPrice) || 0)),
            stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
          }))
        : existing.variants,
      updatedAt: new Date().toISOString(),
    };

    if (updated.isDefault) {
      db.pages.forEach((p) => {
        p.isDefault = p.id === updated.id;
      });
    }

    pushPageRevisionSnapshot(db, existing);
    db.pages[idx] = updated;
    saveDb(db);
    res.json({ page: updated, pageUndoCounts: getPageUndoCounts(db) });
  });

  // Admin: Undo Last Saved Change on a Specific Landing Page
  app.post('/api/admin/pages/:id/undo', requireAdmin, requirePageEditor, (req, res) => {
    const db = loadDb();
    const idx = db.pages.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজটি খুঁজে পাওয়া যায়নি।' });
      return;
    }
    const existing = db.pages[idx];
    const stack = db.pageHistory?.[existing.id];
    if (!Array.isArray(stack) || stack.length === 0) {
      res.status(400).json({ error: 'এই পেজটির জন্য আনডু করার মতো কোনো পূর্বের সংস্করণ নেই।' });
      return;
    }

    const [previousRevision, ...remaining] = stack;
    db.pageHistory = {
      ...(db.pageHistory || {}),
      [existing.id]: remaining,
    };

    let safeSlug = previousRevision.slug || existing.slug;
    if (
      db.pages.some(
        (p) => p.id !== existing.id && p.slug.toLowerCase() === safeSlug.toLowerCase()
      )
    ) {
      safeSlug = existing.slug;
    }

    const restoredPage: LandingPage = {
      ...previousRevision,
      id: existing.id,
      slug: safeSlug,
      isDefault: existing.isDefault,
      viewsCount: existing.viewsCount,
      updatedAt: new Date().toISOString(),
    };
    db.pages[idx] = restoredPage;
    saveDb(db);
    res.json({
      page: restoredPage,
      pageUndoCounts: getPageUndoCounts(db),
      message: `“${restoredPage.brandName}” আগের সেভ করা অবস্থায় সফলভাবে আনডু করা হয়েছে।`,
    });
  });

  // Admin: Quick Reset a Single Landing Page to Default Template (Undoable)
  app.post('/api/admin/pages/:id/reset', requireAdmin, requirePageEditor, (req, res) => {
    const db = loadDb();
    const idx = db.pages.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ল্যান্ডিং পেজটি খুঁজে পাওয়া যায়নি।' });
      return;
    }
    const existing = db.pages[idx];
    pushPageRevisionSnapshot(db, existing);
    const freshDefaults = createInitialState();
    const matchingSeed =
      freshDefaults.pages.find((sp) => sp.id === existing.id) || freshDefaults.pages[0];
    const now = new Date().toISOString();
    const resetPage: LandingPage = {
      ...JSON.parse(JSON.stringify(matchingSeed)),
      id: existing.id,
      slug: existing.slug,
      isDefault: existing.isDefault,
      viewsCount: existing.viewsCount,
      createdAt: existing.createdAt,
      updatedAt: now,
    };
    db.pages[idx] = resetPage;
    saveDb(db);
    res.json({
      page: resetPage,
      pageUndoCounts: getPageUndoCounts(db),
      message: `“${existing.brandName}” ডিফল্ট ডিজাইনে রিসেট হয়েছে — প্রয়োজনে আনডু বাটনে ক্লিক করে আগের ডিজাইনে ফিরতে পারবেন।`,
    });
  });

  // Admin: Set Default Root Landing Page
  app.post('/api/admin/pages/:id/set-default', requireAdmin, requirePageEditor, (req, res) => {
    const db = loadDb();
    const target = db.pages.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Landing page not found.' });
      return;
    }
    db.pages.forEach((p) => {
      p.isDefault = p.id === target.id;
      if (p.id === target.id) {
        p.status = 'active';
      }
    });
    saveDb(db);
    res.json({ pages: db.pages });
  });

  // Admin: Duplicate Landing Page
  app.post('/api/admin/pages/:id/duplicate', requireAdmin, requirePageEditor, (req, res) => {
    const db = loadDb();
    const source = db.pages.find((p) => p.id === req.params.id);
    if (!source) {
      res.status(404).json({ error: 'Landing page not found.' });
      return;
    }
    let copySlug = `${source.slug}-copy`;
    let n = 2;
    while (db.pages.some((p) => p.slug === copySlug)) {
      copySlug = `${source.slug}-copy-${n++}`;
    }
    const now = new Date().toISOString();
    const cloned: LandingPage = {
      ...JSON.parse(JSON.stringify(source)),
      id: `page-${crypto.randomBytes(4).toString('hex')}`,
      slug: copySlug,
      isDefault: false,
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    db.pages.unshift(cloned);
    saveDb(db);
    res.status(201).json({ page: cloned });
  });

  // Admin: Move Landing Page to Trash Box
  app.delete('/api/admin/pages/:id', requireAdmin, requirePageEditor, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    if (db.pages.length <= 1) {
      res.status(400).json({ error: 'কমপক্ষে একটি ল্যান্ডিং পেজ সক্রিয় থাকতে হবে।' });
      return;
    }
    const idx = db.pages.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Landing page not found.' });
      return;
    }
    const removed = db.pages.splice(idx, 1)[0];
    const archivedPage: LandingPage = { ...removed, isDefault: false };
    if (removed.isDefault && db.pages[0]) {
      db.pages[0].isDefault = true;
    }
    const trashEntry = pushToTrash(db, {
      id: `trash-${crypto.randomBytes(4).toString('hex')}`,
      type: 'page',
      title: removed.brandName,
      subtitle: `/p/${removed.slug} · ${removed.variants.length}টি ভ্যারিয়েন্ট`,
      deletedAt: new Date().toISOString(),
      deletedBy: req.adminSession?.userName || 'Admin',
      payload: archivedPage,
    });
    saveDb(db);
    res.json({ ok: true, trashItem: sanitizeTrashItemForClient(trashEntry) });
  });

  // Admin: Update Order
  app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const validStatuses: OrderStatus[] = [
      'pending',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled',
      'returned',
    ];
    const prevStatus = order.status;
    const nextStatus =
      req.body?.status && validStatuses.includes(req.body.status)
        ? (req.body.status as OrderStatus)
        : prevStatus;

    const isStockReleased = (s: OrderStatus) =>
      s === 'cancelled' || s === 'returned';
    const wasReleased = isStockReleased(prevStatus);
    const willBeReleased = isStockReleased(nextStatus);

    if (wasReleased !== willBeReleased) {
      const page = db.pages.find((p) => p.id === order.pageId);
      const variant = page?.variants.find((v) => v.id === order.variantId);
      if (variant) {
        if (!wasReleased && willBeReleased) {
          variant.stock += order.quantity;
          page!.updatedAt = new Date().toISOString();
        } else if (wasReleased && !willBeReleased) {
          if (variant.stock < order.quantity) {
            res.status(400).json({
              error: `স্টকে পর্যাপ্ত পণ্য নেই (${variant.stock} পিস অবশিষ্ট)। অর্ডারটি পুনরায় সক্রিয় করতে আগে স্টক বাড়ান।`,
            });
            return;
          }
          variant.stock -= order.quantity;
          page!.updatedAt = new Date().toISOString();
        }
      }
    }

    order.status = nextStatus;
    if (typeof req.body?.adminNote === 'string') {
      order.adminNote = req.body.adminNote.slice(0, 500);
    }

    const pluginsSnapshot = mergePluginsWithDefaults(db.plugins);
    const updatedPagesSnapshot = db.pages;
    // Save BEFORE async notifications so concurrent team/page mutations are never overwritten
    saveDb(db);

    const hasStatusTelegramBot =
      (pluginsSnapshot.telegram.enabled && pluginsSnapshot.telegram.notifyOnStatusChange) ||
      (pluginsSnapshot.telegram.extraBots || []).some(
        (b) => b.enabled && b.notifyOnStatusChange
      );
    if (hasStatusTelegramBot && prevStatus !== order.status) {
      await dispatchTelegramNotification(
        pluginsSnapshot,
        `📦 অর্ডার আপডেট (#${order.id})\nস্ট্যাটাস: *${order.status.toUpperCase()}*\nক্রেতা: ${order.customerName} (${order.customerPhone})`,
        { isStatusChange: true }
      );
    }

    if (
      pluginsSnapshot.whatsappApi.enabled &&
      pluginsSnapshot.whatsappApi.notifyOnStatusChange &&
      prevStatus !== order.status
    ) {
      const statusText = `📦 অর্ডার আপডেট (#${order.id})\n${order.brandName}: আপনার অর্ডারের বর্তমান অবস্থা *${order.status.toUpperCase()}*।\nপণ্য: ${order.variantName} × ${order.quantity} (${order.grandTotal}৳)`;
      if (pluginsSnapshot.whatsappApi.adminPhone.trim()) {
        await dispatchWhatsappNotification(pluginsSnapshot, statusText, {
          order,
          event: 'order_status_admin',
        });
      }
      if (pluginsSnapshot.whatsappApi.notifyCustomerOnOrder) {
        await dispatchWhatsappNotification(pluginsSnapshot, statusText, {
          recipients: [order.customerPhone],
          order,
          event: 'order_status_customer',
        });
      }
    }

    res.json({ order, pages: updatedPagesSnapshot });
  });

  // Admin: Resend Order Receipt to Telegram
  app.post('/api/admin/orders/:id/telegram', requireAdmin, async (req, res) => {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const page = db.pages.find((p) => p.id === order.pageId);
    const variant = page?.variants.find((v) => v.id === order.variantId);
    const msgText = formatTelegramMessage(
      db.plugins.telegram.customTemplate,
      order,
      { sku: variant?.sku, remainingStock: variant?.stock }
    );
    const tgResult = await dispatchTelegramNotification(db.plugins, msgText);
    order.telegramStatus = tgResult.ok ? 'sent' : 'failed';
    order.telegramError = tgResult.ok ? undefined : tgResult.error;
    saveDb(db);
    if (!tgResult.ok) {
      res.status(400).json({ order, error: tgResult.error });
      return;
    }
    res.json({ order });
  });

  // Admin: Send / Resend Order Notification via WhatsApp API
  app.post('/api/admin/orders/:id/whatsapp', requireAdmin, async (req, res) => {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const plugins = mergePluginsWithDefaults(db.plugins);
    const page = db.pages.find((p) => p.id === order.pageId);
    const variant = page?.variants.find((v) => v.id === order.variantId);
    const target = req.body?.target === 'customer' ? 'customer' : 'admin';

    const msgText =
      target === 'customer'
        ? `অর্ডার কনফার্মেশন (#${order.id})\n${order.brandName}: প্রিয় ${order.customerName}, আপনার ${order.variantName} (×${order.quantity}) অর্ডারটি বর্তমানে "${order.status}" অবস্থায় রয়েছে। মোট: ${order.grandTotal}৳।`
        : formatTelegramMessage(plugins.whatsappApi.customTemplate, order, {
            sku: variant?.sku,
            remainingStock: variant?.stock,
          });

    const waResult = await dispatchWhatsappNotification(plugins, msgText, {
      recipients:
        target === 'customer'
          ? [order.customerPhone]
          : plugins.whatsappApi.adminPhone.trim()
            ? undefined
            : [order.customerPhone],
      order,
      event: target === 'customer' ? 'manual_customer_whatsapp' : 'manual_admin_whatsapp',
    });

    order.whatsappStatus = waResult.ok ? 'sent' : 'failed';
    order.whatsappError = waResult.ok ? undefined : waResult.error;
    saveDb(db);
    if (!waResult.ok) {
      res.status(400).json({ order, error: waResult.error });
      return;
    }
    res.json({ order });
  });

  // Admin: Move Order to Trash Box
  app.delete('/api/admin/orders/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const idx = db.orders.findIndex((o) => o.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const [removed] = db.orders.splice(idx, 1);

    // Restore stock when an active order is deleted/moved to trash
    if (removed.status !== 'cancelled' && removed.status !== 'returned') {
      const page = db.pages.find((p) => p.id === removed.pageId);
      const variant = page?.variants.find((v) => v.id === removed.variantId);
      if (variant) {
        variant.stock += removed.quantity;
        page!.updatedAt = new Date().toISOString();
      }
    }

    const trashEntry = pushToTrash(db, {
      id: `trash-${crypto.randomBytes(4).toString('hex')}`,
      type: 'order',
      title: `#${removed.id} — ${removed.customerName}`,
      subtitle: `${removed.customerPhone} · ${removed.variantName} × ${removed.quantity} (${removed.grandTotal}৳)`,
      deletedAt: new Date().toISOString(),
      deletedBy: req.adminSession?.userName || 'Admin',
      payload: removed,
    });
    saveDb(db);
    res.json({
      ok: true,
      trashItem: sanitizeTrashItemForClient(trashEntry),
      pages: db.pages,
    });
  });

  // Admin: Restore Item from Trash Box (Undo Delete)
  app.post('/api/admin/trash/:id/restore', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const list = db.trash || [];
    const idx = list.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ডিলিট বক্সে আইটেমটি পাওয়া যায়নি।' });
      return;
    }
    const item = list[idx];
    if (!canAccessTrashType(req.adminSession!.role, item.type)) {
      res.status(403).json({ error: 'এই আইটেমটি রিস্টোর করার অনুমতি আপনার নেই।' });
      return;
    }

    if (item.type === 'order') {
      const orderPayload = { ...(item.payload as Order) };
      if (orderPayload.status !== 'cancelled' && orderPayload.status !== 'returned') {
        const page = db.pages.find((p) => p.id === orderPayload.pageId);
        const variant = page?.variants.find((v) => v.id === orderPayload.variantId);
        if (variant) {
          if (variant.stock < orderPayload.quantity) {
            res.status(400).json({
              error: `এই অর্ডারটি আনডু করতে পর্যাপ্ত স্টক নেই (${variant.stock} পিস অবশিষ্ট)। আগে স্টক বাড়িয়ে তারপর আনডু করুন।`,
            });
            return;
          }
          variant.stock -= orderPayload.quantity;
          page!.updatedAt = new Date().toISOString();
        }
      }
      if (db.orders.some((o) => o.id === orderPayload.id)) {
        orderPayload.id = `${orderPayload.id}-R${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      }
      db.orders.unshift(orderPayload);
      db.orders.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      list.splice(idx, 1);
      db.trash = list;
      saveDb(db);
      res.json({
        ok: true,
        restoredType: 'order',
        order: orderPayload,
        pages: db.pages,
      });
      return;
    }

    if (item.type === 'page') {
      const pagePayload = { ...(item.payload as LandingPage) };
      if (db.pages.some((p) => p.id === pagePayload.id)) {
        pagePayload.id = `page-${crypto.randomBytes(4).toString('hex')}`;
      }
      let nextSlug = pagePayload.slug;
      let counter = 2;
      while (db.pages.some((p) => p.slug.toLowerCase() === nextSlug.toLowerCase())) {
        nextSlug = `${pagePayload.slug}-restored${counter > 2 ? `-${counter}` : ''}`;
        counter++;
      }
      pagePayload.slug = nextSlug;
      pagePayload.isDefault = db.pages.length === 0;
      pagePayload.updatedAt = new Date().toISOString();
      db.pages.unshift(pagePayload);
      list.splice(idx, 1);
      db.trash = list;
      saveDb(db);
      res.json({
        ok: true,
        restoredType: 'page',
        page: pagePayload,
        pages: db.pages,
      });
      return;
    }

    if (item.type === 'team-user') {
      const userPayload = { ...(item.payload as StoredAdminUser) };
      const users = db.adminUsers || [];
      if (users.some((u) => u.email.toLowerCase() === userPayload.email.toLowerCase())) {
        res.status(409).json({
          error: 'এই ইমেইল দিয়ে আগেই একটি অ্যাক্টিভ বা পেন্ডিং অ্যাকাউন্ট রয়েছে।',
        });
        return;
      }
      db.adminUsers = [userPayload, ...users];
      list.splice(idx, 1);
      db.trash = list;
      saveDb(db);
      res.json({
        ok: true,
        restoredType: 'team-user',
        user: toPublicAdminUser(userPayload),
      });
      return;
    }

    res.status(400).json({ error: 'Unknown trash item type.' });
  });

  // Admin: Permanently Delete Single Trash Item
  app.delete('/api/admin/trash/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const list = db.trash || [];
    const idx = list.findIndex((item) => item.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Trash item not found.' });
      return;
    }
    const item = list[idx];
    if (!canAccessTrashType(req.adminSession!.role, item.type)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    list.splice(idx, 1);
    db.trash = list;
    saveDb(db);
    res.json({ ok: true });
  });

  // Admin: Update Plugin Settings (Owner only)
  app.put('/api/admin/plugins', requireAdmin, requireOwner, (req, res) => {
    const db = loadDb();
    db.plugins = mergePluginsWithDefaults(db.plugins);
    const incoming = req.body as Partial<PluginSettings>;

    if (incoming.telegram) {
      const nextToken = incoming.telegram.botToken?.trim();
      const shouldUpdateToken =
        nextToken !== undefined &&
        nextToken !== '' &&
        !nextToken.includes('••••');
      const existingExtras = db.plugins.telegram.extraBots || [];
      const incomingExtras = Array.isArray(incoming.telegram.extraBots)
        ? incoming.telegram.extraBots
        : existingExtras;
      const sanitizedExtraBots = incomingExtras.map((bot, idx) => {
        const botId = String(bot?.id || `tg-bot-${crypto.randomBytes(3).toString('hex')}-${idx + 2}`);
        const prevBot = existingExtras.find((eb) => eb.id === botId);
        const nextBotToken = typeof bot?.botToken === 'string' ? bot.botToken.trim() : '';
        const shouldUpdateBotToken =
          nextBotToken !== '' && !nextBotToken.includes('••••');
        return {
          id: botId,
          label: String(bot?.label || `অতিরিক্ত বট ${idx + 2}`).trim() || `অতিরিক্ত বট ${idx + 2}`,
          enabled: bot?.enabled !== false,
          botToken: bot?.clearBotToken
            ? ''
            : shouldUpdateBotToken
              ? nextBotToken
              : prevBot?.botToken || '',
          chatId: String(bot?.chatId ?? prevBot?.chatId ?? '').trim(),
          notifyOnStatusChange: Boolean(bot?.notifyOnStatusChange),
        };
      });

      db.plugins.telegram = {
        ...db.plugins.telegram,
        enabled: Boolean(incoming.telegram.enabled),
        chatId: String(incoming.telegram.chatId ?? db.plugins.telegram.chatId).trim(),
        customTemplate: String(
          incoming.telegram.customTemplate ?? db.plugins.telegram.customTemplate
        ),
        notifyOnStatusChange: Boolean(incoming.telegram.notifyOnStatusChange),
        botToken: incoming.telegram.clearBotToken
          ? ''
          : shouldUpdateToken
            ? nextToken
            : db.plugins.telegram.botToken || '',
        extraBots: sanitizedExtraBots,
      };
    }

    if (incoming.whatsappApi) {
      const provider =
        incoming.whatsappApi.provider === 'cloud-api' ||
        incoming.whatsappApi.provider === 'webhook'
          ? incoming.whatsappApi.provider
          : 'callmebot';
      const webhookUrl = String(
        incoming.whatsappApi.webhookUrl ?? db.plugins.whatsappApi.webhookUrl
      ).trim();
      if (provider === 'webhook' && webhookUrl && !isSafeExternalWebhookUrl(webhookUrl)) {
        res.status(400).json({
          error: 'Custom WhatsApp Webhook URL অবশ্যই বৈধ পাবলিক https:// বা http:// হতে হবে।',
        });
        return;
      }
      const nextAccessToken = incoming.whatsappApi.accessToken?.trim();
      const shouldUpdateAccessToken =
        nextAccessToken !== undefined &&
        nextAccessToken !== '' &&
        !nextAccessToken.includes('••••');
      const nextApiKey = incoming.whatsappApi.apiKey?.trim();
      const shouldUpdateApiKey =
        nextApiKey !== undefined &&
        nextApiKey !== '' &&
        !nextApiKey.includes('••••');

      db.plugins.whatsappApi = {
        ...db.plugins.whatsappApi,
        enabled: Boolean(incoming.whatsappApi.enabled),
        provider,
        adminPhone: String(
          incoming.whatsappApi.adminPhone ?? db.plugins.whatsappApi.adminPhone
        ).trim(),
        phoneNumberId: String(
          incoming.whatsappApi.phoneNumberId ?? db.plugins.whatsappApi.phoneNumberId
        ).trim(),
        accessToken: incoming.whatsappApi.clearAccessToken
          ? ''
          : shouldUpdateAccessToken
            ? nextAccessToken
            : db.plugins.whatsappApi.accessToken || '',
        apiKey: incoming.whatsappApi.clearApiKey
          ? ''
          : shouldUpdateApiKey
            ? nextApiKey
            : db.plugins.whatsappApi.apiKey || '',
        webhookUrl,
        templateName: String(
          incoming.whatsappApi.templateName ?? db.plugins.whatsappApi.templateName
        ).trim(),
        templateLanguage: String(
          incoming.whatsappApi.templateLanguage ??
            db.plugins.whatsappApi.templateLanguage
        ).trim() || 'en',
        notifyAdminOnOrder: Boolean(incoming.whatsappApi.notifyAdminOnOrder),
        notifyCustomerOnOrder: Boolean(incoming.whatsappApi.notifyCustomerOnOrder),
        notifyOnStatusChange: Boolean(incoming.whatsappApi.notifyOnStatusChange),
        customTemplate: String(
          incoming.whatsappApi.customTemplate ??
            db.plugins.whatsappApi.customTemplate
        ),
      };
    }

    if (incoming.duplicateGuard) {
      db.plugins.duplicateGuard = {
        ...db.plugins.duplicateGuard,
        ...incoming.duplicateGuard,
        cooldownHours: Math.max(1, Number(incoming.duplicateGuard.cooldownHours) || 24),
        blockedPhones: Array.isArray(incoming.duplicateGuard.blockedPhones)
          ? incoming.duplicateGuard.blockedPhones.map((p) => p.trim()).filter(Boolean)
          : db.plugins.duplicateGuard.blockedPhones,
      };
    }

    if (incoming.pixelTracking) {
      db.plugins.pixelTracking = {
        ...db.plugins.pixelTracking,
        ...incoming.pixelTracking,
      };
    }

    if (incoming.bdPhoneValidator) {
      db.plugins.bdPhoneValidator = {
        ...db.plugins.bdPhoneValidator,
        ...incoming.bdPhoneValidator,
      };
    }

    if (incoming.whatsappConfirm) {
      db.plugins.whatsappConfirm = {
        ...db.plugins.whatsappConfirm,
        ...incoming.whatsappConfirm,
      };
    }

    if (incoming.stickyOrderBar) {
      db.plugins.stickyOrderBar = {
        ...db.plugins.stickyOrderBar,
        ...incoming.stickyOrderBar,
      };
    }

    if (incoming.orderConsolidator) {
      db.plugins.orderConsolidator = {
        ...db.plugins.orderConsolidator,
        enabled: Boolean(incoming.orderConsolidator.enabled),
        mergeSamePhone: Boolean(incoming.orderConsolidator.mergeSamePhone),
        includeAddonsInPacking: Boolean(
          incoming.orderConsolidator.includeAddonsInPacking
        ),
        defaultStatusScope:
          incoming.orderConsolidator.defaultStatusScope === 'all'
            ? 'all'
            : incoming.orderConsolidator.defaultStatusScope === 'active'
              ? 'active'
              : 'pending-confirmed',
      };
    }

    if (incoming.promoBanner) {
      db.plugins.promoBanner = {
        ...db.plugins.promoBanner,
        enabled: Boolean(incoming.promoBanner.enabled),
        text: String(incoming.promoBanner.text ?? db.plugins.promoBanner.text).trim(),
        bgColor: String(
          incoming.promoBanner.bgColor ?? db.plugins.promoBanner.bgColor
        ).trim() || '#111827',
        textColor: String(
          incoming.promoBanner.textColor ?? db.plugins.promoBanner.textColor
        ).trim() || '#FFFFFF',
        showFreeShippingProgress: Boolean(
          incoming.promoBanner.showFreeShippingProgress
        ),
      };
    }

    if (incoming.couponCode) {
      db.plugins.couponCode = {
        ...db.plugins.couponCode,
        enabled: Boolean(incoming.couponCode.enabled),
        code: String(incoming.couponCode.code ?? db.plugins.couponCode.code)
          .trim()
          .toUpperCase(),
        discountType:
          incoming.couponCode.discountType === 'percent' ? 'percent' : 'fixed',
        discountValue: Math.max(
          0,
          Number(incoming.couponCode.discountValue) || 0
        ),
        minOrderAmount: Math.max(
          0,
          Number(incoming.couponCode.minOrderAmount) || 0
        ),
        helperText: String(
          incoming.couponCode.helperText ?? db.plugins.couponCode.helperText
        ).trim(),
      };
    }

    if (incoming.urgencyAlerts) {
      db.plugins.urgencyAlerts = {
        ...db.plugins.urgencyAlerts,
        enabled: Boolean(incoming.urgencyAlerts.enabled),
        lowStockThreshold: Math.max(
          1,
          Math.min(100, Number(incoming.urgencyAlerts.lowStockThreshold) || 12)
        ),
        lowStockLabel: String(
          incoming.urgencyAlerts.lowStockLabel ??
            db.plugins.urgencyAlerts.lowStockLabel
        ).trim(),
        liveOrderToastEnabled: Boolean(
          incoming.urgencyAlerts.liveOrderToastEnabled
        ),
      };
    }

    if (incoming.googleSheetsExport) {
      db.plugins.googleSheetsExport = {
        ...db.plugins.googleSheetsExport,
        enabled: Boolean(incoming.googleSheetsExport.enabled),
        defaultSpreadsheetId: String(
          incoming.googleSheetsExport.defaultSpreadsheetId ??
            db.plugins.googleSheetsExport.defaultSpreadsheetId
        ).trim(),
        defaultSpreadsheetTitle: String(
          incoming.googleSheetsExport.defaultSpreadsheetTitle ??
            db.plugins.googleSheetsExport.defaultSpreadsheetTitle
        ).trim() || 'Orders Report',
        includeSummaryTab: Boolean(
          incoming.googleSheetsExport.includeSummaryTab
        ),
        includeCourierTab: Boolean(
          incoming.googleSheetsExport.includeCourierTab
        ),
        lastExportedAt:
          incoming.googleSheetsExport.lastExportedAt ??
          db.plugins.googleSheetsExport.lastExportedAt,
        lastSpreadsheetUrl:
          incoming.googleSheetsExport.lastSpreadsheetUrl ??
          db.plugins.googleSheetsExport.lastSpreadsheetUrl,
      };
    }

    saveDb(db);
    res.json({ plugins: sanitizePluginsForAdmin(db.plugins) });
  });

  // Admin: Send Real Telegram Test Notification (supports Primary or Extra Bot)
  app.post('/api/admin/plugins/telegram/test', requireAdmin, requireOwner, async (req, res) => {
    const db = loadDb();
    const merged = mergePluginsWithDefaults(db.plugins);
    const botId = String(req.body?.botId || '').trim();
    const overrideToken = String(req.body?.botToken || '').trim();
    const overrideChatId = String(req.body?.chatId || '').trim();

    let resolvedToken = '';
    let resolvedChatId = '';
    let botLabel = 'প্রাইমারি বট';

    if (botId && botId !== 'primary') {
      const targetBot = (merged.telegram.extraBots || []).find((b) => b.id === botId);
      botLabel = targetBot?.label || 'অতিরিক্ত বট';
      resolvedToken =
        overrideToken && !overrideToken.includes('••••')
          ? overrideToken
          : targetBot?.botToken || '';
      resolvedChatId = overrideChatId || targetBot?.chatId || '';
    } else {
      resolvedToken =
        overrideToken && !overrideToken.includes('••••')
          ? overrideToken
          : process.env.TELEGRAM_BOT_TOKEN?.trim() || merged.telegram.botToken || '';
      resolvedChatId =
        overrideChatId ||
        merged.telegram.chatId ||
        process.env.TELEGRAM_CHAT_ID?.trim() ||
        '';
    }

    const result = await sendTestTelegramBot(
      resolvedToken,
      resolvedChatId,
      `✅ *Telegram Bot Connected! (${botLabel})*\nআপনার স্টোর থেকে এখন থেকে প্রতিটি নতুন অর্ডারের রিসিট সরাসরি এখানে চলে আসবে।\nসময়: ${new Date().toLocaleString('en-GB')}`
    );

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, message: `${botLabel}-এ টেস্ট মেসেজ পাঠানো হয়েছে!` });
  });

  // Admin: Send Real WhatsApp API Test Notification (Owner only)
  app.post('/api/admin/plugins/whatsapp/test', requireAdmin, requireOwner, async (req, res) => {
    const db = loadDb();
    const merged = mergePluginsWithDefaults(db.plugins);
    const body = (req.body || {}) as Record<string, unknown>;

    const provider =
      body.provider === 'cloud-api' || body.provider === 'webhook'
        ? body.provider
        : body.provider === 'callmebot'
          ? 'callmebot'
          : merged.whatsappApi.provider;

    const overrideToken = String(body.accessToken || '').trim();
    const overrideApiKey = String(body.apiKey || '').trim();
    const overrideWebhook = String(body.webhookUrl ?? merged.whatsappApi.webhookUrl).trim();

    if (provider === 'webhook' && (!overrideWebhook || !isSafeExternalWebhookUrl(overrideWebhook))) {
      res.status(400).json({
        error: 'সঠিক ও নিরাপদ Custom WhatsApp Webhook URL দিন (https://...)।',
      });
      return;
    }

    const tempPlugins: PluginSettings = {
      ...merged,
      whatsappApi: {
        ...merged.whatsappApi,
        provider,
        adminPhone: String(body.adminPhone ?? merged.whatsappApi.adminPhone).trim(),
        phoneNumberId: String(body.phoneNumberId ?? merged.whatsappApi.phoneNumberId).trim(),
        accessToken:
          overrideToken && !overrideToken.includes('••••')
            ? overrideToken
            : merged.whatsappApi.accessToken,
        apiKey:
          overrideApiKey && !overrideApiKey.includes('••••')
            ? overrideApiKey
            : merged.whatsappApi.apiKey,
        webhookUrl: overrideWebhook,
        templateName: String(body.templateName ?? merged.whatsappApi.templateName).trim(),
        templateLanguage: String(body.templateLanguage ?? merged.whatsappApi.templateLanguage).trim() || 'en',
      },
    };

    const result = await dispatchWhatsappNotification(
      tempPlugins,
      `✅ WhatsApp Order API Connected!\nএখন থেকে আপনার ওয়েবসাইটে নতুন অর্ডার আসলে সরাসরি হোয়াটসঅ্যাপে নোটিফিকেশন চলে আসবে।\nসময়: ${new Date().toLocaleString('en-GB')}`,
      { event: 'whatsapp_test' }
    );

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, message: 'হোয়াটসঅ্যাপে টেস্ট মেসেজ পাঠানো হয়েছে!' });
  });

  // Admin: Secure Image Upload
  app.post('/api/admin/upload', requireAdmin, requirePageEditor, (req, res) => {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl
    );
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPG, and WEBP images are supported.' });
      return;
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (isServerlessRuntime()) {
      if (buffer.length > 4 * 1024 * 1024) {
        res.status(400).json({ error: 'Image file size must be under 4MB on serverless hosting.' });
        return;
      }
      res.status(201).json({ url: dataUrl });
      return;
    }
    if (buffer.length > 12 * 1024 * 1024) {
      res.status(400).json({ error: 'Image file size must be under 12MB.' });
      return;
    }
    const filename = `img-${crypto.randomUUID()}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }
    ensureUploadsDir();
    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ url: `/uploads/${filename}` });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    const apiErr = err as { type?: string; status?: number };
    if (apiErr?.type === 'entity.too.large' || apiErr?.status === 413) {
      res.status(413).json({
        error: 'ফাইল বা তথ্যের সাইজ অনেক বড় হয়েছে (সর্বোচ্চ ২৫ এমবি)। দয়া করে ছোট সাইজের ফাইল আপলোড করুন।',
      });
      return;
    }
    if (apiErr?.type === 'entity.parse.failed' && req.path.startsWith('/api/')) {
      res.status(400).json({ error: 'অবৈধ JSON রিকোয়েস্ট ফরম্যাট।' });
      return;
    }
    next(err);
  });

  return app;
}

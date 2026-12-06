export type ThemeId =
  | 'flame-funnel'
  | 'emerald-trust'
  | 'obsidian-luxury'
  | 'cobalt-direct'
  | 'crimson-flash'
  | 'minimal-nordic';

export type LayoutVariant =
  | 'classic-center'
  | 'split-left'
  | 'split-right'
  | 'editorial-minimal';

export type HeadlineHighlightStyle =
  | 'color'
  | 'badge'
  | 'underline'
  | 'gradient';

export type ButtonAnimationType =
  | 'sway'
  | 'tap-press'
  | 'heartbeat'
  | 'ripple-ring'
  | 'shimmer'
  | 'pulse-glow'
  | 'bounce'
  | 'none';

export type BrandDisplayMode = 'watermark' | 'minimal' | 'hidden';
export type BillingLanguage = 'bn' | 'en' | 'both' | 'custom';
export type ConfirmButtonShape = 'rounded-rect' | 'soft-box' | 'pill';
export type CountdownLanguage = 'bn' | 'en';
export type ButtonGlowIntensity = 'soft' | 'strong' | 'none';
export type HighlightOfferPlacement =
  | 'above-order-summary'
  | 'below-variants'
  | 'before-confirm-btn'
  | 'below-offer-box';

export interface HighlightOffer {
  id: string;
  enabled: boolean;
  badgeText: string;
  title: string;
  image: string;
  regularPrice: number;
  offerPrice: number;
  promptText: string;
  buttonText: string;
  selectedButtonText: string;
  confirmationNote?: string;
  placement: HighlightOfferPlacement;
  targetMode: 'all' | 'selected';
  targetPageIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderBumpAddon {
  id: string;
  title: string;
  image: string;
  regularPrice: number;
  offerPrice: number;
  discount: number;
  quantity: number;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export interface ProductVariant {
  id: string;
  name: string;
  sku: string;
  image: string;
  regularPrice: number;
  offerPrice: number;
  stock: number;
}

export interface PageFeature {
  title: string;
  detail: string;
}

export interface PageReview {
  name: string;
  location: string;
  rating: number;
  comment: string;
  gender?: 'male' | 'female';
  avatarUrl?: string;
}

export interface PageFaq {
  question: string;
  answer: string;
}

export interface LandingPage {
  id: string;
  slug: string;
  isDefault: boolean;
  status: 'active' | 'draft';
  theme: ThemeId;
  layoutVariant?: LayoutVariant;
  accentColor: string;
  brandName: string;
  brandDisplayMode?: BrandDisplayMode;
  shopAddress?: string;
  brandPhone: string;
  whatsappNumber: string;
  kickerText: string;
  headline: string;
  headlineHighlight: string;
  headlineTextColor?: string;
  headlineHighlightColor?: string;
  headlineHighlightStyle?: HeadlineHighlightStyle;
  subheadline: string;
  ctaText: string;
  showHeroCta?: boolean;
  heroCtaColor?: string;
  showMidCta?: boolean;
  midCtaText?: string;
  midCtaColor?: string;
  midCtaStyle?: 'dark' | 'solid';
  confirmCtaText?: string;
  confirmCtaColor?: string;
  confirmCtaShape?: ConfirmButtonShape;
  buttonAnimation?: ButtonAnimationType;
  heroCtaAnimation?: ButtonAnimationType;
  midCtaAnimation?: ButtonAnimationType;
  confirmCtaAnimation?: ButtonAnimationType;
  buttonGlowIntensity?: ButtonGlowIntensity;
  heroCtaGlow?: ButtonGlowIntensity;
  midCtaGlow?: ButtonGlowIntensity;
  confirmCtaGlow?: ButtonGlowIntensity;
  trustPoints: string[];
  heroImages: string[];
  videoUrl: string;
  countdownEnabled: boolean;
  countdownHours: number;
  countdownLanguage?: CountdownLanguage;
  countdownLabel?: string;
  socialProofText: string;
  checkoutTitle: string;
  checkoutSubtitle: string;
  billingLanguage?: BillingLanguage;
  billingHeading?: string;
  billingNameLabel?: string;
  billingPhoneLabel?: string;
  billingAddressLabel?: string;
  billingRegionLabel?: string;
  orderSummaryTitle?: string;
  featuresTitle: string;
  features: PageFeature[];
  reviews: PageReview[];
  faqs: PageFaq[];
  variants: ProductVariant[];
  shippingInsideLabel: string;
  shippingInsideFee: number;
  shippingOutsideLabel: string;
  shippingOutsideFee: number;
  freeShippingThreshold: number;
  codEnabled: boolean;
  codNote: string;
  bkashEnabled: boolean;
  bkashNumber: string;
  bkashNote: string;
  currencySymbol: string;
  viewsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Order {
  id: string;
  pageId: string;
  pageSlug: string;
  brandName: string;
  customerName: string;
  customerPhone: string;
  streetAddress: string;
  countryRegion: string;
  variantId: string;
  variantName: string;
  variantImage: string;
  quantity: number;
  unitRegularPrice: number;
  unitOfferPrice: number;
  addonItems?: OrderBumpAddon[];
  shippingZone: 'inside' | 'outside';
  shippingLabel: string;
  shippingFee: number;
  discountTotal: number;
  grandTotal: number;
  paymentMethod: 'cod' | 'bkash';
  bkashTrxId?: string;
  status: OrderStatus;
  adminNote: string;
  telegramStatus: 'sent' | 'failed' | 'disabled';
  telegramError?: string;
  whatsappStatus?: 'sent' | 'failed' | 'disabled';
  whatsappError?: string;
  couponCode?: string;
  couponDiscount?: number;
  createdAt: string;
}

export interface ExtraTelegramBot {
  id: string;
  label: string;
  enabled: boolean;
  botToken?: string;
  botTokenConfigured?: boolean;
  botTokenPreview?: string;
  clearBotToken?: boolean;
  chatId: string;
  notifyOnStatusChange: boolean;
}

export interface TelegramPluginConfig {
  enabled: boolean;
  botToken?: string;
  botTokenConfigured?: boolean;
  botTokenPreview?: string;
  clearBotToken?: boolean;
  chatId: string;
  customTemplate: string;
  notifyOnStatusChange: boolean;
  extraBots?: ExtraTelegramBot[];
}

export type WhatsappApiProvider = 'callmebot' | 'cloud-api' | 'webhook';

export interface WhatsappApiPluginConfig {
  enabled: boolean;
  provider: WhatsappApiProvider;
  adminPhone: string;
  phoneNumberId?: string;
  accessToken?: string;
  accessTokenConfigured?: boolean;
  accessTokenPreview?: string;
  clearAccessToken?: boolean;
  apiKey?: string;
  apiKeyConfigured?: boolean;
  apiKeyPreview?: string;
  clearApiKey?: boolean;
  webhookUrl?: string;
  templateName?: string;
  templateLanguage?: string;
  notifyAdminOnOrder: boolean;
  notifyCustomerOnOrder: boolean;
  notifyOnStatusChange: boolean;
  customTemplate: string;
}

export interface DuplicateGuardConfig {
  enabled: boolean;
  cooldownHours: number;
  blockActiveStatuses: boolean;
  modalTitle: string;
  modalMessage: string;
  blockedPhones: string[];
}

export interface PixelTrackingConfig {
  enabled: boolean;
  metaPixelId: string;
  tiktokPixelId: string;
  gtmId: string;
}

export interface BdPhoneValidatorConfig {
  enabled: boolean;
  strictElevenDigits: boolean;
}

export interface WhatsappConfirmConfig {
  enabled: boolean;
  confirmTemplate: string;
  redirectAfterOrder: boolean;
}

export interface StickyOrderBarConfig {
  enabled: boolean;
  label: string;
}

export interface OrderConsolidatorConfig {
  enabled: boolean;
  mergeSamePhone: boolean;
  defaultStatusScope: 'pending-confirmed' | 'active' | 'all';
  includeAddonsInPacking: boolean;
}

export interface PromoBannerConfig {
  enabled: boolean;
  text: string;
  bgColor: string;
  textColor: string;
  showFreeShippingProgress: boolean;
}

export interface CouponCodeConfig {
  enabled: boolean;
  code: string;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  minOrderAmount: number;
  helperText: string;
}

export interface UrgencyAlertsConfig {
  enabled: boolean;
  lowStockThreshold: number;
  lowStockLabel: string;
  liveOrderToastEnabled: boolean;
}

export interface GoogleSheetsPluginConfig {
  enabled: boolean;
  defaultSpreadsheetId: string;
  defaultSpreadsheetTitle: string;
  includeSummaryTab: boolean;
  includeCourierTab: boolean;
  lastExportedAt?: string;
  lastSpreadsheetUrl?: string;
}

export interface PluginSettings {
  telegram: TelegramPluginConfig;
  whatsappApi: WhatsappApiPluginConfig;
  duplicateGuard: DuplicateGuardConfig;
  pixelTracking: PixelTrackingConfig;
  bdPhoneValidator: BdPhoneValidatorConfig;
  whatsappConfirm: WhatsappConfirmConfig;
  stickyOrderBar: StickyOrderBarConfig;
  orderConsolidator: OrderConsolidatorConfig;
  promoBanner: PromoBannerConfig;
  couponCode: CouponCodeConfig;
  urgencyAlerts: UrgencyAlertsConfig;
  googleSheetsExport: GoogleSheetsPluginConfig;
}

export interface PublicPluginConfig {
  duplicateGuardEnabled: boolean;
  pixelTracking: PixelTrackingConfig;
  bdPhoneValidator: BdPhoneValidatorConfig;
  whatsappConfirm: {
    enabled: boolean;
    redirectAfterOrder: boolean;
  };
  stickyOrderBar: StickyOrderBarConfig;
  promoBanner: PromoBannerConfig;
  couponCode: {
    enabled: boolean;
    code: string;
    discountType: 'fixed' | 'percent';
    discountValue: number;
    minOrderAmount: number;
    helperText: string;
  };
  urgencyAlerts: UrgencyAlertsConfig;
}

export type AdminRole = 'owner' | 'admin' | 'co-admin' | 'order-manager';

export interface AdminUser {
  id: string;
  name: string;
  phone?: string;
  email: string;
  role: 'admin' | 'co-admin' | 'order-manager';
  status: 'pending' | 'active' | 'suspended';
  authType?: 'gmail' | 'both';
  note?: string;
  passwordPlain?: string;
  lastLoginAt?: string | null;
  lastActiveAt?: string | null;
  isOnline?: boolean;
  activeMinutesToday?: number;
  createdAt: string;
  approvedAt?: string;
  accessExpiresAt?: string | null;
}

export type TrashItemType = 'order' | 'page' | 'team-user';

export interface TrashItem {
  id: string;
  type: TrashItemType;
  title: string;
  subtitle: string;
  deletedAt: string;
  deletedBy: string;
  payload: Order | LandingPage | AdminUser;
}

export interface DatabaseSummary {
  pagesCount: number;
  ordersCount: number;
  offersCount?: number;
  teamUsersCount: number;
  activeTeamCount: number;
  pendingTeamCount: number;
  trashCount: number;
  pluginsCount: number;
  backupActive: boolean;
  adminVaultActive: boolean;
  lastSavedAt: string | null;
  firestoreCollectionsReady: boolean;
}

export interface AdminDashboardPayload {
  pages: LandingPage[];
  pageUndoCounts?: Record<string, number>;
  orders: Order[];
  highlightOffers?: HighlightOffer[];
  plugins: PluginSettings;
  envPasscodeActive: boolean;
  ownerEmail?: string;
  backupOwnerEmail?: string;
  ownerEmails?: string[];
  ownerPasswordSet?: boolean;
  currentRole: AdminRole;
  currentUserName: string;
  currentUserEmail?: string;
  currentAccessExpiresAt?: string | null;
  adminUsers?: AdminUser[];
  trash?: TrashItem[];
  databaseSummary?: DatabaseSummary;
}

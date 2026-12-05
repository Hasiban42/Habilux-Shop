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
  createdAt: string;
}

export interface TelegramPluginConfig {
  enabled: boolean;
  botToken?: string;
  botTokenConfigured?: boolean;
  botTokenPreview?: string;
  chatId: string;
  customTemplate: string;
  notifyOnStatusChange: boolean;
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

export interface PluginSettings {
  telegram: TelegramPluginConfig;
  duplicateGuard: DuplicateGuardConfig;
  pixelTracking: PixelTrackingConfig;
  bdPhoneValidator: BdPhoneValidatorConfig;
  whatsappConfirm: WhatsappConfirmConfig;
  stickyOrderBar: StickyOrderBarConfig;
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
}

export type AdminRole = 'owner' | 'admin' | 'co-admin' | 'order-manager';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'co-admin' | 'order-manager';
  status: 'pending' | 'active' | 'suspended';
  note?: string;
  createdAt: string;
  approvedAt?: string;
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
  currentRole: AdminRole;
  currentUserName: string;
  adminUsers?: AdminUser[];
  trash?: TrashItem[];
  databaseSummary?: DatabaseSummary;
}

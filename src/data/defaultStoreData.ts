import type {
  HighlightOffer,
  LandingPage,
  PluginSettings,
  PublicPluginConfig,
} from '../types';

export function createDefaultPages(nowIso = new Date().toISOString()): LandingPage[] {
  return [
    {
      id: 'page-anchor-clock',
      slug: 'royal-anchor-wall-clock',
      isDefault: true,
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
      headline: 'মাত্র ৯৯৯ টাকায় শখের দেয়ালকে দিন প্রিমিয়াম লুক!',
      headlineHighlight: '৯৯৯ টাকায়',
      headlineHighlightColor: '#EA580C',
      headlineHighlightStyle: 'color',
      subheadline:
        'হ্যান্ডক্রাফটেড রয়েল অ্যাংকর ডিজাইন ও নিঃশব্দ কোয়ার্টজ মুভমেন্ট — ঘরের যেকোনো দেয়ালে আনে আভিজাত্যের ছোঁয়া।',
      ctaText: 'অর্ডার করুন',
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
      heroImages: [
        '/src/assets/images/anchor_lifestyle_living_1795409089585.jpg',
        '/src/assets/images/anchor_lifestyle_bedroom_1795409089676.jpg',
      ],
      videoUrl: '',
      countdownEnabled: true,
      countdownHours: 14,
      countdownLanguage: 'bn',
      countdownLabel: 'LIMITED TIME OFFER',
      socialProofText: 'গত ১২ ঘণ্টায় ৫০+ জন এই পণ্যটি অর্ডার করেছেন',
      checkoutTitle: 'অর্ডার করতে নিচের ফরমটি পূরণ করুন',
      checkoutSubtitle: 'শেষ ধাপ',
      billingLanguage: 'both',
      featuresTitle: 'কেন এই রয়েল অ্যাংকর ওয়াল ক্লকটি সেরা?',
      features: [
        {
          title: 'প্রিমিয়াম ভিন্টেজ নটিক্যাল ডিজাইন',
          detail:
            'ড্রয়িংরুম, বেডরুম বা অফিসের দেয়ালের সৌন্দর্য কয়েকগুণ বাড়িয়ে তোলে।',
        },
        {
          title: 'সম্পূর্ণ নিঃশব্দ সুইপ মুভমেন্ট',
          detail:
            'কোনো টিকটিক শব্দ ছাড়াই নিখুঁত সময় দেয়, তাই ঘুমের কোনো ব্যাঘাত ঘটে না।',
        },
        {
          title: 'মজবুত কাঠ ও অ্যান্টিক ব্রাস ফিনিশ',
          detail:
            'দীর্ঘস্থায়ী মেটেরিয়াল ও স্ক্র্যাচ-প্রতিরোধী গ্লাস ডায়াল কভার।',
        },
        {
          title: 'সারা বাংলাদেশে দ্রুত হোম ডেলিভারি',
          detail:
            'অর্ডার কনফার্ম করার ২৪–৭২ ঘণ্টার মধ্যে হাতে পেয়ে যাচাই করে পেমেন্ট।',
        },
      ],
      reviews: [
        {
          name: 'তানভীর আহমেদ',
          location: 'ধানমন্ডি, ঢাকা',
          rating: 5,
          gender: 'male',
          avatarUrl: '/src/assets/images/reviewer_male_1_1795419088942.jpg',
          comment:
            'দেয়ালের সাথে একদম মানিয়ে গেছে। ছবির চেয়েও বাস্তবে ফিনিশিং অনেক সুন্দর।',
        },
        {
          name: 'ফারহানা ইসলাম',
          location: 'নাসিরাবাদ, চট্টগ্রাম',
          rating: 5,
          gender: 'female',
          avatarUrl: '/src/assets/images/reviewer_female_1_1795419089450.jpg',
          comment:
            'এক টাকাও অগ্রিম ছাড়া ডেলিভারি ম্যানের সামনে চেক করে নিয়েছি। দারুণ সার্ভিস!',
        },
        {
          name: 'সাব্বির রহমান',
          location: 'উত্তরা, ঢাকা',
          rating: 5,
          gender: 'male',
          avatarUrl: '/src/assets/images/reviewer_male_2_1795419089359.jpg',
          comment:
            'অর্ডার করার পর থেকেই কাস্টমার সাপোর্টের ব্যবহার খুব ভালো ছিল। প্যাকিংও ছিল একদম নিরাপদ।',
        },
        {
          name: 'তানজিলা আক্তার',
          location: 'জিন্দাবাজার, সিলেট',
          rating: 5,
          gender: 'female',
          avatarUrl: '/src/assets/images/reviewer_female_2_1795419090323.jpg',
          comment:
            'ঢাকার বাইরে হয়েও মাত্র ২ দিনে হাতে পেয়েছি। দাম অনুযায়ী কোয়ালিটি সত্যিই প্রশংসনীয়।',
        },
      ],
      faqs: [
        {
          question: 'ডেলিভারি চার্জ কত এবং কতদিনে পাবো?',
          answer:
            'ঢাকার সিটির মধ্যে ৮০ টাকা (২৪–৪৮ ঘণ্টা) এবং ঢাকার বাইরে ১৫০ টাকা (৪৮–৭২ ঘণ্টা)।',
        },
        {
          question: 'পণ্য ড্যামেজ থাকলে বা পছন্দ না হলে কী করবো?',
          answer:
            'ডেলিভারি ম্যান থাকা অবস্থায় খুলে চেক করতে পারবেন। কোনো সমস্যা থাকলে সাথে সাথে রিটার্ন করতে পারবেন।',
        },
      ],
      variants: [
        {
          id: 'var-anchor-black',
          name: 'Royal Anchor Wall Clock - Black',
          sku: 'RAWC-BLK-01',
          image: '/src/assets/images/anchor_clock_black_1795409090018.jpg',
          regularPrice: 1390,
          offerPrice: 999,
          stock: 50,
        },
        {
          id: 'var-anchor-brown',
          name: 'Royal Anchor Wall Clock - Brown',
          sku: 'RAWC-BRN-02',
          image: '/src/assets/images/anchor_clock_brown_1795409089239.jpg',
          regularPrice: 1390,
          offerPrice: 999,
          stock: 35,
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
      bkashNote: 'বিকাশে সেন্ড মানি বা পেমেন্ট করে ট্রানজেকশন আইডি দিন (ঐচ্ছিক)।',
      currencySymbol: '৳',
      viewsCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'page-oud-crystal',
      slug: 'royal-oud-crystal',
      isDefault: false,
      status: 'active',
      theme: 'obsidian-luxury',
      layoutVariant: 'classic-center',
      accentColor: '#D97706',
      brandName: 'Zayra Scents',
      brandDisplayMode: 'watermark',
      shopAddress: 'ঢাকা, বাংলাদেশ',
      brandPhone: '01881123353',
      whatsappNumber: '01881123353',
      kickerText: 'সিগনেচার কালেকশন',
      headline: 'আভিজাত্য ও দীর্ঘস্থায়ী সুবাসের অনন্য সমন্বয় — Oud Crystal',
      headlineHighlight: 'Oud Crystal',
      headlineHighlightColor: '#D97706',
      headlineHighlightStyle: 'color',
      subheadline:
        '২৪ ঘণ্টা পর্যন্ত স্থায়ী ফ্রান্স-ব্লেন্ডেড এরাবিয়ান উদ পারফিউম। প্রতিটি স্প্রেতে রাজকীয় উপস্থিতি।',
      ctaText: 'এখনই অর্ডার করুন',
      confirmCtaShape: 'rounded-rect',
      buttonAnimation: 'pulse-glow',
      heroCtaAnimation: 'sway',
      midCtaAnimation: 'tap-press',
      confirmCtaAnimation: 'ripple-ring',
      buttonGlowIntensity: 'strong',
      heroCtaGlow: 'strong',
      midCtaGlow: 'strong',
      confirmCtaGlow: 'strong',
      trustPoints: ['১০০% অরিজিনাল গ্যারান্টি', 'সারা দেশে ক্যাশ অন ডেলিভারি'],
      heroImages: [
        '/src/assets/images/oud_perfume_hero_1795409089301.jpg',
        '/src/assets/images/anchor_lifestyle_living_1795409089585.jpg',
      ],
      videoUrl: '',
      countdownEnabled: true,
      countdownHours: 8,
      countdownLanguage: 'bn',
      countdownLabel: 'LIMITED TIME OFFER',
      socialProofText: 'আজকে ৩৫+ জন এই সিগনেচার বোটলটি অর্ডার করেছেন',
      checkoutTitle: 'দ্রুত অর্ডার কনফার্ম করুন',
      checkoutSubtitle: 'নিরাপদ অর্ডার ফরম',
      billingLanguage: 'both',
      featuresTitle: 'সুগন্ধির বৈশিষ্ট্যসমূহ',
      features: [
        {
          title: '২৪+ ঘণ্টা দীর্ঘস্থায়ী ঘ্রাণ',
          detail: 'উচ্চ ঘনত্বের Extrait de Parfum ফর্মুলা কাপড়ে সারাদিন থাকে।',
        },
        {
          title: 'লাক্সারি ক্রিস্টাল গিফট বক্স',
          detail: 'প্রিয়জনকে উপহার দেওয়ার জন্য প্রিমিয়াম ভেলভেট প্যাকেজিং।',
        },
      ],
      reviews: [
        {
          name: 'রাফিউজ্জামান',
          location: 'উত্তরা, ঢাকা',
          rating: 5,
          gender: 'male',
          avatarUrl: '/src/assets/images/reviewer_male_1_1795419088942.jpg',
          comment: 'অসাধারণ স্মেল, একদম নেশা ধরানো এবং অনেকক্ষণ থাকে।',
        },
        {
          name: 'নুসরাত জাহান',
          location: 'ধানমন্ডি, ঢাকা',
          rating: 5,
          gender: 'female',
          avatarUrl: '/src/assets/images/reviewer_female_1_1795419089450.jpg',
          comment:
            'এক টাকাও অগ্রিম ছাড়া ডেলিভারি ম্যানের সামনে খুলে চেক করে টাকা দিয়েছি। দারুণ সার্ভিস!',
        },
        {
          name: 'সাব্বির রহমান',
          location: 'নাসিরাবাদ, চট্টগ্রাম',
          rating: 5,
          gender: 'male',
          avatarUrl: '/src/assets/images/reviewer_male_2_1795419089359.jpg',
          comment:
            'ছবিতে যেমন দেখেছি বাস্তবেও ঠিক তেমনই পেয়েছি। প্যাকেজিং ও কোয়ালিটি দুটোই দারুণ।',
        },
        {
          name: 'তানজিলা আক্তার',
          location: 'জিন্দাবাজার, সিলেট',
          rating: 5,
          gender: 'female',
          avatarUrl: '/src/assets/images/reviewer_female_2_1795419090323.jpg',
          comment:
            'অর্ডার করার পর থেকেই কাস্টমার সাপোর্টের ব্যবহার খুব ভালো ছিল। নির্ভয়ে অর্ডার করতে পারেন।',
        },
      ],
      faqs: [
        {
          question: 'কত মিলি বোটল পাওয়া যাবে?',
          answer: '১০০ মিলি এবং ৫০ মিলি দুটি প্রিমিয়াম ভ্যারিয়েন্ট স্টকে রয়েছে।',
        },
      ],
      variants: [
        {
          id: 'var-oud-100ml',
          name: 'Oud Crystal Eau de Parfum - 100ml',
          sku: 'OUD-100',
          image: '/src/assets/images/oud_perfume_hero_1795409089301.jpg',
          regularPrice: 2200,
          offerPrice: 1490,
          stock: 25,
        },
      ],
      shippingInsideLabel: 'ঢাকার সিটির মধ্যে:',
      shippingInsideFee: 70,
      shippingOutsideLabel: 'ঢাকার বাইরে:',
      shippingOutsideFee: 130,
      freeShippingThreshold: 0,
      codEnabled: true,
      codNote:
        'অর্ডার কনফার্ম করার পরে রিটার্ন বা ক্যান্সেল করলে ডেলিভারি চার্জ প্রযোজ্য।',
      bkashEnabled: true,
      bkashNumber: '01805-991434',
      bkashNote: 'বিকাশ পেমেন্ট করতে চাইলে ট্রানজেকশন আইডি লিখুন।',
      currencySymbol: '৳',
      viewsCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createDefaultPlugins(): PluginSettings {
  return {
    telegram: {
      enabled: false,
      botToken: '',
      chatId: '',
      customTemplate:
        '🛒 *নতুন অর্ডার এসেছে!* (#{orderId})\n🕒 সময়: {orderDate}\n\n📦 *অর্ডার সামারি (প্যাকিং লিস্ট):*\n• ব্র্যান্ড: {brandName}\n• পণ্য: {product} ({unitPrice}৳)\n• SKU: {sku}\n• পরিমাণ: {quantity} টি\n• অফার মূল্য: {subtotal}৳ (ডিসকাউন্ট: {discount}৳)\n• ডেলিভারি চার্জ: {shipping}\n• *সর্বমোট বিল: {total}৳*\n• পেমেন্ট: {paymentMethod}\n\n👤 *ক্রেতার তথ্য:*\n• নাম: {customerName}\n• মোবাইল: {phone}\n• ঠিকানা: {address}\n📊 অবশিষ্ট স্টক: {remainingStock} টি',
      notifyOnStatusChange: false,
      extraBots: [],
    },
    whatsappApi: {
      enabled: false,
      provider: 'callmebot',
      adminPhone: '',
      phoneNumberId: '',
      accessToken: '',
      apiKey: '',
      webhookUrl: '',
      templateName: '',
      templateLanguage: 'en',
      notifyAdminOnOrder: true,
      notifyCustomerOnOrder: false,
      notifyOnStatusChange: false,
      customTemplate:
        '🛒 নতুন অর্ডার! (#{orderId})\nব্র্যান্ড: {brandName}\nপণ্য: {product} × {quantity}\nমোট বিল: {total}৳ ({paymentMethod})\nক্রেতা: {customerName} ({phone})\nঠিকানা: {address}',
    },
    duplicateGuard: {
      enabled: true,
      cooldownHours: 24,
      blockActiveStatuses: true,
      modalTitle: 'আপনার আগের অর্ডারটি এখনো চলমান',
      modalMessage:
        'আপনার একটি অর্ডার এখনো সম্পন্ন হয়নি। নতুন অর্ডার করতে নিচের নম্বরগুলোতে যোগাযোগ করুন।',
      blockedPhones: [],
    },
    pixelTracking: {
      enabled: false,
      metaPixelId: '',
      tiktokPixelId: '',
      gtmId: '',
    },
    bdPhoneValidator: {
      enabled: true,
      strictElevenDigits: true,
    },
    whatsappConfirm: {
      enabled: false,
      confirmTemplate:
        'আসসালামু আলাইকুম {customerName}, {brandName} থেকে আপনার অর্ডার #{orderId} ({product} ({unitPrice}৳) × {quantity}, মোট {total}৳) গ্রহণ করা হয়েছে। অনুগ্রহ করে অর্ডারটি কনফার্ম করুন।',
      redirectAfterOrder: false,
    },
    stickyOrderBar: {
      enabled: true,
      label: 'এখনই অর্ডার করুন',
    },
    orderConsolidator: {
      enabled: true,
      mergeSamePhone: true,
      defaultStatusScope: 'pending-confirmed',
      includeAddonsInPacking: true,
    },
    promoBanner: {
      enabled: false,
      text: '🎉 সীমিত সময়ের স্পেশাল অফার — সারা বাংলাদেশে দ্রুত হোম ডেলিভারি!',
      bgColor: '#111827',
      textColor: '#FFFFFF',
      showFreeShippingProgress: true,
    },
    couponCode: {
      enabled: false,
      code: 'SAVE50',
      discountType: 'fixed',
      discountValue: 50,
      minOrderAmount: 500,
      helperText: 'কুপন কোড থাকলে এখানে ব্যবহার করুন',
    },
    urgencyAlerts: {
      enabled: true,
      lowStockThreshold: 12,
      lowStockLabel: '⚡ স্টকে আর মাত্র {stock}টি বাকি আছে — দ্রুত অর্ডার করুন',
      liveOrderToastEnabled: false,
    },
    googleSheetsExport: {
      enabled: true,
      defaultSpreadsheetId: '',
      defaultSpreadsheetTitle: 'Habilux Shop Orders',
      includeSummaryTab: true,
      includeCourierTab: true,
    },
  };
}

export function resolveStaticLandingFallback(
  route: { type: 'home' } | { type: 'slug'; slug: string }
): {
  page: LandingPage;
  plugins: PublicPluginConfig;
  highlightOffers: HighlightOffer[];
} | null {
  const pages = createDefaultPages();
  const activePages = pages.filter((p) => p.status === 'active');

  let page: LandingPage | undefined;
  if (route.type === 'slug') {
    const targetSlug = route.slug.trim().toLowerCase();
    page = activePages.find((p) => p.slug.toLowerCase() === targetSlug);
  } else {
    page = activePages.find((p) => p.isDefault) || activePages[0] || pages[0];
  }

  if (!page) return null;

  const defaultPlugins = createDefaultPlugins();
  return {
    page,
    plugins: {
      duplicateGuardEnabled: defaultPlugins.duplicateGuard.enabled,
      pixelTracking: defaultPlugins.pixelTracking,
      bdPhoneValidator: defaultPlugins.bdPhoneValidator,
      whatsappConfirm: {
        enabled: defaultPlugins.whatsappConfirm.enabled,
        redirectAfterOrder: defaultPlugins.whatsappConfirm.redirectAfterOrder,
      },
      stickyOrderBar: defaultPlugins.stickyOrderBar,
      promoBanner: defaultPlugins.promoBanner,
      couponCode: defaultPlugins.couponCode,
      urgencyAlerts: defaultPlugins.urgencyAlerts,
    },
    highlightOffers: [],
  };
}

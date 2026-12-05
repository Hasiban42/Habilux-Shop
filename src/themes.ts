import type { LayoutVariant, ThemeId } from './types';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  bengaliName: string;
  layoutVariant: LayoutVariant;
  layoutLabel: string;
  description: string;
  defaultAccent: string;
  isDark: boolean;
  previewBg: string;
  previewSurface: string;
  previewText: string;
}

export const LANDING_THEMES: ThemeMeta[] = [
  {
    id: 'flame-funnel',
    name: 'Flame Funnel',
    bengaliName: 'ফ্লেম ফানেল (ক্লাসিক)',
    layoutVariant: 'classic-center',
    layoutLabel: 'সেন্টার শোকেস',
    description:
      'হাই-কনভার্টিং সিঙ্গেল-প্রোডাক্ট সেলস ফানেল, কাউন্টডাউন টাইমার ও দ্রুত ক্যাশ অন ডেলিভারি চেকআউট।',
    defaultAccent: '#EA580C',
    isDark: false,
    previewBg: '#FFFFFF',
    previewSurface: '#FFF7ED',
    previewText: '#111827',
  },
  {
    id: 'emerald-trust',
    name: 'Emerald Trust',
    bengaliName: 'এমেরাল্ড ট্রাস্ট (এডিটোরিয়াল)',
    layoutVariant: 'editorial-minimal',
    layoutLabel: 'এডিটোরিয়াল গ্যালারি',
    description:
      'উষ্ণ আইভরি ক্যানভাস ও গভীর সবুজ আভিজাত্য — হোম ডেকোর, হারবাল বা লাইফস্টাইল পণ্যের জন্য আদর্শ।',
    defaultAccent: '#065F46',
    isDark: false,
    previewBg: '#FAF9F6',
    previewSurface: '#ECFDF5',
    previewText: '#14261C',
  },
  {
    id: 'obsidian-luxury',
    name: 'Obsidian Luxury',
    bengaliName: 'অবসিডিয়ান লাক্সারি (ডার্ক)',
    layoutVariant: 'classic-center',
    layoutLabel: 'ডার্ক লাক্সারি স্টুডিও',
    description:
      'ডার্ক স্টুডিও থিম ও গোল্ডেন হাইলাইট — পারফিউম, ঘড়ি ও প্রিমিয়াম গ্যাজেটের জন্য সেরা।',
    defaultAccent: '#D97706',
    isDark: true,
    previewBg: '#09090B',
    previewSurface: '#18181B',
    previewText: '#FAFAFA',
  },
  {
    id: 'cobalt-direct',
    name: 'Cobalt Direct',
    bengaliName: 'কোবাল্ট ডিরেক্ট (স্প্লিট লেফট)',
    layoutVariant: 'split-left',
    layoutLabel: 'বাম পাশে ছবি + ডানে দাম',
    description:
      'ক্লিন টেক ও ইলেকট্রনিক্স লেআউট — বাম দিকে প্রোডাক্ট শোকেস ও ডান দিকে সরাসরি অফার ও ফিচার কার্ড।',
    defaultAccent: '#1D4ED8',
    isDark: false,
    previewBg: '#F8FAFC',
    previewSurface: '#EFF6FF',
    previewText: '#0F172A',
  },
  {
    id: 'crimson-flash',
    name: 'Crimson Flash',
    bengaliName: 'ক্রিমসন ফ্ল্যাশ (স্প্লিট রাইট)',
    layoutVariant: 'split-right',
    layoutLabel: 'বাম পাশে অফার + ডানে ছবি',
    description:
      'ডিল-কেন্দ্রিক ফ্ল্যাশ অফার লেআউট — প্রথমে প্রাইস ও বাটন বামে, প্রোডাক্ট গ্যালারি ডানে।',
    defaultAccent: '#DC2626',
    isDark: false,
    previewBg: '#FFFBF7',
    previewSurface: '#FEF2F2',
    previewText: '#1F1412',
  },
  {
    id: 'minimal-nordic',
    name: 'Minimal Nordic',
    bengaliName: 'মিনিমাল নর্ডিক (ক্লিন স্টুডিও)',
    layoutVariant: 'editorial-minimal',
    layoutLabel: 'মিনিমাল আর্কিটেকচারাল',
    description:
      'পরিচ্ছন্ন মিনিমাল সাদা-স্লেট ডিজাইন ও স্মার্ট প্রাইস স্ট্রিপ — আধুনিক ব্র্যান্ডিংয়ের জন্য।',
    defaultAccent: '#0F172A',
    isDark: false,
    previewBg: '#FAFAFA',
    previewSurface: '#F1F5F9',
    previewText: '#0F172A',
  },
];

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return LANDING_THEMES.find((t) => t.id === id) || LANDING_THEMES[0];
}

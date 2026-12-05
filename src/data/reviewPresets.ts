import type { PageReview } from '../types';

export const DEFAULT_REVIEW_AVATARS = {
  male: [
    '/src/assets/images/reviewer_male_1_1795419088942.jpg',
    '/src/assets/images/reviewer_male_2_1795419089359.jpg',
  ],
  female: [
    '/src/assets/images/reviewer_female_1_1795419089450.jpg',
    '/src/assets/images/reviewer_female_2_1795419090323.jpg',
  ],
} as const;

const FEMALE_NAME_HINTS = [
  'ফারহানা',
  'নুসরাত',
  'তাসনিম',
  'মাহমুদা',
  'আক্তার',
  'সুলতানা',
  'বেগম',
  'খাতুন',
  'রহিমা',
  'শামীমা',
  'তানজিলা',
  'সাদিয়া',
  'জান্নাত',
  'মেহজাবিন',
  'সুমাইয়া',
  'ইয়াসমিন',
  'শারমিন',
  'মরিয়ম',
  'ফাতেমা',
  'নাবিলা',
  'রিয়া',
  'তাহমিনা',
  'লামিয়া',
  'আফরিন',
  'নাদিয়া',
];

export function inferGenderFromName(name: string): 'male' | 'female' {
  const normalized = name.trim();
  if (FEMALE_NAME_HINTS.some((hint) => normalized.includes(hint))) {
    return 'female';
  }
  return 'male';
}

export function getDefaultAvatarForReviewer(
  name: string,
  index: number,
  gender?: 'male' | 'female'
): string {
  const resolvedGender = gender || inferGenderFromName(name);
  const pool = DEFAULT_REVIEW_AVATARS[resolvedGender];
  return pool[Math.abs(index) % pool.length];
}

export interface ReviewerPersona {
  name: string;
  location: string;
  gender: 'male' | 'female';
  avatarUrl: string;
}

export const REVIEW_PERSONAS: ReviewerPersona[] = [
  {
    name: 'মেহেদী হাসান',
    location: 'মিরপুর, ঢাকা',
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[0],
  },
  {
    name: 'নুসরাত জাহান',
    location: 'উত্তরা, ঢাকা',
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[0],
  },
  {
    name: 'সাব্বির রহমান',
    location: 'নাসিরাবাদ, চট্টগ্রাম',
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[1],
  },
  {
    name: 'তানজিলা আক্তার',
    location: 'জিন্দাবাজার, সিলেট',
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[1],
  },
  {
    name: 'রাকিবুল ইসলাম',
    location: 'সাহেব বাজার, রাজশাহী',
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[0],
  },
  {
    name: 'সুমাইয়া তাসনিম',
    location: 'সোনাডাঙ্গা, খুলনা',
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[0],
  },
  {
    name: 'নাঈমুর রহমান',
    location: 'কান্দিরপাড়, কুমিল্লা',
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[1],
  },
  {
    name: 'ফাতেমা খাতুন',
    location: 'বগুড়া সদর',
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[1],
  },
];

export const UNIVERSAL_REVIEW_PRESETS: PageReview[] = [
  {
    name: 'মেহেদী হাসান',
    location: 'মিরপুর, ঢাকা',
    rating: 5,
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[0],
    comment:
      'ছবিতে যেমন দেখেছি বাস্তবেও ঠিক তেমনই পেয়েছি। প্যাকেজিং ও প্রোডাক্ট কোয়ালিটি দুটোই দারুণ লেগেছে।',
  },
  {
    name: 'নুসরাত জাহান',
    location: 'উত্তরা, ঢাকা',
    rating: 5,
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[0],
    comment:
      'এক টাকাও অগ্রিম ছাড়া ডেলিভারি ম্যানের সামনে খুলে চেক করে টাকা দিয়েছি। ওনাদের সার্ভিস খুবই বিশ্বাসযোগ্য।',
  },
  {
    name: 'সাব্বির রহমান',
    location: 'নাসিরাবাদ, চট্টগ্রাম',
    rating: 5,
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[1],
    comment:
      'ঢাকার বাইরে হয়েও মাত্র ২ দিনে পার্সেল হাতে পেয়েছি। দাম অনুযায়ী ফিনিশিং ও মান সত্যিই প্রশংসনীয়।',
  },
  {
    name: 'তানজিলা আক্তার',
    location: 'জিন্দাবাজার, সিলেট',
    rating: 5,
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[1],
    comment:
      'অর্ডার করার পর থেকেই কাস্টমার সাপোর্টের ব্যবহার খুব ভালো ছিল। নির্ভয়ে সবাই অর্ডার করতে পারেন।',
  },
  {
    name: 'রাকিবুল ইসলাম',
    location: 'সাহেব বাজার, রাজশাহী',
    rating: 5,
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[0],
    comment:
      'আগেও এখান থেকে অর্ডার করেছিলাম, এবারও নিরাশ হইনি। দ্রুত ডেলিভারি আর নিখুঁত প্যাকেজিংয়ের জন্য ধন্যবাদ।',
  },
  {
    name: 'সুমাইয়া তাসনিম',
    location: 'সোনাডাঙ্গা, খুলনা',
    rating: 5,
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[0],
    comment:
      'উপহার দেওয়ার জন্য নিয়েছিলাম, সবাই অনেক পছন্দ করেছে। প্রিমিয়াম মানের পণ্য সঠিক দামে পেলাম।',
  },
  {
    name: 'নাঈমুর রহমান',
    location: 'কান্দিরপাড়, কুমিল্লা',
    rating: 5,
    gender: 'male',
    avatarUrl: DEFAULT_REVIEW_AVATARS.male[1],
    comment:
      'ফোনে কথা বলে অর্ডার করেছিলাম, কথা ও কাজের শতভাগ মিল পেয়েছি। ডেলিভারি সার্ভিসও অনেক ফাস্ট।',
  },
  {
    name: 'ফাতেমা খাতুন',
    location: 'বগুড়া সদর',
    rating: 5,
    gender: 'female',
    avatarUrl: DEFAULT_REVIEW_AVATARS.female[1],
    comment:
      'অনলাইনে অর্ডার করতে একটু দ্বিধায় ছিলাম, কিন্তু হাতে পাওয়ার পর একদম নিশ্চিন্ত হয়েছি। ১০/১০ কোয়ালিটি!',
  },
];

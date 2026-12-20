import {
  NickColorKey,
  NickGradientId,
  RoomThemeId,
  RoomTitleGradientId,
} from '../types/talkstage';
import { isOwnerNickname } from '../lib/owner';
import { NICK_COLOR_CLASSES } from './mockData';

export interface NickGradientOption {
  id: NickGradientId;
  nameEn: string;
  nameAr: string;
  cost: number;
  textClass: string;
  previewBg: string;
  descriptionEn: string;
  descriptionAr: string;
}

export interface RoomTitleGradientOption {
  id: RoomTitleGradientId;
  nameEn: string;
  nameAr: string;
  cost: number;
  textClass: string;
  previewBg: string;
}

export interface RoomThemeOption {
  id: RoomThemeId;
  nameEn: string;
  nameAr: string;
  cost: number;
  headerBgClass: string;
  stageBgClass: string;
  swatchGradient: string;
  descriptionEn: string;
  descriptionAr: string;
}

/**
 * Curated Enterprise Nickname Gradient Catalog
 * Disciplined Gold (Owner), Red (Admin), Blue (VIP), and Platinum accents.
 */
export const NICK_GRADIENT_CATALOG: NickGradientOption[] = [
  {
    id: 'none',
    nameEn: 'Classic Solid',
    nameAr: 'لون أساسي كلاسيكي',
    cost: 0,
    textClass: '',
    previewBg: 'linear-gradient(90deg, #a1a1aa, #e4e4e7)',
    descriptionEn: 'Clean solid nickname tone without gradient overlay',
    descriptionAr: 'يستخدم لون الاسم الأساسي بدون تدرج',
  },
  {
    id: 'royal-gold',
    nameEn: 'Owner Royal Gold',
    nameAr: 'ذهب المالك الملكي',
    cost: 350,
    textClass:
      'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500 bg-clip-text text-transparent',
    previewBg: 'linear-gradient(90deg, #fcd34d, #fef08a, #f59e0b)',
    descriptionEn: 'Signature 24K gold shimmer reserved for owners & executive VIPs',
    descriptionAr: 'تدرج ذهبي فاخر يبرز الاسم بوضوح في الغرف والقوائم',
  },
  {
    id: 'crimson-ember',
    nameEn: 'Admin Crimson',
    nameAr: 'قرمزي الإدارة',
    cost: 300,
    textClass:
      'bg-gradient-to-r from-red-400 via-rose-300 to-red-500 bg-clip-text text-transparent',
    previewBg: 'linear-gradient(90deg, #f87171, #fda4af, #ef4444)',
    descriptionEn: 'Sharp executive crimson highlight for admins & moderators',
    descriptionAr: 'تدرج أحمر إداري واضح وعالي التباين',
  },
  {
    id: 'ocean-aurora',
    nameEn: 'VIP Executive Blue',
    nameAr: 'أزرق VIP التنفيذي',
    cost: 250,
    textClass:
      'bg-gradient-to-r from-sky-300 via-blue-300 to-blue-500 bg-clip-text text-transparent',
    previewBg: 'linear-gradient(90deg, #7dd3fc, #93c5fd, #3b82f6)',
    descriptionEn: 'Crisp steel-blue highlight designed for dark #0A0A0A stages',
    descriptionAr: 'تدرج أزرق سماوي متوازن ومخصص للخلفية الداكنة',
  },
  {
    id: 'platinum-frost',
    nameEn: 'Platinum Silver',
    nameAr: 'بلاتينيوم فضي',
    cost: 400,
    textClass:
      'bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent',
    previewBg: 'linear-gradient(90deg, #ffffff, #e4e4e7, #a1a1aa)',
    descriptionEn: 'Ultra-crisp metallic white & silver contrast',
    descriptionAr: 'تدرج فضي ناصع عالي الوضوح',
  },
];

// Backward-compatible lookup for any legacy gradient IDs stored in existing Firestore docs
const LEGACY_NICK_GRADIENT_CLASSES: Partial<Record<NickGradientId, string>> = {
  'emerald-jade':
    'bg-gradient-to-r from-sky-300 via-blue-300 to-blue-500 bg-clip-text text-transparent',
  'amethyst-pulse':
    'bg-gradient-to-r from-sky-300 via-blue-300 to-blue-500 bg-clip-text text-transparent',
  'sunset-copper':
    'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500 bg-clip-text text-transparent',
  'rose-velvet':
    'bg-gradient-to-r from-red-400 via-rose-300 to-red-500 bg-clip-text text-transparent',
};

/**
 * Streamlined Room Name Gradient Badges Catalog
 */
export const ROOM_TITLE_GRADIENT_CATALOG: RoomTitleGradientOption[] = [
  {
    id: 'none',
    nameEn: 'Standard Crisp White',
    nameAr: 'عنوان أبيض قياسي',
    cost: 0,
    textClass: 'text-slate-900 dark:text-white',
    previewBg: 'linear-gradient(90deg, #e4e4e7, #ffffff)',
  },
  {
    id: 'gold-stage',
    nameEn: 'Royal Gold Badge',
    nameAr: 'شارة المسرح الذهبي',
    cost: 500,
    textClass:
      'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500 bg-clip-text text-transparent',
    previewBg: 'linear-gradient(90deg, #fcd34d, #fef08a, #f59e0b)',
  },
  {
    id: 'ruby-velvet',
    nameEn: 'Crimson Admin Badge',
    nameAr: 'شارة الإدارة القرمزية',
    cost: 450,
    textClass:
      'bg-gradient-to-r from-red-400 via-rose-300 to-red-500 bg-clip-text text-transparent',
    previewBg: 'linear-gradient(90deg, #f87171, #fda4af, #ef4444)',
  },
  {
    id: 'electric-sky',
    nameEn: 'Executive Blue Badge',
    nameAr: 'شارة VIP الزرقاء',
    cost: 400,
    textClass:
      'bg-gradient-to-r from-sky-300 via-blue-300 to-blue-500 bg-clip-text text-transparent',
    previewBg: 'linear-gradient(90deg, #7dd3fc, #93c5fd, #3b82f6)',
  },
];

/**
 * Streamlined Dark-Mode Stage Backdrop Themes Catalog
 */
export const ROOM_THEME_CATALOG: RoomThemeOption[] = [
  {
    id: 'default',
    nameEn: 'TalkStage Obsidian Default',
    nameAr: 'الافتراضي الداكن',
    cost: 0,
    headerBgClass: 'bg-white dark:bg-[#0F0F13]',
    stageBgClass: 'bg-slate-100/80 dark:bg-[#0A0A0A]',
    swatchGradient: 'linear-gradient(135deg, #0a0a0a 0%, #1c1c22 100%)',
    descriptionEn: 'Balanced obsidian studio surface',
    descriptionAr: 'خلفية الاستوديو الداكنة القياسية',
  },
  {
    id: 'obsidian',
    nameEn: 'Pure Obsidian #0A0A0A',
    nameAr: 'أوبسيديان #0A0A0A',
    cost: 350,
    headerBgClass: 'bg-zinc-950 dark:bg-[#0A0A0A] border-zinc-800',
    stageBgClass: 'bg-zinc-950 dark:bg-[#070709]',
    swatchGradient: 'linear-gradient(135deg, #050507 0%, #27272a 100%)',
    descriptionEn: 'Ultra-deep matte black so webcams and gold crowns pop',
    descriptionAr: 'أسود مطفي عميق يبرز الكاميرات والتيجان الذهبية',
  },
  {
    id: 'royal-amber',
    nameEn: 'Owner Gold Trim',
    nameAr: 'إطار الذهب الملكي',
    cost: 550,
    headerBgClass: 'bg-stone-950 dark:bg-[#120F0A] border-amber-500/35',
    stageBgClass: 'bg-stone-950 dark:bg-[#0B0906]',
    swatchGradient: 'linear-gradient(135deg, #120f0a 0%, #b45309 100%)',
    descriptionEn: 'Subtle obsidian-gold executive lounge trim',
    descriptionAr: 'طابع أسود وذهبي فاخر لغرف الإدارة وكبار الشخصيات',
  },
  {
    id: 'midnight-blue',
    nameEn: 'Executive Navy Blue',
    nameAr: 'أزرق البث التنفيذي',
    cost: 400,
    headerBgClass: 'bg-slate-900 dark:bg-[#0A101D] border-blue-900/60',
    stageBgClass: 'bg-slate-900 dark:bg-[#070B14]',
    swatchGradient: 'linear-gradient(135deg, #0a101d 0%, #1d4ed8 100%)',
    descriptionEn: 'Deep broadcast navy desk with subtle blue highlights',
    descriptionAr: 'خلفية زرقاء داكنة بطابع استوديوهات البث',
  },
  {
    id: 'crimson-lounge',
    nameEn: 'Crimson Moderation Trim',
    nameAr: 'إطار الإدارة القرمزي',
    cost: 450,
    headerBgClass: 'bg-zinc-950 dark:bg-[#140A0C] border-red-500/30',
    stageBgClass: 'bg-zinc-950 dark:bg-[#0D0708]',
    swatchGradient: 'linear-gradient(135deg, #140a0c 0%, #b91c1c 100%)',
    descriptionEn: 'Dark obsidian stage with restrained crimson admin trim',
    descriptionAr: 'خلفية داكنة مع لمسات قرمزية متزنة',
  },
];

/**
 * Paltalk style: nicknames are plain; the tier shows in the small circle / tag and in the name color
 * of VIP (purple), admins (red) and the owner (gold). Set to false to bring back the free dye colors
 * and gradients (they are kept in the catalog, not deleted).
 */
export const CLASSIC_NAME_STYLE = true;

export interface NameStyleInput {
  nickname?: string;
  role?: string;
  platformRole?: string;
  isVip?: boolean;
  nickColor?: NickColorKey;
  nickGradient?: NickGradientId;
}

/** One place that decides how a nickname looks, so every screen agrees. */
export function getNameClass(user: NameStyleInput): string {
  if (user.platformRole === 'owner' || isOwnerNickname(user.nickname)) {
    return 'owner-name';
  }
  if (
    user.platformRole === 'admin' ||
    user.role === 'admin' ||
    user.role === 'superAdmin'
  ) {
    return 'text-red-600 dark:text-red-400';
  }
  if (user.isVip) return 'text-purple-700 dark:text-purple-300';
  return getNickStyleClass(user.nickColor, user.nickGradient);
}

export function getNickStyleClass(
  nickColor?: NickColorKey,
  nickGradient?: NickGradientId
): string {
  if (CLASSIC_NAME_STYLE) return 'text-slate-900 dark:text-white';
  if (nickGradient && nickGradient !== 'none') {
    const found = NICK_GRADIENT_CATALOG.find((g) => g.id === nickGradient);
    if (found && found.textClass) {
      return found.textClass;
    }
    const legacy = LEGACY_NICK_GRADIENT_CLASSES[nickGradient];
    if (legacy) return legacy;
  }
  return nickColor ? NICK_COLOR_CLASSES[nickColor] : 'text-slate-900 dark:text-white';
}

export function getRoomTitleStyleClass(
  titleGradient?: RoomTitleGradientId
): string {
  if (titleGradient && titleGradient !== 'none') {
    const found = ROOM_TITLE_GRADIENT_CATALOG.find((g) => g.id === titleGradient);
    if (found && found.textClass) {
      return found.textClass;
    }
  }
  return 'text-slate-900 dark:text-slate-100';
}

export function getRoomThemeMeta(themeId?: RoomThemeId): RoomThemeOption {
  return (
    ROOM_THEME_CATALOG.find((t) => t.id === (themeId || 'default')) ||
    ROOM_THEME_CATALOG[0]
  );
}

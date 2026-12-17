import {
  AgeRating,
  NickColorKey,
  RoomCategory,
  RoomCategoryValue,
  RoomCountry,
  RoomCountryValue,
  VirtualGift,
} from '../types/talkstage';

export const WEBCAM_ASSETS = {
  hostStudio: '/src/assets/images/cam_host_studio_1796016956460.jpg',
  acousticSinger: '/src/assets/images/cam_acoustic_singer_1796016956633.jpg',
  techEngineer: '/src/assets/images/cam_tech_engineer_1796016958531.jpg',
  historianBooks: '/src/assets/images/cam_historian_books_1796016959911.jpg',
  vinylDj: '/src/assets/images/cam_vinyl_dj_1796016960429.jpg',
  pianoPlayer: '/src/assets/images/cam_piano_player_1796016960461.jpg',
} as const;

export const STAGE_CAM_BY_CATEGORY: Record<RoomCategoryValue, string[]> = {
  'Music & Singing': [
    WEBCAM_ASSETS.acousticSinger,
    WEBCAM_ASSETS.vinylDj,
    WEBCAM_ASSETS.pianoPlayer,
    WEBCAM_ASSETS.hostStudio,
  ],
  'Tech & AI': [
    WEBCAM_ASSETS.techEngineer,
    WEBCAM_ASSETS.hostStudio,
    WEBCAM_ASSETS.pianoPlayer,
    WEBCAM_ASSETS.historianBooks,
  ],
  'Culture & History': [
    WEBCAM_ASSETS.historianBooks,
    WEBCAM_ASSETS.hostStudio,
    WEBCAM_ASSETS.vinylDj,
    WEBCAM_ASSETS.acousticSinger,
  ],
  'General Chat': [
    WEBCAM_ASSETS.hostStudio,
    WEBCAM_ASSETS.vinylDj,
    WEBCAM_ASSETS.techEngineer,
    WEBCAM_ASSETS.acousticSinger,
  ],
};

export const NICK_COLOR_CLASSES: Record<NickColorKey, string> = {
  gold: 'text-amber-600 dark:text-amber-400',
  sky: 'text-sky-600 dark:text-sky-400',
  rose: 'text-rose-600 dark:text-rose-400',
  emerald: 'text-emerald-600 dark:text-emerald-400',
  violet: 'text-violet-600 dark:text-violet-400',
  amber: 'text-orange-600 dark:text-orange-400',
  teal: 'text-teal-600 dark:text-teal-400',
  coral: 'text-pink-600 dark:text-pink-400',
  slate: 'text-slate-700 dark:text-slate-300',
};

export const NICK_COLOR_OPTIONS: NickColorKey[] = [
  'gold',
  'rose',
  'sky',
  'slate',
];

export const CHAT_TEXT_COLORS = [
  {
    id: 'default',
    label: 'Crisp White',
    className: 'text-slate-900 dark:text-white',
    swatch: '#FFFFFF',
  },
  {
    id: 'amber',
    label: 'Owner Gold',
    className: 'text-amber-700 dark:text-amber-300',
    swatch: '#FCD34D',
  },
  {
    id: 'sky',
    label: 'VIP Blue',
    className: 'text-sky-700 dark:text-sky-300',
    swatch: '#7DD3FC',
  },
  {
    id: 'rose',
    label: 'Admin Red',
    className: 'text-rose-700 dark:text-rose-300',
    swatch: '#FDA4AF',
  },
] as const;

export const CATEGORIES: RoomCategory[] = [
  'All Rooms',
  'Music & Singing',
  'Culture & History',
  'Tech & AI',
  'General Chat',
];

export const COUNTRIES: Array<{ value: RoomCountry; code: string; label: string }> = [
  { value: 'All Countries', code: 'ALL', label: 'All Countries' },
  { value: 'Global', code: 'GLB', label: 'Global Stages' },
  { value: 'United States', code: 'US', label: 'United States' },
  { value: 'United Kingdom', code: 'UK', label: 'United Kingdom' },
  { value: 'Egypt & MENA', code: 'EG', label: 'Egypt & MENA' },
  { value: 'Canada', code: 'CA', label: 'Canada' },
  { value: 'Germany', code: 'DE', label: 'Germany' },
  { value: 'Japan', code: 'JP', label: 'Japan' },
];

export const COUNTRY_VALUES: RoomCountryValue[] = [
  'Global',
  'United States',
  'United Kingdom',
  'Egypt & MENA',
  'Canada',
  'Germany',
  'Japan',
];

export const VIRTUAL_GIFTS: VirtualGift[] = [
  {
    id: 'gift-rose',
    name: 'Velvet Rose',
    cost: 25,
    icon: '🌹',
    description: 'Classic stage appreciation',
  },
  {
    id: 'gift-mic',
    name: 'Golden Mic',
    cost: 50,
    icon: '🎙️',
    description: 'Salute a great speaker',
  },
  {
    id: 'gift-vinyl',
    name: 'Platinum Vinyl',
    cost: 75,
    icon: '💿',
    description: 'For standout vocal or DJ sets',
  },
  {
    id: 'gift-crown',
    name: 'Stage Crown',
    cost: 150,
    icon: '👑',
    description: 'Royal shoutout in the feed',
  },
  {
    id: 'gift-ovation',
    name: 'Standing Ovation',
    cost: 200,
    icon: '👏',
    description: 'Full-room applause highlight',
  },
  {
    id: 'gift-coffee',
    name: 'Studio Espresso',
    cost: 35,
    icon: '☕',
    description: 'Keep the host fueled',
  },
];

export interface StarterRoomTemplate {
  id: string;
  title: string;
  topic: string;
  category: RoomCategoryValue;
  country: RoomCountryValue;
  rating: AgeRating;
  isFeatured: boolean;
  welcomeMessage: string;
}

export const STARTER_ROOM_TEMPLATES: StarterRoomTemplate[] = [
  {
    id: 'stage-midnight-acoustic',
    title: 'Midnight Acoustic & Live Vocals',
    topic: 'Open mic acoustic night · 3 min sets · Keep background noise muted',
    category: 'Music & Singing',
    country: 'United States',
    rating: 'G',
    isFeatured: true,
    welcomeMessage:
      'Welcome to TalkStage! Warm up your mic and raise your hand to join the live acoustic queue.',
  },
  {
    id: 'stage-llm-builders',
    title: 'LLM Builders & Open Source Roundtable',
    topic: 'Voice latency, WebGPU inference, and live architecture reviews',
    category: 'Tech & AI',
    country: 'Global',
    rating: 'G',
    isFeatured: true,
    welcomeMessage:
      'Welcome builders! Share what you are shipping in chat or raise your hand for the stage mic.',
  },
  {
    id: 'stage-world-history',
    title: 'Ancient Civilizations & World History',
    topic: 'Cairo to Alexandria trade routes, classic history debates, and open Q&A',
    category: 'Culture & History',
    country: 'Egypt & MENA',
    rating: 'G',
    isFeatured: true,
    welcomeMessage:
      'Pull up a chair for tonight’s history roundtable — all curious minds welcome.',
  },
  {
    id: 'stage-global-lounge',
    title: 'Global Late-Night Coffee & Conversation',
    topic: 'Friendly international voice lounge · All timezones welcome',
    category: 'General Chat',
    country: 'United Kingdom',
    rating: 'G',
    isFeatured: false,
    welcomeMessage:
      'Grab a coffee and say hello in chat! Let everyone know where you are tuning in from.',
  },
  {
    id: 'stage-standup-roast',
    title: 'Stand-Up Roast & Unfiltered Banter (18+)',
    topic: 'Open mic stand-up testing new material · Restricted room guidelines',
    category: 'General Chat',
    country: 'Canada',
    rating: 'R',
    isFeatured: false,
    welcomeMessage:
      'Restricted lounge is live — keep it sharp and respect the stage mic queue.',
  },
  {
    id: 'stage-afterhours-21',
    title: 'After-Hours Philosophy & Night Owls (21+)',
    topic: 'Late night unmoderated discussions on society, arts, and culture',
    category: 'Culture & History',
    country: 'Germany',
    rating: 'A',
    isFeatured: false,
    welcomeMessage:
      'Welcome to the After-Hours lounge. Raise your hand whenever you want the floor.',
  },
];

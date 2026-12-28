export type HubId = 'services' | 'store' | 'tools';

export type ServiceCategory =
  | 'All Services'
  | '₹99 Starter Packs'
  | 'Discord Setup'
  | 'Video Editing'
  | 'Thumbnails & GFX'
  | 'Websites'
  | 'Script Writing'
  | 'YT & Insta Setup'
  | 'Custom AI Music';

export type StoreCategory =
  | 'All Assets'
  | 'SFX & BGM Packs'
  | 'Premium GFX'
  | '4K Backgrounds'
  | 'Fonts & LUTs';

export interface CatalogItem {
  id: string;
  hub: HubId;
  category: string;
  title: string;
  summary: string;
  deliverables: string[];
  price: number; // 0 means FREE or Custom/Request
  priceLabel: string;
  unitLabel?: string;
  turnaround?: string;
  versionOrMeta?: string;
  formatInfo?: string;
  image?: string;
  isFree?: boolean;
  isFreeDrop?: boolean;
  isRequestOnly?: boolean;
  accentNote?: string;
  badge?: string;
  mrp?: number;
  hidden?: boolean;
  featured?: boolean;
}

export interface BgmMoodPreset {
  id: string;
  label: string;
  bpm: string;
  musicalKey: string;
  format: string;
  useCase: string;
  description: string;
  baseFreq: number;
  chordRatios: number[];
  pulseRateMs: number;
  waveform: OscillatorType;
  price: number;
  mrp?: number;
  image?: string;
  hidden?: boolean;
  featured?: boolean;
}

export const OFFICIAL_DISCORD_INVITE = 'https://discord.gg/CU4jcQCpx2';
export const DISCORD_INVITE_URL = OFFICIAL_DISCORD_INVITE;
export const YOUTUBE_CHANNEL_URL =
  'https://youtube.com/@nixnetworkofficial?si=ExkDkb9DiFO_2zf-';
export const DISCORD_WEBHOOK_URL =
  'https://discord.com/api/webhooks/1586980411752583328/epFd4MhD0uhSVUAW1qav2daMAnsR_UVBOE3P71PIPjUUFiZCf3aofwVZ4LCMpoDpOveO';
export const DISCORD_RECEIPTS_WEBHOOK_URL =
  'https://discord.com/api/webhooks/1587026163916607598/vhtVdvsnuZczOTuxcdGzKY6B6CvoQ_boYAv_Fq-Ms4ez_Oviqtsows4QoLmYAscuTjKT';
export const FORMSUBMIT_EMAIL_ENDPOINT =
  'https://formsubmit.co/ajax/nikxnetwork@gmail.com';
export const FORMSUBMIT_FILE_ENDPOINT =
  'https://formsubmit.co/nikxnetwork@gmail.com';
export const CONTACT_EMAIL = 'nikxnetwork@gmail.com';

export const HERO_IMAGE =
  '/src/assets/images/hero_studio_showcase_1798437712744.jpg';

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  'All Services',
  '₹99 Starter Packs',
  'Discord Setup',
  'Video Editing',
  'Thumbnails & GFX',
  'Websites',
  'Script Writing',
  'YT & Insta Setup',
  'Custom AI Music',
];

export const STORE_CATEGORIES: StoreCategory[] = [
  'All Assets',
  'SFX & BGM Packs',
  'Premium GFX',
  '4K Backgrounds',
  'Fonts & LUTs',
];

export const SERVICES: CatalogItem[] = [
  // 1. Discord Server Setup
  {
    id: 'srv-dc-gaming',
    hub: 'services',
    category: 'Discord Setup',
    title: 'Gaming & Esports Server',
    summary:
      'Structured server engineered for Minecraft SMPs, BGMI & Free Fire scrims, and active competitive squads.',
    deliverables: [
      'LFG channels & squad voice rooms',
      'Scrim registration & tournament bots',
      'Auto-roles, scrim points & rule embeds',
      'Anti-spam & clean category layout',
    ],
    price: 499,
    priceLabel: '₹499',
    unitLabel: 'starting',
    turnaround: '24–48 hrs',
    badge: 'POPULAR',
  },
  {
    id: 'srv-dc-creator',
    hub: 'services',
    category: 'Discord Setup',
    title: 'Creator & Community Server',
    summary:
      'Engaging community home built around your YouTube or Instagram audience with automated upload alerts.',
    deliverables: [
      'Auto YouTube / Instagram upload pings',
      'Reaction roles & leveling system',
      'Fan-art, clips & meme showcase zones',
      'VIP member & subscriber perk rooms',
    ],
    price: 599,
    priceLabel: '₹599',
    unitLabel: 'starting',
    turnaround: '24–48 hrs',
    badge: 'POPULAR',
  },
  {
    id: 'srv-dc-business',
    hub: 'services',
    category: 'Discord Setup',
    title: 'Course, EdTech & Business Server',
    summary:
      'High-trust server architecture for coaching programs, digital agencies, and paid communities.',
    deliverables: [
      'Paid tier & automated role gating',
      '1-on-1 Ticket Tool support desk',
      'Anti-raid / anti-nuke Wick security',
      'Custom branded webhook embeds',
    ],
    price: 999,
    priceLabel: '₹999',
    unitLabel: 'starting',
    turnaround: '2–3 days',
  },
  {
    id: 'srv-dc-revamp',
    hub: 'services',
    category: 'Discord Setup',
    title: 'Server Revamp & Bot Configuration',
    summary:
      'Full cleanup and bot tuning for messy existing servers so members stay organized and engaged.',
    deliverables: [
      'Channel, role & permission cleanup',
      'Carl-bot, MEE6 & Wick setup',
      'Temporary "Join to Create" voice channels',
      'Moderation logging & auto-mod rules',
    ],
    price: 349,
    priceLabel: '₹349',
    unitLabel: 'starting',
    turnaround: '12–24 hrs',
  },

  // 2. Video Editing
  {
    id: 'srv-vid-reels',
    hub: 'services',
    category: 'Video Editing',
    title: 'Viral Reels & Shorts Pack',
    summary:
      'Fast-paced vertical edits crafted for maximum watch time across YouTube Shorts, Reels, and TikTok.',
    deliverables: [
      'Dynamic animated captions & highlights',
      'B-roll layering, zoom cuts & motion pops',
      'Trending SFX & beat-matched pacing',
      'Exported in crisp 1080×1920 60fps',
    ],
    price: 399,
    priceLabel: '₹399',
    unitLabel: 'per pack',
    turnaround: '24–48 hrs',
    badge: 'POPULAR',
  },
  {
    id: 'srv-vid-longform',
    hub: 'services',
    category: 'Video Editing',
    title: 'YouTube Long-Form Editing',
    summary:
      'Retention-focused edits for vlogs, commentary, tech reviews, and documentary storytelling.',
    deliverables: [
      'Clean jump cuts & pacing structure',
      'Color correction & balanced audio mix',
      'Motion callouts, lower thirds & transitions',
      'Chapter pacing tailored to retention curves',
    ],
    price: 899,
    priceLabel: '₹899',
    unitLabel: 'starting',
    turnaround: '2–4 days',
  },
  {
    id: 'srv-vid-gaming',
    hub: 'services',
    category: 'Video Editing',
    title: 'Gaming Highlights & Montages',
    summary:
      'High-energy beat-sync montages and comedic gameplay cuts built for BGMI, Valorant, GTA, and Minecraft.',
    deliverables: [
      'Velocity curves & beat-sync kill edits',
      'Meme overlays & comedic timing',
      'Facecam zooms & reactive sound design',
      '1080p / 4K high-bitrate YouTube export',
    ],
    price: 599,
    priceLabel: '₹599',
    unitLabel: 'starting',
    turnaround: '2–3 days',
  },
  {
    id: 'srv-vid-intro',
    hub: 'services',
    category: 'Video Editing',
    title: 'Channel Intros, Outros & Promo Ads',
    summary:
      'Sharp animated brand openers, end-screens, and short product promo spots that command attention.',
    deliverables: [
      'Custom logo reveal & kinetic typography',
      'Synced sound effects & impact hits',
      'Transparent & full-background masters',
      'Optimized for YouTube & ad campaigns',
    ],
    price: 499,
    priceLabel: '₹499',
    unitLabel: 'starting',
    turnaround: '24–48 hrs',
  },

  // 3. Thumbnail & Graphics Design
  {
    id: 'srv-gfx-thumb',
    hub: 'services',
    category: 'Thumbnails & GFX',
    title: 'High-CTR YouTube Thumbnails',
    summary:
      'Scroll-stopping compositions built with clean cutouts, lighting depth, and instant visual hierarchy.',
    deliverables: [
      '3D gaming, vlog, tech or finance styles',
      'Custom rim-lighting & subject retouching',
      'Optional A/B test headline variant',
      'High-res PNG under YouTube 2MB limit',
    ],
    price: 199,
    priceLabel: '₹199',
    unitLabel: 'per thumb',
    turnaround: '12–24 hrs',
    badge: 'FAST TRACK',
  },
  {
    id: 'srv-gfx-brand',
    hub: 'services',
    category: 'Thumbnails & GFX',
    title: 'Full Channel & Social Branding',
    summary:
      'Unified visual identity across YouTube, Instagram, and Discord so viewers recognize you instantly.',
    deliverables: [
      'Primary geometric logo / avatar mark',
      'Responsive YouTube channel banner',
      'Subtle video watermark icon',
      'Matching Instagram highlight covers',
    ],
    price: 799,
    priceLabel: '₹799',
    unitLabel: 'bundle',
    turnaround: '2–3 days',
  },
  {
    id: 'srv-gfx-carousel',
    hub: 'services',
    category: 'Thumbnails & GFX',
    title: 'Social Carousels & Stream Overlays',
    summary:
      'Cohesive swipeable Instagram decks, livestream scenes, and animated-ready Discord profile banners.',
    deliverables: [
      'Multi-slide Instagram carousel layouts',
      'Starting Soon, BRB & Offline stream screens',
      'Custom Discord invite & profile banners',
      'Consistent typography & color palette',
    ],
    price: 499,
    priceLabel: '₹499',
    unitLabel: 'starting',
    turnaround: '24–48 hrs',
  },

  // 4. Website Creation
  {
    id: 'srv-web-portfolio',
    hub: 'services',
    category: 'Websites',
    title: 'Creator & Gamer Portfolio Website',
    summary:
      'Custom dark-theme showcase built to present your work, embeds, brand deals, and contact pipeline.',
    deliverables: [
      'Responsive desktop & mobile design',
      'YouTube, Reels & Discord embeds',
      'Working contact or booking form',
      'Fast loading & SEO metadata setup',
    ],
    price: 1999,
    priceLabel: '₹1,999',
    unitLabel: 'starting',
    turnaround: '3–5 days',
    badge: 'BEST VALUE',
  },
  {
    id: 'srv-web-linkbio',
    hub: 'services',
    category: 'Websites',
    title: 'Custom Link-in-Bio Landing Page',
    summary:
      'Fast mobile-first page replacing generic link tools with your own custom-branded page.',
    deliverables: [
      'Links for socials, Discord & store',
      'Featured video or product highlight card',
      'Custom domain deployment ready',
      'Clean analytics-ready structure',
    ],
    price: 699,
    priceLabel: '₹699',
    unitLabel: 'one-time',
    turnaround: '24–48 hrs',
  },
  {
    id: 'srv-web-business',
    hub: 'services',
    category: 'Websites',
    title: 'Local Business / Shop Website',
    summary:
      'Conversion-ready storefront or service site designed to bring direct calls and WhatsApp orders.',
    deliverables: [
      'Service / product catalog layout',
      'Direct WhatsApp order CTA integration',
      'Google Maps location embed',
      'Mobile-first speed & clear contact details',
    ],
    price: 2499,
    priceLabel: '₹2,499',
    unitLabel: 'starting',
    turnaround: '4–6 days',
  },

  // 5. Script Writing
  {
    id: 'srv-scr-long',
    hub: 'services',
    category: 'Script Writing',
    title: 'YouTube Long-Form Storytelling Script',
    summary:
      'Structured scripts built around strong opening hooks, tension arcs, and natural retention loops.',
    deliverables: [
      'High-retention 15-second opening hook',
      'Visual B-roll & pacing cues included',
      'Re-hook beats every 90 seconds',
      'Clean spoken delivery & strong outro CTA',
    ],
    price: 499,
    priceLabel: '₹499',
    unitLabel: 'per script',
    turnaround: '24–48 hrs',
  },
  {
    id: 'srv-scr-reels',
    hub: 'services',
    category: 'Script Writing',
    title: 'Viral Reels / Shorts Scripts Bundle',
    summary:
      'Punchy 30–60 second short-form scripts crafted using the Hook + Twist + Payoff + CTA formula.',
    deliverables: [
      '5 ready-to-record short-form scripts',
      'Scroll-stopping opening line variations',
      'On-screen caption & cut suggestions',
      'Tailored to your exact niche & voice',
    ],
    price: 349,
    priceLabel: '₹349',
    unitLabel: '5 scripts',
    turnaround: '24 hrs',
    badge: 'FAST TRACK',
  },
  {
    id: 'srv-scr-ideas',
    hub: 'services',
    category: 'Script Writing',
    title: '10x Viral Video Ideas + Titles & Hooks Pack',
    summary:
      'Research-backed topic slate pairing curiosity-driven titles with thumbnail concepts that earn clicks.',
    deliverables: [
      '10 validated content ideas for your niche',
      'High-CTR title variants per concept',
      'Matching thumbnail text & visual briefs',
      'First-line spoken hook for each video',
    ],
    price: 299,
    priceLabel: '₹299',
    unitLabel: 'pack',
    turnaround: '12–24 hrs',
  },

  // 6. YouTube & Instagram Setup
  {
    id: 'srv-yt-launch',
    hub: 'services',
    category: 'YT & Insta Setup',
    title: 'Zero-to-One YouTube Launch Setup',
    summary:
      'Complete foundation setup for new channels so every upload lands with proper metadata and trust.',
    deliverables: [
      'Banner, logo, watermark & bio copy',
      'Channel SEO keywords & upload defaults',
      'Playlist architecture & featured sections',
      'Verification checklist & security setup',
    ],
    price: 699,
    priceLabel: '₹699',
    unitLabel: 'one-time',
    turnaround: '24–48 hrs',
  },
  {
    id: 'srv-yt-audit',
    hub: 'services',
    category: 'YT & Insta Setup',
    title: 'Channel Audit & Full Rebranding',
    summary:
      'Focused review of your packaging, thumbnails, titles, and retention leaks with an actionable fix plan.',
    deliverables: [
      'CTR, title & thumbnail tear-down',
      'Metadata & description template overhaul',
      'Visual identity refresh guidelines',
      '30-day upload roadmap PDF',
    ],
    price: 549,
    priceLabel: '₹549',
    unitLabel: 'audit',
    turnaround: '48 hrs',
  },
  {
    id: 'srv-ig-makeover',
    hub: 'services',
    category: 'YT & Insta Setup',
    title: 'Instagram Aesthetic Profile Makeover',
    summary:
      'Sharp visual and copy overhaul turning profile visitors into followers and direct inquiries.',
    deliverables: [
      'Conversion-focused bio & link copywriting',
      '9-grid layout & color consistency plan',
      'Custom highlight cover set',
      'Researched niche hashtag & keyword vault',
    ],
    price: 449,
    priceLabel: '₹449',
    unitLabel: 'makeover',
    turnaround: '24–48 hrs',
  },

  // 7. Custom AI BGM & Audio Creation
  {
    id: 'srv-bgm-intro',
    hub: 'services',
    category: 'Custom AI Music',
    title: 'Custom Copyright-Free Intro/Outro Beat',
    summary:
      'Signature 10–30 second audio stinger tailored to your brand vibe with zero copyright claims.',
    deliverables: [
      'Original royalty-free beat composition',
      'Two variation cuts (short & extended)',
      'Mastered WAV & MP3 delivery',
      'Full YouTube, Reels & commercial usage',
    ],
    price: 299,
    priceLabel: '₹299',
    unitLabel: 'per beat',
    turnaround: '12–24 hrs',
  },
  {
    id: 'srv-bgm-custom',
    hub: 'services',
    category: 'Custom AI Music',
    title: 'Tailored Background Music',
    summary:
      'Original loopable music produced around your exact pacing—Lo-fi, Trap, Cinematic, Gaming, or Devotional.',
    deliverables: [
      'Custom mood, BPM & instrument direction',
      'Seamless loop point for long-form videos',
      'Clean EQ pocket for voiceover clarity',
      'Claim-free WAV + MP3 master files',
    ],
    price: 449,
    priceLabel: '₹449',
    unitLabel: 'per track',
    turnaround: '24–48 hrs',
    badge: 'POPULAR',
  },

  // 8. ₹99 Creator Starter Essentials
  {
    id: 'srv-99-thumbnail',
    hub: 'services',
    category: '₹99 Starter Packs',
    title: 'High-CTR YouTube / Reel Thumbnail',
    summary:
      'Custom 3D-lit composition engineered for instant scroll-stop impact on mobile feeds.',
    deliverables: [
      '3D-lit subject cutout & rim lighting',
      'Bold outlined high-contrast typography',
      'Mobile-feed tested color & clarity',
      'Full HD export ready to upload',
    ],
    price: 99,
    priceLabel: '₹99',
    unitLabel: 'express',
    turnaround: '24h Express',
    badge: 'CREATOR ACCESS • ₹99',
  },
  {
    id: 'srv-99-discord',
    hub: 'services',
    category: '₹99 Starter Packs',
    title: 'Pro Discord Server Starter Blueprint',
    summary:
      'Clean server architecture with essential roles, permissions, and welcome embed layout.',
    deliverables: [
      'Structured category & channel layout',
      'Core role hierarchy & permissions setup',
      'Branded welcome embed template',
      'Ready-to-launch security checklist',
    ],
    price: 99,
    priceLabel: '₹99',
    unitLabel: 'express',
    turnaround: 'Same Day',
    badge: 'CREATOR ACCESS • ₹99',
  },
  {
    id: 'srv-99-hook-beat',
    hub: 'services',
    category: '₹99 Starter Packs',
    title: '15-Sec Copyright-Free Hook / Intro Beat',
    summary:
      'Punchy trap, lo-fi, or phonk audio sting mastered specifically for Shorts, Reels, and stream intros.',
    deliverables: [
      'Original 15-second royalty-free beat',
      'Trap, lo-fi, or phonk vibe selection',
      'Loudness-mastered for mobile speakers',
      'Clean WAV + MP3 master delivery',
    ],
    price: 99,
    priceLabel: '₹99',
    unitLabel: 'express',
    turnaround: '24h Express',
    badge: 'CREATOR ACCESS • ₹99',
  },
  {
    id: 'srv-99-brand-kit',
    hub: 'services',
    category: '₹99 Starter Packs',
    title: 'Channel / Profile Brand Kit Mini-Pack',
    summary:
      'Cohesive starter identity pairing an avatar frame, banner layout, and color/font palette.',
    deliverables: [
      'Custom profile avatar frame design',
      'Safe-zone tested channel banner layout',
      'Curated color hex & font pairing guide',
      'Matching dark-mode OLED aesthetic',
    ],
    price: 99,
    priceLabel: '₹99',
    unitLabel: 'express',
    turnaround: '24h Express',
    badge: 'CREATOR ACCESS • ₹99',
  },
];

export const COMMUNITY_DROPS: CatalogItem[] = [
  {
    id: 'drop-font-overlay',
    hub: 'store',
    category: 'Community Drop',
    title: 'Nix Network Creator Font & Overlay Pack',
    summary:
      'Curated gaming and agency typography bundle paired with neon glow overlays and dark-mode thumbnail textures.',
    deliverables: [
      'Curated bold display & gaming fonts',
      'Emerald & white neon glow overlays',
      'Dark-mode OLED thumbnail textures',
      'Commercial-ready creator license',
    ],
    price: 0,
    priceLabel: '₹0',
    unitLabel: 'free drop',
    formatInfo: 'OTF / PNG Pack',
    isFree: true,
    isFreeDrop: true,
    badge: 'FREE DROP • ₹0',
  },
  {
    id: 'drop-discord-templates',
    hub: 'store',
    category: 'Community Drop',
    title: 'Minimalist Discord Embed & Rules Template',
    summary:
      'Copy-paste JSON and markdown layouts built for crisp server rules, announcements, and support ticket panels.',
    deliverables: [
      'Clean webhook JSON embed payloads',
      'Structured server rules markdown',
      'Announcement & drop alert cards',
      'Ticket panel welcome message kit',
    ],
    price: 0,
    priceLabel: '₹0',
    unitLabel: 'free drop',
    formatInfo: 'JSON + MD',
    isFree: true,
    isFreeDrop: true,
    badge: 'FREE DROP • ₹0',
  },
  {
    id: 'drop-weekly-giveaway',
    hub: 'store',
    category: 'Community Drop',
    title: 'Weekly Community Giveaway Pass',
    summary:
      'Claim a free entry ticket into our weekly Discord giveaway for custom thumbnails, beats, or server revamps.',
    deliverables: [
      'Verified weekly giveaway entry pass',
      'Eligible for thumbnails, beats & revamps',
      'Join Discord & subscribe on YouTube',
      'Winners announced live on Discord',
    ],
    price: 0,
    priceLabel: '₹0',
    unitLabel: 'free drop',
    formatInfo: 'Community Unlock',
    isFree: true,
    isFreeDrop: true,
    badge: 'FREE DROP • ₹0',
  },
];

export const STORE_ASSETS: CatalogItem[] = [
  {
    id: 'ast-sfx-mega',
    hub: 'store',
    category: 'SFX & BGM Packs',
    title: 'YouTube Creator SFX Mega Pack',
    summary:
      'Clean, punchy sound effects organized for instant drag-and-drop editing in Premiere, CapCut, and KineMaster.',
    deliverables: [
      '150+ Whooshes, Risers, Pops & Hits',
      'Glitch, camera shutter & keyboard SFX',
      'Curated meme & comic timing stings',
      'Stereo 48kHz WAV · Claim-free license',
    ],
    price: 199,
    priceLabel: '₹199',
    formatInfo: '150+ WAV · 420 MB',
    image: '/src/assets/images/store_sfx_vault_1798437712201.jpg',
    accentNote: 'Best Seller',
    badge: 'POPULAR',
  },
  {
    id: 'ast-bgm-vault',
    hub: 'store',
    category: 'SFX & BGM Packs',
    title: 'No-Copyright Gaming & Vlog BGM Vault',
    summary:
      'Loopable background tracks engineered to sit cleanly under dialogue without copyright strikes.',
    deliverables: [
      '25 original Trap, Lo-fi & Cinematic beats',
      'Clean voiceover-safe mid-range mix',
      'Seamless loop versions included',
      'High-bitrate WAV + MP3 folders',
    ],
    price: 299,
    priceLabel: '₹299',
    formatInfo: '25 Tracks · 680 MB',
    image: '/src/assets/images/store_sfx_vault_1798437712201.jpg',
    badge: 'INSTANT',
  },
  {
    id: 'ast-gfx-3d',
    hub: 'store',
    category: 'Premium GFX',
    title: '3D Thumbnail GFX & Rim-Light Overlay Pack',
    summary:
      'High-impact visual elements that give gaming, tech, and commentary thumbnails crisp depth in seconds.',
    deliverables: [
      'Glowing arrows, rings & outline brushes',
      'Fire, smoke, dust & spark PNG overlays',
      'Pre-keyed rim-light flares & particles',
      'Compatible with Photoshop & PixelLab',
    ],
    price: 249,
    priceLabel: '₹249',
    formatInfo: '120+ PNG · 540 MB',
    image: '/src/assets/images/store_gfx_pack_1798437709738.jpg',
    accentNote: 'Creator Pick',
    badge: 'POPULAR',
  },
  {
    id: 'ast-bg-4k',
    hub: 'store',
    category: '4K Backgrounds',
    title: '4K Thumbnail Backgrounds Bundle',
    summary:
      'Curated ultra-sharp dark backdrops tailored for bold foreground text and dramatic subject cutouts.',
    deliverables: [
      'Neon desk & studio setup scenes',
      'Minecraft & GTA shader landscapes',
      'Minimal obsidian abstract gradients',
      '3840×2160 crisp JPG / PNG delivery',
    ],
    price: 149,
    priceLabel: '₹149',
    formatInfo: '60+ 4K Files · 310 MB',
    image: '/src/assets/images/store_bg_bundle_1798437712639.jpg',
    badge: 'INSTANT',
  },
  {
    id: 'ast-fonts-luts',
    hub: 'store',
    category: 'Fonts & LUTs',
    title: 'Pro Thumbnail Fonts & KineMaster/CapCut LUTs',
    summary:
      'Heavy display typefaces paired with moody cinema color grades built for mobile and desktop editors.',
    deliverables: [
      '20 bold gaming & editorial display fonts',
      '15 .CUBE cinematic color LUTs',
      'Quick CapCut & KineMaster import guide',
      'Clean teal, obsidian & punchy contrast looks',
    ],
    price: 179,
    priceLabel: '₹179',
    formatInfo: 'Fonts + .CUBE · 95 MB',
    image: '/src/assets/images/store_fonts_luts_1798437713373.jpg',
    badge: 'INSTANT',
  },
  {
    id: 'ast-free-starter',
    hub: 'store',
    category: 'SFX & BGM Packs',
    title: 'Free Starter SFX & Dark Grid Wallpaper Pack',
    summary:
      'Zero-cost starter kit featuring essential creator transitions and minimalist OLED wallpapers.',
    deliverables: [
      '18 clean whooshes, pops & riser samples',
      '6 pitch-black dark grid 4K wallpapers',
      'Instant unlock sent after order confirmation',
      '100% free for personal & YouTube use',
    ],
    price: 0,
    priceLabel: 'FREE',
    isFree: true,
    formatInfo: '24 Files · 65 MB',
    image: '/src/assets/images/store_free_starter_1798437713355.jpg',
    accentNote: 'Free Unlock',
    badge: 'INSTANT',
  },
  {
    id: 'ast-free-gfx-mini',
    hub: 'store',
    category: 'Premium GFX',
    title: 'Free Mini Rim-Light & Arrow Sample Pack',
    summary:
      'Try Nix Network overlay quality with a compact set of crisp PNG highlights and clean directional arrows.',
    deliverables: [
      '10 clean rim-light glow PNG elements',
      '6 bold vector thumbnail arrows',
      'Works on PixelLab, Canva & Photoshop',
      'Free download link via Discord / Email',
    ],
    price: 0,
    priceLabel: 'FREE',
    isFree: true,
    formatInfo: '16 PNG · 28 MB',
    image: '/src/assets/images/store_gfx_pack_1798437709738.jpg',
    accentNote: 'Free Unlock',
    badge: 'FREE',
  },
  {
    id: 'ast-free-bg-oled',
    hub: 'store',
    category: '4K Backgrounds',
    title: 'Free OLED Dark Abstract Wallpaper Set',
    summary:
      'Minimal emerald-accented obsidian wallpapers crafted for desktop setups and clean channel headers.',
    deliverables: [
      '5 ultra-dark 4K horizontal wallpapers',
      '5 vertical mobile OLED crops',
      'Zero watermarks or compression artifacts',
      'Free unlock delivered instantly',
    ],
    price: 0,
    priceLabel: 'FREE',
    isFree: true,
    formatInfo: '10 4K Files · 42 MB',
    image: '/src/assets/images/store_bg_bundle_1798437712639.jpg',
    accentNote: 'Free Unlock',
    badge: 'FREE',
  },
];

export const TOOL_HUB_ITEMS: CatalogItem[] = [
  {
    id: 'tool-video-mobile',
    hub: 'tools',
    category: 'Mobile Video Editing',
    title: 'Mobile Video Editing Pro Tools',
    summary:
      'Curated preset packs, project templates, and workflow guides for fast phone-first content creators.',
    deliverables: [
      'KineMaster custom layer & transition setups',
      'CapCut velocity, caption & color templates',
      'Alight Motion XML shake & text presets',
      'Node Video glow & optical-flow configs',
    ],
    price: 0,
    priceLabel: 'Free Request',
    isFree: true,
    isRequestOnly: true,
    versionOrMeta: 'Android & iOS · Presets & Guides',
    badge: 'POPULAR',
  },
  {
    id: 'tool-gfx-studio',
    hub: 'tools',
    category: 'GFX & Design Apps',
    title: 'GFX & Design Studio Apps',
    summary:
      'Ready-to-import brushes, font packs, and color grading presets for mobile thumbnail designers.',
    deliverables: [
      'ibis Paint X shading & rim-light brush packs',
      'PixelLab custom font & 3D bevel builds',
      'Lightroom DNG mobile color presets',
      'Thumbnail grid safe-zone templates',
    ],
    price: 0,
    priceLabel: 'Free Request',
    isFree: true,
    isRequestOnly: true,
    versionOrMeta: 'Mobile & Tablet · Resource Packs',
  },
  {
    id: 'tool-audio-suite',
    hub: 'tools',
    category: 'Audio & Voiceover',
    title: 'Audio & Voiceover Suite',
    summary:
      'Studio-style vocal clarity chains and visualizer presets tuned for phone mics and commentary channels.',
    deliverables: [
      'BandLab crisp podcast & commentary presets',
      'Lexis Audio Editor EQ & noise reduction',
      'Avee Player reactive visualizer templates',
      'Quick voiceover mastering checklist',
    ],
    price: 0,
    priceLabel: 'Free Request',
    isFree: true,
    isRequestOnly: true,
    versionOrMeta: 'Mobile & PC · Preset Configs',
    badge: 'INSTANT',
  },
  {
    id: 'tool-gaming-configs',
    hub: 'tools',
    category: 'Gaming & Performance',
    title: 'Gaming Shaders, Texture Packs & FPS Boost',
    summary:
      'Tested visual shaders, crisp PvP texture packs, and balanced settings files to keep frames locked.',
    deliverables: [
      'Low-end & high-end Minecraft shader packs',
      'Clean FPS-friendly PvP texture builds',
      'Graphics tuning & frame-stability guides',
      'Discord install walkthrough included',
    ],
    price: 0,
    priceLabel: 'Free Request',
    isFree: true,
    isRequestOnly: true,
    versionOrMeta: 'PC & Mobile · Configs & Packs',
  },
];

export const BGM_MOODS: BgmMoodPreset[] = [
  {
    id: 'lofi',
    label: 'Lo-fi Chill',
    bpm: '78 BPM',
    musicalKey: 'F Minor',
    format: 'WAV + MP3',
    useCase: 'Vlogs, study, late-night storytelling',
    description:
      'Warm filtered chords with a soft rhythmic pulse built to sit gently behind voiceovers.',
    baseFreq: 174.61,
    chordRatios: [1, 1.189, 1.498, 1.782],
    pulseRateMs: 769,
    waveform: 'triangle',
    price: 149,
  },
  {
    id: 'trap',
    label: 'Dark Trap',
    bpm: '140 BPM',
    musicalKey: 'A Minor',
    format: 'WAV + MP3',
    useCase: 'Gaming edits, reels, hype intros',
    description:
      'Deep sub-weight and tense minor intervals suited for fast cuts and montage drops.',
    baseFreq: 110,
    chordRatios: [1, 1.189, 1.335, 1.498],
    pulseRateMs: 428,
    waveform: 'sawtooth',
    price: 149,
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    bpm: '92 BPM',
    musicalKey: 'D Minor',
    format: 'WAV + MP3',
    useCase: 'Documentaries, brand promos, reveals',
    description:
      'Wide atmospheric pads with slow harmonic swells that give stories scale and weight.',
    baseFreq: 146.83,
    chordRatios: [1, 1.189, 1.498, 2],
    pulseRateMs: 1100,
    waveform: 'sine',
    price: 149,
  },
  {
    id: 'gaming',
    label: 'Cyber Gaming',
    bpm: '128 BPM',
    musicalKey: 'E Minor',
    format: 'WAV + MP3',
    useCase: 'Streams, highlights, tech reviews',
    description:
      'Tight pulsing electronic grooves crafted to drive momentum without cluttering SFX.',
    baseFreq: 164.81,
    chordRatios: [1, 1.189, 1.498, 1.682],
    pulseRateMs: 468,
    waveform: 'square',
    price: 149,
  },
  {
    id: 'devotional',
    label: 'Devotional',
    bpm: '72 BPM',
    musicalKey: 'C Major',
    format: 'WAV + MP3',
    useCase: 'Spiritual shorts, calm narrations, mantras',
    description:
      'Grounded resonant drone and serene fifth intervals designed for calm, reflective edits.',
    baseFreq: 130.81,
    chordRatios: [1, 1.26, 1.498, 2],
    pulseRateMs: 1350,
    waveform: 'sine',
    price: 149,
  },
];

export const ALL_CATALOG_ITEMS: CatalogItem[] = [
  ...SERVICES,
  ...COMMUNITY_DROPS,
  ...STORE_ASSETS,
  ...TOOL_HUB_ITEMS,
];

export function formatInr(amount: number): string {
  if (amount <= 0) return '₹0';
  return `₹${amount.toLocaleString('en-IN')}`;
}

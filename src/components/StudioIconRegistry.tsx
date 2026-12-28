import {
  AudioWaveform,
  Box,
  Briefcase,
  Code2,
  Cpu,
  Crown,
  FileText,
  Flame,
  Gift,
  Globe,
  Headphones,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Music2,
  Package,
  Palette,
  Rocket,
  Server,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  TrendingUp,
  Type,
  Video,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface StudioIconOption {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const STUDIO_ICON_OPTIONS: StudioIconOption[] = [
  { id: 'layout-grid', label: 'Grid', icon: LayoutGrid },
  { id: 'zap', label: 'Zap', icon: Zap },
  { id: 'server', label: 'Server', icon: Server },
  { id: 'video', label: 'Video', icon: Video },
  { id: 'palette', label: 'Palette', icon: Palette },
  { id: 'globe', label: 'Globe', icon: Globe },
  { id: 'file-text', label: 'Script', icon: FileText },
  { id: 'trending-up', label: 'Growth', icon: TrendingUp },
  { id: 'music', label: 'Music', icon: Music2 },
  { id: 'waveform', label: 'Audio', icon: AudioWaveform },
  { id: 'sparkles', label: 'Sparkles', icon: Sparkles },
  { id: 'image', label: 'Image', icon: ImageIcon },
  { id: 'type', label: 'Fonts', icon: Type },
  { id: 'shopping-bag', label: 'Store', icon: ShoppingBag },
  { id: 'smartphone', label: 'Apps', icon: Smartphone },
  { id: 'cpu', label: 'Mods', icon: Cpu },
  { id: 'package', label: 'Bundle', icon: Package },
  { id: 'layers', label: 'Templates', icon: Layers },
  { id: 'briefcase', label: 'Consulting', icon: Briefcase },
  { id: 'crown', label: 'Premium', icon: Crown },
  { id: 'flame', label: 'Hot', icon: Flame },
  { id: 'star', label: 'Star', icon: Star },
  { id: 'rocket', label: 'Launch', icon: Rocket },
  { id: 'gift', label: 'Gift', icon: Gift },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'headphones', label: 'Beats', icon: Headphones },
  { id: 'wrench', label: 'Tools', icon: Wrench },
  { id: 'box', label: 'Pack', icon: Box },
  { id: 'shield', label: 'Safe', icon: ShieldCheck },
];

const ICON_LOOKUP: Record<string, LucideIcon> = Object.fromEntries(
  STUDIO_ICON_OPTIONS.map((opt) => [opt.id, opt.icon])
);

export function resolveStudioIcon(iconId?: string): LucideIcon {
  if (!iconId) return Sparkles;
  return ICON_LOOKUP[iconId] ?? Sparkles;
}

import React from "react";
import {
  BookMarked,
  Compass,
  Crown,
  Dices,
  Feather,
  Film,
  FlaskConical,
  Flower2,
  Gem,
  Home,
  Hourglass,
  Leaf,
  Mail,
  Mountain,
  Shield,
  Sparkles,
  Store,
  Sun,
  Swords,
  Trophy,
  Utensils,
  Zap,
} from "lucide-react";

const ICON_MAP = {
  crown: Crown,
  trophy: Trophy,
  gem: Gem,
  zap: Zap,
  dices: Dices,
  film: Film,
  sun: Sun,
  feather: Feather,
  store: Store,
  flask: FlaskConical,
  swords: Swords,
  shield: Shield,
  utensils: Utensils,
  compass: Compass,
  hourglass: Hourglass,
  mail: Mail,
  home: Home,
  leaf: Leaf,
  bookmark: BookMarked,
  mountain: Mountain,
  flower: Flower2,
  sparkles: Sparkles,
};

export default function StoryIcon({ name, size = 14, className = "" }) {
  const Icon = ICON_MAP[name] || Sparkles;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

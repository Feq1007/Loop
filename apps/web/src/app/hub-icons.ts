import { Activity, BarChart3, Boxes, Brain, CalendarDays, Compass, Home, Sparkles, Target, Timer } from 'lucide-react';
import type { HubRoute } from './routes';

export const HUB_ROUTE_ICONS = {
  today: Home,
  explore: Compass,
  goals: Target,
  schedule: CalendarDays,
  execute: Timer,
  review: BarChart3,
  memory: Brain,
  resources: Boxes,
  system: Activity,
  motion: Sparkles,
} satisfies Record<HubRoute, unknown>;

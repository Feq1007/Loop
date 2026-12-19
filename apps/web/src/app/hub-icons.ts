import { Activity, BarChart3, Brain, CalendarDays, Compass, Home, Target, Timer } from 'lucide-react';
import type { HubRoute } from './routes';

export const HUB_ROUTE_ICONS = {
  today: Home,
  explore: Compass,
  goals: Target,
  schedule: CalendarDays,
  execute: Timer,
  review: BarChart3,
  memory: Brain,
  system: Activity,
} satisfies Record<HubRoute, unknown>;

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCATION,
  HUB_LOOP_ROUTES,
  HUB_ROUTES,
  locationToHash,
  parseHash,
} from '../src/app/routes';

describe('AppShell hash routes', () => {
  it('defaults to today for an empty or unknown hash', () => {
    expect(parseHash('')).toEqual(DEFAULT_LOCATION);
    expect(parseHash('#/hub/not-a-route')).toEqual(DEFAULT_LOCATION);
    expect(parseHash('#/unknown')).toEqual(DEFAULT_LOCATION);
  });

  it('parses every hub route and ignores query strings', () => {
    for (const route of HUB_ROUTES) {
      expect(parseHash(`#/hub/${route}`)).toEqual({ kind: 'hub', spaceId: 'hub', route });
    }
    expect(parseHash('#/hub/goals?focus=goal-1')).toEqual({
      kind: 'hub',
      spaceId: 'hub',
      route: 'goals',
    });
  });

  it('parses Spoke spaces and round-trips hashes', () => {
    const spoke = parseHash('#/spaces/video-studio');
    expect(spoke).toEqual({ kind: 'spoke', spaceId: 'video-studio', route: 'overview' });
    expect(locationToHash(spoke)).toBe('#/spaces/video-studio');
    expect(locationToHash({ kind: 'hub', spaceId: 'hub', route: 'memory' })).toBe(
      '#/hub/memory'
    );
    expect(parseHash('#/spaces/dev%20studio')).toEqual({
      kind: 'spoke',
      spaceId: 'dev studio',
      route: 'overview',
    });
  });

  it('keeps the six loop routes in a stable order', () => {
    expect(HUB_LOOP_ROUTES).toEqual([
      'explore',
      'goals',
      'schedule',
      'execute',
      'review',
      'memory',
    ]);
  });
});

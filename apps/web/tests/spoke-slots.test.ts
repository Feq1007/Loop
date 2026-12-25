import { describe, expect, it } from 'vitest';
import { resolveSpokeSlot } from '../src/pages/spoke/SpokeSlotRegistry';

describe('Spoke custom slot registry (slice 4.2)', () => {
  it('resolves video-studio and dev-studio slots and returns null for unknown IDs', () => {
    expect(resolveSpokeSlot('video-studio')).toBeTruthy();
    expect(resolveSpokeSlot('dev-studio')).toBeTruthy();
    expect(resolveSpokeSlot('non-existent-slot')).toBeNull();
    expect(resolveSpokeSlot(undefined)).toBeNull();
  });
});

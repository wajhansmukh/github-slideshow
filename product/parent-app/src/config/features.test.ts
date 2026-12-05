import { describe, expect, it } from 'vitest';
import { parsePlatforms } from './features';

describe('child platform feature flag', () => {
  it('defaults to Android + Windows only (iOS/Fire hidden)', () => {
    expect(parsePlatforms(undefined)).toEqual(['android', 'windows']);
  });
  it('can be widened at build time and ignores junk', () => {
    expect(parsePlatforms('android, windows,ios,fire,toaster')).toEqual(['android', 'windows', 'ios', 'fire']);
    expect(parsePlatforms('toaster')).toEqual(['android', 'windows']);
  });
});

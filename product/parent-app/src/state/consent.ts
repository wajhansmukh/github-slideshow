import type { ParentalConsentRecord } from '../api';
import { storage } from './storage';

/**
 * Version of the consent wording shown at signup. Bump when the text changes so
 * a new consent can be collected. "draft" until legal review signs off.
 */
export const CONSENT_VERSION = 'ae-cdsl-2026-12-draft';
const KEY = 'kinguard.consent.v1';

export function makeConsentRecord(locale: string, now: Date = new Date()): ParentalConsentRecord {
  return { version: CONSENT_VERSION, acceptedAt: now.toISOString(), guardianAttested: true, locale };
}

export async function saveConsent(r: ParentalConsentRecord): Promise<void> {
  await storage.set(KEY, JSON.stringify(r));
}

export async function loadConsent(): Promise<ParentalConsentRecord | null> {
  try {
    const raw = await storage.get(KEY);
    return raw ? (JSON.parse(raw) as ParentalConsentRecord) : null;
  } catch {
    return null;
  }
}

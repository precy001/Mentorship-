import { randomInt } from 'node:crypto';

/** Letters and digits that can't be mistaken for each other when read aloud or typed (no I, O, 0 or 1). */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const REFERRAL_CODE_LENGTH = 8;
export const REFERRAL_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

export function newReferralCode(): string {
  let code = '';
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i += 1) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** "abcd-2345 efgh" → "ABCD2345EFGH"-style cleanup: spaces and dashes go, letters become capitals. */
export function normalizeReferralCode(value: string | undefined | null): string {
  return (value ?? '').toUpperCase().replace(/[\s-]/g, '');
}

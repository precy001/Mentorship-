import { Transform } from 'class-transformer';

/**
 * National Identification Number: optional, and exactly 11 digits when given. Spaces and dashes typed by people are
 * removed first. An empty value means "no NIN" (on a profile update it clears the stored one).
 */
export const NIN_PATTERN = /^\d{11}$/;
export const NIN_OR_EMPTY_PATTERN = /^(\d{11})?$/;
export const NIN_MESSAGE = 'Enter your 11-digit National Identification Number (NIN).';
export const NormalizeNin = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value));

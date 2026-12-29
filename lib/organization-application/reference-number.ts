import { randomBytes } from "node:crypto";

export const APPLICATION_NUMBER_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const APPLICATION_NUMBER_SUFFIX_LENGTH = 8;

const APPLICATION_NUMBER_PATTERN =
  /^VF-ORG-\d{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

/**
 * Generates a high-entropy public organization application reference number
 * of format `VF-ORG-<YYYY>-<8_CHARS>` using `crypto.randomBytes` with
 * rejection sampling to guarantee uniform character distribution.
 */
export function generateApplicationNumber(year?: number): string {
  const resolvedYear = year ?? new Date().getUTCFullYear();
  if (
    !Number.isInteger(resolvedYear) ||
    resolvedYear < 2000 ||
    resolvedYear > 9999
  ) {
    throw new RangeError("Application year must be a four-digit integer.");
  }

  const alphabetLen = APPLICATION_NUMBER_ALPHABET.length; // 31
  const maxUnbiasedByte = Math.floor(256 / alphabetLen) * alphabetLen; // 248

  let suffix = "";
  while (suffix.length < APPLICATION_NUMBER_SUFFIX_LENGTH) {
    const buf = randomBytes(16);
    for (let i = 0; i < buf.length && suffix.length < APPLICATION_NUMBER_SUFFIX_LENGTH; i++) {
      const byte = buf[i];
      if (byte < maxUnbiasedByte) {
        suffix += APPLICATION_NUMBER_ALPHABET[byte % alphabetLen];
      }
    }
  }

  return `VF-ORG-${resolvedYear}-${suffix}`;
}

export function normalizeApplicationNumber(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidApplicationNumberFormat(value: string): boolean {
  return APPLICATION_NUMBER_PATTERN.test(value);
}

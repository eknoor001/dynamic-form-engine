const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** The one Web Crypto call we need, typed here so the package needs neither DOM nor Node types. */
interface RandomSource {
  getRandomValues<T extends Uint8Array>(array: T): T;
}
const webCrypto = (globalThis as unknown as { crypto: RandomSource }).crypto;

/**
 * Random id such as `fld_k3j9x0q2m1za`. Uses Web Crypto, available in both
 * browsers and Node 22. 12 base-36 characters ≈ 62 bits of randomness.
 */
export function createId(prefix: 'stp' | 'sec' | 'fld' | 'opt'): string {
  const bytes = new Uint8Array(12);
  webCrypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += ALPHABET[byte % ALPHABET.length];
  return `${prefix}_${out}`;
}

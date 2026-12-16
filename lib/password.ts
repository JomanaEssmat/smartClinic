/**
 * Password hashing with scrypt (built into Node, no native dependency).
 *
 * Stored format: scrypt$N$r$p$<salt base64>$<hash base64>
 * Every password gets its own random salt, and scrypt is deliberately slow and
 * memory-hard, so leaked hashes are expensive to crack.
 *
 * Older accounts may still hold the legacy unsalted SHA-256 hash. They are
 * accepted once and re-hashed with scrypt on that successful login.
 */
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";

const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
export const MIN_PASSWORD_LENGTH = 8;

function scrypt(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

function normalize(password: string): string {
  return password.normalize("NFKC");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(normalize(password), salt, KEY_LENGTH, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(
  password: string,
  stored: string
): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (stored.startsWith("scrypt$")) {
    const [, n, r, p, saltB64, hashB64] = stored.split("$");
    const expected = Buffer.from(hashB64 ?? "", "base64");
    if (!expected.length) return { ok: false, needsRehash: false };
    const actual = await scrypt(normalize(password), Buffer.from(saltB64, "base64"), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
    const ok = timingSafeEqual(actual, expected);
    return { ok, needsRehash: ok && (Number(n) !== N || Number(r) !== R || Number(p) !== P) };
  }

  // Legacy: unsalted SHA-256 from the first version of the demo.
  const legacy = Buffer.from(createHash("sha256").update(`smartclinic::${password}`).digest("hex"));
  const expected = Buffer.from(stored);
  const ok = legacy.length === expected.length && timingSafeEqual(legacy, expected);
  return { ok, needsRehash: ok };
}

/** A real hash of a random password, used so unknown emails take as long as known ones. */
let dummyHash: Promise<string> | null = null;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}

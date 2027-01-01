import argon2, { type HashOptions } from 'argon2';

// OWASP-recommended Argon2id baseline (19 MiB memory, 2 iterations, 1 lane).
const ARGON2_OPTIONS: HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(password: string): Promise<string> {
  return (await argon2.hash(password, ARGON2_OPTIONS)) as string;
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

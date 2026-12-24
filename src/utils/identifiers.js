import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
export const newId = () => randomBytes(24).toString('base64url');
export const newOwnerToken = () => randomBytes(32).toString('base64url');
export const tokenHash = token => createHash('sha256').update(String(token)).digest('hex');
export function verifyToken(token, hash) {
  if (!token || !hash) return false;
  const a = Buffer.from(tokenHash(token), 'hex'), b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

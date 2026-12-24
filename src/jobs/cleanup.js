import { cleanupExpired } from '../storage/fileStorage.js';
export async function startCleanup() {
  const removed = await cleanupExpired();
  console.log(`[cleanup] recovery removed ${removed} expired file(s)`);
  const timer = setInterval(async () => {
    try { const count = await cleanupExpired(); if (count) console.log(`[cleanup] removed ${count} expired file(s)`); }
    catch (e) { console.error('[cleanup] failed:', e.message); }
  }, 15_000);
  timer.unref();
}

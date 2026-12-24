import app from './app.js';
import { initStorage } from './storage/fileStorage.js';
import { startCleanup } from './jobs/cleanup.js';
import { startBrowser, closeBrowser, browserHealth } from './services/browserService.js';

const port = Number(process.env.PORT || 3000);
await initStorage();
await startCleanup();
await startBrowser();
const server = app.listen(port, '0.0.0.0', () => console.log(`[server] listening on ${port}; browser=${browserHealth().state}`));

let shuttingDown = false;
async function shutdown(signal, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal}: graceful shutdown`);
  const force = setTimeout(() => process.exit(1), 10000).unref();
  server.close(async () => {
    await closeBrowser();
    clearTimeout(force);
    process.exit(code);
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', error => console.error('[process] unhandled rejection:', error));
process.on('uncaughtException', error => {
  console.error('[process] uncaught exception:', error);
  // A non-zero exit is what makes Railway (restartPolicyType ON_FAILURE) start it again.
  shutdown('uncaughtException', 1);
});

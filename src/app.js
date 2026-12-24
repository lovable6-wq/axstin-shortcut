import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import resolveRouter from './routes/resolve.js';
import statusRouter from './routes/status.js';
import downloadRouter from './routes/download.js';
import filesRouter from './routes/files.js';
import linksRouter from './routes/links.js';
import listsRouter from './routes/lists.js';
import { rateLimit } from './middleware/rateLimit.js';
import { browserHealth } from './services/browserService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
// Behind Railway's proxy; without this every visitor shares one rate-limit bucket.
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' }, contentSecurityPolicy: {
  directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"],
    upgradeInsecureRequests: null
  }
}}));
app.use(express.json({ limit: '16kb' }));
app.use('/api', rateLimit);
app.use(express.static(path.join(__dirname, '../public'), { extensions: ['html'] }));

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'axstin-shortcut', browser: browserHealth(), time: new Date().toISOString() }));
app.use('/api/resolve', resolveRouter);
app.use('/api/status', statusRouter);
app.use('/api/info', statusRouter);
app.use('/api/download', downloadRouter);
app.use('/api/files', filesRouter);
app.use(linksRouter);
app.use('/api/lists', listsRouter);

app.use((err, _req, res, _next) => {
  const status = Number.isInteger(err.status) ? err.status : 500;
  if (status >= 500) console.error('[http-error]', err.message);
  if (res.headersSent) return res.end();
  res.status(status).json({ ok: false, error: status >= 500 ? 'Error interno del servidor.' : err.type ? 'Solicitud inválida.' : err.message });
});
export default app;

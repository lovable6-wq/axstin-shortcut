import { Router } from 'express';
import QRCode from 'qrcode';
import { getRecord, getByShort } from '../storage/fileStorage.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();
const live = record => record && record.expiresAt > Date.now();

// Short link to type on a TV. Rate limited so codes cannot be guessed in bulk.
// TV keyboards like to capitalize the first letter, so case is ignored.
router.get(/^\/([a-z]{4})\/?$/i, rateLimit, (req, res) => {
  const record = getByShort(req.params[0].toLowerCase());
  if (!live(record)) return res.status(404).type('text').send('Enlace expirado o inexistente.');
  res.redirect(`/api/download/${record.id}`);
});

router.get('/api/qr/:id', async (req, res, next) => {
  try {
    const record = getRecord(req.params.id);
    if (!live(record)) return res.status(404).json({ ok: false, error: 'Archivo inexistente o eliminado.' });
    const base = (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(await QRCode.toString(`${base}/${record.short}`, { type: 'svg', margin: 1 }));
  } catch (e) { next(e); }
});
export default router;

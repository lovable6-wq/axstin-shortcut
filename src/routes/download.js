import { Router } from 'express';
import { getRecord, deleteRecord, storageRoot } from '../storage/fileStorage.js';
import { safeFilename } from '../utils/validation.js';
const router = Router();
router.get('/:id', async (req, res, next) => {
  try {
    const record = getRecord(req.params.id);
    if (!record) return res.status(404).json({ ok: false, error: 'Archivo inexistente o eliminado.' });
    if (record.expiresAt <= Date.now()) { await deleteRecord(record.id); return res.status(410).json({ ok: false, error: 'Enlace expirado.' }); }
    res.attachment(safeFilename(record.name)); // encodes non-ASCII names
    res.set({ 'Content-Type': record.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    // Streamed from disk: a large file is never loaded into memory per download.
    res.sendFile(record.diskName, { root: storageRoot() }, error => { if (error && !res.headersSent) next(error); });
  } catch (e) { next(e); }
});
export default router;

import { Router } from 'express';
import { getRecord, readFile, deleteRecord } from '../storage/fileStorage.js';
import { safeFilename } from '../utils/validation.js';
const router = Router();
router.get('/:id', async (req, res, next) => {
  try {
    const record = getRecord(req.params.id);
    if (!record) return res.status(404).json({ ok: false, error: 'Archivo inexistente o eliminado.' });
    if (record.expiresAt <= Date.now()) { await deleteRecord(record.id); return res.status(410).json({ ok: false, error: 'Enlace expirado.' }); }
    const file = await readFile(record);
    res.set({ 'Content-Type': record.mime, 'Content-Length': String(file.length), 'Content-Disposition': `attachment; filename="${safeFilename(record.name).replace(/"/g, '')}"`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    res.send(file);
  } catch (e) { next(e); }
});
export default router;

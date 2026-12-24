import { Router } from 'express';
import { getRecord, deleteRecord } from '../storage/fileStorage.js';
import { verifyToken } from '../utils/identifiers.js';
const router = Router();
router.delete('/:id', async (req, res, next) => {
  try {
    const record = getRecord(req.params.id);
    if (!record) return res.json({ ok: true, deleted: true, message: 'ARCHIVO ELIMINADO' });
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!verifyToken(token, record.ownerHash)) return res.status(403).json({ ok: false, error: 'Credencial de propietario incorrecta.' });
    await deleteRecord(record.id);
    res.json({ ok: true, deleted: true, message: 'ARCHIVO ELIMINADO' });
  } catch (e) { next(e); }
});
export default router;

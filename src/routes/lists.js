import { Router } from 'express';
import { getList, putList } from '../storage/lists.js';
import { parseInput } from '../utils/validation.js';
import { tokenHash, verifyToken } from '../utils/identifiers.js';

const router = Router();
const fail = (res, status, error) => res.status(status).json({ ok: false, error });
router.param('code', (req, res, next, code) => /^\d{8}$/.test(code) ? next() : fail(res, 400, 'El código de lista tiene 8 números.'));

router.get('/:code', async (req, res, next) => {
  try {
    const list = await getList(req.params.code);
    if (!list) return fail(res, 404, 'No hay una lista con ese código. Abre la página en tu teléfono y vuelve a intentar.');
    res.json({ ok: true, items: list.items });
  } catch (e) { next(e); }
});

router.put('/:code', async (req, res, next) => {
  try {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (token.length < 20) return fail(res, 400, 'Falta la credencial de la lista.');
    const current = await getList(req.params.code);
    if (current && !verifyToken(token, current.ownerHash)) return fail(res, 403, 'Ese código de lista ya es de otra persona.');
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length > 50) return fail(res, 400, 'La lista admite hasta 50 favoritos.');
    const clean = items.map(item => {
      const value = String(item?.value || '').trim().slice(0, 300);
      parseInput(value);
      return { name: String(item?.name || '').trim().slice(0, 40) || value, value };
    });
    await putList(req.params.code, { ownerHash: tokenHash(token), items: clean });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
export default router;

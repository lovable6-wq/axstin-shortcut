import { Router } from 'express';
import { parseInput } from '../utils/validation.js';
import { processInput } from '../services/downloadManager.js';
import { newId, newOwnerToken } from '../utils/identifiers.js';
const router = Router();
const jobs = new Map();
router.post('/', async (req, res, next) => {
  try {
    const parsed = parseInput(req.body?.input);
    const jobId = newId();
    const ownerToken = newOwnerToken();
    const job = { id: jobId, state: 'processing', stage: 'Validando entrada', createdAt: Date.now() };
    job.update = (stage, progress) => Object.assign(job, { stage, progress });
    jobs.set(jobId, job);
    res.status(202).json({ ok: true, id: jobId, state: 'processing', ownerToken });
    processInput(parsed, job.update, ownerToken).then(({ record }) => {
      Object.assign(job, { state: 'available', stage: 'Archivo disponible', fileId: record.id, ownerToken,
        info: { name: record.name, mime: record.mime, extension: record.extension, size: record.size, expiresAt: record.expiresAt, short: record.short, apk: record.apk } });
    }).catch(error => {
      // Errors with a status are written for people; anything else is a surprise that goes to the log.
      if (!error.status) console.error('[job]', error);
      Object.assign(job, { state: 'error', stage: 'Error de procesamiento', error: error.status ? error.message : 'No se pudo procesar el enlace. Intenta de nuevo.' });
    })
      // Finished jobs are dropped so the map does not grow forever.
      .finally(() => setTimeout(() => jobs.delete(jobId), 30 * 60_000).unref());
  } catch (e) { next(e); }
});
export function getJob(id) { return jobs.get(id); }
export default router;

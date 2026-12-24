import { Router } from 'express';
import { getJob } from './resolve.js';
import { getRecord } from '../storage/fileStorage.js';
import { queuePosition } from '../services/downloadManager.js';
const router = Router();
router.get('/:id', (req, res) => {
  let job = getJob(req.params.id);
  if (job?.state === 'available' && !(getRecord(job.fileId)?.expiresAt > Date.now()))
    job = { ...job, state: 'error', error: 'El archivo ya expiró o se eliminó.' };
  if (job) return res.json({ ok: true, id: job.id, state: job.state, stage: job.stage, error: job.error,
    progress: job.progress, queue: queuePosition(job.update) || undefined,
    file: job.state === 'available' ? { id: job.fileId, ...job.info } : undefined });
  const record = getRecord(req.params.id);
  if (record) return res.json({ ok: true, id: record.id, state: record.expiresAt <= Date.now() ? 'expired' : 'available',
    file: { id: record.id, name: record.name, mime: record.mime, extension: record.extension, size: record.size, expiresAt: record.expiresAt, short: record.short, apk: record.apk } });
  res.status(404).json({ ok: false, error: 'No se encontró el procesamiento o archivo.' });
});
export default router;

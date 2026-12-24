import test from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

process.env.JOB_QUEUE_TIMEOUT_MS = '50';
process.env.ALLOWED_DOMAINS = 'example.invalid';
process.env.STORAGE_PATH = await fs.mkdtemp(path.join(os.tmpdir(), 'axstin-queue-'));
const { processInput } = await import('../src/services/downloadManager.js');
const storage = await import('../src/storage/fileStorage.js');

test('a queue timeout does not keep the job slot forever', async t => {
  let free;
  const hold = new Promise(resolve => { free = resolve; });
  t.mock.method(dns, 'lookup', async () => [{ address: '1.1.1.1' }]);
  t.mock.method(globalThis, 'fetch', async () => { await hold; return new Response('', { status: 404 }); });
  const job = () => processInput({ kind: 'direct', url: 'https://example.invalid/a' }, () => {}, 't');
  const first = job();
  await assert.rejects(job(), /cola/);
  free();
  await assert.rejects(first, /404/);
  await assert.rejects(job(), /404/);
});

test('files can be deleted at the same time', async () => {
  await storage.initStorage();
  const ids = ['a', 'b', 'c', 'd', 'e'];
  for (const id of ids) await storage.saveFile({ id, ownerToken: 't', file: Buffer.from('x'), meta: { name: 'x', size: 1 } });
  await Promise.all(ids.map(id => storage.deleteRecord(id)));
  assert.equal(storage.allRecords().length, 0);
});

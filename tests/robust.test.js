import test from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

process.env.ALLOWED_DOMAINS = 'example.invalid';
process.env.RETRY_DELAY_MS = '1';
process.env.STORAGE_PATH = await fs.mkdtemp(path.join(os.tmpdir(), 'axstin-robust-'));
await fs.writeFile(path.join(process.env.STORAGE_PATH, 'orphan.blob'), 'x');
const storage = await import('../src/storage/fileStorage.js');
const { processInput } = await import('../src/services/downloadManager.js');
const { inspectFile } = await import('../src/services/fileDetector.js');
await storage.initStorage();

const run = () => processInput({ kind: 'direct', url: 'https://example.invalid/a.txt' }, () => {}, 't');
const ok = () => new Response('hola', { headers: { 'content-type': 'text/plain' } });
const broken = () => new Response(new ReadableStream({ start: c => c.error(new TypeError('terminated')) }), { headers: { 'content-type': 'text/plain' } });
const mock = (t, answers) => {
  t.mock.method(dns, 'lookup', async () => [{ address: '1.1.1.1' }]);
  return t.mock.method(globalThis, 'fetch', async () => answers.shift()());
};
const files = async () => (await fs.readdir(process.env.STORAGE_PATH)).filter(n => /\.(blob|part)$/.test(n));

test('files left by a crash are removed on startup', async () => assert.deepEqual(await files(), []));

test('a cut download or a 503 is retried', async t => {
  mock(t, [broken, () => new Response('', { status: 503 }), ok]);
  const { record } = await run();
  assert.equal(record.size, 4);
  assert.deepEqual(await files(), [record.diskName]);
  await storage.deleteRecord(record.id);
});

test('it gives up with a readable error and leaves nothing on disk', async t => {
  mock(t, [broken, broken, broken]);
  await assert.rejects(run(), /Se cortó la descarga/);
  assert.deepEqual(await files(), []);
});

test('a missing file is not retried', async t => {
  const fetch = mock(t, [() => new Response('', { status: 404 })]);
  await assert.rejects(run(), /404/);
  assert.equal(fetch.mock.callCount(), 1);
});

test('split APKs and odd file names are accepted', async () => {
  const zip = Buffer.from('504b0304140000000000000000000000000000000000000001000000610000', 'hex');
  const headers = new Headers({ 'content-disposition': "attachment; filename*=UTF-8''100%.xapk" });
  assert.equal((await inspectFile(zip, headers, 'https://example.invalid/x')).name, '100%.xapk');
});

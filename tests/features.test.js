import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, deviceFor } from '../src/services/apkInfo.js';

test('APK card shows device and only sensitive permissions', () => {
  const info = summarize({
    package: 'a.b', versionName: '1.2', usesSdk: { minSdkVersion: 21 }, application: { label: ['App'] },
    usesPermissions: [{ name: 'android.permission.INTERNET' }, { name: 'android.permission.READ_SMS' }],
    usesFeatures: [{ name: 'android.software.leanback', required: false }], icon: 'data:image/png;base64,PD94bWw'
  });
  assert.deepEqual(info.permissions, ['Leer tus SMS']);
  assert.equal(info.device, 'TV y celular');
  assert.equal(info.android, '5.0');
  assert.equal(info.label, 'App');
  assert.equal(info.icon, undefined);
  assert.equal(deviceFor({}), 'Celular o tablet');
  assert.equal(deviceFor({ usesFeatures: [{ name: 'android.software.leanback' }] }), 'Solo TV');
});

test('short link is three letters at the root, in any case', async () => {
  const { saveFile, initStorage, deleteRecord } = await import('../src/storage/fileStorage.js');
  const { default: app } = await import('../src/app.js');
  await initStorage();
  const record = await saveFile({ id: 'shorttest', ownerToken: 't', file: Buffer.from('x'), meta: { name: 'a.bin', mime: 'application/octet-stream', size: 1 }, source: 'test' });
  assert.match(record.short, /^[a-z]{3}$/);
  const server = app.listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/${record.short.toUpperCase()}`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/api/download/shorttest');
  } finally { server.close(); await deleteRecord(record.id); }
});

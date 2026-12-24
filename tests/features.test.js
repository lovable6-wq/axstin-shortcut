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

import { createRequire } from 'node:module';
const ApkParser = createRequire(import.meta.url)('app-info-parser/src/apk');

const SENSITIVE = {
  SEND_SMS: 'Enviar SMS', READ_SMS: 'Leer tus SMS', RECEIVE_SMS: 'Recibir SMS',
  READ_CONTACTS: 'Leer contactos', READ_CALL_LOG: 'Ver llamadas', CALL_PHONE: 'Hacer llamadas', READ_PHONE_STATE: 'Datos del teléfono',
  CAMERA: 'Cámara', RECORD_AUDIO: 'Micrófono', ACCESS_FINE_LOCATION: 'Ubicación exacta', ACCESS_COARSE_LOCATION: 'Ubicación aproximada',
  REQUEST_INSTALL_PACKAGES: 'Instalar otras apps', SYSTEM_ALERT_WINDOW: 'Mostrarse sobre otras apps',
  MANAGE_EXTERNAL_STORAGE: 'Todos tus archivos', QUERY_ALL_PACKAGES: 'Ver tus apps instaladas'
};
const ANDROID = { 19: '4.4', 21: '5.0', 22: '5.1', 23: '6', 24: '7.0', 25: '7.1', 26: '8.0', 27: '8.1', 28: '9', 29: '10', 30: '11', 31: '12', 32: '12L', 33: '13', 34: '14', 35: '15', 36: '16' };
const text = value => {
  const first = [].concat(value)[0];
  return typeof first === 'string' && !first.startsWith('resourceId:') ? first.slice(0, 80) : undefined;
};

export function deviceFor(manifest) {
  const features = manifest.usesFeatures || [];
  const leanback = features.find(f => f.name === 'android.software.leanback');
  const noTouch = features.some(f => f.name === 'android.hardware.touchscreen' && f.required === false);
  if (leanback && leanback.required !== false) return 'Solo TV';
  if (leanback || noTouch || JSON.stringify(manifest.application || {}).includes('LEANBACK_LAUNCHER')) return 'TV y celular';
  return 'Celular o tablet';
}

export function summarize(manifest) {
  const names = (manifest.usesPermissions || []).map(p => String(p.name || '').replace(/^android\.permission\./, ''));
  const min = manifest.usesSdk?.minSdkVersion;
  // Only raster icons can be shown; adaptive (XML) icons are skipped.
  const icon = /^data:image\/png;base64,(iVBOR|UklGR|\/9j\/)/.test(manifest.icon || '') && manifest.icon.length < 300_000 ? manifest.icon : undefined;
  return {
    label: text(manifest.application?.label), package: text(manifest.package), version: text(String(manifest.versionName ?? '')),
    android: min ? ANDROID[min] || `API ${min}` : undefined, device: deviceFor(manifest),
    permissions: [...new Set(names.map(n => SENSITIVE[n]).filter(Boolean))], icon
  };
}

// The card is extra information: a file that cannot be parsed is still delivered.
export async function readApkInfo(file) {
  let timer;
  try {
    const slow = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 30_000); });
    return summarize(await Promise.race([new ApkParser(file).parse(), slow]));
  }
  catch (error) { console.warn('[apk] could not read info:', error.message || error); return undefined; }
  finally { clearTimeout(timer); }
}

import dns from 'node:dns/promises';
import net from 'node:net';
import { lookup } from 'node:dns';
import { Agent, fetch as undiciFetch } from 'undici';

const allowed = () => (process.env.ALLOWED_DOMAINS || 'go.aftvnews.com,aftvnews.com,mediafire.com,www.mediafire.com')
  .split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
function publicAddress(address) {
  const version = net.isIP(address);
  if (version === 4) {
    const octets = address.split('.').map(Number), [a,b] = octets;
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)));
  }
  if (version === 6) {
    const v = address.toLowerCase();
    if (v === '::1' || v === '::' || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('ff')) return false;
    if (v.startsWith('::ffff:')) return publicAddress(v.slice(7));
    return v.startsWith('2') || v.startsWith('3'); // Global unicast 2000::/3 only.
  }
  return false;
}
// anyHost: the target of an AFTVnews code may live on any public site. HTTPS and public-IP checks still apply.
export async function validateExternalUrl(raw, { anyHost = false } = {}) {
  let url;
  try { url = new URL(raw); } catch { throw Object.assign(new Error('URL de destino inválida.'), { status: 400 }); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Object.assign(new Error('Destino HTTPS no permitido.'), { status: 403 });
  const host = url.hostname.toLowerCase();
  if (!anyHost && !allowed().some(domain => host === domain || host.endsWith(`.${domain}`))) throw Object.assign(new Error(`Dominio no permitido: ${host}`), { status: 403 });
  const records = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (!records.length || records.some(record => !publicAddress(record.address))) throw Object.assign(new Error('El destino no resuelve a una dirección pública.'), { status: 403 });
  return url;
}
// For hosts outside the allowlist the address is checked again as the socket connects,
// so a DNS answer that changes after validation cannot reach a private network.
const publicOnly = new Agent({ connect: { lookup(hostname, options, callback) {
  lookup(hostname, { ...options, all: true }, (error, records) => {
    if (error) return callback(error);
    if (!records.length || records.some(r => !publicAddress(r.address))) return callback(new Error('Dirección no pública'));
    if (options.all) return callback(null, records);
    callback(null, records[0].address, records[0].family);
  });
} } });
export function guardedFetch(url, options, anyHost) {
  return anyHost ? undiciFetch(url, { ...options, dispatcher: publicOnly }) : fetch(url, options);
}
export { publicAddress };

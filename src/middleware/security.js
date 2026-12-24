import dns from 'node:dns/promises';
import net from 'node:net';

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
export async function validateExternalUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw Object.assign(new Error('URL de destino inválida.'), { status: 400 }); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Object.assign(new Error('Destino HTTPS no permitido.'), { status: 403 });
  const host = url.hostname.toLowerCase();
  if (!allowed().some(domain => host === domain || host.endsWith(`.${domain}`))) throw Object.assign(new Error(`Dominio no permitido: ${host}`), { status: 403 });
  const records = await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (!records.length || records.some(record => !publicAddress(record.address))) throw Object.assign(new Error('El destino no resuelve a una dirección pública.'), { status: 403 });
  return url;
}
export { publicAddress };

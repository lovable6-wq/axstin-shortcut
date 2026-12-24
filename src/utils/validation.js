const AFTV_HOSTS = new Set(['go.aftvnews.com', 'aftvnews.com', 'www.aftvnews.com']);
export function parseInput(input) {
  if (typeof input !== 'string') throw Object.assign(new Error('Introduce un código o enlace.'), { status: 400 });
  const value = input.trim();
  if (/^\d{1,20}$/.test(value)) return { kind: 'aftv', code: value, url: `https://go.aftvnews.com/${value}` };
  let url;
  try { url = new URL(value); } catch { throw Object.assign(new Error('El código o URL no es válido.'), { status: 400 }); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Object.assign(new Error('Solo se admiten URL HTTPS públicas.'), { status: 400 });
  if (AFTV_HOSTS.has(url.hostname.toLowerCase())) {
    const match = url.pathname.match(/^\/(\d{1,20})\/?$/);
    if (!match) throw Object.assign(new Error('La URL AFTVnews debe contener un código numérico.'), { status: 400 });
    return { kind: 'aftv', code: match[1], url: `https://go.aftvnews.com/${match[1]}` };
  }
  return { kind: 'direct', url: url.toString() };
}
export function safeFilename(name = 'download') {
  const cleaned = String(name).replace(/[\\/\0-\x1f\x7f<>:"|?*]/g, '_').replace(/^\.+/, '').trim().slice(0, 180);
  return cleaned || 'download';
}

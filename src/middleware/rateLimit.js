const buckets = new Map();
export function rateLimit(req, res, next) {
  // The page polls status every 700ms; counting those reads blocked any job longer than ~20s.
  if (req.method === 'GET' && /^\/(status|info|health|download)(\/|$)/.test(req.path)) return next();
  // Deleting needs the owner token, and "delete all" sends one request per file.
  if (req.method === 'DELETE' && /^\/files\//.test(req.path)) return next();
  const max = Number(process.env.RATE_LIMIT_MAX || 30), windowMs = 60_000, key = req.ip || 'unknown';
  const now = Date.now(), entry = buckets.get(key) || { count: 0, start: now };
  if (now - entry.start >= windowMs) { entry.count = 0; entry.start = now; }
  entry.count++; buckets.set(key, entry);
  if (entry.count > max) return res.status(429).json({ ok: false, error: 'Demasiadas solicitudes. Intenta más tarde.' });
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.start > windowMs) buckets.delete(k);
  next();
}

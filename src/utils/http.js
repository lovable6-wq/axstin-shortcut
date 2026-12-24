// Headers arriving does not mean the body will: every page read has a deadline and a size cap.
export async function readText(response, limit = 2 * 1024 * 1024) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; reader.cancel().catch(() => {}); }, Number(process.env.REQUEST_TIMEOUT_MS || 20000));
  const chunks = []; let total = 0;
  try {
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      chunks.push(Buffer.from(value));
    }
  } catch { throw Object.assign(new Error('Se cortó la conexión con el destino.'), { status: 502 }); }
  finally { clearTimeout(timer); reader.cancel().catch(() => {}); }
  if (timedOut) throw Object.assign(new Error('El destino tardó demasiado en responder.'), { status: 504 });
  return Buffer.concat(chunks).toString('utf8');
}

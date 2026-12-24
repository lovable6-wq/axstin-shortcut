const $ = s => document.querySelector(s);
const form = $('#resolve-form'), input = $('#input'), btn = $('#resolve-btn');
const results = $('#results'), notice = $('#notice'), toolbar = $('#toolbar');
const MAX_ITEMS = 20, PARALLEL = 2;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const humanSize = n => n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const showNotice = msg => { notice.textContent = msg; notice.classList.remove('hidden'); };

// History lives in this tab only, together with the tokens needed to delete.
const saved = () => JSON.parse(sessionStorage.getItem('files') || '[]');
const remember = entry => sessionStorage.setItem('files', JSON.stringify([...saved().filter(x => x.id !== entry.id), entry]));
const forget = id => sessionStorage.setItem('files', JSON.stringify(saved().filter(x => x.id !== id)));

async function api(url, options) {
  const r = await fetch(url, options).catch(() => { throw new Error('Sin conexión. Revisa tu internet.'); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Error ${r.status}`), { status: r.status });
  return data;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function newCard(label) {
  const card = el('article', 'result glass');
  results.prepend(card); updateToolbar();
  card.label = label;
  return card;
}
function updateToolbar() {
  const ready = results.querySelectorAll('[data-file]').length;
  toolbar.classList.toggle('hidden', !ready);
  $('#count').textContent = `${ready} archivo${ready === 1 ? '' : 's'} disponible${ready === 1 ? '' : 's'}`;
}
function head(card, status, tone) {
  const row = el('div', 'result-head');
  row.append(el('span', 'kicker', card.label), el('span', `status-pill ${tone || ''}`, status));
  return row;
}
function bar(percent) {
  const track = el('div', 'bar'), fill = el('i');
  fill.style.width = `${percent}%`; track.append(fill);
  return track;
}
function renderProgress(card, job) {
  const { received, total } = job.progress || {};
  const percent = total ? Math.min(100, Math.round(received / total * 100)) : null;
  let detail = job.stage || 'Procesando';
  if (job.queue) detail = `En cola: posición ${job.queue}`;
  else if (percent !== null) detail = `${detail} · ${percent}% (${humanSize(received)} de ${humanSize(total)})`;
  else if (received) detail = `${detail} · ${humanSize(received)}`;
  card.replaceChildren(head(card, '● PROCESANDO', 'busy'), el('div', 'detail', detail), bar(percent || 0));
}
function renderMessage(card, status, message, retry) {
  delete card.dataset.file;
  card.replaceChildren(head(card, status, 'off'), el('div', 'detail', message));
  if (retry) {
    const again = el('button', 'ghost', 'REINTENTAR'); again.type = 'button';
    again.addEventListener('click', () => run(card.label, card));
    card.append(again);
  }
  updateToolbar();
}
async function remove(card) {
  const entry = saved().find(x => x.id === card.dataset.file);
  await api(`/api/files/${card.dataset.file}`, { method: 'DELETE', headers: { Authorization: `Bearer ${(entry && entry.token) || ''}` } });
  forget(card.dataset.file); clearInterval(card.timer);
  renderMessage(card, 'ELIMINADO', 'El archivo se eliminó y su link ya no funciona.');
}
function apkCard(apk) {
  const box = el('div', 'apk');
  if (apk.icon) { const icon = el('img'); icon.src = apk.icon; icon.alt = ''; box.append(icon); }
  const info = el('div');
  info.append(el('b', '', [apk.label || apk.package, apk.version].filter(Boolean).join(' · ')));
  info.append(el('small', '', [apk.device, apk.android && `Android ${apk.android} o más`].filter(Boolean).join(' · ')));
  if (apk.package) info.append(el('small', '', apk.package));
  const tags = el('div', 'tags');
  tags.append(...(apk.permissions.length ? apk.permissions.map(p => el('span', '', p)) : [el('span', 'safe', 'Sin permisos sensibles')]));
  info.append(tags); box.append(info);
  return box;
}
function renderFile(card, file) {
  card.dataset.file = file.id;
  const link = `${location.origin}/${file.short}`;
  const left = el('b'), track = bar(100);
  const meta = el('div', 'meta');
  for (const [name, value] of [['Formato', el('b', '', file.extension || file.mime)], ['Tamaño', el('b', '', humanSize(file.size))], ['Vence en', left]]) {
    const box = el('div', '', name); box.append(value); meta.append(box);
  }
  const short = el('div', 'short');
  short.append(el('small', '', 'LINK PARA LA TV'), el('span', '', link.replace(/^https?:\/\//, '')));
  const download = el('a', 'download', 'DESCARGAR'); download.href = `/api/download/${encodeURIComponent(file.id)}`;
  const copy = el('button', 'ghost', 'COPIAR LINK'), qr = el('button', 'ghost', 'VER QR'), del = el('button', 'ghost', 'ELIMINAR');
  copy.type = qr.type = del.type = 'button';
  // Same window: TV browsers such as Downloader often ignore new tabs.
  const open = el('a', 'ghost', 'ABRIR LINK'); open.href = link;
  const image = el('img', 'qr hidden'); image.alt = 'Código QR del link';
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); copy.textContent = 'COPIADO ✓'; setTimeout(() => copy.textContent = 'COPIAR LINK', 1500); }
    catch { showNotice(link); }
  });
  qr.addEventListener('click', () => { if (!image.src) image.src = `/api/qr/${encodeURIComponent(file.id)}`; image.classList.toggle('hidden'); });
  del.addEventListener('click', () => { if (confirm('¿Eliminar este archivo ahora?')) remove(card).catch(e => showNotice(e.message)); });
  const actions = el('div', 'actions'); actions.append(download, open, copy, qr, del);
  // Entries restored from history keep the code they came from as their label.
  const fav = el('button', 'ghost', '★ FAVORITO'); fav.type = 'button';
  fav.addEventListener('click', () => { if (addFavorite(card.label, (file.apk && file.apk.label) || file.name)) fav.textContent = '★ GUARDADO'; });
  actions.append(fav);
  card.replaceChildren(head(card, '● DISPONIBLE'), el('div', 'file-name', file.name), ...(file.apk ? [apkCard(file.apk)] : []), meta, track, short, actions, image);

  const lifetime = 12 * 60000;
  const tick = () => {
    const ms = Math.max(0, Number(file.expiresAt) - Date.now());
    left.textContent = `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms % 60000 / 1000)).padStart(2, '0')}`;
    track.firstChild.style.width = `${Math.min(100, ms / lifetime * 100)}%`;
    if (!ms) { clearInterval(card.timer); forget(file.id); renderMessage(card, 'EXPIRADO', 'El tiempo terminó y el archivo se borró.'); }
  };
  card.timer = setInterval(tick, 500); tick(); updateToolbar();
}
async function run(value, card = newCard(value)) {
  try {
    renderProgress(card, { stage: 'Enviando' });
    let job;
    // A busy server or the per-minute limit clears on its own, so wait and try again.
    for (let attempt = 0; !job; attempt++) {
      try {
        job = await api('/api/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: value }) });
      } catch (e) {
        if (![429, 503].includes(e.status) || attempt >= 6) throw e;
        renderProgress(card, { stage: 'Servidor ocupado, reintentando' }); await sleep(10000);
      }
    }
    for (let misses = 0;;) {
      let data;
      try { data = await api(`/api/status/${job.id}`); misses = 0; }
      catch (e) {
        // A dropped connection or a server restarting is not a failed job yet.
        if (e.status === 404) throw new Error('El servidor se reinició. Toca reintentar.');
        if (++misses > 15) throw e;
        await sleep(2000); continue;
      }
      if (data.state === 'error') throw new Error(data.error);
      if (data.state === 'available') {
        remember({ id: data.file.id, token: job.ownerToken, label: card.label });
        return renderFile(card, data.file);
      }
      renderProgress(card, data);
      await sleep(800);
    }
  } catch (e) { renderMessage(card, 'FALLÓ', e.message, true); }
}
form.addEventListener('submit', async e => {
  e.preventDefault(); notice.classList.add('hidden');
  const all = [...new Set(input.value.split(/[\s,;]+/).filter(Boolean))];
  if (!all.length) return;
  if (all.length > MAX_ITEMS) showNotice(`Se procesan los primeros ${MAX_ITEMS} de ${all.length}.`);
  const queue = all.slice(0, MAX_ITEMS).map(value => [value, newCard(value)]);
  queue.forEach(([, card]) => renderProgress(card, { stage: 'Esperando turno' }));
  btn.disabled = true; input.value = '';
  await Promise.all(Array.from({ length: PARALLEL }, async () => { while (queue.length) await run(...queue.shift()); }));
  btn.disabled = false;
});
input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!btn.disabled) btn.click(); } });
$('#delete-all').addEventListener('click', async () => {
  if (!confirm('¿Eliminar todos los archivos de esta lista?')) return;
  for (const card of results.querySelectorAll('[data-file]')) await remove(card).catch(e => showNotice(e.message));
});
for (const entry of saved()) {
  api(`/api/info/${entry.id}`)
    .then(data => data.state === 'available' ? renderFile(newCard(entry.label), data.file) : forget(entry.id))
    .catch(e => { if (e.status === 404) forget(entry.id); });
}

// TV browsers can be old, so no optional chaining here. Remote arrows move focus; OK presses it.
const grid = document.querySelector('#grid'), setup = document.querySelector('#setup'), input = document.querySelector('#code');
const change = document.querySelector('#change'), message = document.querySelector('#message');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function api(url, options) {
  const r = await fetch(url, options).catch(() => { throw new Error('Sin conexión. Revisa el internet de la tele.'); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Error ' + r.status), { status: r.status });
  return data;
}
function ask(error) {
  message.textContent = error || '';
  grid.replaceChildren(); setup.classList.remove('hidden'); change.classList.add('hidden'); input.focus();
}
async function show(code) {
  try {
    message.textContent = 'Cargando…';
    const { items } = await api('/api/lists/' + code);
    localStorage.setItem('tvList', code);
    setup.classList.add('hidden'); change.classList.remove('hidden');
    message.textContent = items.length ? 'Elige una app y presiona OK.' : 'Tu lista está vacía.';
    grid.replaceChildren(...items.map(tile));
    if (grid.firstChild) grid.firstChild.focus();
  } catch (e) { ask(e.message); }
}
function tile(item) {
  const button = document.createElement('button'), status = document.createElement('small');
  button.type = 'button'; button.append(item.name, status);
  let busy = false;
  button.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    try {
      status.textContent = 'Preparando…';
      const job = await api('/api/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: item.value }) });
      for (let misses = 0;;) {
        let data;
        try { data = await api('/api/status/' + job.id); misses = 0; }
        catch (e) {
          if (e.status === 404) throw new Error('El servidor se reinició. Presiona OK otra vez.');
          if (++misses > 15) throw e;
          await sleep(2000); continue;
        }
        if (data.state === 'error') throw new Error(data.error);
        if (data.state === 'available') {
          status.textContent = 'Listo. Descargando… ' + location.host + '/d/' + data.file.short;
          location.href = '/api/download/' + data.file.id;
          break;
        }
        const p = data.progress;
        status.textContent = data.queue ? 'En cola: ' + data.queue : p && p.total ? 'Bajando ' + Math.round(p.received / p.total * 100) + '%' : 'Preparando…';
        await sleep(900);
      }
    } catch (e) { status.textContent = e.message; }
    busy = false;
  });
  return button;
}
setup.addEventListener('submit', e => {
  e.preventDefault();
  const code = input.value.replace(/\D/g, '');
  if (code.length === 8) show(code); else message.textContent = 'Son 8 números.';
});
change.addEventListener('click', () => { localStorage.removeItem('tvList'); input.value = ''; ask(); });
document.addEventListener('keydown', e => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step || (document.activeElement === input && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) return;
  const items = [...document.querySelectorAll('button, input')].filter(x => x.offsetParent);
  const columns = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  const inGrid = document.activeElement.parentNode === grid;
  const jump = inGrid && (e.key === 'ArrowUp' || e.key === 'ArrowDown') ? columns : 1;
  const next = items[Math.max(0, Math.min(items.length - 1, items.indexOf(document.activeElement) + step * jump))];
  if (next) next.focus();
  e.preventDefault();
});
const saved = localStorage.getItem('tvList');
if (saved) show(saved); else ask();

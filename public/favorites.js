// Favorites live in this browser; the server copy is what the TV reads.
(() => {
  const box = document.querySelector('#favorites'), list = document.querySelector('#fav-list'), tv = document.querySelector('#tv-code');
  const random = length => [...crypto.getRandomValues(new Uint8Array(length))];
  const newCode = () => random(8).map(n => n % 10).join('');
  const read = () => {
    try { const data = JSON.parse(localStorage.getItem('favorites')); return data && Array.isArray(data.items) ? data : null; }
    catch { return null; }
  };
  const fresh = { code: newCode(), token: random(24).map(n => n.toString(16).padStart(2, '0')).join(''), items: [] };
  const load = () => read() || fresh;
  const store = data => localStorage.setItem('favorites', JSON.stringify(data));

  async function sync(retry = true) {
    const data = load();
    const r = await fetch(`/api/lists/${data.code}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.token}` },
      body: JSON.stringify({ items: data.items })
    });
    if (r.status === 403 && retry) { store({ ...data, code: newCode() }); render(); return sync(false); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo guardar la lista.');
  }
  const save = data => { store(data); render(); sync().catch(e => alert(e.message)); };

  function render() {
    const data = load();
    box.classList.toggle('hidden', !data.items.length);
    tv.textContent = data.code.replace(/(\d{4})/, '$1 ');
    list.replaceChildren(...data.items.map(item => {
      const row = document.createElement('div'); row.className = 'fav';
      const name = document.createElement('span'); name.textContent = item.name;
      const go = document.createElement('button'); go.type = 'button'; go.textContent = 'GENERAR';
      go.addEventListener('click', () => run(item.value));
      const drop = document.createElement('button'); drop.type = 'button'; drop.className = 'ghost'; drop.textContent = 'QUITAR';
      drop.addEventListener('click', () => save({ ...load(), items: load().items.filter(x => x.value !== item.value) }));
      row.append(name, go, drop);
      return row;
    }));
  }
  window.addFavorite = (value, suggested) => {
    const name = prompt('Nombre del favorito', suggested);
    if (name === null) return false;
    const data = load();
    save({ ...data, items: [...data.items.filter(x => x.value !== value), { name: name.trim() || suggested, value }] });
    return true;
  };
  render();
  if (load().items.length) sync().catch(() => {});
})();

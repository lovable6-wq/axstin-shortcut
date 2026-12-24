import fs from 'node:fs/promises';
import path from 'node:path';
import { storageRoot } from './fileStorage.js';

// Favorite lists, shared between a phone and a TV. The phone keeps its own copy and re-uploads it,
// so losing this file (a redeploy without a volume) is repaired the next time the page is opened.
const MAX_LISTS = 500;
let lists;
let pending = Promise.resolve();
const file = () => path.join(storageRoot(), 'lists.json');
async function load() {
  if (lists) return lists;
  let data = [];
  try { data = new Map(JSON.parse(await fs.readFile(file(), 'utf8'))); } catch { /* first run, or a damaged file */ }
  lists ||= new Map(data);
  return lists;
}
export async function getList(code) { return (await load()).get(code); }
export async function putList(code, list) {
  const all = await load();
  all.delete(code); all.set(code, list);
  while (all.size > MAX_LISTS) all.delete(all.keys().next().value);
  const next = pending.then(async () => {
    await fs.mkdir(storageRoot(), { recursive: true });
    await fs.writeFile(`${file()}.tmp`, JSON.stringify([...all]), { mode: 0o600 });
    await fs.rename(`${file()}.tmp`, file());
  });
  pending = next.catch(() => {});
  return next;
}

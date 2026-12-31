// usado pela página e pelo ajudante (sw.js): busca, abre e guarda cada arquivo
const SAL = '0d9201852f7674f58d4ef23b43f11784', VOLTAS = +'600000';
const RAIZ = new URL('./', self.registration ? self.registration.scope : location.href).href;
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff: 'font/woff', webmanifest: 'application/manifest+json' };
const caixa = () => caches.open('receitas');
const ate = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('demorou')), ms))]);
// o banco do iPhone às vezes trava na primeira abertura: ninguém espera por ele mais de 2,5 s
const banco = (modo, faz) => ate(new Promise((ok, no) => { const a = indexedDB.open('receitas', 1); a.onupgradeneeded = () => a.result.createObjectStore('c'); a.onerror = () => no(a.error); a.onsuccess = () => { try { const t = a.result.transaction('c', modo), r = faz(t.objectStore('c')); t.oncomplete = () => { a.result.close(); ok(r.result); }; t.onerror = t.onabort = () => { a.result.close(); no(t.error); }; } catch (e) { a.result.close(); no(e); } }; }), 2500);
const limpa = c => String(c || '').toLowerCase().replace(/[^a-z]/g, '');
const decifra = (k, b) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12));
async function fazChave(codigo) {
  const enc = new TextEncoder(), base = await crypto.subtle.importKey('raw', enc.encode(codigo), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(SAL), iterations: VOLTAS }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
const leCaixa = async n => { try { const r = await (await caixa()).match(RAIZ + '_/' + n); return r ? await r.json() : null; } catch { return null; } };
const poeCaixa = async (n, v) => (await caixa()).put(RAIZ + '_/' + n, new Response(JSON.stringify(v)));
const leMapa = () => leCaixa('mapa'), poeMapa = m => poeCaixa('mapa', m);
let chaveViva = null;
async function leChave() {
  if (chaveViva) return chaveViva;
  const k = await banco('readonly', c => c.get('chave')).catch(() => null); if (k) return chaveViva = k;
  const cod = await leCaixa('codigo') || await banco('readonly', c => c.get('codigo')).catch(() => null);
  if (!cod) throw new Error('sem chave');
  return chaveViva = await fazChave(cod);
}
async function pega(rel, mapa, chave) {
  const [nome] = mapa.a[rel], c = await caixa(), onde = `${RAIZ}_/${nome}`, tem = await c.match(onde);
  if (tem) return tem;
  const r = await fetch(`${RAIZ}x/${nome}`); if (!r.ok) throw new Error('rede ' + r.status);
  const claro = await decifra(chave || await leChave(), await r.arrayBuffer());
  const resp = new Response(claro, { headers: { 'Content-Type': TIPOS[rel.split('.').pop()] || 'application/octet-stream', 'Content-Length': claro.byteLength } });
  try { await c.put(onde, resp.clone()); } catch {} // celular cheio: mostra mesmo sem conseguir guardar
  return resp;
}

let mapa = null;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
async function serve(e, rel) {
  if (!mapa || e.request.mode === 'navigate') mapa = await leMapa();
  if (!mapa || !mapa.a[rel]) return fetch(e.request);
  try { return await pega(rel, mapa); } catch (erro) { if (e.request.mode === 'navigate') return fetch(e.request); return Response.error(); }
}
self.addEventListener('fetch', e => {
  const u = e.request.url.split(/[?#]/)[0];
  if (e.request.method !== 'GET' || !u.startsWith(RAIZ)) return;
  const rel = decodeURI(u.slice(RAIZ.length)) || 'index.html';
  if (/^(x\/|lista\.bin|sw\.js)/.test(rel)) return;
  e.respondWith(serve(e, rel));
});

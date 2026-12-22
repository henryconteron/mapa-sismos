'use strict';
// Prueba aislada del trabajador sin teselas externas ni escritura en el navegador.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { strict: assert } = require('node:assert');
const datos = new Map();
const cache = {
  match: async k => datos.get(k)?.clone(),
  put: async (k,r) => datos.set(k,r),
  keys: async () => [...datos.keys()],
  delete: async k => datos.delete(k)
};
let red;
const contexto = vm.createContext({
  self: { addEventListener() {}, clients: { matchAll: async () => [] } },
  caches: { open: async () => cache }, fetch: (...args) => red(...args),
  URL, Response, Request, Headers, AbortController, setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout, console
});
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8'), contexto);
const req = new Request('https://tile.openstreetmap.org/1/1/1.png');
const usar = async () => (await contexto.tesela(req)).text();
const poner = control => datos.set(req.url, new Response('anterior', { headers: {
  Date: new Date(Date.now() - 3600000).toUTCString(), 'Cache-Control': control
}}));
(async () => {
  let n = 0;
  red = async () => { n++; return new Response('nueva'); };
  poner('max-age=86400');
  assert.equal(await usar(), 'anterior');
  assert.equal(n, 0);
  console.log('OK tesela vigente sin red');
  poner('max-age=60');
  assert.equal(await usar(), 'nueva');
  console.log('OK revalidación de tesela vencida');
  poner('max-age=60');
  red = async () => new Response('', {status:503});
  assert.equal(await usar(), 'anterior');
  red = async () => { throw new Error('desconexión'); };
  assert.equal(await usar(), 'anterior');
  console.log('OK copia ante 503 y caída');
  datos.clear();
  red = async () => new Response('privada', {headers:{'Cache-Control':'no-store'}});
  assert.equal(await usar(), 'privada');
  assert.equal(datos.size,0);
  console.log('OK no-store');
})().catch(e => { console.error(e); process.exitCode = 1; });

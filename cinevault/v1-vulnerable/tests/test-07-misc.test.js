// Tests funcionales: health check y manejo de rutas no encontradas.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createClient } = require('./helpers/server');

let server;
let client;

before(async () => {
  server = await startTestServer();
  client = createClient(server.baseURL);
});

after(async () => {
  await server.stop();
});

test('GET /health responde que la aplicación está operativa', async () => {
  const res = await client.request('GET', '/health');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'ok');
});

test('una ruta inexistente devuelve la página 404', async () => {
  const res = await client.request('GET', '/ruta-inexistente');
  assert.equal(res.status, 404);
  const html = await res.text();
  assert.match(html, /no encontrada|404/i);
});

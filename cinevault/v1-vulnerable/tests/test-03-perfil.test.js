// Tests funcionales: ver el perfil propio.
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

test('sin sesión, /perfil/:id redirige al login', async () => {
  const res = await client.request('GET', '/perfil/1');
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /\/login/);
});

test('un usuario logueado ve su propio perfil', async () => {
  await client.request('POST', '/login', {
    form: { email: 'usuario2@cinevault.com', password: 'password' }
  });
  const res = await client.request('GET', '/perfil/3');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /usuario2@cinevault.com/);
  assert.match(html, /Usuario Dos/);
});

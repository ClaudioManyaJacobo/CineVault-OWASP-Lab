// Tests funcionales: ver catálogo, buscar películas y ver detalle (integración TMDB).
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

test('GET / muestra el catálogo de películas populares', async () => {
  const res = await client.request('GET', '/');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /CineVault/);
  assert.match(html, /Películas Populares/);
});

test('GET /search?q=matrix devuelve resultados de búsqueda', async () => {
  const res = await client.request('GET', '/search?q=matrix');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Resultados para/);
});

test('GET /search sin query redirige al catálogo', async () => {
  const res = await client.request('GET', '/search');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/');
});

test('GET /pelicula/550 muestra el detalle con sección de comentarios', async () => {
  const res = await client.request('GET', '/pelicula/550');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Comentarios/);
  assert.ok(html.length > 2000, 'el detalle debe tener contenido');
});

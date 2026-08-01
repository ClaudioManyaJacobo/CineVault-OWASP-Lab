// Tests funcionales: agregar y quitar películas de favoritos.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createClient } = require('./helpers/server');
const { q, cleanup, closeDb } = require('./helpers/db');

const MOVIE_ID = 999; // película de TMDB que no está persistida: prueba solo favoritos

let server;
let client;
let userId;

before(async () => {
  server = await startTestServer();
  client = createClient(server.baseURL);
});

after(async () => {
  await cleanup({ favorites: userId ? [[userId, MOVIE_ID]] : [] });
  await closeDb();
  await server.stop();
});

test('agregar un favorito sin sesión devuelve 401', async () => {
  const res = await client.request('POST', `/pelicula/${MOVIE_ID}/favorito`);
  assert.equal(res.status, 401);
});

test('un usuario logueado agrega y luego quita un favorito', async () => {
  await client.request('POST', '/login', {
    form: { email: 'usuario2@cinevault.com', password: 'password' }
  });

  const res1 = await client.request('POST', `/pelicula/${MOVIE_ID}/favorito`);
  assert.equal(res1.status, 200);
  assert.equal((await res1.json()).favorited, true);

  const rows = await q('SELECT usuario_id FROM favoritos WHERE pelicula_id_tmdb = ?', [MOVIE_ID]);
  assert.ok(rows.length >= 1, 'debe existir la película en favoritos');
  userId = rows[0].usuario_id;

  const res2 = await client.request('POST', `/pelicula/${MOVIE_ID}/favorito`);
  assert.equal(res2.status, 200);
  assert.equal((await res2.json()).favorited, false);

  const rows2 = await q(
    'SELECT id FROM favoritos WHERE usuario_id = ? AND pelicula_id_tmdb = ?',
    [userId, MOVIE_ID]
  );
  assert.equal(rows2.length, 0, 'el favorito debe haberse eliminado');
});

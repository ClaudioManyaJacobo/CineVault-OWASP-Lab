// Tests funcionales: crear y reportar comentarios.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createClient } = require('./helpers/server');
const { q, cleanup, closeDb } = require('./helpers/db');

const MOVIE_ID = 550;

let server;
let client;
let commentId;
let reportId;

before(async () => {
  server = await startTestServer();
  client = createClient(server.baseURL);
});

after(async () => {
  await cleanup({
    comments: commentId ? [commentId] : [],
    reports: reportId ? [reportId] : []
  });
  await closeDb();
  await server.stop();
});

test('crear un comentario sin sesión devuelve 401', async () => {
  const res = await client.request('POST', `/pelicula/${MOVIE_ID}/comentario`, {
    form: { texto: 'sin sesion' }
  });
  assert.equal(res.status, 401);
});

test('reportar un comentario sin sesión devuelve 401', async () => {
  const res = await client.request('POST', '/comentario/1/reportar', {
    form: { motivo: 'spam' }
  });
  assert.equal(res.status, 401);
});

test('un usuario logueado crea un comentario y se guarda en BD', async () => {
  await client.request('POST', '/login', {
    form: { email: 'usuario2@cinevault.com', password: 'password' }
  });
  const res = await client.request('POST', `/pelicula/${MOVIE_ID}/comentario`, {
    form: { texto: 'Excelente película' }
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  commentId = data.commentId;

  const rows = await q('SELECT texto FROM comentarios WHERE id = ?', [commentId]);
  assert.equal(rows[0].texto, 'Excelente película');
});

test('el comentario creado aparece en el detalle de la película', async () => {
  const res = await client.request('GET', `/pelicula/${MOVIE_ID}`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Excelente película/);
});

test('un usuario logueado reporta un comentario y se guarda el reporte', async () => {
  const res = await client.request('POST', `/comentario/${commentId}/reportar`, {
    form: { motivo: 'Contenido ofensivo' }
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.success, true);
  reportId = data.reportId;

  const rows = await q('SELECT estado FROM reportes WHERE id = ?', [reportId]);
  assert.equal(rows[0].estado, 'pendiente');
});

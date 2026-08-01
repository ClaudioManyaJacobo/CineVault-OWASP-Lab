// Tests funcionales del panel de administración.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createClient } = require('./helpers/server');
const { q, uniqueEmail, cleanup, closeDb } = require('./helpers/db');

const testEmail = uniqueEmail('testadmin');

let server;
let admin;
let user;
let commentId;
let reportId;

before(async () => {
  server = await startTestServer();
  admin = createClient(server.baseURL);
  user = createClient(server.baseURL);
});

after(async () => {
  await cleanup({
    emails: [testEmail],
    comments: commentId ? [commentId] : [],
    reports: reportId ? [reportId] : []
  });
  await closeDb();
  await server.stop();
});

test('un usuario normal no accede a los paneles de administración (403)', async () => {
  await user.request('POST', '/login', {
    form: { email: 'usuario2@cinevault.com', password: 'password' }
  });
  for (const path of ['/admin/dashboard', '/admin/users', '/admin/comments', '/admin/reports']) {
    const res = await user.request('GET', path);
    assert.equal(res.status, 403, `se esperaba 403 en ${path}`);
  }
});

test('el administrador ve el dashboard', async () => {
  await admin.request('POST', '/login', {
    form: { email: 'admin@cinevault.com', password: 'admin' }
  });
  const res = await admin.request('GET', '/admin/dashboard');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Dashboard/);
});

test('el administrador ve la lista de usuarios', async () => {
  const res = await admin.request('GET', '/admin/users');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /admin@cinevault.com/);
});

test('el administrador puede bloquear a un usuario', async () => {
  const ins = await q(
    'INSERT INTO usuarios (email, password, nombre, rol) VALUES (?, ?, ?, ?)',
    [testEmail, 'claveAdminTest', 'Usuario Admin Test', 'user']
  );
  const newUserId = ins.insertId;

  const res = await admin.request('POST', `/admin/users/${newUserId}/block`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).success, true);

  const rows = await q('SELECT bloqueado FROM usuarios WHERE id = ?', [newUserId]);
  assert.equal(rows[0].bloqueado, 1);
});

test('el administrador puede eliminar un comentario', async () => {
  const ins = await q(
    'INSERT INTO comentarios (usuario_id, pelicula_id_tmdb, texto) VALUES (?, ?, ?)',
    [1, 1, 'comentario a eliminar test']
  );
  commentId = ins.insertId;

  const res = await admin.request('POST', `/admin/comments/${commentId}/delete`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).success, true);

  const rows = await q('SELECT id FROM comentarios WHERE id = ?', [commentId]);
  assert.equal(rows.length, 0, 'el comentario debe haberse eliminado');
  commentId = null;
});

test('el administrador puede resolver un reporte', async () => {
  const insC = await q(
    'INSERT INTO comentarios (usuario_id, pelicula_id_tmdb, texto) VALUES (?, ?, ?)',
    [1, 1, 'comentario a resolver test']
  );
  commentId = insC.insertId;

  const insR = await q(
    'INSERT INTO reportes (comentario_id, usuario_id, motivo) VALUES (?, ?, ?)',
    [commentId, 1, 'spam test']
  );
  reportId = insR.insertId;

  const res = await admin.request('POST', `/admin/reports/${reportId}/resolve`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).success, true);

  const rows = await q('SELECT estado FROM reportes WHERE id = ?', [reportId]);
  assert.equal(rows[0].estado, 'resuelto');
});

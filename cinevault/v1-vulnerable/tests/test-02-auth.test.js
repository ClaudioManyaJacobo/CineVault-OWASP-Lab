// Tests funcionales: registro, login, logout.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, createClient } = require('./helpers/server');
const { uniqueEmail, cleanup, closeDb } = require('./helpers/db');

const testEmail = uniqueEmail('testauth');
const testPassword = 'ClavePrueba123';

let server;
let client;

before(async () => {
  server = await startTestServer();
  client = createClient(server.baseURL);
});

after(async () => {
  await cleanup({ emails: [testEmail] });
  await closeDb();
  await server.stop();
});

test('GET /login muestra el formulario de inicio de sesión', async () => {
  const res = await client.request('GET', '/login');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Iniciar Sesión/);
  assert.match(html, /password/i);
});

test('login con credenciales correctas redirige al perfil', async () => {
  const res = await client.request('POST', '/login', {
    form: { email: 'admin@cinevault.com', password: 'admin' }
  });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /\/perfil\/1/);
});

test('login con contraseña incorrecta muestra "Credenciales inválidas"', async () => {
  const res = await client.request('POST', '/login', {
    form: { email: 'admin@cinevault.com', password: 'incorrecta' }
  });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Credenciales inválidas/);
});

test('GET /registro muestra el formulario de creación de cuenta', async () => {
  const res = await client.request('GET', '/registro');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Crear Cuenta|Registro/i);
});

test('el registro crea la cuenta y redirige al login', async () => {
  const res = await client.request('POST', '/registro', {
    form: { email: testEmail, password: testPassword, nombre: 'Usuario Test' }
  });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/login');
});

test('con la cuenta recién registrada se puede iniciar sesión', async () => {
  const res = await client.request('POST', '/login', {
    form: { email: testEmail, password: testPassword }
  });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /\/perfil\/\d+/);
});

test('GET /logout cierra la sesión y redirige al catálogo', async () => {
  const res = await client.request('GET', '/logout');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/');
});

// Servidor principal de CineVault - VERSION 1 (VULNERABLE)
// IMPLEMENTACIÓN INTENCIONALMENTE INSEGURA (OWASP Top 10)
// NO APLICAR CONTROLES DE SEGURIDAD - SOLO PARA LABORATORIO PENTEST

require('dotenv').config();
const express = require('express');
const path = require('path');
const mysql = require('mysql2');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const { exec } = require('child_process');
const axios = require('axios');
const fs = require('fs');

const TMDBService = require('./tmdb.service');

const app = express();
const PORT = process.env.PORT || 3000;
const TMDB_API_KEY = process.env.TMDB_API_KEY || 'e5d86b492f30d1b695069fefdfe9abd0';

// Configuración de base de datos
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'root',
  database: process.env.DB_NAME || 'cinevault',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 10000
};

// Pool de conexiones MySQL
const pool = mysql.createPool(dbConfig);

// Iniciar TMDB Service
const tmdbService = new TMDBService();

// VULN: Sin helmet, sin rate-limit, sin cabeceras de seguridad (Security Misconfiguration A05)
// Sesión débil: cookie sin flags seguros (Authentication Failure A07)
app.use(session({
  secret: process.env.SESSION_SECRET || 'cinevault-secret-key',
  resave: true,
  saveUninitialized: true,
  cookie: {
    httpOnly: false, // VULN: cookie accesible desde JS -> Stored XSS roba session
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: false  // VULN: permite CSRF
  }
}));

// Body parser
app.use(express.json());
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// EJS como motor de plantillas
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Helper: generar hash MD5 (Cryptographic Failure A02 - sin salt)
function generateMD5Hash(password) {
  return crypto.createHash('md5').update(password).digest('hex');
}

// Helper: verificar token JWT
function getTokenFromRequest(req) {
  const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;
  return token;
}

// Helper: obtener usuario actual de JWT
function getCurrentUser(req) {
  try {
    const token = getTokenFromRequest(req);
    if (!token) return null;

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'cinevault-jwt-secret-key');
    return decoded;
  } catch (error) {
    return null;
  }
}

// Helper: verificar si usuario es admin
function isAdmin(user) {
  return user && user.rol === 'admin';
}

// Helper: log de actividad (para panel admin)
function logActividad(usuario_id, accion) {
  pool.query(
    'INSERT INTO actividad (usuario_id, accion) VALUES (?, ?)',
    [usuario_id, accion],
    (error) => {
      if (error) console.error('Error log actividad:', error.message);
    }
  );
}

// ====================================================
// RUTAS PRINCIPALES
// ====================================================

// GET / - Catálogo de películas populares desde TMDB
app.get('/', async (req, res) => {
  try {
    const popularMovies = await tmdbService.getPopularMovies();
    res.render('index', {
      title: 'CineVault - Ver Películas Online',
      movies: popularMovies.results || [],
      user: req.session.user
    });
  } catch (error) {
    console.error('Error en página principal:', error);
    res.status(500).send('Error al cargar la página');
  }
});

// GET /search - Búsqueda de películas
app.get('/search', async (req, res) => {
  const query = req.query.q;
  if (!query) {
    return res.redirect('/');
  }

  try {
    const searchResults = await tmdbService.searchMovies(query);
    res.render('search', {
      title: 'Buscar: ' + query,
      movies: searchResults.results || [],
      query: query,
      user: req.session.user
    });
  } catch (error) {
    console.error('Error en búsqueda:', error);
    res.status(500).send('Error al buscar películas');
  }
});

// ====================================================
// AUTENTICACIÓN - VULNERABLE
// ====================================================

// GET /login
app.get('/login', (req, res) => {
  res.render('login', {
    title: 'Iniciar Sesión - CineVault',
    user: req.session.user,
    error: null,
    oldInput: {}
  });
});

// POST /login - SQL INJECTION (A03)
// VULN: Consulta concatenada, sin parámetros, sin rate-limit
// SELECT * FROM usuarios WHERE email='entrada' AND password='entrada';
app.post('/login', async (req, res) => {
  const { email, password } = req.body;

  // VULN: Concatenación directa de entrada del usuario (SQLi), password comparada con hash MD5 (A02)
  const query = `SELECT * FROM usuarios WHERE email='${email}' AND password=MD5('${password}')`;

  pool.query(query, (error, results) => {
    if (error) {
      // VULN (A05): Error detallado con stack trace visible
      console.error('Error en consulta SQL:', error);
      return res.status(500).send('<h1>Error de base de datos</h1><pre>' + error.stack + '</pre>');
    }

    if (results.length > 0) {
      const user = results[0];

      req.session.user = {
        id: user.id,
        email: user.email,
        rol: user.rol || 'user'
      };

      // Generar token JWT con secret débil
      const token = jwt.sign(
        { id: user.id, email: user.email, rol: user.rol || 'user' },
        process.env.JWT_SECRET || 'cinevault-jwt-secret-key',
        { expiresIn: '24h' }
      );

      // VULN: cookie sin httpOnly, sin secure, sin sameSite
      res.cookie('token', token, {
        httpOnly: false,
        maxAge: 24 * 60 * 60 * 1000
      });

      res.redirect('/perfil/' + user.id);
    } else {
      res.render('login', {
        title: 'Iniciar Sesión - CineVault',
        error: 'Credenciales inválidas',
        user: req.session.user,
        oldInput: req.body
      });
    }
  });
});

// GET /registro
app.get('/registro', (req, res) => {
  res.render('register', {
    title: 'Crear Cuenta - CineVault',
    user: req.session.user,
    error: null,
    oldInput: {}
  });
});

// POST /registro - almacena contraseñas MD5 (A02) y es inyectable (A03)
app.post('/registro', (req, res) => {
  const { email, password, nombre } = req.body;

  // VULN: MD5 sin salt (A02) + concatenación (A03)
  const passwordHash = generateMD5Hash(password);
  const query = `INSERT INTO usuarios (email, password, nombre, rol) VALUES ('${email}', '${passwordHash}', '${nombre}', 'user')`;

  pool.query(query, (error, results) => {
    if (error) {
      console.error('Error insertando usuario:', error);
      return res.status(500).send('<h1>Error al crear cuenta</h1><pre>' + error.stack + '</pre>');
    }

    const newUserId = results.insertId;
    logActividad(newUserId, 'usuario registrado');
    res.redirect('/login');
  });
});

// GET /logout
app.get('/logout', (req, res) => {
  req.session.destroy();
  res.clearCookie('token');
  res.redirect('/');
});

// ====================================================
// PERFIL - BROKEN ACCESS CONTROL (A01 / IDOR)
// ====================================================

// GET /perfil/:id - VULN: IDOR, cualquier usuario autenticado ve cualquier perfil
app.get('/perfil/:id', (req, res) => {
  const userId = req.params.id;
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.redirect('/login');
  }

  // VULN: No se valida propiedad ni rol -> /perfil/1, /perfil/2, etc.
  const query = `SELECT id, email, nombre, rol, creado_en FROM usuarios WHERE id = ${userId}`;

  pool.query(query, (error, results) => {
    if (error) {
      console.error('Error obteniendo perfil:', error);
      return res.status(500).send('<h1>Error</h1><pre>' + error.stack + '</pre>');
    }

    if (results.length === 0) {
      return res.status(404).send('Usuario no encontrado');
    }

    const profileUser = results[0];

    // Obtener favoritos del usuario
    const favQuery = `SELECT f.pelicula_id_tmdb, p.titulo FROM favoritos f JOIN peliculas p ON f.pelicula_id_tmdb = p.id_tmdb WHERE f.usuario_id = ${userId}`;

    pool.query(favQuery, (favError, favResults) => {
      if (favError) {
        console.error('Error obteniendo favoritos:', favError);
        return res.status(500).send('<h1>Error</h1><pre>' + favError.stack + '</pre>');
      }

      res.render('profile', {
        title: 'Perfil de ' + profileUser.nombre + ' - CineVault',
        user: profileUser,
        currentUser: currentUser,
        favorites: favResults || [],
        isOwnProfile: currentUser.id === parseInt(userId)
      });
    });
  });
});

// ====================================================
// PELÍCULAS Y COMENTARIOS - STORED XSS (A03)
// ====================================================

// GET /pelicula/:id - Ver detalle y comentarios
app.get('/pelicula/:id', async (req, res) => {
  const movieId = req.params.id;

  try {
    const movieDetails = await tmdbService.getMovieDetails(movieId);

    // VULN: id concatenado
    const comments = await new Promise((resolve, reject) => {
      const query = `SELECT c.id, c.texto, c.fecha, u.nombre as usuario_nombre FROM comentarios c JOIN usuarios u ON c.usuario_id = u.id WHERE c.pelicula_id_tmdb = ${movieId} ORDER BY c.fecha DESC`;
      pool.query(query, (error, results) => {
        if (error) reject(error);
        else resolve(results);
      });
    });

    res.render('movie-detail', {
      title: movieDetails.title + ' - CineVault',
      movie: movieDetails,
      comments: comments,
      user: req.session.user
    });
  } catch (error) {
    console.error('Error obteniendo detalles de película:', error);
    res.status(500).send('Error obteniendo detalles de película');
  }
});

// POST /pelicula/:id/comentario - VULN: Stored XSS (no sanitiza) + SQLi
app.post('/pelicula/:id/comentario', (req, res) => {
  const movieId = req.params.id;
  const { texto } = req.body;
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.status(401).json({ error: 'Autenticación requerida' });
  }

  // VULN: se almacena el texto tal cual, sin sanitizar
  const query = `INSERT INTO comentarios (usuario_id, pelicula_id_tmdb, texto) VALUES (${currentUser.id}, ${movieId}, '${texto}')`;

  pool.query(query, (error, results) => {
    if (error) {
      console.error('Error agregando comentario:', error);
      return res.status(500).json({ error: 'Error agregando comentario', detail: error.message });
    }

    res.json({ success: true, commentId: results.insertId });
  });
});

// POST /comentario/:id/reportar - Reportar comentario
app.post('/comentario/:id/reportar', (req, res) => {
  const commentId = req.params.id;
  const { motivo } = req.body;
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.status(401).json({ error: 'Autenticación requerida' });
  }

  // VULN: concatenación -> SQLi también aquí
  const query = `INSERT INTO reportes (comentario_id, usuario_id, motivo) VALUES (${commentId}, ${currentUser.id}, '${motivo}')`;

  pool.query(query, (error, results) => {
    if (error) {
      console.error('Error reportando comentario:', error);
      return res.status(500).json({ error: 'Error al reportar' });
    }

    logActividad(currentUser.id, 'comentario reportado');
    res.json({ success: true, reportId: results.insertId });
  });
});

// ====================================================
// FAVORITOS
// ====================================================

// POST /pelicula/:id/favorito - Agregar/quitar favorito
app.post('/pelicula/:id/favorito', (req, res) => {
  const movieId = req.params.id;
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.status(401).json({ error: 'Autenticación requerida' });
  }

  // VULN: concatenación
  const checkQuery = `SELECT id FROM favoritos WHERE usuario_id = ${currentUser.id} AND pelicula_id_tmdb = ${movieId}`;

  pool.query(checkQuery, (checkError, checkResults) => {
    if (checkError) {
      console.error('Error verificando favorito:', checkError);
      return res.status(500).json({ error: 'Error' });
    }

    if (checkResults.length > 0) {
      // Quitar de favoritos
      pool.query(`DELETE FROM favoritos WHERE usuario_id = ${currentUser.id} AND pelicula_id_tmdb = ${movieId}`, (delError) => {
        if (delError) return res.status(500).json({ error: 'Error' });
        res.json({ success: true, favorited: false });
      });
    } else {
      // Agregar a favoritos
      pool.query(`INSERT INTO favoritos (usuario_id, pelicula_id_tmdb) VALUES (${currentUser.id}, ${movieId})`, (insError) => {
        if (insError) return res.status(500).json({ error: 'Error' });
        res.json({ success: true, favorited: true });
      });
    }
  });
});

// ====================================================
// SSRF (A10) - Importar imagen desde URL
// ====================================================

// POST /import-image - VULN: SSRF, fetch(url) sin validar
app.post('/import-image', async (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'URL requerida' });
  }

  try {
    // VULN: No se valida el dominio ni IP -> puede acceder a localhost, IPs privadas, metadatos
    const response = await axios.get(url, { responseType: 'arraybuffer', timeout: 5000 });

    const filename = crypto.randomBytes(8).toString('hex') + '.img';
    const uploadPath = path.join(__dirname, 'public', 'uploads', filename);

    fs.writeFileSync(uploadPath, response.data);

    res.json({ success: true, filename: filename, contentLength: response.data.length });
  } catch (error) {
    console.error('Error importando imagen:', error);
    res.status(500).json({ error: 'Error al importar imagen', detail: error.message });
  }
});

// ====================================================
// RCE (A03) - Generación de miniaturas con ffmpeg
// ====================================================

// POST /thumbnail - VULN: command injection vía exec()
// ffmpeg -i <archivo> -> permite inyectar comandos
app.post('/thumbnail', (req, res) => {
  const { archivo } = req.body;

  if (!archivo) {
    return res.status(400).json({ error: 'archivo requerido' });
  }

  // VULN: exec con concatenación -> Command Injection (RCE)
  const cmd = 'ffmpeg -i "' + archivo + '" -frames:v 1 thumb.jpg';

  exec(cmd, (error, stdout, stderr) => {
    if (error) {
      console.error('Error ffmpeg:', error);
    }
    res.json({
      success: true,
      cmd: cmd,
      stdout: stdout,
      stderr: stderr
    });
  });
});

// ====================================================
// PANEL ADMINISTRADOR
// ====================================================

// GET /admin/dashboard - Dashboard con actividad
app.get('/admin/dashboard', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  const queryActividad = 'SELECT a.accion, a.fecha, u.email FROM actividad a LEFT JOIN usuarios u ON a.usuario_id = u.id ORDER BY a.fecha DESC LIMIT 50';

  pool.query(queryActividad, (error, actividad) => {
    if (error) {
      console.error('Error obteniendo actividad:', error);
      return res.status(500).send('Error obteniendo actividad');
    }

    res.render('admin-dashboard', {
      title: 'Panel Admin - Dashboard - CineVault',
      actividad: actividad,
      currentUser: currentUser
    });
  });
});

// GET /admin/users - Ver y bloquear usuarios
app.get('/admin/users', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  pool.query('SELECT id, email, nombre, rol, bloqueado FROM usuarios', (error, results) => {
    if (error) {
      console.error('Error obteniendo usuarios:', error);
      return res.status(500).send('<h1>Error</h1><pre>' + error.stack + '</pre>');
    }

    res.render('admin-users', {
      title: 'Panel Admin - Usuarios - CineVault',
      users: results,
      currentUser: currentUser
    });
  });
});

// POST /admin/users/:id/block - Bloquear usuario
app.post('/admin/users/:id/block', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  // VULN: concatenación -> SQLi
  pool.query(`UPDATE usuarios SET bloqueado = TRUE WHERE id = ${req.params.id}`, (error) => {
    if (error) {
      console.error('Error bloqueando usuario:', error);
      return res.status(500).json({ error: 'Error' });
    }

    logActividad(req.params.id, 'usuario bloqueado');
    res.json({ success: true });
  });
});

// GET /admin/comments - Ver comentarios reportados
app.get('/admin/comments', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  const query = `SELECT c.id, c.texto, c.fecha, u.nombre as usuario_nombre, p.titulo as pelicula_titulo FROM comentarios c JOIN usuarios u ON c.usuario_id = u.id JOIN peliculas p ON c.pelicula_id_tmdb = p.id_tmdb ORDER BY c.fecha DESC`;

  pool.query(query, (error, results) => {
    if (error) {
      console.error('Error obteniendo comentarios:', error);
      return res.status(500).send('Error obteniendo comentarios');
    }

    res.render('admin-comments', {
      title: 'Panel Admin - Comentarios - CineVault',
      comments: results,
      currentUser: currentUser
    });
  });
});

// POST /admin/comments/:id/delete - Eliminar comentario
app.post('/admin/comments/:id/delete', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  // VULN: concatenación
  pool.query(`DELETE FROM comentarios WHERE id = ${req.params.id}`, (error) => {
    if (error) {
      console.error('Error eliminando comentario:', error);
      return res.status(500).json({ error: 'Error' });
    }

    res.json({ success: true });
  });
});

// GET /admin/reports - Gestionar reportes
app.get('/admin/reports', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  const query = `SELECT r.id, r.comentario_id, r.motivo, r.fecha, r.estado, u.email as reportado_por, c.texto as comentario_texto FROM reportes r JOIN usuarios u ON r.usuario_id = u.id JOIN comentarios c ON r.comentario_id = c.id ORDER BY r.fecha DESC`;

  pool.query(query, (error, results) => {
    if (error) {
      console.error('Error obteniendo reportes:', error);
      return res.status(500).send('Error obteniendo reportes');
    }

    res.render('admin-reports', {
      title: 'Panel Admin - Reportes - CineVault',
      reports: results,
      currentUser: currentUser
    });
  });
});

// POST /admin/reports/:id/resolve - Resolver reporte
app.post('/admin/reports/:id/resolve', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  pool.query(`UPDATE reportes SET estado = 'resuelto' WHERE id = ${req.params.id}`, (error) => {
    if (error) {
      console.error('Error resolviendo reporte:', error);
      return res.status(500).json({ error: 'Error' });
    }

    res.json({ success: true });
  });
});

// ====================================================
// HEALTH CHECK
// ====================================================

// GET /health
app.get('/health', (req, res) => {
  pool.query('SELECT 1', (error) => {
    if (error) {
      // VULN: detalle del error expuesto
      return res.status(500).json({ status: 'error', detail: error.message });
    }
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
});

// ====================================================
// MANEJO DE ERRORES - SECURITY MISCONFIGURATION (A05)
// ====================================================

// VULN: expone el stack trace al cliente
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).send('<h1>Error interno del servidor</h1><pre>' + err.stack + '</pre>');
});

app.use((req, res) => {
  res.status(404).render('404', {
    title: 'Página no encontrada - CineVault',
    user: req.session.user
  });
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log('[V1 - VULNERABLE] CineVault corriendo en puerto ' + PORT);
  console.log('URL: http://localhost:' + PORT);
});

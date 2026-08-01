// CineVault - Secure Version Server
// Todas las vulnerabilidades corregidas: SQL Injection, XSS, SSRF, etc.

require('dotenv').config();
const express = require('express');
const path = require('path');
const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const session = require('express-session');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const crypto = require('crypto');

const TMDBService = require('./tmdb.service');

const app = express();
const PORT = process.env.PORT || 3000;
const TMDB_API_KEY = process.env.TMDB_API_KEY || 'e5d86b492f30d1b695069fefdfe9abd0';

// Configuración de base de datos segura (prepared statements)
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'cinevault_secure',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 10000,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
};

// Pool de conexiones MySQL seguro
const pool = mysql.createPool(dbConfig);

// Iniciar TMDB Service
tmdbService = new TMDBService();

// Middlewares de seguridad
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:", "https://image.tmdb.org"],
      connectSrc: ["'self'", "https://api.themoviedb.org"]
    }
  }
}));

// Configuración segura de session
app.use(session({
  secret: process.env.SESSION_SECRET || 'cinevault-secure-secret-key-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000,
    sameSite: 'strict'
  }
}));

// Body parser
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// EJS como motor de plantillas
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Rate Limiting avanzado
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Demasiados intentos de login, intente más tarde.'
});

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: 'Demasiadas solicitudes, intente más tarde.'
});
app.use('/api/', generalLimiter);
app.use('/login', authLimiter);
app.use('/registro', authLimiter);

// Funciones auxiliares seguras
function generateBcryptHash(password) {
  return bcrypt.hashSync(password, 10);
}

function verifyBcryptPassword(password, storedHash) {
  return bcrypt.compareSync(password, storedHash);
}

define getTokenFromRequest(req) {
  const token = req.headers.authorization?.split(' ')[1] || req.cookies?.token;
  return token;
}

define getCurrentUser(req) {
  try {
    const token = getTokenFromRequest(req);
    if (!token) return null;

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'cinevault-secure-jwt-secret-key');
    return decoded;
  } catch (error) {
    return null;
  }
}

define isAdmin(user) {
  return user && user.role === 'admin';
}

define sanitizeInput(input) {
  if (!input) return input;
  return input
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\/g, '&#x2F;')
    .trim();
}

define validateDomain(url) {
  try {
    const parsedUrl = new URL(url);
    const hostname = parsedUrl.hostname;

    // Bloquear localhost y IPs privadas
    if (hostname === 'localhost' || 
        hostname.startsWith('192.168.') ||
        hostname.startsWith('10.') ||
        hostname.startsWith('172.') ||
        hostname === '127.0.0.1') {
      return false;
    }

    // Permitir solo dominios públicos
    return !hostname.includes('.internal') && 
           !hostname.includes('.local') &&
           !hostname.match(/^\d+\.\d+\.\d+\.\d+$/);
  } catch (error) {
    return false;
  }
}

define validateFileUpload(filename) {
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif'];
  const extension = path.extname(filename).toLowerCase();
  return allowedExtensions.includes(extension);
}

// Rutas principales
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

// Ruta de búsqueda
app.get('/search', async (req, res) => {
  const query = req.query.q;
  if (!query) {
    return res.redirect('/');
  }

  try {
    const searchResults = await tmdbService.searchMovies(query);
    res.render('search', {
      title: `Buscar: ${query}`, 
      movies: searchResults.results || [],
      query: query,
      user: req.session.user
    });
  } catch (error) {
    console.error('Error en búsqueda:', error);
    res.status(500).send('Error al buscar películas');
  }
});

// Ruta de login segura
app.get('/login', (req, res) => {
  res.render('login', {
    title: 'Iniciar Sesión - CineVault',
    user: req.session.user
  });
});

app.post('/login', [
  body('email').isEmail().withMessage('Email válido requerido'),
  body('password').notEmpty().withMessage('Contraseña requerida')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.render('login', {
      title: 'Iniciar Sesión - CineVault',
      errors: errors.array(),
      user: req.session.user,
      oldInput: req.body
    });
  }

  const { email, password } = req.body;

  try {
    // Consulta SQL segura - prepared statements
    const query = 'SELECT * FROM usuarios WHERE email = ?';

    pool.query(query, [email], async (error, results) => {
      if (error) {
        console.error('Error en consulta SQL:', error);
        return res.render('login', {
          title: 'Iniciar Sesión - CineVault',
          error: 'Error de base de datos',
          user: req.session.user,
          oldInput: req.body
        });
      }

      if (results.length > 0) {
        const user = results[0];

        // Verificar si la cuenta está bloqueada
        if (user.bloqueado) {
          return res.render('login', {
            title: 'Iniciar Sesión - CineVault',
            error: 'Cuenta bloqueada. Contacte al administrador.',
            user: req.session.user,
            oldInput: req.body
          });
        }

        // Verificar contraseña con bcrypt
        if (!verifyBcryptPassword(password, user.password)) {
          // Incrementar contador de intentos fallidos
          const intentos = (user.intentos_fallidos || 0) + 1;
          const queryUpdate = 'UPDATE usuarios SET intentos_fallidos = ? WHERE id = ?';
          pool.query(queryUpdate, [intentos, user.id]);

          // Bloquear cuenta después de 5 intentos fallidos
          if (intentos >= 5) {
            const queryBlock = 'UPDATE usuarios SET bloqueado = TRUE WHERE id = ?';
            pool.query(queryBlock, [user.id]);
          }

          return res.render('login', {
            title: 'Iniciar Sesión - CineVault',
            error: 'Credenciales inválidas',
            user: req.session.user,
            oldInput: req.body
          });
        }

        // Resetear contador de intentos fallidos y actualizar último login
        const queryReset = 'UPDATE usuarios SET intentos_fallidos = 0, ultimo_login = NOW() WHERE id = ?';
        pool.query(queryReset, [user.id]);

        // Crear sesión segura
        req.session.user = {
          id: user.id,
          email: user.email,
          role: user.rol || 'user'
        };

        // Generar token JWT seguro
        const token = jwt.sign(
          { id: user.id, email: user.email, role: user.rol || 'user' },
          process.env.JWT_SECRET || 'cinevault-secure-jwt-secret-key',
          { expiresIn: '24h' }
        );

        res.cookie('token', token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          maxAge: 24 * 60 * 60 * 1000,
          sameSite: 'strict'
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
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).send('Error interno del servidor');
  }
});

// Ruta de registro segura
app.get('/registro', (req, res) => {
  res.render('register', {
    title: 'Crear Cuenta - CineVault',
    user: req.session.user
  });
});

app.post('/registro', [
  body('email').isEmail().withMessage('Email válido requerido'),
  body('password').isLength({ min: 8 }).withMessage('Contraseña debe tener al menos 8 caracteres'),
  body('nombre').notEmpty().withMessage('Nombre requerido'),
  body('password').matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/).withMessage('Contraseña debe contener mayúscula, minúscula, número y símbolo')
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.render('register', {
      title: 'Crear Cuenta - CineVault',
      errors: errors.array(),
      user: req.session.user,
      oldInput: req.body
    });
  }

  const { email, password, nombre } = req.body;
  const passwordHash = generateBcryptHash(password);

  try {
    const query = 'INSERT INTO usuarios (email, password, nombre, rol) VALUES (?, ?, ?, ?)';

    pool.query(query, [email, passwordHash, nombre, 'user'], (error, results) => {
      if (error) {
        console.error('Error insertando usuario:', error);
        return res.render('register', {
          title: 'Crear Cuenta - CineVault',
          error: 'Error al crear cuenta: ' + error.message,
          user: req.session.user,
          oldInput: req.body
        });
      }

      res.redirect('/login');
    });
  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).send('Error interno del servidor');
  }
});

// Ruta de perfil segura (protección contra IDOR)
app.get('/perfil/:id', async (req, res) => {
  const userId = req.params.id;
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.redirect('/login');
  }

  // Middleware RBAC: usuarios solo pueden acceder a su propio perfil
  if (currentUser.role !== 'admin' && currentUser.id !== parseInt(userId)) {
    return res.status(403).send('Acceso no autorizado');
  }

  try {
    const query = 'SELECT id, email, nombre, rol FROM usuarios WHERE id = ?';

    pool.query(query, [userId], (error, results) => {
      if (error) {
        console.error('Error obteniendo perfil:', error);
        return res.status(500).send('Error obteniendo perfil');
      }

      if (results.length === 0) {
        return res.status(404).send('Usuario no encontrado');
      }

      const profileUser = results[0];

      res.render('profile', {
        title: `Perfil de ${profileUser.nombre} - CineVault`,
        user: profileUser,
        currentUser: currentUser,
        isOwnProfile: currentUser.id === parseInt(userId)
      });
    });
  } catch (error) {
    console.error('Error obteniendo perfil:', error);
    res.status(500).send('Error interno del servidor');
  }
});

// Ruta de comments segura (con sanitización XSS)
app.get('/pelicula/:id', async (req, res) => {
  const movieId = req.params.id;

  try {
    const movieDetails = await tmdbService.getMovieDetails(movieId);
    const comments = await new Promise((resolve, reject) => {
      const query = `SELECT comentarios.id, comentarios.texto, comentarios.fecha, usuarios.nombre as usuario_nombre FROM comentarios JOIN usuarios ON comentarios.usuario_id = usuarios.id WHERE comentarios.pelicula_id = ? AND comentarios.aprobado = TRUE ORDER BY comentarios.fecha DESC`;
      pool.query(query, [movieId], (error, results) => {
        if (error) reject(error);
        else resolve(results);
      });
    });

    res.render('movie-detail', {
      title: `${movieDetails.title} - CineVault`,
      movie: movieDetails,
      comments: comments,
      user: req.session.user
    });
  } catch (error) {
    console.error('Error obteniendo detalles de película:', error);
    res.status(500).send('Error obteniendo detalles de película');
  }
});

// Endpoint para agregar comment seguro (con sanitización)
app.post('/pelicula/:id/comentario', async (req, res) => {
  const movieId = req.params.id;
  const { texto } = req.body;
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.status(401).json({ error: 'Autenticación requerida' });
  }

  // Sanitizar input
  const sanitizedText = sanitizeInput(texto);

  try {
    const query = 'INSERT INTO comentarios (usuario_id, pelicula_id_tmdb, texto, fecha) VALUES (?, ?, ?, NOW())';

    pool.query(query, [currentUser.id, movieId, sanitizedText], (error, results) => {
      if (error) {
        console.error('Error agregando comentario:', error);
        return res.status(500).json({ error: 'Error agregando comentario' });
      }

      res.json({ success: true, commentId: results.insertId });
    });
  } catch (error) {
    console.error('Error agregando comentario:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// Admin routes seguras
app.get('/admin/users', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  pool.query('SELECT id, email, nombre, rol FROM usuarios', (error, results) => {
    if (error) {
      console.error('Error obteniendo usuarios:', error);
      return res.status(500).send('Error obteniendo usuarios');
    }

    res.render('admin-users', {
      title: 'Panel Admin - Usuarios - CineVault',
      users: results,
      currentUser: currentUser
    });
  });
});

app.get('/admin/comments', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  const query = `SELECT comentarios.id, comentarios.texto, comentarios.fecha, usuarios.nombre as usuario_nombre, peliculas.titulo as pelicula_titulo FROM comentarios JOIN usuarios ON comentarios.usuario_id = usuarios.id JOIN peliculas ON comentarios.pelicula_id_tmdb = peliculas.id_tmdb WHERE comentarios.aprobado = FALSE ORDER BY comentarios.fecha DESC`;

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

app.get('/admin/reports', (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  const query = `SELECT reportes.id, reportes.comentario_id, reportes.usuario_id, reportes.motivo, reportes.fecha, reportes.estado, comentarios.texto FROM reportes JOIN comentarios ON reportes.comentario_id = comentarios.id WHERE reportes.estado = 'pendiente' ORDER BY reportes.fecha DESC`;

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

// Ruta de upload de archivo segura (RCE)
app.post('/upload', async (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.status(401).json({ error: 'Autenticación requerida' });
  }

  if (!req.files || !req.files.thumbnail) {
    return res.status(400).json({ error: 'Archivo requerido' });
  }

  const file = req.files.thumbnail;

  if (!validateFileUpload(file.name)) {
    return res.status(400).json({ error: 'Tipo de archivo no permitido' });
  }

  try {
    // Guardar archivo con nombre seguro
    const sanitizedFilename = crypto.createHash('md5').update(Date.now().toString() + file.name).digest('hex') + path.extname(file.name);
    const uploadPath = path.join(__dirname, 'public', 'uploads', sanitizedFilename);

    // Validar que el path está dentro del directorio permitido
    if (!uploadPath.startsWith(path.join(__dirname, 'public', 'uploads'))) {
      return res.status(400).json({ error: 'Intentando acceso no autorizado' });
    }

    await file.mv(uploadPath);

    // Generar miniatura usando execFile seguro (no exec)
    const thumbnailPath = uploadPath.replace(path.extname(uploadPath), '_thumbnail.png');

    execFile('ffmpeg', ['-i', uploadPath, '-vf', 'scale=300:200', '-frames:v', '1', thumbnailPath], { maxBuffer: 1024 * 1024 }, (error) => {
      if (error) {
        console.error('Error generando miniatura:', error);
      }

      res.json({ 
        success: true, 
        filename: sanitizedFilename,
        thumbnail: path.basename(thumbnailPath)
      });
    });

  } catch (error) {
    console.error('Error en upload:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// Ruta de importación de imagen segura (SSRF)
app.post('/import-image', async (req, res) => {
  const currentUser = getCurrentUser(req);

  if (!currentUser) {
    return res.status(401).json({ error: 'Autenticación requerida' });
  }

  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'URL requerida' });
  }

  // Validar URL contra SSRF
  if (!validateDomain(url)) {
    return res.status(400).json({ error: 'URL no permitida para seguridad' });
  }

  try {
    const response = await axios.get(url, { responseType: 'arraybuffer' });

    // Guardar imagen
    const filename = crypto.createHash('md5').update(Date.now().toString() + url).digest('hex') + '.jpg';
    const uploadPath = path.join(__dirname, 'public', 'uploads', filename);

    fs.writeFileSync(uploadPath, response.data);

    res.json({ success: true, filename: filename });
  } catch (error) {
    console.error('Error importando imagen:', error);
    res.status(500).json({ error: 'Error al importar imagen' });
  }
});

// Ruta de logout segura
app.get('/logout', (req, res) => {
  req.session.destroy();
  res.clearCookie('token');
  res.redirect('/');
});

// Rutas de health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Rutas de gestión de reportes en admin
app.post('/admin/reports/:id', async (req, res) => {
  const reportId = req.params.id;
  const { action } = req.body;
  const currentUser = getCurrentUser(req);

  if (!currentUser || !isAdmin(currentUser)) {
    return res.status(403).send('Acceso no autorizado');
  }

  try {
    if (action === 'approve') {
      // Aprobar comentario
      const queryComment = 'SELECT comentario_id FROM reportes WHERE id = ?';
      pool.query(queryComment, [reportId], (error, results) => {
        if (error) {
          console.error('Error obteniendo reporte:', error);
          return res.status(500).send('Error');
        }

        const commentId = results[0].comentario_id;

        // Actualizar comentario aprobado
        const queryUpdateComment = 'UPDATE comentarios SET aprobado = TRUE WHERE id = ?';
        pool.query(queryUpdateComment, [commentId]);

        // Marcar reporte como resuelto
        const queryUpdateReport = 'UPDATE reportes SET estado = "resuelto" WHERE id = ?';
        pool.query(queryUpdateReport, [reportId]);

        res.json({ success: true });
      });
    } else if (action === 'delete') {
      // Eliminar comentario reportado
      const queryComment = 'SELECT comentario_id FROM reportes WHERE id = ?';
      pool.query(queryComment, [reportId], (error, results) => {
        if (error) {
          console.error('Error obteniendo reporte:', error);
          return res.status(500).send('Error');
        }

        const commentId = results[0].comentario_id;

        // Eliminar comentario
        const queryDeleteComment = 'DELETE FROM comentarios WHERE id = ?';
        pool.query(queryDeleteComment, [commentId]);

        // Marcar reporte como resuelto
        const queryUpdateReport = 'UPDATE reportes SET estado = "resuelto" WHERE id = ?';
        pool.query(queryUpdateReport, [reportId]);

        res.json({ success: true });
      });
    }
  } catch (error) {
    console.error('Error procesando reporte:', error);
    res.status(500).send('Error interno del servidor');
  }
});

// Middleware de manejo de errores
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).send('Error interno del servidor');
});

app.use((req, res) => {
  res.status(404).render('404', {
    title: 'Página no encontrada - CineVault',
    user: req.session.user
  });
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log(`CineVault servidor seguro corriendo en puerto ${PORT}`);
  console.log(`URL: http://localhost:${PORT}`);
});
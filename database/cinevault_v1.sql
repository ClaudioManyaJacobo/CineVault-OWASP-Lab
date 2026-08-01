-- CineVault Database Schema

DROP DATABASE IF EXISTS cinevault;
CREATE DATABASE cinevault CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cinevault;

-- Tabla de usuarios
CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(64) NOT NULL,
  nombre VARCHAR(255) NOT NULL,
  rol ENUM('user', 'admin') DEFAULT 'user',
  bloqueado BOOLEAN DEFAULT FALSE,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Tabla de películas (datos de TMDB)
CREATE TABLE peliculas (
  id_tmdb INT PRIMARY KEY,
  titulo VARCHAR(255) NOT NULL,
  descripcion TEXT,
  lanzamiento DATE,
  calificacion DECIMAL(3,1),
  portada VARCHAR(500),
  popularidad DECIMAL(10,2),
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de favoritos
-- NOTA: Sin FK a peliculas (el contenido viene de TMDB, no se persiste)
CREATE TABLE favoritos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  pelicula_id_tmdb INT NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  UNIQUE KEY unique_favorito (usuario_id, pelicula_id_tmdb)
);

-- Tabla de comentarios (vulnerables a XSS)
-- NOTA: Sin FK a peliculas (el contenido viene de TMDB)
CREATE TABLE comentarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  pelicula_id_tmdb INT NOT NULL,
  texto TEXT NOT NULL,
  fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reportado BOOLEAN DEFAULT FALSE,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
);

-- Tabla de reportes
CREATE TABLE reportes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  comentario_id INT NOT NULL,
  usuario_id INT NOT NULL,
  motivo VARCHAR(255) NOT NULL,
  fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  estado ENUM('pendiente', 'resuelto') DEFAULT 'pendiente',
  FOREIGN KEY (comentario_id) REFERENCES comentarios(id),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
);

-- Tabla de actividad (log para panel admin)
CREATE TABLE actividad (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NULL,
  accion VARCHAR(255) NOT NULL,
  fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
);

-- Insertar usuarios de prueba con contraseñas MD5 vulnerables
INSERT INTO usuarios (email, password, nombre, rol) VALUES
('admin@cinevault.com', '21232f297a57a5a743894a0e4a801fc3', 'Administrador', 'admin'),
('usuario1@cinevault.com', '25280d36524a8df9d679d549677579726', 'Usuario Uno', 'user'),
('usuario2@cinevault.com', '5f4dcc3b5aa765d61d8327deb882cf99', 'Usuario Dos', 'user'),
('test@cinevault.com', '098f6bcd4621d373cade4e832627b4f6', 'Usuario Test', 'user');

-- Insertar algunas películas de ejemplo desde TMDB
INSERT INTO peliculas (id_tmdb, titulo, descripcion, lanzamiento, calificacion, portada, popularidad) VALUES
(1, 'El Padrino', 'El padrino... es una película genial', '1972-03-24', 9.2, 'https://image.tmdb.org/t/p/w500/3hOVM6hA0dOsqfq2vKaC7EyhMVI.jpg', 123.4),
(2, 'La Lista de Schindler', 'Basada en hechos reales... la historia de Schinder', '1993-12-15', 8.9, 'https://image.tmdb.org/t/p/w500/sQa0pwtqyduhE7d5I1d4Lw4pYQL.jpg', 98.7),
(3, 'El Padrino Parte II', 'Continúa la historia de Michael Corleone', '1974-12-20', 9.0, 'https://image.tmdb.org/t/p/w500/2lKzeEHGlycQEW2YJGAsUD3hZLb.jpg', 98.2),
(4, 'Pulp Fiction', 'Vidas entrelazadas de delincuentes...', '1994-10-14', 8.9, 'https://image.tmdb.org/t/p/w500/d5iIlFn5s0ImsA9xaxzuFFwfa2.jpg', 95.6),
(5, 'El Rey Arturo', 'El destino de un gran reino...', '2004-07-07', 7.1, 'https://image.tmdb.org/t/p/w500/59hTbfvJiKCFKMJ7YdkK9hRuL6G.jpg', 87.3);

-- Insertar datos de favoritos
INSERT INTO favoritos (usuario_id, pelicula_id_tmdb) VALUES
(1, 1),(1, 3),(2, 2),(2, 5),(3, 4),(4, 1),(4, 3);

-- Insertar comentarios de ejemplo (con XSS potencial)
INSERT INTO comentarios (usuario_id, pelicula_id_tmdb, texto) VALUES
(1, 1, 'Una obra maestra del cine clásico.'),
(2, 2, '<script>alert("XSS vulnerable")</script> Esta película es asombrosa.'),
(3, 3, 'Gran secuela del padrino.'),
(4, 4, 'Película innovadora y violenta.'),
(1, 5, 'Muy entretenida pero sobrevalorada.');
-- CineVault Database Schema - Secure Version

DROP DATABASE IF EXISTS cinevault_secure;
CREATE DATABASE cinevault_secure CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cinevault_secure;

-- Tabla de usuarios (con contraseñas bcrypt)
CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  nombre VARCHAR(255) NOT NULL,
  rol ENUM('user', 'admin') DEFAULT 'user',
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  ultimo_login TIMESTAMP NULL,
  bloqueado BOOLEAN DEFAULT FALSE
);

-- Tabla de películas (misma estructura que v1)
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

-- Tabla de favoritos (misma estructura)
CREATE TABLE favoritos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  pelicula_id_tmdb INT NOT NULL,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  FOREIGN KEY (pelicula_id_tmdb) REFERENCES peliculas(id_tmdb),
  UNIQUE KEY unique_favorito (usuario_id, pelicula_id_tmdb)
);

-- Tabla de comentarios (con sanitización en v2)
CREATE TABLE comentarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  pelicula_id_tmdb INT NOT NULL,
  texto TEXT NOT NULL,
  fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reportado BOOLEAN DEFAULT FALSE,
  aprobado BOOLEAN DEFAULT TRUE,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  FOREIGN KEY (pelicula_id_tmdb) REFERENCES peliculas(id_tmdb)
);

-- Tabla de reportes (misma estructura)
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

-- Tabla de logs de seguridad
CREATE TABLE logs_seguridad (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NULL,
  accion VARCHAR(255) NOT NULL,
  ip_origen VARCHAR(45),
  fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
);

-- Insertar usuarios de prueba con contraseñas bcrypt
INSERT INTO usuarios (email, password, nombre, rol) VALUES
('admin@cinevault.com', '$2b$10$92IXUNpkjO0rESgbPE7PhOuG0Gjzr5K9XjX1r8j5Q4KqQv5b7Kk7G', 'Administrador', 'admin'),
('usuario1@cinevault.com', '$2b$10$92IXUNpkjO0rESgbPE7PhOuG0Gjzr5K9XjX1r8j5Q4KqQv5b7Kk7G', 'Usuario Uno', 'user'),
('usuario2@cinevault.com', '$2b$10$92IXUNpkjO0rESgbPE7PhOuG0Gjzr5K9XjX1r8j5Q4KqQv5b7Kk7G', 'Usuario Dos', 'user'),
('test@cinevault.com', '$2b$10$92IXUNpkjO0rESgbPE7PhOuG0Gjzr5K9XjX1r8j5Q4KqQv5b7Kk7G', 'Usuario Test', 'user');

-- Insertar mismas películas que v1 (copia idéntica)
INSERT INTO peliculas (id_tmdb, titulo, descripcion, lanzamiento, calificacion, portada, popularidad) VALUES
(1, 'El Padrino', 'El padrino... es una película genial', '1972-03-24', 9.2, 'https://image.tmdb.org/t/p/w500/3hOVM6hA0dOsqfq2vKaC7EyhMVI.jpg', 123.4),
(2, 'La Lista de Schindler', 'Basada en hechos reales... la historia de Schinder', '1993-12-15', 8.9, 'https://image.tmdb.org/t/p/w500/sQa0pwtqyduhE7d5I1d4Lw4pYQL.jpg', 98.7),
(3, 'El Padrino Parte II', 'Continúa la historia de Michael Corleone', '1974-12-20', 9.0, 'https://image.tmdb.org/t/p/w500/2lKzeEHGlycQEW2YJGAsUD3hZLb.jpg', 98.2),
(4, 'Pulp Fiction', 'Vidas entrelazadas de delincuentes...', '1994-10-14', 8.9, 'https://image.tmdb.org/t/p/w500/d5iIlFn5s0ImsA9xaxzuFFwfa2.jpg', 95.6),
(5, 'El Rey Arturo', 'El destino de un gran reino...', '2004-07-07', 7.1, 'https://image.tmdb.org/t/p/w500/59hTbfvJiKCFKMJ7YdkK9hRuL6G.jpg', 87.3);

-- Insertar datos de favoritos (idénticos a v1)
INSERT INTO favoritos (usuario_id, pelicula_id_tmdb) VALUES
(1, 1),(1, 3),(2, 2),(2, 5),(3, 4),(4, 1),(4, 3);

-- Insertar comentarios de ejemplo (con texto sanitizado)
INSERT INTO comentarios (usuario_id, pelicula_id_tmdb, texto) VALUES
(1, 1, 'Una obra maestra del cine clásico.'),
(2, 2, 'Esta película es asombrosa.'),
(3, 3, 'Gran secuela del padrino.'),
(4, 4, 'Película innovadora y violenta.'),
(1, 5, 'Muy entretenida pero sobrevalorada.');
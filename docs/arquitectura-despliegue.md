# Arquitectura de Despliegue — CineVault v1 (Vulnerable)

> **Objetivo 3**: Arquitectura de despliegue con las tecnologías usadas, sobre un escenario de laboratorio cercano a la realidad.
> Este documento cubre **CineVault v1** desplegado con **Docker Compose**. La versión segura (v2) con HTTPS/Nginx se documentará en una fase posterior.

---

## 1. Topología del laboratorio

```
                          LABORATORIO LOCAL (Docker Desktop)
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│  ATACANTE (Kali Linux)                    RED INTERNA DOCKER (bridge)       │
│  ┌───────────────┐                     ┌────────────────────────────────┐  │
│  │  sqlmap       │                     │                                │  │
│  │  nmap / nikto │   ──────────────►   │   ┌────────────────────────┐   │  │
│  │  Burp Suite   │    HTTP :3000       │   │      app-v1            │   │  │
│  │  navegador    │                     │   │  Node.js 22 + Express  │   │  │
│  └───────────────┘                     │   │  container:            │   │  │
│        │  ▲                            │   │  cinevault-v1          │   │  │
│        │  │ respuesta                  │   │  :3000                 │   │  │
│        ▼  │                            │   └──────────┬─────────────┘   │  │
│   HOST (Windows/Linux)                 │              │ TCP 3306        │  │
│   localhost:3000 (puerto publicado)    │              ▼                 │  │
│                                        │   ┌────────────────────────┐   │  │
│                                        │   │          db            │   │  │
│                                        │   │  MySQL 8 (mysql:8)     │   │  │
│                                        │   │  container:            │   │  │
│                                        │   │  cinevault-mysql       │   │  │
│                                        │   │  BD: cinevault         │   │  │
│                                        │   └────────────────────────┘   │  │
│                                        └────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

El escenario simula un entorno realista de dos "máquinas" comunicadas por red:
- **Máquina objetivo**: contenedores `app-v1` + `db` en una red bridge privada de Docker.
- **Máquina atacante**: el host o una VM Kali (o contenedor de herramientas) que ataca por red a través del puerto publicado `3000`.

## 2. Tecnologías por capa

| Capa | Tecnología | Versión | Rol en el laboratorio |
|------|-----------|---------|----------------------|
| Contenerización | Docker / Docker Compose | 27.x / 2.x | Orquesta la red privada y los 2 servicios |
| Servidor web | Node.js | 22 (imagen `node:22-alpine`) | Ejecuta la app vulnerable |
| Backend | Express.js | 4.18 | Rutas HTTP (login, perfil, comentarios, admin...) |
| Motor de vistas | EJS | 3.1 | Render SSR (incluye el Stored XSS de comentarios) |
| Cliente HTTP | axios | 1.x | Comunicación con TMDB API |
| Base de datos | MySQL | 8 (imagen `mysql:8`) | Almacén de credenciales MD5, películas, comentarios |
| Herramientas ataque | Kali Linux / sqlmap / nmap / nikto / Burp Suite | — | Ejecutadas desde el host o VM atacante |

> **Nota intencional**: a diferencia de un despliegue real, v1 se expone **sin reverse proxy, sin TLS y con cabeceras inseguras** para poder explotar las vulnerabilidades del OWASP Top 10 con herramientas reales.

## 3. Componentes

### 3.1 `db` — MySQL 8
- Imagen `mysql:8`, contenedor `cinevault-mysql`.
- Base de datos `cinevault` creada al primer arranque desde `database/cinevault_v1.sql` (script de `docker-entrypoint-initdb.d`).
- Credenciales raíz: `root` / `root` (solo laboratorio).
- Puerto publicado `3306` para herramientas como sqlmap/nmap desde el host.
- `healthcheck` con `mysqladmin ping` para que la app arranque solo cuando la BD esté lista.

### 3.2 `app-v1` — Node.js + Express
- Build desde `cinevault/v1-vulnerable/Dockerfile` (base `node:22-alpine`).
- Contenedor `cinevault-v1`, escucha en `:3000`.
- Variables de entorno (inyectadas por Compose, no en `.env`):
  `DB_HOST=db`, `DB_USER/PASSWORD=root`, `DB_NAME=cinevault`, `TMDB_API_KEY`, `SESSION_SECRET`, `JWT_SECRET`.
- Puerto publicado `3000` (HTTP) → objetivo del pentest.
- Volumen `uploads` persistente en `/app/public/uploads` (archivos del SSRF/RCE).

## 4. Flujo de petición (v1)

```
Navegador / herramienta ──HTTP──► localhost:3000 (host)
                                   │  publicados por Docker
                                   ▼
                      app-v1  (:3000, red bridge)
                                   │  queries SQL (vulnerables a inyección)
                                   ▼
                          db (MySQL 8, :3306)
                                   │
                                   └──► devuelve filas → Express renderiza EJS → HTTP al cliente
```

**Puertos y redes Docker:**

| Servicio | Red interna | Host publicado | Protocolo |
|----------|-------------|----------------|-----------|
| `app-v1` | `cinevault-lab` (bridge) | `127.0.0.1:3000` | HTTP |
| `db` | `cinevault-lab` (bridge) | `127.0.0.1:3306` | MySQL |

## 5. Similitud con un escenario real

| Aspecto real | Cómo lo simula el laboratorio |
|--------------|-------------------------------|
| Red aislada | Red bridge privada de Docker entre app y BD (la BD no es pública) |
| Dos "hosts" | Contenedor app vs contenedor BD; atacante en otro host (host/VM) |
| Credenciales reales | Seed con usuarios y hashes MD5 (descifrables con sqlmap) |
| Servidor web expuesto | Solo `:3000` es accesible desde fuera; `:3306` también para herramientas |
| API externa | `app-v1` sale a `api.themoviedb.org` (como una app real que consume un tercero) |
| Persistencia | Volúmenes `db_data` y `uploads` (los datos sobreviven reinicios) |

## 6. Versiones y próximos pasos

- **v1 (este documento)**: HTTP directo, sin proxy → escenario vulnerable del pentest.
- **v2 (pendiente)**: reverse proxy **Nginx** terminando **TLS/HTTPS** (certificado OpenSSL autofirmado), Helmet activo, prepared statements. Se documentará en la fase de despliegue seguro.

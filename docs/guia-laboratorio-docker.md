# Guía de Laboratorio — CineVault v1 con Docker Compose

> Levantar la aplicación vulnerable CineVault v1 en un escenario local realista usando **Docker Compose**.
> Arquitectura: [`docs/arquitectura-despliegue.md`](arquitectura-despliegue.md).
> Campaña de pentest: [`cinevault/tests/guia-penetracion-v1.md`](../cinevault/tests/guia-penetracion-v1.md).

---

## 1. Requisitos

- **Docker Desktop** (o engine Docker + Compose v2) activo.
- Herramientas de ataque (opcional, desde el host o una VM Kali):
  `nmap`, `nikto` (vía Docker), `sqlmap` (`pip install sqlmap`), `curl`, `pwsh`.

> El laboratorio monta una **red privada Docker** con dos servicios: la app vulnerable (`app-v1`) y su base de datos (`db`). El único acceso "externo" a la app es el puerto HTTP `3000`, igual que una máquina objetivo real.

## 2. Levantar el laboratorio

```bash
# Desde la raíz del proyecto (D:\.Des-sec-final)

# 1) Construir la imagen de la app y arrancar BD + app
docker compose up --build -d

# 2) Verificar que ambos servicios estén saludables
docker compose ps
```

Salida esperada:

```
NAME             IMAGE               COMMAND                  SERVICE    STATUS
cinevault-mysql  mysql:8             "docker-entrypoint.s…"   db         running (healthy)
cinevault-v1     cinevault-app-v1    "docker-entrypoint.s…"   app-v1     running
```

## 3. Verificación del escenario

```bash
# Health check de la app (debe responder 200)
curl http://localhost:3000/health

# Comprobación de la BD (tabla usuarios con seed vulnerable)
docker exec -it cinevault-mysql mysql -uroot -proot -e "SELECT id, email, rol, password FROM cinevault.usuarios;"
```

| Host | Recurso | Resultado esperado |
|------|---------|--------------------|
| `http://localhost:3000/` | Catálogo de películas (TMDB) | 200 HTML |
| `http://localhost:3000/login` | Login | 200 HTML |
| `http://localhost:3000/health` | Health check | 200 `{"status":"ok",...}` |
| `127.0.0.1:3306` | MySQL 8 | acepta conexiones |

**Usuarios del seed inicial** (contraseñas MD5 descifrables):

| email | rol | hash MD5 |
|-------|-----|----------|
| admin@cinevault.com | admin | `21232f297a57a5a743894a0e4a801fc3` (`admin`) |
| usuario1@cinevault.com | user | `25280d36524a8df9d679d549677579726` |
| usuario2@cinevault.com | user | `5f4dcc3b5aa765d61d8327deb882cf99` (`password`) |
| test@cinevault.com | user | `098f6bcd4621d373cade4e832627b4f6` (`test`) |

## 4. Restaurar la BD a un seed limpio

El script de inicialización (`database/cinevault_v1.sql`) solo corre la **primera vez** que se crea el volumen. Para re-seedear:

```bash
# Opción A — borrar volúmenes y recrear desde cero
docker compose down -v
docker compose up --build -d

# Opción B — recargar sin recrear (mismo comando usado en el pentest)
docker exec -i cinevault-mysql mysql -uroot -proot cinevault < database/cinevault_v1.sql
```

## 5. Usar el laboratorio para el pentest

La app responde igual que en el entorno del pentest documentado. Ejemplos:

```bash
# Reconocimiento (nmap) — puertos publicados de la "máquina objetivo"
nmap -sV -p 3000,3306 127.0.0.1

# Nikto (vía Docker)
docker run --rm containers4pentesters/nikto -h http://host.docker.internal:3000

# SQLi automatizada (dump de credenciales)
sqlmap -u "http://localhost:3000/buscar?q=hola" --batch --dbs
```

Detalle de cada fase, payloads y resultados reales en [`guia-penetracion-v1.md`](../cinevault/tests/guia-penetracion-v1.md) y scripts reproducibles en [`cinevault/tests/pentest-v1/`](../cinevault/tests/pentest-v1/).

> **Nota**: `sqlmap` debe usar `http://localhost:3000` (no `host.docker.internal`) salvo que se ejecute dentro de la red de Docker.

## 6. Logs y resolución de problemas

```bash
# Logs de la app
docker compose logs -f app-v1

# Logs de la BD
docker compose logs -f db

# Si la app no arranca: revisar que la BD esté "healthy"
docker inspect --format '{{.State.Health.Status}}' cinevault-mysql
```

## 7. Detener y limpiar el laboratorio

```bash
# Detener sin borrar datos
docker compose stop

# Detener y eliminar contenedores (conserva volúmenes)
docker compose down

# Eliminar todo, incluidos datos de BD y uploads
docker compose down -v
```

## 8. Ejecutar sin Docker (alternativa)

Si no se dispone de Docker:

```bash
docker run -d --name cinevault-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=cinevault -p 3306:3306 mysql:8
docker exec -i cinevault-mysql mysql -uroot -proot cinevault < database/cinevault_v1.sql

cd cinevault/v1-vulnerable
npm install
npm start        # http://localhost:3000
```

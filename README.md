# geovia-publico

> **Mapa de la documentación.** Este repo es una de las cinco piezas de GeoVigía y trae solo lo propio: cómo correrla (este README), sus reglas particulares ([AGENTS.md](AGENTS.md)) y un [CHANGELOG.md](CHANGELOG.md) que remite al central. Las reglas, los pendientes, el registro de cambios y toda la documentación del proyecto son únicos y viven en **`geovia-infra`**: [reglas](../geovia-infra/AGENTS.md) · [arquitectura](../geovia-infra/docs/architecture.md) · [pendientes](../geovia-infra/TODO.md) · [cambios](../geovia-infra/CHANGELOG.md) · [índice de todos los documentos](../geovia-infra/docs/README.md). El mapa de los cinco repos está en el [README del espacio de trabajo](../README.md).

Worker público de GeoVigía: **share.genil.dev**. Es el punto de exposición mínimo: sirve copias que el backend publicó, con vencimiento, y nada más. No tiene base de datos ni camino al backend, y no guarda nada de lo que envía un visitante.

| Ruta | Qué sirve |
|---|---|
| `GET /e/{código}` | Informe compartido (HTML sin scripts) |
| `GET /c/{código}` | Informe compartido en PDF |
| `GET /t/{código}` | KML con enlace de red para Google Earth Pro |
| `GET /estado` | Estado de mantenimiento (lo leen la web y la app) |
| `GET /acceso/proveedor` | Identificadores públicos de Entra para iniciar sesión |
| `GET /salud` | `{"status":"ok"}` |
| `PUT` y `DELETE /_publicar` | Solo el backend, con firma HMAC y ventana de 5 minutos |

Un código desconocido, vencido o revocado responde siempre el mismo 404. Solo `GET` en las rutas de lectura; lo demás, 405 con `Allow`.

## Cómo funciona

El backend (`job-scheduler`, repo `geovia-infra`) arma la copia, la firma y la publica en Workers KV (`SHARES`, clave `s:<sha256 del código>`). El código solo lo ve quien comparte; aquí y en la base del backend solo existe su huella. Las rutas están en `src/routes.ts` y el backend las compara con su registro único (`edge/public-routes.json`): una ruta que no esté registrada hace fallar sus pruebas.

## Desarrollo

```bash
npm install
npm run check   # tipos
npm test        # unitarias, con un KV en memoria
npm run dev     # wrangler dev
```

Pruebas del borde y del WAF de `share.genil.dev` en vivo: `../geovia-infra/scripts/check-edge.sh` (suite diaria) y la batería B7 de [platform-tests.md](../geovia-infra/docs/referencia/platform-tests.md).

## Despliegue

1. `npx wrangler kv namespace create geovia-compartidos` y poner el id en `wrangler.jsonc` (`SHARES`).
2. `npx wrangler secret put GEOVIA_PUBLISH_SECRET` con el mismo valor que `secrets/secret-edge-publish` del backend.
3. `npm run deploy` (publica también el dominio `share.genil.dev`).

## Qué no hay aquí

Secretos, datos ni credenciales: la llave de firma es un secreto del Worker. El repositorio es público a propósito, para que se pueda auditar lo que queda expuesto.

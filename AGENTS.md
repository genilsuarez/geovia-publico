# GeoVigía — Worker público (share.genil.dev)

Las reglas del proyecto son una sola y están en [geovia-infra/AGENTS.md](../geovia-infra/AGENTS.md): léelas antes de cambiar algo en este repo. Lo que rige hoy y por qué, en [architecture.md](../geovia-infra/docs/architecture.md) (§4.3); el diseño de lo público, en [public-surface.md](../geovia-infra/docs/referencia/public-surface.md); los pendientes, solo en [TODO.md](../geovia-infra/TODO.md); cada cambio terminado, una línea en [CHANGELOG.md](../geovia-infra/CHANGELOG.md).

Mapa de toda la documentación: [índice de documentos](../geovia-infra/docs/README.md) y [README del espacio de trabajo](../README.md); este repo solo trae lo propio ([README.md](README.md)), y su [CHANGELOG.md](CHANGELOG.md) remite al central.

Propio de este repo:

- El repositorio es público: nunca secretos, datos ni credenciales.
- Toda ruta nueva se registra en `../geovia-infra/edge/public-routes.json` y pide autorización del dueño.
- Despliegue solo a pedido: `npx wrangler deploy`.

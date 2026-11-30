/** Every route this Worker answers. The backend repo's check (scripts/check_public_routes.py) compares this list with edge/public-routes.json. */
export const ROUTES = [
  'GET /estado',
  'GET /acceso/proveedor',
  'GET /salud',
  'GET /e/{code}',
  'GET /c/{code}',
  'GET /t/{code}',
  'PUT /_publicar',
  'DELETE /_publicar',
] as const

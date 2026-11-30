/** The Worker's bindings. Minimal types on purpose: no dependency on the Workers type package. */
export interface KV {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export interface Env {
  /** Copies published by the backend: `s:<sha256 of the code>` for each shared link and `config:proveedores`. */
  SHARES: KV
  /** Maintenance windows (key `estado`), written by scripts/maintenance.sh of the backend repo; only read here. */
  ESTADO?: KV
  /** Key shared only with job-scheduler (Worker secret, never in Git): signs every publication. */
  GEOVIA_PUBLISH_SECRET?: string
  /** Origins that may read /estado and /acceso/proveedor from a browser, comma separated. */
  ALLOWED_ORIGINS?: string
}

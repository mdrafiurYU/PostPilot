// @postpilot/db — shared PostgreSQL connection pool factory

import { Pool } from 'pg'

/** Create a pg Pool configured from the standard PostPilot environment variables. */
export function createPgPool(): Pool {
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    host: process.env.PGHOST,
    port: process.env.PGPORT ? parseInt(process.env.PGPORT, 10) : undefined,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    max: parseInt(process.env.PG_POOL_MAX ?? '10', 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000, // 10s for AWS RDS latency
    // Enable SSL in production (AWS RDS requires SSL), unless the target
    // explicitly opts out with PGSSLMODE=disable (e.g. Cloud SQL through the
    // Cloud SQL Auth Proxy unix socket, which is already encrypted).
    ssl:
      process.env.PGSSLMODE === 'disable'
        ? false
        : process.env.NODE_ENV === 'production'
          ? { rejectUnauthorized: false }
          : false,
  })
}

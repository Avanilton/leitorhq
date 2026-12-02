import { neon, type NeonQueryFunction } from '@neondatabase/serverless'
import { Pool } from 'pg'
import { attachDatabasePool } from '@vercel/functions'

let _sql: NeonQueryFunction<false, false> | null = null
let _pool: Pool | null = null

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim() ?? ''
  return Boolean(url) && !url.includes('ep-exemplo')
}

export function getSql() {
  if (!_sql) {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL não configurada.')
    }
    _sql = neon(process.env.DATABASE_URL)
  }
  return _sql
}

export function getPgPool(): Pool {
  if (!_pool) {
    _pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
    })
    attachDatabasePool(_pool)
  }
  return _pool
}


import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import pg from 'pg'

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL

if (!connectionString) {
  console.error('Erro: DATABASE_URL não encontrada no ambiente (.env.local).')
  process.exit(1)
}

const schemaPath = resolve(process.cwd(), 'db', 'schema.sql')
const sqlText = await readFile(schemaPath, 'utf8')

const client = new pg.Client({ connectionString })
await client.connect()

try {
  await client.query(sqlText)
  const { rows } = await client.query(`
    select table_name
    from information_schema.tables
    where table_schema = 'public'
    order by table_name asc
  `)
  console.log('Migração aplicada com sucesso! Tabelas criadas:', rows.map((r) => r.table_name).join(', '))
} finally {
  await client.end()
}


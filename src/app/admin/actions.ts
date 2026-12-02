'use server'

import { revalidatePath } from 'next/cache'
import { metric } from '@vercel/functions'
import { getCurrentAuth } from '@/lib/auth'
import { getPgPool, getSql } from '@/lib/db'
import type { ReadingDirection, Series, SeriesStatus, UserRole } from '@/types/database'

function requireStaff(role?: UserRole) {
  return role === 'admin' || role === 'uploader'
}

export async function createSeriesAction(input: {
  slug: string
  title: string
  synopsis: string
  author: string
  artist: string
  status: SeriesStatus
  readingDirection: ReadingDirection
  genres: string[]
  coverPath: string | null
}): Promise<{ series?: Series; error?: string }> {
  const { userId, profile } = await getCurrentAuth()
  if (!userId || !requireStaff(profile?.role)) {
    return { error: 'Sem permissão para criar séries.' }
  }

  const sql = getSql()
  try {
    const rows = await sql`
      insert into public.series (
        slug, title, synopsis, author, artist, status, reading_direction, genres, cover_path, is_published, created_by
      )
      values (
        ${input.slug},
        ${input.title},
        ${input.synopsis},
        ${input.author},
        ${input.artist},
        ${input.status},
        ${input.readingDirection},
        ${input.genres},
        ${input.coverPath},
        true,
        ${userId}
      )
      returning *
    `
    const created = rows[0] as unknown as Series
    metric('series.created', 1, { outcome: 'success' })
    revalidatePath('/')
    revalidatePath('/admin')
    return { series: created }
  } catch (err) {
    metric('series.created', 1, { outcome: 'error' })
    const msg = err instanceof Error ? err.message : 'Erro ao criar série'
    if (msg.includes('series_slug_key') || msg.includes('duplicate key')) {
      return { error: 'Já existe uma série com esse slug de URL.' }
    }
    return { error: msg }
  }
}

export async function createDraftChapterAction(input: {
  seriesId: string
  chapterNumber: number
  title: string
  pageCount: number
}): Promise<{ chapterId?: string; error?: string }> {
  const { userId, profile } = await getCurrentAuth()
  if (!userId || !requireStaff(profile?.role)) {
    return { error: 'Sem permissão para publicar capítulos.' }
  }

  const sql = getSql()
  try {
    const rows = await sql`
      insert into public.chapters (series_id, chapter_number, title, page_count, created_by)
      values (${input.seriesId}::uuid, ${input.chapterNumber}, ${input.title}, ${input.pageCount}, ${userId})
      returning id
    `
    return { chapterId: String(rows[0].id) }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao criar capítulo'
    if (msg.includes('duplicate key')) {
      return { error: `O capítulo ${input.chapterNumber} já existe nesta série.` }
    }
    return { error: msg }
  }
}

export async function finalizeChapterPagesAction(input: {
  chapterId: string
  seriesSlug?: string
  pages: {
    pageNumber: number
    imagePath: string
    width: number | null
    height: number | null
  }[]
}): Promise<{ ok?: boolean; error?: string }> {
  const { userId, profile } = await getCurrentAuth()
  if (!userId || !requireStaff(profile?.role)) {
    return { error: 'Sem permissão para registrar páginas.' }
  }

  if (input.pages.length === 0) {
    return { error: 'Nenhuma página informada.' }
  }

  const pool = getPgPool()
  const client = await pool.connect()
  try {
    await client.query('begin')

    const values: unknown[] = []
    const placeholders: string[] = []

    input.pages.forEach((p, idx) => {
      const base = idx * 5
      placeholders.push(`($${base + 1}::uuid, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`)
      values.push(input.chapterId, p.pageNumber, p.imagePath, p.width, p.height)
    })

    await client.query(
      `insert into public.chapter_pages (chapter_id, page_number, image_path, width, height)
       values ${placeholders.join(', ')}
       on conflict (chapter_id, page_number) do update
       set image_path = excluded.image_path, width = excluded.width, height = excluded.height`,
      values
    )

    await client.query('commit')
    metric('chapters.published', 1, { outcome: 'success' })
    metric('chapters.pages_uploaded', input.pages.length)

    revalidatePath('/')
    revalidatePath('/admin')
    if (input.seriesSlug) {
      revalidatePath(`/hq/${input.seriesSlug}`)
    }
    return { ok: true }
  } catch (err) {
    await client.query('rollback')
    metric('chapters.published', 1, { outcome: 'error' })
    return { error: err instanceof Error ? err.message : 'Erro ao salvar índice de páginas.' }
  } finally {
    client.release()
  }
}

export async function updateUserRoleAction(targetUserId: string, newRole: UserRole) {
  const { userId, profile } = await getCurrentAuth()
  if (!userId || profile?.role !== 'admin') {
    return { error: 'Apenas administradores podem alterar cargos.' }
  }

  if (!['reader', 'uploader', 'admin'].includes(newRole)) {
    return { error: 'Cargo inválido.' }
  }

  const sql = getSql()
  await sql`
    update "user"
    set "role" = ${newRole}, "updatedAt" = now()
    where "id" = ${targetUserId}
  `

  revalidatePath('/admin')
  return { ok: true }
}

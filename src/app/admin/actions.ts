'use server'

import { revalidatePath } from 'next/cache'
import { metric } from '@vercel/functions'
import { getCurrentAuth } from '@/lib/auth'
import { deleteBlobPaths } from '@/lib/blob'
import { getPgPool, getSql } from '@/lib/db'
import type { ReadingDirection, Series, SeriesStatus, UserRole } from '@/types/database'

function requireStaff(role?: UserRole) {
  return role === 'admin' || role === 'uploader'
}

function requireAdmin(role?: UserRole) {
  return role === 'admin'
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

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

export async function updateSeriesAction(input: {
  seriesId: string
  slug: string
  title: string
  synopsis: string
  author: string
  artist: string
  status: SeriesStatus
  readingDirection: ReadingDirection
  genres: string[]
  coverPath?: string | null
  isPublished?: boolean
}): Promise<{ series?: Series; error?: string }> {
  const { userId, profile } = await getCurrentAuth()
  if (!userId || !requireAdmin(profile?.role)) {
    return { error: 'Apenas administradores podem editar séries.' }
  }

  if (!input.title.trim() || !input.slug.trim()) {
    return { error: 'Título e slug são obrigatórios.' }
  }

  const sql = getSql()
  try {
    const existingRows = await sql`
      select id, slug, cover_path, is_published
      from public.series
      where id = ${input.seriesId}::uuid
      limit 1
    `
    if (existingRows.length === 0) {
      return { error: 'Série não encontrada.' }
    }

    const existing = existingRows[0] as {
      id: string
      slug: string
      cover_path: string | null
      is_published: boolean
    }

    const nextCoverPath =
      input.coverPath === undefined ? existing.cover_path : input.coverPath
    const nextIsPublished =
      input.isPublished === undefined ? existing.is_published : input.isPublished

    const rows = await sql`
      update public.series
      set
        slug = ${input.slug.trim()},
        title = ${input.title.trim()},
        synopsis = ${input.synopsis.trim()},
        author = ${input.author.trim()},
        artist = ${input.artist.trim()},
        status = ${input.status},
        reading_direction = ${input.readingDirection},
        genres = ${input.genres},
        cover_path = ${nextCoverPath},
        is_published = ${nextIsPublished},
        updated_at = now()
      where id = ${input.seriesId}::uuid
      returning *
    `

    const updated = rows[0] as unknown as Series

    if (
      input.coverPath !== undefined &&
      existing.cover_path &&
      existing.cover_path !== nextCoverPath
    ) {
      await deleteBlobPaths([existing.cover_path])
    }

    metric('series.updated', 1, { outcome: 'success' })
    revalidatePath('/')
    revalidatePath('/admin')
    revalidatePath('/biblioteca')
    revalidatePath(`/hq/${existing.slug}`)
    if (updated.slug !== existing.slug) {
      revalidatePath(`/hq/${updated.slug}`)
    }

    return { series: updated }
  } catch (err) {
    metric('series.updated', 1, { outcome: 'error' })
    const msg = err instanceof Error ? err.message : 'Erro ao atualizar série.'
    if (msg.includes('series_slug_key') || msg.includes('duplicate key')) {
      return { error: 'Já existe outra série com esse slug de URL.' }
    }
    return { error: msg }
  }
}

export async function deleteSeriesAction(
  seriesId: string
): Promise<{ ok?: boolean; error?: string }> {
  const startedAt = performance.now()
  const { userId, profile } = await getCurrentAuth()
  if (!userId || !requireAdmin(profile?.role)) {
    return { error: 'Apenas administradores podem excluir HQs.' }
  }

  const sql = getSql()
  try {
    const seriesRows = await sql`
      select id, slug, cover_path
      from public.series
      where id = ${seriesId}::uuid
      limit 1
    `
    if (seriesRows.length === 0) {
      return { error: 'HQ não encontrada.' }
    }

    const target = seriesRows[0] as {
      id: string
      slug: string
      cover_path: string | null
    }

    const pageRows = await sql`
      select cp.image_path
      from public.chapter_pages cp
      join public.chapters c on c.id = cp.chapter_id
      where c.series_id = ${seriesId}::uuid
    `
    const pathsToDelete = [
      target.cover_path,
      ...(pageRows as { image_path: string }[]).map((r) => r.image_path),
    ]

    await sql`
      delete from public.series
      where id = ${seriesId}::uuid
    `

    await deleteBlobPaths(pathsToDelete)

    metric('series.deleted', 1, { outcome: 'success' })
    revalidatePath('/')
    revalidatePath('/admin')
    revalidatePath('/biblioteca')
    revalidatePath(`/hq/${target.slug}`)

    return { ok: true }
  } catch (err) {
    metric('series.deleted', 1, { outcome: 'error' })
    return {
      error: err instanceof Error ? err.message : 'Erro ao excluir a HQ.',
    }
  } finally {
    metric('series.delete_duration_ms', performance.now() - startedAt)
  }
}

export async function deleteChapterAction(
  chapterId: string
): Promise<{ ok?: boolean; seriesSlug?: string; error?: string }> {
  const startedAt = performance.now()
  const { userId, profile } = await getCurrentAuth()
  if (!userId || !requireAdmin(profile?.role)) {
    return { error: 'Apenas administradores podem excluir capítulos.' }
  }

  const sql = getSql()
  try {
    const infoRows = await sql`
      select c.id, s.slug as series_slug
      from public.chapters c
      join public.series s on s.id = c.series_id
      where c.id = ${chapterId}::uuid
      limit 1
    `
    if (infoRows.length === 0) {
      return { error: 'Capítulo não encontrado.' }
    }

    const seriesSlug = String(
      (infoRows[0] as { series_slug: string }).series_slug
    )

    const pageRows = await sql`
      select image_path
      from public.chapter_pages
      where chapter_id = ${chapterId}::uuid
    `

    await sql`
      delete from public.chapters
      where id = ${chapterId}::uuid
    `

    await deleteBlobPaths(
      (pageRows as { image_path: string }[]).map((r) => r.image_path)
    )

    metric('chapters.deleted', 1, { outcome: 'success' })
    revalidatePath('/')
    revalidatePath('/admin')
    revalidatePath('/biblioteca')
    revalidatePath(`/hq/${seriesSlug}`)
    revalidatePath(`/ler/${chapterId}`)

    return { ok: true, seriesSlug }
  } catch (err) {
    metric('chapters.deleted', 1, { outcome: 'error' })
    return {
      error: err instanceof Error ? err.message : 'Erro ao excluir capítulo.',
    }
  } finally {
    metric('chapters.delete_duration_ms', performance.now() - startedAt)
  }
}

export async function saveChapterPagesChangesAction(input: {
  chapterId: string
  chapterNumber: number
  title: string
  pages: {
    id?: string
    imagePath: string
    width: number | null
    height: number | null
  }[]
}): Promise<{ ok?: boolean; seriesSlug?: string; error?: string }> {
  const startedAt = performance.now()
  const { userId, profile } = await getCurrentAuth()
  if (!userId || !requireAdmin(profile?.role)) {
    return { error: 'Apenas administradores podem editar páginas de capítulos.' }
  }

  if (!Number.isFinite(input.chapterNumber) || input.chapterNumber < 0) {
    return { error: 'Número de capítulo inválido.' }
  }

  const pool = getPgPool()
  const client = await pool.connect()
  let orphanPaths: string[] = []
  let seriesSlug = ''

  try {
    await client.query('begin')

    const chapterCheck = await client.query<{
      id: string
      series_id: string
      series_slug: string
    }>(
      `select c.id, c.series_id, s.slug as series_slug
       from public.chapters c
       join public.series s on s.id = c.series_id
       where c.id = $1::uuid
       for update of c`,
      [input.chapterId]
    )

    if (chapterCheck.rowCount === 0) {
      await client.query('rollback')
      return { error: 'Capítulo não encontrado.' }
    }

    const { series_id: seriesId, series_slug } = chapterCheck.rows[0]
    seriesSlug = series_slug

    const existingPagesRes = await client.query<{
      id: string
      image_path: string
    }>(
      `select id, image_path
       from public.chapter_pages
       where chapter_id = $1::uuid`,
      [input.chapterId]
    )

    const existingIds = new Set(existingPagesRes.rows.map((r) => r.id))
    const keptPaths = new Set(input.pages.map((p) => p.imagePath))
    orphanPaths = existingPagesRes.rows
      .map((r) => r.image_path)
      .filter((path) => !keptPaths.has(path))

    await client.query(
      `delete from public.chapter_pages where chapter_id = $1::uuid`,
      [input.chapterId]
    )

    if (input.pages.length > 0) {
      const usedIds = new Set<string>()
      const values: unknown[] = []
      const placeholders: string[] = []

      input.pages.forEach((p, idx) => {
        const base = idx * 6
        const canReuseId =
          Boolean(p.id) &&
          UUID_RE.test(p.id!) &&
          existingIds.has(p.id!) &&
          !usedIds.has(p.id!)

        if (canReuseId && p.id) {
          usedIds.add(p.id)
          placeholders.push(
            `($${base + 1}::uuid, $${base + 2}::uuid, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`
          )
          values.push(
            p.id,
            input.chapterId,
            idx + 1,
            p.imagePath,
            p.width,
            p.height
          )
        } else {
          placeholders.push(
            `(coalesce($${base + 1}::uuid, gen_random_uuid()), $${base + 2}::uuid, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`
          )
          values.push(
            null,
            input.chapterId,
            idx + 1,
            p.imagePath,
            p.width,
            p.height
          )
        }
      })

      await client.query(
        `insert into public.chapter_pages (id, chapter_id, page_number, image_path, width, height)
         values ${placeholders.join(', ')}`,
        values
      )
    }

    await client.query(
      `update public.chapters
       set chapter_number = $2, title = $3, page_count = $4
       where id = $1::uuid`,
      [input.chapterId, input.chapterNumber, input.title.trim(), input.pages.length]
    )

    await client.query(
      `update public.series
       set updated_at = now()
       where id = $1::uuid`,
      [seriesId]
    )

    if (input.pages.length === 0) {
      await client.query(
        `delete from public.reading_progress where chapter_id = $1::uuid`,
        [input.chapterId]
      )
    } else {
      await client.query(
        `update public.reading_progress
         set
           current_page = least(current_page, $2::int),
           completed = case when current_page >= $2::int then true else completed end,
           updated_at = now()
         where chapter_id = $1::uuid and current_page > $2::int`,
        [input.chapterId, input.pages.length]
      )
    }

    await client.query('commit')
  } catch (err) {
    await client.query('rollback')
    metric('chapters.edited', 1, { outcome: 'error' })
    const msg =
      err instanceof Error ? err.message : 'Erro ao salvar alterações das páginas.'
    if (msg.includes('duplicate key')) {
      return {
        error: `Já existe outro capítulo com o número ${input.chapterNumber} nesta série.`,
      }
    }
    return { error: msg }
  } finally {
    client.release()
    metric('chapters.edit_duration_ms', performance.now() - startedAt)
  }

  if (orphanPaths.length > 0) {
    await deleteBlobPaths(orphanPaths)
  }

  metric('chapters.edited', 1, { outcome: 'success' })
  revalidatePath('/')
  revalidatePath('/admin')
  revalidatePath(`/admin/capitulo/${input.chapterId}`)
  revalidatePath(`/hq/${seriesSlug}`)
  revalidatePath(`/ler/${input.chapterId}`)

  return { ok: true, seriesSlug }
}

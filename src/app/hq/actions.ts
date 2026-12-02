'use server'

import { revalidatePath } from 'next/cache'
import { getCurrentAuth } from '@/lib/auth'
import { getSql } from '@/lib/db'

export async function toggleFavoriteAction(seriesId: string, slug: string) {
  const { userId } = await getCurrentAuth()
  if (!userId) {
    return { error: 'Faça login para favoritar esta HQ.' }
  }

  const sql = getSql()
  const existing = await sql`
    select series_id
    from public.favorites
    where user_id = ${userId} and series_id = ${seriesId}::uuid
    limit 1
  `

  if (existing.length > 0) {
    await sql`
      delete from public.favorites
      where user_id = ${userId} and series_id = ${seriesId}::uuid
    `
    revalidatePath(`/hq/${slug}`)
    revalidatePath('/biblioteca')
    return { favorited: false }
  }

  await sql`
    insert into public.favorites (user_id, series_id)
    values (${userId}, ${seriesId}::uuid)
    on conflict (user_id, series_id) do nothing
  `

  revalidatePath(`/hq/${slug}`)
  revalidatePath('/biblioteca')
  return { favorited: true }
}

export async function saveReadingProgressAction(input: {
  seriesId: string
  chapterId: string
  currentPage: number
  completed: boolean
}) {
  const { userId } = await getCurrentAuth()
  if (!userId) return { error: 'Não autenticado' }

  const safePage = Math.max(1, Math.floor(input.currentPage))
  const sql = getSql()

  await sql`
    insert into public.reading_progress (user_id, series_id, chapter_id, current_page, completed, updated_at)
    values (${userId}, ${input.seriesId}::uuid, ${input.chapterId}::uuid, ${safePage}, ${input.completed}, now())
    on conflict (user_id, chapter_id) do update
    set
      current_page = excluded.current_page,
      completed = excluded.completed,
      updated_at = now()
  `

  return { ok: true }
}

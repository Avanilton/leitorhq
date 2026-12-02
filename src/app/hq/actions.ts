'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getCurrentAuth } from '@/lib/supabase/server'

export async function toggleFavoriteAction(seriesId: string, slug: string) {
  const { userId } = await getCurrentAuth()
  if (!userId) {
    return { error: 'Faça login para favoritar esta HQ.' }
  }

  const supabase = await createClient()
  const { data: existing } = await supabase
    .from('favorites')
    .select('series_id')
    .eq('user_id', userId)
    .eq('series_id', seriesId)
    .maybeSingle()

  if (existing) {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('user_id', userId)
      .eq('series_id', seriesId)
    if (error) return { error: error.message }
    revalidatePath(`/hq/${slug}`)
    revalidatePath('/biblioteca')
    return { favorited: false }
  }

  const { error } = await supabase
    .from('favorites')
    .insert({ user_id: userId, series_id: seriesId })

  if (error) return { error: error.message }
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

  const supabase = await createClient()
  const { error } = await supabase.from('reading_progress').upsert(
    {
      user_id: userId,
      series_id: input.seriesId,
      chapter_id: input.chapterId,
      current_page: Math.max(1, Math.floor(input.currentPage)),
      completed: input.completed,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,chapter_id' }
  )

  if (error) return { error: error.message }
  return { ok: true }
}


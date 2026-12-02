import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Library, Clock, Heart, BookOpen } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { SeriesCard } from '@/components/SeriesCard'
import { createClient, getCurrentAuth } from '@/lib/supabase/server'
import type { Series } from '@/types/database'

interface ProgressWithRelations {
  chapter_id: string
  current_page: number
  completed: boolean
  updated_at: string
  series: Series | Series[] | null
  chapters:
    | { id: string; chapter_number: number; title: string; page_count: number }
    | { id: string; chapter_number: number; title: string; page_count: number }[]
    | null
}

interface FavoriteWithSeries {
  created_at: string
  series: Series | Series[] | null
}

export default async function BibliotecaPage() {
  const { userId, isConfigured } = await getCurrentAuth()
  if (!isConfigured) {
    redirect('/')
  }
  if (!userId) {
    redirect('/login?next=/biblioteca')
  }

  const supabase = await createClient()

  const [progressRes, favoritesRes] = await Promise.all([
    supabase
      .from('reading_progress')
      .select(
        'chapter_id, current_page, completed, updated_at, series(*), chapters(id, chapter_number, title, page_count)'
      )
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(18),
    supabase
      .from('favorites')
      .select('created_at, series(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ])

  const historyItems = ((progressRes.data ?? []) as unknown as ProgressWithRelations[])
    .map((item) => ({
      ...item,
      seriesObj: Array.isArray(item.series) ? item.series[0] : item.series,
      chapterObj: Array.isArray(item.chapters) ? item.chapters[0] : item.chapters,
    }))
    .filter((item) => Boolean(item.seriesObj && item.chapterObj))

  const favoriteSeries = ((favoritesRes.data ?? []) as unknown as FavoriteWithSeries[])
    .map((f) => (Array.isArray(f.series) ? f.series[0] : f.series))
    .filter((s): s is Series => Boolean(s))

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-12 px-4 py-8 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Library className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-white sm:text-3xl">Minha Estante</h1>
            <p className="text-sm text-zinc-400">
              Seu histórico de capítulos lidos e suas séries favoritas salvas na nuvem
            </p>
          </div>
        </div>

        {/* Histórico recente */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-amber-400" />
            <h2 className="text-xl font-bold text-white">Histórico de Leitura</h2>
          </div>

          {historyItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-8 text-center text-sm text-zinc-400">
              Você ainda não iniciou nenhuma leitura.{' '}
              <Link href="/" className="font-semibold text-amber-400 hover:underline">
                Explorar catálogo →
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {historyItems.map((entry) => (
                <SeriesCard
                  key={entry.chapter_id}
                  series={entry.seriesObj!}
                  hrefOverride={`/ler/${entry.chapter_id}?page=${entry.current_page}`}
                  badgeText={
                    entry.completed
                      ? `Cap. ${entry.chapterObj!.chapter_number} • Concluído`
                      : `Cap. ${entry.chapterObj!.chapter_number} • Pág. ${entry.current_page}/${entry.chapterObj!.page_count}`
                  }
                />
              ))}
            </div>
          )}
        </section>

        {/* Favoritos */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Heart className="h-5 w-5 text-rose-400" />
            <h2 className="text-xl font-bold text-white">
              Séries Favoritas ({favoriteSeries.length})
            </h2>
          </div>

          {favoriteSeries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center">
              <BookOpen className="mb-2 h-8 w-8 text-zinc-600" />
              <p className="text-sm text-zinc-400">
                Nenhuma HQ favoritada ainda. Clique em &ldquo;Adicionar à Estante&rdquo; na página de uma série!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {favoriteSeries.map((series) => (
                <SeriesCard key={series.id} series={series} />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}


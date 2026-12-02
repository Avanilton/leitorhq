import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Library, Clock, Heart, BookOpen } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { SeriesCard } from '@/components/SeriesCard'
import { getCurrentAuth } from '@/lib/auth'
import { getSql } from '@/lib/db'
import type { Series } from '@/types/database'

interface HistoryRow extends Series {
  rp_chapter_id: string
  rp_current_page: number
  rp_completed: boolean
  ch_number: string | number
  ch_page_count: number
}

export default async function BibliotecaPage() {
  const { userId, isConfigured } = await getCurrentAuth()
  if (!isConfigured) {
    redirect('/')
  }
  if (!userId) {
    redirect('/login?next=/biblioteca')
  }

  const sql = getSql()

  const [historyRows, favoriteRows] = await Promise.all([
    sql`
      select
        s.*,
        rp.chapter_id as rp_chapter_id,
        rp.current_page as rp_current_page,
        rp.completed as rp_completed,
        c.chapter_number as ch_number,
        c.page_count as ch_page_count
      from public.reading_progress rp
      join public.series s on s.id = rp.series_id
      join public.chapters c on c.id = rp.chapter_id
      where rp.user_id = ${userId}
      order by rp.updated_at desc
      limit 18
    `,
    sql`
      select s.*
      from public.favorites f
      join public.series s on s.id = f.series_id
      where f.user_id = ${userId}
      order by f.created_at desc
    `,
  ])

  const historyItems = historyRows as unknown as HistoryRow[]
  const favoriteSeries = favoriteRows as unknown as Series[]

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
              Seu histórico de capítulos lidos e suas séries favoritas salvas no Neon
            </p>
          </div>
        </div>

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
                  key={entry.rp_chapter_id}
                  series={entry}
                  hrefOverride={`/ler/${entry.rp_chapter_id}?page=${entry.rp_current_page}`}
                  badgeText={
                    entry.rp_completed
                      ? `Cap. ${Number(entry.ch_number)} • Concluído`
                      : `Cap. ${Number(entry.ch_number)} • Pág. ${entry.rp_current_page}/${entry.ch_page_count}`
                  }
                />
              ))}
            </div>
          )}
        </section>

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

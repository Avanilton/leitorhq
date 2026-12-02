import Link from 'next/link'
import { Search, Sparkles, UploadCloud, Play, Compass } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { SeriesCard } from '@/components/SeriesCard'
import { SupabaseSetupBanner } from '@/components/SupabaseSetupBanner'
import { createClient, getCurrentAuth } from '@/lib/supabase/server'
import type { Series } from '@/types/database'

interface HomePageProps {
  searchParams: Promise<{
    q?: string
    status?: string
  }>
}

interface ContinueReadingRow {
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

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams
  const queryText = (params.q ?? '').trim()
  const statusFilter = params.status ?? 'all'

  const { userId, profile, isConfigured } = await getCurrentAuth()
  const isStaff = profile?.role === 'admin' || profile?.role === 'uploader'

  if (!isConfigured) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
          <SupabaseSetupBanner />
        </main>
      </div>
    )
  }

  const supabase = await createClient()

  let seriesQuery = supabase
    .from('series')
    .select('*, chapters(count)')
    .eq('is_published', true)
    .order('created_at', { ascending: false })

  if (queryText) {
    seriesQuery = seriesQuery.or(`title.ilike.%${queryText}%,author.ilike.%${queryText}%`)
  }

  if (statusFilter === 'ongoing' || statusFilter === 'completed' || statusFilter === 'hiatus') {
    seriesQuery = seriesQuery.eq('status', statusFilter)
  }

  const [seriesRes, progressRes] = await Promise.all([
    seriesQuery,
    userId
      ? supabase
          .from('reading_progress')
          .select(
            'chapter_id, current_page, completed, updated_at, series(*), chapters(id, chapter_number, title, page_count)'
          )
          .eq('user_id', userId)
          .order('updated_at', { ascending: false })
          .limit(6)
      : Promise.resolve({ data: null }),
  ])

  const seriesList = (seriesRes.data ?? []) as Array<Series & { chapters?: { count: number }[] }>
  const recentProgress = ((progressRes.data ?? []) as unknown as ContinueReadingRow[])
    .map((item) => {
      const seriesObj = Array.isArray(item.series) ? item.series[0] : item.series
      const chapterObj = Array.isArray(item.chapters) ? item.chapters[0] : item.chapters
      return { ...item, seriesObj, chapterObj }
    })
    .filter((item) => Boolean(item.seriesObj && item.chapterObj))

  const seenSeriesIds = new Set<string>()
  const uniqueRecent = recentProgress.filter((item) => {
    const sid = item.seriesObj!.id
    if (seenSeriesIds.has(sid)) return false
    seenSeriesIds.add(sid)
    return true
  })

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-12 px-4 py-8 sm:px-6">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-zinc-800/80 bg-gradient-to-br from-zinc-900 via-zinc-950 to-zinc-900 p-6 sm:p-10">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-2xl space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Leitor Página Única & Página Dupla
              </span>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Suas HQs e Mangás com leitura fluida em qualquer tela
              </h1>
              <p className="text-sm leading-relaxed text-zinc-400 sm:text-base">
                Explore o catálogo, retome exatamente da página em que parou e alterne entre{' '}
                <strong className="text-zinc-200">página única</strong> ou{' '}
                <strong className="text-zinc-200">página dupla lado a lado</strong> com um clique.
              </p>
            </div>

            {isStaff ? (
              <Link
                href="/admin"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-amber-500 px-5 py-3.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
              >
                <UploadCloud className="h-4 w-4" />
                Publicar Série / Capítulo (.CBZ)
              </Link>
            ) : !userId ? (
              <Link
                href="/cadastro"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-amber-500 px-5 py-3.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
              >
                <Play className="h-4 w-4 fill-zinc-950" />
                Começar Agora
              </Link>
            ) : null}
          </div>
        </section>

        {/* Continuar Lendo */}
        {uniqueRecent.length > 0 ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">Continuar Lendo</h2>
              <Link href="/biblioteca" className="text-xs font-semibold text-amber-400 hover:text-amber-300">
                Ver estante completa →
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {uniqueRecent.map((entry) => (
                <SeriesCard
                  key={entry.chapter_id}
                  series={entry.seriesObj!}
                  hrefOverride={`/ler/${entry.chapter_id}?page=${entry.current_page}`}
                  badgeText={`Cap. ${entry.chapterObj!.chapter_number} • Pág. ${entry.current_page}/${entry.chapterObj!.page_count || '?'}`}
                />
              ))}
            </div>
          </section>
        ) : null}

        {/* Busca e Catálogo */}
        <section className="space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Compass className="h-5 w-5 text-amber-400" />
              <h2 className="text-xl font-bold text-white">Catálogo de HQs</h2>
            </div>

            <form method="GET" action="/" className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  name="q"
                  defaultValue={queryText}
                  placeholder="Buscar título ou autor..."
                  className="w-60 rounded-xl border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-500 sm:w-72"
                />
              </div>

              <select
                name="status"
                defaultValue={statusFilter}
                className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 outline-none focus:border-amber-500"
              >
                <option value="all">Todos os status</option>
                <option value="ongoing">Em lançamento</option>
                <option value="completed">Completo</option>
                <option value="hiatus">Em hiato</option>
              </select>

              <button
                type="submit"
                className="rounded-xl bg-zinc-800 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 cursor-pointer"
              >
                Filtrar
              </button>
            </form>
          </div>

          {seriesList.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-16 text-center">
              <UploadCloud className="mb-3 h-10 w-10 text-zinc-600" />
              <h3 className="text-lg font-semibold text-zinc-200">
                {queryText || statusFilter !== 'all'
                  ? 'Nenhuma HQ encontrada para esse filtro'
                  : 'Nenhuma HQ publicada no catálogo ainda'}
              </h3>
              <p className="mt-1 max-w-md text-sm text-zinc-400">
                {isStaff
                  ? 'Use o painel de publicação para criar a primeira série e enviar capítulos em .CBZ, .ZIP ou pastas de imagens!'
                  : 'Crie a primeira conta de administrador ou aguarde novos lançamentos no catálogo.'}
              </p>
              {isStaff ? (
                <Link
                  href="/admin"
                  className="mt-5 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
                >
                  Publicar primeira HQ
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {seriesList.map((series) => (
                <SeriesCard
                  key={series.id}
                  series={series}
                  chapterCount={series.chapters?.[0]?.count ?? 0}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}


import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BookOpen, Play, CheckCircle2, Clock, UploadCloud, ArrowLeft, Pencil, Settings2 } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { FavoriteButton } from '@/components/FavoriteButton'
import { DeleteChapterInlineButton, DeleteSeriesButton } from '@/components/AdminQuickActions'
import { getCurrentAuth } from '@/lib/auth'
import { getSql } from '@/lib/db'
import { getCoverUrl } from '@/lib/blob'
import type { Chapter, ReadingProgress, Series } from '@/types/database'

interface SeriesDetailPageProps {
  params: Promise<{ slug: string }>
}

export default async function SeriesDetailPage({ params }: SeriesDetailPageProps) {
  const { slug } = await params
  const { userId, profile, isConfigured } = await getCurrentAuth()
  if (!isConfigured) notFound()

  const sql = getSql()
  const seriesRows = await sql`
    select * from public.series
    where slug = ${slug}
    limit 1
  `

  if (seriesRows.length === 0) notFound()
  const series = seriesRows[0] as unknown as Series
  const isStaff = profile?.role === 'admin' || profile?.role === 'uploader'
  const isAdmin = profile?.role === 'admin'

  if (!series.is_published && !isStaff) {
    notFound()
  }

  const [chaptersRows, favoriteRows, progressRows] = await Promise.all([
    sql`
      select * from public.chapters
      where series_id = ${series.id}::uuid
      order by chapter_number asc
    `,
    userId
      ? sql`
          select series_id from public.favorites
          where user_id = ${userId} and series_id = ${series.id}::uuid
          limit 1
        `
      : Promise.resolve([]),
    userId
      ? sql`
          select * from public.reading_progress
          where user_id = ${userId} and series_id = ${series.id}::uuid
          order by updated_at desc
        `
      : Promise.resolve([]),
  ])

  const chapters = (chaptersRows as unknown as Chapter[]).map((c) => ({
    ...c,
    chapter_number: Number(c.chapter_number),
  }))
  const isFavorited = favoriteRows.length > 0
  const progressList = progressRows as unknown as ReadingProgress[]
  const progressMap = new Map<string, ReadingProgress>(
    progressList.map((p) => [p.chapter_id, p])
  )

  const latestProgress = progressList[0] ?? null
  const firstChapter = chapters[0] ?? null
  const resumeChapter = latestProgress
    ? chapters.find((c) => c.id === latestProgress.chapter_id) ?? firstChapter
    : firstChapter

  const coverUrl = getCoverUrl(series.cover_path)

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-8 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-400 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao Catálogo
        </Link>

        <section className="flex flex-col gap-8 rounded-3xl border border-zinc-800/80 bg-zinc-900/50 p-6 sm:flex-row sm:p-8">
          <div className="mx-auto w-48 shrink-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl sm:mx-0 sm:w-56">
            <div className="aspect-[2/3] w-full">
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={coverUrl} alt={series.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <BookOpen className="h-12 w-12 text-zinc-700" />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
                  {series.reading_direction === 'rtl' ? 'Mangá • Direita → Esquerda' : 'HQ • Esquerda → Direita'}
                </span>
                {series.genres?.map((genre) => (
                  <span
                    key={genre}
                    className="rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs text-zinc-300"
                  >
                    {genre}
                  </span>
                ))}
              </div>

              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  {series.title}
                </h1>
                {(series.author || series.artist) ? (
                  <p className="mt-1.5 text-sm text-zinc-400">
                    {series.author ? <span>Roteiro: <strong className="text-zinc-200">{series.author}</strong></span> : null}
                    {series.author && series.artist ? ' • ' : null}
                    {series.artist ? <span>Arte: <strong className="text-zinc-200">{series.artist}</strong></span> : null}
                  </p>
                ) : null}
              </div>

              {series.synopsis ? (
                <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-300">
                  {series.synopsis}
                </p>
              ) : (
                <p className="text-sm italic text-zinc-500">Sem sinopse cadastrada.</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {resumeChapter ? (
                <Link
                  href={
                    latestProgress
                      ? `/ler/${resumeChapter.id}?page=${latestProgress.current_page}`
                      : `/ler/${resumeChapter.id}`
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
                >
                  <Play className="h-4 w-4 fill-zinc-950" />
                  {latestProgress
                    ? `Continuar Cap. ${resumeChapter.chapter_number} (Pág. ${latestProgress.current_page})`
                    : `Ler Capítulo ${resumeChapter.chapter_number}`}
                </Link>
              ) : null}

              <FavoriteButton
                seriesId={series.id}
                slug={series.slug}
                initialFavorited={isFavorited}
                isLoggedIn={Boolean(userId)}
              />

              {isStaff ? (
                <Link
                  href={`/admin?series=${series.id}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-amber-300 transition hover:bg-zinc-800"
                >
                  <UploadCloud className="h-4 w-4" />
                  Enviar Capítulo
                </Link>
              ) : null}

              {isAdmin ? (
                <>
                  <Link
                    href={`/admin?tab=manage&series=${series.id}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-300"
                  >
                    <Settings2 className="h-4 w-4" />
                    Editar HQ
                  </Link>
                  <DeleteSeriesButton
                    seriesId={series.id}
                    seriesTitle={series.title}
                    chapterCount={chapters.length}
                  />
                </>
              ) : null}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">
              Capítulos / Edições ({chapters.length})
            </h2>
            {!userId && chapters.length > 0 ? (
              <span className="text-xs text-zinc-400">
                Faça login para abrir as páginas e salvar progresso
              </span>
            ) : null}
          </div>

          {chapters.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center text-sm text-zinc-400">
              Nenhum capítulo publicado ainda para esta série.
            </div>
          ) : (
            <div className="grid gap-2.5">
              {chapters.map((chapter) => {
                const prog = progressMap.get(chapter.id)
                const readHref =
                  prog && !prog.completed
                    ? `/ler/${chapter.id}?page=${prog.current_page}`
                    : `/ler/${chapter.id}`

                return (
                  <div
                    key={chapter.id}
                    className="group flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-5 py-4 transition hover:border-amber-500/50 hover:bg-zinc-900"
                  >
                    <Link href={readHref} className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs font-bold text-amber-400">
                          #{chapter.chapter_number}
                        </span>
                        <span className="truncate font-semibold text-zinc-100 group-hover:text-amber-300">
                          {chapter.title || `Capítulo ${chapter.chapter_number}`}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-500">
                        {chapter.page_count} páginas • Publicado em{' '}
                        {new Date(chapter.created_at).toLocaleDateString('pt-BR')}
                      </p>
                    </Link>

                    <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                      {prog ? (
                        prog.completed ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Lido
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300">
                            <Clock className="h-3.5 w-3.5" />
                            Pág. {prog.current_page}/{chapter.page_count}
                          </span>
                        )
                      ) : null}

                      {isAdmin ? (
                        <>
                          <Link
                            href={`/admin/capitulo/${chapter.id}`}
                            title="Editar, reordenar ou excluir páginas deste capítulo"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:border-amber-500 hover:bg-zinc-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar Páginas
                          </Link>
                          <DeleteChapterInlineButton
                            chapterId={chapter.id}
                            chapterNumber={chapter.chapter_number}
                          />
                        </>
                      ) : null}

                      <Link
                        href={readHref}
                        className="rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-amber-500 hover:text-zinc-950"
                      >
                        Ler →
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}

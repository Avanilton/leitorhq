import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ShieldAlert } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { ChapterPageEditor } from '@/components/ChapterPageEditor'
import { getCurrentAuth } from '@/lib/auth'
import { presignChapterPageUrls } from '@/lib/blob'
import { getSql } from '@/lib/db'
import type { Chapter, ChapterPage, Series } from '@/types/database'

interface AdminChapterEditorPageProps {
  params: Promise<{ chapterId: string }>
}

export default async function AdminChapterEditorPage({
  params,
}: AdminChapterEditorPageProps) {
  const { chapterId } = await params
  const { userId, profile, isConfigured } = await getCurrentAuth()

  if (!isConfigured) {
    redirect('/')
  }
  if (!userId) {
    redirect(`/login?next=${encodeURIComponent(`/admin/capitulo/${chapterId}`)}`)
  }

  if (profile?.role !== 'admin') {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="mx-auto flex max-w-lg flex-1 flex-col items-center justify-center px-4 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold text-white">
            Acesso exclusivo para Administradores
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Apenas contas com permissão <code>admin</code> podem editar, reordenar ou excluir páginas de capítulos.
          </p>
          <Link
            href="/"
            className="mt-6 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
          >
            Voltar ao Catálogo
          </Link>
        </main>
      </div>
    )
  }

  const sql = getSql()
  const chapterRows = await sql`
    select * from public.chapters
    where id = ${chapterId}::uuid
    limit 1
  `
  if (chapterRows.length === 0) notFound()

  const rawChapter = chapterRows[0] as unknown as Chapter
  const chapter: Chapter = {
    ...rawChapter,
    chapter_number: Number(rawChapter.chapter_number),
  }

  const [seriesRows, pagesRows, siblingsRows] = await Promise.all([
    sql`
      select * from public.series
      where id = ${chapter.series_id}::uuid
      limit 1
    `,
    sql`
      select * from public.chapter_pages
      where chapter_id = ${chapter.id}::uuid
      order by page_number asc
    `,
    sql`
      select id, chapter_number, title, page_count
      from public.chapters
      where series_id = ${chapter.series_id}::uuid
      order by chapter_number asc
    `,
  ])

  if (seriesRows.length === 0) notFound()
  const series = seriesRows[0] as unknown as Series
  const dbPages = pagesRows as unknown as ChapterPage[]
  const siblingChapters = (
    siblingsRows as unknown as {
      id: string
      chapter_number: string | number
      title: string
      page_count: number
    }[]
  ).map((c) => ({
    id: c.id,
    chapter_number: Number(c.chapter_number),
    title: c.title ?? '',
    page_count: Number(c.page_count),
  }))

  const signedUrls = await presignChapterPageUrls(
    dbPages.map((p) => p.image_path)
  )

  const initialPages = dbPages.map((p, idx) => ({
    id: p.id,
    pageNumber: p.page_number,
    imagePath: p.image_path,
    signedUrl: signedUrls[idx] ?? '',
    width: p.width,
    height: p.height,
  }))

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <ChapterPageEditor
          series={series}
          chapter={chapter}
          siblingChapters={siblingChapters}
          initialPages={initialPages}
        />
      </main>
    </div>
  )
}


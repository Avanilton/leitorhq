import { notFound, redirect } from 'next/navigation'
import { ComicReader, type ReaderPageItem } from '@/components/ComicReader'
import { getCurrentAuth } from '@/lib/auth'
import { getSql } from '@/lib/db'
import { presignChapterPageUrls } from '@/lib/blob'
import type { Chapter, ChapterPage, Series } from '@/types/database'

interface ReaderPageProps {
  params: Promise<{ chapterId: string }>
  searchParams: Promise<{ page?: string }>
}

export default async function ReaderPage({ params, searchParams }: ReaderPageProps) {
  const { chapterId } = await params
  const query = await searchParams

  const { userId, profile, isConfigured } = await getCurrentAuth()
  if (!isConfigured) {
    redirect('/')
  }
  if (!userId) {
    redirect(`/login?next=${encodeURIComponent(`/ler/${chapterId}`)}`)
  }

  const sql = getSql()

  const chapterRows = await sql`
    select * from public.chapters
    where id = ${chapterId}::uuid
    limit 1
  `
  if (chapterRows.length === 0) notFound()
  const rawChapter = chapterRows[0] as unknown as Chapter

  const seriesRows = await sql`
    select * from public.series
    where id = ${rawChapter.series_id}::uuid
    limit 1
  `
  if (seriesRows.length === 0) notFound()
  const series = seriesRows[0] as unknown as Series

  const chapter: Chapter = {
    ...rawChapter,
    chapter_number: Number(rawChapter.chapter_number),
  }

  const [pagesRows, siblingsRows, progressRows] = await Promise.all([
    sql`
      select * from public.chapter_pages
      where chapter_id = ${chapter.id}::uuid
      order by page_number asc
    `,
    sql`
      select id, chapter_number, title
      from public.chapters
      where series_id = ${series.id}::uuid
      order by chapter_number asc
    `,
    sql`
      select current_page
      from public.reading_progress
      where user_id = ${userId} and chapter_id = ${chapter.id}::uuid
      limit 1
    `,
  ])

  const dbPages = pagesRows as unknown as ChapterPage[]
  const allChapters = (siblingsRows as unknown as { id: string; chapter_number: string | number; title: string }[]).map(
    (c) => ({
      id: c.id,
      chapter_number: Number(c.chapter_number),
      title: c.title ?? '',
    })
  )

  const presignedUrls = await presignChapterPageUrls(dbPages.map((p) => p.image_path))
  const signedPages: ReaderPageItem[] = dbPages.map((p, idx) => ({
    pageNumber: p.page_number,
    signedUrl: presignedUrls[idx] ?? '',
    width: p.width,
    height: p.height,
  }))

  const requestedPage = query.page ? Number(query.page) : NaN
  const savedPage = (progressRows[0] as { current_page?: number } | undefined)?.current_page
  const initialPage =
    Number.isFinite(requestedPage) && requestedPage >= 1
      ? Math.floor(requestedPage)
      : savedPage ?? 1

  return (
    <ComicReader
      series={series}
      chapter={chapter}
      allChapters={allChapters}
      pages={signedPages}
      initialPage={initialPage}
      isAdmin={profile?.role === 'admin'}
    />
  )
}

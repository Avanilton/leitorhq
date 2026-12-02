import { notFound, redirect } from 'next/navigation'
import { ComicReader, type ReaderPageItem } from '@/components/ComicReader'
import { createClient, getCurrentAuth } from '@/lib/supabase/server'
import type { Chapter, ChapterPage, Series } from '@/types/database'

interface ReaderPageProps {
  params: Promise<{ chapterId: string }>
  searchParams: Promise<{ page?: string }>
}

export default async function ReaderPage({ params, searchParams }: ReaderPageProps) {
  const { chapterId } = await params
  const query = await searchParams

  const { userId, isConfigured } = await getCurrentAuth()
  if (!isConfigured) {
    redirect('/')
  }
  if (!userId) {
    redirect(`/login?next=${encodeURIComponent(`/ler/${chapterId}`)}`)
  }

  const supabase = await createClient()

  const { data: rawChapter } = await supabase
    .from('chapters')
    .select('*, series(*)')
    .eq('id', chapterId)
    .maybeSingle()

  if (!rawChapter) notFound()

  const seriesData = Array.isArray(rawChapter.series)
    ? rawChapter.series[0]
    : rawChapter.series

  if (!seriesData) notFound()

  const series = seriesData as Series
  const chapter: Chapter = {
    id: rawChapter.id,
    series_id: rawChapter.series_id,
    chapter_number: Number(rawChapter.chapter_number),
    title: rawChapter.title,
    page_count: rawChapter.page_count,
    created_by: rawChapter.created_by,
    created_at: rawChapter.created_at,
  }

  const [pagesRes, siblingsRes, progressRes] = await Promise.all([
    supabase
      .from('chapter_pages')
      .select('*')
      .eq('chapter_id', chapter.id)
      .order('page_number', { ascending: true }),
    supabase
      .from('chapters')
      .select('id, chapter_number, title')
      .eq('series_id', series.id)
      .order('chapter_number', { ascending: true }),
    supabase
      .from('reading_progress')
      .select('current_page')
      .eq('user_id', userId)
      .eq('chapter_id', chapter.id)
      .maybeSingle(),
  ])

  const dbPages = (pagesRes.data ?? []) as ChapterPage[]
  const allChapters = (siblingsRes.data ?? []).map((c) => ({
    id: c.id as string,
    chapter_number: Number(c.chapter_number),
    title: (c.title as string) ?? '',
  }))

  let signedPages: ReaderPageItem[] = []
  if (dbPages.length > 0) {
    const paths = dbPages.map((p) => p.image_path)
    const { data: signedData } = await supabase.storage
      .from('pages')
      .createSignedUrls(paths, 7200)

    signedPages = dbPages
      .map((p, idx) => ({
        pageNumber: p.page_number,
        signedUrl: signedData?.[idx]?.signedUrl ?? '',
        width: p.width,
        height: p.height,
      }))
      .filter((p) => Boolean(p.signedUrl))
  }

  const requestedPage = query.page ? Number(query.page) : NaN
  const initialPage = Number.isFinite(requestedPage) && requestedPage >= 1
    ? Math.floor(requestedPage)
    : progressRes.data?.current_page ?? 1

  return (
    <ComicReader
      series={series}
      chapter={chapter}
      allChapters={allChapters}
      pages={signedPages}
      initialPage={initialPage}
    />
  )
}


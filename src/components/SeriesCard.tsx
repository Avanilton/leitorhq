import Link from 'next/link'
import { BookOpen } from 'lucide-react'
import { getCoverPublicUrl } from '@/lib/supabase/env'
import type { Series } from '@/types/database'

interface SeriesCardProps {
  series: Series
  chapterCount?: number
  badgeText?: string
  hrefOverride?: string
}

const STATUS_LABELS: Record<Series['status'], { label: string; color: string }> = {
  ongoing: { label: 'Em lançamento', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
  completed: { label: 'Completo', color: 'bg-sky-500/20 text-sky-300 border-sky-500/30' },
  hiatus: { label: 'Hiato', color: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
}

export function SeriesCard({ series, chapterCount, badgeText, hrefOverride }: SeriesCardProps) {
  const coverUrl = getCoverPublicUrl(series.cover_path)
  const statusInfo = STATUS_LABELS[series.status]

  return (
    <Link
      href={hrefOverride ?? `/hq/${series.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800/80 bg-zinc-900/60 transition duration-200 hover:-translate-y-1 hover:border-amber-500/50 hover:shadow-xl hover:shadow-amber-500/5"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-950">
        {coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt={series.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-900 to-zinc-950 p-4 text-center">
            <BookOpen className="h-10 w-10 text-zinc-700 transition group-hover:text-amber-400" />
            <span className="line-clamp-2 text-xs font-medium text-zinc-500">{series.title}</span>
          </div>
        )}

        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md ${statusInfo.color}`}
          >
            {statusInfo.label}
          </span>
        </div>

        {badgeText ? (
          <div className="absolute inset-x-2 bottom-2 rounded-lg bg-zinc-950/90 px-2.5 py-1.5 text-center text-xs font-semibold text-amber-300 backdrop-blur-md border border-amber-500/30">
            {badgeText}
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div>
          <h3 className="line-clamp-1 font-semibold text-zinc-100 transition group-hover:text-amber-400">
            {series.title}
          </h3>
          {series.author ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">{series.author}</p>
          ) : null}
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-zinc-500">
          <span>
            {typeof chapterCount === 'number'
              ? `${chapterCount} ${chapterCount === 1 ? 'capítulo' : 'capítulos'}`
              : series.reading_direction === 'rtl'
                ? 'Mangá (D→E)'
                : 'HQ (E→D)'}
          </span>
          {series.genres[0] ? (
            <span className="truncate rounded-md bg-zinc-800/80 px-2 py-0.5 text-[11px] text-zinc-300">
              {series.genres[0]}
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  )
}


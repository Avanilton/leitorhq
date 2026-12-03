'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2 } from 'lucide-react'
import { deleteChapterAction, deleteSeriesAction } from '@/app/admin/actions'

export function DeleteSeriesButton({
  seriesId,
  seriesTitle,
  chapterCount,
}: {
  seriesId: string
  seriesTitle: string
  chapterCount: number
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    setLoading(true)
    setError(null)
    const res = await deleteSeriesAction(seriesId)
    if (res.error) {
      setError(res.error)
      setLoading(false)
      return
    }
    router.push('/')
    router.refresh()
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-300 transition hover:bg-red-500/20 cursor-pointer"
      >
        <Trash2 className="h-4 w-4" />
        Excluir HQ
      </button>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-500/50 bg-red-950/70 px-3.5 py-2">
      <span className="text-xs font-semibold text-red-200">
        Excluir &ldquo;{seriesTitle}&rdquo; ({chapterCount}{' '}
        {chapterCount === 1 ? 'capítulo' : 'capítulos'})?
      </span>
      <button
        type="button"
        onClick={handleDelete}
        disabled={loading}
        className="inline-flex items-center gap-1 rounded-lg bg-red-500 px-3 py-1 text-xs font-bold text-white hover:bg-red-400 disabled:opacity-50 cursor-pointer"
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        Confirmar Exclusão
      </button>
      <button
        type="button"
        onClick={() => {
          setConfirming(false)
          setError(null)
        }}
        disabled={loading}
        className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-700 cursor-pointer"
      >
        Cancelar
      </button>
      {error ? <span className="text-xs text-red-300">{error}</span> : null}
    </div>
  )
}

export function DeleteChapterInlineButton({
  chapterId,
  chapterNumber,
}: {
  chapterId: string
  chapterNumber: number
}) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleDelete() {
    setLoading(true)
    const res = await deleteChapterAction(chapterId)
    if (res.error) {
      window.alert(res.error)
      setLoading(false)
      setConfirming(false)
      return
    }
    router.refresh()
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        title={`Excluir Capítulo #${chapterNumber}`}
        className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 cursor-pointer"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Excluir</span>
      </button>
    )
  }

  return (
    <div className="flex items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-950/80 px-2.5 py-1">
      <button
        type="button"
        onClick={handleDelete}
        disabled={loading}
        className="rounded bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-red-400 disabled:opacity-50 cursor-pointer"
      >
        {loading ? '...' : 'Apagar'}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        disabled={loading}
        className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700 cursor-pointer"
      >
        Não
      </button>
    </div>
  )
}


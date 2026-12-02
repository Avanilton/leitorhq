'use client'

import { useState, useTransition } from 'react'
import { Heart } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toggleFavoriteAction } from '@/app/hq/actions'

interface FavoriteButtonProps {
  seriesId: string
  slug: string
  initialFavorited: boolean
  isLoggedIn: boolean
}

export function FavoriteButton({
  seriesId,
  slug,
  initialFavorited,
  isLoggedIn,
}: FavoriteButtonProps) {
  const [favorited, setFavorited] = useState(initialFavorited)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  function handleClick() {
    if (!isLoggedIn) {
      router.push(`/login?next=${encodeURIComponent(`/hq/${slug}`)}`)
      return
    }

    startTransition(async () => {
      const nextState = !favorited
      setFavorited(nextState)
      const result = await toggleFavoriteAction(seriesId, slug)
      if (result.error) {
        setFavorited(!nextState)
      } else if (typeof result.favorited === 'boolean') {
        setFavorited(result.favorited)
      }
    })
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPending}
      className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
        favorited
          ? 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
          : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800'
      }`}
    >
      <Heart className={`h-4 w-4 ${favorited ? 'fill-rose-400 text-rose-400' : ''}`} />
      {favorited ? 'Na Estante' : 'Adicionar à Estante'}
    </button>
  )
}


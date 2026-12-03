'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  File,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  ArrowLeftRight,
  Eye,
  EyeOff,
  Pencil,
} from 'lucide-react'
import { saveReadingProgressAction } from '@/app/hq/actions'
import type { Chapter, ReadingDirection, Series } from '@/types/database'

export interface ReaderPageItem {
  pageNumber: number
  signedUrl: string
  width: number | null
  height: number | null
}

interface ComicReaderProps {
  series: Series
  chapter: Chapter
  allChapters: Pick<Chapter, 'id' | 'chapter_number' | 'title'>[]
  pages: ReaderPageItem[]
  initialPage: number
  isAdmin?: boolean
}

type ViewMode = 'single' | 'double'

interface ReaderPrefsV1 {
  mode: ViewMode
  coverSolo: boolean
}

const PREFS_KEY = 'leitorhq:reader-prefs:v1'

function isWidePage(page: ReaderPageItem): boolean {
  if (!page.width || !page.height) return false
  return page.width > page.height * 1.18
}

function buildSpreads(
  pages: ReaderPageItem[],
  mode: ViewMode,
  coverSolo: boolean
): ReaderPageItem[][] {
  if (mode === 'single') {
    return pages.map((p) => [p])
  }

  const spreads: ReaderPageItem[][] = []
  let i = 0
  while (i < pages.length) {
    const current = pages[i]
    if ((i === 0 && coverSolo) || isWidePage(current)) {
      spreads.push([current])
      i += 1
      continue
    }

    const next = pages[i + 1]
    if (!next || isWidePage(next)) {
      spreads.push([current])
      i += 1
      continue
    }

    spreads.push([current, next])
    i += 2
  }

  return spreads
}

export function ComicReader({
  series,
  chapter,
  allChapters,
  pages,
  initialPage,
  isAdmin = false,
}: ComicReaderProps) {
  const router = useRouter()
  const containerRef = useRef<HTMLDivElement>(null)

  const [viewMode, setViewMode] = useState<ViewMode>('single')
  const [coverSolo, setCoverSolo] = useState<boolean>(true)
  const [direction, setDirection] = useState<ReadingDirection>(series.reading_direction)
  const [currentPage, setCurrentPage] = useState<number>(() =>
    Math.min(Math.max(1, initialPage), Math.max(1, pages.length))
  )
  const [zoom, setZoom] = useState<number>(100)
  const [hudVisible, setHudVisible] = useState<boolean>(true)
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false)

  // Carrega preferências salvas localmente
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw) as Partial<ReaderPrefsV1>
      if (parsed.mode === 'single' || parsed.mode === 'double') {
        setViewMode(parsed.mode)
      }
      if (typeof parsed.coverSolo === 'boolean') {
        setCoverSolo(parsed.coverSolo)
      }
    } catch {
      // ignora erro de armazenamento local
    }
  }, [])

  const persistPrefs = useCallback((nextMode: ViewMode, nextCoverSolo: boolean) => {
    try {
      const payload: ReaderPrefsV1 = { mode: nextMode, coverSolo: nextCoverSolo }
      localStorage.setItem(PREFS_KEY, JSON.stringify(payload))
    } catch {
      // ignora
    }
  }, [])

  const spreads = useMemo(
    () => buildSpreads(pages, viewMode, coverSolo),
    [pages, viewMode, coverSolo]
  )

  const currentSpreadIndex = useMemo(() => {
    const idx = spreads.findIndex((sp) => sp.some((p) => p.pageNumber === currentPage))
    return idx >= 0 ? idx : 0
  }, [spreads, currentPage])

  const activeSpread = spreads[currentSpreadIndex] ?? []

  // Capítulos anterior e próximo
  const currentChapterIdx = allChapters.findIndex((c) => c.id === chapter.id)
  const prevChapter = currentChapterIdx > 0 ? allChapters[currentChapterIdx - 1] : null
  const nextChapter =
    currentChapterIdx >= 0 && currentChapterIdx < allChapters.length - 1
      ? allChapters[currentChapterIdx + 1]
      : null

  const isAtLastSpread = currentSpreadIndex >= spreads.length - 1
  const isAtFirstSpread = currentSpreadIndex <= 0

  const goNext = useCallback(() => {
    if (currentSpreadIndex < spreads.length - 1) {
      const targetSpread = spreads[currentSpreadIndex + 1]
      if (targetSpread?.[0]) {
        setCurrentPage(targetSpread[0].pageNumber)
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    } else if (nextChapter) {
      router.push(`/ler/${nextChapter.id}`)
    }
  }, [currentSpreadIndex, spreads, nextChapter, router])

  const goPrev = useCallback(() => {
    if (currentSpreadIndex > 0) {
      const targetSpread = spreads[currentSpreadIndex - 1]
      if (targetSpread?.[0]) {
        setCurrentPage(targetSpread[0].pageNumber)
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    } else if (prevChapter) {
      router.push(`/ler/${prevChapter.id}`)
    }
  }, [currentSpreadIndex, spreads, prevChapter, router])

  const toggleViewMode = useCallback(() => {
    setViewMode((prev) => {
      const next = prev === 'single' ? 'double' : 'single'
      persistPrefs(next, coverSolo)
      return next
    })
  }, [coverSolo, persistPrefs])

  const toggleCoverSolo = useCallback(() => {
    setCoverSolo((prev) => {
      const next = !prev
      persistPrefs(viewMode, next)
      return next
    })
  }, [viewMode, persistPrefs])

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await (containerRef.current ?? document.documentElement).requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      // ignora restrições do navegador
    }
  }, [])

  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // Preload das próximas 4 páginas para transição instantânea
  useEffect(() => {
    const lastShown = activeSpread[activeSpread.length - 1]?.pageNumber ?? currentPage
    const upcoming = pages.filter(
      (p) => p.pageNumber > lastShown && p.pageNumber <= lastShown + 4
    )
    for (const item of upcoming) {
      const img = new window.Image()
      img.src = item.signedUrl
    }
  }, [activeSpread, currentPage, pages])

  // Salva progresso automaticamente com debounce
  useEffect(() => {
    if (pages.length === 0) return
    const highestInSpread = activeSpread[activeSpread.length - 1]?.pageNumber ?? currentPage
    const completed = highestInSpread >= pages.length

    const timer = window.setTimeout(() => {
      void saveReadingProgressAction({
        seriesId: series.id,
        chapterId: chapter.id,
        currentPage: highestInSpread,
        completed,
      })
    }, 600)

    return () => window.clearTimeout(timer)
  }, [activeSpread, currentPage, pages.length, series.id, chapter.id])

  // Atalhos de teclado
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (direction === 'rtl') goPrev()
        else goNext()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        if (direction === 'rtl') goNext()
        else goPrev()
      } else if (e.key === ' ') {
        e.preventDefault()
        goNext()
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault()
        toggleViewMode()
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault()
        void toggleFullscreen()
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault()
        setHudVisible((v) => !v)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [direction, goNext, goPrev, toggleFullscreen, toggleViewMode])

  // Ordem visual das páginas no spread (respeita Mangá D->E vs HQ E->D)
  const orderedSpreadPages =
    direction === 'rtl' && activeSpread.length === 2
      ? [activeSpread[1], activeSpread[0]]
      : activeSpread

  const spreadLabel =
    activeSpread.length === 2
      ? `Págs. ${activeSpread[0].pageNumber}–${activeSpread[1].pageNumber} de ${pages.length}`
      : `Pág. ${activeSpread[0]?.pageNumber ?? currentPage} de ${pages.length}`

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-screen flex-col bg-zinc-950 text-zinc-100 select-none"
    >
      {/* Barra Superior (HUD) */}
      {hudVisible ? (
        <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5 backdrop-blur-md sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href={`/hq/${series.slug}`}
                className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Série</span>
              </Link>

              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{series.title}</p>
                <p className="truncate text-xs text-zinc-400">{spreadLabel}</p>
              </div>

              <select
                value={chapter.id}
                onChange={(e) => router.push(`/ler/${e.target.value}`)}
                className="rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-amber-300 outline-none focus:border-amber-500"
              >
                {allChapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    Cap. {ch.chapter_number}
                    {ch.title ? ` — ${ch.title}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Controles de Modo Página Única / Dupla, Capa, Direção, Zoom e Tela Cheia */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex rounded-xl border border-zinc-800 bg-zinc-900 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('single')
                    persistPrefs('single', coverSolo)
                  }}
                  title="Página Única (Atalho: D)"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    viewMode === 'single'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <File className="h-3.5 w-3.5" />
                  1 Pág
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setViewMode('double')
                    persistPrefs('double', coverSolo)
                  }}
                  title="Página Dupla lado a lado (Atalho: D)"
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    viewMode === 'double'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  2 Págs
                </button>
              </div>

              {viewMode === 'double' ? (
                <button
                  type="button"
                  onClick={toggleCoverSolo}
                  title="Isolar a página 1 (capa) para alinhar os pares internos 2-3, 4-5..."
                  className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    coverSolo
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Capa isolada
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setDirection((d) => (d === 'ltr' ? 'rtl' : 'ltr'))}
                title="Alternar sentido de leitura (HQ Esquerda→Direita / Mangá Direita→Esquerda)"
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 cursor-pointer"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
                {direction === 'rtl' ? 'D→E' : 'E→D'}
              </button>

              <div className="hidden items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-1.5 py-1 sm:flex">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(60, z - 15))}
                  className="rounded p-1 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                  title="Diminuir zoom"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(100)}
                  className="px-1.5 text-[11px] font-semibold text-zinc-300 cursor-pointer"
                  title="Resetar zoom"
                >
                  {zoom}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(200, z + 15))}
                  className="rounded p-1 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                  title="Aumentar zoom"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              {isAdmin ? (
                <Link
                  href={`/admin/capitulo/${chapter.id}`}
                  title="Editar, reordenar ou excluir páginas deste capítulo (Admin)"
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Editar Páginas</span>
                </Link>
              ) : null}

              <button
                type="button"
                onClick={toggleFullscreen}
                title="Tela Cheia (Atalho: F)"
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setHudVisible(false)}
                title="Ocultar barras (Atalho: H)"
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
              >
                <EyeOff className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>
      ) : (
        <button
          type="button"
          onClick={() => setHudVisible(true)}
          title="Mostrar controles (Atalho: H)"
          className="fixed right-4 top-4 z-40 rounded-full border border-zinc-700 bg-zinc-900/80 p-2.5 text-zinc-300 backdrop-blur-md transition hover:bg-zinc-800 hover:text-white cursor-pointer"
        >
          <Eye className="h-4 w-4" />
        </button>
      )}

      {/* Área Principal da Página Única ou Dupla */}
      <main className="relative flex flex-1 items-center justify-center overflow-x-auto px-2 py-3 sm:px-6">
        {pages.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-400">
            Este capítulo ainda não possui páginas disponíveis.
          </div>
        ) : (
          <div className="relative flex w-full max-w-[1600px] items-center justify-center">
            {/* Zonas clicáveis esquerda / direita para virar página como em uma revista */}
            <button
              type="button"
              aria-label="Lado esquerdo"
              onClick={() => (direction === 'rtl' ? goNext() : goPrev())}
              className="fixed inset-y-16 left-0 z-10 w-1/5 cursor-w-resize focus:outline-none"
            />
            <button
              type="button"
              aria-label="Lado direito"
              onClick={() => (direction === 'rtl' ? goPrev() : goNext())}
              className="fixed inset-y-16 right-0 z-10 w-1/5 cursor-e-resize focus:outline-none"
            />

            <div
              className={`flex items-center justify-center ${
                orderedSpreadPages.length === 2 ? 'gap-0.5 sm:gap-1' : ''
              }`}
              style={{
                transform: zoom !== 100 ? `scale(${zoom / 100})` : undefined,
                transformOrigin: 'top center',
              }}
            >
              {orderedSpreadPages.map((page, indexInSpread) => {
                const isLeftInDual = orderedSpreadPages.length === 2 && indexInSpread === 0
                const isRightInDual = orderedSpreadPages.length === 2 && indexInSpread === 1

                return (
                  <div
                    key={page.pageNumber}
                    className={`relative flex items-center justify-center bg-zinc-900/40 shadow-2xl ${
                      isLeftInDual ? 'justify-end' : isRightInDual ? 'justify-start' : ''
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={page.signedUrl}
                      alt={`Página ${page.pageNumber}`}
                      draggable={false}
                      className={`${
                        hudVisible ? 'max-h-[calc(100vh-8.5rem)]' : 'max-h-[calc(100vh-1.5rem)]'
                      } w-auto max-w-full object-contain`}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </main>

      {/* Barra Inferior com Scrubber e Navegação de Capítulos */}
      {hudVisible && pages.length > 0 ? (
        <footer className="sticky bottom-0 z-30 border-t border-zinc-800/80 bg-zinc-950/90 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <button
                type="button"
                onClick={goPrev}
                disabled={isAtFirstSpread && !prevChapter}
                className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
                {isAtFirstSpread && prevChapter ? 'Cap. Anterior' : 'Anterior'}
              </button>

              <span className="text-xs font-medium text-zinc-400 sm:hidden">{spreadLabel}</span>

              <button
                type="button"
                onClick={goNext}
                disabled={isAtLastSpread && !nextChapter}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-40 sm:hidden cursor-pointer"
              >
                {isAtLastSpread && nextChapter ? 'Próximo Cap.' : 'Próxima'}
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-1 items-center gap-3">
              <span className="text-xs tabular-nums text-zinc-500">1</span>
              <input
                type="range"
                min={1}
                max={pages.length}
                value={activeSpread[0]?.pageNumber ?? currentPage}
                onChange={(e) => setCurrentPage(Number(e.target.value))}
                style={{ direction: direction === 'rtl' ? 'rtl' : 'ltr' }}
                className="h-1.5 flex-1 cursor-pointer accent-amber-500"
              />
              <span className="text-xs tabular-nums text-zinc-500">{pages.length}</span>
            </div>

            <button
              type="button"
              onClick={goNext}
              disabled={isAtLastSpread && !nextChapter}
              className="hidden items-center gap-1 rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-40 sm:inline-flex cursor-pointer"
            >
              {isAtLastSpread && nextChapter
                ? `Próximo Cap. (${nextChapter.chapter_number})`
                : 'Próxima'}
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </footer>
      ) : null}
    </div>
  )
}


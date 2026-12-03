'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { uploadPresigned } from '@vercel/blob/client'
import {
  FileArchive,
  FolderOpen,
  Images,
  PlusCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Users,
  BookPlus,
  UploadCloud,
  Settings2,
  Trash2,
  Save,
  ExternalLink,
  Pencil,
  BookOpen,
} from 'lucide-react'
import {
  extractPagesFromArchive,
  extractPagesFromImageFiles,
  revokeExtractedPreviews,
  type ExtractedComicPage,
} from '@/lib/cbz'
import { getCoverUrl } from '@/lib/blob'
import {
  createDraftChapterAction,
  createSeriesAction,
  deleteChapterAction,
  deleteSeriesAction,
  finalizeChapterPagesAction,
  updateSeriesAction,
  updateUserRoleAction,
} from '@/app/admin/actions'
import type {
  Chapter,
  Profile,
  ReadingDirection,
  Series,
  SeriesStatus,
  UserRole,
} from '@/types/database'

interface AdminStudioProps {
  userId: string
  userRole: UserRole
  initialSeries: Series[]
  initialChapters: Chapter[]
  preselectedSeriesId?: string
  initialTab?: string
  profiles: Profile[]
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function AdminStudio({
  userId,
  userRole,
  initialSeries,
  initialChapters,
  preselectedSeriesId,
  initialTab,
  profiles,
}: AdminStudioProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'chapter' | 'series' | 'manage' | 'users'>(() => {
    if (initialTab === 'manage' && userRole === 'admin') return 'manage'
    if (initialTab === 'series') return 'series'
    if (initialTab === 'users' && userRole === 'admin') return 'users'
    return initialSeries.length === 0 ? 'series' : 'chapter'
  })

  const [seriesList, setSeriesList] = useState<Series[]>(initialSeries)
  const [chaptersList, setChaptersList] = useState<Chapter[]>(initialChapters)
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    preselectedSeriesId && initialSeries.some((s) => s.id === preselectedSeriesId)
      ? preselectedSeriesId
      : initialSeries[0]?.id ?? ''
  )

  // Gerenciar HQ state (Admin)
  const [manageSeriesId, setManageSeriesId] = useState<string>(
    preselectedSeriesId && initialSeries.some((s) => s.id === preselectedSeriesId)
      ? preselectedSeriesId
      : initialSeries[0]?.id ?? ''
  )
  const managedSeries = seriesList.find((s) => s.id === manageSeriesId) ?? null
  const managedChapters = chaptersList.filter((c) => c.series_id === manageSeriesId)

  const [editTitle, setEditTitle] = useState('')
  const [editSlug, setEditSlug] = useState('')
  const [editAuthor, setEditAuthor] = useState('')
  const [editArtist, setEditArtist] = useState('')
  const [editStatus, setEditStatus] = useState<SeriesStatus>('ongoing')
  const [editDirection, setEditDirection] = useState<ReadingDirection>('ltr')
  const [editIsPublished, setEditIsPublished] = useState(true)
  const [editGenresText, setEditGenresText] = useState('')
  const [editSynopsis, setEditSynopsis] = useState('')
  const [editCoverFile, setEditCoverFile] = useState<File | null>(null)
  const [removeCurrentCover, setRemoveCurrentCover] = useState(false)
  const [manageSaving, setManageSaving] = useState(false)
  const [deletingSeries, setDeletingSeries] = useState(false)
  const [confirmDeleteSeries, setConfirmDeleteSeries] = useState(false)
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null)
  const [deletingChapterId, setDeletingChapterId] = useState<string | null>(null)
  const [manageFeedback, setManageFeedback] = useState<{
    type: 'ok' | 'err'
    text: string
  } | null>(null)

  useEffect(() => {
    setSeriesList(initialSeries)
  }, [initialSeries])

  useEffect(() => {
    setChaptersList(initialChapters)
  }, [initialChapters])

  useEffect(() => {
    if (!managedSeries) return
    setEditTitle(managedSeries.title)
    setEditSlug(managedSeries.slug)
    setEditAuthor(managedSeries.author ?? '')
    setEditArtist(managedSeries.artist ?? '')
    setEditStatus(managedSeries.status)
    setEditDirection(managedSeries.reading_direction)
    setEditIsPublished(managedSeries.is_published)
    setEditGenresText((managedSeries.genres ?? []).join(', '))
    setEditSynopsis(managedSeries.synopsis ?? '')
    setEditCoverFile(null)
    setRemoveCurrentCover(false)
    setConfirmDeleteSeries(false)
    setConfirmDeleteChapterId(null)
  }, [managedSeries])

  // Nova Série state
  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [author, setAuthor] = useState('')
  const [artist, setArtist] = useState('')
  const [status, setStatus] = useState<SeriesStatus>('ongoing')
  const [readingDirection, setReadingDirection] = useState<ReadingDirection>('ltr')
  const [genresText, setGenresText] = useState('')
  const [synopsis, setSynopsis] = useState('')
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [seriesSaving, setSeriesSaving] = useState(false)
  const [seriesFeedback, setSeriesFeedback] = useState<{
    type: 'ok' | 'err'
    text: string
  } | null>(null)

  // Novo Capítulo state
  const [chapterNumber, setChapterNumber] = useState('1')
  const [chapterTitle, setChapterTitle] = useState('')
  const [extractedPages, setExtractedPages] = useState<ExtractedComicPage[]>([])
  const [extracting, setExtracting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadStep, setUploadStep] = useState('')
  const [uploadedCount, setUploadedCount] = useState(0)
  const [publishedChapterId, setPublishedChapterId] = useState<string | null>(null)
  const [chapterError, setChapterError] = useState<string | null>(null)

  const pagesRef = useRef<ExtractedComicPage[]>([])
  pagesRef.current = extractedPages

  useEffect(() => {
    return () => {
      revokeExtractedPreviews(pagesRef.current)
    }
  }, [])

  // Usuários state
  const [isRolePending, startRoleTransition] = useTransition()
  const [roleMessage, setRoleMessage] = useState<string | null>(null)

  async function handleCreateSeries(e: React.FormEvent) {
    e.preventDefault()
    setSeriesFeedback(null)

    const finalSlug = slugify(slug || title)
    if (!title.trim() || !finalSlug) {
      setSeriesFeedback({ type: 'err', text: 'Informe um título válido para a série.' })
      return
    }

    setSeriesSaving(true)
    try {
      let coverPath: string | null = null

      if (coverFile) {
        const ext = coverFile.name.split('.').pop()?.toLowerCase() || 'jpg'
        const blobPathname = `covers/${finalSlug}/cover-${Date.now()}.${ext}`
        const uploaded = await uploadPresigned(blobPathname, coverFile, {
          access: 'private',
          handleUploadUrl: '/api/blob/upload',
          contentType: coverFile.type || 'image/jpeg',
        })
        coverPath = uploaded.pathname
      }

      const genres = genresText
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)

      const res = await createSeriesAction({
        slug: finalSlug,
        title: title.trim(),
        synopsis: synopsis.trim(),
        author: author.trim(),
        artist: artist.trim(),
        status,
        readingDirection,
        genres,
        coverPath,
      })

      if (res.error || !res.series) {
        throw new Error(res.error ?? 'Erro ao salvar série.')
      }

      const typedSeries = res.series
      setSeriesList((prev) => [typedSeries, ...prev])
      setSelectedSeriesId(typedSeries.id)
      setManageSeriesId(typedSeries.id)
      setTitle('')
      setSlug('')
      setAuthor('')
      setArtist('')
      setGenresText('')
      setSynopsis('')
      setCoverFile(null)

      setSeriesFeedback({
        type: 'ok',
        text: `Série "${typedSeries.title}" criada! Agora você já pode enviar capítulos para ela.`,
      })
      setActiveTab('chapter')
      router.refresh()
    } catch (err) {
      setSeriesFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro inesperado ao criar série.',
      })
    } finally {
      setSeriesSaving(false)
    }
  }

  async function handleArchiveSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setChapterError(null)
    setPublishedChapterId(null)
    setExtracting(true)

    try {
      revokeExtractedPreviews(extractedPages)
      const pages = await extractPagesFromArchive(file)
      if (pages.length === 0) {
        setExtractedPages([])
        setChapterError(
          'Nenhuma imagem JPG, PNG ou WebP encontrada dentro desse arquivo .CBZ/.ZIP.'
        )
      } else {
        setExtractedPages(pages)
      }
    } catch (err) {
      setExtractedPages([])
      setChapterError(
        err instanceof Error
          ? `Não foi possível ler o arquivo CBZ/ZIP: ${err.message}`
          : 'Arquivo CBZ/ZIP inválido ou corrompido.'
      )
    } finally {
      setExtracting(false)
      e.target.value = ''
    }
  }

  async function handleImagesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return
    setChapterError(null)
    setPublishedChapterId(null)
    setExtracting(true)

    try {
      revokeExtractedPreviews(extractedPages)
      const pages = await extractPagesFromImageFiles(Array.from(fileList))
      if (pages.length === 0) {
        setExtractedPages([])
        setChapterError('Nenhuma imagem válida (JPG, PNG ou WebP) encontrada na seleção.')
      } else {
        setExtractedPages(pages)
      }
    } catch (err) {
      setExtractedPages([])
      setChapterError(err instanceof Error ? err.message : 'Erro ao carregar imagens.')
    } finally {
      setExtracting(false)
      e.target.value = ''
    }
  }

  async function handlePublishChapter(e: React.FormEvent) {
    e.preventDefault()
    setChapterError(null)
    setPublishedChapterId(null)

    const parsedNumber = Number(chapterNumber)
    if (!selectedSeriesId) {
      setChapterError('Selecione ou crie uma série primeiro.')
      return
    }
    if (!Number.isFinite(parsedNumber) || parsedNumber < 0) {
      setChapterError('Informe um número de capítulo válido (ex.: 1, 2, 2.5).')
      return
    }
    if (extractedPages.length === 0) {
      setChapterError('Carregue um arquivo .CBZ/.ZIP ou selecione as imagens do capítulo.')
      return
    }

    setUploading(true)
    setUploadedCount(0)
    setUploadStep('Criando registro do capítulo no Neon...')

    try {
      const draftRes = await createDraftChapterAction({
        seriesId: selectedSeriesId,
        chapterNumber: parsedNumber,
        title: chapterTitle.trim(),
        pageCount: extractedPages.length,
      })

      if (draftRes.error || !draftRes.chapterId) {
        throw new Error(draftRes.error ?? 'Erro ao criar capítulo.')
      }

      const chapterId = draftRes.chapterId
      const total = extractedPages.length
      setUploadStep(`Enviando páginas para o Vercel Blob (0/${total})...`)

      const pageRecords: {
        pageNumber: number
        imagePath: string
        width: number | null
        height: number | null
      }[] = new Array(total)

      let nextIndex = 0
      let finished = 0
      const concurrency = 4

      async function worker() {
        while (nextIndex < total) {
          const idx = nextIndex++
          const page = extractedPages[idx]
          const padded = String(page.pageNumber).padStart(4, '0')
          const blobPathname = `pages/${selectedSeriesId}/${chapterId}/${padded}.${page.extension}`

          const uploaded = await uploadPresigned(blobPathname, page.blob, {
            access: 'private',
            handleUploadUrl: '/api/blob/upload',
            contentType: page.mimeType,
          })

          pageRecords[idx] = {
            pageNumber: page.pageNumber,
            imagePath: uploaded.pathname,
            width: page.width,
            height: page.height,
          }

          finished += 1
          setUploadedCount(finished)
          setUploadStep(`Enviando páginas para o Vercel Blob (${finished}/${total})...`)
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(concurrency, total) }, () => worker())
      )

      setUploadStep('Salvando índice de páginas no banco Neon...')
      const targetSeries = seriesList.find((s) => s.id === selectedSeriesId)
      const finalizeRes = await finalizeChapterPagesAction({
        chapterId,
        seriesSlug: targetSeries?.slug,
        pages: pageRecords,
      })

      if (finalizeRes.error) {
        throw new Error(finalizeRes.error)
      }

      revokeExtractedPreviews(extractedPages)
      setExtractedPages([])
      setChaptersList((prev) =>
        [
          ...prev,
          {
            id: chapterId,
            series_id: selectedSeriesId,
            chapter_number: parsedNumber,
            title: chapterTitle.trim(),
            page_count: total,
            created_by: userId,
            created_at: new Date().toISOString(),
          },
        ].sort((a, b) => a.chapter_number - b.chapter_number)
      )
      setChapterNumber(String(Math.floor(parsedNumber) + 1))
      setChapterTitle('')
      setPublishedChapterId(chapterId)
      router.refresh()
    } catch (err) {
      setChapterError(err instanceof Error ? err.message : 'Erro durante o upload do capítulo.')
    } finally {
      setUploading(false)
      setUploadStep('')
    }
  }

  function handleRoleChange(targetId: string, role: UserRole) {
    setRoleMessage(null)
    startRoleTransition(async () => {
      const res = await updateUserRoleAction(targetId, role)
      if (res.error) {
        setRoleMessage(`Erro: ${res.error}`)
      } else {
        setRoleMessage('Permissão atualizada com sucesso!')
        router.refresh()
      }
    })
  }

  async function handleUpdateSeries(e: React.FormEvent) {
    e.preventDefault()
    if (!managedSeries) return
    setManageFeedback(null)

    const finalSlug = slugify(editSlug || editTitle)
    if (!editTitle.trim() || !finalSlug) {
      setManageFeedback({ type: 'err', text: 'Informe um título e slug válidos.' })
      return
    }

    setManageSaving(true)
    try {
      let nextCoverPath: string | null | undefined = undefined

      if (editCoverFile) {
        const ext = editCoverFile.name.split('.').pop()?.toLowerCase() || 'jpg'
        const blobPathname = `covers/${finalSlug}/cover-${Date.now()}.${ext}`
        const uploaded = await uploadPresigned(blobPathname, editCoverFile, {
          access: 'private',
          handleUploadUrl: '/api/blob/upload',
          contentType: editCoverFile.type || 'image/jpeg',
        })
        nextCoverPath = uploaded.pathname
      } else if (removeCurrentCover) {
        nextCoverPath = null
      }

      const genres = editGenresText
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)

      const res = await updateSeriesAction({
        seriesId: managedSeries.id,
        slug: finalSlug,
        title: editTitle.trim(),
        synopsis: editSynopsis.trim(),
        author: editAuthor.trim(),
        artist: editArtist.trim(),
        status: editStatus,
        readingDirection: editDirection,
        genres,
        coverPath: nextCoverPath,
        isPublished: editIsPublished,
      })

      if (res.error || !res.series) {
        throw new Error(res.error ?? 'Erro ao salvar alterações da HQ.')
      }

      const updatedSeries = res.series
      setSeriesList((prev) =>
        prev.map((s) => (s.id === updatedSeries.id ? updatedSeries : s))
      )
      setEditCoverFile(null)
      setRemoveCurrentCover(false)
      setManageFeedback({
        type: 'ok',
        text: `HQ "${updatedSeries.title}" atualizada com sucesso!`,
      })
      router.refresh()
    } catch (err) {
      setManageFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar HQ.',
      })
    } finally {
      setManageSaving(false)
    }
  }

  async function handleDeleteSeries() {
    if (!managedSeries) return
    setDeletingSeries(true)
    setManageFeedback(null)

    try {
      const deletedTitle = managedSeries.title
      const deletedId = managedSeries.id
      const res = await deleteSeriesAction(deletedId)
      if (res.error) {
        throw new Error(res.error)
      }

      const remaining = seriesList.filter((s) => s.id !== deletedId)
      setSeriesList(remaining)
      setChaptersList((prev) => prev.filter((c) => c.series_id !== deletedId))
      setManageSeriesId(remaining[0]?.id ?? '')
      if (selectedSeriesId === deletedId) {
        setSelectedSeriesId(remaining[0]?.id ?? '')
      }
      setConfirmDeleteSeries(false)
      setManageFeedback({
        type: 'ok',
        text: `A HQ "${deletedTitle}" e todos os seus capítulos/páginas foram excluídos permanentemente.`,
      })
      router.refresh()
    } catch (err) {
      setManageFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao excluir HQ.',
      })
    } finally {
      setDeletingSeries(false)
    }
  }

  async function handleDeleteChapterFromManage(chapterId: string) {
    setDeletingChapterId(chapterId)
    setManageFeedback(null)

    try {
      const res = await deleteChapterAction(chapterId)
      if (res.error) {
        throw new Error(res.error)
      }

      setChaptersList((prev) => prev.filter((c) => c.id !== chapterId))
      setConfirmDeleteChapterId(null)
      setManageFeedback({
        type: 'ok',
        text: 'Capítulo e páginas excluídos com sucesso!',
      })
      router.refresh()
    } catch (err) {
      setManageFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao excluir capítulo.',
      })
    } finally {
      setDeletingChapterId(null)
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2 border-b border-zinc-800 pb-4">
        <button
          type="button"
          onClick={() => setActiveTab('chapter')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'chapter'
              ? 'bg-amber-500 text-zinc-950'
              : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          <UploadCloud className="h-4 w-4" />
          Enviar Capítulo (.CBZ / Imagens)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('series')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'series'
              ? 'bg-amber-500 text-zinc-950'
              : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
          }`}
        >
          <BookPlus className="h-4 w-4" />
          Nova Série de HQ
        </button>

        {userRole === 'admin' ? (
          <button
            type="button"
            onClick={() => setActiveTab('manage')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
              activeTab === 'manage'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Settings2 className="h-4 w-4" />
            Gerenciar HQs & Páginas ({seriesList.length})
          </button>
        ) : null}

        {userRole === 'admin' ? (
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
              activeTab === 'users'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Users className="h-4 w-4" />
            Usuários ({profiles.length})
          </button>
        ) : null}
      </div>

      {/* ABA 1: Enviar Capítulo */}
      {activeTab === 'chapter' ? (
        <form
          onSubmit={handlePublishChapter}
          className="space-y-6 rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 sm:p-8"
        >
          <div>
            <h2 className="text-xl font-bold text-white">Publicar Novo Capítulo / Edição</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Envie um arquivo <code>.cbz</code> / <code>.zip</code> ou selecione uma pasta de imagens (JPG, PNG, WebP). As páginas são enviadas direto ao Vercel Blob!
            </p>
          </div>

          {seriesList.length === 0 ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
              Você ainda não cadastrou nenhuma série.{' '}
              <button
                type="button"
                onClick={() => setActiveTab('series')}
                className="font-bold underline cursor-pointer"
              >
                Clique aqui para criar a primeira série →
              </button>
            </div>
          ) : null}

          {chapterError ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{chapterError}</span>
            </div>
          ) : null}

          {publishedChapterId ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                <span>Capítulo publicado com sucesso!</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {userRole === 'admin' ? (
                  <Link
                    href={`/admin/capitulo/${publishedChapterId}`}
                    className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/60"
                  >
                    Editar Páginas
                  </Link>
                ) : null}
                <Link
                  href={`/ler/${publishedChapterId}`}
                  className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  Abrir no Leitor →
                </Link>
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Série</label>
              <select
                value={selectedSeriesId}
                onChange={(e) => setSelectedSeriesId(e.target.value)}
                required
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              >
                {seriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                Número do Capítulo
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                required
                value={chapterNumber}
                onChange={(e) => setChapterNumber(e.target.value)}
                placeholder="Ex.: 1"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                Título (opcional)
              </label>
              <input
                type="text"
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                placeholder="Ex.: O Início da Jornada"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950/70 p-6 text-center transition hover:border-amber-500 hover:bg-zinc-900">
              <FileArchive className="h-8 w-8 text-amber-400" />
              <span className="text-sm font-semibold text-zinc-100">Selecionar .CBZ ou .ZIP</span>
              <span className="text-xs text-zinc-500">Extrai páginas automaticamente</span>
              <input
                type="file"
                accept=".cbz,.zip,application/zip,application/x-cbz"
                onChange={handleArchiveSelected}
                disabled={extracting || uploading}
                className="hidden"
              />
            </label>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950/70 p-6 text-center transition hover:border-amber-500 hover:bg-zinc-900">
              <Images className="h-8 w-8 text-sky-400" />
              <span className="text-sm font-semibold text-zinc-100">Selecionar Imagens</span>
              <span className="text-xs text-zinc-500">JPG, PNG ou WebP múltiplos</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleImagesSelected}
                disabled={extracting || uploading}
                className="hidden"
              />
            </label>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950/70 p-6 text-center transition hover:border-amber-500 hover:bg-zinc-900">
              <FolderOpen className="h-8 w-8 text-emerald-400" />
              <span className="text-sm font-semibold text-zinc-100">Selecionar Pasta Inteira</span>
              <span className="text-xs text-zinc-500">Importa pasta com páginas ordenadas</span>
              <input
                type="file"
                webkitdirectory=""
                multiple
                onChange={handleImagesSelected}
                disabled={extracting || uploading}
                className="hidden"
              />
            </label>
          </div>

          {extracting ? (
            <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-sm text-zinc-300">
              <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
              Descompactando e ordenando páginas...
            </div>
          ) : null}

          {extractedPages.length > 0 ? (
            <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950/80 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-zinc-200">
                  {extractedPages.length} páginas prontas para envio
                </span>
                <button
                  type="button"
                  onClick={() => {
                    revokeExtractedPreviews(extractedPages)
                    setExtractedPages([])
                  }}
                  disabled={uploading}
                  className="text-xs text-zinc-400 hover:text-red-400 cursor-pointer"
                >
                  Limpar seleção
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {extractedPages.slice(0, 6).map((p) => (
                  <div
                    key={p.pageNumber}
                    className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900"
                  >
                    <div className="aspect-[2/3] w-full">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.previewUrl}
                        alt={`Página ${p.pageNumber}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="truncate px-2 py-1 text-center text-[11px] text-zinc-400">
                      Pág. {p.pageNumber}
                    </div>
                  </div>
                ))}
              </div>
              {extractedPages.length > 6 ? (
                <p className="text-xs text-zinc-500">
                  + {extractedPages.length - 6} páginas adicionais na sequência.
                </p>
              ) : null}
            </div>
          ) : null}

          {uploading ? (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-amber-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {uploadStep}
                </span>
                <span>
                  {extractedPages.length > 0
                    ? `${Math.round((uploadedCount / extractedPages.length) * 100)}%`
                    : ''}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-amber-500 transition-all duration-200"
                  style={{
                    width: `${
                      extractedPages.length > 0
                        ? Math.round((uploadedCount / extractedPages.length) * 100)
                        : 10
                    }%`,
                  }}
                />
              </div>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={uploading || extracting || extractedPages.length === 0 || !selectedSeriesId}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <PlusCircle className="h-4 w-4" />
            Publicar Capítulo ({extractedPages.length} páginas)
          </button>
        </form>
      ) : null}

      {/* ABA 2: Nova Série */}
      {activeTab === 'series' ? (
        <form
          onSubmit={handleCreateSeries}
          className="space-y-5 rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 sm:p-8"
        >
          <div>
            <h2 className="text-xl font-bold text-white">Cadastrar Nova Série de HQ / Mangá</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Preencha as informações da obra e envie a imagem de capa para aparecer no catálogo.
            </p>
          </div>

          {seriesFeedback ? (
            <div
              className={`rounded-xl border p-4 text-sm ${
                seriesFeedback.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {seriesFeedback.text}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Título da HQ *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  if (!slug) setSlug(slugify(e.target.value))
                }}
                placeholder="Ex.: Batman: Ano Um"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                Slug da URL *
              </label>
              <input
                type="text"
                required
                value={slug || slugify(title)}
                onChange={(e) => setSlug(slugify(e.target.value))}
                placeholder="batman-ano-um"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Autor / Roteiro</label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Ex.: Frank Miller"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Artista</label>
              <input
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Ex.: David Mazzucchelli"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SeriesStatus)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              >
                <option value="ongoing">Em lançamento</option>
                <option value="completed">Completo</option>
                <option value="hiatus">Em hiato</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                Sentido Padrão de Leitura
              </label>
              <select
                value={readingDirection}
                onChange={(e) => setReadingDirection(e.target.value as ReadingDirection)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              >
                <option value="ltr">Ocidental (Esquerda → Direita)</option>
                <option value="rtl">Mangá Oriental (Direita → Esquerda)</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                Gêneros (separados por vírgula)
              </label>
              <input
                type="text"
                value={genresText}
                onChange={(e) => setGenresText(e.target.value)}
                placeholder="Ação, Investigação, Super-herói"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-300">
                Imagem de Capa (JPG, PNG, WebP)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-500 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-zinc-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-zinc-300">Sinopse</label>
            <textarea
              rows={4}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder="Descreva a história da HQ..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
            />
          </div>

          <button
            type="submit"
            disabled={seriesSaving}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            {seriesSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookPlus className="h-4 w-4" />}
            Criar Série
          </button>
        </form>
      ) : null}

      {/* ABA 3: Gerenciar HQs, Capítulos e Páginas (Admin) */}
      {activeTab === 'manage' && userRole === 'admin' ? (
        <div className="space-y-6">
          {manageFeedback ? (
            <div
              className={`flex items-start gap-2.5 rounded-2xl border p-4 text-sm ${
                manageFeedback.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {manageFeedback.type === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              )}
              <span>{manageFeedback.text}</span>
            </div>
          ) : null}

          {seriesList.length === 0 ? (
            <div className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400">
              Nenhuma HQ cadastrada ainda.
            </div>
          ) : (
            <>
              {/* Seleção da HQ + Ações Rápidas / Exclusão */}
              <div className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
                  <div className="flex-1 min-w-[240px]">
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Selecionar HQ para Gerenciar
                    </label>
                    <select
                      value={manageSeriesId}
                      onChange={(e) => {
                        setManageSeriesId(e.target.value)
                        setManageFeedback(null)
                      }}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm font-semibold text-white outline-none focus:border-amber-500"
                    >
                      {seriesList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} {!s.is_published ? '(Oculta)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {managedSeries ? (
                    <div className="flex flex-wrap items-center gap-2.5 pt-4 sm:pt-5">
                      <Link
                        href={`/hq/${managedSeries.slug}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-xs font-semibold text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-300"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Ver Página da HQ
                      </Link>

                      {!confirmDeleteSeries ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSeries(true)}
                          disabled={deletingSeries || manageSaving}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir HQ Inteira
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-500/50 bg-red-950/70 px-3.5 py-2">
                          <span className="text-xs font-semibold text-red-200">
                            Apagar &ldquo;{managedSeries.title}&rdquo; ({managedChapters.length}{' '}
                            {managedChapters.length === 1 ? 'capítulo' : 'capítulos'})?
                          </span>
                          <button
                            type="button"
                            onClick={handleDeleteSeries}
                            disabled={deletingSeries}
                            className="rounded-lg bg-red-500 px-3 py-1 text-xs font-bold text-white hover:bg-red-400 disabled:opacity-50 cursor-pointer"
                          >
                            {deletingSeries ? 'Excluindo...' : 'Sim, Excluir Tudo'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSeries(false)}
                            disabled={deletingSeries}
                            className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-700 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Formulário de Edição de Metadados e Capa da HQ */}
                {managedSeries ? (
                  <form onSubmit={handleUpdateSeries} className="space-y-5">
                    <div className="flex flex-col gap-6 sm:flex-row">
                      <div className="mx-auto w-32 shrink-0 sm:mx-0">
                        <div className="aspect-[2/3] w-full overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
                          {getCoverUrl(managedSeries.cover_path) && !removeCurrentCover ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={getCoverUrl(managedSeries.cover_path)!}
                              alt={managedSeries.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <BookOpen className="h-8 w-8 text-zinc-700" />
                            </div>
                          )}
                        </div>
                        {managedSeries.cover_path ? (
                          <label className="mt-2 flex cursor-pointer items-center justify-center gap-1.5 text-xs text-zinc-400 hover:text-red-300">
                            <input
                              type="checkbox"
                              checked={removeCurrentCover}
                              onChange={(e) => setRemoveCurrentCover(e.target.checked)}
                              className="rounded accent-red-500"
                            />
                            Remover capa
                          </label>
                        ) : null}
                      </div>

                      <div className="flex-1 grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                            Título da HQ *
                          </label>
                          <input
                            type="text"
                            required
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                            Slug da URL *
                          </label>
                          <input
                            type="text"
                            required
                            value={editSlug}
                            onChange={(e) => setEditSlug(slugify(e.target.value))}
                            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                            Autor / Roteiro
                          </label>
                          <input
                            type="text"
                            value={editAuthor}
                            onChange={(e) => setEditAuthor(e.target.value)}
                            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                            Artista
                          </label>
                          <input
                            type="text"
                            value={editArtist}
                            onChange={(e) => setEditArtist(e.target.value)}
                            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                            Status
                          </label>
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as SeriesStatus)}
                            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                          >
                            <option value="ongoing">Em lançamento</option>
                            <option value="completed">Completo</option>
                            <option value="hiatus">Em hiato</option>
                          </select>
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                            Sentido de Leitura
                          </label>
                          <select
                            value={editDirection}
                            onChange={(e) => setEditDirection(e.target.value as ReadingDirection)}
                            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                          >
                            <option value="ltr">Ocidental (Esquerda → Direita)</option>
                            <option value="rtl">Mangá Oriental (Direita → Esquerda)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                          Gêneros (vírgula)
                        </label>
                        <input
                          type="text"
                          value={editGenresText}
                          onChange={(e) => setEditGenresText(e.target.value)}
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                          Visibilidade no Catálogo
                        </label>
                        <select
                          value={editIsPublished ? 'published' : 'hidden'}
                          onChange={(e) => setEditIsPublished(e.target.value === 'published')}
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                        >
                          <option value="published">Publicada (visível)</option>
                          <option value="hidden">Oculta (rascunho admin)</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                          Substituir Capa (opcional)
                        </label>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            setEditCoverFile(e.target.files?.[0] ?? null)
                            if (e.target.files?.[0]) setRemoveCurrentCover(false)
                          }}
                          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-300 file:mr-2 file:rounded-lg file:border-0 file:bg-amber-500 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-zinc-950"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                        Sinopse
                      </label>
                      <textarea
                        rows={3}
                        value={editSynopsis}
                        onChange={(e) => setEditSynopsis(e.target.value)}
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={manageSaving}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                    >
                      {manageSaving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Salvar Dados da HQ
                    </button>
                  </form>
                ) : null}
              </div>

              {/* Lista de Capítulos e Editor de Páginas da HQ */}
              {managedSeries ? (
                <div className="space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 sm:p-8">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-white">
                        Capítulos e Páginas de &ldquo;{managedSeries.title}&rdquo; (
                        {managedChapters.length})
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        Clique em <strong>Editar / Reordenar Páginas</strong> para excluir páginas, trocar a ordem, substituir imagens ou adicionar novas páginas.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSeriesId(managedSeries.id)
                        setActiveTab('chapter')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 cursor-pointer"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Novo Capítulo nesta HQ
                    </button>
                  </div>

                  {managedChapters.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/40 p-8 text-center text-sm text-zinc-400">
                      Esta HQ ainda não possui capítulos publicados.
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-950/60">
                      {managedChapters.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="rounded-lg bg-zinc-800 px-2.5 py-0.5 text-xs font-bold text-amber-400">
                                #{ch.chapter_number}
                              </span>
                              <span className="truncate text-sm font-semibold text-zinc-100">
                                {ch.title || `Capítulo ${ch.chapter_number}`}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-zinc-500">
                              {ch.page_count} {ch.page_count === 1 ? 'página' : 'páginas'} •{' '}
                              {new Date(ch.created_at).toLocaleDateString('pt-BR')}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/admin/capitulo/${ch.id}`}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-amber-400"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Editar / Reordenar Páginas
                            </Link>

                            <Link
                              href={`/ler/${ch.id}`}
                              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                            >
                              Ler
                            </Link>

                            {confirmDeleteChapterId !== ch.id ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteChapterId(ch.id)}
                                disabled={deletingChapterId === ch.id}
                                className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Excluir
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-950/70 px-2.5 py-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteChapterFromManage(ch.id)}
                                  disabled={deletingChapterId === ch.id}
                                  className="rounded bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-red-400 cursor-pointer"
                                >
                                  {deletingChapterId === ch.id ? '...' : 'Confirmar'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteChapterId(null)}
                                  disabled={deletingChapterId === ch.id}
                                  className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* ABA 4: Gerenciar Usuários (Admin) */}
      {activeTab === 'users' && userRole === 'admin' ? (
        <div className="space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 sm:p-8">
          <div>
            <h2 className="text-xl font-bold text-white">Permissões de Usuários</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Promova membros para <code>uploader</code> (podem enviar séries e capítulos) ou{' '}
              <code>admin</code>.
            </p>
          </div>

          {roleMessage ? (
            <div className="rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-xs text-amber-300">
              {roleMessage}
            </div>
          ) : null}

          <div className="divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-950/60">
            {profiles.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
              >
                <div>
                  <p className="font-semibold text-zinc-100">
                    {p.display_name || p.email}{' '}
                    {p.id === userId ? (
                      <span className="text-xs text-amber-400">(você)</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {p.email} • Desde {new Date(p.created_at).toLocaleDateString('pt-BR')}
                  </p>
                </div>

                <select
                  value={p.role}
                  disabled={isRolePending || p.id === userId}
                  onChange={(e) => handleRoleChange(p.id, e.target.value as UserRole)}
                  className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 outline-none focus:border-amber-500 disabled:opacity-50"
                >
                  <option value="reader">Leitor (reader)</option>
                  <option value="uploader">Publicador (uploader)</option>
                  <option value="admin">Administrador (admin)</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

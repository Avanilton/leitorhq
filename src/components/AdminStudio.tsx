'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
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
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  extractPagesFromArchive,
  extractPagesFromImageFiles,
  revokeExtractedPreviews,
  type ExtractedComicPage,
} from '@/lib/cbz'
import { revalidateAfterPublishAction, updateUserRoleAction } from '@/app/admin/actions'
import type { Profile, ReadingDirection, Series, SeriesStatus, UserRole } from '@/types/database'

interface AdminStudioProps {
  userId: string
  userRole: UserRole
  initialSeries: Series[]
  preselectedSeriesId?: string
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
  preselectedSeriesId,
  profiles,
}: AdminStudioProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'chapter' | 'series' | 'users'>(
    initialSeries.length === 0 ? 'series' : 'chapter'
  )

  const [seriesList, setSeriesList] = useState<Series[]>(initialSeries)
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    preselectedSeriesId && initialSeries.some((s) => s.id === preselectedSeriesId)
      ? preselectedSeriesId
      : initialSeries[0]?.id ?? ''
  )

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
      const supabase = createClient()
      let coverPath: string | null = null

      if (coverFile) {
        const ext = coverFile.name.split('.').pop()?.toLowerCase() || 'jpg'
        coverPath = `${finalSlug}/cover-${Date.now()}.${ext}`
        const { error: uploadErr } = await supabase.storage
          .from('covers')
          .upload(coverPath, coverFile, {
            cacheControl: '3600',
            upsert: true,
            contentType: coverFile.type || 'image/jpeg',
          })

        if (uploadErr) {
          throw new Error(`Falha ao enviar capa: ${uploadErr.message}`)
        }
      }

      const genres = genresText
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)

      const { data: created, error: insertErr } = await supabase
        .from('series')
        .insert({
          slug: finalSlug,
          title: title.trim(),
          synopsis: synopsis.trim(),
          author: author.trim(),
          artist: artist.trim(),
          status,
          reading_direction: readingDirection,
          genres,
          cover_path: coverPath,
          is_published: true,
          created_by: userId,
        })
        .select('*')
        .single()

      if (insertErr || !created) {
        throw new Error(insertErr?.message ?? 'Erro ao salvar série.')
      }

      const typedSeries = created as Series
      setSeriesList((prev) => [typedSeries, ...prev])
      setSelectedSeriesId(typedSeries.id)
      setTitle('')
      setSlug('')
      setAuthor('')
      setArtist('')
      setGenresText('')
      setSynopsis('')
      setCoverFile(null)

      await revalidateAfterPublishAction(typedSeries.slug)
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
    setUploadStep('Criando registro do capítulo...')

    const supabase = createClient()

    try {
      const { data: chapterRow, error: chErr } = await supabase
        .from('chapters')
        .insert({
          series_id: selectedSeriesId,
          chapter_number: parsedNumber,
          title: chapterTitle.trim(),
          page_count: extractedPages.length,
          created_by: userId,
        })
        .select('*')
        .single()

      if (chErr || !chapterRow) {
        throw new Error(
          chErr?.message.includes('duplicate key')
            ? `O capítulo ${parsedNumber} já existe nesta série.`
            : chErr?.message ?? 'Erro ao criar capítulo.'
        )
      }

      const chapterId = chapterRow.id as string
      const total = extractedPages.length
      setUploadStep(`Enviando páginas para a nuvem (0/${total})...`)

      const pageRecords: {
        chapter_id: string
        page_number: number
        image_path: string
        width: number | null
        height: number | null
      }[] = new Array(total)

      // Upload concorrente em lotes de 4 páginas por vez
      let nextIndex = 0
      let finished = 0
      const concurrency = 4

      async function worker() {
        while (nextIndex < total) {
          const idx = nextIndex++
          const page = extractedPages[idx]
          const padded = String(page.pageNumber).padStart(4, '0')
          const storagePath = `${selectedSeriesId}/${chapterId}/${padded}.${page.extension}`

          const { error: storageErr } = await supabase.storage
            .from('pages')
            .upload(storagePath, page.blob, {
              cacheControl: '31536000',
              upsert: true,
              contentType: page.mimeType,
            })

          if (storageErr) {
            throw new Error(`Falha na página ${page.pageNumber}: ${storageErr.message}`)
          }

          pageRecords[idx] = {
            chapter_id: chapterId,
            page_number: page.pageNumber,
            image_path: storagePath,
            width: page.width,
            height: page.height,
          }

          finished += 1
          setUploadedCount(finished)
          setUploadStep(`Enviando páginas para a nuvem (${finished}/${total})...`)
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(concurrency, total) }, () => worker())
      )

      setUploadStep('Salvando índice de páginas no banco de dados...')
      const { error: pagesErr } = await supabase.from('chapter_pages').insert(pageRecords)
      if (pagesErr) {
        throw new Error(`Erro ao registrar páginas: ${pagesErr.message}`)
      }

      const targetSeries = seriesList.find((s) => s.id === selectedSeriesId)
      await revalidateAfterPublishAction(targetSeries?.slug)

      revokeExtractedPreviews(extractedPages)
      setExtractedPages([])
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

  return (
    <div className="space-y-8">
      {/* Navegação por abas */}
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
              Envie um arquivo <code>.cbz</code> / <code>.zip</code> ou selecione uma pasta de imagens (JPG, PNG, WebP). As páginas são ordenadas automaticamente!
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
              <Link
                href={`/ler/${publishedChapterId}`}
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Abrir no Leitor →
              </Link>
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

          {/* Seletores de arquivo CBZ / Imagens / Pasta */}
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

      {/* ABA 3: Gerenciar Usuários (Admin) */}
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
                    {p.display_name || 'Sem nome'}{' '}
                    {p.id === userId ? (
                      <span className="text-xs text-amber-400">(você)</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-zinc-500">
                    Desde {new Date(p.created_at).toLocaleDateString('pt-BR')}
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

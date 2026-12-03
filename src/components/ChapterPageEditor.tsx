'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { uploadPresigned } from '@vercel/blob/client'
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileArchive,
  GripVertical,
  ImagePlus,
  Loader2,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import {
  extractPagesFromArchive,
  extractPagesFromImageFiles,
} from '@/lib/cbz'
import {
  deleteChapterAction,
  saveChapterPagesChangesAction,
} from '@/app/admin/actions'
import type { Chapter, Series } from '@/types/database'

export interface EditableChapterPageItem {
  clientKey: string
  dbId?: string
  originalPageNumber: number | null
  imagePath: string
  previewUrl: string
  width: number | null
  height: number | null
  localBlob?: Blob
  localMimeType?: 'image/jpeg' | 'image/png' | 'image/webp'
  localExtension?: 'jpg' | 'png' | 'webp'
  status: 'existing' | 'replaced' | 'new'
}

interface ChapterPageEditorProps {
  series: Series
  chapter: Chapter
  siblingChapters: Pick<Chapter, 'id' | 'chapter_number' | 'title' | 'page_count'>[]
  initialPages: {
    id: string
    pageNumber: number
    imagePath: string
    signedUrl: string
    width: number | null
    height: number | null
  }[]
}

function buildInitialEditablePages(
  initialPages: ChapterPageEditorProps['initialPages']
): EditableChapterPageItem[] {
  return initialPages.map((p) => ({
    clientKey: `db-${p.id}`,
    dbId: p.id,
    originalPageNumber: p.pageNumber,
    imagePath: p.imagePath,
    previewUrl: p.signedUrl,
    width: p.width,
    height: p.height,
    status: 'existing',
  }))
}

export function ChapterPageEditor({
  series,
  chapter,
  siblingChapters,
  initialPages,
}: ChapterPageEditorProps) {
  const router = useRouter()

  const [chapterNumber, setChapterNumber] = useState(String(chapter.chapter_number))
  const [chapterTitle, setChapterTitle] = useState(chapter.title ?? '')
  const [pages, setPages] = useState<EditableChapterPageItem[]>(() =>
    buildInitialEditablePages(initialPages)
  )
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)
  const [moveTargets, setMoveTargets] = useState<Record<string, string>>({})
  const [insertPosition, setInsertPosition] = useState<'end' | 'start'>('end')
  const [lightboxPage, setLightboxPage] = useState<{
    index: number
    url: string
  } | null>(null)

  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveStep, setSaveStep] = useState('')
  const [deletingChapter, setDeletingChapter] = useState(false)
  const [confirmDeleteChapter, setConfirmDeleteChapter] = useState(false)
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err'
    text: string
  } | null>(null)

  const createdObjectUrlsRef = useRef<Set<string>>(new Set())

  // Sincroniza estado quando initialPages mudar após router.refresh()
  useEffect(() => {
    setChapterNumber(String(chapter.chapter_number))
    setChapterTitle(chapter.title ?? '')
    setPages(buildInitialEditablePages(initialPages))
    setSelectedKeys(new Set())
    setMoveTargets({})
  }, [chapter.id, chapter.chapter_number, chapter.title, initialPages])

  useEffect(() => {
    const urls = createdObjectUrlsRef.current
    return () => {
      for (const u of urls) {
        URL.revokeObjectURL(u)
      }
      urls.clear()
    }
  }, [])

  const hasChanges = useMemo(() => {
    if (Number(chapterNumber) !== Number(chapter.chapter_number)) return true
    if (chapterTitle.trim() !== (chapter.title ?? '').trim()) return true
    if (pages.length !== initialPages.length) return true
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]
      const orig = initialPages[i]
      if (!orig) return true
      if (p.dbId !== orig.id || p.status !== 'existing' || p.imagePath !== orig.imagePath) {
        return true
      }
    }
    return false
  }, [chapterNumber, chapter.chapter_number, chapterTitle, chapter.title, pages, initialPages])

  useEffect(() => {
    if (!hasChanges) return
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasChanges])

  function registerPreviewUrl(url: string) {
    if (url.startsWith('blob:')) {
      createdObjectUrlsRef.current.add(url)
    }
  }

  function revokePreviewUrlIfOwned(url: string) {
    if (url.startsWith('blob:') && createdObjectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url)
      createdObjectUrlsRef.current.delete(url)
    }
  }

  function handleResetChanges() {
    for (const u of createdObjectUrlsRef.current) {
      URL.revokeObjectURL(u)
    }
    createdObjectUrlsRef.current.clear()
    setChapterNumber(String(chapter.chapter_number))
    setChapterTitle(chapter.title ?? '')
    setPages(buildInitialEditablePages(initialPages))
    setSelectedKeys(new Set())
    setMoveTargets({})
    setFeedback(null)
  }

  function movePage(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx) return
    setPages((prev) => {
      if (fromIdx < 0 || fromIdx >= prev.length) return prev
      const clampedTo = Math.max(0, Math.min(prev.length - 1, toIdx))
      if (fromIdx === clampedTo) return prev
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(clampedTo, 0, moved)
      return next
    })
  }

  function handleReverseOrder() {
    setPages((prev) => [...prev].reverse())
  }

  function handleDeleteSinglePage(clientKey: string) {
    setPages((prev) => {
      const target = prev.find((p) => p.clientKey === clientKey)
      if (target) revokePreviewUrlIfOwned(target.previewUrl)
      return prev.filter((p) => p.clientKey !== clientKey)
    })
    setSelectedKeys((prev) => {
      if (!prev.has(clientKey)) return prev
      const next = new Set(prev)
      next.delete(clientKey)
      return next
    })
  }

  function handleDeleteSelectedPages() {
    if (selectedKeys.size === 0) return
    setPages((prev) => {
      for (const p of prev) {
        if (selectedKeys.has(p.clientKey)) {
          revokePreviewUrlIfOwned(p.previewUrl)
        }
      }
      return prev.filter((p) => !selectedKeys.has(p.clientKey))
    })
    setSelectedKeys(new Set())
  }

  function toggleSelectPage(clientKey: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(clientKey)) next.delete(clientKey)
      else next.add(clientKey)
      return next
    })
  }

  function toggleSelectAll() {
    if (selectedKeys.size === pages.length) {
      setSelectedKeys(new Set())
    } else {
      setSelectedKeys(new Set(pages.map((p) => p.clientKey)))
    }
  }

  async function handleReplacePageImage(
    clientKey: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setFeedback(null)
    try {
      const extracted = await extractPagesFromImageFiles([file])
      if (extracted.length === 0) {
        setFeedback({
          type: 'err',
          text: 'Selecione uma imagem JPG, PNG ou WebP válida.',
        })
        return
      }
      const item = extracted[0]
      registerPreviewUrl(item.previewUrl)

      setPages((prev) =>
        prev.map((p) => {
          if (p.clientKey !== clientKey) return p
          revokePreviewUrlIfOwned(p.previewUrl)
          return {
            ...p,
            previewUrl: item.previewUrl,
            width: item.width,
            height: item.height,
            localBlob: item.blob,
            localMimeType: item.mimeType,
            localExtension: item.extension,
            status: p.dbId ? 'replaced' : 'new',
          }
        })
      )
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao carregar nova imagem.',
      })
    }
  }

  async function handleAddImages(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return
    setFeedback(null)
    setExtracting(true)

    try {
      const extracted = await extractPagesFromImageFiles(Array.from(fileList))
      if (extracted.length === 0) {
        setFeedback({
          type: 'err',
          text: 'Nenhuma imagem válida (JPG, PNG ou WebP) encontrada.',
        })
        return
      }

      const now = Date.now()
      const newItems: EditableChapterPageItem[] = extracted.map((item, idx) => {
        registerPreviewUrl(item.previewUrl)
        return {
          clientKey: `new-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          originalPageNumber: null,
          imagePath: '',
          previewUrl: item.previewUrl,
          width: item.width,
          height: item.height,
          localBlob: item.blob,
          localMimeType: item.mimeType,
          localExtension: item.extension,
          status: 'new',
        }
      })

      setPages((prev) =>
        insertPosition === 'start' ? [...newItems, ...prev] : [...prev, ...newItems]
      )
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao importar imagens.',
      })
    } finally {
      setExtracting(false)
      e.target.value = ''
    }
  }

  async function handleAddArchive(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setFeedback(null)
    setExtracting(true)

    try {
      const extracted = await extractPagesFromArchive(file)
      if (extracted.length === 0) {
        setFeedback({
          type: 'err',
          text: 'Nenhuma imagem JPG, PNG ou WebP encontrada no arquivo .CBZ/.ZIP.',
        })
        return
      }

      const now = Date.now()
      const newItems: EditableChapterPageItem[] = extracted.map((item, idx) => {
        registerPreviewUrl(item.previewUrl)
        return {
          clientKey: `new-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          originalPageNumber: null,
          imagePath: '',
          previewUrl: item.previewUrl,
          width: item.width,
          height: item.height,
          localBlob: item.blob,
          localMimeType: item.mimeType,
          localExtension: item.extension,
          status: 'new',
        }
      })

      setPages((prev) =>
        insertPosition === 'start' ? [...newItems, ...prev] : [...prev, ...newItems]
      )
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Erro ao descompactar CBZ/ZIP: ${err.message}`
            : 'Arquivo CBZ/ZIP inválido.',
      })
    } finally {
      setExtracting(false)
      e.target.value = ''
    }
  }

  async function handleSaveChanges() {
    setFeedback(null)
    const parsedNum = Number(chapterNumber)
    if (!Number.isFinite(parsedNum) || parsedNum < 0) {
      setFeedback({
        type: 'err',
        text: 'Informe um número de capítulo válido (ex.: 1, 2, 2.5).',
      })
      return
    }

    setSaving(true)
    try {
      // 1. Faz upload no Vercel Blob apenas das páginas novas ou substituídas que ainda não foram enviadas
      const pendingUploads = pages
        .map((p, idx) => ({ page: p, idx }))
        .filter((entry) => Boolean(entry.page.localBlob))

      const uploadedPathsByKey = new Map<string, string>()

      if (pendingUploads.length > 0) {
        let finished = 0
        let cursor = 0
        const totalUploads = pendingUploads.length
        const batchStamp = Date.now()
        setSaveStep(`Enviando novas imagens para o Vercel Blob (0/${totalUploads})...`)

        async function uploadWorker() {
          while (cursor < totalUploads) {
            const currentIdx = cursor++
            const { page, idx } = pendingUploads[currentIdx]
            if (!page.localBlob) continue

            const ext = page.localExtension ?? 'jpg'
            const mime = page.localMimeType ?? 'image/jpeg'
            const padded = String(idx + 1).padStart(4, '0')
            const rand = Math.random().toString(36).slice(2, 8)
            const pathname = `pages/${series.id}/${chapter.id}/edit-${batchStamp}-${padded}-${rand}.${ext}`

            const uploaded = await uploadPresigned(pathname, page.localBlob, {
              access: 'private',
              handleUploadUrl: '/api/blob/upload',
              contentType: mime,
            })

            uploadedPathsByKey.set(page.clientKey, uploaded.pathname)
            finished += 1
            setSaveStep(
              `Enviando novas imagens para o Vercel Blob (${finished}/${totalUploads})...`
            )
          }
        }

        await Promise.all(
          Array.from({ length: Math.min(4, totalUploads) }, () => uploadWorker())
        )
      }

      setSaveStep('Salvando nova ordem e atualizando banco de dados...')

      const payloadPages = pages.map((p) => ({
        id: p.dbId,
        imagePath: uploadedPathsByKey.get(p.clientKey) ?? p.imagePath,
        width: p.width,
        height: p.height,
      }))

      const res = await saveChapterPagesChangesAction({
        chapterId: chapter.id,
        chapterNumber: parsedNum,
        title: chapterTitle.trim(),
        pages: payloadPages,
      })

      if (res.error) {
        throw new Error(res.error)
      }

      setFeedback({
        type: 'ok',
        text: `Alterações salvas com sucesso! O capítulo agora possui ${payloadPages.length} ${
          payloadPages.length === 1 ? 'página' : 'páginas'
        }.`,
      })
      router.refresh()
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro inesperado ao salvar alterações do capítulo.',
      })
    } finally {
      setSaving(false)
      setSaveStep('')
    }
  }

  async function handleDeleteEntireChapter() {
    setDeletingChapter(true)
    setFeedback(null)
    try {
      const res = await deleteChapterAction(chapter.id)
      if (res.error) {
        throw new Error(res.error)
      }
      router.push(`/hq/${series.slug}`)
      router.refresh()
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao excluir capítulo.',
      })
      setDeletingChapter(false)
      setConfirmDeleteChapter(false)
    }
  }

  return (
    <div className="space-y-6 pb-24">
      {/* Navegação e Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/hq/${series.slug}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para {series.title}
          </Link>

          <Link
            href={`/admin?tab=manage&series=${series.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800"
          >
            Painel Admin
          </Link>

          <Link
            href={`/ler/${chapter.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir no Leitor
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {siblingChapters.length > 1 ? (
            <select
              value={chapter.id}
              onChange={(e) => {
                const nextId = e.target.value
                if (
                  hasChanges &&
                  !window.confirm(
                    'Existem alterações não salvas neste capítulo. Deseja trocar de capítulo mesmo assim?'
                  )
                ) {
                  return
                }
                router.push(`/admin/capitulo/${nextId}`)
              }}
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 outline-none focus:border-amber-500"
            >
              {siblingChapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  Cap. #{ch.chapter_number}
                  {ch.title ? ` — ${ch.title}` : ''} ({ch.page_count} págs.)
                </option>
              ))}
            </select>
          ) : null}

          {!confirmDeleteChapter ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteChapter(true)}
              disabled={saving || deletingChapter}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir Capítulo
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/50 bg-red-950/60 px-3 py-1.5">
              <span className="text-xs font-semibold text-red-200">
                Apagar Cap. #{chapter.chapter_number}?
              </span>
              <button
                type="button"
                onClick={handleDeleteEntireChapter}
                disabled={deletingChapter}
                className="rounded-lg bg-red-500 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-400 disabled:opacity-50 cursor-pointer"
              >
                {deletingChapter ? 'Excluindo...' : 'Confirmar'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteChapter(false)}
                disabled={deletingChapter}
                className="rounded-lg bg-zinc-800 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-700 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Título e Metadados do Capítulo */}
      <section className="space-y-5 rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Editor de Páginas (Admin)
            </span>
            <h1 className="mt-0.5 text-2xl font-extrabold text-white">
              {series.title} — Capítulo #{chapter.chapter_number}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Arraste os cards para reordenar, use os controles para mover para qualquer posição, substitua imagens individuais ou exclua páginas indesejadas.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-right">
            <p className="text-xs text-zinc-400">Total atual</p>
            <p className="text-xl font-extrabold text-amber-400">
              {pages.length} {pages.length === 1 ? 'página' : 'páginas'}
            </p>
          </div>
        </div>

        {feedback ? (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
              feedback.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-red-500/30 bg-red-500/10 text-red-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            )}
            <span>{feedback.text}</span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Número do Capítulo
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={chapterNumber}
              onChange={(e) => setChapterNumber(e.target.value)}
              disabled={saving}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Título do Capítulo (opcional)
            </label>
            <input
              type="text"
              value={chapterTitle}
              onChange={(e) => setChapterTitle(e.target.value)}
              disabled={saving}
              placeholder="Ex.: O Início da Jornada"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Barra de Ferramentas de Adição, Seleção em Lote e Ordem */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={insertPosition}
              onChange={(e) => setInsertPosition(e.target.value as 'end' | 'start')}
              disabled={saving || extracting}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-300 outline-none focus:border-amber-500"
            >
              <option value="end">Inserir novas no final</option>
              <option value="start">Inserir novas no início</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:border-amber-500 hover:bg-zinc-900">
              <ImagePlus className="h-4 w-4 text-sky-400" />
              Adicionar Imagens
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleAddImages}
                disabled={saving || extracting}
                className="hidden"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:border-amber-500 hover:bg-zinc-900">
              <FileArchive className="h-4 w-4 text-amber-400" />
              Importar .CBZ / .ZIP
              <input
                type="file"
                accept=".cbz,.zip,application/zip,application/x-cbz"
                onChange={handleAddArchive}
                disabled={saving || extracting}
                className="hidden"
              />
            </label>

            {extracting ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-amber-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando imagens...
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pages.length > 1 ? (
              <button
                type="button"
                onClick={handleReverseOrder}
                disabled={saving}
                title="Inverter a ordem de todas as páginas"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-white cursor-pointer"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
                Inverter Ordem
              </button>
            ) : null}

            {pages.length > 0 ? (
              <button
                type="button"
                onClick={toggleSelectAll}
                disabled={saving}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-white cursor-pointer"
              >
                {selectedKeys.size === pages.length && pages.length > 0
                  ? 'Desmarcar todas'
                  : 'Selecionar todas'}
              </button>
            ) : null}

            {selectedKeys.size > 0 ? (
              <button
                type="button"
                onClick={handleDeleteSelectedPages}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-500/15 border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/25 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Excluir selecionadas ({selectedKeys.size})
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Grade Visual de Páginas */}
      {pages.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <p className="text-sm font-medium text-zinc-300">
            Nenhuma página restante neste capítulo.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Adicione novas páginas acima, restaure as alterações ou exclua o capítulo inteiro.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {pages.map((page, index) => {
            const pageNum = index + 1
            const isSelected = selectedKeys.has(page.clientKey)
            const isDragging = draggedIndex === index
            const isDragOver = dragOverIndex === index && draggedIndex !== index
            const movedFromOriginal =
              page.originalPageNumber !== null && page.originalPageNumber !== pageNum
            const targetInputValue = moveTargets[page.clientKey] ?? ''

            return (
              <div
                key={page.clientKey}
                draggable={!saving}
                onDragStart={(e) => {
                  setDraggedIndex(index)
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dragOverIndex !== index) {
                    setDragOverIndex(index)
                  }
                }}
                onDragLeave={() => {
                  if (dragOverIndex === index) {
                    setDragOverIndex(null)
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (draggedIndex !== null && draggedIndex !== index) {
                    movePage(draggedIndex, index)
                  }
                  setDraggedIndex(null)
                  setDragOverIndex(null)
                }}
                onDragEnd={() => {
                  setDraggedIndex(null)
                  setDragOverIndex(null)
                }}
                className={`group flex flex-col overflow-hidden rounded-2xl border bg-zinc-900/80 transition ${
                  isDragOver
                    ? 'scale-[1.02] border-amber-400 ring-2 ring-amber-400/50'
                    : isSelected
                      ? 'border-red-500/60 bg-red-950/20'
                      : 'border-zinc-800 hover:border-zinc-700'
                } ${isDragging ? 'opacity-40' : ''}`}
              >
                {/* Topo do Card: Drag Handle + Número + Checkbox */}
                <div className="flex items-center justify-between gap-1 border-b border-zinc-800/80 bg-zinc-950/80 px-2.5 py-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-zinc-500 active:cursor-grabbing" />
                    <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-extrabold text-amber-300">
                      Pág. {pageNum}
                    </span>
                    {page.status === 'new' ? (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        Nova
                      </span>
                    ) : page.status === 'replaced' ? (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                        Trocada
                      </span>
                    ) : movedFromOriginal ? (
                      <span className="truncate text-[10px] text-zinc-400">
                        (era #{page.originalPageNumber})
                      </span>
                    ) : null}
                  </div>

                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelectPage(page.clientKey)}
                    title="Selecionar página para exclusão em lote"
                    className="h-4 w-4 cursor-pointer rounded accent-red-500"
                  />
                </div>

                {/* Miniatura */}
                <div className="relative aspect-[2/3] w-full bg-zinc-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={page.previewUrl}
                    alt={`Página ${pageNum}`}
                    loading="lazy"
                    draggable={false}
                    className="h-full w-full object-contain"
                  />

                  <button
                    type="button"
                    onClick={() => setLightboxPage({ index, url: page.previewUrl })}
                    title="Ampliar página"
                    className="absolute right-2 top-2 rounded-lg bg-zinc-950/80 p-1.5 text-zinc-200 opacity-0 backdrop-blur-sm transition group-hover:opacity-100 hover:bg-zinc-900 hover:text-white cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Controles Inferiores: Mover <- ->, Ir para #, Substituir, Excluir */}
                <div className="space-y-2 border-t border-zinc-800/80 bg-zinc-950/60 p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => movePage(index, index - 1)}
                        disabled={saving || index === 0}
                        title="Mover uma página para trás"
                        className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => movePage(index, index + 1)}
                        disabled={saving || index === pages.length - 1}
                        title="Mover uma página para frente"
                        className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const num = Number(targetInputValue)
                        if (Number.isFinite(num) && num >= 1) {
                          movePage(index, Math.floor(num) - 1)
                          setMoveTargets((prev) => ({ ...prev, [page.clientKey]: '' }))
                        }
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="number"
                        min={1}
                        max={pages.length}
                        value={targetInputValue}
                        onChange={(e) =>
                          setMoveTargets((prev) => ({
                            ...prev,
                            [page.clientKey]: e.target.value,
                          }))
                        }
                        placeholder="Ir #"
                        title="Digite a posição desejada e pressione Enter"
                        className="w-12 rounded-lg border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-center text-[11px] text-zinc-200 outline-none focus:border-amber-500"
                      />
                    </form>
                  </div>

                  <div className="flex items-center justify-between gap-1.5">
                    <label
                      title="Substituir imagem desta página"
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-semibold text-zinc-300 transition hover:border-amber-500/50 hover:text-amber-300"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Trocar
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleReplacePageImage(page.clientKey, e)}
                        disabled={saving}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleDeleteSinglePage(page.clientKey)}
                      disabled={saving}
                      title="Excluir esta página"
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 transition hover:bg-red-500/25 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Barra Fixa Inferior de Salvamento */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800 bg-zinc-950/95 px-4 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm">
            {saving ? (
              <span className="inline-flex items-center gap-2 font-semibold text-amber-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                {saveStep || 'Salvando alterações...'}
              </span>
            ) : hasChanges ? (
              <span className="font-semibold text-amber-300">
                Você possui alterações não salvas neste capítulo ({pages.length}{' '}
                {pages.length === 1 ? 'página' : 'páginas'}).
              </span>
            ) : (
              <span className="text-zinc-400">
                Nenhuma alteração pendente • Arraste ou edite as páginas acima.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {hasChanges ? (
              <button
                type="button"
                onClick={handleResetChanges}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Descartar
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={!hasChanges || saving || extracting}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs sm:text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Salvar Alterações
            </button>
          </div>
        </div>
      </div>

      {/* Modal Lightbox para Inspecionar Página em Tamanho Grande */}
      {lightboxPage ? (
        <div
          onClick={() => setLightboxPage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] max-w-4xl flex-col items-center gap-3"
          >
            <div className="flex w-full items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/90 px-4 py-2 text-xs text-zinc-200">
              <span className="font-bold">
                Pré-visualização — Página {lightboxPage.index + 1} de {pages.length}
              </span>
              <button
                type="button"
                onClick={() => setLightboxPage(null)}
                className="rounded-lg bg-zinc-800 p-1 text-zinc-300 hover:bg-zinc-700 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxPage.url}
              alt={`Página ${lightboxPage.index + 1}`}
              className="max-h-[82vh] w-auto rounded-xl border border-zinc-800 object-contain shadow-2xl"
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}


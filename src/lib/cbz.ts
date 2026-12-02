import { unzip } from 'fflate'

export interface ExtractedComicPage {
  pageNumber: number
  originalName: string
  extension: 'jpg' | 'png' | 'webp'
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  blob: Blob
  previewUrl: string
  width: number | null
  height: number | null
}

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
})

function resolveImageMeta(filename: string): {
  extension: 'jpg' | 'png' | 'webp'
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
} | null {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return { extension: 'jpg', mimeType: 'image/jpeg' }
  }
  if (lower.endsWith('.png')) {
    return { extension: 'png', mimeType: 'image/png' }
  }
  if (lower.endsWith('.webp')) {
    return { extension: 'webp', mimeType: 'image/webp' }
  }
  return null
}

function shouldIgnoreEntry(entryPath: string): boolean {
  const normalized = entryPath.replace(/\\/g, '/')
  if (normalized.endsWith('/')) return true
  const segments = normalized.split('/')
  return segments.some(
    (seg) =>
      seg.startsWith('.') ||
      seg === '__MACOSX' ||
      seg.toLowerCase() === 'thumbs.db'
  )
}

async function readImageDimensions(
  blob: Blob
): Promise<{ width: number | null; height: number | null }> {
  if (typeof createImageBitmap !== 'function') {
    return { width: null, height: null }
  }
  try {
    const bitmap = await createImageBitmap(blob)
    const dims = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return dims
  } catch {
    return { width: null, height: null }
  }
}

function unzipBuffer(buffer: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(buffer, (err, decoded) => {
      if (err) reject(err)
      else resolve(decoded)
    })
  })
}

export async function extractPagesFromArchive(file: File): Promise<ExtractedComicPage[]> {
  const arrayBuffer = await file.arrayBuffer()
  const entries = await unzipBuffer(new Uint8Array(arrayBuffer))

  const validCandidates: {
    path: string
    meta: NonNullable<ReturnType<typeof resolveImageMeta>>
    bytes: Uint8Array
  }[] = []

  for (const [entryPath, bytes] of Object.entries(entries)) {
    if (shouldIgnoreEntry(entryPath) || bytes.byteLength === 0) continue
    const meta = resolveImageMeta(entryPath)
    if (!meta) continue
    validCandidates.push({ path: entryPath, meta, bytes })
  }

  validCandidates.sort((a, b) => naturalCollator.compare(a.path, b.path))

  const pages: ExtractedComicPage[] = []
  for (let i = 0; i < validCandidates.length; i++) {
    const item = validCandidates[i]
    const safeBuffer = new Uint8Array(item.bytes).buffer
    const blob = new Blob([safeBuffer], { type: item.meta.mimeType })
    const dims = await readImageDimensions(blob)
    pages.push({
      pageNumber: i + 1,
      originalName: item.path.split('/').pop() ?? `page-${i + 1}.${item.meta.extension}`,
      extension: item.meta.extension,
      mimeType: item.meta.mimeType,
      blob,
      previewUrl: URL.createObjectURL(blob),
      width: dims.width,
      height: dims.height,
    })
  }

  return pages
}

export async function extractPagesFromImageFiles(files: File[]): Promise<ExtractedComicPage[]> {
  const validFiles: {
    file: File
    sortKey: string
    meta: NonNullable<ReturnType<typeof resolveImageMeta>>
  }[] = []

  for (const file of files) {
    const relativePath =
      ('webkitRelativePath' in file && typeof file.webkitRelativePath === 'string' && file.webkitRelativePath) ||
      file.name
    if (shouldIgnoreEntry(relativePath)) continue
    const meta = resolveImageMeta(file.name)
    if (!meta) continue
    validFiles.push({ file, sortKey: relativePath, meta })
  }

  validFiles.sort((a, b) => naturalCollator.compare(a.sortKey, b.sortKey))

  const pages: ExtractedComicPage[] = []
  for (let i = 0; i < validFiles.length; i++) {
    const item = validFiles[i]
    const dims = await readImageDimensions(item.file)
    pages.push({
      pageNumber: i + 1,
      originalName: item.file.name,
      extension: item.meta.extension,
      mimeType: item.meta.mimeType,
      blob: item.file,
      previewUrl: URL.createObjectURL(item.file),
      width: dims.width,
      height: dims.height,
    })
  }

  return pages
}

export function revokeExtractedPreviews(pages: ExtractedComicPage[]) {
  for (const page of pages) {
    URL.revokeObjectURL(page.previewUrl)
  }
}


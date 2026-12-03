import { del, issueSignedToken, presignUrl } from '@vercel/blob'

export function getCoverUrl(coverPath: string | null): string | null {
  if (!coverPath) return null
  if (coverPath.startsWith('http://') || coverPath.startsWith('https://')) {
    return coverPath
  }
  const clean = coverPath.replace(/^\/+/, '')
  return `/api/blob/cover/${clean}`
}

export async function deleteBlobPaths(
  paths: (string | null | undefined)[]
): Promise<void> {
  const normalized = Array.from(
    new Set(
      paths
        .map((p) => p?.trim())
        .filter((p): p is string => Boolean(p))
        .filter(
          (p) =>
            (!p.startsWith('http://') && !p.startsWith('https://')) ||
            p.includes('.blob.vercel-storage.com')
        )
        .map((p) =>
          p.startsWith('http://') || p.startsWith('https://')
            ? p
            : p.replace(/^\/+/, '')
        )
    )
  )

  if (normalized.length === 0) return

  const chunkSize = 100
  for (let i = 0; i < normalized.length; i += chunkSize) {
    const chunk = normalized.slice(i, i + chunkSize)
    try {
      await del(chunk)
    } catch {
      // Ignora falha de limpeza caso o blob já tenha sido removido ou ambiente local sem token
    }
  }
}

export async function presignChapterPageUrls(imagePaths: string[]): Promise<string[]> {
  if (imagePaths.length === 0) return []

  const validUntil = Date.now() + 2 * 60 * 60 * 1000 // 2 horas
  const signedToken = await issueSignedToken({
    pathname: '*',
    operations: ['get'],
    validUntil,
  })

  const results = await Promise.all(
    imagePaths.map((pathname) =>
      presignUrl(signedToken, {
        operation: 'get',
        pathname: pathname.replace(/^\/+/, ''),
        access: 'private',
        validUntil,
      })
    )
  )

  return results.map((r) => r.presignedUrl)
}


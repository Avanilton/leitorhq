import { issueSignedToken, presignUrl } from '@vercel/blob'

export function getCoverUrl(coverPath: string | null): string | null {
  if (!coverPath) return null
  if (coverPath.startsWith('http://') || coverPath.startsWith('https://')) {
    return coverPath
  }
  const clean = coverPath.replace(/^\/+/, '')
  return `/api/blob/cover/${clean}`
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


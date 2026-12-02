export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? ''
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    ''

  const isConfigured =
    Boolean(url) &&
    Boolean(key) &&
    url.startsWith('https://') &&
    !url.includes('SEU-PROJETO') &&
    key !== 'sb_publishable_...'

  return { url, key, isConfigured }
}

export function getCoverPublicUrl(coverPath: string | null): string | null {
  if (!coverPath) return null
  if (coverPath.startsWith('http://') || coverPath.startsWith('https://')) {
    return coverPath
  }
  const { url, isConfigured } = getSupabaseConfig()
  if (!isConfigured) return null
  const cleanBase = url.replace(/\/$/, '')
  const cleanPath = coverPath.replace(/^\//, '')
  return `${cleanBase}/storage/v1/object/public/covers/${cleanPath}`
}


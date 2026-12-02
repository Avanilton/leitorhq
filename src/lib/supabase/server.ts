import { cache } from 'react'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { getSupabaseConfig } from './env'
import type { Profile } from '@/types/database'

export async function createClient() {
  const cookieStore = await cookies()
  const { url, key } = getSupabaseConfig()

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          )
        } catch {
          // Ignorado quando chamado de um Server Component;
          // a renovação de sessão ocorre em src/proxy.ts.
        }
      },
    },
  })
}

export const getCurrentAuth = cache(async () => {
  const { isConfigured } = getSupabaseConfig()
  if (!isConfigured) {
    return { userId: null, email: null, profile: null as Profile | null, isConfigured: false }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims?.sub) {
    return { userId: null, email: null, profile: null as Profile | null, isConfigured: true }
  }

  const userId = data.claims.sub
  const email = typeof data.claims.email === 'string' ? data.claims.email : null

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url, role, created_at')
    .eq('id', userId)
    .maybeSingle()

  return {
    userId,
    email,
    profile: (profile as Profile | null) ?? null,
    isConfigured: true,
  }
})


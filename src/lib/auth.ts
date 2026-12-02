import { cache } from 'react'
import { headers } from 'next/headers'
import { betterAuth } from 'better-auth'
import { nextCookies } from 'better-auth/next-js'
import { getPgPool, getSql, isDatabaseConfigured } from '@/lib/db'
import type { Profile, UserRole } from '@/types/database'

export const auth = betterAuth({
  database: getPgPool(),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },
  user: {
    additionalFields: {
      role: {
        type: 'string',
        defaultValue: 'reader',
        input: false,
      },
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },
  trustedOrigins: ['https://*.vercel.app', 'https://leitorhq.vercel.app', 'http://localhost:3000'],
  plugins: [nextCookies()],
})

export const getCurrentAuth = cache(async () => {
  if (!isDatabaseConfigured()) {
    return {
      userId: null as string | null,
      email: null as string | null,
      profile: null as Profile | null,
      isConfigured: false,
    }
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session?.user?.id) {
    return {
      userId: null as string | null,
      email: null as string | null,
      profile: null as Profile | null,
      isConfigured: true,
    }
  }

  const sql = getSql()
  const rows = await sql`
    select "id", "name", "email", "image", "role", "createdAt"
    from "user"
    where "id" = ${session.user.id}
    limit 1
  `

  const row = rows[0] as
    | {
        id: string
        name: string
        email: string
        image: string | null
        role: UserRole
        createdAt: string | Date
      }
    | undefined

  const profile: Profile = row
    ? {
        id: row.id,
        display_name: row.name,
        email: row.email,
        avatar_url: row.image,
        role: row.role,
        created_at:
          row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
      }
    : {
        id: session.user.id,
        display_name: session.user.name,
        email: session.user.email,
        avatar_url: session.user.image ?? null,
        role: ((session.user as { role?: UserRole }).role ?? 'reader') as UserRole,
        created_at: new Date().toISOString(),
      }

  return {
    userId: profile.id,
    email: profile.email,
    profile,
    isConfigured: true,
  }
})


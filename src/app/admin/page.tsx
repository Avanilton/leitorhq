import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ShieldAlert, UploadCloud } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { AdminStudio } from '@/components/AdminStudio'
import { getCurrentAuth } from '@/lib/auth'
import { getSql } from '@/lib/db'
import type { Chapter, Profile, Series, UserRole } from '@/types/database'

interface AdminPageProps {
  searchParams: Promise<{ series?: string; tab?: string }>
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const params = await searchParams
  const { userId, profile, isConfigured } = await getCurrentAuth()

  if (!isConfigured) {
    redirect('/')
  }
  if (!userId) {
    redirect('/login?next=/admin')
  }

  const isStaff = profile?.role === 'admin' || profile?.role === 'uploader'
  if (!isStaff || !profile) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="mx-auto flex max-w-lg flex-1 flex-col items-center justify-center px-4 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold text-white">Acesso restrito a publicadores</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Sua conta atual possui o perfil de leitor. Solicite a um administrador para liberar o cargo de{' '}
            <code>uploader</code> ou <code>admin</code>.
          </p>
          <Link
            href="/"
            className="mt-6 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
          >
            Voltar ao Catálogo
          </Link>
        </main>
      </div>
    )
  }

  const sql = getSql()
  const [seriesRows, chaptersRows, userRows] = await Promise.all([
    sql`select * from public.series order by created_at desc`,
    profile.role === 'admin'
      ? sql`select * from public.chapters order by chapter_number asc`
      : Promise.resolve([]),
    profile.role === 'admin'
      ? sql`select "id", "name", "email", "image", "role", "createdAt" from "user" order by "createdAt" asc`
      : Promise.resolve([]),
  ])

  const allSeries = seriesRows as unknown as Series[]
  const allChapters = (chaptersRows as unknown as Chapter[]).map((c) => ({
    ...c,
    chapter_number: Number(c.chapter_number),
  }))
  const allProfiles: Profile[] = (
    userRows as unknown as {
      id: string
      name: string
      email: string
      image: string | null
      role: UserRole
      createdAt: string | Date
    }[]
  ).map((u) => ({
    id: u.id,
    display_name: u.name,
    email: u.email,
    avatar_url: u.image,
    role: u.role,
    created_at: u.createdAt instanceof Date ? u.createdAt.toISOString() : String(u.createdAt),
  }))

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-8 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <UploadCloud className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
              Estúdio de Publicação
            </h1>
            <p className="text-sm text-zinc-400">
              Cadastre séries e publique capítulos em .CBZ, .ZIP ou pastas de imagens no Vercel Blob
            </p>
          </div>
        </div>

        <AdminStudio
          userId={userId}
          userRole={profile.role}
          initialSeries={allSeries}
          initialChapters={allChapters}
          preselectedSeriesId={params.series}
          initialTab={params.tab}
          profiles={allProfiles}
        />
      </main>
    </div>
  )
}

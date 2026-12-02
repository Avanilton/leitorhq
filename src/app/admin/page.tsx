import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ShieldAlert, UploadCloud } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { AdminStudio } from '@/components/AdminStudio'
import { createClient, getCurrentAuth } from '@/lib/supabase/server'
import type { Profile, Series } from '@/types/database'

interface AdminPageProps {
  searchParams: Promise<{ series?: string }>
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
  if (!isStaff) {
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

  const supabase = await createClient()
  const [seriesRes, profilesRes] = await Promise.all([
    supabase.from('series').select('*').order('created_at', { ascending: false }),
    profile?.role === 'admin'
      ? supabase.from('profiles').select('*').order('created_at', { ascending: true })
      : Promise.resolve({ data: [] }),
  ])

  const allSeries = (seriesRes.data ?? []) as Series[]
  const allProfiles = (profilesRes.data ?? []) as Profile[]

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
              Cadastre séries e publique capítulos em .CBZ, .ZIP ou pastas de imagens
            </p>
          </div>
        </div>

        <AdminStudio
          userId={userId}
          userRole={profile.role}
          initialSeries={allSeries}
          preselectedSeriesId={params.series}
          profiles={allProfiles}
        />
      </main>
    </div>
  )
}


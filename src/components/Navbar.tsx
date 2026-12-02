import Link from 'next/link'
import { BookOpen, Library, UploadCloud, LogOut, LogIn, Shield } from 'lucide-react'
import { getCurrentAuth } from '@/lib/supabase/server'
import { signOutAction } from '@/app/auth/actions'

export async function Navbar() {
  const { userId, email, profile } = await getCurrentAuth()
  const isStaff = profile?.role === 'admin' || profile?.role === 'uploader'

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-zinc-100">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 shadow-lg shadow-amber-500/20">
              <BookOpen className="h-5 w-5" />
            </span>
            <span className="text-lg">
              Leitor<span className="text-amber-400">HQ</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            <Link
              href="/"
              className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
            >
              Catálogo
            </Link>
            <Link
              href="/biblioteca"
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
            >
              <Library className="h-4 w-4 text-amber-400" />
              Minha Estante
            </Link>
            {isStaff ? (
              <Link
                href="/admin"
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-amber-300 transition hover:bg-amber-500/10 hover:text-amber-200"
              >
                <UploadCloud className="h-4 w-4" />
                Publicar HQ
              </Link>
            ) : null}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {userId ? (
            <>
              <Link
                href="/biblioteca"
                className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-900 md:hidden"
                title="Minha Estante"
              >
                <Library className="h-5 w-5" />
              </Link>
              {isStaff ? (
                <Link
                  href="/admin"
                  className="rounded-lg p-2 text-amber-400 hover:bg-zinc-900 md:hidden"
                  title="Publicar HQ"
                >
                  <UploadCloud className="h-5 w-5" />
                </Link>
              ) : null}

              <div className="hidden items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 sm:flex">
                {profile?.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-amber-400" />
                ) : null}
                <span className="max-w-[150px] truncate text-xs font-medium text-zinc-200">
                  {profile?.display_name || email}
                </span>
                {profile?.role && profile.role !== 'reader' ? (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                    {profile.role}
                  </span>
                ) : null}
              </div>

              <form action={signOutAction}>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sair</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
              >
                <LogIn className="h-4 w-4" />
                Entrar
              </Link>
              <Link
                href="/cadastro"
                className="rounded-lg bg-amber-500 px-3.5 py-2 text-sm font-semibold text-zinc-950 shadow-md shadow-amber-500/15 transition hover:bg-amber-400"
              >
                Criar conta
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}


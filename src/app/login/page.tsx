import Link from 'next/link'
import { BookOpen, AlertCircle, CheckCircle2 } from 'lucide-react'
import { signInAction } from '@/app/auth/actions'
import { Navbar } from '@/components/Navbar'
import { getSupabaseConfig } from '@/lib/supabase/env'
import { SupabaseSetupBanner } from '@/components/SupabaseSetupBanner'

interface LoginPageProps {
  searchParams: Promise<{
    error?: string
    message?: string
    next?: string
  }>
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams
  const { isConfigured } = getSupabaseConfig()
  const nextPath = params.next ?? '/'

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          {!isConfigured ? <SupabaseSetupBanner /> : null}

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 shadow-2xl">
            <div className="mb-6 flex flex-col items-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500 text-zinc-950 shadow-lg shadow-amber-500/20">
                <BookOpen className="h-6 w-6" />
              </div>
              <h1 className="text-2xl font-bold text-white">Entrar no LeitorHQ</h1>
              <p className="mt-1 text-sm text-zinc-400">
                Acesse sua estante, favoritos e histórico de leitura
              </p>
            </div>

            {params.error ? (
              <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{params.error}</span>
              </div>
            ) : null}

            {params.message ? (
              <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{params.message}</span>
              </div>
            ) : null}

            <form action={signInAction} className="space-y-4">
              <input type="hidden" name="next" value={nextPath} />

              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-zinc-300">
                  E-mail
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-500"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-zinc-300">
                  Senha
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-500"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 cursor-pointer"
              >
                Entrar
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-zinc-400">
              Ainda não tem conta?{' '}
              <Link
                href={`/cadastro${nextPath !== '/' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
                className="font-semibold text-amber-400 hover:text-amber-300"
              >
                Criar conta gratuita
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}


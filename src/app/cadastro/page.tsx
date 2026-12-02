import Link from 'next/link'
import { BookOpen, AlertCircle } from 'lucide-react'
import { signUpAction } from '@/app/auth/actions'
import { Navbar } from '@/components/Navbar'
import { getSupabaseConfig } from '@/lib/supabase/env'
import { SupabaseSetupBanner } from '@/components/SupabaseSetupBanner'

interface SignUpPageProps {
  searchParams: Promise<{
    error?: string
    next?: string
  }>
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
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
              <h1 className="text-2xl font-bold text-white">Criar conta no LeitorHQ</h1>
              <p className="mt-1 text-sm text-zinc-400">
                Salve seu progresso de leitura e monte sua estante de HQs
              </p>
            </div>

            {params.error ? (
              <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{params.error}</span>
              </div>
            ) : null}

            <form action={signUpAction} className="space-y-4">
              <input type="hidden" name="next" value={nextPath} />

              <div>
                <label htmlFor="display_name" className="mb-1.5 block text-sm font-medium text-zinc-300">
                  Como quer ser chamado
                </label>
                <input
                  id="display_name"
                  name="display_name"
                  type="text"
                  required
                  placeholder="Ex.: Avanilton"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-500"
                />
              </div>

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
                  Senha (mínimo de 6 caracteres)
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-500"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 cursor-pointer"
              >
                Criar conta
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-zinc-400">
              Já possui uma conta?{' '}
              <Link
                href={`/login${nextPath !== '/' ? `?next=${encodeURIComponent(nextPath)}` : ''}`}
                className="font-semibold text-amber-400 hover:text-amber-300"
              >
                Fazer login
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}


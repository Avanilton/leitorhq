import { Database, KeyRound, CheckCircle2 } from 'lucide-react'

export function SupabaseSetupBanner() {
  return (
    <div className="mx-auto my-8 max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/5 p-6 sm:p-8">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
          <Database className="h-6 w-6" />
        </div>
        <div className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-zinc-100">
              Conecte seu projeto do Supabase para ativar a plataforma
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              O código do LeitorHQ já está pronto! Faltam apenas 3 passos rápidos no seu painel do Supabase:
            </p>
          </div>

          <ol className="space-y-3 text-sm text-zinc-300">
            <li className="flex gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/70 p-3.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-zinc-950">
                1
              </span>
              <div>
                <p className="font-medium text-zinc-100">Crie um projeto gratuito em supabase.com</p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Vá em <strong>Project Settings → API</strong> e copie a <strong>Project URL</strong> e a{' '}
                  <strong>Publishable key</strong> (ou <code>anon</code> key).
                </p>
              </div>
            </li>

            <li className="flex gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/70 p-3.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-zinc-950">
                2
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-medium text-zinc-100">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  Crie o arquivo <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-amber-300">.env.local</code> na raiz do projeto
                </p>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-300">
{`NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_sua_chave`}
                </pre>
              </div>
            </li>

            <li className="flex gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/70 p-3.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-zinc-950">
                3
              </span>
              <div>
                <p className="flex items-center gap-1.5 font-medium text-zinc-100">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Rode o SQL inicial no Supabase SQL Editor
                </p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Abra o arquivo{' '}
                  <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
                    supabase/migrations/20260101000000_init_leitor_hq.sql
                  </code>
                  , cole no <strong>SQL Editor</strong> do Supabase e clique em <strong>Run</strong>. A primeira conta criada no site ganhará cargo <strong>admin</strong> automaticamente!
                </p>
              </div>
            </li>
          </ol>
        </div>
      </div>
    </div>
  )
}


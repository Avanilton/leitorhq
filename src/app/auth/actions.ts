'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { metric } from '@vercel/functions'
import { auth } from '@/lib/auth'
import { isDatabaseConfigured } from '@/lib/db'

function sanitizeNextPath(raw: FormDataEntryValue | null): string {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/'
  }
  return value
}

export async function signInAction(formData: FormData) {
  if (!isDatabaseConfigured()) {
    redirect('/login?error=' + encodeURIComponent('Banco de dados Neon ainda não configurado.'))
  }

  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const nextPath = sanitizeNextPath(formData.get('next'))

  if (!email || !password) {
    redirect('/login?error=' + encodeURIComponent('Preencha o e-mail e a senha.'))
  }

  let redirectError: string | null = null
  try {
    await auth.api.signInEmail({
      body: { email, password },
      headers: await headers(),
    })
    metric('auth.signin', 1, { outcome: 'success' })
  } catch (err) {
    metric('auth.signin', 1, { outcome: 'error' })
    const msg = err instanceof Error ? err.message : 'Credenciais inválidas'
    redirectError = msg.toLowerCase().includes('invalid')
      ? 'E-mail ou senha incorretos.'
      : msg
  }

  if (redirectError) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}&error=${encodeURIComponent(redirectError)}`)
  }

  revalidatePath('/', 'layout')
  redirect(nextPath)
}

export async function signUpAction(formData: FormData) {
  if (!isDatabaseConfigured()) {
    redirect('/cadastro?error=' + encodeURIComponent('Banco de dados Neon ainda não configurado.'))
  }

  const displayName = String(formData.get('display_name') ?? '').trim()
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const nextPath = sanitizeNextPath(formData.get('next'))

  if (!displayName || !email || password.length < 6) {
    redirect(
      '/cadastro?error=' +
        encodeURIComponent('Informe seu nome, e-mail válido e uma senha com pelo menos 6 caracteres.')
    )
  }

  let redirectError: string | null = null
  try {
    await auth.api.signUpEmail({
      body: {
        name: displayName,
        email,
        password,
      },
      headers: await headers(),
    })
    metric('auth.signup', 1, { outcome: 'success' })
  } catch (err) {
    metric('auth.signup', 1, { outcome: 'error' })
    const msg = err instanceof Error ? err.message : 'Erro ao criar conta'
    redirectError = msg.toLowerCase().includes('already exists')
      ? 'Este e-mail já está cadastrado.'
      : msg
  }

  if (redirectError) {
    redirect(`/cadastro?next=${encodeURIComponent(nextPath)}&error=${encodeURIComponent(redirectError)}`)
  }

  revalidatePath('/', 'layout')
  redirect(nextPath)
}

export async function signOutAction() {
  if (isDatabaseConfigured()) {
    try {
      await auth.api.signOut({
        headers: await headers(),
      })
    } catch {
      // ignora sessão já expirada
    }
  }
  revalidatePath('/', 'layout')
  redirect('/login')
}

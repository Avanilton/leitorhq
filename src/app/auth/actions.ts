'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { getSupabaseConfig } from '@/lib/supabase/env'

function sanitizeNextPath(raw: FormDataEntryValue | null): string {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/'
  }
  return value
}

export async function signInAction(formData: FormData) {
  const { isConfigured } = getSupabaseConfig()
  if (!isConfigured) {
    redirect('/login?error=' + encodeURIComponent('Configure o arquivo .env.local com as chaves do Supabase primeiro.'))
  }

  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const nextPath = sanitizeNextPath(formData.get('next'))

  if (!email || !password) {
    redirect('/login?error=' + encodeURIComponent('Preencha o e-mail e a senha.'))
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    const message =
      error.message.includes('Invalid login credentials')
        ? 'E-mail ou senha incorretos.'
        : error.message.includes('Email not confirmed')
          ? 'Confirme seu e-mail antes de entrar (verifique sua caixa de entrada).'
          : error.message
    redirect(`/login?next=${encodeURIComponent(nextPath)}&error=${encodeURIComponent(message)}`)
  }

  revalidatePath('/', 'layout')
  redirect(nextPath)
}

export async function signUpAction(formData: FormData) {
  const { isConfigured } = getSupabaseConfig()
  if (!isConfigured) {
    redirect('/cadastro?error=' + encodeURIComponent('Configure o arquivo .env.local com as chaves do Supabase primeiro.'))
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

  const headerStore = await headers()
  const origin = headerStore.get('origin') ?? 'http://localhost:3000'

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
    },
  })

  if (error) {
    redirect(`/cadastro?error=${encodeURIComponent(error.message)}`)
  }

  if (data.session) {
    revalidatePath('/', 'layout')
    redirect(nextPath)
  }

  redirect(
    '/login?message=' +
      encodeURIComponent('Conta criada! Verifique seu e-mail para confirmar o acesso (ou desative Confirm Email no Supabase Auth para login direto).')
  )
}

export async function signOutAction() {
  const { isConfigured } = getSupabaseConfig()
  if (isConfigured) {
    const supabase = await createClient()
    await supabase.auth.signOut()
  }
  revalidatePath('/', 'layout')
  redirect('/login')
}


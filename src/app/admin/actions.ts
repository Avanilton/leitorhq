'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getCurrentAuth } from '@/lib/supabase/server'
import type { UserRole } from '@/types/database'

export async function revalidateAfterPublishAction(seriesSlug?: string) {
  const { userId, profile } = await getCurrentAuth()
  if (!userId || (profile?.role !== 'admin' && profile?.role !== 'uploader')) {
    return { error: 'Sem permissão' }
  }

  revalidatePath('/')
  revalidatePath('/admin')
  if (seriesSlug) {
    revalidatePath(`/hq/${seriesSlug}`)
  }
  return { ok: true }
}

export async function updateUserRoleAction(targetUserId: string, newRole: UserRole) {
  const { userId, profile } = await getCurrentAuth()
  if (!userId || profile?.role !== 'admin') {
    return { error: 'Apenas administradores podem alterar cargos.' }
  }

  if (!['reader', 'uploader', 'admin'].includes(newRole)) {
    return { error: 'Cargo inválido.' }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from('profiles')
    .update({ role: newRole })
    .eq('id', targetUserId)

  if (error) return { error: error.message }

  revalidatePath('/admin')
  return { ok: true }
}


import { NextResponse } from 'next/server'
import { issueSignedToken } from '@vercel/blob'
import { handleUploadPresigned, type HandleUploadPresignedBody } from '@vercel/blob/client'
import { metric } from '@vercel/functions'
import { getCurrentAuth } from '@/lib/auth'

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_IMAGE_BYTES = 25 * 1024 * 1024 // 25 MB por imagem

export async function POST(request: Request) {
  const startedAt = performance.now()
  const body = (await request.json()) as HandleUploadPresignedBody

  try {
    const jsonResponse = await handleUploadPresigned({
      body,
      request,
      getSignedToken: async (pathname) => {
        const { userId, profile } = await getCurrentAuth()
        if (!userId || (profile?.role !== 'admin' && profile?.role !== 'uploader')) {
          throw new Error('Apenas publicadores ou administradores podem enviar arquivos.')
        }

        if (
          (!pathname.startsWith('covers/') && !pathname.startsWith('pages/')) ||
          pathname.includes('..')
        ) {
          throw new Error('Destino de upload não permitido.')
        }

        const validUntil = Date.now() + 30 * 60 * 1000
        const token = await issueSignedToken({
          pathname,
          operations: ['put'],
          allowedContentTypes: ALLOWED_IMAGE_TYPES,
          maximumSizeInBytes: MAX_IMAGE_BYTES,
          validUntil,
        })

        return {
          token,
          urlOptions: {
            allowOverwrite: true,
            addRandomSuffix: false,
            allowedContentTypes: ALLOWED_IMAGE_TYPES,
            maximumSizeInBytes: MAX_IMAGE_BYTES,
            cacheControlMaxAge: 31536000,
            validUntil,
          },
        }
      },
    })

    metric('blob.upload_presign', 1, { outcome: 'success' })
    return NextResponse.json(jsonResponse)
  } catch (err) {
    metric('blob.upload_presign', 1, { outcome: 'error' })
    const message = err instanceof Error ? err.message : 'Erro ao autorizar upload'
    return NextResponse.json({ error: message }, { status: 400 })
  } finally {
    metric('blob.upload_presign_duration_ms', performance.now() - startedAt)
  }
}


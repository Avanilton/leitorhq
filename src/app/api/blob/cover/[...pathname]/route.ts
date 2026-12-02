import { get } from '@vercel/blob'
import type { NextRequest } from 'next/server'

interface CoverRouteContext {
  params: Promise<{ pathname: string[] }>
}

export async function GET(request: NextRequest, context: CoverRouteContext) {
  const { pathname } = await context.params
  const joinedPath = pathname.join('/')

  if (!joinedPath.startsWith('covers/') || joinedPath.includes('..')) {
    return new Response('Caminho inválido', { status: 400 })
  }

  const ifNoneMatch = request.headers.get('if-none-match') ?? undefined

  try {
    const result = await get(joinedPath, {
      access: 'private',
      ifNoneMatch,
    })

    if (!result) {
      return new Response('Capa não encontrada', { status: 404 })
    }

    if (result.statusCode === 304) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: result.blob.etag,
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        },
      })
    }

    return new Response(result.stream, {
      status: 200,
      headers: {
        'Content-Type': result.blob.contentType || 'image/jpeg',
        ETag: result.blob.etag,
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      },
    })
  } catch {
    return new Response('Erro ao carregar capa', { status: 500 })
  }
}


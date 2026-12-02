# LeitorHQ — Plataforma Online de Quadrinhos e Mangás

Aplicação web/PWA construída com **Next.js 16 (App Router) + Supabase (Auth, PostgreSQL e Storage)** para leitura de HQs e mangás em **Página Única** ou **Página Dupla lado a lado**.

## Funcionalidades
- **Supabase Auth + Rotas Protegidas (`src/proxy.ts`)**: Login, cadastro, confirmação de sessão via cookies SSR (`@supabase/ssr`) e proteção automática das rotas `/biblioteca`, `/admin` e `/ler/[chapterId]`.
- **Catálogo Compartilhado de Séries e Capítulos**: Busca por título/autor, filtro por status, página dedicada da obra e favoritos.
- **Estúdio de Publicação (`/admin`)**:
  - Extração automática no navegador de arquivos **`.cbz` / `.zip`** (via `fflate`) ou upload de **pastas e múltiplas imagens** (`JPG`, `PNG`, `WebP`) com ordenação natural (`1, 2, ..., 10`).
  - Upload concorrente direto para o Supabase Storage com barra de progresso em tempo real.
  - Gestão de permissões de usuários (`reader`, `uploader`, `admin`) — **a primeira conta criada no site recebe automaticamente o cargo `admin`**.
- **Leitor Interativo (`/ler/[chapterId]`)**:
  - Alternância instantânea entre **1 Página** e **2 Páginas lado a lado** (com opção de **Capa Isolada** na página 1 e detecção automática de páginas horizontais duplas).
  - Suporte a sentido ocidental (`E → D`) e mangá (`D → E`), zoom, tela cheia e atalhos de teclado (`←`, `→`, `Espaço`, `D`, `F`, `H`).
  - Salvamento automático da última página lida no banco de dados.

## Como rodar localmente

1. **Configure as variáveis do Supabase:**
   Copie `.env.example` para `.env.local` e preencha com os dados em **Project Settings → API** no painel do Supabase:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

2. **Crie as tabelas, políticas RLS e buckets de Storage:**
   Abra o arquivo [`supabase/migrations/20260101000000_init_leitor_hq.sql`](./supabase/migrations/20260101000000_init_leitor_hq.sql), cole no **SQL Editor** do seu projeto Supabase e clique em **Run**.

3. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```
   Acesse `http://localhost:3000`.


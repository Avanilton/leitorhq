# LeitorHQ — Plataforma Online de Quadrinhos e Mangás

Aplicação web/PWA construída com **Next.js 16 (App Router) + Neon Postgres + Better Auth + Vercel Blob** para leitura de HQs e mangás em **Página Única** ou **Página Dupla lado a lado**.

## Stack
- **Frontend & Backend:** Next.js 16.5 (App Router, Server Actions, `src/proxy.ts`) + Tailwind CSS 4
- **Banco de Dados:** **Neon Postgres** (`@neondatabase/serverless` + `pg` com `attachDatabasePool` do `@vercel/functions`)
- **Autenticação:** **Better Auth** (`better-auth` salvo direto no banco Neon; **a 1ª conta cadastrada recebe cargo `admin` automaticamente**)
- **Armazenamento de Arquivos:** **Vercel Blob** (`@vercel/blob` com store privado em `gru1`, upload presigned direto do navegador e URLs assinadas temporárias)

## Como rodar localmente

1. **Baixe as variáveis de ambiente vinculadas na Vercel:**
   ```bash
   vercel env pull .env.local --yes
   ```

2. **Aplique as tabelas no banco Neon (caso ainda não tenha rodado):**
   ```bash
   npm run db:migrate
   ```

3. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```
   Acesse `http://localhost:3000`.

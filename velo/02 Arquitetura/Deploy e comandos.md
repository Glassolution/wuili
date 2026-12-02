---
atualizado: 2026-12-02
fontes: [package.json, vercel.json, CLAUDE.md §12]
---
# Deploy e comandos

```bash
npm run dev        # Vite local
npm run build      # build de produção (dist/)
npm test           # Vitest (src/**/*.test.ts)
npm run lint
supabase functions deploy <nome>          # landing-stats precisa de --no-verify-jwt
# Migrations: a pasta ativa é drizzle/migrations/ (Lovable). O `supabase db push` do CLAUDE.md §12 é do fluxo antigo → [[Banco de dados]]
deno test supabase/functions/_shared/     # testes Deno (*_test.ts)
```

## Regras do dono do projeto
- **Publicar = push direto na `main`**, só quando ele pedir. A Lovable sincroniza a `main`.
- **Nada é aplicado no Supabase** (migration, deploy de função, SQL que grava) sem aprovação explícita antes.
- O conector Supabase desta conta **não tem permissão** de leitura SQL no projeto (nov/2026); esquema vem de `types.ts`.
- `deno.lock` costuma mudar sozinho ao rodar Deno; cuidado ao commitar.

## Vercel
- `vercel.json`: SPA (`/index.html`), `/ref/*` → `/api/ref`, `X-Robots-Tag: noindex` em `/ajuda*`.
- **Commit da Lovable sozinho não foi para o `velods.com.br`** (visto em 02/12/2026): o commit do robô `gpt-engineer-app[bot]` que ligou a oferta de boas-vindas (`4bfeef83`) ficou mais de 7 min sem deploy na Vercel, enquanto o do dono, 3 min antes, entrou em ~6 min. A Lovable publica no `wuili.lovable.app`. Quando a Lovable mudar o site, confira o bundle do `velods.com.br` (`curl -sL https://www.velods.com.br/ | grep index-`); se não mudou, um commit do dono na `main` dispara o deploy com tudo junto. Causa provável: a Vercel só publica commits de quem tem acesso ao projeto (conferir em Settings → Git da Vercel).

## Variáveis do front (`.env.example`)
`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_FUNCTIONS_URL`, `VITE_GA_MEASUREMENT_ID`… Segredos de servidor ficam nas Edge Functions.

Ver também: [[Arquitetura geral]], [[Migrations pendentes]].

---
atualizado: 2026-12-29
---
# Lojas públicas e páginas de venda

> **28/11/2026:** criar loja (pelo Atlas e pela tela de Projetos) está só para admins → [[Criar loja só para admins]].

- Loja própria do seller: editor em `/minha-loja/*`, pública em `/loja/:slug/*` (alias `/store/:slug/*`, prévia `/preview/:slug/*`). Templates em `src/components/store-templates/`, seções em `store-sections/`.
- Loja criada pelo chat do Atlas (25/11/2026): mesmo `createUserProject` (`src/lib/userProjects.ts`), com `accent`, `font`, `heroImage` e o briefing da conversa no metadata → [[Atlas]].
- Loja de moda do Atlas: páginas próprias (catálogo, busca, produto, conta, sacola…) em `PaginasDaLojaModa.tsx`, por enquanto só na prévia em Projetos; ainda não entra em `/loja/:slug` → [[Atlas]], [[Próximos passos]].
- Páginas de venda com IA: `/dashboard/paginas-com-ia` (`ai-page-create`, `generate-sales-page`, PagePilot).
- **Preço "de" riscado (29/12/2026, dono):** só aparece se for um preço real definido por quem vende. Ainda não existe campo para isso, então nenhuma loja risca preço. O `original_price` do catálogo é calculado pelo scraper (preço da C7 × 2) e não serve. Saíram também os selos "-X%" e as frases "até 60% OFF" do modelo 2.
- **Modelo 2 sem promessa fixa (29/12/2026, dono):** saíram "Oferta relâmpago" com contador, "Frete grátis", "receba amanhã", "12x sem juros", cashback, 30 dias de troca, selos de pagamento e números falsos no carrinho. O vendedor não tem campo de frete, prazo ou parcelamento, então nada entrou no lugar; só volta se vier de configuração real.
- Pixel Meta do seller: `src/lib/metaPixel.ts`.
- Tabelas: `user_projects`, `project_members`, `store_orders`, `store_reviews` → [[Tabelas - Afiliados, lojas e outros]].
- Pendências de segurança antigas (ago/2026) envolvem lojas públicas → [[Bugs conhecidos]].

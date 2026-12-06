# CLAUDE.md — Guia do Projeto Velo

## 1. Visão Geral

**Nome:** Velo  
**Slogan:** "Apenas venda."  
**O que é:** Plataforma de dropshipping com IA para iniciantes brasileiros. Permite que o usuário escolha produtos do catálogo Velo alimentado por scraping de fornecedores brasileiros, personalize com IA e publique no Mercado Livre e Shopee.
**Stack principal:** Vite + React + React Router + TypeScript + Tailwind CSS (shadcn/ui) + Supabase + Lovable

---

## 2. Estrutura de Pastas

```
/
├── src/
│   ├── App.tsx          # Todas as rotas (React Router)
│   ├── pages/           # Páginas: raiz (públicas), dashboard/, admin/, help/
│   ├── components/      # Componentes React, por área (dashboard, admin, help-center, ui…)
│   ├── hooks/           # Custom hooks
│   ├── contexts/        # Contextos (Auth, Atlas)
│   ├── lib/             # Regras e utilitários (+ testes *.test.ts)
│   ├── integrations/supabase/  # Cliente e types.ts (esquema gerado do banco)
│   ├── types/           # Tipos TypeScript globais
│   └── styles/          # CSS global
├── supabase/
│   ├── functions/       # Edge Functions (Deno/TypeScript); _shared/ = regras comuns
│   └── migrations/      # Migrations SQL do banco
├── public/              # Assets estáticos (imagens, ícones)
├── velo/                # Cofre Obsidian (memória do projeto, ver seção 13)
└── CLAUDE.md
```

---

## 3. Stack e Tecnologias

| Camada       | Tecnologia                                      |
|--------------|-------------------------------------------------|
| Frontend     | React + TypeScript + Tailwind CSS               |
| Backend      | Supabase (PostgreSQL + Auth + Edge Functions + Storage) |
| IA           | Google Gemini via Supabase Edge Functions       |
| Integrações  | Mercado Livre OAuth + API, scrapers brasileiros de fornecedores |
| Deploy       | Lovable Cloud + Vercel                          |

---

## 4. Padrões do Projeto

- **Idioma da UI:** todos os textos, labels e mensagens de erro em **português brasileiro**
- **Edge Functions:** escritas em **Deno/TypeScript** (sem Node.js)
- **RLS:** habilitado em **todas** as tabelas do Supabase — nunca desativar sem revisão
- **Secrets:** acessados via `Deno.env.get('SECRET_NAME')` — **nunca hardcodados**
- **Moeda:** preços sempre em **BRL**
- **Conversão USD → BRL:** multiplicar por `5.0`
- **TypeScript:** evitar `any` sem justificativa explícita em comentário

---

## 5. Tabelas Principais do Supabase

| Tabela               | Descrição                                          |
|----------------------|----------------------------------------------------|
| `profiles`           | Dados do usuário (nome, plano, preferências)       |
| `user_integrations`  | Tokens OAuth do Mercado Livre e Shopee             |
| `catalog_products`   | Produtos coletados exclusivamente pelo scraping C7Drop |
| `user_publications`  | Anúncios publicados no Mercado Livre pelo usuário  |
| `cj_token_cache`     | Tabela legada descontinuada — não usar             |

> Todas as tabelas possuem RLS ativo. Sempre revisar policies antes de qualquer alteração de schema.

---

## 6. Edge Functions Existentes

| Função              | Descrição                                              |
|---------------------|--------------------------------------------------------|
| `ml-publish`        | Publica produto no Mercado Livre via API               |
| `ml-connect`        | Inicia fluxo OAuth do Mercado Livre                    |
| `ml-callback`       | Recebe callback OAuth e salva token em `user_integrations` |
| `scrape-c7drop`     | Scraper principal do catálogo Velo via C7Drop          |
| `catalog`           | Serve produtos paginados para o frontend               |
| `chat`              | IA conversacional via Gemini para geração de descrições|

---

## 7. Integrações e Credenciais

| Item                   | Valor / Localização                                              |
|------------------------|------------------------------------------------------------------|
| ML Client ID           | `5831446135077053`                                               |
| ML Redirect URI        | `https://nqzpoioxvbqavrtphtoa.supabase.co/functions/v1/ml-callback` |
| Supabase Project Ref   | `nqzpoioxvbqavrtphtoa`                                           |
| Gemini API Key         | Secret `GEMINI_API_KEY` nas Edge Functions                       |

> **Todas as secrets ficam nas Edge Functions do Supabase. NUNCA no código-fonte.**

---

## 8. O Que NÃO Fazer

- Nunca hardcodar secrets, tokens ou API keys no código
- Nunca reintroduzir, chamar ou depender da API da CJ Dropshipping; essa integração foi descontinuada definitivamente
- Nunca usar dados mockados na interface — sempre dados reais do Supabase
- Nunca exibir produtos com `stock_quantity = 0`
- Nunca alterar RLS de tabelas sem revisar as policies existentes
- Nunca usar `any` em TypeScript sem comentário justificando
- Nunca criar rotas em `src/app/api/` — usar exclusivamente Supabase Edge Functions
- Nunca instalar pacotes Node.js para uso dentro de Edge Functions (são Deno)

---

## 9. Fluxo Principal

```
Usuário navega no catálogo Velo alimentado pelo scraping C7Drop
  → Importa o produto para sua conta
  → IA (Gemini) gera título e descrição otimizados
  → Usuário revisa e personaliza
  → Publica no Mercado Livre via OAuth (ml-publish)
  → Pedido registrado em user_publications
```

---

## 10. Identidade Visual

| Elemento       | Valor                                      |
|----------------|--------------------------------------------|
| Azul escuro    | `#1E3A8A`                                  |
| Azul elétrico  | `#2563EB`                                  |
| Neutros        | Branco `#FFFFFF` e Preto `#000000`         |
| Logo           | Cesta azul com o "C" (`public/logo.png`, gerada de `public/logo original.png`) |
| Fontes         | `Inter`, `system-ui`, sans-serif           |
| Fundo landing  | Gradiente azul/lilás escuro                |

---

## 11. Landing Page (rota `/`)

Arquivo: `src/pages/Index.tsx`. Pensada para celular simples com 4G — é de onde
vem a maior parte do público.

**Regras que não podem ser quebradas nesta página:**

- Nenhum número, depoimento ou resultado inventado. Prova social só aparece se
  vier do banco (`src/hooks/useLandingStats.ts`) ou da lista `DEPOIMENTOS`, que
  nasce vazia e, vazia, esconde a seção em produção.
- Nenhuma promessa de ganho. A página diz o que a plataforma faz, nunca quanto a
  pessoa vai ganhar. Única exceção (decisão do dono, 01/12/2026): o título da
  abertura do `/vender` mostra o faturamento **mediano** real dos lojistas, vindo
  da function `funil-numeros`, sempre com o aviso "não é garantia de ganho".
- Nada de "grátis" nos botões: **não existe plano gratuito** (planos a partir de
  R$ 49,90/mês, ver `PlansUpgradeModal`).

**Caminho até o cadastro:** o botão principal leva para `/cadastro`, que abre a
`LoginPage` já no passo "Crie sua conta Velo". `/login` continua sendo a porta de
quem já tem conta.

**Imagens:** os PNGs de `public/` são a fonte; o que vai para o ar são os WebP
responsivos em `public/landing/`, gerados por
`./scripts/otimizar-imagens-landing.sh` (precisa de `cwebp`). Trocou um PNG?
Rode o script de novo. Use `<ImagemResponsiva>` em vez de `<img>` — e não use
`<picture>`: o React começa a baixar o PNG antes de prender o `<source>`.

**Medição do funil:** `src/lib/landingFunnel.ts`. Os eventos vão para
`window.dataLayer` (GTM), `gtag` e `fbq`, e ficam em `window.__veloFunil` para
conferência no console. Para ligar o GA4, basta preencher `VITE_GA_MEASUREMENT_ID`.

**TikTok Pixel (anúncios da Velo):** `src/lib/tiktokPixel.ts`, ID `DB63UB3C77UEG70QI8NG`.
Roda só em `/`, `/vender`, `/login` e `/cadastro` (componente `MedicaoAnunciosTikTok` no
`App.tsx`) e no momento em que a conta é criada; nunca nas lojas dos sellers.
Eventos: PageView, `ClickButton` nos botões de cadastro da landing e
`CompleteRegistration` (com `event_id` = `cadastro_<user_id>`, ver `eventIdCadastro`).
O mesmo cadastro também vai pelo servidor (`tiktokCadastroServidor` → função
`tiktok-events`, ação `complete_registration`), com o mesmo `event_id`; o
Purchase sai do `validapay-webhook` com `event_id` = `purchase_<subscription_id>`.
`concluirCadastroNoTikTok` dispara os dois. O `ttclid` e as UTMs são guardados na chegada
(`captureOrigin`) e gravados no perfil (`ttclid`, `utm_content`, `utm_term`,
`tiktok_ttp`) por `salvarOrigemTikTokNoPerfil`. O script do TikTok é carregado
com `historyObserver: false`; sem isso ele conta visita sozinho em toda troca de rota.

**Pixel da Meta (anúncios da Velo):** `src/lib/veloMetaPixel.ts`, IDs `1471185231740534`
(PX Velo 2, portfólio BM 1) e `1055667737560092` (PX Velo BM 2, portfólio BM 2; existe porque o
BM 1 ainda não pode compartilhar pixel com outra empresa). Todo evento do navegador vai para os
dois (`VELO_META_PIXEL_IDS`), cada um por `trackSingle` com o mesmo `eventID`. O Purchase pelo
servidor (`_shared/metaCapi.ts`, `trackMetaPurchaseTodosPixels`) também vai para os dois, cada um
com o seu token (o token da CAPI é de cada pixel): `META_CAPI_ACCESS_TOKEN` (BM 1) e
`META_CAPI_ACCESS_TOKEN_BM2` (BM 2, opcional; sem ele o BM 2 é pulado). Na tabela
`meta_capi_events` a linha do BM 2 leva o sufixo `:bm2` no `event_id`; à Meta vai o mesmo `purchase_<sid>`.
Substituíram os antigos `2170225700534826` e `1732267104505162`. PageView em `/`, `/vender`, `/login`, `/cadastro`,
`/checkout` e `/assinatura/confirmada`. Eventos: `Lead` nos botões de cadastro da
landing, `CompleteRegistration` na conta criada (e-mail no `LoginPage`, Google em
`atribuirCadastroOAuth`, `eventID` = `cadastro_<user_id>`), `InitiateCheckout` dentro
de `startValidaPayCheckout` (cobre `/checkout` e o modal de planos do painel) e
`Purchase` (+ `Subscribe`, menos no vitalício) em `/assinatura/confirmada`, com plano e
valor guardados no InitiateCheckout, uma vez por checkout. O Purchase usa `eventID` =
`purchase_<sid>` (`?sid=` = `subscription_id`, o mesmo do `validapay-webhook`), não sai
sem `sid` e só sai com a assinatura do `sid` em `active` (`src/lib/assinaturaPaga.ts`,
`pending` espera até 30 s). O `fbclid` (com `_fbp`/`_fbc`) é guardado em `localStorage.velo_meta_click`
em qualquer rota (`src/lib/veloMetaClique.ts`) e gravado no perfil (`meta_fbclid`, `meta_fbc`,
`meta_fbp`, `meta_click_captured_at`) na criação da conta, sem sobrescrever. Divide o `fbq` com o pixel
de cada seller (`src/lib/metaPixel.ts`), por isso a Velo só usa `trackSingle` e os
sellers só recebem nos IDs deles. O script sobe com `fbq.disablePushState = true`
para não contar visita sozinho a cada troca de rota.

**Números reais:** a edge function `landing-stats` devolve produtos ativos e
assinantes ativos. Precisa de `supabase functions deploy landing-stats
--no-verify-jwt`. Sem ela, a landing cai no endpoint `catalog` e mostra só o
total de produtos. O piso de assinantes para exibição fica em
`LANDING_MIN_ASSINANTES` (padrão 50).

---

## 12. Comandos Úteis

```bash
# Desenvolvimento local
npm run dev

# Build de produção
npm run build

# Deploy de Edge Function (via Supabase CLI)
supabase functions deploy <nome-da-function>

# Rodar migrations
supabase db push
```

---

## 13. Memória do projeto (cofre Obsidian)

O cofre `velo/` (na raiz do repositório) é a memória organizada do projeto: use-o para entender
e planejar sem reler o código inteiro.

**Antes de trabalhar:**
1. Leia `velo/00 Índice.md`.
2. Abra só as notas do assunto (normalmente 1 a 3).
3. Só então abra o código, e apenas os arquivos que a nota aponta em "Onde está no código".
   Não varra o projeto (grep/find amplo, pastas inteiras, relatórios antigos da raiz) sem motivo concreto.
4. Nota e código divergem? O código vale; corrija a nota.
5. Reembolso, cancelamento e padrões recentes: o `AGENTS.md` continua sendo a fonte mais atual;
   o cofre resume e aponta para ele.

**Ao terminar uma mudança relevante** (funcionalidade, tabela, migration, edge function, integração,
decisão ou bug):
- atualize as notas afetadas e a data em `atualizado:`;
- decisão nova → `velo/06 Decisões/`; bug → `velo/Bugs conhecidos.md`; pendência → `velo/Próximos passos.md`;
- nota nova entra no `velo/00 Índice.md`;
- no fim da resposta, diga em uma linha quais notas mudaram.
Ajustes triviais (texto, estilo) não precisam. Detalhes em `velo/Como manter o cofre.md`.

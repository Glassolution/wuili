---
data: 2026-12-15
status: no código, não publicado
fontes: [src/index.css, index.html]
---
# Inter no site inteiro

**Contexto:** a landing e o login foram refeitos em Inter leve (molde da Shopify). O painel continuava com títulos em Instrument Serif e texto em Hanken Grotesk, e o dono pediu "as novas fontes no site inteiro" (escolheu a Inter da landing, não a serifa do painel).
**Decisão:** **Inter** em toda a plataforma (landing, login, painel, modais, onboarding, configurações, admin antigo). Substitui [[Serifa nos títulos]].
- `src/index.css`: `html/body`, `h1–h6` (peso 550, porque a Inter pesa mais que o Hanken no mesmo número), `.dashboard-inter *` e `.btn-primary` em `"Inter Variable", "Inter", …`.
- Títulos de página do painel (`h1` em `.dashboard-inter` e a classe `velo-titulo`): `--velo-fonte-titulo` agora é Inter, **peso 360** e `letter-spacing -0.025em`, sem o `font-size-adjust` que a serifa pedia. A classe `velo-sem-serifa` continua valendo (nome antigo) para tirar a regra de um h1.
- Fontes fixadas em componentes trocadas por `font-sans`/Inter: Manrope (chat, CriarVideo, ResetPassword, PlanBadge, BrandMark…), Inter Tight (modais do ML e do tutorial), Plus Jakarta (AtlasChat, Avatares, Catálogo, OnboardingHome), Hanken (verificação ML) e a serifa do `OnboardingModal` (agora usa a variável).
- `index.html`: saíram do Google Fonts o Hanken Grotesk, a Instrument Serif e a Inter Tight (menos download no 4G).
**Exceção (18/12/2026, pedido do dono):** a barra de baixo do celular usa Plus Jakarta Sans (classe `velo-fonte-jakarta` em `src/index.css`) para ficar igual à referência.
**Fora:** as lojas dos sellers (modelos de loja, `store-templates`, `public-sales`, fontes escolhidas no `AtlasPalcoDoSite`) continuam com as fontes delas; por isso Geist, Plus Jakarta, Playfair e Poppins seguem no `index.html`. O admin novo segue na fonte do sistema (ver [[Painel admin]]).
**Não verificado:** o painel logado no navegador (sem conta de teste na sessão); conferido com uma réplica do Início dentro de `.dashboard-inter` e pelo build.

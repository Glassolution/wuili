---
data: 2026-12-02
status: no código
fontes: [src/lib/vendaNoMl.ts, supabase/functions/atlas-chat/vendaNoMl.ts, src/components/dashboard/AtlasAnuncioPronto.tsx]
---
# Pagamento no Publicar do anúncio

**Contexto:** o guia antigo do Atlas para vender no ML tinha 4 passos longos e pedia para conectar a conta do ML no meio. O formulário de publicação (`AtlasPublishComposer`) exigia o ML conectado antes de olhar o plano, então quem não tinha plano quase nunca chegava ao modal de pagamento.

**Decisão:** uma sequência curta, de 3 momentos, resolvida em código (sem modelo):
1. "Quero vender no ML" → **O que você quer vender?** com botões dos nichos que têm 16+ produtos com estoque. Se a frase já traz o nicho, pula este passo.
2. Vitrine do nicho (`open_showcase`), com a IA à vista ("Procurando no catálogo → Conferindo o estoque → Calculando a margem"). Se o nicho tem menos de 16 produtos, o Atlas avisa que tem pouca coisa e que completou com o que mais vende.
3. Produto escolhido → ação `ml_listing` → `AtlasAnuncioPronto`:
   - mostra os passos (li o produto, título, preço) e entrega um card limpo;
   - a descrição da IA (~20 s) começa em paralelo e é escrita dentro do card;
   - **Publicar** no plano grátis usa a única publicação gratuita da conta; depois dela, abre o modal de planos (`PlansUpgradeModal`), inclusive se o servidor responder `FREE_PUBLICATION_USED`;
   - com plano e sem ML → "Conectar agora"; com tudo → publica com as regras de sempre (`publicacaoMercadoLivre.ts`).
- O anúncio fica no `sessionStorage` (`velo_anuncio_ml_<id>`) para quem sai para pagar ou conectar voltar ao mesmo texto.
- No modo demo, Publicar sempre abre o modal e nunca publica.

**Por quê:** pagar acontece no momento de maior vontade (o anúncio pronto na tela), e conectar o ML fica para depois do pagamento, quando a pessoa já se comprometeu.

**Consequências:**
- O servidor trata a sequência antes do FAQ (que respondia "achar produto" só com um link). Produto escolhido na vitrine sempre vira `ml_listing`.
- O guia antigo ("Passo N de 4") continua só para conversas que já estavam nele e para "guia de iniciante".
- A regra fica em dois arquivos espelhados (front para o demo, `atlas-chat` para valer): mudou um, muda o outro.
Ver: [[Atlas]] · [[Publicação no Mercado Livre]] · [[Assinatura e checkout]] · [[Pagamento antes da conta de vendedor]]

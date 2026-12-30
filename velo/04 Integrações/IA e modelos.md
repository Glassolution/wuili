---
atualizado: 2026-12-30
fontes: [supabase/functions/*]
---
# IA e modelos

Dois caminhos:
- **Gemini direto** (secret `GEMINI_API_KEY`): `support-assistant` (function calling), `chat` (descrições).
- **Lovable AI Gateway** (`ai.gateway.lovable.dev`, modelos `google/gemini-*`): `atlas-chat`, geração de imagens (`gemini-*-image`), páginas e textos.

Modelos citados no código (nov/2026): `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-3.x-flash`, `gemini-3-pro-image`. Procure `gemini-` antes de trocar.

Regras: a IA nunca promete reembolso nem manda link livre da Central → [[Suporte com IA]]; cotas por plano → [[Planos e preços]].

## 09/12 — Principal de anúncio gerada sob demanda
- **Fotos só com Gemini (29/12/2026, regra do dono).** A principal é criada a partir da foto real por `_shared/geminiFotoPublicacao.ts`: `gemini-3-pro-image` e, se o modelo for aposentado (404) ou recusar o pedido (400), `gemini-3.1-flash-image` e `gemini-2.5-flash-image`. Mesmo endpoint do `generate-product-image` (`/v1/images/generations` com `messages`). Crédito, limite, 5xx ou sem resposta nunca tentam outro modelo, para não cobrar duas vezes. Antes era `openai/gpt-image-2.5-sunburst`. Não há geração em lote nem em `validate_only`.
- O resultado é guardado no Storage e passa pela revisão Gemini 3.8 já existente. Resultado incerto não é reenviado; foto concluída é reutilizada por todos os vendedores do produto, sem nova cobrança (30/12/2026). Detalhes em [[Publicação no Mercado Livre]].
- Títulos variados usam o `chat` existente (`product_title`, Gemini direto), sem trocar modelo nem criar outro caminho de IA.

## 16/11 — Reserva da validação de fotos
- Novas análises usam somente `google/gemini-3.8-flash`. Ao faltar crédito Lovable, `ml-vision-request.ts` chama Gemini direto com `GEMINI_API_KEY`, a mesma chave/provedor do `support-assistant`, sem consumir créditos Lovable.
- Teste real com imagem sintética e sem banco confirmou que a reserva direta também respondeu 402 por saldo pré-pago Google esgotado. Não houve nova tentativa nem troca de modelo; a fila permanece pendente até a IA voltar.

Ver também: [[Atlas]].

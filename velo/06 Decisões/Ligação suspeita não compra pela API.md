---
fontes: [supabase/functions/_shared/c7EmConferencia.ts, supabase/functions/_shared/c7Suspeita.ts, supabase/functions/_shared/c7Conferencia.ts, supabase/functions/_shared/c7Suspeita.test.ts, supabase/functions/c7-ligacao-admin, src/pages/admin/AdminC7LinkPage.tsx]
atualizado: 2026-12-29
---
# Ligação suspeita não compra pela API

**Decisão (dono, 29/12/2026):** produto com `c7_preco_revisao` aberto e aumento **acima de 60%** não é comprado pela API, nem no automático. O pedido mostra "Comprar no fornecedor" com aviso curto. O produto continua ligado e o estoque segue sincronizando.

- Regra em `ligacaoSuspeita` (`_shared/c7Suspeita.ts`), usada em `ligacaoDoItem` e `itensParaC7`: motivo `ligacao_em_conferencia`. Um item suspeito segura o envio inteiro. A fila confere de novo antes do `POST /pedidos` e devolve a reserva.
- **Exceção de propósito:** compra em `enviando` (repetição com a mesma chave) segue, porque o pedido pode já existir na C7.
- **Admin › Ligação C7 › Ligações para conferir:** compara cada variação com o seu par. "Ligação certa (aprovar preço)" recusa se o preço mudou (409); "Trocar variação"; "Desligar" grava `c7_desligado_em` e a sync não religa sozinha (ligar à mão limpa).
- Desligar o interruptor do preço VIP não apaga uma revisão suspeita.

## O alarme engana em produto com variações
A sync compara o **maior** preço da C7 com o custo **base** (o menor) da Velo. SanDisk, SSD Kingston e HD Seagate caíram aqui assim, com as ligações por variação coerentes. A tela avisa quando cada variação bate com o seu par.

## Variações diferentes no mesmo item da C7
**Decisão (dono, 29/12/2026, "tirar da API"):** produto com 2+ variações da Velo no mesmo produto/opção da C7 também sai da compra pela API, até o admin confirmar um por um. Qualquer variação vendida compraria a mesma coisa. Em 29/12: 57 ativos, 29 com estoque.

- Regra em `_shared/c7EmConferencia.ts` (`ligacaoEmConferencia` junta os dois casos). Valor repetido, variação sem par e opções diferentes da C7 não contam.
- "Ligação certa" grava em `catalog_products.c7_variacoes_ok` (0118) o **retrato** da ligação confirmada (variação → produto/opção). Mudou o produto da C7 ou entrou variação nova: o retrato não bate e volta a conferir.
- Com preço suspeito junto, "Ligação certa (aprovar preço)" resolve os dois.
- A ficha do produto mostra o link do fornecedor nesses casos. A lista de publicações e o Atlas só olham o preço; no pedido o botão certo sempre aparece.

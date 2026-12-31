---
fontes: [supabase/functions/_shared/c7EmConferencia.ts, supabase/functions/_shared/c7Suspeita.ts, supabase/functions/_shared/c7Conferencia.ts, supabase/functions/_shared/c7Suspeita.test.ts, supabase/functions/_shared/c7Sugestao.ts, supabase/functions/c7-ligacao-admin, src/pages/admin/AdminC7LinkPage.tsx]
atualizado: 2026-12-31
---
# Ligação suspeita não compra pela API

**Decisão (dono, 29/12/2026):** produto com `c7_preco_revisao` aberto e aumento **acima de 60%** não é comprado pela API, nem no automático. O pedido explica o motivo e deixa o fornecedor em "Outras opções". O produto continua ligado e o estoque segue sincronizando.

- Regra em `ligacaoSuspeita` (`_shared/c7Suspeita.ts`), usada em `ligacaoDoItem` e `itensParaC7`: motivo `ligacao_em_conferencia`. Um item suspeito segura o envio inteiro. A fila confere de novo antes do `POST /pedidos` e devolve a reserva.
- **Exceção de propósito:** compra em `enviando` (repetição com a mesma chave) segue, porque o pedido pode já existir na C7.
- **Admin › Ligação C7 › Ligações para conferir:** compara cada variação com o seu par. "Ligação certa (aprovar preço)" recusa se o preço mudou (409); "Trocar variação"; "Desligar" grava `c7_desligado_em` e a sync não religa sozinha (ligar à mão limpa).
- Desligar o interruptor do preço VIP não apaga uma revisão suspeita.

## Custo e alerta são por variação
**Decisão (dono, 29/12/2026):** cada variação é comparada com o preço do **seu** par (`calcularAtualizacao` em `_shared/c7Sync.ts`). Antes a sync comparava a mais cara da C7 com a mais barata da Velo, e SanDisk, SSD Kingston e HD Seagate caíram aqui sem motivo; saem sozinhos na sync completa.

- Só a variação que mudou mais de 30% fica segurada (`c7_preco_revisao.variacao` diz qual; aumento vem antes de queda). As outras atualizam.
- Custo do **produto** (anúncio sem variação) = a variação ligada **mais barata**, nunca a mais cara. A que está em revisão conta com o custo de hoje.
- Variação sem par não herda mais o preço de outra. O `ml-sync-stock` usa o custo da variação ligada por opção **ou** por produto próprio.

## Variações diferentes no mesmo item da C7
**Decisão (dono, 29/12/2026, "tirar da API"):** produto com 2+ variações da Velo no mesmo produto/opção da C7 também sai da compra pela API, até o admin confirmar um por um. Qualquer variação vendida compraria a mesma coisa. Em 29/12: 57 ativos, 29 com estoque.

- Regra em `_shared/c7EmConferencia.ts` (`ligacaoEmConferencia` junta os dois casos). Valor repetido, variação sem par e opções diferentes da C7 não contam.
- "Ligação certa" grava em `catalog_products.c7_variacoes_ok` (0118) o **retrato** da ligação confirmada (variação → produto/opção). Mudou o produto da C7 ou entrou variação nova: o retrato não bate e volta a conferir.
- Com preço suspeito junto, "Ligação certa (aprovar preço)" resolve os dois.
- **Mudou em 31/12/2026:** várias variações da Velo no mesmo item da C7 não barram mais; o vendedor escolhe ao pagar → [[Compra pela API da C7]]. Só o preço suspeito barra.

## Sugestão por variação (29/12/2026)
Em "Ligações para conferir", cada variação ganha uma sugestão com certeza (alta, média, baixa). Cálculo puro em `_shared/c7Sugestao.ts`; lê a lista da API só com GET.

- **Fica no item atual**, **Trocar para**, **Cor sortida (mesmo item)**, **Sem par na C7** (estoque zero só dela) ou **Escolha à mão**, quando nada é seguro (metragem, voltagem, quantidade sem preço que prove).
- Provas: SKU, GTIN, foto, cor/tamanho no nome, preço. Nome parecido sozinho nunca dá certeza alta. Código de modelo diferente (WS-887 × WS-889) nunca casa. Tamanho e quantidade nunca viram "sortida". Item já usado por outro produto da Velo não é sugerido.
- **Nada é aplicado sozinho.** "Aplicar sugestões" é por produto, pede confirmação e a função recalcula: mudou algo, devolve 409. Com variação em "Escolha à mão", o botão não aparece.
- "Cor sortida" não muda o texto do anúncio: a tela só avisa quantos precisam dizer "cor sortida".
- Até aplicar ou confirmar, o produto segue fora da compra pela API (coberto em `c7Sugestao.test.ts`).
- Variações no mesmo item dividem um estoque só: a soma do produto conta o item uma vez.

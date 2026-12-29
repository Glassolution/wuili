---
fontes: [supabase/functions/_shared/c7Suspeita.ts, supabase/functions/_shared/c7Conferencia.ts, supabase/functions/_shared/c7Suspeita.test.ts, supabase/functions/c7-ligacao-admin, src/pages/admin/AdminC7LinkPage.tsx]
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

## Risco que esta regra não cobre
56 produtos ativos (28 com estoque; 12 com preço diferente por variação) têm 2+ variações na Velo ligadas a **um só** produto da C7, sem id de variação: qualquer variação vendida compra a mesma coisa. Levantado em 29/12, bloqueio não decidido → [[Próximos passos]].

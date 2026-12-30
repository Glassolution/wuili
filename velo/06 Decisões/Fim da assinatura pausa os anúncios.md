---
atualizado: 2026-12-29
fontes: [drizzle/migrations/0116_fim_da_assinatura.sql, supabase/functions/assinatura-encerramento, supabase/functions/_shared/assinaturaFim.ts]
---
# Fim da assinatura pausa os anúncios

**Decisão do dono (28/12/2026):** plano acabou → a Velo **pausa** (nunca encerra) os anúncios no ML com `paused_reason = 'assinatura_encerrada'` e desconecta o ML quando não houver pedido em aberto. Automação em anúncio só para quem tem plano.

## Quem tem plano
Regra única no banco: `assinatura_situacao(p_user)`, `usuarios_com_plano()`, `usuario_tem_plano()`.
- **ativo:** active, trialing, cancel_scheduled até o fim, vitalício e admins. Cartão e provedores antigos: vale o status, mesmo com a data vencida (quem expira é a auditoria de hora em hora).
- **Pix** é pagamento único: acaba 3 dias depois do fim do período.
- **tolerancia:** past_due por 3 dias (`subscriptions.past_due_em`, gravado por trigger) e pending_regularization.
- **encerrada:** o resto que já foi pago um dia; reembolso aprovado com `keep_access = false` vale na hora. Checkout nunca pago não conta.
- Se a consulta falhar, nenhuma automação mexe em anúncio.

## Fluxo (`assinatura-encerramento`, cron de 10 min)
1. Avisa 3 dias antes, no dia da falha do pagamento e na pausa (app + e-mail; `assinatura_avisos` garante um envio só).
2. Pausa em blocos de 20, conferindo o plano antes de cada bloco. O que a pessoa já tinha pausado fica sem o nosso motivo.
3. Desconecta por `desconectar_ml_sem_plano()`: confere na hora plano, pedido em aberto, anúncio no ar e 24 h desde a pausa.
4. Voltou e reconectou: chama `ml-sync-stock { userId }`, que acerta o preço, depois estoque, e só então reativa.
- **Pedido em aberto:** venda do ML não entregue/cancelada nos últimos 60 dias, compra C7 em andamento ou aviso de venda na fila. Sem o corte de 60 dias, vendas antigas sem status de entrega prenderiam a conta para sempre.
- Reembolso aprovado chama a função na hora (`acao: "usuario"`). Antes o `admin-refund-action` encerrava os anúncios.

## Contas antigas
Quem já estava sem plano na migration entra como `antiga`: nada acontece até o dono clicar em **Desconectar em lotes** (/admin/consulta). Só desconecta, 50 por rodada; os anúncios não são tocados.
Simulação de 28/12: 1.452 contas ligadas, 866 com anúncio, 8.937 anúncios; token válido 422, renovável 940, vencido 90; 61 com pedido em aberto. 45 delas nunca tiveram plano pago.

## Preço recusado pelo ML
O anúncio não é mais pausado. `user_publications.preco_recusado_em/_custo` e `preco_sugerido` alimentam o aviso; um aviso por custo novo e nova tentativa a cada 24 h (`_shared/precoRecusado.ts`). Ajuste feito pela pessoa, na Velo ou no ML, encerra o aviso.

Ver: [[Assinatura e checkout]], [[Cancelamento e reembolso]], [[Mercado Livre]].

- **Simulação das contas antigas (29/12/2026):** falhava por tempo; reescrita na 0119. Só lê, não libera nem desconecta.

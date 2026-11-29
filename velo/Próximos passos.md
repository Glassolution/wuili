---
atualizado: 2026-11-29
---
# Próximos passos

## Teste sem Vitalício (20/11 → ~04/12)
- [x] Vitalício escondido da venda com `LIFETIME_PLAN_ENABLED = false` → [[Planos e preços]]
- [ ] Em ~04/12, comparar a conversão com as 2 semanas anteriores e decidir: manter fora ou voltar para `true`

## Purchase da Meta pelo servidor (18/11)
- [x] Navegador usa `purchase_<sid>` e guarda o clique (`velo_meta_click`) → [[Pixels e medição]]
- [x] Lovable sincronizou as colunas `meta_*` em `types.ts` (merge c62356b0)
- [x] Gravar `velo_meta_click` no perfil na criação da conta (só se vazio)
- [ ] Conferir numa conta real criada por `?fbclid=` que as colunas `meta_*` foram preenchidas (RLS)
- [ ] Ligar o envio do Purchase no `validapay-webhook`
- [x] `/assinatura/confirmada` só dispara Purchase com a assinatura do `sid` em `active` (18/11)
- [ ] Pix que demora mais de 30 s: Purchase do navegador não sai; fica só o do servidor (quando ligado)

## Founder Mode — proposta da etapa 1 (09/11)
- [x] Reconferir histórico 0000–0050 e preparar recuperação seletiva, sem reaplicar
- [x] Propor acesso próprio, aquisição atômica e consultas agregadas fechadas → [[Founder Mode isolado]]
- [ ] Integrar ao design original — aguarda arquivos Founder Mode do Mac
- [ ] SQL completo, implementação e testes isolados após revisão da proposta; sem autorização de migration/deploy nesta etapa

## Publicar o novo fluxo de reembolso e da Central
- [x] Código na `main` do GitHub (08/11)
- [x] Coleções novas da Central aplicadas (`drizzle/migrations/0049`, Lovable)
- [x] Lovable aplicou a `0050` e publicou as 14 funções (incluindo `refund-assistant`)
- [ ] Publicar o site na Lovable (até lá, `/ajuda/reembolso` mostra "Artigo não encontrado" no endereço publicado)
- [ ] Conferir em produção: link no artigo, atendimento `/ajuda/reembolso` com IA real, envio, histórico, admin, respostas fixas do chat

## Atendimento de reembolso com IA (feito no local, 08/11)
- [x] Artigo completo de reembolso na migration `20261107120000` (marcador `[[atendimento-reembolso]]`)
- [x] Tela/rota `/ajuda/reembolso` (chat próprio, exige login), link discreto no artigo `pedir-reembolso`, `RefundRequestForm` removido
- [x] Função `refund-assistant` + `_shared/refundAssistant.ts` (8 testes); IA propõe, cliente confirma no cartão, `request-refund` envia
- [x] `refundPolicy.ts` e respostas fixas do `support-assistant` falam em atendimento, não formulário
- [x] Bullet de atualização do reembolso acrescentado no `AGENTS.md`
- [ ] Testar com o Gemini de verdade depois do deploy (no local foi testado com a função simulada)

## Pagamentos (auditoria out/2026)
- [ ] ETAPA 3: expiração em modo simulação + aviso de 7 dias para migrados — aguarda aprovação
- [ ] Monitorar se algum webhook real foi recusado com 401
- [ ] Resolver Stripe (2 ativas) e MP (2 preapprovals) → [[Bugs conhecidos]]
- [ ] Apagar `validapay-overdue-check` após o diagnóstico

## Produto
- [ ] Completar opções de anúncios antigos: preparar estratégia para itens `family_name` (recriar ou anúncios separados), preservando vendas e evitando duplicatas. A prévia de 10 em 29/11 encontrou 40 opções ausentes e nenhum item elegível para PUT direto; nenhum anúncio foi alterado
- [ ] Repor saldo pré-pago do Google da `GEMINI_API_KEY`: a reserva direta da validação de fotos respondeu 402 em 16/11; fila continua aguardando, sem trocar modelo nem publicar sem veredito
- [ ] Decidir se os lembretes de conta ML pendente também vão por e-mail → [[Pagamento antes da conta de vendedor]]
- [ ] Conferir conversa real e cartão de reembolso no suporte admin (faltou acesso de admin)
- [ ] Reconferir os achados de ago/2026 listados em [[Bugs conhecidos]]

## Documentação
- [x] Corrigir §1–2 do `CLAUDE.md` (Vite, não Next.js) — feito em 2026-11-08
- [ ] Completar notas com o que surgir: crons exatos (`cron.job`), policies RLS das tabelas centrais
- Reexecutar `admin-close-aliexpress-listings` (execute, `retry_failed: true`) para os 32 anúncios AliExpress de vendedores com conexão ML expirada quando reconectarem, e para os 49 em análise caso o ML os reative.

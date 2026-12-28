---
atualizado: 2026-12-28
fontes: [src/pages/admin/AdminC7WalletPage.tsx, supabase/functions/c7-carteira-admin/index.ts, supabase/functions/c7-sync-catalogo/index.ts, drizzle/rodada4/c7_faq_fluxo_api.sql, drizzle/rodada4/consultas_lancamento.sql]
---
# Roteiro do lançamento da compra pela API (Rodada 4)

Passo a passo do dia em que a compra pela API abre para todos os planos → [[Compra pela API da C7]]. Tudo fica em **Admin › Carteira C7 › Lançamento** (checklist + botões; a aba some quando tudo fica pronto) e **Resumo** (Quem vê a compra pela API). Consultas de conferência (só leitura): `drizzle/rodada4/consultas_lancamento.sql` (os números abaixo, "consulta N", são as seções do arquivo).

**Quando:** dia útil, de manhã (antes do lote das 11h/12h), e não na sexta (dia de pagar saques). Nada liga sozinho.

## Véspera
- Lovable publica `c7-carteira-admin`, `support-assistant` e `atlas-chat` (os textos novos só aparecem para quem tem a API liberada, hoje só admin).
- Itens 3 e 4 do checklist (chaves extras de recarga e atlas-chat publicado) prontos.

- **Colchão da Velo** (0110, 24/12): migration aplicada e funções publicadas. Desde a 0112 (28/12) é o Saldo Velo da conta do dono: manter pelo menos R$ 100 lá; sem saldo, o reembolso aprovado fica "a entrar".

## No dia, em ordem
0. **Saúde:** Resumo com Conferência verde, "Livro-caixa confere" e sem aviso de sync de reserva. Consulta 0 (`reserva_ativa = false`, `ultimo_completo_em` de menos de 26 h).
1. **Bot de compra:** removido em 22/12 (o `dropship-worker` e a tela Automação BOT saíram; nunca comprou nada). Nada a fazer neste passo.
2. **Preço VIP:** liga **Preço VIP da API**. Conferir depois de 10 a 20 min: consulta 2 e o custo de 2 ou 3 produtos ligados no Catálogo. Desfazer: desligar; o custo DROPSHIPPING volta na próxima rodada completa do scraper, **desde que o "Scraper só de reserva" esteja desligado** (por isso o VIP vem antes dele).
3. **Criar produtos pela API:** **Simular criação** → conferir "para criar", bloqueados, de fora e exemplos (custo, estoque, fotos) → ligar **Criar produtos pela API** → **Criar agora** (até 200 por vez; repetir até não sobrar). "Sincronização rodando agora" = esperar 1 ou 2 min. Conferir: consulta 3. Desfazer: desligar o interruptor (para de criar); tirar do catálogo os criados hoje só com prompt à Lovable e só se nenhum vendedor já publicou (ver prompts).
4. **Scraper só de reserva:** liga. Conferir: consulta 0 e, no log do `scrape-c7drop`, a próxima rodada responde "pulado". Desfazer: desligar.
5. **Tirar do catálogo os não ligados:** **Simular** → sem aviso vermelho (sync em dia) e números que fazem sentido → **Retirar** (bloqueado no servidor se a sync estiver de reserva ou sem leitura completa em 26 h). Conferir: consultas 4 (ativo + não ligado = 0), 5, 5b (zera em até ~30 min, pelo `ml-sync-stock`) e 5c. Desfazer: **Desfazer retirada** (volta os produtos da última retirada; anúncios voltam ao ar sozinhos quando há estoque; aviso "Produto voltou ao catálogo").
6. **FAQ:** prompt da Lovable (abaixo). A migration guarda antes uma cópia dos 14 artigos (`help_articles_backup_rodada4`). Conferir: item "FAQ do fluxo novo" ✓, consulta 6 (`faq_novo = true`, backup 14) e abrir /ajuda/pos-venda/pos-venda-fluxo. Desfazer: prompt de restaurar.
7. **Compra para todos:** logo depois do FAQ, Resumo › **Quem vê a compra pela API** › marcar **Plano Base, Plano Pro e Plano Business** (Admins pode ficar) › **Salvar público** (os três planos = todos, inclusive quem está sem plano ativo). Dá para abrir aos poucos: só um plano ou uma lista de vendedores por e-mail. Conferir: consulta 0 (`compra_api_grupos` com os 4, `compra_api` = todos); checklist todo ✓; um vendedor vê **Pagar**; consultas 7, 8, 9 e 11 ao longo do dia; às 12h05, consulta 7b vazia (a fila andou). Desfazer: desmarcar os planos e deixar só **Admins** (pedidos já pagos seguem na fila) e, se ficar desligado mais de um dia, restaurar o FAQ.
8. **Depois:** `reembolso_automatico` continua desligado (decisão do dono depois do lançamento; sem teto desde a 0108: resumo às 20h e alerta fora do normal); `credito_automatico` já está ligado. Sexta: Pendências › Saques da semana; depois C7 › Retirada da ValidaPay.

## Prompts da Lovable
- **FAQ:** criar a migration com o SQL de `drizzle/rodada4/c7_faq_fluxo_api.sql` (próximo número) e aplicar; não mexer em outros artigos nem em RLS.
- **Restaurar FAQ:** `UPDATE public.help_articles h SET title = b.title, summary = b.summary, content = b.content, updated_at = now() FROM public.help_articles_backup_rodada4 b WHERE h.slug = b.slug;`
- **Tirar os criados hoje (emergência):** só os `external_id LIKE 'c7-%'` criados hoje **sem** publicação em `user_publications`: `is_active = false` (nunca `is_blocked`).

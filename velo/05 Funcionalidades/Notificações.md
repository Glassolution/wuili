---
atualizado: 2026-11-29
fontes: [src/pages/dashboard/NotificacoesPage.tsx, src/lib/notifications.ts]
---
# Notificações

Página `/dashboard/notificacoes` (29/11/2026, pedido do dono, modelo "Notifications" do TeamTask). Item "Notificações" da sidebar leva para cá (antes ia para a aba Notificações das Configurações, que continua existindo). Sem caixa com borda em volta: seções separadas por filetes.

- **Recebidas** (padrão): lista real da tabela `notifications` (50 por vez, "Carregar mais"), filtros Todas / Não lidas / por assunto (só os que têm aviso), "Marcar todas como lidas", ponto azul nas não lidas; clicar marca como lida e abre o `action_url` (interno navega, http abre em nova aba). Chave de cache começa com `["notifications", userId]`, então o tempo real e o sino atualizam a lista.
- Assunto vem do `type` gravado pelas funções: vendas (`new_sale`), pedidos (`order_in_transit`), anúncios (`product_*`, `publication_*`, `ml_seller_pending`), reembolsos (`refund`), assinatura (`subscription`), suporte (`support*`); o resto (`warning`, `ml_reconnect_required`, `supplier_account`, `system`) é "Avisos da conta".
- **Preferências** (`?aba=preferencias`): "Por onde avisar" = lista (sempre ligada), aviso na tela (`screen_banner`) e som (`notification_sound`), respeitados no `NotificationBannerStack`; "Sobre o que avisar" = caixinhas por evento, em grupos, incluindo `refund_update` e `subscription_update` (novos). Avisos importantes da conta ficam sempre ligados. Desmarcar um evento só tira o aviso da tela; a lista guarda tudo.
- Preferências gravam em `profiles.notification_preferences` (jsonb; sem migration) com cópia em `localStorage` (`velo_notification_preferences:<id>`).
- Não existe envio por e-mail nem celular desses eventos, por isso a página não oferece esses canais.

Ver também: [[Frontend]], [[Tabelas - Usuários e acesso]].
- As preferências (`PreferenciasDeNotificacao`, exportada de `NotificacoesPage.tsx`) aparecem também em Configurações › Notificações (29/11/2026); a aba antiga com a lista simples saiu.

---
atualizado: 2026-12-06
fontes: [AGENTS.md, supabase/functions/AGENTS.md]
---
# Suporte com IA

- **WhatsApp no painel (06/12/2026):** balão verde com ícone do WhatsApp em `WhatsAppSupportBubble.tsx`, montado no `DashboardLayout` para computador, celular e página própria de Configurações. Abre `wa.me/551152970385` em nova aba com uma saudação pronta; só a pessoa envia a mensagem. Não cria ticket, não substitui o Tilo nem altera o suporte em Configurações. Fica acima da navegação inferior e abaixo das janelas do app.

- **Por onde o cliente abre** (29/11/2026, pedido do dono): o balão flutuante (`SupportFloatingWidget`) saiu do painel (o arquivo ficou, sem uso). Agora são dois caminhos:
  1. **Pelo Tilo**: `src/lib/tiloSuporte.ts` (`intencaoDeSuporte`, testes em `tiloSuporte.test.ts`). Pedido direto ("quero falar com o suporte", "abre um chamado", "falar com um humano") responde na hora, sem IA nem cota, com o cartão "Abrir atendimento"; relato de problema ("deu erro", "não está carregando") recebe a resposta normal do Tilo e o mesmo cartão junto. "Suporte" sozinho não basta quando a frase fala de produto ("suporte de celular"). Reembolso/cancelamento não contam como problema (→ [[Reembolso só pela Central de Ajuda]]). O cartão (`TiloAbrirSuporte.tsx`, ação `open_support` no `AtlasChatContext`, `AtlasDockPanel` e `AtlasChatPage`) só abre com o clique: `createSupportTicket` com categoria/assunto deduzidos da mensagem (mensagem curta leva junto o último relato da pessoa), e-mail aos admins, vira "Atendimento aberto · SR#…" com "Ver atendimento". Vale também no modo demonstração local.
  2. **Configurações › Suporte** (`SupportTab`, `/dashboard/configuracoes?tab=Suporte`, constante `ROTA_DO_SUPORTE`). O botão "Suporte" da barra do topo em Projetos leva para lá. Desde 30/11/2026 a aba é simples (pedido do dono): à esquerda "Fale com o time da Velo" com três linhas de como funciona; à direita um formulário cinza com "Sobre o quê?" (categoria) e "Sua dúvida" e o botão preto "Enviar" (Cmd/Ctrl+Enter). O assunto do ticket sai da primeira linha da dúvida (`assuntoDaDuvida`, até 80 caracteres). Ao enviar, o chat do atendimento abre ali mesmo, dentro do modal das Configurações (`ConversaDoAtendimento`, com "Voltar"); abaixo do formulário fica a lista "Seus atendimentos". Saíram o FAQ, a busca, a exportação e o modal de chat separado.
- Aviso de resposta do time: `AvisoDeRespostaDoSuporte.tsx` (no `DashboardLayout`, sem tela) escuta o atendimento ativo, toca o som e mostra um aviso com "Ver"; não avisa na própria aba Suporte. Ticket fechado limpa o atendimento ativo.
- Gatilho no banco aciona `support-assistant` (Gemini com function calling).
- Respostas **fixas** para cancelamento (`ORIENTAR_CANCELAMENTO`) e reembolso dentro do prazo (`ORIENTAR_REEMBOLSO`); o chat não faz nem nega reembolso → [[Reembolso só pela Central de Ajuda]].
- Navegação: mapa verificado de páginas públicas (`_shared/supportNavigation.ts`) — perguntas só de "onde fica" não pedem diagnóstico nem humano.
- Escalonamento humano: `needs_human`; admin responde em `/admin/suporte` (`admin_reply`). Avisos internos: `support_messages.internal`.
- `needs_human` não interrompe a IA: ela atende até resposta pública do admin, pausa manual ou fechamento. O envio reconfere esses estados para evitar resposta após o humano assumir.
- Histórico completo orienta a IA; apenas repetições consecutivas da última resposta (incluindo suas partes) são suprimidas no envio. Orientações antigas podem voltar após outra resposta. Aviso de espera só no primeiro encaminhamento.
- Não lido: calculado no banco → [[Não lido do suporte calculado no banco]].
- Lista admin: RPC paginada (abertos + 50 fechados), histórico só do ticket aberto, polling pausa com aba oculta.
- **WhatsApp de atendimento da Velo (02/12/2026): (11) 5297-0385** (WhatsApp Business, `wa.me/551152970385`; antes (47) 99928-6334). Aparece no botão do `/vender` (`src/components/vender/contatoDoFunil.ts`), em `/assinatura/confirmada`, em `RegularizePaymentPage` (sem rota no `App.tsx` hoje) e no e-mail de regularização (`supabase/functions/_shared/regularization-email.ts`, vale depois de republicar a `regularize-subscriptions`).
- Admin também puxa conversa: o botão "Contatar" de `/admin/reembolsos` (`src/components/admin/BotaoContatoCliente.tsx`) oferece WhatsApp (wa.me com `profiles.whatsapp`) ou ticket. O ticket sai em nome do cliente, sem IA, categoria `reembolso`, com a mensagem como `sender: "admin"`; sempre abre ticket novo, nunca reaproveita um aberto. `/admin/suporte?ticket=<id>` abre direto esse ticket.

Front: `src/lib/support.ts`, `supportUnread.ts`, `supportLinks.tsx`. Tabelas: [[Tabelas - Suporte e Central de Ajuda]].

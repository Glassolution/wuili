---
atualizado: 2026-11-29
fontes: [AGENTS.md, supabase/functions/AGENTS.md]
---
# Suporte com IA

- **Por onde o cliente abre** (29/11/2026, pedido do dono): o balão flutuante (`SupportFloatingWidget`) saiu do painel (o arquivo ficou, sem uso). Agora são dois caminhos:
  1. **Pelo Tilo**: `src/lib/tiloSuporte.ts` (`intencaoDeSuporte`, testes em `tiloSuporte.test.ts`). Pedido direto ("quero falar com o suporte", "abre um chamado", "falar com um humano") responde na hora, sem IA nem cota, com o cartão "Abrir atendimento"; relato de problema ("deu erro", "não está carregando") recebe a resposta normal do Tilo e o mesmo cartão junto. "Suporte" sozinho não basta quando a frase fala de produto ("suporte de celular"). Reembolso/cancelamento não contam como problema (→ [[Reembolso só pela Central de Ajuda]]). O cartão (`TiloAbrirSuporte.tsx`, ação `open_support` no `AtlasChatContext`, `AtlasDockPanel` e `AtlasChatPage`) só abre com o clique: `createSupportTicket` com categoria/assunto deduzidos da mensagem (mensagem curta leva junto o último relato da pessoa), e-mail aos admins, vira "Atendimento aberto · SR#…" com "Ver atendimento". Vale também no modo demonstração local.
  2. **Configurações › Suporte** (`SupportTab`, `/dashboard/configuracoes?tab=Suporte`, constante `ROTA_DO_SUPORTE`). O botão "Suporte" da barra do topo em Projetos leva para lá.
- Aviso de resposta do time: `AvisoDeRespostaDoSuporte.tsx` (no `DashboardLayout`, sem tela) escuta o atendimento ativo, toca o som e mostra um aviso com "Ver"; não avisa na própria aba Suporte. Ticket fechado limpa o atendimento ativo.
- Gatilho no banco aciona `support-assistant` (Gemini com function calling).
- Respostas **fixas** para cancelamento (`ORIENTAR_CANCELAMENTO`) e reembolso dentro do prazo (`ORIENTAR_REEMBOLSO`); o chat não faz nem nega reembolso → [[Reembolso só pela Central de Ajuda]].
- Navegação: mapa verificado de páginas públicas (`_shared/supportNavigation.ts`) — perguntas só de "onde fica" não pedem diagnóstico nem humano.
- Escalonamento humano: `needs_human`; admin responde em `/admin/suporte` (`admin_reply`). Avisos internos: `support_messages.internal`.
- `needs_human` não interrompe a IA: ela atende até resposta pública do admin, pausa manual ou fechamento. O envio reconfere esses estados para evitar resposta após o humano assumir.
- Histórico completo orienta a IA; apenas repetições consecutivas da última resposta (incluindo suas partes) são suprimidas no envio. Orientações antigas podem voltar após outra resposta. Aviso de espera só no primeiro encaminhamento.
- Não lido: calculado no banco → [[Não lido do suporte calculado no banco]].
- Lista admin: RPC paginada (abertos + 50 fechados), histórico só do ticket aberto, polling pausa com aba oculta.

Front: `src/lib/support.ts`, `supportUnread.ts`, `supportLinks.tsx`. Tabelas: [[Tabelas - Suporte e Central de Ajuda]].

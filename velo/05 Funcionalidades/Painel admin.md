---
atualizado: 2026-12-03
fontes: [src/App.tsx, AGENTS.md, roadmap.md, src/components/admin/AdminShell.tsx, src/components/admin/AdminAtelier.tsx]
---
# Painel admin

`/admin/*`, guardado por `AdminRoute` + `is_admin()`.

| Tela | Para quê |
|---|---|
| `usuarios` | Paginação no servidor, abas/busca/contadores → [[Admin paginado no servidor]] |
| `suporte` | Tickets → [[Suporte com IA]] |
| `reembolsos` | Pedidos de reembolso → [[Cancelamento e reembolso]] |
| `vendas`, `rastreio`, `automacao-bot` | Pedidos e bot → [[Pedidos e dropshipping]] |
| `comissoes` | Afiliados → [[Afiliados]] |
| `central-de-ajuda` | Artigos → [[Central de Ajuda]] |
| `assistente-ia`, `evidencias`, `consulta`, `painel`, `dashboard`, `reporting` | Diagnóstico, evidências, métricas |

- Arquivos `*Old.tsx` são versões antigas; `*RoutePage.tsx` escolhe qual renderizar.
- Escopo da Fase 1 do admin: não mexer em Suporte, Reembolsos e pagamentos junto.

## Visual da versão nova (desenho "atelier", dez/2026)
- Duas versões: `velo:admin-panel-style` no localStorage = `old` → `OldAdminShell` + páginas `*Old` (intocadas); senão a nova (`AdminFrame` em `AdminShell.tsx`). Troca em Configurações ou no cartão "Painel clássico" da sidebar.
- Nova: sem barra escura no topo; tema **preto (noturno) é o padrão**, `velo:admin-theme=light` liga o claro.
- `AdminNewSidebar` (desenho limpo, ícones `hugeicons-react`, fonte Inter): painel com margem e borda fina. Topo: marca "Velo Admin" (clique abre menu: Voltar à Velo, Abrir painel clássico) e botão de recolher para trilho de ícones (`velo:admin-nav-rail`). Busca com ⌘K ou `/`. Três grupos sem divisórias, rótulo em maiúsculas: MENU PRINCIPAL (Visão geral, Vendas, Financeiro → Afiliados/Reembolsos, Usuários, Suporte), FERRAMENTAS (Assistente IA, Rastreio, Evidências, Consulta, Automação BOT, AliExpress) e GERAL (Central de ajuda, Aparência, Sair). Contadores: Suporte = tickets não lidos (bolinha laranja); Usuários = contas criadas hoje em `profiles` (número discreto). O sino fica no canto superior direito da área principal.
- Cartão "Concluir configuração" (`AdminSetupCard` + `src/lib/adminSetup.ts`), card sóbrio no pé da sidebar: mostra o próximo de 4 passos reais (avisos de venda no computador, venda de teste, escolher o tema, usar a busca), com Pular e o botão da ação. Some quando todos terminam ou em "Pular" (`velo:admin-setup-hidden`), e em telas com menos de 880px de altura. Verificação em duas etapas não existe no app (precisaria de mudança no login).
- Peças visuais em `src/components/admin/AdminAtelier.tsx`; estilos em `src/styles/admin-atelier.css`, todos sob `.admin-frame` (o admin antigo não tem essa classe).
- "Visão geral" (`AdminBlankPage.tsx`, só desktop; celular segue no `AdminMobileHome`): saudação "Bem-vindo de volta", cards Receita líquida (linha azul suave, período no canto) e Fluxo de caixa (abas Entradas/Saídas/Líquido, barras, agrupamento no canto) lado a lado em telas largas, e Transações recentes embaixo. A tabela tem seletor de datas próprio (acompanha o período do topo até ser trocado; trocar o topo volta a sincronizar) e mostra o faturamento aprovado dos dias escolhidos. O `AdminDateRangePicker` desliza sozinho para não ser cortado (prop `align`). Mesmas consultas reais de antes.
- "Rastreio" (`AdminTrackingRoutePage` escolhe: antigo → `AdminTrackingPageOld` + painéis `*Old`, intocados; novo → `AdminTrackingPage` + `src/components/admin/rastreio/`, estilos `src/styles/admin-rastreio.css`, dados dos acessos em `src/lib/adminRastreioAcessos.ts`). Abas sublinhadas com a aba na URL (`?aba=funil|navegacao|pagou`): Acessos e cadastros (calendário, gráfico ou tabela hora a hora), Funil até publicar (24 h / 3 / 7 dias, filtros em listas, comparar), Navegação (antiga "Visão geral": pessoas por dia, aparelho, assinantes, telas mais vistas e de saída com nome amigável, cadastro/login, motivos de reembolso) e Pagou e não publicou (chips por motivo filtram a tabela, busca, CSV, "Verificar contas"). Cada aba abre com uma barra de resumo (número principal + período). As RPCs `rpc_admin_cohort_funnel` e `rpc_admin_cohort_entry` passam do tempo limite do banco em períodos longos (ver [[Bugs conhecidos]]); por isso o funil oferece no máximo 7 dias e "por onde entraram" só até 3.
- As demais telas usam a moldura e o cabeçalho novos, mas o miolo ainda está no desenho anterior.


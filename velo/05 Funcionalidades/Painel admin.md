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
- "Rastreio" (`AdminTrackingRoutePage` escolhe: antigo → `AdminTrackingPageOld` + painéis `*Old`, intocados; novo → `AdminTrackingPage` + `src/components/admin/rastreio/`, estilos `src/styles/admin-rastreio.css`, dados dos acessos em `src/lib/adminRastreioAcessos.ts`). Abas sublinhadas com a aba na URL (`?aba=vender|funil|navegacao|pagou`): Acessos e cadastros (calendário, gráfico ou tabela hora a hora), **Página de vendas** (03/12/2026, `VenderFluxoTab` + `src/lib/fluxoDoVender.ts`: o `/vender` tela por tela com a foto de cada tela de `public/admin/vender-telas/`, quantas pessoas chegaram e saíram entre uma tela e outra, tempo típico em cada uma, quanto do vídeo assistem, plano escolhido e conta criada pelo mesmo visitante; selo por tela — atrito alto ≥ 40% de perda, atenção ≥ 20%, poucos dados < 30 pessoas — e recomendação: tela não obrigatória com atrito alto = "candidata a sair", abertura e planos nunca são sugeridas para sair; filtros de período até 30 dias e aparelho; dados de `landing_events`, eventos `vender_*`, medidos desde 03/12/2026), Funil até publicar (24 h / 3 / 7 / 30 / 90 dias, filtros em listas, comparar), Navegação (antiga "Visão geral": pessoas por dia, aparelho, assinantes, telas mais vistas e de saída com nome amigável, cadastro/login, motivos de reembolso) e Pagou e não publicou (chips por motivo filtram a tabela, busca, CSV, "Verificar contas"). Cada aba abre com uma barra de resumo (número principal + período). As RPCs foram otimizadas em 03/12 (detalhes abaixo); com isso a tela voltou a oferecer 30 e 90 dias no funil e em "por onde entraram" (03/12/2026, conferido com dados reais em 90 dias).
- As demais telas usam a moldura e o cabeçalho novos, mas o miolo ainda está no desenho anterior.


## Rastreio — consultas otimizadas (03/12/2026)
- `rpc_admin_cohort_funnel` e `rpc_admin_cohort_entry` mantêm assinaturas, colunas, números, filtros e guarda `is_admin(auth.uid())`. Entrada/onboarding continuam buscando eventos históricos do visitante, sem limitar esses vínculos ao período.
- Coorte materializada antes dos eventos, projeções estreitas e eventos relevantes agregados por usuário; seis índices parciais cobrem visitante/evento, início do onboarding, data de eventos e visitas ao catálogo. Índices existentes de perfis/usuário/data reutilizados; estas RPCs não leem sessões.
- Aplicadas `drizzle/migrations/0080_optimize_admin_cohort.sql` e `0081_aggregate_admin_cohort_events.sql`; SQL completo idempotente solicitado em `supabase/migrations/20261203163000_optimize_admin_cohort.sql` (espelho de entrega, não aplicar novamente no mesmo banco).
- EXPLAIN ANALYZE final: funil 30 d = 258,684 ms, 90 d = 1179,977 ms; entrada 30 d = 13,295 ms, 90 d = 26,262 ms. Primeira medição final de 90 d = 2289,647 ms, com leituras de disco. Tempos sem rede, variáveis por cache/carga.
- 12 regressões de igualdade de todas as colunas passaram em snapshot único, incluindo 30/90 d, período anterior, filtros, nulos e período mínimo: `python3 supabase/tests/admin_cohort_regression.py`. Medição instalada: `python3 supabase/tests/admin_cohort_benchmark.py`; diagnóstico completo em `supabase/tests/admin_cohort_20261203.md`.
- A sessão disponível foi redirecionada de `/admin/rastreio` para `/dashboard`, sem papel admin, portanto a tela admin não foi validada. RPCs com identidade admin existente retornaram dados reais; sessão não admin retornou apenas zeros, como antes. Não foram criados usuários nem alterados papéis.

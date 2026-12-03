# Otimização das RPCs de coorte — 03/12/2026

## EXPLAIN (ANALYZE, BUFFERS)

| Consulta | Antes | Primeira medição final | Repetição |
|---|---:|---:|---:|
| Funil, 7 dias | 4.233 ms | — | — |
| Entrada, 3 dias | 7.079 ms | — | — |
| Funil, 30 dias | timeout relatado (~8 s) | 266 ms | 259 ms |
| Entrada, 30 dias | timeout relatado (~8 s) | 13 ms | 13 ms |
| Funil, 90 dias | timeout relatado (~8 s) | 2.290 ms | 1.180 ms |
| Entrada, 90 dias | timeout relatado (~8 s) | 28 ms | 26 ms |

Tempos de banco, sem rede. Cache/carga variam; não foi esvaziado o cache do banco compartilhado.
Na primeira otimização, antes da agregação/índices de cobertura, funil 30 d atingiu 6.777 ms e 90 d 15.252 ms com leituras de disco; isso motivou a segunda migration.

## Diagnóstico e alterações

- Busca de landing por visitante: 46 execuções em um dia, removendo em média 20.933 eventos por execução; 555.945 shared hits, 929 ms para apenas uma das duas buscas equivalentes da entrada.
- Entrada 3 d: 3.827.028 shared hits. Funil 7 d: 1.861.676 shared hits e materialização larga com escrita temporária.
- Índices parciais por visitante para `landing_view` e `onboarding_complete`, e data para início do onboarding.
- Índices de cobertura parciais para eventos do funil e páginas do catálogo. Plano interno final usa `Index Only Scan` nos três índices de cobertura e no de onboarding; páginas recentes ainda exigem algumas leituras de heap.
- Coorte materializada, sem reler perfil para onboarding; eventos relevantes agrupados por usuário com `bool_or`, preservando contagens distintas. Landing de visitantes anônimos continua independente da coorte. Correspondência de entrada/onboarding continua histórica, sem filtro de data novo.
- Reutilizados índices existentes de perfis/data, eventos/usuário/data, páginas/usuário/data e publicações/usuário/data. Sessões não são usadas pelas duas funções, logo nenhum índice de sessão adicionado.
- Aproximadamente 28 MB de índices novos. Nenhum índice antigo, dado, policy, permissão ou controle administrativo removido.

## Regressões e limitações

- `python3 supabase/tests/admin_cohort_regression.py`: 12 testes passaram. Consulta original e otimizada no mesmo statement/snapshot, `EXCEPT ALL` nos dois sentidos sobre todas as colunas, incluindo datas e textos.
- Cenários: 30/90 dias, offset de 30, dispositivo, browser padrão, origem case-insensitive com filtros combinados, coorte vazia, período mínimo e offset nulo/negativo.
- `python3 supabase/tests/admin_cohort_benchmark.py`: quatro medições de RPCs instaladas passaram (<3 s para 30 dias; <8 s para 90).
- Comparações internas usam explicitamente o ramo admin porque o papel de leitura do CLI não executa `is_admin` diretamente; benchmarks das funções instaladas usam claim administrativa existente e local à transação. Consulta sem admin confirmou zeros, preservando o comportamento.
- Sessão de navegador disponível sem papel admin: `/admin/rastreio?aba=funil` redirecionou ao dashboard. Não é validação da tela nem de latência de rede administrativa; não criados usuários ou alterados papéis para contornar isso.
- Interface recebida em push concorrente limita períodos a 1/3/7 e entrada a 3 dias. Preservada nesta tarefa de banco.

## SQL salvo

- Aplicado pelo serviço: `drizzle/migrations/0080_optimize_admin_cohort.sql`, `0081_aggregate_admin_cohort_events.sql`.
- Migration completa solicitada: `supabase/migrations/20261203163000_optimize_admin_cohort.sql`. Ambas as funções finais e seis índices; espelho idempotente para entrega/reprodução, não terceira aplicação no mesmo banco.

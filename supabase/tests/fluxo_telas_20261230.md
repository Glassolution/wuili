# Fluxo da Velo — conferência de 30/12/2026

Consulta de leitura em snapshot único às **19:18:24 UTC**. Dados abaixo obtidos pelo SELECT equivalente do corpo, não por chamada autenticada de admin. No snapshot, os novos campos de eventos tinham zero linhas preenchidas; vínculos históricos vieram de `visitor_accounts` (5.627 linhas).

## Resultado resumido

| Período | Aparelho | Landing | E-mail | Conta | Planos | Pagamento | Pagaram | Reembolsaram |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | desktop | 37 | 15 | 12 | 4 | 2 | 1 | 0 |
| 1 | mobile | 28 | 13 | 12 | 4 | 3 | 2 | 0 |
| 1 | todos | 65 | 28 | 24 | 8 | 5 | 3 | 0 |
| 7 | desktop | 142 | 79 | 65 | 17 | 15 | 6 | 0 |
| 7 | mobile | 245 | 112 | 89 | 27 | 26 | 9 | 0 |
| 7 | todos | 387 | 191 | 154 | 44 | 41 | 15 | 0 |
| 30 | desktop | 802 | 420 | 346 | 73 | 68 | 29 | 2 |
| 30 | mobile | 1578 | 810 | 659 | 161 | 160 | 46 | 1 |
| 30 | todos | 2380 | 1230 | 1005 | 234 | 228 | 75 | 3 |

## Comparação com o Rastreio e cobertura

| Período | Visitas reais Rastreio | Pessoas na coorte | Contas criadas / ligadas | Contas fora da coorte | Pagantes do período / ligados | Pagamentos fora da coorte |
|---|---:|---:|---|---|---|---|
| 1 | 132 | 65 | 27 / 22 | 5 (18.52%) | 3 / 3 | 0 (0.00%) |
| 7 | 715 | 387 | 159 / 146 | 13 (8.18%) | 19 / 15 | 4 (21.05%) |
| 30 | 4804 | 2380 | 1044 / 933 | 111 (10.63%) | 105 / 75 | 30 (28.57%) |

O Rastreio conta visitas; a coorte deduplica pessoas, junta navegadores e exclui clientes antigos e identificadores inválidos. Contas e pagamentos do período são totais globais, inclusive nos recortes por aparelho: não devem ser somados entre mobile/desktop. Os não ligados à coorte não provam falha técnica: podem não ter primeira visita real no período ou estar fora dos critérios de entrada. A decomposição individual dos motivos não foi concluída.

Rajada: 0 / 8 / 802 visitas em 24h / 7d / 30d; todas desktop. Zero delas possui conta ligada no histórico disponível. A própria regra exige que seja o único evento do visitor_id. Isso não prova que não eram humanos; não há sinal posterior de conta/progresso na evidência disponível. A regra não foi alterada.

Todos os períodos misturam o fluxo antigo (p_from anterior a 30/12/2026 16:00 UTC). Vistas diretas de Planos, todos: 5 / 6 / 12; o total inferido de chegada é 8 / 44 / 234. Isso expõe a falta de instrumentação histórica em vez de inventar vistas.

## Migrations aplicadas

- `0124_fluxo_telas_eventos_vinculos_pagamentos.sql`
- `0125_fluxo_telas_consultas_agregadas.sql`
- `0126_fluxo_telas_vinculos_em_lote.sql`
- `0127_fluxo_telas_visitantes_sem_cruzamento.sql`
- `0128_fluxo_telas_plano_de_execucao.sql`
- `0129_fluxo_telas_evidencia_e_limite_tolerante.sql`

## Assinaturas finais

```sql
rpc_landing_track(p_event text, p_visitor_id text DEFAULT NULL, p_device text DEFAULT NULL, p_referrer text DEFAULT NULL, p_origem text DEFAULT NULL, p_utm_medium text DEFAULT NULL, p_utm_campaign text DEFAULT NULL, p_browser text DEFAULT NULL, p_trafego text DEFAULT NULL, p_event_id uuid DEFAULT NULL) RETURNS boolean
rpc_signup_track(p_event text, p_visitor_id text DEFAULT NULL, p_device text DEFAULT NULL, p_detail text DEFAULT NULL, p_referrer text DEFAULT NULL, p_origem text DEFAULT NULL, p_browser text DEFAULT NULL, p_trafego text DEFAULT NULL, p_event_id uuid DEFAULT NULL) RETURNS boolean
admin_fluxo_telas(p_from timestamptz, p_to timestamptz, p_device text DEFAULT NULL, p_telas text[] DEFAULT ARRAY['landing','email','conta','planos','pagamento']) RETURNS jsonb
admin_rastreio_visitas(p_from timestamptz, p_to timestamptz) RETURNS jsonb -- preservada
landing_tipo_trafego(p_trafego text) RETURNS text -- preservada
fluxo_uuid(p_value text) RETURNS uuid -- interna, sem EXECUTE público
fluxo_numero(p_value text) RETURNS numeric -- interna
fluxo_timestamp(p_value text) RETURNS timestamptz -- interna
fluxo_visitas_classificadas(p_from timestamptz, p_to timestamptz) RETURNS TABLE(id uuid, visitor_id text, device text, created_at timestamptz, tipo text, rajada boolean) -- interna
fluxo_primeiros_pagamentos() RETURNS TABLE(subscription_id uuid, user_id uuid, pago_em timestamptz, reembolsado boolean, fonte text) -- interna
```

## Testes e desempenho

- 30 testes SQL passaram no PostgreSQL isolado, cada caso dentro de transação com rollback. Não houve dados de teste em produção.
- Casos: e-mail, Google, dois navegadores, aparelho dividido (primeira nova conta e conta antiga), evento/visita repetidos, chamada antiga, novos eventos, servidor define user_id, cliente antigo/admin/robô/interno, UUID inválido/anon, limite 500/24h e fail-open (inclui cancelamento da contagem), pago/cancelado/vencido/reembolsado, refund.confirmed, checkout pendente, falha/bloqueio/teste/sandbox/cortesia/duplicidade/valor zero, período vazio, etapa inválida, progresso depois do fim do período, RLS e cascata.
- Invariantes passaram nos testes e nos nove resultados reais: chegaram da próxima = passaram da atual; soma(saíram) + pagaram = landing.
- Rastreio antigo e compartilhado iguais nos fixtures com rajada e limites de período; RPCs de coorte não foram alteradas. Igualdade de todas as linhas em produção não foi reexecutada.
- API real: conta comum HTTP 403, anon HTTP 401. Sessão do solicitante não possui is_admin; chamada real como admin não exercitada.
- EXPLAIN ANALYZE do SELECT do corpo, expandindo helpers internos, com enable_nestloop=off: **30 dias 687,735 ms; 90 dias 2752,446 ms**. São tempos do banco, sem rede; a RPC completa como admin ainda precisa de medição.
- Dois índices de desempenho adicionados somente após os planos indicarem buscas extensas: eventos por conta/data e visitas às telas de planos/data. O índice único parcial de client_event_id é exigência funcional. Limite 500 continua pelo índice visitor_id existente.
- enable_nestloop=off fica só dentro de admin_fluxo_telas; nenhuma configuração global mudou.
- Build OK. Revisão independente inicial: zero crítico/alto; os ajustes posteriores foram de agregação/plano e de tolerância de evidência, cobertos pelos testes.

## Limitações

Frontend e novos disparos serão ligados por outra pessoa, conforme pedido. Nada foi alterado em telas, checkout, webhook, preços, planos ou acesso. Nenhum evento histórico apagado ou reescrito.
A reserva por status ativo/paid usa origin_paid_at ou a criação do contrato; é aproximação histórica quando não há webhook confirmado. Cortes de pagamentos sem identificadores seguros e motivos individuais de ausência de vínculo seguem incertos.
Sem chamada real como admin e sem comparação linha a linha em produção, não declarar a integração ponta a ponta pronta.

## Resultados completos (JSON)

```json
[
  {
    "dias": 1,
    "aparelho": "desktop",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 37,
        "passaram": 15,
        "sairam": 22,
        "vistas": 37,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 15,
        "passaram": 12,
        "sairam": 3,
        "vistas": 15,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 12,
        "passaram": 4,
        "sairam": 8,
        "vistas": 12,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 4,
        "passaram": 2,
        "sairam": 2,
        "vistas": 2,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 2,
        "passaram": 1,
        "sairam": 1,
        "vistas": 2,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 1,
    "reembolsaram": 0,
    "qualidade": {
      "assinaturas_pagas": 3,
      "assinaturas_pagas_ligadas": 1,
      "contas_criadas": 27,
      "contas_ligadas": 12,
      "internos": 65,
      "ja_clientes": 7,
      "pelo_google": 11,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 147,
      "sem_identificador": 0,
      "visitantes_com_varias_contas": 1
    },
    "comparacao": {
      "visitas_reais_rastreio": 70,
      "rajada": 0,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 1,
    "aparelho": "mobile",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 28,
        "passaram": 13,
        "sairam": 15,
        "vistas": 28,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 13,
        "passaram": 12,
        "sairam": 1,
        "vistas": 13,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 12,
        "passaram": 4,
        "sairam": 8,
        "vistas": 12,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 4,
        "passaram": 3,
        "sairam": 1,
        "vistas": 3,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 3,
        "passaram": 2,
        "sairam": 1,
        "vistas": 3,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 2,
    "reembolsaram": 0,
    "qualidade": {
      "assinaturas_pagas": 3,
      "assinaturas_pagas_ligadas": 2,
      "contas_criadas": 27,
      "contas_ligadas": 10,
      "internos": 3,
      "ja_clientes": 3,
      "pelo_google": 10,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 26,
      "sem_identificador": 0,
      "visitantes_com_varias_contas": 0
    },
    "comparacao": {
      "visitas_reais_rastreio": 62,
      "rajada": 0,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 1,
    "aparelho": "todos",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 65,
        "passaram": 28,
        "sairam": 37,
        "vistas": 65,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 28,
        "passaram": 24,
        "sairam": 4,
        "vistas": 28,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 24,
        "passaram": 8,
        "sairam": 16,
        "vistas": 24,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 8,
        "passaram": 5,
        "sairam": 3,
        "vistas": 5,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 5,
        "passaram": 3,
        "sairam": 2,
        "vistas": 5,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 3,
    "reembolsaram": 0,
    "qualidade": {
      "assinaturas_pagas": 3,
      "assinaturas_pagas_ligadas": 3,
      "contas_criadas": 27,
      "contas_ligadas": 22,
      "internos": 68,
      "ja_clientes": 10,
      "pelo_google": 21,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 173,
      "sem_identificador": 0,
      "visitantes_com_varias_contas": 1
    },
    "comparacao": {
      "visitas_reais_rastreio": 132,
      "rajada": 0,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 7,
    "aparelho": "desktop",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 142,
        "passaram": 79,
        "sairam": 63,
        "vistas": 142,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 79,
        "passaram": 65,
        "sairam": 14,
        "vistas": 79,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 65,
        "passaram": 17,
        "sairam": 48,
        "vistas": 65,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 17,
        "passaram": 15,
        "sairam": 2,
        "vistas": 2,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 15,
        "passaram": 6,
        "sairam": 9,
        "vistas": 15,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 6,
    "reembolsaram": 0,
    "qualidade": {
      "assinaturas_pagas": 19,
      "assinaturas_pagas_ligadas": 6,
      "contas_criadas": 159,
      "contas_ligadas": 63,
      "internos": 110,
      "ja_clientes": 16,
      "pelo_google": 54,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 302,
      "sem_identificador": 0,
      "visitantes_com_varias_contas": 1
    },
    "comparacao": {
      "visitas_reais_rastreio": 217,
      "rajada": 8,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 7,
    "aparelho": "mobile",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 245,
        "passaram": 112,
        "sairam": 133,
        "vistas": 245,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 112,
        "passaram": 89,
        "sairam": 23,
        "vistas": 112,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 89,
        "passaram": 27,
        "sairam": 62,
        "vistas": 89,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 27,
        "passaram": 26,
        "sairam": 1,
        "vistas": 4,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 26,
        "passaram": 9,
        "sairam": 17,
        "vistas": 26,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 9,
    "reembolsaram": 0,
    "qualidade": {
      "assinaturas_pagas": 19,
      "assinaturas_pagas_ligadas": 9,
      "contas_criadas": 159,
      "contas_ligadas": 83,
      "internos": 8,
      "ja_clientes": 17,
      "pelo_google": 81,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 64,
      "sem_identificador": 0,
      "visitantes_com_varias_contas": 1
    },
    "comparacao": {
      "visitas_reais_rastreio": 498,
      "rajada": 0,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 7,
    "aparelho": "todos",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 387,
        "passaram": 191,
        "sairam": 196,
        "vistas": 387,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 191,
        "passaram": 154,
        "sairam": 37,
        "vistas": 191,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 154,
        "passaram": 44,
        "sairam": 110,
        "vistas": 154,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 44,
        "passaram": 41,
        "sairam": 3,
        "vistas": 6,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 41,
        "passaram": 15,
        "sairam": 26,
        "vistas": 41,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 15,
    "reembolsaram": 0,
    "qualidade": {
      "assinaturas_pagas": 19,
      "assinaturas_pagas_ligadas": 15,
      "contas_criadas": 159,
      "contas_ligadas": 146,
      "internos": 118,
      "ja_clientes": 33,
      "pelo_google": 135,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 366,
      "sem_identificador": 0,
      "visitantes_com_varias_contas": 2
    },
    "comparacao": {
      "visitas_reais_rastreio": 715,
      "rajada": 8,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 30,
    "aparelho": "desktop",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 802,
        "passaram": 420,
        "sairam": 382,
        "vistas": 802,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 420,
        "passaram": 346,
        "sairam": 74,
        "vistas": 420,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 346,
        "passaram": 73,
        "sairam": 273,
        "vistas": 346,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 73,
        "passaram": 68,
        "sairam": 5,
        "vistas": 7,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 68,
        "passaram": 29,
        "sairam": 39,
        "vistas": 68,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 29,
    "reembolsaram": 2,
    "qualidade": {
      "assinaturas_pagas": 105,
      "assinaturas_pagas_ligadas": 29,
      "contas_criadas": 1044,
      "contas_ligadas": 324,
      "internos": 280,
      "ja_clientes": 77,
      "pelo_google": 311,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 1110,
      "sem_identificador": 0,
      "visitantes_com_varias_contas": 9
    },
    "comparacao": {
      "visitas_reais_rastreio": 1830,
      "rajada": 802,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 30,
    "aparelho": "mobile",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 1578,
        "passaram": 810,
        "sairam": 768,
        "vistas": 1578,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 810,
        "passaram": 659,
        "sairam": 151,
        "vistas": 810,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 659,
        "passaram": 161,
        "sairam": 498,
        "vistas": 659,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 161,
        "passaram": 160,
        "sairam": 1,
        "vistas": 5,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 160,
        "passaram": 46,
        "sairam": 114,
        "vistas": 160,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 46,
    "reembolsaram": 1,
    "qualidade": {
      "assinaturas_pagas": 105,
      "assinaturas_pagas_ligadas": 46,
      "contas_criadas": 1044,
      "contas_ligadas": 609,
      "internos": 21,
      "ja_clientes": 87,
      "pelo_google": 631,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 66,
      "sem_identificador": 1,
      "visitantes_com_varias_contas": 10
    },
    "comparacao": {
      "visitas_reais_rastreio": 2974,
      "rajada": 0,
      "rajada_com_conta": 0
    }
  },
  {
    "dias": 30,
    "aparelho": "todos",
    "atualizado_em": "2026-12-30T19:18:24.615083Z",
    "telas": [
      {
        "id": "landing",
        "chegaram": 2380,
        "passaram": 1230,
        "sairam": 1150,
        "vistas": 2380,
        "medicao_desde": "2026-09-20T15:32:05.891185Z"
      },
      {
        "id": "email",
        "chegaram": 1230,
        "passaram": 1005,
        "sairam": 225,
        "vistas": 1230,
        "medicao_desde": "2026-09-21T03:43:52.930341Z"
      },
      {
        "id": "conta",
        "chegaram": 1005,
        "passaram": 234,
        "sairam": 771,
        "vistas": 1005,
        "medicao_desde": "2026-04-04T18:21:01.142496Z"
      },
      {
        "id": "planos",
        "chegaram": 234,
        "passaram": 228,
        "sairam": 6,
        "vistas": 12,
        "medicao_desde": "2026-09-18T17:01:40.089737Z"
      },
      {
        "id": "pagamento",
        "chegaram": 228,
        "passaram": 75,
        "sairam": 153,
        "vistas": 228,
        "medicao_desde": "2026-04-18T21:36:21.639783Z"
      }
    ],
    "pagaram": 75,
    "reembolsaram": 3,
    "qualidade": {
      "assinaturas_pagas": 105,
      "assinaturas_pagas_ligadas": 75,
      "contas_criadas": 1044,
      "contas_ligadas": 933,
      "internos": 301,
      "ja_clientes": 164,
      "pelo_google": 942,
      "periodo_mistura_fluxo_antigo": true,
      "robos": 1176,
      "sem_identificador": 1,
      "visitantes_com_varias_contas": 19
    },
    "comparacao": {
      "visitas_reais_rastreio": 4804,
      "rajada": 802,
      "rajada_com_conta": 0
    }
  }
]
```

## Ajuste 0131 — "Criar conta" e vínculo tolerante

`signup_start` só prova "conta" antes do primeiro `signup_form_view` real; falha em `visitor_accounts` não impede o evento. 37 testes passaram (30 anteriores + 7 novos).

Mesma janela, até 30/12/2026 22:03:15 UTC, todos os aparelhos (SELECT equivalente ao corpo da função, sem sessão de admin). Antes e depois iguais, porque ainda não havia `signup_form_view` gravado.

| Período | Landing | E-mail | Conta | Planos | Pagamento | Pagaram |
|---|---:|---:|---:|---:|---:|---:|
| 24 h antes / depois | 58 / 58 | 27 / 27 | 23 / 23 | 9 / 9 | 5 / 5 | 3 / 3 |
| 7 dias antes / depois | 382 / 382 | 188 / 188 | 152 / 152 | 44 / 44 | 40 / 40 | 14 / 14 |

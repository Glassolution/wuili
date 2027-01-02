## Fotos no Tilo — 02/01/2027
- [x] Bucket privado JPEG/5 MB e três permissões por pasta própria, migration 0135.
- [x] Fotos integradas no agente e caminho normal, quatro recentes, base64 só em memória, resumo textual e roteiro preservado.
- [x] 103 testes Deno passaram (11 novos), deno check e build OK; duas chamadas reais com print do login reconheceram os campos e Entrar; revisão sem críticos/altos.
- [x] Somente atlas-chat publicada às 13:55 UTC (SHA 72c3b0f509b72084988db3e58d1f5eafcc2af159adddc165ae89102b4558fab7), sem login 401; cofre atualizado. Frontend externo e upload autenticado completo não exercitados, dependem da entrega separada do dono.

## Aprovação parcial de pagamentos — 02/01/2027
- [x] SHA-1 do patch separado conferido: 0812d729000525bfa787c27155161855f6c557bf; aplicação isolada limpa, 4 testes e deno check passaram.
- [x] Publicar apenas payments-reconcile: Felipe dispensou backup remoto e confirmou verify_jwt=false. Base para reversão: d33aef28158159c983c960b8241b0ea31a00d143; patch SHA-1 0812d729000525bfa787c27155161855f6c557bf aplicado sem ajustes; quatro testes e deno check passaram. Deploy confirmado às 13:18 UTC; POST sem Authorization/x-internal-cron às 13:18:50 UTC: 401, {"error":"Não autorizado"}.
- [x] Duas próximas execuções automáticas confirmadas: 13:19:01.321 e 13:20:03.340 UTC, POST 200; logs concluíram com todos os seis contadores zerados, sem erro novo. Commit publicado bef143fb9824451f7f98c8391694944288eca664. Sem execução manual autenticada, SQL ou pagamentos de teste.
- [x] Recontagem somente leitura às 13:10 UTC: 1 evento de pagamento repetido PAID, 0 com assinatura mensal local; cancelamentos excluídos. Sem avanço e sem acesso não mensuráveis; nenhum dado corrigido. 4 testes separados/check, 131 Deno e 3 formato/hash passaram novamente; backup remoto segue indisponível, sem deploy.
- [x] Revisar só patch automático: payload comum idêntico, falha de configuração desliga oferta, operações existentes protegidas, retry/sync-self legados preservados; 176 testes passaram; 4 execuções separadas e 9 comparações na base. Revisão independente: past_due corrigido.
- [ ] Pix Automático e SQL continuam não aprovados; tolerância de 10 dias não aprovada; correção histórica aguarda proposta/autorização.

## Pix Automático — revisão de 02/01/2027, NÃO aprovado
- [x] Corrigir dez itens no patch isolado; manter funções/site de produção intactos e Pix/cartão/fatura com oferta desligada equivalentes à base.
- [x] Entregar reconciliação independente e patch automático sequencial, SQL local, manifesto, relatório com ordem exata e reversão.
- [x] 182 testes finais passaram; 41 comparações na base e 4 testes independentes adicionais; 7 deno check e aplicação isolada byte a byte conferidos. Cofre atualizado.
- [ ] Sandbox/habilitação, primeiro QR, régua, revogação, URL de adesão, recuperação por leitura/encerramento de sessão e Utmify: confirmação externa.
- [ ] Visual e política de acesso: teto de 10 dias NÃO aprovado. Nova publicação/migration aguardam autorização explícita.
- [ ] git apply --check: comando bloqueado pelo ambiente; pendente em ambiente que o permita. Alternativa dry-run/aplicação isolada concluída.

## Precisão do fluxo — 30/12/2026
- [x] Migrations 0124–0129 aplicadas: eventos idempotentes, limite aproximado autorizado, vínculos e medição agregada; sem mudança de telas ou contagens de coorte antigas.
- [x] Valor original de pagamentos históricos confirmados incluído, com exclusão de teste, bloqueio, duplicidade e cortesia.
- [x] 30 testes SQL isolados com rollback; Rastreio equivalente nos fixtures e 401/403 reais no acesso não autorizado. SELECT dos nove recortes às 19:18 UTC; corpo SQL com EXPLAIN 30/90 d = 688/2752 ms.
- [ ] Chamada real da RPC como admin e cronometração ponta a ponta: aguardam sessão administrativa autorizada; a sessão do solicitante não tem is_admin. Frontend fica para a outra pessoa, conforme escopo.

## Acesso pago no servidor — 30/12/2026
- [x] Aplicar a migration de consulta do acesso, sem mudar RLS.
- [x] Proteger 13 funções, zerar cotas grátis e remover publicação incluída do Tilo, preservando reparos internos e recursos excluídos.
- [x] 43 testes do site e 25 do servidor passaram; revisão sem achados críticos/altos, verificação Deno e build OK; 13 funções publicadas, 401 sem login e três entradas autenticadas validadas sem gastar IA.
- [ ] Exercitar 402, tolerância e os três papéis em contas reais específicas: depende de contas de teste autorizadas; todos esses casos já passaram com clientes simulados.

## Pagar antes de conectar ao publicar — 23/12/2026
- [x] Contas gratuitas abrem os planos antes da conexão no catálogo e no Tilo; depois do pagamento, o produto é retomado e a conexão é exigida para publicar.
- [x] Acesso do Go legado preservado, sem mudar preços nem limites; 15 testes passaram, sem cobrança, OAuth ou anúncio real.

## Pagar antes de conectar ao publicar — 17/12/2026
- [x] Abrir os planos antes da conexão para contas sem acesso pago no catálogo; esperar a leitura do plano e preservar contas pagas.
- [x] No formulário do Tilo, priorizar os planos e ocultar a conexão para contas grátis, sem mudar preços nem limites.
- [x] Revisão corrigiu tratamento do Go legado: conserva acesso pago e conexão; 45 testes passaram, incluindo Go no catálogo e Tilo.
- [x] Navegador móvel confirmou planos antes da conexão sem acesso pago e conexão após acesso pago, com consultas simuladas. Nenhum pagamento, OAuth ou anúncio real.

## Diagnóstico de pausa no suporte — 17/12/2026
- [x] Remover inferência de Mercado Envios e cadastro ausente; incluir motivos registrados de pausa nos dois caminhos do suporte.
- [x] 19 testes passaram e deno check/build OK; somente support-assistant publicada e chamada sem login retornou 401. Nenhuma resposta enviada a tickets reais; conversa com IA ao vivo não exercitada.

## Interromper o Tilo — 12/12/2026
- [x] Ligar o quadrado de parar no painel e na tela cheia, abortar a solicitação e ignorar respostas tardias.
- [x] Seis testes passaram; navegador autenticado conferiu parar, novo envio e descarte tardio no painel e na tela cheia, com rede simulada sem IA ou gravação real. Revisão corrigiu cancelamento durante gravação e troca de conversa; build OK.

## Fotos, variedade de anúncios e suporte — 09/12/2026
- [x] Gerar com IA uma foto principal de fundo branco quando não houver uma aprovada, com tentativa durável por lojista/produto, cota mensal e nova validação; migration 0083 aplicada, sem acesso direto do cliente.
- [x] Variar títulos editáveis e seleção/ordem das fotos entre publicações do mesmo produto, sem inventar características nem sobrescrever edição.
- [x] Balão verde abre ticket na Velo e mantém WhatsApp; continua oculto no catálogo. Computador/celular e formulário conferidos sem criar ticket.
- [x] 52 testes Deno de imagem/publicação, 19 Vitest e checks passaram; título no navegador verificado com resposta simulada. Nenhuma imagem real ou anúncio criado.
- [ ] Implantar somente `ml-publish` e `chat`: aguardando autorização explícita exigida pelo projeto; geração real não exercitada.

## Dois ajustes no Tilo — 06/12/2026
- [x] Impedir que pedido de loja, site ou e-commerce sem Mercado Livre caia na vitrine ou vire anúncio, inclusive depois de "O que você quer vender?".
- [x] Depois das categorias, oferecer seleção múltipla no carrossel, "Escolhe por mim", IDs ordenados no briefing, resumo e reabertura por "Mudar os produtos".
- [x] Testar a frase de eletrônicos e o fluxo com três produtos até a criação da loja; preservar os arquivos e o visual proibidos. 48 Vitest e 26 testes diretos Deno passaram; suíte completa 92 aprovados e uma falha antiga de preços. Conversa real e loja temporária com três IDs exatos verificadas; dados e papel admin removidos. Somente atlas-chat publicada.

## Botões de categoria do Tilo — 05/12/2026
- [x] Respostas rápidas aparecem somente na etapa `categorias`, na mensagem mais recente, no painel e na tela cheia; todas as outras continuam ocultas.
- [x] Briefing preservado na tela cheia; 9 testes Vitest passaram. Navegador: dois botões visíveis nas duas telas, etapa anterior oculta, clique enviou Fones de Ouvido, resposta seguinte em `marca` sem botões, zero erros; dados e papel temporários removidos.

## Restaurar preços e retirar descontos — 03/12/2026
- [x] Base R$39,90 e Pro R$79,90; desativar cupons, boas-vindas e indicação para novas compras.
- [x] Conferir preços ValidaPay, publicar funções afetadas e validar duas páginas de pagamento sem pagar; conta existente recusou recompra (409).
- [x] 27 testes Vitest e 3 Deno; modal/checkout autenticados, sem descontos; notas Planos, ValidaPay, Assinatura e Próximos passos atualizadas.

## Otimização do Rastreio admin — 03/12/2026
- [x] EXPLAIN ANALYZE: entrada 3 d = 7079 ms/3,827 milhões de hits; funil 7 d = 4233 ms; gargalo visitante sem índice e payloads/eventos repetidos
- [x] Migrations 0080/0081 aplicadas, seis índices parciais e eventos por usuário; SQL completo em supabase/migrations/20261203163000_optimize_admin_cohort.sql
- [x] 12 regressões sem diferenças; funil 30/90 d = 259/1180 ms, entrada = 13/26 ms; dados reais com identidade admin existente e zeros sem admin; notas Painel admin/Bugs atualizadas
- [x] Limitação registrada: sessão disponível sem papel admin redireciona ao dashboard; tela não verificada. Interface concorrente com períodos 1/3/7 dias preservada, sem alterações frontend

## Liberação geral do Tilo sem reativação — 03/12 04:31 UTC
- [x] Remover reativação das ferramentas e bloquear propostas/cliques antigos; orientar Vendas > Anúncios
- [x] Desligar janela anterior e cancelar duas propostas pending do dono sem executar
- [x] Publicar atlas-chat antes de ligar TILO_AGENTE para todos
- [x] Verificar retorno ao antigo com flag desligada e regressões de confirmação/dono
- [x] Comparar custos medidos e registrar limites do acompanhamento de 24 horas
- [x] Atualizar Atlas e Próximos passos

- [ ] Auditoria completa das primeiras 24h e reação fora do turno: bloqueadas por ausência de observador persistente; relatório exige novo turno ou serviço de acompanhamento

# Roadmap

## Confirmar resultado incerto antigo — 03/12 04:20 UTC
- [x] Diagnosticar: registro 8f307bd2 uncertain bloqueia índice; duas propostas novas pending, nenhuma executing; GET 04:22:01 active/[]
- [x] Registro 8f307bd2 resolvido via CAS como completed, GETs históricos 03:58:19 e 03:59:43 paused/paused_by_seller preservados com resposta original; GET atual active não foi usado para inventar pausa atual
- [x] Conferir incertos por GET antes de nova confirmação; só execução trava anúncio, sem reenvio automático do incerto; 64 testes passaram incluindo concorrência, GET divergente/falha, dono e mensagens
- [x] Migration 0079 índice restrito a executing aplicada; somente atlas-chat publicada (1b58809a700872f8f918815ae6110e5fe8d35fc77e83fa4cedd3e881740df0ab). Chamada autenticada do ID antigo lê resultado histórico sem execução, chat HTTP 200 GET 04:25:13 active/[], actions=[]
- [x] Janela original mantida até 05:15:56 UTC, somente conta e anúncio autorizados; nenhum PUT pelo assistente. Duas propostas novas continuam pending sem trava, nenhuma executing; notas atualizadas

## Repetição autorizada por uma hora — 03/12 04:11 UTC
- [x] Conferir somente por GET o MLB5645053353 na conta autorizada: 04:12:31.579 UTC, vendedor 2522145515, paused/[paused_by_seller], preço 96, tags good_quality_thumbnail/user_product_listing/immediate_payment/cart_eligible
- [x] Manter TILO_AGENTE ausente, sem PUT/deploy/publicação: condição inicial active não satisfeita; pausa normal não é revisão
- [x] Após reativação manual, GET 04:15:56 active/[]; liberar somente conta autorizada e MLB5645053353 de 04:15:56 a 05:15:56 UTC. Chat autenticado HTTP 200, ver_anuncio com GET 04:16:27 active/[], actions=[]; 37 linhas locais registradas antes, cinco testes de janela passaram, nenhum PUT pelo assistente
- [x] Janela encerrada nesta tarefa: flag removida antes de deploy geral; duas pausas completed e duas propostas pending canceladas, nenhum envio pelo assistente

## Encerrar teste e corrigir pausa normal do Tilo — 03/12 04:01 UTC
- [x] Remover TILO_AGENTE imediatamente; não religar nem alterar anúncios reais
- [x] GET 03:58:19 e 03:59:43 paused/paused_by_seller; catch-all de sub_status causou pendência falsa. Tags históricas não registradas. Uma única reserva/PUT de pausa no anúncio escolhido, nenhum registro de ação em MLB7259465400
- [x] Corrigir pendência falsa e consulta ver_anuncio viva; prompt proíbe causas sem GET. 56 testes com cliente falso e 2 avaliações reais Gemini passaram; nenhuma mutação real nesta correção
- [x] Publicar somente atlas-chat (593894b20c5a800f37309394eae817456a93a3e134bd9cfdd379a8009ab85020), flag ausente reconfirmada; preservar resultado antigo uncertain para auditoria, documentar e entregar relatório

## Teste manual do dono, somente pausa e reativação — 03/12
- [x] Registrar proibição de novos anúncios TESTUSER; nenhuma nova publicação ou encerramento real
- [x] Preparar janela individual de até duas horas, com expiração automática e bloqueio de outras ações/anúncios; 49 testes Deno passaram, atlas-chat publicada, flag ausente reconfirmada
- [x] Anúncio escolhido MLB5645053353: GET autenticado active/sem pendências, preço 96, vendedor 2522145515; 37 linhas locais registradas. Janela ligada apenas no Auth da conta indicada de 03:54:53 a 05:54:53 UTC, só pausa/reativação neste MLB
- [x] Conferir liberação pelo chat autenticado somente com ver_anuncio: HTTP 200, actions vazio, anúncio permanece active/preço 96; sem PUT ou confirmação pelo assistente
- [x] Dono encerrou às 04:01 UTC; flag removida, uma pausa efetiva/resultado falso incerto, reativação bloqueada sem PUT, reativação manual relatada pelo dono. Correção e evidências na seção acima; nenhum novo teste autorizado

## Fotos e terceiro teste oficial — 03/12 03:20 UTC
- [x] Investigar fotos somente por leitura; originais HTTP 200 e cópias ML processadas, causa de waiting_for_patch não confirmada
- [x] Conferir clientes com a conta administrativa indicada: anúncio MLB8091299080 active sem pendências, quatro fotos processadas; amostra do adaptador tem revisão/pendências, sem correção específica informada
- [x] Publicar somente MLB8091714644, mini processador com anúncio cliente MLB8091299080 confirmado active/sem pendências/quatro fotos processadas
- [x] GET 03:27:56 paused/picture_download_pending; GET 03:32:56 under_review/waiting_for_patch. Interromper por revisão e avisar antes de seguir, sem iniciar roteiro ou contornar pendências; não atingiu dois active
- [x] Encerrar/excluir apenas o anúncio oficial novo; PUTs 200 e GET final inactive/waiting_for_patch/deleted. Flag nunca ligada nesta tentativa e ausência reconfirmada; 17 publicações preexistentes inalteradas
- [ ] Causa específica da revisão e teste efetivo pelo chat: dependem de indicação de moderação do ML; GET não informa correção. Sem nova publicação automática

## Próximo teste Tilo — espera pelo estado ativo — 03/12 03:19 UTC
- [x] Registrar: após publicação autorizada, consultar GET a cada 5 minutos por até 30 minutos; só iniciar o roteiro com active sem pendências
- [x] Registrar: under_review/waiting_for_patch interrompe o roteiro; informar apenas a correção realmente descrita no GET, ou que não foi especificada
- [x] Nova tentativa autorizada em 03:20, com fotos comprovadas e espera substituída por dois active separados por 5 minutos, limite 60 minutos

## Tilo agente — novo teste oficial autorizado — 03/12 03:10 UTC
- [x] Criar somente MLB8091633768 no vendedor oficial 3898517042, com título autorizado, preço 24,90 e quantidade 1; nenhum segundo anúncio criado
- [x] Ligar TILO_AGENTE somente na conta Velo de teste; quatro respostas HTTP 200 e zero quick_reply, com prints e GETs. Pausa/reativação/encerramento bloqueados honestamente sem card por pendência/revisão
- [x] Preço gerou proposta em snapshot active entre GET externo paused/picture_download_pending e GET externo under_review/waiting_for_patch; não houve clique nem alteração. Não considerar falha comprovada do GET interno, nem aprovação do fluxo de confirmação
- [x] Limpeza direta autorizada somente do anúncio de teste: PUT closed e deleted HTTP 200; GET final inactive com waiting_for_patch e deleted. Flag ausente reconfirmada; 16 publicações preexistentes inalteradas
- [ ] Pausa/reativação/preço/encerramento efetivos pelo chat: bloqueados por revisão e estado instável; qualquer novo anúncio exige nova autorização. Registro local de teste conservado em under_review, sem exclusão local ou correção dos demais fluxos

## Confirmações otimistas fora do Tilo — registro, sem correção — 03/12
- [x] Conferir por leitura edição/exclusão de anúncios e robô de estoque; registrar pontos otimistas, efeito para o lojista e riscos em Bugs conhecidos
- [x] Preservar esses fluxos sem alterações de código, deploy ou teste de mutação; correção fica para tarefa separada após o Tilo passar no teste real

## Tilo agente — estado vivo e confirmação honesta — 03/12
- [x] Consultar GET do ML antes das quatro propostas e ao confirmar; bloquear revisão/pendências e sincronizar estado local
- [x] Conferir GET depois da mutação, registrar divergência como incerta e impedir reenvio; encerrar mantém registro local para conferência
- [x] Alinhar prompt ao estilo compartilhado: até três frases entre todas as rodadas, falas geradas sem negrito indevido, estoque desconhecido preservado
- [x] Testar com ML falso revisão, PUT 200 sem mudança, falha de GET, outro vendedor e estado local desatualizado; 60 Deno e 2 Vitest passaram, flag ausente
- [x] Documentar e salvar correção; atlas-chat publicada (SHA 2b121c3af1ea8736b773693493f4d92a236460a6e1d26515d5fc4de09f48024e), flag ausente reconfirmada; chamada sem login recusada com 401
- [ ] Teste real efetivo: tentativa autorizada de 03:10 concluída com bloqueios honestos por revisão; anúncio novo excluído no ML, sem confirmação de mutação pelo chat. Outra tentativa exige nova autorização e estado sem pendências

## Tilo agente — Partes A e B — 03/12
- [x] Ferramentas de leitura, prompt mestre e planos gerados das constantes, atrás de TILO_AGENTE
- [x] Streaming no painel e na tela cheia, sem redesenhar o chat
- [x] Propostas congeladas no servidor, confirmação por ID, dono, expiração, CAS, preço/estoque revalidados; execução ML ainda não validada
- [x] Contagens exatas de anúncios, pedidos e uso; dados ausentes ficam indisponíveis (vídeos, rascunhos e vendas por anúncio sem fonte central)
- [ ] Parte C na conta solicitante, prints e verificação de streaming celular/desktop
- [x] Conexão oficial de teste confirmada em 03/12 pelo painel autenticado e ml-account-info na conta Velo indicada; nenhuma conexão real usada
- [x] Publicado somente MLB8091531074 no usuário oficial; preço 24,90 → 29,90 somente após Confirmar, prejuízo a 1,00 recusado sem card, encerramento/exclusão após clique; GET final 200 inactive + deleted, publicação local removida, oito respostas sem quick_reply
- [ ] Validar pausa e reativação efetivas: ML manteve under_review/waiting_for_patch; pausa sem card por estado local pausado, reativação afirmou sucesso mas GET continuou under_review. Não repetir anúncio nem liberar flag; corrigir confirmação do estado real antes de nova validação autorizada
- [x] Usar o token da conexão real indicada somente no POST /users/test_user; usuário oficial criado, id/nickname/senha guardados em nota interna protegida, conexão real removida (0 restantes) e função temporária apagada localmente e no backend
- [x] Testes automatizados com ML falso: editar, pausar, reativar e encerrar não chamam mutação antes de Confirmar, chamam exatamente uma vez depois e não repetem em clique duplo
- [x] Testes automatizados: preço com prejuízo é recusado antes da API e anúncio de outra conta não pode ser alterado; 34 testes do atlas-chat passaram
- [x] Criação oficial bloqueada antes do POST: OAuth do app retornou 400 unsupported_grant_type; testes de alteração parados e dono avisado, sem anúncios reais
- [x] Manter TILO_AGENTE desligada para todos até os prints e GETs; flag ausente confirmada, nenhum anúncio real publicado ou alterado
- [x] Consultas/streaming: dez conversas autenticadas em conta Velo temporária sem ML, HTTP 200 e zero quick_reply; 21 testes Deno e 28 Vitest passaram; atlas-chat publicada, TILO_AGENTE removida ao fim
- [ ] Parte C completa e aprovação real do tom: prompt e limite de três frases corrigidos em 03/12, negrito indevido removido das falas geradas e estoque desconhecido preservado; falta conversa real autorizada, não considerar aprovação final
- [x] Documentar limites e salvar código; nenhuma publicação/alteração de anúncio executada
- [x] Provas de 03/12 registradas em Files (prints e GETs); TILO_AGENTE removida após teste isolado, nenhum anúncio preexistente alterado; limites registrados em Atlas e Bugs conhecidos

## Conversa curta e pessoal do Tilo — 02/12
- [x] Reescrever guia, roteiros, FAQ e prompt com no máximo três frases, sem hífen ou travessão, listas de até quatro opções e linguagem sem jargão
- [x] Adaptar o tom ao onboarding, memória e histórico, sem repetir dados já conhecidos nem usar o nome em toda mensagem
- [x] Ajustar detectores e testes dos marcadores do guia, mantendo as ações e etapas funcionando
- [x] Testar conta iniciante, conversa solta e conta que já vende; 15 testes passaram, cinco fluxos reais com HTTP 200, sem quick_reply, e cinco prints entregues; somente atlas-chat publicada

## Plano grátis com uma publicação — 02/12
- [x] Deixar o plano grátis utilizável para explorar produtos e fazer uma publicação no Mercado Livre
- [x] Abrir o modal de planos na segunda tentativa, inclusive quando o bloqueio vier do servidor
- [x] Testar a regra, conferir o fluxo no navegador sem criar anúncio real e atualizar o cofre

## Voucher Base — 02/12
- [x] Republicar validapay-checkout; única função que importa _shared/coupons.ts
- [x] Conferir Base e Pro com PRIMEIROACESSO no Pix e cartão: quatro HTTP 200; Base 34,93 → 49,90/mês, Pro 49,90 → 89,90/mês; dez testes passaram, nenhum pagamento
- [x] Remover as quatro pendências (ffc8a22b, 00ef5045, b906fd05, 3d4193dc); zero incidentes/avisos/permissões; marcar a nota do cofre

## Preparar o backend para a Velo v2 — 01/12
- [x] Conferir os seis preços ValidaPay e atualizar os IDs mensais Base/Pro
- [x] Criar e configurar também os preços Business de R$ 189,90/mês e R$ 2.278,80/ano, aprovados durante a execução
- [x] Publicar as 10 funções v2 solicitadas e as quatro funções complementares da main
- [x] Conferir APP_URL pelo retorno real do checkout, segredos opcionais do funil ausentes (padrões ativos) e duas URLs de retorno do Auth já aceitas
- [x] Confirmar migrations 0074/0075 e colunas de onboarding em profiles
- [x] Testar funil-numeros sem login: HTTP 200; Base abriu a R$ 49,90 sem cobrança real
- [x] Cupom Pro: validapay-checkout envia paymentMethod no desconto; dois testes e deno check passaram; função republicada e checkout real HTTP 200, Pix/cartão a R$ 49,90 na 1ª cobrança e R$ 89,90/mês depois, sem pagamento; testes removidos

## Utmify — exclusão de enviados e IDs explícitos — 29/11
- [x] Alterado somente `utmify-backfill`: exclui qualquer pedido com evento `sent` e aceita `order_ids` explícitos; webhook e `UTMIFY_ENABLED` intactos
- [x] Cinco testes e Deno check passaram; commit `b4e496f0d3d0cc91dad0eee026a361034e01c1d3`, somente backfill publicado
- [x] Dry-run de dois dias listou exatamente f50cfd06, 457d8f39, 13f87bb8 e 63140206; envio explícito desses quatro retornou `sent`/HTTP 200 individual. Auditoria: 43 eventos, todos `sent`

## Completar opções dos anúncios existentes — 29/11
- [x] Consulta somente leitura: 2.507 anúncios ativos candidatos, 658 vendedores e 93 produtos; quantidade realmente incompleta ainda depende de conferir opções no Mercado Livre, nenhum anúncio alterado
- [x] Preparar e executar somente a conferência de 10 anúncios no Mercado Livre, sem alterar anúncios, e medir os créditos desta etapa: função admin `ml-variation-completion-preview` publicada, 8 testes; 10 itens simples com `family_name`, zero vendas e 40 opções ausentes. Nenhum aceita acréscimo direto de variações; nenhuma gravação no banco ou no ML
- [ ] Preparar atualização segura das opções com preço custo × 2, sem inventar combinações nem duplicar anúncios; a amostra exige estratégia para `family_name` (recriar ou publicar opções separadas), não PUT simples de variações
- [ ] Validar e publicar somente a rotina de variações autorizada
- [ ] Executar anúncios elegíveis e conferir os resultados no Mercado Livre; registrar restrições externas
- [x] Conferir, somente leitura, quantos vendedores dos 10 anúncios da amostra têm vendas ou atividade recente: 6 vendedores únicos; 6 acessaram e publicaram nos últimos 30 dias; zero com vendas registradas em `dropship_orders`/`orders`; nenhum dado alterado
- Escopo: anúncios existentes com opções da fornecedora; nenhuma mudança na integração Utmify ou em pagamentos

## Conflito de vereditos antigos — 26/11
- [x] Alinhar leitura e reserva por CAS, preservar rejeições válidas e separar diagnósticos de fotos; migration 0073 e duas funções publicadas
- [x] Unificar identidade de produto e reconhecer pendência já atendida, inclusive anúncio encerrado posterior; Raquete reconhecida sem novo anúncio
- [x] 45 testes Deno e 15 Vitest passaram; 160 pedidos (159 afetados + Raquete) processados, 136 resolvidos e 24 pendentes; nenhuma tentativa incrementada. Fila total 796 → 660; fila de imagens 233 → 98 (contagens ao vivo)
- [x] Ler tickets 5e9215ba/17470cb3 e entregar resposta ao dono antes de retomar; Climatizador, Caneta 3D e Teclado publicados; nenhuma mensagem enviada ao ticket
- [ ] Resolver 24 pedidos: 11 recusas seller.unable_to_list do Mercado Livre, 4 sem fotos conformes suficientes, 8 com resposta visual inválida/espera de nova análise e 1 HTTP 400 do ML; dependem de evidência conclusiva/fotos ou liberação externa, não receberam aprovação automática
- [ ] Recuperação suprimiu avisos diretos, mas sincronização de status gerou 8 avisos product_paused e 8 product_activated ligados aos anúncios recuperados; não apagados. Requisito de silêncio total não foi cumprido; conferir supressão pontual antes de outra recuperação

## Publicação da regra de acesso — 24/11
- [x] Topo e Planos usam readAccessPlan sem fallback; syncPaidProfile após CAS; 72 testes e Deno check das 16 funções passaram
- [x] Site Lovable e 16 funções publicados; Vercel HTTP 200 serve regra por subscriptions sem fallback
- [x] Na publicação: 41 assinaturas/37 contas vencidas por data, 36 sem outro acesso; conta solicitante exibe BASE no menu autenticado
- [x] 01:01:01 UTC: checked=36, expired=0, past_due=1, protected=12, unconfirmed=23, conflicts=0; perfil da linha alterada confirmado gratis com backup. Rodada seguinte abortou por HTTP 500 na listagem ValidaPay, sem presumir ausência de pagamento
- [ ] Publicação autenticada ponta a ponta: conta solicitante precisa reconectar Mercado Livre; nenhum anúncio criado nem sessão de outro cliente usada

## Remoção definitiva do fallback — 23/11
- [x] Gatilhos: proteção administrativa + updated_at, sem comunicações; confirmar 834 perfis e caminhos de ativação existentes
- [x] Backup 2026-11-23-profile-plano; 834 perfis gratis (750 Base, 80 Pro, 4 Business), rechecagem de status/CAS; zero perfis pagos sem status de acesso restantes
- [x] Remover todo fallback; 65 testes incluindo restauração após novo pagamento; validação Deno e diff preparados, sem publicação

## Ajuste de acesso antes de publicar — 23/11
- [x] Limitar vencimento/tolerância à ValidaPay e preservar demais provedores
- [x] SELECT: 834 perfis sem assinatura em status de acesso (Base 750, Pro 80, Business 4); fallback somente nesse grupo
- [x] 62 testes; impacto por data: 41 assinaturas ValidaPay/37 contas, 36 sem outro contrato válido. Auditoria horária permanece só ValidaPay, sem publicação; diff preparado

## Status e acesso das assinaturas — 23/11
- [x] Conferir os cinco órfãos já cancelados/agendados, PAID em qualquer contrato nos últimos 35 dias, vitalícios e gatilhos; 15 linhas protegidas por pagamento e 22 inconclusivas (3 se sobrepõem)
- [x] 620 expired + 222 past_due com backup/CAS, nove lotes até 100, nenhum legado; 842 estados confirmados, zero alteração de período/cancelamento/notificação. Aplicação antecedeu o detalhamento ao usuário; sequência reconhecida
- [x] Vencimento + três dias no acesso mensal, vitalício isento; auditoria horária protegida e reversível, sem ação financeira. 52 testes passaram
- [x] Preparar diff, relatório e lista de exceções; conferência autenticada da conta solicitante, sem publicar site ou funções

## Cancelamento ValidaPay — 18/11
- [x] Reconhecer agendamento existente e conservar resposta completa; cinco funções de cancelamento/processamento publicadas
- [x] Migration 0070 enfileira transições novas atomicamente, sem backfill; exclusão aguarda confirmação
- [x] 27 testes passaram, migration exercitada em Postgres isolado; documentação não oferece veto pré-renovação, somente DELETE preventivo. Cron, checkout, Meta e reembolso automático inalterados; 28 falhas históricas não reiniciadas

## Tutorial após a compra — 17/11
- [x] Oferecer o tutorial existente nas confirmações mensal e vitalícia, sem reprodução automática, com Assistir agora e Ver depois
- [x] Conferir abertura, fechamento e acesso ao painel com a conta solicitante no computador/celular; fila ativa a cada 5 min, 175 publicados/24h e 83 pendentes. Vitalício conferido por código; conta testada possui plano mensal. Sem compra, alteração da fila ou publicação do site.

## Falha interna na revisão de fotos — 17/11
- [x] Corrigir reserva "sem veredito", evidência sem data, chave repetida em nova tentativa, trava da fila após sucesso e aviso de 24h com tipo de chamado inválido (migrations 0061–0063)
- [x] Erro interno gravado como IMAGE_REVIEW_INTERNAL_ERROR; ml-publish e auto-publish-pending publicados; 43 testes de fotos passaram
- [x] Reserva da foto cobre a reserva do Google (2 min) e resultado pago não se perde se a reserva expirar (migration 0064)
- [x] Teste ponta a ponta parando no validar do ML: produto com 1 foto sem veredito e Fire Stick (2 sem veredito) analisados e gravados; produto já avaliado sem chamar IA; fila publicou 3 pedidos na rodada seguinte

## Validação de fotos sob demanda — 16/11
- [x] Pausar auditoria, geração, conformidade e correção com IA em lote (inclusive cron 16 encontrado na revisão); somente a fila de publicação continua ativa
- [x] Vereditos globais por URL, todas as fotos na solicitação, duas tentativas e espera de 24h; crédito não conta tentativa
- [x] Sem freio por gasto; alerta admin acima de 5 créditos/dia e reserva Gemini direto pela chave do suporte
- [x] Fila sem IA e publicação sem chamadas quando todos os vereditos existem; migrations 0058–0060 e cinco serviços publicados
- [x] 61 testes e checks passaram; status ao vivo confirma auditoria desativada e produto cacheado retornou 5 fotos com ai_calls=0, sem criar anúncio
- [x] Revisão final encontrou e pausou também `ml-compliance-worker-5min`; correções manuais não fazem mais visão fora de `ml-publish`. Nenhum catálogo, veredito ou anúncio alterado
- [ ] Reserva direta voltar a responder: bloqueada por saldo pré-pago Google esgotado (402 confirmado); pedidos sem IA permanecem na fila

## Acesso ao reembolso da conta admin — 15/11
- [x] Mostrar acesso ao atendimento em Gerenciar assinatura somente com exceção confirmada no servidor; sem estornar ou mudar regras de pedidos anteriores
- [x] 14 testes passaram; botão e destino verificados com a conta autorizada no desktop/celular, sem envio. Atendimento ainda impede novo pedido por reembolso anterior, não pelo prazo. Site não publicado.

## Fotos sem revisão GPT — 14/11
- [x] Usar somente Gemini na publicação, auditoria e conferência; preservar falhas inconclusivas e evidência anterior
- [x] 51 testes passaram; quatro serviços implantados; versão Gemini-only confirmada ao vivo via cabeçalho de ml-publish. Três checks passaram; ml-fix-noncompliant mantém erro de tipo preexistente (moderation). Sem análise paga, alteração de anúncios, catálogo ou pagamentos.

## Upgrade pela diferença integral — 14/11
- [x] Mostrar cotação antes de confirmar; Base → Pro R$39,90
- [x] Fluxo da diferença avulsa no contrato existente e substituição sem pró-rata; migration 0057 e três funções publicadas
- [x] Reserva durável contra clique duplo/resultado incerto; confirmação de pagamento e preservação das datas
- [x] 19 testes e check das três funções passaram; consulta autenticada recusou contrato não elegível sem cobrança
- [ ] Validação financeira ponta a ponta: bloqueada por falta de contrato elegível de teste. Nenhum cliente cobrado; tela de confirmação só verificada com resposta simulada no navegador.

## Cobrança antiga Adriel — 13/11
- [ ] Estornar somente cha_1794575123466_v3t342oi8 (R$39,90), cancelar sub_1791906917331_2242rw67q e resolver incidente após confirmação; bloqueado: sessão solicitante sem papel admin, escolha de conta admin não fornecida. Nenhuma ação financeira/contrato alterado; assinatura nova preservada.
- [x] Corrigir execução pontual para assinatura reembolsada sem cancelled_at e unificar cancelamento durável nos caminhos de confirmação/cortesia; manter autorização global intacta
- [x] 21 testes passaram e deno check de cinco funções passou; estornos futuros continuam exigindo confirmação por transação. Resultado financeiro real não validado por falta de sessão administrativa autorizada.
- [x] Publicadas oito funções de pagamentos/cancelamento afetadas; nenhuma migration, secret ou site publicado. Releitura confirmou contrato antigo e assinatura nova inalterados e incidente ainda aberto.

## AliExpress exclusivo para admins — 12/11
- [x] Fechar acesso direto/favoritos e RPC público com autorização por user_roles
- [x] Bloquear publicação e geração de páginas no servidor, inclusive payloads antigos
- [x] Fechar consultas completas e categorias do Atlas
- [x] Migration 0054 aplicada; seis funções publicadas; admin acessa e Davi recebe zero linhas no link/favoritos/RPC e 403 no ML com e sem ID; quatro testes passaram. Nenhum anúncio criado/alterado.

## Correção de escopo e consulta Davi — 12/11
- [x] Filtro/instrução limitados à última resposta; 22 testes e deno check passaram; publicada somente support-assistant
- [x] Consulta somente leitura: 17 publicações AliExpress em 07/11, 16 active e 1 under_review nos registros; nenhum anúncio alterado

## Continuidade do suporte — 12/11
- [x] Continuar IA após encaminhar para humano, até resposta pública do admin; preservar pausa manual e fechamento
- [x] Histórico completo, orientação antirrepetição e filtro de respostas/trechos iguais; aviso humano só no primeiro encaminhamento
- [x] Testes de continuidade, pausa, nota interna e repetição; check da função
- [x] Publicada somente support-assistant; 20 testes e deno check passaram; nenhuma mensagem enviada a tickets reais. Conversa real não exercitada nesta rodada.

## Conferência gradual, avisos e recuperação restrita — 11/11 (só versão de teste)
- [x] Regras puras da conferência (dois modelos, principal entre 3 primeiras, mínimo 3, parada antecipada, pausa 402/403/429/5xx, lease/fencing) + fila/lease/pausa no banco do teste; 9 testes
- [ ] Função de execução da conferência (estimar/simular/enfileirar/rodar) ligando as regras ao gateway: não concluída; nenhum lote real nem IA usada
- [x] Textos ao cliente: reprovação explícita × instabilidade; instabilidade/503 não consome as 25 tentativas
- [ ] Mostrar a fila dentro da tela Publicações e conferir no navegador logado: não feito
- [x] Prévia somente leitura com manifesto congelado, execução só de IDs aprovados com snapshot/CAS e reversão (não executada)
- [ ] Importar os 99 erros fora da fila: só proposta (exige rascunho original, consentimento e deduplicação)

## Publicação com evidência salva e fila por instabilidade — 11/11
- [x] Reutilizar vereditos explícitos dos dois modelos, incluindo cache de produção, com principal e três fotos aprovadas; nenhuma alteração de catálogo
- [x] Reaproveitar pending_publications e auto-publish-pending com deduplicação, limites, lease e disjuntor persistente; migrations 0051–0052
- [x] Notificação transacional de publicação e ticket após 24h; cron gerenciado 51 a cada 5min substitui o antigo 46 pausado
- [x] 295/820 produtos prontos sem IA; 525 dependem dela; 33 testes Vitest + 35 Deno e checks passaram; produto real com 3 fotos confirmado sem IA
- [ ] Validação completa com publicação e retomada de IA: gateway retornou 402; conta autenticada sem papel admin nem conexão ML ativa
- [ ] Ativar ao enfileirar e pausar agendamento vazio: ferramenta gerenciada bloqueia funções SQL que consultem cron; rotina atual retorna vazia sem IA

## Aviso de fotos na publicação — 09/11
- [x] Separar principal reprovada de falha técnica, reservar checagens para os dois papéis e registrar diagnóstico por tentativa
- [x] 34 testes passaram; somente ml-publish publicada; teste autenticado com três fotos reais em cache retornou NO_ELIGIBLE_PRIMARY_IMAGE/409 e diagnóstico persistido, sem IA nova nem anúncio. Galeria completa e tela do cliente não exercitadas.

## Founder Mode — etapa 1 revisável, sem implantação (09/11)
- [x] Preparar proposta isolada de autorização, execução atômica e consultas agregadas para Qualidade de dados, sem alterar admin/crons
- [x] Reconferir histórico e número candidato (0051); não criar migration ativa nem editar journal
- [x] Preparar recuperação seletiva byte-exata de 0045–0050, snapshots e journal com manifesto
- [ ] Preservar UI do Mac sem recriar o design; integração visual aguarda arquivos locais, indisponíveis aqui

## Liberação dos 74 e parada antecipada — 08/11 07:16 UTC
- [x] Liberar os 74 com snapshot e CAS (execução 16571d52): 74 recuperados; 22 restantes intocados
- [x] Causa do custo: ~10,4 chamadas/produto (todas as fotos + principal testada em várias) e ~0,013/chamada por tokens de raciocínio
- [x] Rodar 388 candidatos C7Drop com parada antecipada (teste db641f3f + execução 84ff7d12): 188 liberados, 181 sem principal, 17 inconclusivos, 2 abaixo de 3; 820 chamadas, acumulado 33,51 de 45
- [x] Relatório em até 10 linhas; 1 candidato novo surgiu depois do início e não foi analisado

## Consolidação sem nova análise — 08/11 07:07 UTC
- [x] Consolidar os 100: 74 candidatos, 9 sem principal elegível, 13 inconclusivos sem principal e 4 abaixo de três aprovadas; sem IA/desbloqueios
- [x] Entregar até dez linhas com dez fotos aprovadas distintas e cinco reprovadas com motivo; custo acumulado estimado 23,150046 créditos (9,687429 histórico + 13,462617 acumulador novo, sem somar repetidamente acumuladores por foto)
- [x] Diagnóstico ML pulado: nenhum endpoint em lote sem anúncio previamente estabelecido; viabilidade não confirmada, sem investigação adicional

## Registro persistente e lote sem desbloqueio — 08/11 06:31 UTC
- [x] Criar e confirmar tabela permanente; resultados arquivados e históricos importados
- [x] Aprovações atuais do lote usam respostas vision_no_retry, não aprovação automática por código
- [x] Primeiro lote de 100 registrado: 1048 avaliações finais por papel (750 aprovadas, 250 reprovadas, 48 inconclusivas), reservas excluídas; sem desbloqueios
- [x] Relatório curto consolidado; diagnóstico pulado sem endpoint conhecido, orçamento acumulado estimado abaixo de 60

## Dois níveis e conclusão dry-run — 08/11 04:39 UTC
- [x] Aplicar principal estrita 500x500 e secundárias permissivas com códigos persistidos por função; duas funções publicadas
- [x] Reclassificar 112 recuperadas: 40 reprovações viram aprovação só por código; 60 chamadas ambíguas sem retry, 0,922857 estimados; final 89/19/4
- [ ] Recuperar 291 respostas e manifesto original dos 100 (73/27): artefatos não disponíveis; não repetir os 73 nem escolher outro lote
- [x] Entregar relatório curto e CSV com 10 aprovadas de produtos distintos / 5 reprovadas; zero desbloqueios
- [x] Reordenação testada, 27 testes e Deno check passaram; ml-publish OPTIONS 200 confirmou two-level-v4; audit OPTIONS 200; nenhum anúncio real

## Parser urgente e primeiro lote autorizado — 08/11 01:17 UTC
- [x] Aceitar cerca JSON completa mantendo esquema estrito; 22 testes passaram; duas funções publicadas
- [x] Reprocessar 112 respostas sem IA: 4 aprovadas, 107 reprovadas, 1 inconclusiva
- [x] JSON puro real confirmado; auditoria dry-run aprovou fotos, ml-publish validate_only validou fotos sem anúncio (conta ML recusou elegibilidade)
- [ ] Selecionar primeiro lote 100 C7Drop legado com estoque e checar restrições
- [ ] Reanalisar sem retry, parar ao ter principal e 3 aprovadas, respeitar 60 créditos/5.000 chamadas
- [ ] Aplicar desbloqueios: suspenso pela instrução 04:39 UTC; apenas relatório dry-run autorizado

## Ajustes aprovados e reanálise restrita — 08/11 00:58 UTC
- [x] Critério banner/colagem/inserção/medidas e principal estrita, esquema português validado sem regex de motivo; publicado 3.6 preservado e JSON mode adicionado após falha de formato
- [x] Reanalisar só 101 rejeitadas e 7 casos nos dois modelos: 112 chamadas, 1,374057 estimados, 101 rejeitadas inconclusivas no esquema estrito; 110 retornos Markdown, sem retries/escritas
- [x] Entregar relatório/CSV com 101 transições para inconclusivo por formato e 7 pares; não há 10 aprovadas válidas (bruto tem só 2 aceites)
- [x] Explicar nota/filtros e propostas no relatório sem aplicar Etapa 4; hash URLs/fila aplicado em migration0047, sem worker/bloqueio
- [x] Consultar saldo/limites: 130,60 créditos na última leitura, nenhum limite; 20 natalinos preservados, 19 sem atualização posterior
- [ ] Reanálise válida em JSON mode depende de nova autorização; sem repetir chamadas automaticamente
- [ ] Indicador/alerta admin depende de baseline 24h ainda não coletado; limiar aprovado apenas +10pp, percentual atual numérico
- [ ] Teste isolado reversível da fila sem tocar produtos reais ainda não exercitado

## Plano ampliado de recuperação — somente leitura nesta rodada
- [x] Reunir respostas brutas das três divergências e quatro diferenças de interpretação e fotos principais no relatório
- [x] Medir catálogo inteiro por fornecedor, motivos e filtros; propor critério, reanálise de galeria, fila, indicador e lotes sem executar
- [x] Conferir estado dos 20: zero perdeu desbloqueio, galeria igual; apenas kit 5 cm atualizado depois, 19 aguardam fornecedor
- [x] Preparar plano para aprovação; nenhuma mudança em parser, importadores, modelo, regras ou anúncios

## Execução por etapas do plano ampliado aprovado
- [x] Etapa 1: critério físico/embalagem versus overlay e interpretação estruturada versionada implementados localmente; 26 testes simulados passaram, sem IA real ou alteração de produtos
- [x] Publicar critério Etapa 1 após aprovação específica 00:58; modelo permanece 3.6, só ml-publish/ml-catalog-vision-audit publicadas
- [x] Etapa 2 simplificada: hash URLs/fila aplicado, sem mexer importadores/bloqueios; sem conteúdo de imagem
- [ ] Etapa 4: propostas entregues, aplicação aguarda aprovação específica; indicador admin/histórico ainda pendente
- [ ] Etapa 5: execução da nova equivalência exige aprovação específica, referência humana e reconciliação do orçamento; nenhum teste pago iniciado
- [ ] Etapa 6: lotes aguardam atualização real dos 19 natalinos e autorização individual

## Recuperação controlada de imagens — novembro
- [x] Sete conflitos recuperados, galerias iguais; CAS somente bloqueio/galeria e snapshots novos, preços/estoque intocados
- [x] Links e razões das duas principais entregues; cascata é foto de embalagem, não confirmação de arte sobreposta
- [x] Comparação 100/200 sem retries: estimado 1,645071; três divergências brutas e quatro diferenças só do parser; produção intacta
- [x] Confirmar versões observadas (auditoria 332→334, publicação 1875→1877, catálogo 1738) e nova revisão tri-state no ar; bundle anterior não disponível
- [x] Mapear gravadores e quantificar snapshot 645/624: 574 sem outro motivo detectável, 50 com evidência adicional; causa exclusiva não comprovável
- [x] Proteger validação visual contra falha técnica/cache negativo/URL heurística; 11 testes, dry-run real e importadores conferidos
- [x] Dry-run 40/290 fotos: 183 aprovadas, 101 reprovadas, 6 inconclusivas; 38 candidatos e 2 outras restrições; custo estimado 2,574444, projeção 43,93/teto proposto 60
- [x] Atualização automática retirou 94 bloqueios por leitura truncada: restaurados somente esses bloqueios, paginação corrigida; zero dos 645 originais liberados
- Limite: gatilho/scrapers ainda bloqueiam por três URLs e pré-checagem por heurística; alinhar no PASSO 3 sem desbloqueio automático. Total concorrente passou a 648.
- [x] PASSO 3 piloto Natal: 13 recuperados com snapshot/CAS; 7 pulados por fornecedor concorrente, 2 principal reprovada, 1 menos de três URLs; fila sem execução automática
- [ ] Preservação após fornecedor: kit 5 cm atualizado 00:15 UTC manteve desbloqueio/oito aprovadas; outros 19 dos 20 recuperados aguardam inclusão em atualização real
- [ ] Restante aguarda aprovação por etapa do plano ampliado e conferência do fornecedor; gravador/REP-p excluídos e outros riscos apresentados antes
- [x] Proposto Gemini 3.8 Flash, tarifa igual/custo condicional e teste de 100 fotos; nenhum modelo trocado ou inferência nova no piloto; teto 60/5.000 com pausas 25%/50%

## Cortesia Igor e aviso de renovação mensal
- [x] Estorno R$ 79,80 confirmado (ref_1794092439013_9qiienm65), motivo registrado, acesso encerrado sem cooldown
- [ ] Cancelamento ValidaPay: bloqueado por HTTP 400; provider_cancelled_at nulo, sem nova tentativa após falha
- [x] Aviso mensal e Como cancelar nos planos, checkout e confirmação por e-mail; vitalício excluído
- [x] Avisos e destino autenticados conferidos, registros financeiros relidos; lembrete exige esforço moderado e não foi implementado

## Leitura de imagens do catálogo
- [x] Corrigir envio das fotos e não memorizar análises inconclusivas como reprovação
- [x] Preservar produtos em falhas temporárias; seis testes passaram e fotos reais foram aprovadas
- [x] Publicar ml-publish e ml-catalog-vision-audit; reavaliar/restaurar os dois produtos e conferir fotos no site autenticado
- Limites: outros produtos anteriormente bloqueados ainda precisam de reavaliação; nenhum anúncio foi publicado. Check Deno de ml-publish mantém dez erros de tipagem preexistentes, enquanto os módulos alterados e a auditoria passam.

## Recorrências após cancelamento/reembolso
- [x] Unificar cancelamento confirmado na ValidaPay com fila de retentativas para novos pedidos; aproveita reconciliação existente, sem novo agendamento
- [x] Bloquear reativação e efeitos financeiros no webhook e reconciliação; preservar outras assinaturas válidas e adicionar proteção no banco
- [x] Exibir incidentes e diagnóstico histórico somente leitura; estorno em massa desativado e operação pontual exige confirmação/reserva durável
- [x] 15 testes simulados passaram, sete funções publicadas e diagnóstico autenticado conferido; logs da reconciliação sem movimentações e oito contratos históricos sem alterações
- Limite de validação: nenhum cancelamento/estorno real executado; resposta real de agendamento da ValidaPay permanece não exercitada. Falha antes/depois do envio de estorno reservado exige revisão manual, nunca repetição cega.

## Admin — Fase 1
- [x] Paginar Usuários no servidor com abas, busca e contadores globais
- [x] Corrigir leituras inválidas de role e validar quatro índices com EXPLAIN
- [x] Quatro testes de entrada e nove regras SQL; abas/página/busca e 401/400 conferidos sem gravações; abertura 40,3s (função 546) → 4,3s (200), duas chamadas principais
- Escopo: não alterar Suporte, Reembolsos, pagamentos nem registros de clientes

## Nova compra após reembolso e FAQ 5
- [x] Liberar cooldown no webhook e na tentativa de publicar somente para nova assinatura paga ativa posterior ao reembolso
- [x] Contar, limpar e reconferir: 59 cooldowns ativos, 1 elegível liberado, 58 mantidos e zero elegíveis restantes
- [x] Atualizar FAQ 5: 52 artigos publicados, cinco novos; links e menus conferidos, preservando ressalvas sobre causas do ML
- [x] Nove testes passaram; publicadas validapay-webhook e ml-publish; FAQ verificado no navegador e webhook recusou token inválido. Sem executar nova compra/publicação real; check Deno de ml-publish segue com erros preexistentes

## Oferta vitalícia para novas compras
- [x] Substituir opção anual por vitalício sem mudar assinaturas existentes
- [x] Configurar pagamento único confirmado e acesso sem expiração
- [x] Exibir preço final igual ao mensal e referência 20% maior com clareza
- [x] Validar preços e checkout autenticado na ValidaPay sem pagar; 13 testes passaram
- [x] Liberar vitalícios pagos sem webhook (busca da cobrança na ValidaPay) e novos preços 89,90/179,80/427,90

- [x] Simplificar a home mobile para o primeiro anúncio
- [x] Exibir preços e estimativas honestas nos cartões mobile, mantendo vendas e avaliações simuladas
- [x] Personalizar e ordenar produtos com dados reais
- [x] Melhorar categorias, toque e carregamento
- [x] Registrar o funil da home mobile
- [x] Validar celular e preservar desktop
- [x] Destacar preço sugerido e sobra bruta estimada na ficha mobile
- [x] Unificar a estimativa entre home, ficha e publicação
- [x] Simplificar ações, manter publicação fixa e avisar sobre plano
- [x] Remover métricas sem origem verificável da ficha
- [x] Medir ficha, importação, conexão, planos e publicação
- [x] Validar a ficha em celulares e preservar o desktop
- [x] Tornar honestas e claras as quatro etapas da publicação mobile
- [x] Preservar o rascunho ao fechar ou conectar o Mercado Livre
- [x] Gerar descrição automaticamente e mostrar prévia editável
- [x] Medir avanço, saída, erros e duração do fluxo de publicação
- [x] Validar o novo fluxo em celulares e preservar o desktop
- [x] Sincronizar aumentos de custo C7 com preços no Mercado Livre, preservando margem e pausando em falhas

## Pagamento antes da ativação da conta de vendedor
- [x] Fluxo: detalhes → conexão → revisão → plano → pagamento → verificação
- [x] Checagem de vendedor após conexão só em segundo plano (sem modal)
- [x] Aviso honesto antes do pagamento
- [x] Fila `pending_publications` + publicação automática quando a conta liberar
- [x] Lembretes no app (24h/72h) e verificação automática por hora
- [x] Eventos: paid_without_seller, seller_ready_after_paid, pending_publication_*
- [ ] Decidir se os lembretes também vão por e-mail

## Central de Ajuda
- [x] Aplicar o conteúdo revisado do FAQ enviado pelo usuário
- [x] Conferir todos os artigos publicados após a atualização
- [x] Publicar a revisão central-de-ajuda_3 com menus conferidos e sem inferências sobre bloqueios do ML
- [x] Ensinar ao suporte as páginas reais e validar links de navegação em conversa autenticada e FAQ público

## Cancelamento da renovação no suporte
- [x] Separar cancelamento autônomo de reembolso encaminhado à equipe
- [x] Adaptar o botão do cartão à situação da assinatura
- [x] Validar regras e publicar somente o assistente de suporte

## Exceção de prazo admin e proposta de fotos (15/11)
- [x] Implementar exceção ao prazo somente para a conta admin indicada, sem estorno automático
- [x] Validar 23 testes de elegibilidade, oito do assistente e atendimento autenticado: exceção recebida, demais restrições preservadas, nenhum pedido enviado
- [x] Propor conferência sob demanda, reaproveitamento global e teto diário; sem alterar robôs ou análises

## Suspensão da página de vendas (03/12/2026)
- [x] Suspender entrada automática Meta Ads/bio e redirecionar links /vender à landing padrão, preservando origem.
- [x] Preservar o funil e registrar reativação somente por autorização do dono.

## Contexto de reembolso no suporte
- [x] Corrigir cartão conforme a assinatura do cliente, inclusive após cancelar renovação
- [x] Distinguir reembolso da assinatura e da compra na fornecedora
- [x] Validar regras em 31 testes e publicar o assistente sem executar reembolso real
- [ ] Conferir conversa real e cartão no suporte administrativo — sessão disponível sem acesso de administrador

## Auditoria de pagamentos (out/2026)
- [x] ETAPA 1: migrados sem assinatura ValidaPay; status real dos 776 no gateway; webhook token; estornos das duplicidades; eventos ativos no painel
- [x] ETAPA 2: webhook recusa ativação sem chargeId sem confirmação; token obrigatório; eventos de reembolso tratados; erro nowIsoRefund corrigido; publicado e testado (401 sem token)
- [ ] ETAPA 3: aguardando aprovação da proposta (expiração em modo simulação + aviso de 7 dias para migrados)

## Pré-requisitos da ETAPA 3 (auditoria)
- [x] 1. Paginação confirmada (100 reais); 638 consultadas por ID: 8 pagando, 211 canceladas, 20 inexistentes, 339 nunca ativadas
- [x] 2. Bug dos 80 não existe: ativação atualiza o período; recorrência parou no gateway
- [x] 3. Nenhum dos 18 era pago; falha de consulta já vai para fila de reprocessamento
- [ ] 4. Monitorar 24h se algum evento real foi recusado com 401 (até agora: nenhum evento, nenhum 401)
- [x] 5. MP: token morto (401), 2 preapprovals exigem cheque manual; Stripe: 2 ativas cobrando sem sincronizar período
- [x] 6. Lista das 94 duplicadas MP entregue em CSV (R$ 4.839,40)
- [x] 7. Anúncios ML NÃO são pausados ao voltar ao grátis (só no reembolso); aviso não promete pausa

## Pagar de novo com plano vencido (01/01/2027)
- [x] Etapa 1: contagem só com leitura das assinaturas vencidas
- [x] Etapa 2 pronta e testada (29 testes), guardada em `.lovable/reviews/pagar-de-novo-plano-vencido.patch`, fora da função para não ser publicada
- [ ] Aplicar o patch e publicar só a `validapay-checkout`: aguarda o "pode publicar" do Felipe
- [ ] Outra etapa (não começar sem pedido): lista "Cobrança dupla" e pagamentos em conferência no admin; `past_due` com cartão aberto
- [x] Decidido: manter a devolução automática de mesmo plano e valor em até 36 horas; os demais casos vão para o admin

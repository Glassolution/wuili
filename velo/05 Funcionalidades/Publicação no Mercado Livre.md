---
atualizado: 2027-01-02
fontes: [roadmap.md, AGENTS.md]
---
# Publicação no Mercado Livre

Fluxo, no celular e no computador (02/01/2027, pedido do dono): **detalhes → revisão → Publicar → planos → pagamento → conexão do Mercado Livre → publicar**.
- Sem plano, a pessoa configura o anúncio inteiro; `PlansUpgradeModal` só abre ao clicar em "Publicar produto" e, se ela desistir, a revisão continua aberta. Com plano e sem conta conectada, o botão da revisão vira "Continuar para conexão". Com conta conectada, publica direto.
- Sem plano a IA responde 402, então título, tradução e descrição pelo Tilo só rodam depois do pagamento; a descrição pode ficar em branco até lá.
- Volta do pagamento: `AssinaturaConfirmadaPage` (ou `PosPagamentoRetomada`, se o Pix compensar depois) abre o mesmo produto com `?publicar=1`, na etapa de conexão. Voltar do Mercado Livre, com sucesso ou erro, também cai no mesmo anúncio.
- Os números das etapas no rascunho não mudaram (1 detalhes, 2 conexão, 3 revisão); só a ordem na tela. Teste: `ImportProductModal.test.tsx`.

- Rascunho preservado ao fechar ou ao sair para conectar o ML.
- Descrição gerada automaticamente com prévia editável → [[IA e modelos]].
- (Histórico: o plano grátis já incluiu 1 publicação vitalícia; hoje publicar exige plano.) O servidor conta todos os anúncios, inclusive pausados/encerrados, devolve `FREE_PUBLICATION_USED` na segunda tentativa e falha fechado se não conseguir contar. Limites dos pagos por plano (anúncios, variações, em massa) → [[Planos e preços]].
- Conta ML ainda sem permissão de vender → rascunho vai para `pending_publications` e `auto-publish-pending` publica quando liberar → [[Pagamento antes da conta de vendedor]].
- Mercado Envios: se o ML gravar o anúncio como "a combinar", registra `SHIPPING_WITHOUT_ME2` e explica como ativar; não bloqueia → [[ME2 não bloqueia publicação]]. `MlMissingInfoModal` tem "Já fiz, verificar de novo".
- Cooldown após reembolso bloqueia publicar até nova assinatura paga → [[Cooldown de reembolso]].
- Medição: avanço, saída, erros e duração do fluxo.
- Fotos: somente Gemini 3.8 em novas análises; vereditos explícitos são globais por URL e nunca reanalisados, inclusive entre clientes/produtos. Na publicação para nas 6 boas (mínimo 3 com principal) e o resto é conferido depois → seção "Fotos por produto e por vendedor".
- Inconclusiva/erro: no máximo duas tentativas e depois 24h; falta de crédito não conta tentativa. Sem teto de gasto ou limite diário; admin recebe notificação quando o uso de IA de fotos passa de 5 créditos/dia.
- Instabilidade de IA: pedido durável na mesma fila e publicação automática quando a IA voltar; fotos reprovadas/sem veredito nunca são enviadas. Produto inteiro com vereditos suficientes publica sem chamar IA.
- Crédito Lovable esgotado usa Gemini direto pela `GEMINI_API_KEY` do suporte. Em 16/11 a reserva também estava sem saldo pré-pago; nenhuma publicação real foi testada.
- **Foto principal gerada na publicação (09/12/2026):** quando não existe principal elegível, `ml-publish` chama `_shared/publication-image-generation.ts` e cria uma foto quadrada com fundo branco a partir da foto real, usando Gemini (→ [[IA e modelos]]). Não gera em `validate_only`, quando a conferência está inconclusiva ou quando já existe principal e faltam apenas secundárias. Cada tentativa fica em `publication_image_generations` (service role, RLS sem acesso direto do cliente) com chave por lojista/produto/referência (desde 30/12 a foto pronta vale para todos os vendedores); `processing` e `uncertain` não geram outra cobrança, e uma foto concluída é reutilizada. O arquivo fica em `product-images/<user_id>/publicacoes/`, entra na mesma conferência visual antes do ML e conta na cota mensal `ai_image_generations` e no uso diário de IA. Falha incerta nunca é reenviada automaticamente; regras de reprovação e nova tentativa: ver "Foto principal gerada sem loop" abaixo.
- **Variedade por lojista:** principal e ordem próprias (`fotosDoVendedor.ts`, 30/12). Nas duas telas de publicação, `gerarTituloVariadoComIa` pede ao `chat` (`mode: product_title`, Gemini já existente) uma formulação diferente sem inventar fatos; a sugestão vai ao campo editável, não sobrescreve rascunho/título editado e, se falhar, mantém o original.
- Notificação após publicação e ticket de suporte após 24h; rotina gerenciada a cada 5 minutos. Crons de auditoria, geração, conformidade e correção de imagens em lote estão pausados; correções manuais não reanalisam fotos.
- Completar opções de anúncios antigos: `ml-variation-completion-preview` é admin e somente leitura, limitada a 10 IDs explícitos, sem renovar tokens e sem aceitar `apply`. Compara opções da fornecedora, estoque, preço sugerido custo × 2, variações atuais, vendas e `family_name`. Na amostra de 29/11, 10/10 eram itens simples com `family_name` e zero vendas, com 40 opções ausentes; nenhum era elegível para acréscimo direto por PUT e nenhum foi alterado.

## Onde está no código
Tela de Publicações (`/dashboard/publicacoes`, `PublicationsPage.tsx`, refeita em 29/11/2026 no modelo "All Product List" que o dono mandou): um painel branco com a barra (busca, "Ordenar" = Mais recentes/Maior margem/Maior preço/Nome, filtro de status Todas/Ativas/Rascunhos/Arquivadas com o total e "Nova publicação" escuro → Catálogo), a faixa "Resumo das publicações" que recolhe (ativas de total, maior lucro por venda com a foto, margem média com medidor, em revisão, arquivadas) e a lista em linhas: foto, nome + "Mercado Livre · MLB…", margem (rótulo Ótima ≥40%/Boa ≥20%/Baixa/Negativa/Sem custo, % e lucro em R$, medidor de meia-lua com tracinhos cheio em 60%), preço com custo, status com ponto e ações (editar, abrir no ML, ⋯ com Ver no fornecedor e Excluir). 10 por página (Anterior / Página X de Y / Próxima). Tudo vem de `user_publications` (preço e custo reais). Abaixo de 1180px de tela a linha encolhe: preço e status sob o nome e só o medidor com %. Saiu a grade de cards e a troca grade/lista. Foto que não carrega vira ícone de pacote.

Front: `src/lib/publicacaoMercadoLivre.ts`, `publicacaoPendente.ts`, `ImportProductModal.tsx`, `AtlasPublishComposer.tsx`, `src/pages/dashboard/PublicationsPage.tsx`. Servidor: `ml-publish` + `_shared/ml-*`, `_shared/publication-image-generation.ts`, `catalogLink.ts`, `refundCooldown.ts`. Controle de fotos geradas: `publication_image_generations` (migration 0083).

Visual do `ImportProductModal` (22/12/2026, pedido do dono): drawer branco com cinzas neutros como a Início, ícones Hugeicons, preço num bloco só (campo grande + sobra bruta embaixo), taxas do ML num bloco que abre e fecha, e o Tilo (`AtlasAvatarIcon`, peça `FalaDoTilo`) no preço sugerido, no botão "Escrever/Reescrever com o Tilo" da descrição e no anúncio publicado. No celular, o rótulo da etapa só aparece na atual e o "Cancelar" some a partir da etapa 2. Lógica do fluxo não mudou. Mesmo dia, depois: o drawer tem no máximo metade da tela (`clamp(480px, 50vw, 600px)` no desktop; achado estreito demais, virou `clamp(560px, 62vw, 780px)`) e perdeu a coluna da direita; foto, nome e estoque do produto foram para o cabeçalho. O preço virou campo claramente editável: borda própria, rótulo "Toque para editar", lápis à direita (clicar foca e seleciona o valor). Ajuste seguinte ("grande e colado"): campo compacto (240px) à esquerda e a sobra bruta ao lado, com selo da margem e a nota das taxas embaixo; no celular, um embaixo do outro. O link virou "Voltar ao sugerido (R$ X)".

**Preço e lucro (02/01/2027, pedido do dono):** `src/components/dashboard/PrecoELucro.tsx` + `.css`. Tudo centralizado no mesmo eixo: em cima **Custo do produto** e **Você vende por** lado a lado, com um fio fino no meio (lápis e linha azul mostram que o preço é o campo; "Usar R$ X" quando sai do sugerido); embaixo, no centro, o Tilo e **Seu lucro por venda** em verde, só um pouco maior (vira "Seu prejuízo por venda" em vermelho se não cobre o custo). Regra que saiu dos ajustes dele: os três valores claros, lucro como resultado, **simétrico, números moderados, sem molduras, sem três cartões enfileirados e sem bloco puxado para a esquerda**; e sem o balão do Tilo com a sugestão. O campo aceita vírgula, ponto e milhar ("1.119,90"). O lucro continua sendo preço menos custo, por isso o "Antes das taxas do Mercado Livre, frete e impostos" e o link "Ver as taxas que ainda saem do lucro" ficam sempre junto; não tirar. O Tilo flutua de leve, dá um pulinho quando o preço muda e faz cara de desculpa quando não há lucro (parado com "reduzir movimento"). Neste modal, na revisão e nas opções da fornecedora a palavra é "lucro"; ficha e cards seguem com "sobra bruta".

Ver também: [[Mercado Livre]], [[Tabelas - Publicações ML]].

## Foto principal gerada sem loop (10/12/2026)
- A foto gerada e as fotos do catálogo aprovadas só como secundárias passam por **análise explícita como principal** (uma chamada Gemini por URL, guardada em `catalog_image_analysis_results` com `image_role = primary`). Texto impresso no produto (ex.: "60W") não conta como sobreposição.
- `publication_image_generations`: `primary_ineligible` substitui `rejected`; `primary_review_code/reason` guardam o motivo real; `retry_of` marca a única nova tentativa permitida por lojista e produto, com instrução ajustada ao motivo.
- Sem principal e sem tentativa restante: código `PRIMARY_PHOTO_UNAVAILABLE`, pedido da fila vai para `needs_photo` e os admins recebem um aviso por produto.
- Onde está no código: `_shared/publication-image-generation.ts` (`planPrimaryGeneration`), `_shared/ml-image-vision.ts` (`analyzePrimary`), `ml-publish`, `auto-publish-pending`.

## Marca de outra empresa no título (28/12/2026)
- Caso real: "Carregador iPhone Turbo 40w Agold…" (MLB8239963310); o ML pediu nota fiscal de originalidade.
- `_shared/tituloMarca.ts`: a marca do aparelho compatível vai para o fim ("Compatível iPhone", ou "Para iPhone" se faltar espaço). A marca real fica onde está (Jbl Go 4, Câmera Xiaomi); quem decide é o título do catálogo. Na dúvida não muda; nunca bloqueia.
- Vale no título que já vem preenchido, na sugestão da IA (que é descartada se citar marca que não é do produto), na tradução, no `chat` e no Tilo. O que a pessoa digita não é alterado.
- Ficha técnica: `inferProductBrand` e `detectBrand` punham **Apple** em produto "para iPhone". Agora marca famosa só entra se for a do produto.
- Catálogo em 28/12: 590 visíveis, 7 ajustados pela regra (3 com a marca logo no começo).

## Publicação que falhava e fila que repetia (29/12/2026)
- **Embalagem:** quatro atributos separados, `SELLER_PACKAGE_HEIGHT/WIDTH/LENGTH` (cm) e `WEIGHT` (g). O antigo `SELLER_PACKAGE_DIMENSIONS` não existe no ML. Se o ML recusar: tenta só o número; recusou os dois, **não publica**, explica ao vendedor e avisa o admin (um por dia). Nunca sai anúncio sem medidas (`_shared/mlPackage.ts`).
- **Erros do ML:** `_shared/mlErroPublicacao.ts` ignora avisos (`type: warning`) e não confunde o id da categoria ("[MLB456045]") com atributo. Preço sempre com 2 casas.
- **Voltagem:** `_shared/mlVoltagem.ts` manda o valor da lista do ML ("110v" → `127V`, bivolt → `127/220V`), no anúncio e nas variações.
- **Fotos:** `fotoBaixavel` (`ml-image-input.ts`) baixa também o nosso Storage, `arquivos.c7integra.com.br` e `c7drop.com.br`. Foto apagada na origem (404/410) sai da lista. Não conseguir medir a foto não segura a publicação.
- **Pausa da IA** (`job_locks` › `publication-image-circuit`): 404 de uma foto enviada por endereço não pausa mais tudo; a fila testa sozinha a cada 5 min e um sucesso limpa a pausa. O admin é avisado (um aviso por dia) da pausa e da fila com mais de 24 h (0120).
- **Fila** (`_shared/filaPublicacao.ts`): instabilidade repete; conta, conexão e plano esperam 24 h (`retomar_em`); recusa que não muda sozinha vira `needs_fix` ou `needs_photo` e a pessoa é avisada uma vez. Publicar pela tela é sempre livre.
- **Conta bloqueada:** textos em `_shared/mensagensVendedorML.ts` e `src/lib/mlSellerBlocked.ts`. `unable_to_list` vem em todo bloqueio e não identifica o motivo.
- `logistic_type = drop_off` é Mercado Envios normal (postar nos Correios), não é erro.

## Fila da conta que ainda não podia vender (29/12/2026, regras do dono)
Código: `_shared/filaContaVendedor.ts` e `auto-publish-pending`. Idade contada por `created_at`.
- **Com plano** = `usuarios_com_plano()`. Sem plano: não publica nem avisa, fica guardado. Se voltar a ter plano, valem as regras abaixo.
- **Até 30 dias:** publica sozinho com custo e estoque atuais, 5 por rodada. Custo que subiu sobe o preço na mesma proporção; custo que caiu mantém o preço escolhido. Preço que não cobre o custo de hoje vira aviso de revisão.
- **Mais de 30 dias:** não publica; vira `needs_review` com um aviso por vendedor (`ml_publication_review`). Já publicado pela pessoa: `duplicate`, sem aviso. Produto sem estoque: espera guardado e avisa quando voltar.
- **Limite do plano:** conta os anúncios que as opções podem gerar; se não couber, espera 24 h.
- Conta ainda bloqueada: confere de 1 em 1 hora, com o token renovado, e no máximo um lembrete por conta (D+1 e D+3).

## Medidas sempre, estoque e Mercado Envios (29/12/2026, 2ª rodada)
- **Medidas:** sem cadastro, vale a estimativa por categoria. Se o ML aceitar o anúncio e não gravar as medidas, ele fica **pausado** na fila `ml_dimension_fixes` (irmãos também) e a `ml-fix-dimensions` grava e reativa. A mesma regra vale em `ml-fix-shipping-dimensions-batch`, `ml-republish-legacy-shipping` (se o novo ficar sem medidas, encerra o novo e mantém o antigo) e `ml-fix-noncompliant` (não reativa sem medidas).
- `ml-fix-dimensions`: só vendedor com plano **e** conta conectada (`_shared/vendedoresConectados.ts`); quem deu errado volta à fila a cada 7 dias; pausa entre anúncios e para no 429.
- **Pausa recusada pelo ML** (`_shared/pausaRecusada.ts`): confere o anúncio, tenta zerar a quantidade e, se não der, grava `user_publications.pausa_erro` e avisa o vendedor (1 por semana).
- **Conta desconectada** com anúncio sem estoque no ar: sai do lote da `ml-sync-stock` e recebe um aviso por semana.
- **Sem Mercado Envios:** `_shared/mercadoEnvios.ts` é o texto único da tela (`AtivarMercadoEnviosModal`), notificação, e-mail (1 por dia), Tilo, suporte e Central de Ajuda. Marca `sem_mercado_envios_em`; a `ml-sync-listings-status` limpa a marca e apaga a notificação quando o anúncio vira me2. Anúncios antigos não recebem aviso.

## Fotos por produto e por vendedor (30/12/2026)
Decisão: [[Foto do produto vale para todos os vendedores]]. Migration `0124_fotos_por_produto`.
- **Foto criada pela IA é do produto** (`planSharedPrimary`): qualquer vendedor reaproveita. Só cria outra se a guardada for reprovada na conferência ou se a foto de referência sair da galeria do catálogo. As tentativas (uma criação + uma correção) contam por vendedor, para a falha de um não travar o outro. Uma criação por vez por produto; criação interrompida é liberada em 15 min.
- **Publicar não espera:** com 3 a 6 aprovadas e uma principal, publica; foto sem resposta não vai no anúncio nem segura o pedido. Antes, uma foto inconclusiva mandava tudo para a fila.
- **Depois de publicar** (`conferirFotosRestantes`, em segundo plano, até 150 s): confere o resto das fotos daquele produto do catálogo e quais servem de principal (`method = followup_primary`). Falha ali não pausa a fila. O que não couber no prazo fica para a próxima publicação do produto. Produto não publicado nunca é conferido.
- Recusa como principal vinda dessa conferência só muda a preferência: se não houver outra, a foto continua valendo e nenhuma foto nova é criada.
- **Combinação do vendedor** (`publication_photo_choices`): principal menos usada pelos outros e ordem própria; fica guardada e só muda se uma foto cair. Produto próprio mantém a capa escolhida pela pessoa.
- Os vereditos por foto não têm vencimento na publicação (os 60 dias eram só da auditoria antiga).
- O Mercado Livre não nos devolve a reprovação de uma foto específica; "reprovada" é a conferência Gemini com as regras do ML.

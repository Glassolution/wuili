-- C7 Etapa 2, preparo da Rodada 4 (19/12/2026): Central de Ajuda com o fluxo novo, 14 artigos
-- (botão "Pagar" no pedido, a Velo faz o pedido na C7 com a etiqueta do ML).
-- Rodada 5 (19/12/2026): os artigos também explicam a carteira (Saldo Velo, "Colocar
-- dinheiro" por PIX dentro da Velo), o "Pagar automaticamente" e o "Pedir reembolso"
-- de venda cancelada/reembolsada no Mercado Livre (até 48 horas). Pedido que a C7 não
-- fez ou cancelou volta para o Saldo Velo (não mais por PIX automático).
-- Ajuste final (20/12/2026), com as respostas da C7: pedidos em lote só em dia útil
-- (12h; FLEX 11h), Saldo Velo disponível × "a entrar" (o que a C7 ainda vai creditar:
-- reembolso aprovado, C7 cancelou, produto errado/indisponível), número do pedido na
-- C7 = código da etiqueta (ETQ-…) e devolução sem defeito = produto guardado 60 dias.
-- Antes do lançamento (21/12/2026): saque semanal (pedido até quinta é pago na sexta,
-- na chave Pix) no lugar da "devolução por PIX com análise"; "reservado" no Saldo Velo.
-- Saque manual (22/12/2026): pago pela equipe toda sexta, na chave do momento do pedido;
-- mínimo R$ 20; depósito só sacável 7 dias depois; desde 24/12/2026 (0110, colchão da
-- Velo) o reembolso aprovado cai na hora no Saldo Velo e também só é sacável em 7 dias; trocar a chave
-- bloqueia saques por 24 h. Nenhum artigo fala de PIX automático de saque.
--
-- NÃO APLICAR ANTES DA RODADA 4. Fica fora de drizzle/migrations de propósito:
-- só vai para lá (com o próximo número) no dia em que compra_api virar 'todos'.
-- Antes disso, quem ainda compra no site da fornecedora leria um passo a passo
-- que não existe na tela dele.
--
-- Só textos (UPDATE em help_articles por slug); nada de esquema nem de RLS.
-- O guia "O que fazer depois da venda" de Pedidos (GuiaPosVenda) lê o artigo
-- pos-venda-fluxo do banco, então troca junto.
--
-- Cópia de segurança (22/12/2026): antes de trocar, guarda os 14 artigos como estão em
-- help_articles_backup_rodada4 (RLS ligado, sem policy: só service role). Para desfazer:
--   UPDATE public.help_articles h SET title = b.title, summary = b.summary, content = b.content, updated_at = now()
--   FROM public.help_articles_backup_rodada4 b WHERE h.slug = b.slug;

CREATE TABLE IF NOT EXISTS public.help_articles_backup_rodada4 (
  slug text PRIMARY KEY,
  title text,
  summary text,
  content text,
  copiado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.help_articles_backup_rodada4 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.help_articles_backup_rodada4 FROM anon, authenticated;
GRANT ALL ON public.help_articles_backup_rodada4 TO service_role;
INSERT INTO public.help_articles_backup_rodada4 (slug, title, summary, content)
SELECT slug, title, summary, content FROM public.help_articles
WHERE slug IN ('pos-venda-fluxo', 'frete-venda', 'dados-do-comprador', 'sem-dinheiro-fornecedor', 'rastreio-atraso',
  'defeito-devolucao', 'quanto-custa-vender', 'checklist-primeira-venda', 'reembolso-fornecedora', 'pagar-fornecedor-antes',
  'problemas-etiqueta', 'fornecedor-sem-produto', 'quem-entrega', 'como-a-velo-funciona')
ON CONFLICT (slug) DO NOTHING;

UPDATE public.help_articles
SET summary = 'Quando a etiqueta do Mercado Livre sai, clique em Pagar no pedido. A Velo faz o pedido na C7 com a etiqueta, e a C7 envia direto para o comprador.',
    content = $artigo$1. Quando alguém compra, a venda aparece em **Pedidos**, na Velo.
2. Assim que o Mercado Livre gera a etiqueta da venda, aparece o botão **Pagar** no pedido. Você não precisa baixar a etiqueta nem entrar no site da fornecedora.
3. Clique em **Pagar** e confira o valor do produto na C7.
4. O pagamento sai do seu **Saldo Velo** na hora: o valor fica reservado para o pedido. Se faltar, a Velo gera um **PIX** só do que falta, ali mesmo. Para deixar saldo guardado, use **Colocar dinheiro** no cartão Saldo Velo, no topo de Pedidos (mínimo de R$ 10).
5. A Velo manda os pedidos para a C7 **em lote, só em dias úteis**: às **12h** (FLEX às **11h**). O pedido mostra quando vai, por exemplo "O pedido vai para a C7 hoje às 12h". Pagou depois desse horário, no sábado, no domingo ou em feriado: vai no próximo dia útil. Se o prazo de despacho do Mercado Livre vencer antes do lote, o pedido sai na hora.
6. Antes de comprar, a Velo confere se a venda continua ativa no Mercado Livre. Se ela foi cancelada antes do lote, o pedido não é feito e o valor volta para o seu Saldo Velo disponível.
7. A Velo faz o pedido na C7 já com a etiqueta do Mercado Livre e os dados de entrega. O andamento (pedido feito, separação, envio e rastreio) aparece no próprio pedido. O número do pedido na C7 é o código da etiqueta (**ETQ-…**), que também aparece no pedido: é ele que a C7 usa no atendimento.
8. A C7 despacha o produto com a etiqueta colada (só em dias úteis), e o status no Mercado Livre muda sozinho para "enviado" quando ela é escaneada na postagem.
9. O valor que você pagou volta junto com o lucro quando o Mercado Livre libera o pagamento da venda. Veja [Preciso pagar o fornecedor antes de receber?](/ajuda/pos-venda/pagar-fornecedor-antes).

> **Pagar automaticamente:** no cartão Saldo Velo dá para ligar o **Pagar automaticamente** (vem desligado). Ligado, a Velo paga sozinha com o seu Saldo Velo assim que a etiqueta sai, e o pedido entra no próximo lote, nas vendas com todos os produtos comprados pela Velo. Se o saldo não cobrir, o pedido espera e você recebe um aviso para colocar dinheiro.

> **Se aparecer "Comprar no fornecedor" em vez de "Pagar":** aquele envio tem um produto que ainda não é comprado pela Velo. Nesse caso, faça o pedido no site da fornecedora, anexe a etiqueta do Mercado Livre e escolha "Embalagem" no frete. Veja [Como funciona o frete](/ajuda/pos-venda/frete-venda).

> **Saldo Velo: disponível, a entrar e reservado.** O **disponível** você usa nos pedidos ou saca (**Sacar**). O **a entrar** é valor esperando confirmação, como o de um pedido que a fornecedora cancelou; pode levar alguns dias úteis e, confirmado, vai para o disponível. O **reservado** é o que já está separado para pedidos pagos que vão para a fornecedora no próximo envio.
>
> **Saque:** a equipe da Velo paga os saques por PIX uma vez por semana, **toda sexta-feira**, na chave Pix que estava cadastrada no momento do pedido. Pedidos de saque até quinta entram no pagamento da semana; de sexta a domingo, na sexta seguinte (sexta feriado: no próximo dia útil). A tela mostra a data prevista. **Valor mínimo de saque: R$ 20.** Só o disponível pode ser sacado: dinheiro que entrou por depósito (**Colocar dinheiro** ou o troco de um PIX) e reembolso de venda aprovado só podem ser sacados **7 dias depois** de entrar; para pagar pedidos, valem na hora. A janela **Sacar** mostra quanto está liberado e quando o resto libera. Por segurança, trocar a chave Pix bloqueia novos saques por **24 horas**.

> **Se o pedido não sair:** quando a C7 não consegue fazer o pedido (sem estoque, por exemplo), o valor volta sozinho para o seu disponível. Quando a C7 cancela um pedido já pago, ou o produto veio errado ou ficou indisponível, o valor fica **a entrar** até a C7 creditar. Você não precisa pedir nada.

> **Venda cancelada ou reembolsada no Mercado Livre depois do pagamento:** no cartão Saldo Velo, toque em **Pedir reembolso**, escolha a venda e clique em **Verificar reembolso**, em até 48 horas do cancelamento, se o pedido ainda não foi enviado. Aprovado, o valor cai **na hora** no seu Saldo Velo: você já pode pagar pedidos com ele, e o saque libera em 7 dias. Em casos raros ele fica **a entrar** por alguns dias. Veja [Pedido pago e quero cancelar ou ser reembolsado](/ajuda/pos-venda/reembolso-fornecedora).$artigo$,
    updated_at = now()
WHERE slug = 'pos-venda-fluxo';

UPDATE public.help_articles
SET summary = 'Ao clicar em Pagar, a etiqueta do Mercado Livre vai junto com o pedido para a C7, sem cobrar o frete de novo. No Mercado Livre, o frete grátis segue faixas de preço.',
    content = $artigo$1. O frete da venda já foi pago pelo comprador, pela etiqueta do Mercado Livre. Quando você clica em **Pagar** no pedido, a Velo manda essa etiqueta junto com o pedido para a C7, então você não paga o frete de novo.
2. Se o pedido mostrar **Comprar no fornecedor** (produto que ainda não é comprado pela Velo), anexe a etiqueta no checkout da fornecedora e escolha a opção "Embalagem" no frete. Sem a etiqueta, a fornecedora cobra o frete de novo (PAC, Sedex etc.) e o seu lucro diminui.
3. Sobre frete grátis no Mercado Livre: de R$ 19 a R$ 78,99 é automático e sem custo pra você. Abaixo de R$ 19 o frete fica com o comprador, a menos que você ative o frete grátis e pague por ele. A partir de R$ 79 é obrigatório, com custo dividido entre você e o Mercado Livre.
4. Veja detalhes em [Como funcionam as tarifas do Mercado Livre](/ajuda/mercado-livre/tarifas-mercado-livre).$artigo$,
    updated_at = now()
WHERE slug = 'frete-venda';

UPDATE public.help_articles
SET summary = 'No pedido pago pela Velo, os dados de entrega vão na etiqueta do Mercado Livre: você não precisa digitar nada.',
    content = $artigo$1. Quando você clica em **Pagar** no pedido, a Velo faz o pedido na C7 com a etiqueta do Mercado Livre. Os dados de entrega do comprador já estão na etiqueta, então você não precisa digitar nome, endereço, CPF nem telefone.
2. As informações do comprador continuam aparecendo em **Pedidos**, dentro da Velo, para você acompanhar a venda.
3. Em algumas contas, o Mercado Livre oculta parte das informações do comprador. Isso não atrapalha o pedido, porque a etiqueta vai completa.
4. Se o pedido mostrar **Comprar no fornecedor** em vez de **Pagar**, ao anexar a etiqueta no checkout da fornecedora os dados costumam ser preenchidos sozinhos. Veja [O que fazer depois de uma venda](/ajuda/pos-venda/pos-venda-fluxo).
5. Se faltar alguma informação, abra um chamado com o número da venda.$artigo$,
    updated_at = now()
WHERE slug = 'dados-do-comprador';

UPDATE public.help_articles
SET summary = 'O pedido na C7 é pago com o Saldo Velo (e PIX do que faltar). Sem pagamento, ele não é feito e o produto não sai.',
    content = $artigo$1. Depois de cada venda, clique em **Pagar** no pedido. O valor sai do seu Saldo Velo e, se faltar, você paga a diferença por PIX ali mesmo. O pedido na C7 só é feito depois do pagamento.
2. Você recupera o valor, junto com o lucro após as taxas, quando o Mercado Livre liberar o pagamento. Veja [Onde vejo o dinheiro](/ajuda/mercado-livre/dinheiro-das-vendas).
3. Sem pagar, o pedido não é feito e o prazo de envio da venda continua correndo. Se não conseguir cumprir, veja [Cancelar uma venda](/ajuda/pos-venda/cancelar-venda-ml).
4. Dá para deixar dinheiro guardado no **Saldo Velo** (no topo de Pedidos) com **Colocar dinheiro**, por PIX, a partir de R$ 10. Valores de pedidos que não saíram voltam para lá; reembolsos de venda aprovados também caem lá na hora. Se preferir, saque o disponível ali mesmo (**Sacar**): os saques são pagos toda sexta-feira (pedidos até quinta entram na semana), a partir de R$ 20; dinheiro de depósito e de reembolso de venda só pode ser sacado 7 dias depois de entrar.
5. Com **Pagar automaticamente** ligado e saldo suficiente, a Velo paga sozinha assim que a etiqueta sai, e o pedido vai no próximo lote da C7 (dias úteis, 12h; FLEX 11h). Sem saldo, o pedido espera e você recebe um aviso.
6. Para reduzir risco, considere produtos de custo menor e uma reserva para as primeiras vendas.
7. Veja [Preciso pagar antes de receber](/ajuda/pos-venda/pagar-fornecedor-antes).$artigo$,
    updated_at = now()
WHERE slug = 'sem-dinheiro-fornecedor';

UPDATE public.help_articles
SET summary = 'O andamento do pedido na C7 e o rastreio aparecem no próprio pedido, na Velo. A postagem é feita pela C7.',
    content = $artigo$1. O andamento do pedido na C7 (pedido feito, em separação, enviado) e o rastreio aparecem no próprio pedido, em **Pedidos**, na Velo.
2. O status da venda no Mercado Livre muda pra "enviado" quando a etiqueta é escaneada na postagem. Você não precisa marcar nada.
3. Se ainda não está como enviado, confira no pedido se ele já foi pago pelo botão **Pagar**. Enquanto aparecer "A pagar", o pedido ainda não foi feito na C7. Se aparecer "Pago · vai para a C7 hoje às 12h", ele está no lote: a C7 recebe os pedidos em dias úteis, às 12h (FLEX às 11h), e só despacha em dias úteis.
4. Se o pedido já foi postado e atrasou, responda o comprador pela mensagem da venda no Mercado Livre, avisando que está acompanhando.
5. Se a C7 não postou ou o prazo estourou, abra um chamado com o número da venda e o número do pedido na C7 (ETQ-…). Se a C7 cancelar o pedido, o valor fica a entrar no seu Saldo Velo e fica disponível quando a C7 creditar.$artigo$,
    updated_at = now()
WHERE slug = 'rastreio-atraso';

UPDATE public.help_articles
SET summary = 'Oriente o cliente a abrir uma reclamação no Mercado Livre. O produto volta para a C7, e você trata a devolução pelo botão no pedido.',
    content = $artigo$1. Peça desculpa pelo transtorno e oriente o cliente a abrir uma reclamação direto no pedido do Mercado Livre relatando o problema.
2. Se o cliente devolver o produto, ele volta direto para a C7, que é o seu endereço de devolução. Veja [Qual endereço usar](/ajuda/pos-venda/endereco-cadastro).
3. Para tratar com a C7 a troca ou a devolução do produto, use o botão **Devolução ou reembolso** na tela do pedido, na Velo. Ele abre o WhatsApp da C7 com o número do pedido (ETQ-…) e o produto já escritos; é só contar o motivo.
4. Como a C7 trata: **sem defeito**, não gera dinheiro: o produto fica guardado na C7 por 60 dias e o pedido mostra "Produto guardado na C7 até dd/mm"; **com defeito**, troca; **produto errado ou indisponível**, o valor fica a entrar no seu Saldo Velo até a C7 creditar. A decisão é da C7, depois de receber o produto.$artigo$,
    updated_at = now()
WHERE slug = 'defeito-devolucao';

UPDATE public.help_articles
SET summary = 'Você paga o plano da Velo, as tarifas do Mercado Livre e o produto na C7, pelo botão Pagar. A Velo não cobra comissão sobre as suas vendas.',
    content = $artigo$| Custo | Quem cobra | Quando |
| --- | --- | --- |
| **Plano da Velo** | Velo | Todo mês (mensal) ou uma vez só (vitalício). Valores atuais em **Configurações → Plano**. |
| **Comissão sobre vendas** | Ninguém: a Velo **não cobra** comissão | Nunca |
| **Tarifas do Mercado Livre** | Mercado Livre | Em cada venda, descontadas do valor que você recebe. Veja [Como funcionam as tarifas do Mercado Livre](/ajuda/mercado-livre/tarifas-mercado-livre) |
| **Produto na C7** | C7, pago com o seu **Saldo Velo** pelo botão **Pagar** (ou sozinho, com o Pagar automaticamente) | Depois de cada venda. Veja [Preciso pagar o fornecedor antes de receber?](/ajuda/pos-venda/pagar-fornecedor-antes) |
| **Frete** | Conforme o frete do Mercado Livre | Veja [Como funciona o frete](/ajuda/pos-venda/frete-venda) |

**Planos mensais:** Base R$ 39,90, Pro R$ 79,80 e Business R$ 189,90. **Planos vitalícios (pagamento único):** Base R$ 89,90, Pro R$ 179,80 e Business R$ 427,90. Confira sempre os valores em **Configurações → Plano**, que é o que vale. Veja [Planos da Velo](/ajuda/pagamentos-e-planos/planos-velo) e [Plano vitalício](/ajuda/pagamentos-e-planos/plano-vitalicio).

**Pra saber quanto sobra em cada venda,** veja [Como calcular a margem de um produto](/ajuda/aprenda-a-vender/como-calcular-margem) e [O que significam o preço sugerido e a sobra bruta?](/ajuda/catalogo-e-produtos/preco-sugerido-e-sobra-bruta).

**Dúvida comum:** o pós-venda não tem custo à parte da Velo. O que você paga é o produto na C7, pelo botão **Pagar**, e o dinheiro volta quando o Mercado Livre libera o pagamento da venda. Pedidos que não saíram voltam para o seu Saldo Velo; reembolsos de venda aprovados caem lá na hora. Sacar o saldo disponível não tem custo: o PIX é pago toda sexta-feira (pedidos até quinta), com valor mínimo de saque de R$ 20; dinheiro de depósito e de reembolso só pode ser sacado 7 dias depois. Veja [E se eu não tiver o dinheiro pra pagar a fornecedora?](/ajuda/pos-venda/sem-dinheiro-fornecedor).$artigo$,
    updated_at = now()
WHERE slug = 'quanto-custa-vender';

UPDATE public.help_articles
SET content = $artigo$1. **Escolha um plano** em **Configurações → Plano**. Veja [Planos da Velo](/ajuda/pagamentos-e-planos/planos-velo).
2. **Conecte sua conta do Mercado Livre** em **Configurações → Integrações**. Veja [Como conectar minha conta do Mercado Livre](/ajuda/mercado-livre/conectar-conta).
3. **Verifique a conta no Mercado Pago**, se o Mercado Livre pedir. Veja [Não consigo publicar: conta não verificada](/ajuda/mercado-livre/conta-verificada-mercado-pago).
4. **Ative sua conta como vendedor** no Mercado Livre e **confira o endereço**. Veja [Como ativar minha conta como vendedor no Mercado Livre](/ajuda/pos-venda/ativar-modo-vendedor) e [Qual endereço usar](/ajuda/pos-venda/endereco-cadastro).
5. **Escolha um produto no Catálogo.** Veja [Como escolho um produto no Catálogo?](/ajuda/catalogo-e-produtos/como-escolher-produto).
6. **Publique** e acompanhe o anúncio em **Publicações**. Se der erro, veja [Deu erro ao publicar: o que verificar](/ajuda/publicacao/erro-ao-publicar).
7. **Quando vender,** vá em **Pedidos** e clique em **Pagar** no pedido assim que o botão aparecer. A Velo faz o pedido na C7 com a etiqueta. Veja [O que fazer depois de uma venda](/ajuda/pos-venda/pos-venda-fluxo).
8. **Receba.** O dinheiro cai pelo Mercado Livre. Veja [Onde vejo o dinheiro das vendas](/ajuda/mercado-livre/dinheiro-das-vendas).$artigo$,
    updated_at = now()
WHERE slug = 'checklist-primeira-venda';

-- Mais 6 artigos com o fluxo antigo (pedido do dono, 19/12/2026).

UPDATE public.help_articles
SET title = 'Pedido pago e quero cancelar ou ser reembolsado',
    summary = 'Pedido que não chegou a sair volta ao Saldo Velo disponível. C7 cancelou, produto errado ou indisponível: fica a entrar até a C7 creditar. Venda cancelada no Mercado Livre depois da compra: Pedir reembolso em até 48 horas; aprovado, cai na hora no Saldo Velo.',
    content = $artigo$1. **A venda foi cancelada no Mercado Livre antes de o pedido ir para a C7 (antes do lote), ou a C7 não conseguiu fazer o pedido:** o pedido não é feito e o valor volta sozinho para o seu Saldo Velo **disponível**. Na lista de reembolsos, essa venda aparece como **Já devolvido ao saldo**. Você não precisa pedir nada.
2. **A C7 cancelou um pedido já pago, ou o produto veio errado ou ficou indisponível:** o valor fica **a entrar** no seu Saldo Velo até a C7 creditar; aí passa para o disponível e você recebe um aviso. Você não precisa pedir nada.
3. **A venda foi cancelada ou reembolsada no Mercado Livre depois de a Velo pagar o pedido na C7:** em **Pedidos**, no cartão Saldo Velo, toque em **Pedir reembolso**. Escolha a venda e clique em **Verificar reembolso**. O reembolso vale para vendas canceladas ou reembolsadas no Mercado Livre, pedido em até 48 horas. A Velo confere na hora se a venda é sua, se foi paga pela Velo, se o Mercado Livre mostra o cancelamento ou o reembolso e se ainda não houve reembolso dessa venda (é um por venda). O valor máximo é o que você pagou pelo pedido (produto + FLEX). A Velo também confere com a C7 se o pedido ainda não foi enviado. Aprovado, o valor cai **na hora** no seu Saldo Velo: você já pode pagar pedidos com ele, e o saque libera em 7 dias. Em casos raros ele fica **a entrar** por alguns dias, e você recebe um aviso quando ficar disponível. Se não passar, aparece o motivo. Produto já enviado é devolução: veja o item 4.
4. **O produto já foi enviado e voltou:** sem defeito, não gera dinheiro: o produto fica guardado na C7 por 60 dias e o pedido mostra "Produto guardado na C7 até dd/mm". Com defeito, use o botão **Devolução ou reembolso** na tela do pedido: ele abre o WhatsApp da C7 com o número do pedido (ETQ-…) e o produto já escritos; é só contar o motivo.
5. **Quer o Saldo Velo de volta:** no cartão Saldo Velo, toque em **Sacar**. A equipe da Velo paga os saques por PIX uma vez por semana, **toda sexta-feira**, na chave Pix que estava cadastrada no momento do pedido. Pedidos de saque até quinta entram no pagamento da semana; de sexta a domingo, na sexta seguinte (sexta feriado: no próximo dia útil). A tela mostra a data prevista. **Valor mínimo de saque: R$ 20.** Só o disponível pode ser sacado: dinheiro que entrou por depósito (**Colocar dinheiro** ou o troco de um PIX) e reembolso de venda aprovado só podem ser sacados **7 dias depois** de entrar; para pagar pedidos, valem na hora. A janela **Sacar** mostra quanto está liberado e quando o resto libera. Por segurança, trocar a chave Pix bloqueia novos saques por **24 horas**. O que está a entrar só pode ser usado ou sacado depois de confirmado.
6. Se a venda no Mercado Livre foi cancelada pelo comprador, o dinheiro dessa venda não é liberado pra você. Se a venda ainda está de pé, veja [Cancelar uma venda no Mercado Livre](/ajuda/pos-venda/cancelar-venda-ml) antes de cancelar, porque cancelamento feito por você pesa na reputação.$artigo$,
    updated_at = now()
WHERE slug = 'reembolso-fornecedora';

UPDATE public.help_articles
SET summary = 'Sim: o pedido na C7 é pago pelo botão Pagar, logo depois da venda. O valor volta com o lucro quando o Mercado Livre libera o pagamento.',
    content = $artigo$1. Você só paga depois que vende. Antes da venda, não há custo nenhum com o produto.
2. A C7 não espera a liberação do Mercado Livre, então o pedido é pago na hora com o seu Saldo Velo, pelo botão **Pagar** no pedido (e PIX do que faltar) ou sozinho, com o **Pagar automaticamente** ligado. O valor fica reservado e o pedido vai para a C7 no próximo lote (dias úteis, 12h; FLEX 11h).
3. O dinheiro da venda fica retido no Mercado Pago e só libera depois da entrega e do prazo do Mercado Livre, que varia conforme sua reputação. Por isso não dá pra pagar o pedido com o dinheiro da própria venda.
4. Quando o dinheiro libera, você recupera o que pagou, junto com o lucro, descontadas as tarifas do Mercado Livre.
5. Por isso vale ter uma reserva de caixa, principalmente no início. Deixar dinheiro no Saldo Velo (**Colocar dinheiro**, no topo de Pedidos) evita ficar gerando PIX a cada venda. Veja [Onde vejo o dinheiro das vendas](/ajuda/mercado-livre/dinheiro-das-vendas).$artigo$,
    updated_at = now()
WHERE slug = 'pagar-fornecedor-antes';

UPDATE public.help_articles
SET summary = $r$A etiqueta só existe depois da venda e vai sozinha com o pedido para a C7, que posta o pacote.$r$,
    content = $artigo$1. A etiqueta é gerada pelo Mercado Livre depois que a venda acontece. Quando ela sai, o botão **Pagar** aparece no pedido, na Velo, e a etiqueta vai sozinha junto com o pedido para a C7. Você não precisa baixar nem anexar nada.
2. Se o botão mostrar "Aguardando a etiqueta do Mercado Livre" e a venda mostrar "Pronto para emitir a DC-e", emita a Declaração de Conteúdo pelo computador, porque no app do celular essa opção não aparece. É só clicar em "Emitir DC-e", conferir os dados na tela de revisão e confirmar. Depois disso a etiqueta é liberada.
3. Vendendo com CNPJ, emita a nota fiscal antes: a etiqueta só libera quando o Mercado Livre mostra "imprimir etiqueta".
4. Você não precisa levar o pacote a nenhuma agência nem se preocupar com horário de postagem. A C7 posta o pacote com a etiqueta.
5. O status da venda muda sozinho pra "enviado" quando a etiqueta é escaneada na postagem, você não precisa marcar nada.
6. Se a etiqueta não sair ou der algum erro, abra um chamado com um print e o número da venda.$artigo$,
    updated_at = now()
WHERE slug = 'problemas-etiqueta';

UPDATE public.help_articles
SET summary = $r$Esse artigo cobre o caso em que a C7 fica sem o produto depois que a venda já aconteceu. O que você pagou volta para o seu Saldo Velo.$r$,
    content = $artigo$1. Se a C7 ficar sem estoque na hora do pedido, ela não faz o pedido e o valor que você pagou volta sozinho para o seu Saldo Velo disponível. Se o pedido já tinha sido feito e a C7 cancelar por falta do produto, o valor fica a entrar no seu Saldo Velo até a C7 creditar. O pedido mostra o que aconteceu.
2. Entre em contato com o cliente que comprou, explicando que o produto ficou sem estoque.
3. Pergunte se ele prefere aguardar a reposição ou cancelar a compra com reembolso.
4. Se ele preferir cancelar, processe isso direto pela Central de Vendedores do Mercado Livre.
5. Pause o anúncio na Velo pra não vender de novo até o estoque voltar.

> **Atenção:** cancelamentos feitos pelo vendedor pesam na reputação da conta no Mercado Livre. Se o próprio cliente abrir o cancelamento pelo "Ajuda com a compra", isso é registrado como arrependimento e não afeta sua reputação.$artigo$,
    updated_at = now()
WHERE slug = 'fornecedor-sem-produto';

UPDATE public.help_articles
SET summary = $r$A C7 entrega direto ao seu cliente. Você não precisa enviar nada.$r$,
    content = $artigo$1. Quem separa, embala e despacha o produto é a C7, direto para o seu cliente.
2. Depois da venda, você clica em **Pagar** no pedido, na Velo, e a Velo faz o pedido na C7 com a etiqueta do Mercado Livre. O andamento e o rastreio aparecem no próprio pedido. Veja [O que fazer depois de uma venda](/ajuda/pos-venda/pos-venda-fluxo).
3. A Velo funciona só com operação no Brasil, então não há entrega nem vendedores de outros países.$artigo$,
    updated_at = now()
WHERE slug = 'quem-entrega';

UPDATE public.help_articles
SET summary = $r$Você escolhe produtos do catálogo Velo, personaliza com IA, publica no seu Mercado Livre, e depois de cada venda clica em Pagar no pedido: a Velo faz o pedido na C7.$r$,
    content = $artigo$A Velo reúne produtos de fornecedores brasileiros em um catálogo pronto pra vender. Você não precisa ter estoque, escolhe o produto, ajusta o anúncio e publica na sua conta do Mercado Livre. Pra publicar, é preciso ter um plano ativo (veja [Planos da Velo](/ajuda/pagamentos-e-planos/planos-velo)).

1. Conecte sua conta do Mercado Livre em [Configurações → Integrações](/dashboard/configuracoes?tab=Integra%C3%A7%C3%B5es).
2. Abra o **Catálogo** e escolha um produto.
3. Importe o produto pra sua conta.
4. Use a IA pra gerar título e descrição otimizados, revise e ajuste o que quiser.
5. Publique. O anúncio aparece em **Publicações**.
6. Quando alguém compra, a venda aparece em **Pedidos**. Assim que a etiqueta do Mercado Livre sai, você clica em **Pagar** no pedido e paga com o seu Saldo Velo (ou liga o **Pagar automaticamente** e a Velo faz isso sozinha). A Velo faz o pedido na C7 com a etiqueta, e a C7 envia direto para o comprador. Veja o passo a passo em [O que fazer depois de uma venda](/ajuda/pos-venda/pos-venda-fluxo).
7. Esse valor volta pra você depois, junto com o lucro, quando o Mercado Livre libera o pagamento da venda.

> **Dica:** como você paga o produto antes de receber, é recomendável ter uma reserva de caixa pra cobrir esse intervalo, principalmente no início.$artigo$,
    updated_at = now()
WHERE slug = 'como-a-velo-funciona';

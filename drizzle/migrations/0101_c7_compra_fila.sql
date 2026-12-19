-- Etapa 2, rodada 2: fila da compra pela API da C7 (18/12/2026).
--
-- c7_compras.reserva_n: quantas vezes o total já foi reservado do Saldo Velo.
-- A referência do lançamento no livro-caixa é '<compra>:<n>' (reserva e
-- devolução da reserva), para uma compra que volta para a fila (ex.: carteira
-- da C7 sem saldo) reservar de novo sem cair no "já lançado".
ALTER TABLE public.c7_compras
  ADD COLUMN IF NOT EXISTS reserva_n integer NOT NULL DEFAULT 0;

-- Token do cron da fila (mesmo padrão da 0095: o segredo fica no banco, nunca no SQL do cron).
INSERT INTO public.cron_tokens (name, token)
VALUES ('c7-compras-cron', encode(gen_random_bytes(24), 'hex'))
ON CONFLICT (name) DO NOTHING;

-- Central de Ajuda: endereço de envio e devolução = o da C7, com o nome do
-- próprio vendedor (decisão do dono, Etapa 2). A IA do suporte segue o mesmo texto.
UPDATE public.help_articles
SET title = 'Qual endereço usar no Mercado Livre e na Shopee',
    summary = 'Cadastre o endereço da C7, com o seu nome, como endereço de envio e de devolução.',
    content = $artigo$**Cadastre o endereço da C7, com o seu nome, como endereço de envio e de devolução.** Quem despacha o produto é a C7, direto para o cliente; a venda continua sendo sua.

**Endereço:**
- Nome: o seu nome (é por ele que a C7 identifica o seu pacote)
- Rua Parque Dom Pedro II, 268, Apartamento 22 (o apartamento é obrigatório)
- Bairro: Centro
- Cidade: São Paulo/SP
- CEP: 01022-050

1. **Mercado Livre:** cadastre esse endereço como endereço de envio (remetente) e de devolução. O nome continua sendo o seu.
2. **Shopee:** adicione o endereço, mas **não marque como padrão**.
3. **Devolução:** se o cliente devolver, o produto volta direto para a C7. Depois, peça a devolução ou o reembolso pelo botão **Devolução ou reembolso**, na tela do pedido.
4. **Etiqueta:** é gerada pelo Mercado Livre na venda e vai junto com o pedido para a C7, que despacha.$artigo$,
    keywords = ARRAY['endereço', 'endereco', 'remetente', 'devolução', 'devolucao', 'troca', 'C7', 'fornecedora', 'shopee', 'CEP', 'coleta'],
    updated_at = now()
WHERE slug = 'endereco-cadastro';

---
atualizado: 2026-12-04
fontes: [src/lib/construcaoDaLoja.ts]
---
# Imagem do tema gerada por IA

**Decisão (25/11/2026):** na loja criada pelo chat do [[Atlas]], a imagem de capa do tema (ex.: loja do agro → campo, colheita) é **gerada por IA** com a função `generate-store-banner`, e não buscada no Pinterest ou no Google Imagens.

**Por quê:** foto do Pinterest/Google tem dono; pôr na loja de um seller sem licença expõe o seller e a Velo a pedido de remoção e cobrança de direito autoral. Se um dia quisermos fotos reais, o caminho é um banco com licença de uso comercial (Pexels, Unsplash) via edge function → [[Próximos passos]].

**Revisão (25/11/2026):** a geração pura ainda erra (tarjas, metade da imagem, nome da marca escrito na foto). O dono pediu "buscar banner no Pinterest/Google e pôr uma IA por cima para ajustar". Pinterest/Google continuam fora (foto com dono; ajuste por IA não tira o direito autoral). Proposta no lugar: buscar foto de moda num banco com licença comercial (Pexels/Unsplash) pelo nicho e pelas cores, e usar a IA só para ajustar (tons da paleta, alargar para 16:9, tirar texto). Precisa de chave da API do banco (secret) e deploy de função → [[Próximos passos]].

**Atualização (26/11/2026):** `generate-store-banner` publicada com os prompts originais preservados; o dono aprovou o nome disponível `google/gemini-3-pro-image`, solicitando 16:9/4K, mantendo o fallback existente 2.5 Flash. Exige sessão validada por `auth.getUser`, grava sem recompressão em `assets/{user_id}/capas/{uuid}.{png|jpg}` com service role, devolve URL pública e mantém data URL se o upload falhar. Sem alteração no frontend, buckets ou policies. Logs registram modelo/configuração/dimensões/tempo, nunca o prompt ou dados pessoais. Os quatro primeiros testes reais atingiram limite de memória sem salvar imagens (3,916536 créditos); removidas cópias JSON e a conversão que criava um array intermediário enorme, com cinco testes Deno passando e correção publicada. Após autorização, quatro novas gerações passaram: PNG nativo 5504×3072 (próximo de 16:9, não exato), 39–48 s, quatro URLs públicas HTTP 200/cache de um ano/CORS *, canvas legível no Chromium. Inspeção visual: cores suaves, sem molduras, faixas, texto ou logos visíveis. Custo da rodada 3,911448 créditos, total com falhas iniciais 7,827984; nenhuma repetição adicional.

**Capa leve (26/11/2026):** 4K pesa vários MB e não aparece na tela. A função passa a pedir 2K (prompt enviado à Lovable) e o navegador guarda na loja uma versão de até 2560px em WebP, salva no `assets` (`prepararCapa` + `capaParaALoja`).

**O que não pode sair na capa (26/11/2026, exemplo ruim apontado pelo dono):** trio de modelos com a mesma roupa, enfileiradas em V, pequenas e de corpo inteiro; metade da foto era parede chapada com emenda no meio; bloco de travertino cortado na borda sem ninguém usar; sombra de palmeira sem origem; luz chapada. Virou regra em `DIRECAO_DE_ARTE` (`src/lib/variacoesDaVitrine.ts`), que vai no fim de toda cena e nunca é cortada pelo limite de 600 caracteres: pessoas ocupando quase toda a altura, cabeças no terço de cima; cada pessoa com uma roupa diferente que combina; interação natural; luz com direção e sombra de verdade. Também: nenhuma pose enfileira o grupo; cenário não traz objeto (objeto só entra quando a pose usa: banquinho, bloco, sacola, halter). Refeito no mesmo dia: o trio saiu com roupas diferentes, conversando, luz de janela e fundo contínuo; a dupla, no terraço na hora dourada, um sentado e outro apoiado.

**O que não pode sair nos cards (26/11/2026):** o nome da categoria em português entre aspas ("Calças") fez a IA desenhar uma página de loja inventada — marca falsa, menu e texto sem sentido. A cena do card leva a peça em inglês (`pecaDaCategoria`), nunca o nome da categoria, e `DIRECAO_DOS_DETALHES` começa com "One single real photograph (never a web page, screenshot, mockup or collage)". O look da capa também não entra no card de categoria (vestia blazer por cima da camisa).

**Gemini direto, sem crédito da Lovable (26/11/2026):** cada imagem pelo gateway da Lovable custava ~1 crédito (4K) e os créditos da Lovable ficam para o trabalho no projeto. Com o secret `GEMINI_API_KEY` (o mesmo da função `chat`), a `generate-store-banner` chama direto `generativelanguage.googleapis.com` (`gemini-imagem.ts`: chave no cabeçalho, nunca na URL; tenta `gemini-3-pro-image` → `gemini-3-pro-image-preview` → `gemini-2.5-flash-image`, com 4:3 1K no detalhe e 16:9 2K na capa; log só com modelo, status e motivo). **O gateway da Lovable fica de reserva**: sem a chave, ou se o Gemini falhar (401/403/429 pulam direto; rede e outros erros tentam o próximo modelo antes), para a loja não ficar sem imagem — log `gemini_falhou_usando_lovable`. A resposta traz `provedor` ("gemini" ou "lovable") e o log `generated` também. O custo vira o da conta Google dona da chave (precisa de cobrança ativada para imagem): tabela do Google em 11/2026, Pro a US$ 0,134 por imagem 1K/2K — uma loja de moda com 9 imagens fica em ~US$ 1,2. Testes: `gemini-imagem_test.ts` (Deno). O Claude não tem permissão para publicar funções no Supabase deste projeto: quem publica é a Lovable. **No ar desde 26/11/2026** (Lovable publicou `befab499`; regra também em `supabase/functions/AGENTS.md`). Testes reais: detalhe 4:3 → `gemini-3-pro-image`, 1200 × 896, ~16 s; capa tela cheia 16:9 → 2752 × 1536, ~27 s, `provedor: "gemini"`, loja fitness minimalista (estúdio cinza-claro, modelo à direita, espaço livre à esquerda).

**Capa genérica depois da troca para a API — a causa era o prompt (26/11/2026):** com a geração direto no Gemini as capas ficaram sem graça (uma pessoa alongando num painel liso). Teste A/B com o mesmo modelo (`gemini-3-pro-image`): o prompt antigo saiu profissional (dupla fitness com halter contra parede ao sol; dupla masculina de suéter em estúdio bege), então a API não era o problema. Três coisas no prompt pioraram a capa: (1) os adjetivos de clima da personalidade no `salesAngle`; (2) a regra "uma pessoa só + cenário da personalidade"; (3) o `people` no plural sem número ("models (men and women)") brigando com "One model" da cena — a IA enchia a foto (5–6 pessoas). Decisão: voltou a `cenaDaCapa` que funcionava (cenário, pose e 1–3 pessoas pela variação da capa, sem personalidade); no `salesAngle` vai só o rótulo da personalidade ("estilo minimalista"); `pessoasDaCapa` (`variacoesDaVitrine.ts`) manda o número exato da cena: "exactly one model (nobody else)", "exactly three models (nobody else)", infantil = "exactly one child and one parent". A pose fitness sozinha de alongamento virou "sentada no banco com toalha no ombro". Teste real: loja fitness com uma modelo no banco em estúdio branco curvo; loja ousada com exatamente três modelos rindo contra o céu, em preto e vermelho. Fica da mudança anterior só o título da capa pela personalidade (ver [[Atlas]]).

**Capa com cara de campanha, nunca de banco de imagem (26/11/2026, exemplo ruim apontado pelo dono):** duas modelos com roupa de treino pastel igual, estúdio bege com janela e afundo com halter, sob o letreiro "ENERGIA QUE VESTE". O dono pediu para seguir os banners dos sites de referência (Atara, Alpha, ARM, Nike, Track&Field). O que eles têm em comum: luz dura com sombra de verdade (sol forte, flash direto, noite, preto e branco), roupa preta ou neutra, gente em movimento ou com atitude, recorte fechado e cenário com clima de cidade, pista ou estúdio de contraste. Nenhum usa janela, bege nem roupa de cor combinando.

A causa vinha dos dois lados. No cliente, os cenários tinham janela e estúdio bege, os looks eram "in the palette" e as poses eram paradas com halter. No servidor, o prompt obrigava "soft, slightly desaturated, natural daylight" e punha a cor da paleta na roupa.

Decisões:

- **Cenários da capa** (`variacoesDaVitrine.ts`), todos com luz dura:
  - cheia: céu visto de baixo, pista no pôr do sol, rua à noite, concreto ao meio-dia;
  - estúdio: preto e branco, flash em fundo claro, galpão de concreto;
  - cartão: parede com sombra diagonal, quadra ao ar livre;
  - marca: fundo na cor da loja com flash, estúdio escuro com luz de contorno.
- **Looks fitness:** preto ou neutro, cada pessoa com uma roupa. A paleta entra só como detalhe.
- **Poses fitness:** em movimento (corrida, salto, alongamento esticado, recuperando o fôlego).
- **`DIRECAO_DE_ARTE`:** "Hard light, real shadows. A real ad campaign, never stock or catalogue."
- **Prompt do servidor** (`generate-store-banner/index.ts`): a luz e o tratamento seguem a cena, com direção de arte de campanha. A paleta vira só acento: nunca todos vestidos nela, nunca um filtro de cor por cima, nunca neon. Cena em preto e branco fica em preto e branco. O detalhe segue a mesma regra.

A cena maior mede 580 caracteres, dentro do limite de 600. **No ar desde 26/11/2026:** a Lovable publicou a função com as três mudanças de texto (commit `1a47726f`, hash do código `5b9a25a5…`; o número da versão só aparece no painel). O Claude conferiu o commit linha a linha, mas não consegue ler a função publicada (sem permissão no Supabase deste projeto). Testes reais em 27/11/2026, pelo `gemini-3-pro-image`, 2752 × 1536, ~23 s cada:

- **Sem cena (erro do script de teste, ~US$ 0,40 perdidos):** sol forte e pessoas grandes, mas a cor da loja tomou a parede inteira, e a masculina voltou ao creme com sombra de palmeira. Sem a cena, a função cai no caminho genérico.
- **Com a cena certa:**
  - **Dupla fitness em preto e branco:** estúdio cinza, luz dura, sombra na parede, uma alongando no chão e a outra rindo, de óculos escuros. Lembra a Atara.
  - **Fitness na rua à noite:** asfalto molhado, luzes desfocadas, correndo em direção à câmera de camiseta larga lilás. Lembra a Alpha.
  - **Masculina em estúdio escuro:** luz baixa, jaqueta azul-marinho e calça creme, com sacola sem marca.

Três defeitos corrigidos só na loja (`variacoesDaVitrine.ts`, sem publicar função):

- **Preto e branco com faixa lilás:** a cena preto e branco agora diz "no color anywhere" em vez de "palette only as an accent".
- **Masculino sentado em vez de recortado dos joelhos para cima:** "knees up" virou "from the knees up" em todas as poses, e a da sacola ganhou "standing".
- **Emenda vertical no fundo escuro:** a capa centralizada pede "one seamless backdrop all around (no edge or seam)".

A maior cena tem 579 caracteres e a direção de arte nunca é cortada. Total gasto nos dois testes: cerca de US$ 0,80.

**Cor da loja na roupa e na luz, nunca como filtro (04/12/2026):** numa loja verde, o modelo Elegante passava as fotos geradas para preto e branco e punha uma camada verde por cima (`mix-blend-mode: color`, 60%), e a foto inteira ficava verde. O dono pediu a cor como coloração da cena (iluminação, roupas). Saíram o filtro P&B e a camada (`VitrineElegante.tsx`), e a cena pede "palette in outfits and light, no tint" no lugar de "palette only as an accent" (`cenaDaCapa`, `variacoesDaVitrine.ts`; maior cena ainda dentro dos 600 caracteres, testes passando). Conferido na loja de teste verde: as fotos já vinham com blusa, calça e jaqueta verdes em rua à noite; era só a camada que cobria tudo. Os modelos Premium (capa em `grayscale(0.35)`) e Grafite (`saturate(0.7)`) só tiram um pouco de cor, não pintam: ficaram como estão.

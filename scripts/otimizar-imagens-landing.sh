#!/usr/bin/env bash
#
# Gera as versões WebP responsivas das imagens da landing.
#
# Por que existe: os PNGs originais somam ~9,5 MB. No 4G de um celular simples
# isso é a diferença entre a página aparecer e a pessoa desistir. Os originais
# ficam onde estão (são a fonte); as versões servidas vão para public/landing/.
#
# Requer cwebp (brew install webp). Rode de novo sempre que trocar um original.
#
set -euo pipefail

cd "$(dirname "$0")/.."
ORIG="public"
SAIDA="public/landing"
mkdir -p "$SAIDA"

# Fotos: perda maior é imperceptível e economiza muito.
QUALIDADE_FOTO=68
# Prints de tela têm texto fino — perda alta borra número e letra.
QUALIDADE_PRINT=82

gerar() {
  local arquivo="$1" nome="$2" qualidade="$3"; shift 3
  for largura in "$@"; do
    local destino="$SAIDA/$nome-$largura.webp"
    cwebp -quiet -q "$qualidade" -sharp_yuv -resize "$largura" 0 "$ORIG/$arquivo" -o "$destino"
    printf '%-40s %6s KB\n' "$(basename "$destino")" "$(( $(stat -f%z "$destino") / 1024 ))"
  done
}

echo "→ fotos do topo"
gerar "pessoa 01.png" pessoa-01 "$QUALIDADE_FOTO" 640 960 1280 1672
gerar "pessoa 02.png" pessoa-02 "$QUALIDADE_FOTO" 640 960 1280 1672
gerar "pessoa 03.png" pessoa-03 "$QUALIDADE_FOTO" 640 960 1280 1672

# Fotos da fileira da chamada final (cartões de ~200px; 640 cobre tela retina).
# pessoa 04 = mulher de blusa azul; pessoa 05 = casal conversando.
# Imagem do hero (15/12/2026, mandada pelo dono): fica em PNG transparente, a pedido do dono,
# fora deste script: public/landing/hero-produto-caixa-v3-{686,1022}.png
# (gerar com `sips -Z <largura> public/hero-produto-caixa-transparente.png --out ...`).

echo "→ fotos da chamada final"
gerar "pessoa 04.webp" pessoa-04 "$QUALIDADE_FOTO" 640
gerar "pessoa 05.webp" pessoa-05 "$QUALIDADE_FOTO" 640

echo "→ prints do produto"
gerar "prova-catalogo.png" prova-catalogo "$QUALIDADE_PRINT" 640 960 1440
gerar "prova-atlas.png" prova-atlas "$QUALIDADE_PRINT" 640 960 1360
# Tela do catálogo no celular do hero (recorte de prova-catalogo.png).
# Aparece com ~284px (324px no desktop); 720 cobre tela retina.
gerar "hero-painel-catalogo.png" hero-painel-catalogo "$QUALIDADE_PRINT" 480 720

# Telas reais do painel no topo da landing (30/12/2026, `TopoVitrine`), capturadas com
# produtos públicos do catálogo. A do centro aparece com ~690px; 1440 cobre tela retina.
# A "longa" é só o miolo do catálogo, que rola dentro da moldura.
echo "→ telas do topo"
for tela in catalogo produto publicar conexao chat caixa; do
  gerar "tela-$tela.png" "tela-$tela" "$QUALIDADE_PRINT" 800 1440
done
gerar "tela-catalogo-longo.png" tela-catalogo-longo "$QUALIDADE_PRINT" 640 1080

# Rostos do selo do topo (30/12/2026, `TopoVitrine`): aparecem com 22px, 96 sobra para retina.
# O 1º é a Rafaela, cliente real; os outros são recortes das fotos de campanha (ilustração).
echo "→ rostos do selo"
rosto() { # arquivo, número, x, y, lado do recorte
  cwebp -quiet -q 86 -sharp_yuv -crop "$3" "$4" "$5" "$5" -resize 96 96 "$ORIG/$1" -o "$SAIDA/rosto-$2.webp"
}
rosto "vender/rafaela.jpg" 1 0 0 192
rosto "pessoa 05.webp" 2 605 160 390
rosto "pessoa 02.png" 3 972 222 260
rosto "pessoa 04.webp" 4 350 30 530

# Foto do cartão "Você vende. O fornecedor envia." (30/12/2026, `CartaoDeVenda`). O original já é
# o recorte da foto do login (`login-fundo.webp`) com a parede clareada e esfriada.
echo "→ foto do cartão de venda"
gerar "venda-celular.webp" venda-celular 84 800 1512

# passo-destaque.webp e passo-produto-01..24.webp (30/12/2026, `TresPassos`) não saem daqui:
# são fotos públicas do catálogo C7Drop, encolhidas uma vez para 240 e 120px em fundo branco.
# O mesmo vale para pesquisa-*.webp (`PesquisaDeProdutos`), em 96 e 200px.

# As duas barras da seção "Do produto ao anúncio pronto". São prints de tela
# (texto fino), por isso a qualidade alta. No desktop cada uma ocupa metade de
# 1200px; no celular, a largura toda. 1280 cobre os dois casos com folga.
echo "→ barras da prova visual"
gerar "barra 01.png" barra-01 "$QUALIDADE_PRINT" 640 960 1280
gerar "barra 02.png" barra-02 "$QUALIDADE_PRINT" 640 960 1280

# O logo aparece a 36x36 no cabeçalho e no rodapé. O PNG original tem 146 KB
# para ser desenhado num quadrado de 36px — 96 é o dobro do necessário e cobre
# tela retina. A de 320 é para os quadrados da logo nas faixas de cartões (até ~150px).
echo "→ logo"
gerar "logo.png" logo "$QUALIDADE_PRINT" 96 320

echo
echo "total: $(du -sh "$SAIDA" | cut -f1)"

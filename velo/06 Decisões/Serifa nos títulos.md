---
data: 2026-11-30
status: substituída em 15/12/2026 por [[Inter no site inteiro]]
fontes: [src/index.css]
---
# Serifa nos títulos

**Contexto:** o dono gostou do título em serifa das Configurações em modal ("Perfil", "Suporte") e pediu que essa fonte virasse a fonte principal da identidade visual da Velo, mas sem mexer em sidebar e afins.
**Decisão:** **Instrument Serif** (peso 400) é a fonte de **títulos** do painel; o texto corrido, botões, menus e a sidebar continuam em sans (Hanken/Inter). Fica em `src/index.css`:
- variável `--velo-fonte-titulo` no `:root`;
- todo `h1` dentro do `.dashboard-inter` (título de página) usa a serifa, menos o da sidebar e quem tiver `velo-sem-serifa`;
- a classe `velo-titulo` leva a serifa para qualquer outro título (ex.: saudação "Olá, …" do Início no celular, em `MobileHome.tsx`, e o título e os preços do modal de planos, `VitrineDosPlanos`, que fica fora do `.dashboard-inter`);
- peso forçado em 400 (a fonte não tem negrito) e `font-size-adjust: 0.62`, que aumenta a letra uns 20%, porque ela é estreita e parece menor que o sans no mesmo tamanho.
As Configurações em modal usam a mesma variável (`SERIFA_DAS_CONFIGURACOES` em `CamposDasConfiguracoes.tsx`).
**Por quê:** uma regra só no CSS muda todas as páginas de uma vez, sem mexer página por página (o Lovable edita em paralelo).
**Fora, por enquanto:** a landing (desktop intocável), `h2`/subtítulos de seção. Ver [[Frontend]].

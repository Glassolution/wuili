---
data: 2026-12-25
status: no código
fontes: [../velo_app/lib/tema.dart, ../velo_app/lib/componentes, ../velo_app/lib/telas]
---
# Visual do app no molde do Walmart

**Contexto:** o dono mandou telas do app do Walmart e pediu o design do aplicativo "exatamente igual".
**Decisão:** o app segue a **estrutura e o estilo** delas: abertura azul com o logo no centro, apresentação com cena colorida em cima e uma ideia por página, topo azul com saudação, logo e busca em pílula, botões em pílula, ação secundária como texto sublinhado, campos retos com rótulo em cima, cartões brancos sobre cinza claro, círculos azul-claros com ícone.
- Cores só do app: azul `#0053E2`, azul-marinho `#001E60`, amarelo `#FFC220`, texto `#2E2F32`. O site continua com as cores dele.
- Os personagens das cenas são o Tilo; fotos e textos são da Velo.
**Por quê:** logo, nome, desenhos, fonte e textos do Walmart são deles; copiar também arrisca recusa na revisão da Apple.
**Consequências:** tela nova usa `lib/tema.dart` e `lib/componentes/cabecalho.dart`, sem cor solta. A tela do Walmart+ (assinatura) ficou fora: o app não tem planos. O chat (molde do "Ask Sparky") ainda não existe no app.
Ver: [[Aplicativo de celular]], [[Inter no site inteiro]]

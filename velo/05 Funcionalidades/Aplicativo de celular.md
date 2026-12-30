---
atualizado: 2026-12-25
fontes: [../velo_app/lib, ../velo_app/test, ../velo_app/pubspec.yaml]
---
# Aplicativo de celular

App da Velo em **Flutter** para iPhone e Android, para quem já é vendedor. Em construção: não está em nenhuma loja.

Fica em `velo_app/`, ao lado de `wuili_github/` e **fora** da pasta que a Lovable sincroniza. Ainda não tem repositório Git.

## Decisões do dono (24/12/2026)
- Flutter, um código só para os dois sistemas.
- Primeira versão só com o essencial do vendedor.
- **Nenhuma tela de planos** ou de pagamento no app.
- As licenças da Apple e do Google serão pagas depois.

## Telas
Abertura azul · Apresentação (3 páginas, só na primeira vez; dá para rever em Conta › Conhecer o app) · Entrar · Início (mais vendidos) · Catálogo (busca, categorias, favoritos, preço e ordem) · Produto · Pedidos (Mercado Livre e Minha loja) · Detalhe do pedido · Notificações · Conta (perfil, situação do Mercado Livre, termos, sair, excluir conta).

## Regras
- Mesmo Supabase do site, com a chave pública; quem protege é o RLS. Nenhuma chave secreta no app.
- Entrada só por e-mail e senha. Quem usa Google no site cria uma senha em "Esqueci minha senha"; o link abre no site, por isso o login usa o modo `implicit`.
- Conectar o Mercado Livre e publicar anúncio continuam só no site.
- Favoritos ficam no aparelho.
- Excluir conta chama a mesma função `delete-account` do site.
- Visual no molde do app do Walmart, com a marca da Velo → [[Visual do app no molde do Walmart]].
- Fonte Inter dentro do app (`assets/fontes/Inter.ttf`), sem baixar da internet → [[Inter no site inteiro]].
- Identificador nas duas lojas: `br.com.velods.app`.

## Onde está no código
`lib/telas/` (telas) · `lib/dados/` (consultas) · `lib/regras/` e `lib/modelos/` (espelham as regras do site) · `lib/tema.dart` (cores e estilos) · `lib/componentes/` (topo azul, cartões) · `test/`.

Testar: `flutter analyze` e `flutter test`. Compilar para o simulador: `flutter build ios --simulator --debug`.

Ver também: [[Catálogo]], [[Pedidos e dropshipping]], [[Notificações]], [[Arquitetura geral]], [[Próximos passos]].

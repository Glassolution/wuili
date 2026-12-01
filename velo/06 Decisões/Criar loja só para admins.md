---
data: 2026-11-28
status: no código
fontes: [supabase/functions/atlas-chat/index.ts, src/pages/Index.tsx, src/components/dashboard/AtlasDockPanel.tsx, src/components/dashboard/CardsDaSidebar.tsx]
---
# Criar loja só para admins

**Contexto:** a criação de loja pelo chat do Atlas ainda precisa de ajustes, mas a versão nova precisava ir ao ar logo.

**Decisão:** para o público, o Atlas fica só com **encontrar produtos** e **publicar no Mercado Livre**. Criar loja continua funcionando, mas só para admins.
- Servidor (`atlas-chat`): quando a mensagem cai no roteiro de loja (`pedeLoja`, briefing em andamento ou resposta a `PERGUNTA_LOJA_NOVA`) e a pessoa não é admin, responde `LOJA_EM_BREVE` ("chega em breve") com dois atalhos: achar produto e vender no ML. Uso registrado como etapa `loja_so_admin`.
- Quem é admin no servidor (`ehAdmin`): e-mail da lista (a mesma de `src/lib/adminAccess.ts`), `user_roles.role = admin` ou `profiles.is_admin`.
- Painel: o botão "Criar" e o atalho "Criar uma loja" do "+" (`AtlasDockPanel.tsx`) e o cartão "Conheça os agentes" (`CardsDaSidebar.tsx`) aparecem só com `useContaNoPainel().ehAdmin`.
- Landing (`Index.tsx`): o seletor do hero tem só "Mercado Livre" (padrão) e "Encontrar produtos". Os exemplos e o subtítulo falam só de ML e de produto sem estoque. Os canais que saíram estão num comentário acima de `CANAIS`, para voltar depois.

**Por quê:** esconder só o botão não bastaria, porque qualquer pessoa pode escrever "quero criar uma loja" no chat. A trava fica no servidor, e o painel só esconde o caminho.

**Consequências:** as outras seções da landing ("Duas formas de vender", "Como funciona", FAQ, rodapé) ainda falam de loja própria. Para liberar ao público: tirar a checagem em `atlas-chat`, as condições `ehAdmin` do painel e devolver os canais do hero.
Ver: [[Atlas]] · [[Landing e cadastro]] · [[Lojas públicas e páginas de venda]]

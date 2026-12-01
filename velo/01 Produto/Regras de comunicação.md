---
atualizado: 2026-12-01
fontes: [CLAUDE.md §4, §8, §11]
---
# Regras de comunicação

- Toda a UI em **português do Brasil**; preços em **BRL** (USD → BRL multiplica por 5,0).
- **Nada inventado:** nenhum número, depoimento ou resultado fictício; prova social só do banco (`useLandingStats`) ou da lista `DEPOIMENTOS` (vazia = seção escondida).
- **Nenhuma promessa de ganho.** Diz o que a plataforma faz, nunca quanto se ganha. Única exceção (decisão do dono, 01/12/2026): o `/vender` (título da abertura) mostra o faturamento **mediano** real dos lojistas e o prazo mediano até a 1ª venda, calculado do banco e sempre com o aviso "não é garantia de ganho" → [[Landing e cadastro]].
- **Nada de "grátis"** em botões: não há plano gratuito → [[Planos e preços]].
- **Sem dados mock** na interface; sempre dados reais do Supabase.
- Nunca mostrar produto com `stock_quantity = 0`.
- Suporte/IA nunca manda link da Central de Ajuda em texto livre → [[Reembolso só pela Central de Ajuda]].
- Identidade visual: azul escuro `#1E3A8A`, azul elétrico `#2563EB`, branco/preto, fonte Inter (detalhes no `CLAUDE.md` §10).

Ver também: [[Landing e cadastro]].

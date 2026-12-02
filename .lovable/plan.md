# Tilo com conversas curtas e pessoais

## O que vai mudar
- Reescrever as falas fixas do guia de iniciante, da venda no Mercado Livre, da criação de loja e do FAQ: até três frases curtas por mensagem, uma pergunta por vez, sem hífen ou travessão, sem jargões e com no máximo um emoji.
- Manter listas somente para opções, com até quatro itens e sem marcadores de hífen. Informações como procura e concorrência viram uma frase simples.
- Trocar os títulos do guia para o formato `Passo N de 4: seu nicho`, preservando os marcadores necessários para a conversa avançar.
- Ajustar o tom usando onboarding, memória e histórico já disponíveis: iniciante recebe mais orientação; quem já vende vai direto ao ponto; informalidade e formalidade acompanham a escrita da pessoa. O primeiro nome deixa de aparecer em toda resposta.
- Quando a memória já trouxer nicho ou produto, o Tilo confirma a informação em vez de perguntar novamente.

## Verificação
- Atualizar detectores e testes junto com os textos, cobrindo limites de frases, ausência de hífens e travessões, listas e marcadores das etapas.
- Testar em conta nova: `quero vender`, `acessorios`, `sim` e `oi, como você está?`.
- Testar uma conta de teste marcada como já vende: `quero vender`.
- Conferir as respostas, a abertura da vitrine e a ausência de botões de resposta; entregar os prints.
- Publicar somente as funções do Tilo afetadas depois dos testes. Não alterar preços, pagamentos, pixels, Utmify ou regras de publicação.

## Detalhes técnicos
- Arquivos principais: `supabase/functions/atlas-chat/index.ts`, `vendaNoMl.ts`, `roteiroDaLoja.ts`, `_shared/atlas-faq.ts`, `_shared/atlas-knowledge.ts` e testes relacionados.
- Preservar modelos, chamadas de IA, ações, quotas, persistência e demais regras atuais; a mudança é de redação, personalização e detectores.

---
atualizado: 2026-12-01
---
# Origem do anúncio entre navegadores

Problema: o navegador do Instagram/Facebook não deixa entrar com Google; a pessoa abre no Chrome e a origem (UTM/fbclid), guardada só no primeiro navegador, se perdia.

Decisão:
- Saídas controladas pela Velo (botões de cadastro da landing, "Copiar link" e "Abrir no Chrome" no aviso do login) levam UTMs, fbclid e `vid` (visitor_id) na URL — `urlComOrigem`.
- Primeiro toque com UTM/fbclid vai para `visitor_origins` via RPC `record_visitor_origin` (só insere, nunca sobrescreve; sem e-mail/IP/user_id; site não lê a tabela).
- `vid` válido na URL vira o visitor_id do navegador novo, se ele não tiver origem própria.
- No cadastro (e-mail e Google), `apply_visitor_origin` completa o perfil pelo vid só se não houver nenhuma origem; toque de até 30 dias.
- UTMs no navegador são first-touch por 30 dias; a última visita fica em `velo_signup_origin_last`.
- Placeholder de macro que o Meta não substituiu (`{{campaign.name}}`, `{campaign_name}`, versão codificada `%7B...%7D`) é descartado na captura do site (`limparUtm`, `src/lib/signupFunnel.ts`) e no payload da Utmify (`safeUtm`, `supabase/functions/_shared/utmify.ts`): não vira origem, não ativa o primeiro toque e não sobe para a Utmify. `utm_source=FB`, `ttclid` e os identificadores Meta (`meta_fbclid/fbc/fbp`) ficam como estão, e campanha válida literal (ex.: `Velo modelos 04|120253447419590351`) não é alterada.
- Retorno do Google e checkout não recebem parâmetros: o OAuth acontece no mesmo navegador (origem já guardada) e mudar o redirectTo arrisca a lista de URLs permitidas; a Velo não tem link de confirmação de e-mail.

Onde está no código: `src/lib/origemVisitante.ts`, `src/lib/signupFunnel.ts` (captureOrigin, limparUtm, atribuirCadastroOAuth), `src/pages/LoginPage.tsx`, `src/pages/Index.tsx`, `src/App.tsx`; no envio, `safeUtm` em `supabase/functions/_shared/utmify.ts`.

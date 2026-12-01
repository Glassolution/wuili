# Revisão: limpar placeholders de UTM

Nenhum banco, venda, envio, secret, commit ou publicação foi alterado.

## Resultado dos testes

- Payload simulado com `{{campaign.name}}|{{campaign.id}}`, `{{adset.name}}|{{adset.id}}`, `{{ad.name}}|{{ad.id}}`, `{{placement}}`, `{campaign_name}` e `%7Bcampaign_name%7D`: todos viraram `null`.
- `utm_source=FB` permaneceu `FB`; `meta_fbclid`, `meta_fbc` e `meta_fbp` não foram alterados.
- `Velo modelos 04|120253447419590351` permaneceu exatamente igual.
- Um placeholder não ativa o primeiro toque; um clique válido posterior corrige a origem.
- Vitest: **5 arquivos, 42 testes aprovados, 0 falhas**.
- Deno Utmify/backfill: **2 arquivos, 40 testes aprovados, 0 falhas**.
- Deno primeira compra/Meta/TikTok: **1 arquivo, 5 testes aprovados, 0 falhas**.
- Total: **87 testes aprovados, 0 falhas** nos testes relacionados.
- `git diff --check`: sem erros.

## Diff completo

```diff
diff --git a/src/lib/origemVisitante.test.ts b/src/lib/origemVisitante.test.ts
index 052c0bcd..44af4911 100644
--- a/src/lib/origemVisitante.test.ts
+++ b/src/lib/origemVisitante.test.ts
@@ -40,7 +40,7 @@ describe("URL de saída leva a origem", () => {
   });
 });
 
-import { PRIMEIRO_TOQUE_VALIDADE_MS, captureOrigin, primeiroToqueVigente, readOrigin } from "./signupFunnel";
+import { PRIMEIRO_TOQUE_VALIDADE_MS, captureOrigin, limparUtm, primeiroToqueVigente, readOrigin } from "./signupFunnel";
 
 describe("first-touch por 30 dias", () => {
   const agora = Date.UTC(2026, 10, 30);
@@ -53,6 +53,9 @@ describe("first-touch por 30 dias", () => {
   it("registro antigo sem data não é protegido", () => {
     expect(primeiroToqueVigente({ utm_source: "FB", origem_capturada_em: null }, agora)).toBe(false);
   });
+  it("placeholder antigo também não protege o primeiro toque", () => {
+    expect(primeiroToqueVigente({ utm_source: "{{campaign.name}}", origem_capturada_em: new Date(agora).toISOString() }, agora)).toBe(false);
+  });
   it("segunda visita com outra UTM não troca a primeira", () => {
     localStorage.clear();
     window.history.replaceState({}, "", "/?utm_source=FB&utm_campaign=Camp%7C1");
@@ -64,3 +67,59 @@ describe("first-touch por 30 dias", () => {
     expect(JSON.parse(localStorage.getItem("velo_signup_origin_last") ?? "{}").utm_source).toBe("google");
   });
 });
+
+describe("placeholders de UTM", () => {
+  it("descarta macros literais e codificadas, mas preserva campanha válida", () => {
+    const placeholders = [
+      "{{campaign.name}}|{{campaign.id}}",
+      "{{adset.name}}|{{adset.id}}",
+      "{{ad.name}}|{{ad.id}}",
+      "{{placement}}",
+      "{campaign_name}",
+      "%7Bcampaign_name%7D",
+    ];
+    for (const placeholder of placeholders) expect(limparUtm(placeholder)).toBeNull();
+    expect(limparUtm("Velo modelos 04|120253447419590351")).toBe("Velo modelos 04|120253447419590351");
+  });
+
+  it("captura placeholders como ausentes e deixa um clique válido posterior corrigir a origem", () => {
+    localStorage.clear();
+    const placeholders = {
+      utm_source: "FB",
+      utm_campaign: "{{campaign.name}}|{{campaign.id}}",
+      utm_medium: "{{adset.name}}|{{adset.id}}",
+      utm_content: "{{ad.name}}|{{ad.id}}",
+      utm_term: "{{placement}}",
+    };
+    window.history.replaceState({}, "", `/?${new URLSearchParams(placeholders)}`);
+    captureOrigin();
+    expect(readOrigin()).toMatchObject({
+      utm_source: "FB",
+      utm_campaign: null,
+      utm_medium: null,
+      utm_content: null,
+      utm_term: null,
+      origem_capturada_em: expect.any(String),
+    });
+
+    localStorage.clear();
+    window.history.replaceState({}, "", `/?${new URLSearchParams({ ...placeholders, utm_source: "{{campaign_name}}" })}`);
+    captureOrigin();
+    expect(readOrigin()).toMatchObject({
+      utm_source: null,
+      utm_campaign: null,
+      utm_medium: null,
+      utm_content: null,
+      utm_term: null,
+      origem_capturada_em: null,
+    });
+
+    window.history.replaceState({}, "", `/?${new URLSearchParams({
+      utm_source: "FB",
+      utm_campaign: "Velo modelos 04|120253447419590351",
+    })}`);
+    captureOrigin();
+    expect(readOrigin().utm_source).toBe("FB");
+    expect(readOrigin().utm_campaign).toBe("Velo modelos 04|120253447419590351");
+  });
+});
diff --git a/src/lib/origemVisitante.ts b/src/lib/origemVisitante.ts
index c5aec6df..cf552532 100644
--- a/src/lib/origemVisitante.ts
+++ b/src/lib/origemVisitante.ts
@@ -13,7 +13,7 @@
 */
 import { supabase } from "@/integrations/supabase/client";
 import { lerCliqueMeta } from "@/lib/veloMetaClique";
-import { getVisitorId, readOrigin } from "@/lib/signupFunnel";
+import { getVisitorId, limparUtm, readOrigin } from "@/lib/signupFunnel";
 
 const VISITOR_KEY = "velo_visitor_id";
 const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
@@ -82,7 +82,7 @@ export function adotarVisitorIdDaUrl(): void {
 export function registrarOrigemVisitante(): void {
   try {
     const url = new URLSearchParams(window.location.search);
-    const ler = (c: string) => url.get(c)?.trim().slice(0, 300) || null;
+    const ler = (c: string) => limparUtm(url.get(c));
     const fbclid = url.get("fbclid")?.trim().slice(0, 500) || null;
     if (!ler("utm_source") && !fbclid) return;
     const visitante = getVisitorId();
diff --git a/src/lib/signupFunnel.ts b/src/lib/signupFunnel.ts
index de94753a..834fe2c1 100644
--- a/src/lib/signupFunnel.ts
+++ b/src/lib/signupFunnel.ts
@@ -80,9 +80,15 @@ const ORIGEM_KEY = "velo_signup_origin";
 const ORIGEM_ULTIMA_KEY = "velo_signup_origin_last";
 export const PRIMEIRO_TOQUE_VALIDADE_MS = 30 * 24 * 60 * 60 * 1000;
 
+/** Macros de anúncio não substituídas não são uma origem real. */
+export function limparUtm(valor: string | null | undefined): string | null {
+  const limpo = valor?.trim().slice(0, 300) || null;
+  return !limpo || /[{}]|%7[bd]/i.test(limpo) ? null : limpo;
+}
+
 /** UTMs de anúncio guardadas há menos de 30 dias. Registro antigo sem data não é protegido. */
 export function primeiroToqueVigente(origem: Pick<OrigemCadastro, "utm_source" | "origem_capturada_em">, agora: number): boolean {
-  if (!origem.utm_source || !origem.origem_capturada_em) return false;
+  if (!limparUtm(origem.utm_source) || !origem.origem_capturada_em) return false;
   const em = new Date(origem.origem_capturada_em).getTime();
   return Number.isFinite(em) && agora - em <= PRIMEIRO_TOQUE_VALIDADE_MS;
 }
@@ -125,9 +131,9 @@ const ORIGEM_VAZIA: OrigemCadastro = {
 export function captureOrigin(): void {
   try {
     const params = new URLSearchParams(window.location.search);
-    const ler = (chave: string) => params.get(chave)?.trim().slice(0, 300) || null;
+    const ler = (chave: string) => limparUtm(params.get(chave));
     const utm_source = ler("utm_source");
-    const ttclid = ler("ttclid");
+    const ttclid = params.get("ttclid")?.trim().slice(0, 300) || null;
     const jaTem = localStorage.getItem(ORIGEM_KEY);
     if (jaTem && !utm_source && !ttclid) return;
 
diff --git a/supabase/functions/_shared/utmify.test.ts b/supabase/functions/_shared/utmify.test.ts
index 592dd67c..3fe7ea38 100644
--- a/supabase/functions/_shared/utmify.test.ts
+++ b/supabase/functions/_shared/utmify.test.ts
@@ -246,6 +246,30 @@ Deno.test("privacy filter removes email CPF phone IP and personal names but keep
   assert.equal(safeUtm("Campanha Pessoa", ["Pessoa"]), null);
   assert.equal(safeUtm("Campanha|1234567890123456"), "Campanha|1234567890123456");
 });
+Deno.test("literal and encoded Meta placeholders become absent, while a valid campaign stays unchanged", () => {
+  const placeholders = [
+    "{{campaign.name}}|{{campaign.id}}",
+    "{{adset.name}}|{{adset.id}}",
+    "{{ad.name}}|{{ad.id}}",
+    "{{placement}}",
+    "{campaign_name}",
+    "%7Bcampaign_name%7D",
+  ];
+  for (const raw of placeholders) assert.equal(safeUtm(raw), null);
+  const body = buildUtmifyBody(sub, {
+    ...profile,
+    utm_source: "FB",
+    utm_campaign: placeholders[0],
+    utm_medium: placeholders[1],
+    utm_content: placeholders[2],
+    utm_term: placeholders[3],
+  }, input, { feePercent: 0, isTest: true, now });
+  assert.deepEqual(body.trackingParameters, {
+    src: null, sck: null, utm_source: "FB", utm_campaign: null,
+    utm_medium: null, utm_content: null, utm_term: null,
+  });
+  assert.equal(safeUtm("Velo modelos 04|120253447419590351"), "Velo modelos 04|120253447419590351");
+});
 Deno.test("every activation gets an auditable outcome while renewals stay blocked", () => {
   const selection = { subscriptionId: sub.id, wasActiveBefore: false, cancelAtPeriodEnd: false, event: "payment.success", approvedAt: input.approvedAt, sendRenewals: false };
   assert.equal(utmifyWebhookInput(selection).triggerSource, "webhook_first_purchase");
diff --git a/supabase/functions/_shared/utmify.ts b/supabase/functions/_shared/utmify.ts
index 0ba3050c..98a4045d 100644
--- a/supabase/functions/_shared/utmify.ts
+++ b/supabase/functions/_shared/utmify.ts
@@ -47,6 +47,8 @@ export function safeUtm(value: unknown, personal: Array<string | null | undefine
   if (typeof value !== "string" || !value.trim()) return null;
   let text = value.trim();
   try { text = decodeURIComponent(text); } catch { /* Some campaign names are not URI encoded. */ }
+  // Unreplaced ad macros are absent attribution, never campaign names.
+  if (/[{}]|%7[bd]/i.test(text)) return null;
   // Campaign IDs are allowed; emails, CPF/CNPJ, formatted phones and IPs are not.
   if (/@|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b|\b\d{1,3}(?:\.\d{1,3}){3}\b|\+\d[\d\s()-]{8,}|\(\d{2}\)\s*\d{4,5}-?\d{4}|(?<!\d)\d{11}(?!\d)|(?<!\d)\d{14}(?!\d)/.test(text)) return null;
   if (personal.some(v => v && v.trim().length >= 3 && text.toLowerCase().includes(v.trim().toLowerCase()))) return null;
```

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { pendenciaDoEstadoMl } from "./estadoMl.ts";

// Exact status evidence logged at 03:58:19 and 03:59:43 UTC. Historical tags were not logged.
const pausaReal = { id: "MLB5645053353", seller_id: 2522145515, status: "paused", sub_status: ["paused_by_seller"], price: 96 };

Deno.test("pausa real do vendedor não é pendência", () => {
  assertEquals(pendenciaDoEstadoMl(pausaReal), null);
});
Deno.test("tags e marcadores desconhecidos não provam revisão ou correção", () => {
  assertEquals(pendenciaDoEstadoMl({ ...pausaReal, sub_status: ["paused_by_seller", "unknown_marker"], tags: ["good_quality_picture", "incomplete_technical_specs"] }), null);
});
Deno.test("waiting_for_patch é correção indicada mesmo junto de paused_by_seller", () => {
  assertEquals(pendenciaDoEstadoMl({ ...pausaReal, sub_status: ["paused_by_seller", "waiting_for_patch"] }) !== null, true);
});
Deno.test("under_review sem detalhes ainda é revisão", () => {
  assertEquals(pendenciaDoEstadoMl({ ...pausaReal, status: "under_review", sub_status: [] }) !== null, true);
});
Deno.test("picture_download_pending é processamento explícito, não pausa normal", () => {
  assertEquals(pendenciaDoEstadoMl({ ...pausaReal, sub_status: ["picture_download_pending"] }) !== null, true);
});
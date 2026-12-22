// Quem já está no fluxo da compra pela API da C7 (botão "Pagar" no pedido).
// Desde a 0108 é o público escolhido na Carteira C7 (grupos admin/base/pro/business +
// vendedores escolhidos): ver c7Publico.ts. As IAs (support-assistant e atlas-chat) usam
// isto para falar do fluxo novo só com quem já o vê na tela.
import { lerPublico, liberadoPara } from "./c7Publico.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

export async function fluxoApiLiberado(supa: Supa, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    return await liberadoPara(supa, userId, await lerPublico(supa));
  } catch {
    // Na dúvida, o texto de sempre.
    return false;
  }
}

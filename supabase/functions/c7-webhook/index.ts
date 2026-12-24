// c7-webhook
// ----------
// Recebe os avisos da C7 Integra (Etapa 2): recarga.paga, recarga.estornada e
// webhook.teste. Sem login (verify_jwt = false): quem prova que é a C7 é a
// assinatura C7-Assinatura (HMAC-SHA256 com o secret C7_WEBHOOK_SECRET, janela
// de 5 min). Avisos repetidos (mesmo C7-Entrega) são ignorados.
// Rodízio de chaves (21/12/2026): a C7 assina com o segredo da chave que criou a
// recarga; vale o segredo de qualquer chave cadastrada (C7_WEBHOOK_SECRET e
// C7_WEBHOOK_SECRET_RECARGA_<n>, ver _shared/c7Chaves.ts). Cada chave extra precisa
// ter, no painel da C7, a mesma URL de webhook desta função.
//
// recarga.paga      → credita o valor no Saldo Velo do dono da recarga
//                     (public.c7_recarga_paga, idempotente) e chama a fila de
//                     pedidos (compra que esperava o PIX, ou pagamento automático
//                     que esperava saldo).
// recarga.estornada → tira do saldo só o que ainda não tinha saído
//                     (public.c7_recarga_estornada). Saldo negativo segura os
//                     pedidos do vendedor até cobrir.
// Aporte do colchão (c7_recargas.destino = 'colchao', 0110): as mesmas funções do banco
// creditam ou tiram do colchão da Velo, nunca do vendedor. Aporte estornado depois de usado
// vira "a cobrir" e os admins são avisados.
//
// Responde 2xx rápido (a C7 espera até 10 s e tenta de novo em 10 s, 1 min,
// 5 min e 30 min). Erro nosso → 500, para a C7 mandar de novo.
// Nunca loga o segredo nem a chave da API.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { segredosDoWebhook } from "../_shared/c7Chaves.ts";
import { avisarAdmins } from "../_shared/c7CompraBanco.ts";
import { verificarAssinaturaC7 } from "../_shared/c7Webhook.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Recarga = { id?: string; status?: string; valor?: number | string; pago_em?: string | null; valor_estornado?: number | string };
type Aviso = { id?: string; evento?: string; criado_em?: string; dados?: Recarga };

const numero = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Chama a fila de pedidos sem esperar (a função da fila chega na rodada 2). */
function chamarFila() {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/c7-compras-cron`;
  const tarefa = fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ modo: "fila" }),
  }).then((r) => r.text()).catch(() => undefined);
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  runtime?.waitUntil?.(tarefa);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);
  const segredos = segredosDoWebhook();
  // Sem o segredo não dá para conferir nada: 503 faz a C7 tentar de novo depois.
  if (segredos.length === 0) {
    console.error("[c7-webhook] C7_WEBHOOK_SECRET não configurado");
    return json({ erro: "webhook não configurado" }, 503);
  }

  const corpo = await req.text();
  let assinatura = await verificarAssinaturaC7(corpo, req.headers.get("C7-Assinatura"), segredos[0]);
  for (const s of segredos.slice(1)) {
    if (assinatura.ok || assinatura.motivo !== "assinatura_invalida") break;
    assinatura = await verificarAssinaturaC7(corpo, req.headers.get("C7-Assinatura"), s);
  }
  if (!assinatura.ok) {
    console.warn(`[c7-webhook] recusado: ${assinatura.motivo}`);
    return json({ erro: assinatura.motivo }, 401);
  }

  let aviso: Aviso;
  try {
    aviso = JSON.parse(corpo) as Aviso;
  } catch {
    return json({ erro: "corpo inválido" }, 400);
  }
  const evento = String(req.headers.get("C7-Evento") ?? aviso.evento ?? "");
  const entrega = String(req.headers.get("C7-Entrega") ?? aviso.id ?? "");
  if (!evento || !entrega) return json({ erro: "aviso sem evento ou id" }, 400);

  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // Idempotência: guarda o aviso; se já foi processado, só confirma.
  const { error: insErr } = await supa.from("c7_webhook_eventos")
    .insert({ entrega_id: entrega, evento, payload: aviso });
  if (insErr && !/duplicate|unique/i.test(insErr.message)) {
    console.error("[c7-webhook] gravar aviso:", insErr.message);
    return json({ erro: "falha ao gravar" }, 500);
  }
  if (insErr) {
    const { data: antes } = await supa.from("c7_webhook_eventos").select("processado_em").eq("entrega_id", entrega).maybeSingle();
    if (antes?.processado_em) return json({ ok: true, repetido: true });
  }

  let resultado: Record<string, unknown> = {};
  let erro: string | null = null;
  try {
    const r = aviso.dados ?? {};
    if (evento === "webhook.teste") {
      resultado = { teste: true };
    } else if (evento === "recarga.paga") {
      if (!r.id) throw new Error("recarga sem id");
      const { data, error } = await supa.rpc("c7_recarga_paga", {
        p_c7_recarga_id: String(r.id),
        p_valor: numero(r.valor),
        p_pago_em: r.pago_em ?? null,
      });
      if (error) throw new Error(error.message);
      resultado = (data ?? {}) as Record<string, unknown>;
      // Recarga que a Velo não gerou (ex.: feita no painel da C7): fica registrada, sem dono.
      if (resultado.ok === false && resultado.erro === "recarga_desconhecida") {
        console.warn(`[c7-webhook] recarga ${r.id} não é da Velo`);
      } else if (resultado.ok && !resultado.repetido) {
        // Recarga de compra: a compra vai para a fila. Recarga avulsa ("Colocar dinheiro"):
        // pedidos do "Pagar automaticamente" que esperavam saldo seguem.
        chamarFila();
      }
    } else if (evento === "recarga.estornada") {
      if (!r.id) throw new Error("recarga sem id");
      const { data, error } = await supa.rpc("c7_recarga_estornada", {
        p_c7_recarga_id: String(r.id),
        p_valor_estornado_total: numero(r.valor_estornado),
        p_status: String(r.status ?? ""),
      });
      if (error) throw new Error(error.message);
      resultado = (data ?? {}) as Record<string, unknown>;
      if (Number(resultado.a_cobrir ?? 0) > 0) {
        await avisarAdmins(supa, `c7-aporte-estornado-${r.id}`, 24, "Aporte do colchão estornado",
          `Um PIX de aporte voltou para quem pagou depois de já ter sido usado. Faltam R$ ${numero(resultado.a_cobrir).toFixed(2).replace(".", ",")} no colchão: a fila pode parar até um novo aporte em Carteira C7 › Resumo.`);
      }
    } else {
      resultado = { ignorado: true };
    }
  } catch (e) {
    erro = e instanceof Error ? e.message : String(e);
  }

  await supa.from("c7_webhook_eventos").update({
    processado_em: erro ? null : new Date().toISOString(),
    resultado,
    erro,
  }).eq("entrega_id", entrega);

  if (erro) {
    console.error(`[c7-webhook] ${evento} ${entrega}: ${erro}`);
    return json({ erro: "falha ao processar" }, 500);
  }
  console.log(`[c7-webhook] ${evento} ${entrega} ok`);
  return json({ ok: true });
});

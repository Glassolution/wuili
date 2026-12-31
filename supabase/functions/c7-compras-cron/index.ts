// c7-compras-cron
// ---------------
// Fila da compra pela API da C7 (Etapa 2). Quem chama: cron (x-cron-secret de
// cron_tokens 'c7-compras-cron'), a própria Velo (service role: c7-webhook e
// c7-compra chamam na hora em que um pagamento entra) ou admin logado.
//
// Body { modo }:
//  • "fila" (cron a cada 1 min): um pedido de cada vez (c7_pegar_fila).
//     1. Recargas: consulta na C7 as pendentes que o webhook não confirmou
//        (reserva) e refaz as que ficaram "criando" (mesma Idempotency-Key =
//        mesmo PIX).
//     2. Compras 'enviando' (tentativa que não terminou) e 'na_fila':
//        confere a venda no ML → confere a carteira da C7 (tem que cobrir a soma
//        de todos os Saldos Velo e caber no limite) → reserva o total no Saldo
//        Velo do vendedor (c7_lancar, ref '<compra>:<n>') → POST /pedidos com a
//        Idempotency-Key e o corpo guardados. Pedido recusado → a reserva volta
//        e fica no Saldo Velo (rodada 5: sem PIX automático; o vendedor saca
//        quando quiser pelo "Pedir devolução por PIX").
//     0. Pagar automaticamente (rodada 5): antes da fila, cota e enfileira as
//        vendas novas dos vendedores com o automático ligado (ver automaticos).
//
//  Lote (20/12/2026): pagar (clique, PIX pago ou automático) já RESERVA o total no
//  Saldo Velo (c7_compra_reservar) e grava lote_em (FLEX 11h, normal 12h, dia útil).
//  A fila só pega 'na_fila' com lote_em vencido. Antes da compra confere a venda no
//  ML; cancelada → c7_compra_soltar_reserva (o valor volta ao disponível). A trava
//  da carteira compara com disponível + reservado; o "a entrar" nunca entra na conta.
//  C7 cancelou/estornou depois de pagar → crédito "a entrar" (o Caio credita; o admin
//  marca "C7 creditou" na Carteira C7).
//  • "acompanhar" (cron a cada 30 min): GET /pedidos/{id} das compras feitas que
//     ainda mudam (status, etiqueta, rastreio). CANCELADO/ESTORNADO/REEMBOLSADO →
//     o valor pago volta ao Saldo Velo (c7_compra_devolver_ao_saldo, uma vez só)
//     + aviso ao vendedor e ao admin.
//     Automações (22/12/2026, 0107):
//       – DEVOLVIDO na C7 → produto guardado por 60 dias + aviso ao vendedor (uma vez).
//         Entregues seguem sendo consultados a cada 6 h por 45 dias para pegar a devolução.
//       – "C7 creditou" automático (interruptor credito_automatico, desligado por padrão):
//         carteira − recargas + compras − creditados + retiradas da Velo é constante; o que
//         sobra acima da base é dinheiro que a C7 pôs na carteira. Se a sobra fechar exato
//         com créditos "a entrar" de pedidos CANCELADO/ESTORNADO/REEMBOLSADO e se repetir em
//         duas leituras seguidas, os créditos passam para o disponível. Não fecha → admin.
//     0108 (22/12/2026):
//       – o "C7 creditou" automático também casa créditos de reembolso de venda aprovado,
//         com a mesma regra de ambiguidade;
//       – venda cancelada/reembolsada no ML com a compra feita e a C7 ainda sem enviar →
//         abre o pedido de reembolso pelo vendedor (mesmas conferências) e avisa;
//       – DEVOLVIDO com crédito vivo não vira produto guardado (trigger): avisa o admin;
//       – a partir das 20h, resumo do dia dos reembolsos aprovados sozinhos para os admins.
//
//     0110 (24/12/2026), colchão da Velo:
//       – o "C7 creditou" automático também casa os reembolsos adiantados pela Velo: o valor
//         volta para o colchão (o vendedor já recebeu);
//       – pedido adiantado que a C7 despachou mesmo assim → avisa o admin.
//     0112 (28/12/2026): o colchão é o Saldo Velo disponível de uma conta (c7_sync_state.
//       colchao_user_id). Já está dentro de c7_soma_saldos, então a trava da fila não o soma de
//       novo. Disponível dela abaixo de R$ 100 → avisa o admin (uma vez por dia).
//
// Nunca cobra 2x: a Idempotency-Key é fixa por compra e o corpo é o guardado.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import {
  C7_STATUS_FINAL,
  C7_STATUS_SEM_ENVIO,
  C7SemChave,
  consultarPedidoC7,
  consultarRecargaC7,
  cotarPedidoC7,
  criarPedidoC7,
  criarRecargaC7,
  lerCarteiraC7,
} from "../_shared/c7Api.ts";
import { lerChave } from "../_shared/c7Chaves.ts";
import { desfechoDoErro } from "../_shared/c7Compra.ts";
import { c7ForaDoAr } from "../_shared/c7Escolha.ts";
import { carregarEnvios, conferirNoMl, filtroDono, sellersDoUsuario } from "../_shared/c7Envio.ts";
import { avisarAdmins, COLUNAS_COMPRA, type Compra, entrarNoLote, lerModoCompra, lerSaldo } from "../_shared/c7CompraBanco.ts";
import { gravarCotacao } from "../_shared/c7CompraFluxo.ts";
import { escolherCreditos, filtrarCandidatos } from "../_shared/c7CreditoAuto.ts";
import { liberadoPara } from "../_shared/c7Publico.ts";
import { situacaoGuardada } from "../_shared/c7Reembolso.ts";
import { pedidoDespachado } from "../_shared/c7PedidoAgora.ts";
import { abrirReembolsoVenda, avisarColchaoBaixo } from "../_shared/c7ReembolsoVenda.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

const ORCAMENTO_MS = 100_000;
const agoraIso = () => new Date().toISOString();
const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

async function autorizado(req: Request, supa: Supa): Promise<boolean> {
  const segredo = (req.headers.get("x-cron-secret") ?? "").trim();
  if (segredo) {
    const { data } = await supa.from("cron_tokens").select("token").eq("name", "c7-compras-cron").maybeSingle();
    if (data?.token && data.token === segredo) return true;
  }
  try {
    if (Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null) return true;
  } catch { /* sem segredo de cron configurado */ }
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  const { data } = await supa.auth.getUser(token);
  if (!data?.user?.id) return false;
  const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: data.user.id });
  return isAdmin === true;
}

async function lancar(supa: Supa, p: Record<string, unknown>) {
  const { data, error } = await supa.rpc("c7_lancar", p);
  if (error) throw new Error(`c7_lancar: ${error.message}`);
  return data as { ok: boolean; erro?: string; saldo?: number; repetido?: boolean };
}

async function atualizar(supa: Supa, id: string, campos: Record<string, unknown>, estadoAtual?: string) {
  let q = supa.from("c7_compras").update({ ...campos, updated_at: agoraIso() }).eq("id", id);
  if (estadoAtual) q = q.eq("estado", estadoAtual);
  const { data } = await q.select("id");
  return (data?.length ?? 0) === 1;
}

/** Compra que esperava o lote e não vai (venda cancelada, envio mudou): a reserva volta ao disponível. */
async function soltarReserva(supa: Supa, c: Compra, estado: "cancelada" | "cotada", motivo: string) {
  if (Number(c.valor_reservado) > 0) {
    const { data, error } = await supa.rpc("c7_compra_soltar_reserva", { p_compra: c.id, p_estado: estado, p_motivo: motivo });
    if (error) throw new Error(`c7_compra_soltar_reserva: ${error.message}`);
    return data;
  }
  await atualizar(supa, c.id, { estado, erro: { mensagem: motivo } }, "na_fila");
}

/** Devolve ao Saldo Velo a reserva da tentativa atual (a C7 não cobrou). */
async function devolverReserva(supa: Supa, c: Compra & { reserva_n: number }, motivo: string) {
  if (!(Number(c.valor_reservado) > 0)) return;
  await lancar(supa, {
    p_user: c.user_id, p_tipo: "pedido_volta", p_valor: Number(c.valor_reservado), p_ref: `${c.id}:${c.reserva_n}`,
    p_compra: c.id, p_observacao: motivo,
  });
}

// ── recargas (reserva do webhook) ───────────────────────────────────────────
async function conferirRecargas(supa: Supa, resumo: Record<string, number>) {
  const umMinuto = new Date(Date.now() - 60_000).toISOString();
  const { data } = await supa.from("c7_recargas").select("id,user_id,compra_id,c7_recarga_id,chave_n,valor,status,idempotency_key,created_at")
    .in("status", ["pendente", "criando"]).lt("updated_at", umMinuto).order("updated_at").limit(20);
  for (const r of (data ?? []) as Array<{ id: string; compra_id: string | null; c7_recarga_id: string | null; chave_n: number | null; valor: number; status: string; idempotency_key: string; created_at: string }>) {
    await supa.from("c7_recargas").update({ updated_at: agoraIso() }).eq("id", r.id);
    // Sempre a chave que gerou o PIX (rodízio de chaves, c7Chaves.ts). Chave tirada do ar: pula.
    const vaga = r.chave_n ?? 1;
    if (!lerChave(vaga)) continue;
    if (r.status === "criando") {
      // Caiu entre gravar e gerar o PIX: a mesma chave devolve o mesmo PIX (ou gera agora).
      if (Date.now() - Date.parse(r.created_at) > 50 * 60_000) {
        await supa.from("c7_recargas").update({ status: "erro", erro: "não terminou de gerar" }).eq("id", r.id);
        continue;
      }
      const g = await criarRecargaC7(Number(r.valor), r.idempotency_key, vaga);
      if (g.ok) {
        await supa.from("c7_recargas").update({
          c7_recarga_id: g.dados.id, status: "pendente", copia_e_cola: g.dados.pix?.copia_e_cola ?? null,
          qr_code_url: g.dados.pix?.qr_code_url ?? null, expira_em: g.dados.pix?.expira_em ?? null,
        }).eq("id", r.id);
        resumo.recargas_refeitas++;
      }
      continue;
    }
    if (!r.c7_recarga_id) continue;
    const c = await consultarRecargaC7(r.c7_recarga_id, vaga);
    if (!c.ok) continue;
    if (c.dados.status === "pago") {
      const { data: pago } = await supa.rpc("c7_recarga_paga", { p_c7_recarga_id: r.c7_recarga_id, p_valor: Number(c.dados.valor), p_pago_em: c.dados.pago_em });
      if (pago?.ok && r.compra_id) await pixDaCompraPago(supa, r.compra_id);
      resumo.recargas_pagas_pela_consulta++;
    } else if (["expirado", "cancelado"].includes(c.dados.status)) {
      await supa.from("c7_recargas").update({ status: c.dados.status, copia_e_cola: null, qr_code_url: null }).eq("id", r.id);
      if (r.compra_id) {
        await supa.from("c7_compras").update({ estado: "cotada", updated_at: agoraIso() }).eq("id", r.compra_id).eq("estado", "aguardando_pix");
      }
      resumo.recargas_expiradas++;
    }
  }
}

/** PIX da compra caiu: reserva no Saldo Velo e entra no próximo lote. */
async function pixDaCompraPago(supa: Supa, compraId: string) {
  const { data: c } = await supa.from("c7_compras").select("id,flex,prazo_despacho,automatica,estado").eq("id", compraId).maybeSingle();
  if (!c || c.estado !== "aguardando_pix") return;
  const lote = await entrarNoLote(supa, { id: c.id, flex: c.flex === true }, c.prazo_despacho ?? null, c.automatica === true);
  if (!lote.ok && lote.erro === "saldo_insuficiente") {
    await atualizar(supa, c.id, { estado: "cotada", erro: { mensagem: "O PIX caiu, mas o Saldo Velo não cobre o total. Pague de novo." } }, "aguardando_pix");
  }
}

/** Compras esperando o PIX cujo PIX já foi creditado (webhook) e ninguém pôs no lote. */
async function pixPagosSemLote(supa: Supa) {
  const { data } = await supa.from("c7_compras").select("id").eq("estado", "aguardando_pix").order("updated_at").limit(50);
  for (const { id } of (data ?? []) as Array<{ id: string }>) {
    const { data: rec } = await supa.from("c7_recargas").select("status").eq("compra_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (rec?.status === "pago") await pixDaCompraPago(supa, id);
  }
}

// ── pagar automaticamente (rodada 5) ────────────────────────────────────────
// Vendedores com c7_preferencias.pagar_automatico: venda nova (últimos 3 dias) +
// etiqueta do ML pronta + envio todo ligado à C7 → cota e põe na fila, pagando com
// o Saldo Velo. Sem saldo: a compra fica 'cotada' esperando e o vendedor recebe UM
// aviso para colocar dinheiro. Mesma fila e mesmas travas do clique em "Pagar".
const MAX_COTACOES_AUTO = 10;

async function avisarVendedor(supa: Supa, userId: string, titulo: string, mensagem: string, metadata: Record<string, unknown>) {
  await supa.from("notifications").insert({ user_id: userId, title: titulo, message: mensagem, type: "warning", metadata: { origem: "c7-carteira", ...metadata } });
}

async function automaticos(supa: Supa, resumo: Record<string, number>, inicio: number) {
  const modo = await lerModoCompra(supa);
  if (modo.modo === "desligada" || modo.apiFora) return;
  // Público da compra (0108): só quem está nele paga automaticamente.
  const noPublico = new Map<string, boolean>();
  const { data: prefs } = await supa.from("c7_preferencias").select("user_id").eq("pagar_automatico", true).limit(300);
  let cotacoes = 0;
  for (const { user_id: userId } of (prefs ?? []) as Array<{ user_id: string }>) {
    if (Date.now() - inicio > ORCAMENTO_MS / 2 || cotacoes >= MAX_COTACOES_AUTO) return;
    if (!noPublico.has(userId)) noPublico.set(userId, await liberadoPara(supa, userId, modo.publico));
    if (!noPublico.get(userId)) continue;
    const sellers = await sellersDoUsuario(supa, userId);
    const desde = new Date(Date.now() - 3 * 86_400_000).toISOString();
    const { data: vendas } = await supa.from("orders").select("ml_order_id").eq("platform", "mercadolivre").not("da_velo", "is", false).or(filtroDono(userId, sellers))
      .not("ml_order_id", "is", null).gte("created_at", desde).order("created_at", { ascending: true }).limit(60);
    const ids = ((vendas ?? []) as Array<{ ml_order_id: string }>).map((v) => String(v.ml_order_id));
    if (ids.length === 0) continue;
    const envios = [...new Map([...(await carregarEnvios(supa, userId, ids)).values()].map((e) => [e.chave, e])).values()]
      .filter((e) => e.motivo === null && !!e.etiquetaUrl && e.ativa);
    if (envios.length === 0) continue;
    const { data: existentes } = await supa.from("c7_compras").select("id,user_id,chave_envio,estado,total,espera_saldo_desde,aviso_saldo_em")
      .in("chave_envio", envios.map((e) => e.chave));
    const porChave = new Map(((existentes ?? []) as Array<{ id: string; user_id: string; chave_envio: string; estado: string; total: number | null; espera_saldo_desde: string | null; aviso_saldo_em: string | null }>).map((c) => [c.chave_envio, c]));
    for (const envio of envios) {
      const atual = porChave.get(envio.chave);
      // Só venda sem compra, ou compra só cotada (nunca refaz recusada, cancelada ou já paga).
      if (atual && (atual.user_id !== userId || atual.estado !== "cotada")) continue;
      const saldo = await lerSaldo(supa, userId);
      // Esperando saldo e o saldo ainda não cobre o total já cotado: nem cota de novo.
      if (atual?.espera_saldo_desde && atual.total !== null && saldo + 0.009 < Number(atual.total)) continue;
      if (cotacoes >= MAX_COTACOES_AUTO || Date.now() - inicio > ORCAMENTO_MS / 2) return;
      const ml = await conferirNoMl(supa, envio);
      // Pacote com produto de fora da Velo ou com venda ainda chegando: quem paga é o vendedor, na tela.
      if (!ml.conferido || !ml.ativa || ml.faltam?.length || Number(ml.fora ?? 0) > 0) continue;
      cotacoes++;
      const g = await gravarCotacao(supa, userId, envio, ml.flex, true);
      if (!g.ok) {
        resumo.auto_sem_cotacao++;
        continue;
      }
      const total = Number(g.compra.total ?? 0);
      if (total > 0 && saldo + 0.009 >= total) {
        // Reserva no Saldo Velo agora; a compra vai no próximo lote (mesma fila, mesmas travas).
        const lote = await entrarNoLote(supa, { id: g.compra.id, flex: ml.flex }, ml.prazo, true);
        if (lote.ok) {
          resumo.auto_na_fila++;
          continue;
        }
      }
      const jaAvisou = !!atual?.aviso_saldo_em;
      await atualizar(supa, g.compra.id, {
        automatica: true,
        espera_saldo_desde: atual?.espera_saldo_desde ?? agoraIso(),
        ...(jaAvisou ? {} : { aviso_saldo_em: agoraIso() }),
        erro: { mensagem: `Pagamento automático esperando saldo: faltam ${brl(Math.max(0, total - saldo))}.` },
      }, "cotada");
      if (!jaAvisou) {
        await avisarVendedor(supa, userId, "Coloque dinheiro no Saldo Velo",
          `Uma venda (${envio.mlOrderIds.join(", ")}) está pronta para o pagamento automático, mas faltam ${brl(Math.max(0, total - saldo))} no seu Saldo Velo. Coloque dinheiro em Pedidos › Saldo Velo e o pedido sai sozinho.`,
          { compra_id: g.compra.id });
      }
      resumo.auto_esperando_saldo++;
    }
  }
}

// ── uma compra ──────────────────────────────────────────────────────────────
type Desfecho = "seguir" | "parar";

async function processar(supa: Supa, c: Compra & { reserva_n: number }, resumo: Record<string, number>): Promise<Desfecho> {
  let total = Number(c.total ?? 0);
  if (!(total > 0) || !c.corpo_pedido) {
    await atualizar(supa, c.id, { estado: "cotada", erro: { mensagem: "Compra sem cotação. Pague de novo." } }, c.estado);
    return "seguir";
  }

  if (c.estado === "na_fila") {
    // A venda ainda vale? (cancelada ou despachada no ML → não compra)
    const envio = (await carregarEnvios(supa, c.user_id, c.ml_order_ids)).get(c.ml_order_ids[0]);
    if (envio?.motivo === "ligacao_em_conferencia") {
      // Paga antes de a ligação ficar suspeita: não compra o produto errado; o valor volta ao disponível.
      const msg = "A Velo está conferindo este produto com a fornecedora. O valor voltou para o seu Saldo Velo; assim que ela liberar, pague de novo.";
      await soltarReserva(supa, c, "cotada", msg);
      await avisarVendedor(supa, c.user_id, "Pedido não foi para a C7", `Venda ${c.ml_order_ids.join(", ")}: ${msg}`, { compra_id: c.id });
      resumo.em_conferencia = (resumo.em_conferencia ?? 0) + 1;
      return "seguir";
    }
    if (envio?.motivo === "escolher_variacao") {
      // A ligação mudou depois do pagamento e a variação deixou de ser certa: nunca compra no chute.
      const msg = "A variação deste produto precisa ser escolhida de novo. O valor voltou para o seu Saldo Velo; abra o pedido, escolha e pague.";
      await soltarReserva(supa, c, "cotada", msg);
      await avisarVendedor(supa, c.user_id, "Pedido não foi para a C7", `Venda ${c.ml_order_ids.join(", ")}: ${msg}`, { compra_id: c.id });
      resumo.a_escolher = (resumo.a_escolher ?? 0) + 1;
      return "seguir";
    }
    // Venda do mesmo pacote que chegou depois do pagamento: a compra paga não tem o produto dela.
    const cresceu = !!envio && envio.mlOrderIds.some((id) => !c.ml_order_ids.includes(id));
    if (!envio || envio.chave !== c.chave_envio || envio.motivo === "item_nao_ligado" || cresceu) {
      const msg = "O envio mudou. O valor voltou para o seu Saldo Velo; abra o pedido e pague de novo.";
      await soltarReserva(supa, c, "cotada", msg);
      if (cresceu) await avisarVendedor(supa, c.user_id, "Pedido não foi para a C7", `Venda ${c.ml_order_ids.join(", ")}: chegou outro produto do mesmo pacote. ${msg}`, { compra_id: c.id });
      return "seguir";
    }
    const ml = await conferirNoMl(supa, envio);
    // Falta uma venda da Velo do mesmo pacote: ela já foi para a fila de entrada; a próxima rodada vê o pacote inteiro.
    if (ml.conferido && ml.faltam?.length) {
      resumo.pacote_incompleto = (resumo.pacote_incompleto ?? 0) + 1;
      return "seguir";
    }
    if (!ml.conferido) {
      resumo.ml_sem_resposta++;
      if (Date.now() - Date.parse(c.updated_at) > 30 * 60_000) {
        await avisarAdmins(supa, `c7-compra-ml-${c.id}`, 6, "Compra C7 parada", `A compra ${c.id} espera há mais de 30 min porque o Mercado Livre não responde (${ml.motivo}).`);
      }
      return "seguir";
    }
    if (!ml.ativa) {
      // Cancelada antes da compra: a reserva volta ao disponível do vendedor.
      const msg = "A venda foi cancelada ou despachada no Mercado Livre antes do lote. O valor voltou para o seu Saldo Velo (disponível).";
      await soltarReserva(supa, c, "cancelada", msg);
      await avisarVendedor(supa, c.user_id, "Pedido não foi para a C7", `Venda ${c.ml_order_ids.join(", ")}: ${msg}`, { compra_id: c.id });
      resumo.canceladas++;
      return "seguir";
    }

    // Carteira da C7: tem que cobrir TODOS os Saldos Velo disponíveis + o já reservado para os
    // lotes (dinheiro de um nunca paga o pedido de outro). O "a entrar" não conta: a C7 ainda não creditou.
    const cart = await lerCarteiraC7();
    if (!cart.ok) {
      resumo.carteira_sem_resposta++;
      return "parar";
    }
    // Paga com a C7 fora do ar (total estimado): a C7 voltou, então o preço de verdade é conferido agora.
    if (c.cotacao?.estimada === true) {
      const q = await cotarPedidoC7(c.corpo_pedido);
      if (!q.ok && c7ForaDoAr(q)) {
        resumo.c7_fora = (resumo.c7_fora ?? 0) + 1;
        return "parar";
      }
      const real = q.ok ? Number(q.dados.total) : 0;
      if (!q.ok || !(real > 0) || real > total + 0.009) {
        const msg = q.ok
          ? `A C7 voltou e o total é ${brl(real)}, acima dos ${brl(total)} que você pagou. O valor voltou para o seu Saldo Velo; abra o pedido e pague de novo.`
          : `A C7 voltou, mas não aceitou este pedido (${q.erro.mensagem}). O valor voltou para o seu Saldo Velo.`;
        await soltarReserva(supa, c, "cotada", msg);
        await avisarVendedor(supa, c.user_id, "Pedido não foi para a C7", `Venda ${c.ml_order_ids.join(", ")}: ${msg}`, { compra_id: c.id });
        resumo.estimativa_nao_fechou = (resumo.estimativa_nao_fechou ?? 0) + 1;
        return "seguir";
      }
      // Igual ou mais barato: compra; o que sobrar da reserva volta depois que a C7 cobrar.
      if (!(await atualizar(supa, c.id, { cotacao: q.dados, total: real }, "na_fila"))) return "seguir";
      c = { ...c, cotacao: q.dados, total: real };
      total = real;
    }
    const [{ data: soma }, { data: reservada }, { data: emSaque }] = await Promise.all([
      supa.rpc("c7_soma_saldos"), supa.rpc("c7_soma_reservada"), supa.rpc("c7_soma_em_saque"),
    ]);
    // Saque pedido e ainda não pago também é dinheiro de vendedor parado na carteira da C7.
    // O colchão da Velo é o Saldo Velo de uma conta (0112): já está na soma dos saldos.
    const somaSaldos = r2(Number(soma ?? 0) + Number(reservada ?? 0) + Number(emSaque ?? 0));
    if (Number(cart.dados.saldo) + 0.009 < somaSaldos) {
      await avisarAdmins(supa, "c7-carteira-menor", 2, "Carteira C7 menor que os Saldos Velo",
        `A carteira da C7 tem ${brl(Number(cart.dados.saldo))}, mas os Saldos Velo disponíveis + o reservado para os lotes + os saques em andamento somam ${brl(somaSaldos)}. A fila de compras parou até conferir.`);
      resumo.parada_carteira_menor++;
      return "parar";
    }
    const disponivel = cart.dados.disponivel_hoje;
    if ((disponivel !== null && disponivel !== undefined && Number(disponivel) < total) ||
        (cart.dados.limite_por_pedido !== null && cart.dados.limite_por_pedido !== undefined && total > Number(cart.dados.limite_por_pedido))) {
      await avisarAdmins(supa, "c7-limite-chave", 6, "Limite da chave da C7", `A compra ${c.id} (${brl(total)}) passa do limite de gasto da chave da C7. A fila parou.`);
      resumo.parada_limite++;
      return "parar";
    }

    // Já reservado no Pagar (lote): só passa para 'enviando'.
    if (Number(c.valor_reservado) > 0) {
      if (!(await atualizar(supa, c.id, { estado: "enviando", erro: null }, "na_fila"))) return "seguir";
      c = { ...c, estado: "enviando" };
    } else {
    // Compra antiga, de antes do lote: reserva agora (trava a linha; recusa sem saldo).
    const n = Number(c.reserva_n ?? 0) + 1;
    const res = await lancar(supa, {
      p_user: c.user_id, p_tipo: "pedido", p_valor: -total, p_ref: `${c.id}:${n}`, p_exigir_saldo: true, p_compra: c.id,
      p_observacao: `Pedido na C7 (${c.ml_order_ids.join(", ")})`,
    });
    if (!res.ok) {
      await atualizar(supa, c.id, { estado: "cotada", erro: { mensagem: "Seu Saldo Velo não cobre mais o total. Pague de novo." } }, "na_fila");
      resumo.sem_saldo++;
      return "seguir";
    }
    const virou = await atualizar(supa, c.id, { estado: "enviando", valor_reservado: total, reserva_n: n, erro: null }, "na_fila");
    if (!virou) {
      // Outro processo mexeu na compra no meio: desfaz a reserva.
      await lancar(supa, { p_user: c.user_id, p_tipo: "pedido_volta", p_valor: total, p_ref: `${c.id}:${n}`, p_compra: c.id, p_observacao: "compra mudou no meio" });
      return "seguir";
    }
    c = { ...c, estado: "enviando", valor_reservado: total, reserva_n: n };
    }
  }

  // estado 'enviando': cria o pedido (mesma chave e mesmo corpo = nunca cobra 2x).
  const r = await criarPedidoC7(c.corpo_pedido, c.idempotency_key);
  if (r.ok) {
    const pago = Number(r.dados.valor_pago ?? total);
    const dif = Math.round((Number(c.valor_reservado) - pago) * 100) / 100;
    if (dif > 0) {
      await lancar(supa, { p_user: c.user_id, p_tipo: "pedido_volta", p_valor: dif, p_ref: `${c.id}:${c.reserva_n}:diferenca`, p_compra: c.id, p_observacao: "a C7 cobrou menos que a cotação" });
    } else if (dif < 0) {
      await lancar(supa, { p_user: c.user_id, p_tipo: "ajuste", p_valor: dif, p_ref: `${c.id}:${c.reserva_n}:diferenca`, p_compra: c.id, p_observacao: "a C7 cobrou mais que a cotação" });
      await avisarAdmins(supa, `c7-cobrou-mais-${c.id}`, 24, "C7 cobrou mais que a cotação", `Compra ${c.id}: reservado ${brl(Number(c.valor_reservado))}, pago ${brl(pago)}. A diferença saiu do Saldo Velo do vendedor.`);
    }
    await atualizar(supa, c.id, {
      estado: "feita", c7_pedido_id: r.dados.id, c7_status: r.dados.status, c7_etiqueta: r.dados.etiqueta ?? null,
      rastreio: r.dados.envio?.codigo_rastreamento ?? null, rastreio_url: r.dados.envio?.url_rastreamento ?? null,
      valor_pago: pago, feita_em: agoraIso(), ultima_consulta_em: agoraIso(), erro: null,
    });
    resumo.feitas++;
    return "seguir";
  }

  const d = desfechoDoErro(r.status, r.erro.codigo);
  const erro = { codigo: r.erro.codigo, mensagem: r.erro.mensagem, desfecho: d };
  if (d === "tentar_de_novo") {
    await atualizar(supa, c.id, { tentativas: (c.tentativas ?? 0) + 1, erro });
    if ((c.tentativas ?? 0) + 1 >= 8) {
      await avisarAdmins(supa, `c7-compra-tentativas-${c.id}`, 6, "Compra C7 sem resposta", `A compra ${c.id} tentou ${c.tentativas + 1} vezes (${r.erro.codigo}). Segue tentando com a mesma chave.`);
    }
    resumo.tentar_de_novo++;
    return r.status === 429 ? "parar" : "seguir";
  }

  if (d === "sem_saldo_c7" || d === "limite_gasto") {
    // Não é culpa do vendedor: a reserva continua e a compra volta para a fila.
    await atualizar(supa, c.id, { estado: "na_fila", erro }, "enviando");
    await avisarAdmins(supa, `c7-${d}`, 2, d === "sem_saldo_c7" ? "Carteira C7 sem saldo" : "Limite da chave da C7",
      `A C7 recusou a compra ${c.id} (${r.erro.mensagem}). A fila parou; a compra espera na fila.`);
    resumo.parada_c7++;
    return "parar";
  }
  // A C7 não criou o pedido: a reserva volta ao Saldo Velo.
  await devolverReserva(supa, c, `C7 recusou: ${r.erro.codigo}`);
  if (d === "ja_paga") {
    await atualizar(supa, c.id, { estado: "ja_paga_fora", valor_reservado: 0, erro: { ...erro, mensagem: "A C7 já tem um pedido pago para esta venda. O valor voltou para o seu Saldo Velo." } }, "enviando");
    await avisarAdmins(supa, `c7-ja-paga-${c.id}`, 24, "Venda já paga na C7", `A C7 recusou a compra ${c.id} porque a venda já está paga lá (${r.erro.codigo}). Confira se o vendedor comprou no site.`);
    resumo.ja_pagas++;
    return "seguir";
  }
  if (d === "idempotencia") {
    await atualizar(supa, c.id, { estado: "recusada", valor_reservado: 0, erro }, "enviando");
    await avisarAdmins(supa, `c7-idempotencia-${c.id}`, 24, "Compra C7: chave repetida", `A C7 recusou a compra ${c.id}: a chave já foi usada com outro corpo. Nada foi cobrado; confira.`);
    resumo.recusadas++;
    return "seguir";
  }
  // Sem estoque ou recusado: não sai. A reserva já voltou ao Saldo Velo (acima) e fica lá.
  const msg = d === "sem_estoque" ? "A C7 está sem estoque deste produto. O valor voltou para o seu Saldo Velo." : `A C7 recusou o pedido: ${r.erro.mensagem}. O valor voltou para o seu Saldo Velo.`;
  await atualizar(supa, c.id, { estado: "recusada", valor_reservado: 0, erro: { ...erro, mensagem: msg } }, "enviando");
  await avisarVendedor(supa, c.user_id, "Pedido não saiu na C7", `Venda ${c.ml_order_ids.join(", ")}: ${msg}`, { compra_id: c.id });
  await avisarAdmins(supa, `c7-recusada-${c.id}`, 24, "Compra recusada pela C7", `Compra ${c.id}: ${r.erro.mensagem}. ${brl(Number(c.valor_reservado))} voltaram ao Saldo Velo do vendedor.`);
  resumo.recusadas++;
  return "seguir";
}

async function fila(supa: Supa, inicio: number) {
  const resumo: Record<string, number> = {
    feitas: 0, recusadas: 0, ja_pagas: 0, canceladas: 0, sem_saldo: 0, tentar_de_novo: 0, ml_sem_resposta: 0,
    carteira_sem_resposta: 0, parada_carteira_menor: 0, parada_limite: 0, parada_c7: 0,
    recargas_pagas_pela_consulta: 0, recargas_expiradas: 0, recargas_refeitas: 0,
    auto_na_fila: 0, auto_esperando_saldo: 0, auto_sem_cotacao: 0,
  };
  const { data: pegou } = await supa.rpc("c7_pegar_fila", { p_segundos: 150 });
  if (pegou !== true) return { ok: true, ocupada: true };
  try {
    await conferirRecargas(supa, resumo);
    try {
      await automaticos(supa, resumo, inicio);
    } catch (e) {
      console.error("[c7-compras-cron] automáticos:", e instanceof Error ? e.message : String(e));
    }
    await pixPagosSemLote(supa);
    // 'enviando' primeiro (tentativa sem desfecho), depois a fila do lote que já venceu.
    for (const estado of ["enviando", "na_fila"]) {
      let q = supa.from("c7_compras").select(`${COLUNAS_COMPRA},reserva_n`).eq("estado", estado);
      if (estado === "na_fila") q = q.or(`lote_em.is.null,lote_em.lte.${agoraIso()}`).order("lote_em", { ascending: true, nullsFirst: true });
      const { data } = await q.order("updated_at").limit(estado === "na_fila" ? 60 : 25);
      for (const c of (data ?? []) as Array<Compra & { reserva_n: number }>) {
        if (Date.now() - inicio > ORCAMENTO_MS) return { ok: true, resumo, sem_tempo: true };
        try {
          if ((await processar(supa, c, resumo)) === "parar") return { ok: true, resumo, parou: true };
        } catch (e) {
          console.error(`[c7-compras-cron] compra ${c.id}:`, e instanceof Error ? e.message : String(e));
        }
      }
    }
    return { ok: true, resumo };
  } finally {
    await supa.rpc("c7_soltar_fila");
  }
}

// ── acompanhar ──────────────────────────────────────────────────────────────
const DIAS_GUARDADO = 60;

async function acompanhar(supa: Supa, inicio: number) {
  const corte = new Date(Date.now() - 25 * 60_000).toISOString();
  const { data } = await supa.from("c7_compras").select(COLUNAS_COMPRA).eq("estado", "feita")
    .not("c7_pedido_id", "is", null).or(`ultima_consulta_em.is.null,ultima_consulta_em.lt.${corte}`)
    .order("ultima_consulta_em", { ascending: true, nullsFirst: true }).limit(100);
  // Entregues: continuam sendo olhados (6 h, por 45 dias) para pegar a devolução (DEVOLVIDO).
  const { data: entregues } = await supa.from("c7_compras").select(COLUNAS_COMPRA).eq("estado", "feita").eq("c7_status", "ENTREGUE")
    .is("guardado_ate", null).gte("feita_em", new Date(Date.now() - 45 * 86_400_000).toISOString())
    .lt("ultima_consulta_em", new Date(Date.now() - 6 * 3_600_000).toISOString())
    .order("ultima_consulta_em", { ascending: true }).limit(40);
  const resumo = { consultadas: 0, mudaram: 0, sem_envio: 0, guardados: 0, creditados_auto: 0, reembolsos_abertos_pela_velo: 0 };
  const vistas = new Set<string>();
  const entreguesDaVez = new Set(((entregues ?? []) as Compra[]).map((c) => c.id));
  for (const c of [...(data ?? []), ...(entregues ?? [])] as Compra[]) {
    if (vistas.has(c.id)) continue;
    vistas.add(c.id);
    // Final não é mais consultado, menos ENTREGUE da lista de 6 h (para pegar o DEVOLVIDO).
    if (c.c7_status && C7_STATUS_FINAL.has(c.c7_status) && !(c.c7_status === "ENTREGUE" && entreguesDaVez.has(c.id))) continue;
    if (Date.now() - inicio > ORCAMENTO_MS) break;
    const r = await consultarPedidoC7(c.c7_pedido_id!);
    resumo.consultadas++;
    if (!r.ok) {
      await supa.from("c7_compras").update({ ultima_consulta_em: agoraIso() }).eq("id", c.id);
      continue;
    }
    const p = r.dados;
    if (p.status !== c.c7_status) resumo.mudaram++;
    if (pedidoDespachado(p.status, p.etiqueta?.status) && !pedidoDespachado(c.c7_status, c.c7_etiqueta?.status)) await avisarSeAdiantado(supa, c, p.etiqueta?.codigo);
    await supa.from("c7_compras").update({
      c7_status: p.status, c7_etiqueta: p.etiqueta ?? c.c7_etiqueta,
      rastreio: p.envio?.codigo_rastreamento ?? c.rastreio, rastreio_url: p.envio?.url_rastreamento ?? c.rastreio_url,
      ultima_consulta_em: agoraIso(), updated_at: agoraIso(),
    }).eq("id", c.id);
    if (p.status === "DEVOLVIDO" && !c.guardado_ate) {
      // Devolução chegou na C7: produto guardado por 60 dias (devolução sem defeito não gera dinheiro).
      const ate = new Date(Date.now() - 3 * 3_600_000 + DIAS_GUARDADO * 86_400_000).toISOString().slice(0, 10);
      // Crédito a entrar (ou creditado) e produto guardado não coexistem (trigger da 0108):
      // com crédito vivo, o admin decide.
      const { data: g, error: eg } = await supa.from("c7_compras").update({
        guardado_ate: ate, guardado_em: agoraIso(), guardado_obs: "Automático: pedido DEVOLVIDO na C7", updated_at: agoraIso(),
      }).eq("id", c.id).is("guardado_ate", null).select("id").maybeSingle();
      if (eg) {
        await avisarAdmins(supa, `c7-guardado-com-credito-${c.id}`, 72, "Devolução com crédito aberto",
          `O pedido ${p.etiqueta?.codigo ?? c.c7_pedido_id} voltou DEVOLVIDO na C7, mas a venda já tem crédito a entrar ou creditado. Não registrei o produto guardado: decida em Carteira C7 › Pendências.`);
      }
      if (g) {
        resumo.guardados++;
        await avisarVendedor(supa, c.user_id, "Produto guardado na C7",
          `A devolução da venda ${c.ml_order_ids.join(", ")} chegou na C7: o produto fica guardado lá até ${ate.split("-").reverse().join("/")}. Devolução sem defeito não gera dinheiro.`, { compra_id: c.id });
      }
    }
    if (C7_STATUS_SEM_ENVIO.has(p.status)) {
      // O pedido pago não vai sair: o valor fica "a entrar" no Saldo Velo do vendedor até a C7
      // creditar a carteira (o admin marca "C7 creditou"). Uma vez só por compra.
      const valor = Number(p.valor_pago ?? c.valor_pago ?? 0);
      if (valor > 0) {
        const { data: dev, error } = await supa.rpc("c7_compra_devolver_ao_saldo", { p_compra: c.id, p_valor: valor, p_motivo: `Pedido ${p.status} na C7` });
        if (error) console.error(`[c7-compras-cron] devolver ao saldo ${c.id}: ${error.message}`);
        else if (dev?.ok && !dev.repetido) {
          resumo.sem_envio++;
          await avisarVendedor(supa, c.user_id, "Valor a entrar no Saldo Velo",
            `O pedido da venda ${c.ml_order_ids.join(", ")} ficou ${p.status.toLowerCase()} na C7. ${brl(Number(dev.valor))} estão "a entrar" no seu Saldo Velo: ficam disponíveis assim que a C7 creditar.`, { compra_id: c.id });
          await avisarAdmins(supa, `c7-sem-envio-${c.id}`, 24, "Pedido da C7 não vai sair",
            `O pedido ${p.etiqueta?.codigo ?? c.c7_pedido_id} ficou ${p.status} na C7. ${brl(Number(dev.valor))} ficaram "a entrar" para o vendedor: veja em Carteira C7 › Pendências › Créditos da C7.`);
        } else if (dev && !dev.ok) {
          await avisarAdmins(supa, `c7-sem-envio-${c.id}`, 24, "Pedido da C7 não vai sair",
            `O pedido ${p.etiqueta?.codigo ?? c.c7_pedido_id} ficou ${p.status} na C7 e o crédito não abriu sozinho (${dev.erro}). Confira na Carteira C7.`);
        }
      }
    }
  }
  if (Date.now() - inicio < ORCAMENTO_MS) resumo.creditados_auto = await creditarAutomatico(supa);
  if (Date.now() - inicio < ORCAMENTO_MS) resumo.reembolsos_abertos_pela_velo = await abrirReembolsosDetectados(supa, inicio);
  await avisarColchaoBaixo(supa).catch((e) => console.error("[c7-compras-cron] colchão baixo:", e instanceof Error ? e.message : e));
  await resumoDiarioReembolsos(supa).catch((e) => console.error("[c7-compras-cron] resumo diário:", e instanceof Error ? e.message : e));
  return { ok: true, resumo };
}

/** O reembolso já foi pago pelo colchão e a C7 despachou mesmo assim: ela pode não devolver. */
async function avisarSeAdiantado(supa: Supa, c: Compra, etq?: string) {
  const { data: a } = await supa.from("c7_adiantamentos").select("valor").eq("compra_id", c.id).eq("status", "aberto").maybeSingle();
  if (!a) return;
  await avisarAdmins(supa, `c7-adiantado-despachado-${c.id}`, 720, "C7 despachou um pedido já reembolsado",
    `O pedido ${etq ?? c.c7_pedido_id} foi despachado depois de a Velo adiantar ${brl(Number(a.valor))} ao vendedor. Fale com a C7 e decida em Carteira C7 › Pendências › Adiantados da Velo.`);
}

// ── venda cancelada no ML antes de a C7 enviar (0108) ───────────────────────
// A compra foi feita na C7, a C7 ainda não enviou e a venda aparece cancelada/reembolsada
// no ML (orders, atualizada pelo webhook/sincronização do ML): abre o pedido de reembolso
// pelo vendedor, com as mesmas conferências do botão (consulta o ML na hora), e avisa. Assim
// ninguém perde o prazo de 48 h por não perceber. Uma tentativa por compra (pedido recusado
// antes não é reaberto).
const MAX_DETECTADOS_POR_RODADA = 10;
const C7_ANTES_DO_ENVIO = ["NOVO", "PAGO", "EM_PROCESSAMENTO"];

async function abrirReembolsosDetectados(supa: Supa, inicio: number): Promise<number> {
  const { data } = await supa.from("c7_compras").select("id,user_id,ml_order_ids,c7_status,c7_etiqueta")
    .eq("estado", "feita").is("devolvida_ao_saldo_em", null).is("guardado_ate", null)
    .gte("feita_em", new Date(Date.now() - 20 * 86_400_000).toISOString())
    .or(`c7_status.is.null,c7_status.in.(${C7_ANTES_DO_ENVIO.join(",")})`)
    .order("feita_em", { ascending: false }).limit(300);
  const compras = ((data ?? []) as Array<{ id: string; user_id: string; ml_order_ids: string[]; c7_etiqueta: { status?: string } | null }>)
    .filter((c) => String(c.c7_etiqueta?.status ?? "").toUpperCase() !== "UTILIZADA" && (c.ml_order_ids ?? []).length > 0);
  if (compras.length === 0) return 0;
  const ids = [...new Set(compras.flatMap((c) => c.ml_order_ids.map(String)))];
  const situacao = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: os } = await supa.from("orders").select("ml_order_id,status,raw").in("ml_order_id", ids.slice(i, i + 200));
    for (const o of (os ?? []) as Array<{ ml_order_id: string; status: string | null; raw: unknown }>) {
      situacao.set(String(o.ml_order_id), situacaoGuardada(o.status, o.raw));
    }
  }
  const candidatas = compras.filter((c) => c.ml_order_ids.some((id) => ["cancelada", "reembolsada"].includes(situacao.get(String(id)) ?? "")));
  if (candidatas.length === 0) return 0;
  const { data: jaPedidas } = await supa.from("c7_reembolsos_venda").select("compra_id").in("compra_id", candidatas.map((c) => c.id));
  const pedidas = new Set(((jaPedidas ?? []) as Array<{ compra_id: string }>).map((r) => r.compra_id));
  let n = 0;
  for (const c of candidatas) {
    if (n >= MAX_DETECTADOS_POR_RODADA || Date.now() - inicio > ORCAMENTO_MS) break;
    if (pedidas.has(c.id)) continue;
    const venda = c.ml_order_ids.find((id) => ["cancelada", "reembolsada"].includes(situacao.get(String(id)) ?? "")) ?? c.ml_order_ids[0];
    const r = await abrirReembolsoVenda(supa, c.user_id, String(venda), { pelaVelo: true }).catch((e) => {
      console.error(`[c7-compras-cron] reembolso detectado ${c.id}:`, e instanceof Error ? e.message : e);
      return null;
    });
    if (r?.ok) n++;
  }
  return n;
}

// ── resumo diário do reembolso automático (0108, no lugar do teto) ──────────
async function resumoDiarioReembolsos(supa: Supa) {
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }));
  if (hora < 20) return;
  const { data: n } = await supa.rpc("c7_reembolsos_venda_numeros", { p_user: null });
  if (!n || (Number(n.auto_hoje) === 0 && Number(n.pendentes) === 0)) return;
  await avisarAdmins(supa, "c7-resumo-reembolso-auto", 20, "Resumo do dia: reembolsos de venda",
    `Hoje: ${n.auto_hoje} ${Number(n.auto_hoje) === 1 ? "aprovado" : "aprovados"} sozinho(s), somando ${brl(Number(n.auto_total_hoje))} (pagos pelo colchão; sem saldo nele, "a entrar"). ${n.pendentes} esperando você em Carteira C7 › Pendências.`);
}

/** Reembolsos que o colchão pagou e a C7 ainda deve, mais antigos primeiro. */
async function adiantadosAbertos(supa: Supa) {
  const { data } = await supa.from("c7_adiantamentos").select("id,valor").eq("status", "aberto").order("created_at").limit(300);
  return ((data ?? []) as Array<{ id: string; valor: number }>).map((a) => ({ id: a.id, valor: Number(a.valor) }));
}

/** Créditos "a entrar" de pedidos que a C7 cancelou/estornou/reembolsou, mais antigos primeiro. */
async function creditosCandidatos(supa: Supa) {
  const { data } = await supa.from("c7_creditos").select("id,user_id,compra_id,origem,valor,created_at").eq("status", "a_entrar").order("created_at").limit(300);
  const ks = (data ?? []) as Array<{ id: string; user_id: string; compra_id: string; origem: string; valor: number; created_at: string }>;
  if (ks.length === 0) return [];
  const { data: cs } = await supa.from("c7_compras").select("id,c7_status").in("id", [...new Set(ks.map((k) => k.compra_id))]);
  const status = new Map(((cs ?? []) as Array<{ id: string; c7_status: string | null }>).map((c) => [c.id, c.c7_status]));
  return filtrarCandidatos(ks, status, C7_STATUS_SEM_ENVIO).map((k) => ({ ...k, valor: Number(k.valor) }));
}

async function creditarAutomatico(supa: Supa): Promise<number> {
  const { data: st } = await supa.from("c7_sync_state").select("credito_automatico,carteira_base,carteira_sobra_anterior").eq("id", 1).maybeSingle();
  if (st?.credito_automatico !== true) return 0;
  const cart = await lerCarteiraC7();
  if (!cart.ok) return 0;
  const { data: t } = await supa.rpc("c7_totais_carteira");
  if (!t) return 0;
  const residuo = r2(Number(cart.dados.saldo) - Number(t.recargas ?? 0) + Number(t.compras ?? 0) - Number(t.creditados ?? 0) + Number(t.retiradas ?? 0));
  if (st.carteira_base === null || st.carteira_base === undefined) {
    await supa.from("c7_sync_state").update({ carteira_base: residuo, carteira_sobra_anterior: 0 }).eq("id", 1);
    return 0;
  }
  const sobra = r2(residuo - Number(st.carteira_base));
  const anterior = st.carteira_sobra_anterior === null ? null : Number(st.carteira_sobra_anterior);
  // Só age com a mesma sobra em duas leituras seguidas (recarga ou compra no meio do caminho
  // muda a conta por alguns minutos e se acerta sozinha).
  if (sobra <= 0.009 || anterior === null || Math.abs(anterior - sobra) > 0.009) {
    await supa.from("c7_sync_state").update({ carteira_sobra_anterior: sobra }).eq("id", 1);
    return 0;
  }
  // A entrar (vai ao vendedor) e adiantados (volta ao colchão) na mesma lista: dois de mesmo
  // valor, um de cada tipo, também é ambíguo e espera o admin.
  const [creds, adiantados] = await Promise.all([creditosCandidatos(supa), adiantadosAbertos(supa)]);
  const escolhidos = escolherCreditos(sobra, [
    ...creds.map((k) => ({ destino: "vendedor" as const, id: k.id, valor: k.valor, user_id: k.user_id })),
    ...adiantados.map((a) => ({ destino: "colchao" as const, id: a.id, valor: a.valor, user_id: "" })),
  ]);
  if (escolhidos.length === 0) {
    await supa.from("c7_sync_state").update({ carteira_sobra_anterior: sobra }).eq("id", 1);
    await avisarAdmins(supa, "c7-credito-sem-par", 24, "Carteira da C7 subiu sem par",
      `A carteira da C7 tem ${brl(sobra)} a mais do que a Velo explica, e isso não fecha com nenhum crédito "a entrar" nem com reembolso adiantado pela Velo. Marque "C7 creditou" à mão em Carteira C7 › Pendências.`);
    return 0;
  }
  let n = 0;
  for (const k of escolhidos) {
    if (k.destino === "colchao") {
      const { data: a } = await supa.rpc("c7_adiantamento_recuperar", { p_id: k.id, p_admin: null, p_automatico: true });
      if (a?.ok) n++;
      continue;
    }
    const { data: r } = await supa.rpc("c7_credito_creditar", { p_id: k.id, p_admin: null });
    if (!r?.ok) continue;
    n++;
    await supa.from("c7_creditos").update({ creditado_automatico: true }).eq("id", k.id);
    await avisarVendedor(supa, k.user_id, "Valor disponível no Saldo Velo",
      `A C7 creditou ${brl(k.valor)}. O valor está disponível no seu Saldo Velo: pode usar nos pedidos ou sacar quando quiser.`, { credito_id: k.id, automatico: true });
  }
  await supa.from("c7_sync_state").update({ carteira_sobra_anterior: null }).eq("id", 1);
  return n;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok");
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  if (!(await autorizado(req, supa))) return json({ error: "não autorizado" }, 401);
  const body = (await req.json().catch(() => ({}))) as { modo?: string };
  const inicio = Date.now();
  try {
    if (body.modo === "acompanhar") return json(await acompanhar(supa, inicio));
    return json(await fila(supa, inicio));
  } catch (e) {
    const msg = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-compras-cron] erro:", msg);
    return json({ ok: false, erro: msg }, 500);
  }
});

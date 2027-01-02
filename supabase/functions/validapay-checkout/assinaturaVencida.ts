// Quem está com o plano mensal da ValidaPay vencido pode pagar de novo, desde que o
// contrato antigo não possa gerar uma segunda cobrança. Regras aprovadas pelo dono em
// 01/01/2027:
//  - Pix vencido há até 3 dias: libera SEM cancelar (cancelar tiraria o acesso da tolerância);
//  - Pix vencido há mais de 3 dias: cancela o contrato aberto e só libera com CANCELED/EXPIRED;
//  - cartão com contrato aberto: nunca libera nem cancela;
//  - sem número de contrato: só libera vencida há mais de 35 dias;
//  - pagamento PAID não registrado: nunca libera, vira incidente para revisão.
// Não usa providerCancellationConfirmed (aceita cancelamento só agendado) nem
// requestProviderCancellation (deixa na fila um cancelamento que rodaria depois).
import { validaPayFetch, ValidaPayError } from "../_shared/validapay.ts";
import { SUBSCRIPTION_GRACE_MS } from "../_shared/subscriptionAccessPolicy.ts";

const DIA_MS = 24 * 60 * 60 * 1000;
/** Pagamento depois disso, contado do início do período, é de um ciclo que a Velo não registrou. */
const CICLO_SEGUINTE_MS = 20 * DIA_MS;
const SEM_CONTRATO_LIBERA_MS = 35 * DIA_MS;
const PRAZO_MS = 10_000;
const ESPERAS_DA_CONFIRMACAO_MS = [0, 1_000, 2_000];

const CONTRATO_ENCERRADO = ["EXPIRED", "CANCELED", "CANCELLED"];
const CONTRATO_ABERTO = ["PENDING", "TRIALING", "ACTIVE", "PAST_DUE", "DEFAULT"];

export const COLUNAS_DA_ASSINATURA =
  "id,plan,status,provider,purchase_kind,current_period_start,current_period_end,validapay_subscription_id,validapay_charge_id";

export type Assinatura = {
  id: string;
  plan: string | null;
  status: string;
  provider: string | null;
  purchase_kind: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  validapay_subscription_id: string | null;
  validapay_charge_id: string | null;
};

type Contrato = {
  status?: string;
  paymentType?: string;
  cancellation?: { immediate?: boolean } | null;
  billingCycles?: {
    cycle?: { status?: string; chargeId?: string; amount?: number; chargeDate?: string } | null;
    charge?: { paidAt?: string | null; amount?: number } | null;
    invoices?: { status?: string; paidAt?: string | null; charge?: { chargeId?: string } | null }[] | null;
  }[] | null;
};

type Pagamento = { assinaturaId: string; chargeId: string | null; valor: number | null; pagoEm: string | null };

type Motivo = "pagamento_nao_registrado" | "cartao_aberto" | "nao_confirmada" | "indisponivel" | "pagamento_confirmado";
export type Veredito =
  | { liberado: true }
  | { liberado: false; motivo: Motivo; status: 409 | 503; error: string; plan?: string | null };

export const MENSAGENS: Record<Motivo, { status: 409 | 503; error: string }> = {
  pagamento_nao_registrado: {
    status: 409,
    error: "Encontramos um pagamento seu em conferência. Não pague de novo: fale com o suporte.",
  },
  cartao_aberto: {
    status: 409,
    error: "A renovação no seu cartão ainda está em aberto. Para não cobrar duas vezes, fale com o suporte.",
  },
  nao_confirmada: { status: 409, error: "Não conseguimos confirmar sua assinatura anterior. Fale com o suporte." },
  indisponivel: {
    status: 503,
    error: "Não conseguimos conferir sua assinatura agora. Tente de novo em alguns minutos.",
  },
  pagamento_confirmado: {
    status: 409,
    error: "Encontramos um pagamento seu já confirmado. Seu plano foi liberado — não é preciso pagar de novo.",
  },
};

const negar = (motivo: Motivo, plan?: string | null): Veredito => ({
  liberado: false, motivo, ...MENSAGENS[motivo], ...(plan ? { plan } : {}),
});

/** Só a data vencida da ValidaPay mensal deixa de bloquear; o resto segue como sempre. */
export function separarAssinaturas(linhas: Assinatura[], agora = Date.now()) {
  const validas: Assinatura[] = [], vencidas: Assinatura[] = [], semData: Assinatura[] = [];
  for (const s of linhas) {
    const fim = Date.parse(s.current_period_end ?? "");
    if (s.provider !== "validapay" || s.purchase_kind === "lifetime" || fim > agora) validas.push(s);
    else if (Number.isFinite(fim)) vencidas.push(s);
    else semData.push(s);
  }
  return { validas, vencidas, semData };
}

/** A partir de quando um pagamento não pode ser o que abriu o período atual. */
function inicioDoCicloSeguinte(s: Assinatura): number {
  const inicio = Date.parse(s.current_period_start ?? "");
  return Number.isFinite(inicio) ? inicio + CICLO_SEGUINTE_MS : Date.parse(s.current_period_end ?? "") - 10 * DIA_MS;
}

const temContrato = (s: Assinatura) => Boolean(s.validapay_subscription_id?.startsWith("sub_"));
const maiusculo = (v: unknown) => String(v ?? "").toUpperCase();
const encerrado = (c: Contrato) => CONTRATO_ENCERRADO.includes(maiusculo(c.status));

// ---------------------------------------------------------------- ValidaPay

async function comPrazo<T>(chamada: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controle = new AbortController();
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, rejeitar) => {
    relogio = setTimeout(() => { controle.abort(); rejeitar(new Error("validapay_demorou")); }, PRAZO_MS);
  });
  try {
    return await Promise.race([chamada(controle.signal), prazo]);
  } finally {
    clearTimeout(relogio);
  }
}

const caminho = (s: Assinatura) => `/v1/subscriptions/${encodeURIComponent(s.validapay_subscription_id ?? "")}`;

async function consultarContrato(s: Assinatura): Promise<Contrato> {
  const r = await comPrazo((signal) =>
    validaPayFetch<Contrato & { data?: Contrato }>(caminho(s), { method: "GET", scope: "subscriptions/read", signal })
  );
  return r?.data ?? r ?? {};
}

/** Cancela e consulta de novo. Só a consulta com CANCELED/EXPIRED confirma. */
async function encerrarContrato(s: Assinatura): Promise<Contrato | null> {
  try {
    await comPrazo((signal) =>
      validaPayFetch(caminho(s), {
        method: "DELETE",
        scope: "subscriptions/write subscriptions/read",
        body: JSON.stringify({ reason: "Cliente iniciou um novo pagamento na Velo" }),
        signal,
      })
    );
  } catch (err) {
    // Inclusive SUBSCRIPTION_ALREADY_CANCELED: quem decide é a consulta abaixo.
    console.warn("validapay-checkout: cancelamento do contrato vencido respondeu erro", s.id, String(err));
  }
  for (const espera of ESPERAS_DA_CONFIRMACAO_MS) {
    if (espera) await new Promise((r) => setTimeout(r, espera));
    const contrato = await consultarContrato(s);
    if (encerrado(contrato)) return contrato;
  }
  return null;
}

// --------------------------------------------------- Pagamentos não registrados

// deno-lint-ignore no-explicit-any -- cliente admin do SDK, usado só pelo construtor de consultas.
type Admin = { from(tabela: string): any };

async function ler<T>(consulta: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(`leitura_falhou:${error.message}`);
  return data ?? [];
}

type Evento = {
  id: string; event: string; charge_id: string | null; subscription_id: string | null; amount: number | null;
  created_at: string;
  payload: { metadata?: { velo_purchase_id?: string } | null; currentCycle?: { amount?: number; paidAt?: string } | null } | null;
};
type Outra = Pick<Assinatura, "id" | "current_period_start" | "validapay_subscription_id" | "validapay_charge_id">;

/** Cobranças que nunca são renovação perdida: diferença de upgrade e o que já foi devolvido. */
async function cobrancasExplicadas(admin: Admin, userId: string, chargeIds: string[]): Promise<Set<string>> {
  if (!chargeIds.length) return new Set();
  const [upgrades, devolvidas] = await Promise.all([
    ler<{ charge_id: string | null }>(admin.from("plan_upgrade_requests").select("charge_id").eq("user_id", userId)),
    ler<{ charge_id: string | null }>(
      admin.from("validapay_webhook_events").select("charge_id").eq("event", "refund.confirmed").in("charge_id", chargeIds),
    ),
  ]);
  return new Set([...upgrades, ...devolvidas].map((r) => r.charge_id).filter((id): id is string => Boolean(id)));
}

/**
 * Avisos PAID da pessoa (pelo contrato, pela compra, pela conta ou pelo e-mail) que a
 * Velo não ligou a nenhum período: nem ao desta assinatura, nem ao de outra dela.
 */
async function pagamentosNosAvisos(admin: Admin, userId: string, email: string | undefined, s: Assinatura): Promise<Pagamento[]> {
  const desde = inicioDoCicloSeguinte(s);
  const pagos = () =>
    admin.from("validapay_webhook_events").select("id,event,charge_id,subscription_id,amount,created_at,payload")
      .eq("status", "PAID").gt("created_at", new Date(desde).toISOString()).order("created_at", { ascending: false }).limit(100);
  const consultas = [
    pagos().eq("payload->metadata->>velo_purchase_id", s.id),
    pagos().eq("payload->metadata->>user_id", userId),
  ];
  if (s.validapay_subscription_id) consultas.push(pagos().eq("subscription_id", s.validapay_subscription_id));
  if (email) {
    const exato = email.trim().replace(/[\\%_]/g, "\\$&");
    consultas.push(pagos().ilike("payload->>email", exato), pagos().ilike("payload->customer->>email", exato));
  }
  const [outras, ...grupos] = await Promise.all([
    ler<Outra>(
      admin.from("subscriptions").select("id,current_period_start,validapay_subscription_id,validapay_charge_id").eq("user_id", userId),
    ),
    ...consultas.map((c) => ler<Evento>(c)),
  ]);
  const eventos = [...new Map(grupos.flat().map((e) => [e.id, e])).values()];
  const registradoEmOutra = (e: Evento) =>
    outras.some((o) => {
      if (o.id === s.id) return false;
      const desta = e.payload?.metadata?.velo_purchase_id === o.id ||
        (Boolean(e.subscription_id) && e.subscription_id === o.validapay_subscription_id) ||
        (Boolean(e.charge_id) && e.charge_id === o.validapay_charge_id);
      // Sem início de período, a outra compra nunca foi ativada: o pagamento segue sem registro.
      const inicio = Date.parse(o.current_period_start ?? "");
      return desta && Number.isFinite(inicio) && Date.parse(e.created_at) <= inicio + CICLO_SEGUINTE_MS;
    });
  return eventos
    .filter((e) => !(e.charge_id && e.charge_id === s.validapay_charge_id) && !registradoEmOutra(e))
    .map((e) => ({
      assinaturaId: s.id,
      chargeId: e.charge_id,
      valor: Number(e.amount ?? e.payload?.currentCycle?.amount) || null,
      pagoEm: e.payload?.currentCycle?.paidAt ?? e.created_at,
    }));
}

/** Ciclos pagos no próprio contrato, para não depender só do aviso ter chegado. */
function pagamentosNoContrato(s: Assinatura, contrato: Contrato): Pagamento[] {
  const desde = inicioDoCicloSeguinte(s);
  return (contrato.billingCycles ?? []).flatMap((c) => {
    const fatura = c.invoices?.find((i) => maiusculo(i.status) === "PAID");
    if (maiusculo(c.cycle?.status) !== "PAID" && !fatura) return [];
    const pagoEm = c.charge?.paidAt ?? fatura?.paidAt ?? c.cycle?.chargeDate ?? null;
    const chargeId = c.cycle?.chargeId ?? fatura?.charge?.chargeId ?? null;
    if ((chargeId && chargeId === s.validapay_charge_id) || (pagoEm && Date.parse(pagoEm) <= desde)) return [];
    return [{ assinaturaId: s.id, chargeId, valor: Number(c.charge?.amount ?? c.cycle?.amount) || null, pagoEm }];
  });
}

async function semRegistro(admin: Admin, userId: string, achados: Pagamento[]): Promise<Pagamento[]> {
  const explicadas = await cobrancasExplicadas(admin, userId, achados.flatMap((p) => p.chargeId ? [p.chargeId] : []));
  return achados.filter((p) => !p.chargeId || !explicadas.has(p.chargeId));
}

/** Um incidente por cobrança. Falha ao registrar não muda a resposta: o bloqueio já protege a pessoa. */
async function registrarIncidente(admin: Admin, userId: string, p: Pagamento): Promise<void> {
  try {
    const existentes = await ler<{ charge_id: string | null }>(
      admin.from("payment_incidents").select("charge_id").eq("kind", "unregistered_renewal_payment")
        .eq("subscription_id", p.assinaturaId),
    );
    if (existentes.some((i) => i.charge_id === p.chargeId)) return;
    const { error } = await admin.from("payment_incidents").insert({
      kind: "unregistered_renewal_payment",
      severity: "critical",
      user_id: userId,
      subscription_id: p.assinaturaId,
      charge_id: p.chargeId,
      amount: p.valor,
      message: "Pagamento confirmado na ValidaPay sem registro na assinatura vencida. Novo checkout bloqueado até a revisão.",
      details: { paid_at: p.pagoEm, origin: "validapay-checkout", money_moved: false },
    });
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("validapay-checkout: falha ao registrar pagamento em conferência", p.assinaturaId, String(err));
  }
}

// ------------------------------------------------------------------- Decisão

type Exame = { motivo?: Motivo; pagamentos: Pagamento[]; cancelar?: boolean };

/** Só leitura: nada é cancelado enquanto outra assinatura vencida ainda puder bloquear. */
async function examinar(admin: Admin, userId: string, email: string | undefined, s: Assinatura, agora: number): Promise<Exame> {
  const [avisos, consulta] = await Promise.allSettled([
    pagamentosNosAvisos(admin, userId, email, s),
    temContrato(s) ? consultarContrato(s) : Promise.resolve(null),
  ]);
  const contrato = consulta.status === "fulfilled" ? consulta.value : null;
  const achados = [
    ...(avisos.status === "fulfilled" ? avisos.value : []),
    ...(contrato ? pagamentosNoContrato(s, contrato) : []),
  ];
  const pagamentos = await semRegistro(admin, userId, achados);
  if (pagamentos.length) return { motivo: "pagamento_nao_registrado", pagamentos };
  if (avisos.status === "rejected") throw avisos.reason;
  if (consulta.status === "rejected") {
    const inexistente = consulta.reason instanceof ValidaPayError && consulta.reason.status === 404;
    return { motivo: inexistente ? "nao_confirmada" : "indisponivel", pagamentos };
  }

  const vencidaHa = agora - Date.parse(s.current_period_end ?? "");
  if (!contrato) return { motivo: vencidaHa > SEM_CONTRATO_LIBERA_MS ? undefined : "nao_confirmada", pagamentos };
  if (encerrado(contrato)) return { pagamentos };
  if (!CONTRATO_ABERTO.includes(maiusculo(contrato.status))) return { motivo: "nao_confirmada", pagamentos };
  // O meio vem do contrato: subscriptions.payment_method nasce "pix" para todo mundo.
  const meio = maiusculo(contrato.paymentType).replace(/[^A-Z]/g, "");
  if (meio === "CREDITCARD") return { motivo: "cartao_aberto", pagamentos };
  if (meio !== "PIX") return { motivo: "nao_confirmada", pagamentos };
  if (vencidaHa <= SUBSCRIPTION_GRACE_MS) return { pagamentos };
  // A ValidaPay já avisa que o cancelamento seria só agendado: não pede, porque não bastaria.
  if (contrato.cancellation?.immediate === false) return { motivo: "indisponivel", pagamentos };
  return { pagamentos, cancelar: true };
}

/**
 * Confere todas as assinaturas vencidas antes de abrir um novo pagamento.
 * `linhas` são as assinaturas active/trialing da pessoa, já lidas pelo checkout.
 */
export async function conferirAssinaturasVencidas(
  admin: Admin, pessoa: { userId: string; email?: string }, linhas: Assinatura[], agora = Date.now(),
): Promise<Veredito> {
  const { userId, email } = pessoa;
  const { validas, vencidas, semData } = separarAssinaturas(linhas, agora);
  if (!vencidas.length && !semData.length) return { liberado: true };
  const emConferencia = async (pagamentos: Pagamento[]) => {
    for (const p of pagamentos) await registrarIncidente(admin, userId, p);
    return negar("pagamento_nao_registrado");
  };
  try {
    const exames = await Promise.all(vencidas.map((s) => examinar(admin, userId, email, s, agora)));
    const pagamentos = exames.flatMap((e) => e.pagamentos);
    if (pagamentos.length) return await emConferencia(pagamentos);
    const motivos = [...exames.map((e) => e.motivo), ...(semData.length ? ["nao_confirmada" as const] : [])];
    for (const motivo of ["cartao_aberto", "nao_confirmada", "indisponivel"] as const) {
      if (motivos.includes(motivo)) return negar(motivo);
    }

    const pagosNoFim: Pagamento[] = [];
    for (const [i, s] of vencidas.entries()) {
      if (!exames[i].cancelar) continue;
      const contrato = await encerrarContrato(s);
      if (!contrato) return negar("indisponivel");
      pagosNoFim.push(...pagamentosNoContrato(s, contrato));
    }

    // O pagamento antigo pode ter sido confirmado enquanto conferíamos.
    for (const s of vencidas) pagosNoFim.push(...await pagamentosNosAvisos(admin, userId, email, s));
    const atuais = await ler<Assinatura>(
      admin.from("subscriptions").select(COLUNAS_DA_ASSINATURA).eq("user_id", userId).in("status", ["active", "trialing"]),
    );
    const antes = new Set(validas.map((s) => s.id));
    const reativada = separarAssinaturas(atuais).validas.find((s) => !antes.has(s.id));
    if (reativada) return negar("pagamento_confirmado", reativada.plan);
    const perdidos = await semRegistro(admin, userId, pagosNoFim);
    if (perdidos.length) return await emConferencia(perdidos);
    return { liberado: true };
  } catch (err) {
    console.error("validapay-checkout: conferência da assinatura vencida falhou", userId, String(err));
    return negar("indisponivel");
  }
}

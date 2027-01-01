/*
  Quem tem plano pago ativo, para a página /planos e a volta do pagamento.

  O painel abre sem plano desde 01/01/2027 (de 30/12 a 01/01 ficou trancado). A regra
  de "tem plano" é a mesma do resto do app e do servidor (`readAccessPlan`); aqui só
  ficam as exceções e a conferência na hora. Quem barra cada recurso é o servidor.
*/
import { supabase } from "@/integrations/supabase/client";
import { isAdminEmail } from "@/lib/adminAccess";
import { readAccessPlan } from "@/lib/subscriptionAccess";

/** Papéis de equipe e parceiros, dados só pelo servidor (`user_roles`), que não assinam. */
const PAPEIS_SEM_COBRANCA = new Set(["admin", "moderator", "influencer"]);

export const entraSemPagar = (role?: string | null, email?: string | null): boolean =>
  isAdminEmail(email) || PAPEIS_SEM_COBRANCA.has(String(role ?? ""));

/** O PostgREST responde isto quando a função ainda não foi criada no banco. */
const FUNCAO_NAO_EXISTE = "PGRST202";

/**
 * Quem o banco ainda conta como cliente (`usuario_tem_plano`): os 3 dias de tolerância
 * depois de uma cobrança que falhou e quem cancelou com período já pago. O
 * `readAccessPlan` não cobre esses casos e trancaria a pessoa fora do painel.
 */
async function bancoContaComoCliente(): Promise<boolean> {
  // Fora do types.ts gerado até a migration ser aplicada pela Lovable.
  const chamar = supabase.rpc.bind(supabase) as unknown as (nome: string) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string } | null;
  }>;
  const { data, error } = await chamar("tenho_acesso_ao_painel");
  if (error && error.code !== FUNCAO_NAO_EXISTE) throw new Error(`acesso_ao_painel:${error.message}`);
  return !error && data === true;
}

/** true/false só com resposta do banco; falha de leitura lança erro, nunca vira "sem plano". */
export async function temPlanoAtivo(userId: string): Promise<boolean> {
  const plano = String(await readAccessPlan(supabase, userId)).toLowerCase();
  if (plano !== "gratis" && plano !== "free") return true;
  return bancoContaComoCliente();
}

/** Pede ao servidor para conferir na ValidaPay um pagamento que o webhook ainda não avisou. */
export async function conferirPagamentoNaValidaPay(corpo: { plan?: string; purchase_kind?: string } = {}): Promise<void> {
  try {
    await supabase.functions.invoke("subscription-sync-self", { body: corpo });
  } catch {
    // Reserva do webhook: se falhar, quem chamou tenta de novo.
  }
}

const esperarPadrao = (ms: number) => new Promise<void>((pronto) => window.setTimeout(pronto, ms));

type OpcoesDaEspera = {
  /** Assinatura desta compra (`?sid=`): vale mais que "tem algum plano" num upgrade. */
  sidPago?: () => Promise<boolean>;
  corpo?: { plan?: string; purchase_kind?: string };
  tentativas?: number;
  intervaloMs?: number;
  esperar?: (ms: number) => Promise<void>;
  cancelado?: () => boolean;
};

/**
 * Espera a permissão existir no banco depois do pagamento. Devolve true quando o
 * painel já pode abrir e false se passou do limite (Pix ainda compensando).
 */
export async function esperarLiberacao(userId: string, opcoes: OpcoesDaEspera = {}): Promise<boolean> {
  const { sidPago, corpo, tentativas = 40, intervaloMs = 3000, esperar = esperarPadrao, cancelado = () => false } = opcoes;
  for (let vez = 1; vez <= tentativas; vez += 1) {
    if (cancelado()) return false;
    try {
      const temPlano = await temPlanoAtivo(userId);
      // Quem já tinha plano espera um pouco pela compra nova, mas não fica preso nela.
      if (temPlano && (!sidPago || vez > 5 || (await sidPago()))) return true;
    } catch {
      // Falha de rede: tenta de novo.
    }
    if (vez === tentativas) break;
    await conferirPagamentoNaValidaPay(corpo);
    await esperar(intervaloMs);
  }
  return false;
}

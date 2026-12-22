// Quem vê a compra pela API da C7 (22/12/2026, migration 0108).
// c7_sync_state.compra_api_grupos (admin, base, pro, business) + compra_api_usuarios
// (vendedores escolhidos). Nenhum = desligada; os três planos = todos (como o antigo
// compra_api = 'todos', inclusive quem está sem plano ativo).
// Vale para o botão Pagar, o Saldo Velo, o pagamento automático e as IAs.
import { readAccessPlan } from "./subscriptionAccess.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

export type GrupoPublico = "admin" | "base" | "pro" | "business";
export const GRUPOS_PUBLICO: GrupoPublico[] = ["admin", "base", "pro", "business"];
export const PLANOS_PUBLICO: GrupoPublico[] = ["base", "pro", "business"];
export type PublicoCompra = { grupos: GrupoPublico[]; usuarios: string[] };
export type ModoCompra = "desligada" | "admin" | "todos";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizarPublico(grupos: unknown, usuarios: unknown): PublicoCompra {
  const g = Array.isArray(grupos) ? grupos.map(String) : [];
  const u = Array.isArray(usuarios) ? usuarios.map(String) : [];
  return {
    grupos: GRUPOS_PUBLICO.filter((x) => g.includes(x)),
    usuarios: [...new Set(u.filter((x) => UUID_RE.test(x)).map((x) => x.toLowerCase()))].slice(0, 500),
  };
}

/** O valor antigo, para quando as colunas novas ainda não existem. */
export function publicoDoModo(modo: unknown): PublicoCompra {
  if (modo === "todos") return { grupos: [...GRUPOS_PUBLICO], usuarios: [] };
  if (modo === "admin") return { grupos: ["admin"], usuarios: [] };
  return { grupos: [], usuarios: [] };
}

export const publicoTodos = (p: PublicoCompra) => PLANOS_PUBLICO.every((g) => p.grupos.includes(g));
export const publicoDesligado = (p: PublicoCompra) => p.grupos.length === 0 && p.usuarios.length === 0;

/** compra_api mantido em sincronia para quem ainda o lê: algum público → 'admin', todos → 'todos'. */
export function modoDoPublico(p: PublicoCompra): ModoCompra {
  if (publicoTodos(p)) return "todos";
  return publicoDesligado(p) ? "desligada" : "admin";
}

/** Plano da assinatura (resolveAccessPlan) → grupo. go/plus são os nomes antigos. */
export function grupoDoPlano(plano: string | null | undefined): GrupoPublico | null {
  const p = String(plano ?? "").toLowerCase();
  if (p === "base" || p === "go") return "base";
  if (p === "pro" || p === "plus") return "pro";
  if (p === "business") return "business";
  return null;
}

/** Regra pura: lista de vendedores, admin, plano. */
export function decidirAcesso(p: PublicoCompra, quem: { userId: string; admin: boolean; plano: string | null }): boolean {
  if (publicoTodos(p)) return true;
  if (p.usuarios.includes(quem.userId.toLowerCase())) return true;
  if (quem.admin && p.grupos.includes("admin")) return true;
  const g = grupoDoPlano(quem.plano);
  return !!g && p.grupos.includes(g);
}

export async function lerPublico(supa: Supa): Promise<PublicoCompra> {
  const { data, error } = await supa.from("c7_sync_state").select("compra_api,compra_api_grupos,compra_api_usuarios").eq("id", 1).maybeSingle();
  if (error) {
    // Colunas da 0108 ainda não aplicadas: vale o compra_api de antes.
    const { data: antigo } = await supa.from("c7_sync_state").select("compra_api").eq("id", 1).maybeSingle();
    return publicoDoModo(antigo?.compra_api);
  }
  return normalizarPublico(data?.compra_api_grupos, data?.compra_api_usuarios);
}

/**
 * O usuário está no público? Só consulta o que precisa (admin e plano) e na ordem mais barata.
 * admin já conhecido pode vir em `admin`.
 */
export async function liberadoPara(supa: Supa, userId: string | null | undefined, p: PublicoCompra, admin?: boolean): Promise<boolean> {
  if (!userId) return false;
  if (publicoTodos(p)) return true;
  if (publicoDesligado(p)) return false;
  if (p.usuarios.includes(userId.toLowerCase())) return true;
  let ehAdmin = admin;
  if (p.grupos.includes("admin") && ehAdmin === undefined) {
    const { data } = await supa.rpc("is_admin", { _user_id: userId });
    ehAdmin = data === true;
  }
  if (ehAdmin && p.grupos.includes("admin")) return true;
  if (!PLANOS_PUBLICO.some((g) => p.grupos.includes(g))) return false;
  const plano = await readAccessPlan(supa, userId).catch(() => null);
  return decidirAcesso(p, { userId, admin: ehAdmin === true, plano });
}

/** Texto curto do público ("Admins, Pro e 3 vendedores"). */
export function textoDoPublico(p: PublicoCompra): string {
  if (publicoTodos(p)) return "Todos";
  if (publicoDesligado(p)) return "Desligada";
  const nomes: Record<GrupoPublico, string> = { admin: "Admins", base: "Base", pro: "Pro", business: "Business" };
  const partes = p.grupos.map((g) => nomes[g]);
  if (p.usuarios.length) partes.push(`${p.usuarios.length} ${p.usuarios.length === 1 ? "vendedor" : "vendedores"}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes[0];
}

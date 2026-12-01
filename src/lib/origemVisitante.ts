/*
  Origem do visitante que sobrevive à troca de navegador.

  O navegador do Instagram/Facebook guarda a origem (UTM e fbclid) só nele. Quando a
  pessoa abre a Velo no Chrome/Safari para entrar com Google, o navegador novo não
  sabe de onde ela veio. Três camadas resolvem isso:
  1. As saídas que a Velo controla (botões de cadastro e "Abrir no navegador")
     levam UTM, fbclid e o vid (visitor_id) na URL — urlComOrigem.
  2. O primeiro toque com UTM/fbclid vai para o banco (record_visitor_origin), ligado
     ao visitor_id, sem dado pessoal. No cadastro, apply_visitor_origin preenche o
     perfil pelo vid quando o navegador novo não tem origem, nunca sobrescrevendo.
  3. Um vid válido na URL vira o visitor_id deste navegador (adotarVisitorIdDaUrl).
*/
import { supabase } from "@/integrations/supabase/client";
import { lerCliqueMeta } from "@/lib/veloMetaClique";
import { getVisitorId, readOrigin } from "@/lib/signupFunnel";

const VISITOR_KEY = "velo_visitor_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAVES_UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

export type DadosDeOrigem = Partial<Record<(typeof CHAVES_UTM)[number], string | null>> & {
  fbclid?: string | null;
  vid?: string | null;
};

/** Monta a query de origem. Valores da URL atual têm prioridade sobre os guardados. */
export function parametrosDeOrigem(guardado: DadosDeOrigem, daUrl: URLSearchParams): URLSearchParams {
  const saida = new URLSearchParams();
  for (const chave of [...CHAVES_UTM, "fbclid"] as const) {
    const valor = daUrl.get(chave)?.trim() || guardado[chave]?.trim();
    if (valor) saida.set(chave, valor);
  }
  const vid = daUrl.get("vid") || guardado.vid;
  if (vid && UUID.test(vid)) saida.set("vid", vid);
  return saida;
}

/** Acrescenta a origem a um caminho ou URL, sem perder a query que já existe. */
export function juntarOrigem(destino: string, origem: URLSearchParams): string {
  if ([...origem.keys()].length === 0) return destino;
  const [semHash, hash] = destino.split("#");
  const [caminho, query = ""] = semHash.split("?");
  const atual = new URLSearchParams(query);
  origem.forEach((valor, chave) => { if (!atual.has(chave)) atual.set(chave, valor); });
  return `${caminho}?${atual.toString()}${hash !== undefined ? `#${hash}` : ""}`;
}

function origemGuardada(): DadosDeOrigem {
  const o = readOrigin();
  return {
    utm_source: o.utm_source, utm_medium: o.utm_medium, utm_campaign: o.utm_campaign,
    utm_content: o.utm_content, utm_term: o.utm_term,
    fbclid: lerCliqueMeta()?.fbclid ?? null,
    vid: getVisitorId(),
  };
}

export function urlComOrigem(destino: string): string {
  try {
    return juntarOrigem(destino, parametrosDeOrigem(origemGuardada(), new URLSearchParams(window.location.search)));
  } catch {
    return destino;
  }
}

/** Vid na URL (vindo de "Abrir no navegador") vira o visitante deste navegador. */
export function adotarVisitorIdDaUrl(): void {
  try {
    const vid = new URLSearchParams(window.location.search).get("vid");
    if (!vid || !UUID.test(vid)) return;
    if (localStorage.getItem(VISITOR_KEY) === vid) return;
    // Só adota quando este navegador ainda não tem origem de anúncio própria.
    if (readOrigin().utm_source || lerCliqueMeta()?.fbclid) return;
    localStorage.setItem(VISITOR_KEY, vid);
  } catch {
    /* ignore */
  }
}

/** Primeiro toque com UTM ou fbclid vai para o banco. O banco ignora os seguintes. */
export function registrarOrigemVisitante(): void {
  try {
    const url = new URLSearchParams(window.location.search);
    const ler = (c: string) => url.get(c)?.trim().slice(0, 300) || null;
    const fbclid = url.get("fbclid")?.trim().slice(0, 500) || null;
    if (!ler("utm_source") && !fbclid) return;
    const visitante = getVisitorId();
    if (!UUID.test(visitante)) return;
    const clique = lerCliqueMeta();
    void supabase
      .rpc("record_visitor_origin", {
        p_visitor_id: visitante,
        p_utm_source: ler("utm_source"),
        p_utm_medium: ler("utm_medium"),
        p_utm_campaign: ler("utm_campaign"),
        p_utm_content: ler("utm_content"),
        p_utm_term: ler("utm_term"),
        p_fbclid: fbclid,
        p_fbc: clique?.fbclid === fbclid ? clique.fbc : null,
        p_fbp: clique?.fbp ?? null,
      })
      .then(({ error }) => { if (error) console.warn("[medição] origem do visitante não registrada:", error.message); });
  } catch {
    /* medição nunca atrapalha */
  }
}

/** Conta criada: completa a origem do perfil pelo visitor_id, só se ele não tiver nenhuma. */
export async function recuperarOrigemDoVisitante(): Promise<void> {
  try {
    const visitante = getVisitorId();
    if (!UUID.test(visitante)) return;
    const { error } = await supabase.rpc("apply_visitor_origin", { p_visitor_id: visitante });
    if (error) console.warn("[medição] origem do visitante não recuperada:", error.message);
  } catch {
    /* medição nunca atrapalha o cadastro */
  }
}

/** Link "abrir no navegador": no Android abre o Chrome direto; no resto, null. */
export function linkAbrirNoChrome(url: string, userAgent: string): string | null {
  if (!/Android/i.test(userAgent)) return null;
  try {
    const u = new URL(url);
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  } catch {
    return null;
  }
}

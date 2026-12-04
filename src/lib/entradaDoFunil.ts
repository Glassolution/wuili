/*
  Entrada pelo Meta → funil /vender (01/12/2026, pedido do dono).

  Quem chega na página inicial (`/`) vindo do Meta (anúncio, bio ou post do
  Facebook/Instagram) e ainda não viu o funil cai direto no `/vender`, com os
  mesmos parâmetros do link (fbclid, UTMs). Quem vem do Google, do TikTok, de
  outro link ou digitando o endereço continua na landing. Quem já está logado
  também (já é cliente ou já criou conta).

  Roda no `main.tsx`, antes do React montar: troca o endereço com
  `history.replaceState`, então a landing nem carrega, não pisca e o PageView
  sai uma vez só, já no `/vender`.

  "Já viu o funil" = `localStorage.velo_funil_visto`, gravado quando o `/vender`
  abre. Depois disso, a pessoa volta a ver a landing mesmo vindo do Meta.
*/

const CHAVE_FUNIL_VISTO = "velo_funil_visto";

// Suspenso por decisão do dono; mantém o funil preservado para reativação explícita.
export const FUNIL_VENDER_ATIVO = false;

const ORIGENS_DO_META = /^(facebook|fb|instagram|ig|meta|facebook_ads|instagram_ads)$/i;
const SITES_DO_META = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|messenger\.com)$/i;
// Navegador interno dos apps do Facebook e do Instagram.
const NAVEGADOR_DO_META = /FBAN|FBAV|FB_IAB|FBIOS|Instagram/i;

/** Diz se a visita veio do Meta. Outra origem explícita no link (Google, TikTok...) sempre ganha. */
export function veioDoMeta(busca: string, referrer: string, navegador: string): boolean {
  const params = new URLSearchParams(busca);
  const origem = params.get("utm_source")?.trim() ?? "";

  // Clique de anúncio de outra plataforma ou UTM de outra origem: não é Meta.
  if (params.has("gclid") || params.has("gbraid") || params.has("wbraid") || params.has("ttclid")) return false;
  if (origem && !ORIGENS_DO_META.test(origem)) return false;

  if (params.has("fbclid") || ORIGENS_DO_META.test(origem)) return true;

  try {
    if (referrer && SITES_DO_META.test(new URL(referrer).hostname)) return true;
  } catch {
    // referrer inválido: segue para o teste do navegador.
  }
  return NAVEGADOR_DO_META.test(navegador);
}

export function marcarFunilVisto(): void {
  try {
    if (!window.localStorage.getItem(CHAVE_FUNIL_VISTO)) {
      window.localStorage.setItem(CHAVE_FUNIL_VISTO, new Date().toISOString());
    }
  } catch {
    // Sem localStorage: o funil só não lembra que já foi visto.
  }
}

/** Quando o funil foi visto pela primeira vez neste aparelho (ms), ou null. */
export const quandoViuOFunil = (): number | null => {
  try {
    const valor = window.localStorage.getItem(CHAVE_FUNIL_VISTO);
    const ms = valor ? new Date(valor).getTime() : Number.NaN;
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
};

export const jaViuOFunil = (): boolean => {
  try {
    return Boolean(window.localStorage.getItem(CHAVE_FUNIL_VISTO));
  } catch {
    return false;
  }
};

// Sessão do Supabase guardada no aparelho (`sb-<projeto>-auth-token`).
const estaLogado = (): boolean => {
  try {
    return Object.keys(window.localStorage).some((chave) => chave.startsWith("sb-") && chave.endsWith("-auth-token"));
  } catch {
    return false;
  }
};

/** Chamada no `main.tsx`, antes do React: manda quem veio do Meta pela 1ª vez para o funil. */
export function abrirFunilParaQuemVemDoMeta(): void {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;
  if (!FUNIL_VENDER_ATIVO) {
    if (pathname === "/vender" || pathname === "/vender/") {
      window.history.replaceState(window.history.state, "", `/${search}${hash}`);
    }
    return;
  }
  if (pathname !== "/") return;
  if (estaLogado() || jaViuOFunil()) return;
  if (!veioDoMeta(search, document.referrer, navigator.userAgent)) return;
  window.history.replaceState(window.history.state, "", `/vender${search}${hash}`);
}

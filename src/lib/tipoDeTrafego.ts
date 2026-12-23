/*
  Separa quem abre o site em três tipos, para o Rastreio não contar robô nem
  teste da equipe como visitante:
  - "automatico": navegador controlado por programa (monitor, varredura, teste);
  - "interno": a equipe da Velo (endereço de teste ou navegador que já abriu o admin);
  - "real": todo o resto.
  O servidor ainda confere o user-agent (função landing_tipo_trafego) e o Rastreio
  marca rajadas de acessos sem interação (admin_rastreio_visitas).
*/

export type TipoDeTrafego = "real" | "automatico" | "interno";

const CHAVE_INTERNO = "velo_trafego_interno";

const ROBOS =
  /bot\/|googlebot|bingbot|crawler|spider|headlesschrome|lighthouse|pagespeed|playwright|puppeteer|selenium|phantomjs|gtmetrix|pingdom|uptimerobot|statuscake|datadog/i;

const ENDERECO_DE_TESTE = /^(localhost|127\.0\.0\.1|.*preview--.*\.lovable\.app|.*\.lovableproject\.com)$/i;

export type AmbienteDoAcesso = {
  webdriver?: boolean;
  userAgent?: string;
  hostname?: string;
  referrer?: string;
  marcadoInterno?: boolean;
};

export function classificarTrafego(ambiente: AmbienteDoAcesso): TipoDeTrafego {
  if (ambiente.webdriver || ROBOS.test(ambiente.userAgent ?? "")) return "automatico";
  if (ambiente.marcadoInterno) return "interno";
  if (ENDERECO_DE_TESTE.test(ambiente.hostname ?? "")) return "interno";
  try {
    if (ambiente.referrer && ENDERECO_DE_TESTE.test(new URL(ambiente.referrer).hostname)) return "interno";
  } catch {
    /* referrer inválido não diz nada */
  }
  return "real";
}

export function tipoDeTrafegoAtual(): TipoDeTrafego {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "real";
  let marcadoInterno = false;
  try {
    marcadoInterno = window.localStorage.getItem(CHAVE_INTERNO) === "1";
  } catch {
    /* sem armazenamento: segue sem a marca */
  }
  return classificarTrafego({
    webdriver: navigator.webdriver === true,
    userAgent: navigator.userAgent,
    hostname: window.location.hostname,
    referrer: document.referrer,
    marcadoInterno,
  });
}

/** Chamado quando o admin abre: as visitas deste navegador passam a contar como teste interno. */
export function marcarNavegadorInterno() {
  try {
    window.localStorage.setItem(CHAVE_INTERNO, "1");
  } catch {
    /* sem armazenamento: nada a marcar */
  }
}

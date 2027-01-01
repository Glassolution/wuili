import { supabase } from "@/integrations/supabase/client";

/**
 * Chamada ao Tilo com streaming (Tilo agente, flag TILO_AGENTE no servidor).
 *
 * Sempre pede `stream: true`. Quem está com o agente ligado recebe SSE: o texto
 * chega aos pedaços e a ferramenta em uso vira um rótulo cinza. Quem não está
 * recebe o JSON de sempre, e a função devolve o mesmo formato nos dois casos.
 */
export type EventoAoVivo = { texto: string; ferramenta: string | null };

type Opcoes = {
  body: Record<string, unknown>;
  aoAtualizar?: (estado: EventoAoVivo) => void;
  signal?: AbortSignal;
};

/** Também funciona nos navegadores sem AbortSignal.throwIfAborted. */
export function conferirInterrupcao(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Resposta interrompida", "AbortError");
}

export class ErroDoTilo extends Error {
  corpo: unknown;
  constructor(mensagem: string, corpo: unknown) {
    super(mensagem);
    this.corpo = corpo;
  }
}

/** O servidor só conversa com quem tem plano (402 em `_shared/exigirPlano.ts`). */
export const tiloPedePlano = (erro: unknown): boolean =>
  erro instanceof ErroDoTilo && (erro.corpo as { code?: string } | null)?.code === "PLANO_NECESSARIO";

// Fallback: a prévia às vezes carrega sem as variáveis VITE_ e a chamada ia para "undefined/...".
const URL_DO_BACKEND = import.meta.env.VITE_SUPABASE_URL || "https://nqzpoioxvbqavrtphtoa.supabase.co";
const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_drsol-j8rfaLdu1q9tFhPQ_XLVy_tTi";
const urlDoTilo = () => `${URL_DO_BACKEND}/functions/v1/atlas-chat`;

const cabecalhos = async () => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? CHAVE_PUBLICA;
  return {
    Authorization: `Bearer ${token}`,
    apikey: CHAVE_PUBLICA,
    "Content-Type": "application/json",
  };
};

export async function chamarTilo<T = Record<string, unknown>>({ body, aoAtualizar, signal }: Opcoes): Promise<T> {
  conferirInterrupcao(signal);
  const resposta = await fetch(urlDoTilo(), {
    method: "POST",
    headers: await cabecalhos(),
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  });
  conferirInterrupcao(signal);

  const tipo = resposta.headers.get("content-type") ?? "";
  if (!tipo.includes("text/event-stream") || !resposta.body) {
    const corpo = await resposta.json().catch(() => null);
    conferirInterrupcao(signal);
    if (!resposta.ok) {
      const msg = (corpo as { error?: string } | null)?.error;
      throw new ErroDoTilo(msg || "Não consegui falar com o Tilo agora. Tente de novo em instantes.", corpo);
    }
    return corpo as T;
  }

  const leitor = resposta.body.getReader();
  const interromper = () => { void leitor.cancel().catch(() => {}); };
  signal?.addEventListener("abort", interromper, { once: true });
  const decodificador = new TextDecoder();
  let resto = "";
  let texto = "";
  let ferramenta: string | null = null;
  let final: T | null = null;

  try {
    for (;;) {
      conferirInterrupcao(signal);
      const { value, done } = await leitor.read();
      conferirInterrupcao(signal);
      if (done) break;
      resto += decodificador.decode(value, { stream: true });
      let fimDoEvento = resto.indexOf("\n\n");
      while (fimDoEvento >= 0) {
        conferirInterrupcao(signal);
        const bloco = resto.slice(0, fimDoEvento);
        resto = resto.slice(fimDoEvento + 2);
        fimDoEvento = resto.indexOf("\n\n");
        const linha = bloco.split("\n").find((l) => l.startsWith("data:"));
        if (!linha) continue;
        let evento: Record<string, unknown>;
        try {
          evento = JSON.parse(linha.slice(5));
        } catch {
          continue;
        }
        if (evento.type === "texto" && typeof evento.delta === "string") {
          texto += evento.delta;
          ferramenta = null;
        } else if (evento.type === "ferramenta" && typeof evento.rotulo === "string") {
          ferramenta = evento.rotulo;
        } else if (evento.type === "reinicio") {
          texto = "";
          ferramenta = null;
        } else if (evento.type === "fim") {
          final = evento as T;
          continue;
        } else {
          continue;
        }
        aoAtualizar?.({ texto, ferramenta });
      }
    }
  } finally {
    signal?.removeEventListener("abort", interromper);
    leitor.releaseLock();
  }

  conferirInterrupcao(signal);
  if (!final) throw new ErroDoTilo("A resposta do Tilo foi interrompida. Tente de novo.", null);
  return final;
}

/** Clique em Confirmar no card de ação: o servidor confere tudo de novo e executa. */
export async function confirmarAcaoDoTilo(confirmar: {
  proposta_id: string;
}): Promise<{ ok: boolean; message: string; incerto?: boolean }> {
  const resposta = await fetch(urlDoTilo(), {
    method: "POST",
    headers: await cabecalhos(),
    body: JSON.stringify({ confirmar }),
  });
  const corpo = (await resposta.json().catch(() => null)) as { ok?: boolean; message?: string; error?: string; incerto?: boolean } | null;
  if (!resposta.ok || !corpo?.message) {
    return { ok: false, message: corpo?.error || "Não consegui confirmar agora. Tente de novo em instantes." };
  }
  return { ok: Boolean(corpo.ok), message: corpo.message, ...(corpo.incerto ? { incerto: true } : {}) };
}

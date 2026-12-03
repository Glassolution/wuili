/**
 * Tilo agente (atrás da flag TILO_AGENTE): o modelo conversa com ferramentas e
 * streaming, no lugar dos roteiros por regex. Ver velo/05 Funcionalidades/Tilo prompt mestre.md.
 *
 * Fluxo: prompt fixo (Parte B) + <contexto_do_lojista> + resumo + janela da conversa.
 * O modelo pode chamar ferramentas em até MAX_RODADAS; o texto vai saindo
 * para o cliente enquanto chega. Se a chamada com ferramentas falhar, responde
 * sem ferramentas e com uma frase honesta, nunca com texto fixo de roteiro.
 */
import { GatewayError, streamChatCompletion } from "npm:@lovable.dev/ai-gateway@0.1.11";
import type {} from "../../_shared/gateway-models.d.ts";
import { criarPolidorIncremental, polirFalaDoTilo } from "../../_shared/atlas-writing.ts";
import { PROMPT_DO_AGENTE } from "./prompt.ts";
import {
  DEFINICOES_ACAO,
  DEFINICOES_LEITURA,
  executarFerramenta,
  ROTULO_DA_FERRAMENTA,
  type AcaoDoChat,
  type ContextoDaFerramenta,
} from "./ferramentas.ts";

export const MODELO_DO_AGENTE = "google/gemini-3.8-flash";
const MAX_RODADAS = 5;

export type EventoDoAgente =
  | { type: "ferramenta"; nome: string; rotulo: string }
  | { type: "texto"; delta: string }
  | { type: "reinicio" };

export type UsoSomado = { entrada: number; saida: number; cache: number; total: number };

export type ResultadoDoAgente = {
  message: string;
  actions: AcaoDoChat[];
  memoriaAtualizada: boolean;
  ferramentasUsadas: string[];
  uso: UsoSomado;
  erro: string | null;
};

type MensagemDoModelo = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
  reasoning_details?: unknown[];
};

/** Liga o agente por usuário: TILO_AGENTE=1 liga para todos; lista de e-mails liga só para eles. */
export const agenteLigadoPara = (email: string | null, valor = Deno.env.get("TILO_AGENTE") ?? "") => {
  const v = valor.trim().toLowerCase();
  if (!v || v === "0" || v === "false") return false;
  if (v === "1" || v === "true") return true;
  return Boolean(email) && v.split(/[,\s]+/).includes(String(email).toLowerCase());
};

type Opcoes = {
  contexto: string;
  resumo: string | null;
  conversa: Array<{ role: string; content: string }>;
  ctx: ContextoDaFerramenta;
  incluirAcoes: boolean;
  emitir: (e: EventoDoAgente) => void;
  aoUsarFerramenta?: (nome: string, ms: number, erro: string | null) => void;
};

const somar = (u: UsoSomado, usage: Record<string, unknown> | undefined) => {
  if (!usage) return;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  u.entrada += n(usage.prompt_tokens);
  u.saida += n(usage.completion_tokens);
  u.cache += n((usage.prompt_tokens_details as Record<string, unknown> | undefined)?.cached_tokens);
  u.total += n(usage.total_tokens);
};

/** Uma rodada de streaming: devolve o texto, as chamadas de ferramenta e o raciocínio a reenviar. */
const rodada = async (mensagens: MensagemDoModelo[], comFerramentas: boolean, opcoes: Opcoes, uso: UsoSomado) => {
  const polir = criarPolidorIncremental();
  const ferramentas = comFerramentas ? [...DEFINICOES_LEITURA, ...(opcoes.incluirAcoes ? DEFINICOES_ACAO : [])] : undefined;
  const stream = await streamChatCompletion({
    model: MODELO_DO_AGENTE,
    temperature: 0.5,
    max_tokens: 1400,
    // O contrato do Gemini aceita tool_calls/reasoning_details no histórico; o tipo gerado é mais estreito.
    // deno-lint-ignore no-explicit-any
    messages: mensagens as any,
    ...(ferramentas ? { tools: ferramentas } : {}),
  });

  let texto = "";
  const chamadas = new Map<number, { id: string; name: string; arguments: string }>();
  const raciocinio: unknown[] = [];
  for await (const evento of stream) {
    // deno-lint-ignore no-explicit-any -- chunk no formato OpenAI do gateway
    const chunk = evento as any;
    somar(uso, chunk.usage);
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;
    if (Array.isArray(delta.reasoning_details)) raciocinio.push(...delta.reasoning_details);
    if (typeof delta.content === "string" && delta.content) {
      texto += delta.content;
      const limpo = polir(delta.content);
      if (limpo) opcoes.emitir({ type: "texto", delta: limpo });
    }
    for (const tc of delta.tool_calls ?? []) {
      const i = typeof tc.index === "number" ? tc.index : chamadas.size;
      const atual = chamadas.get(i) ?? { id: "", name: "", arguments: "" };
      if (tc.id) atual.id = tc.id;
      if (tc.function?.name) atual.name += tc.function.name;
      if (tc.function?.arguments) atual.arguments += tc.function.arguments;
      chamadas.set(i, atual);
    }
  }
  return { texto, chamadas: [...chamadas.values()].filter((c) => c.name), raciocinio };
};

export const rodarAgente = async (opcoes: Opcoes): Promise<ResultadoDoAgente> => {
  const uso: UsoSomado = { entrada: 0, saida: 0, cache: 0, total: 0 };
  const ferramentasUsadas: string[] = [];
  const mensagens: MensagemDoModelo[] = [
    { role: "system", content: PROMPT_DO_AGENTE },
    { role: "system", content: opcoes.contexto },
    ...(opcoes.resumo ? [{ role: "system" as const, content: `Resumo das conversas anteriores:\n${opcoes.resumo}` }] : []),
    ...opcoes.conversa.map((m) => ({
      role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
      content: m.content,
    })),
  ];

  let textoFinal = "";
  let erro: string | null = null;
  try {
    for (let i = 0; i < MAX_RODADAS; i++) {
      const ultima = i === MAX_RODADAS - 1;
      const r = await rodada(mensagens, !ultima, opcoes, uso);
      if (!r.chamadas.length) {
        textoFinal += r.texto;
        break;
      }
      // Frase curta antes da ferramenta ("Vou ver seus anúncios") fica no texto.
      if (r.texto.trim()) textoFinal += `${r.texto.trim()}\n\n`;
      mensagens.push({
        role: "assistant",
        content: r.texto || null,
        tool_calls: r.chamadas.map((c, n) => ({ id: c.id || `chamada_${i}_${n}`, type: "function", function: { name: c.name, arguments: c.arguments || "{}" } })),
        ...(r.raciocinio.length ? { reasoning_details: r.raciocinio } : {}),
      });
      for (const [n, c] of r.chamadas.entries()) {
        opcoes.emitir({ type: "ferramenta", nome: c.name, rotulo: ROTULO_DA_FERRAMENTA[c.name] ?? "Consultando…" });
        const inicio = Date.now();
        let saida: unknown;
        let falha: string | null = null;
        try {
          saida = await executarFerramenta(c.name, c.arguments, opcoes.ctx, opcoes.incluirAcoes);
        } catch (e) {
          falha = e instanceof Error ? e.message.slice(0, 200) : "falha";
          saida = { erro: "consulta indisponível agora", detalhe: "Diga isso em uma frase e ofereça o próximo passo. Não invente o dado." };
        }
        ferramentasUsadas.push(c.name);
        opcoes.aoUsarFerramenta?.(c.name, Date.now() - inicio, falha);
        mensagens.push({ role: "tool", tool_call_id: c.id || `chamada_${i}_${n}`, content: JSON.stringify(saida).slice(0, 12000) });
      }
    }
  } catch (e) {
    erro = e instanceof GatewayError ? `${e.code ?? "gateway"} ${e.httpStatus ?? ""}`.trim() : e instanceof Error ? e.message.slice(0, 200) : "falha";
    console.error("tilo agente: chamada com ferramentas falhou", erro);
    // Reserva: o mesmo modelo, sem ferramentas, com uma frase honesta.
    try {
      opcoes.emitir({ type: "reinicio" });
      textoFinal = "";
      const r = await rodada(
        [
          { role: "system", content: PROMPT_DO_AGENTE },
          { role: "system", content: opcoes.contexto },
          {
            role: "system",
            content: "Agora as ferramentas estão fora do ar. Responda sem consultar dados. Se a pergunta depender de anúncios, pedidos, estoque ou conta, diga com honestidade que não conseguiu ver isso agora e sugira tentar de novo em um minuto.",
          },
          ...opcoes.conversa.slice(-6).map((m) => ({ role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user", content: m.content })),
        ],
        false,
        opcoes,
        uso,
      );
      textoFinal = r.texto;
    } catch (e2) {
      console.error("tilo agente: reserva também falhou", e2);
      textoFinal = "Não consegui responder agora. Tenta de novo em um minuto?";
    }
  }

  return {
    message: polirFalaDoTilo(textoFinal.trim() || "Não consegui responder agora. Tenta de novo em um minuto?"),
    actions: opcoes.ctx.acoes,
    memoriaAtualizada: opcoes.ctx.memoriaAtualizada,
    ferramentasUsadas,
    uso,
    erro,
  };
};

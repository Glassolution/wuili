/**
 * Tilo agente (atrás da flag TILO_AGENTE): o modelo conversa com ferramentas e
 * streaming, no lugar dos roteiros por regex. Ver velo/05 Funcionalidades/Tilo prompt mestre.md.
 *
 * Fluxo: prompt fixo (Parte B) + <contexto_do_lojista> + resumo + janela da conversa.
 * O modelo pode chamar ferramentas em até MAX_RODADAS; o texto vai saindo
 * para o cliente enquanto chega. Se a chamada com ferramentas falhar, responde
 * sem ferramentas e com uma frase honesta, nunca com texto fixo de roteiro.
 */
import { GatewayError, streamChatCompletion, type GeminiChatMessage } from "npm:@lovable.dev/ai-gateway@0.1.11";
import { z } from "npm:zod@3";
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

type MensagemDoModelo = GeminiChatMessage;
type Raciocinio = NonNullable<Extract<GeminiChatMessage, { role: "assistant" }>["reasoning_details"]>;
const baseRaciocinio = z.object({ id: z.string().nullish(), index: z.number().optional(), format: z.enum(["unknown", "openai-responses-v1", "azure-openai-responses-v1", "bedrock-openai-responses-v1", "bedrock-xai-responses-v1", "xai-responses-v1", "meta-responses-v1", "anthropic-claude-v1", "google-gemini-v1"]).nullish() });
const detalheRaciocinio = z.discriminatedUnion("type", [
  baseRaciocinio.extend({ type: z.literal("reasoning.encrypted"), data: z.string() }),
  baseRaciocinio.extend({ type: z.literal("reasoning.text"), text: z.string().nullish(), signature: z.string().nullish() }),
  baseRaciocinio.extend({ type: z.literal("reasoning.summary"), summary: z.string() }),
]);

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
  aoUsarFerramenta?: (nome: string, ms: number, erro: string | null, evidencia: unknown) => void;
  polidor?: (pedaco: string) => string;
};

const somar = (u: UsoSomado, usage: Record<string, unknown> | null | undefined) => {
  if (!usage) return;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  u.entrada += n(usage.prompt_tokens);
  u.saida += n(usage.completion_tokens);
  u.cache += n((usage.prompt_tokens_details as Record<string, unknown> | null | undefined)?.cached_tokens);
  u.total += n(usage.total_tokens);
};

/** Uma rodada de streaming: devolve o texto, as chamadas de ferramenta e o raciocínio a reenviar. */
const rodada = async (mensagens: MensagemDoModelo[], comFerramentas: boolean, opcoes: Opcoes, uso: UsoSomado) => {
  const polir = opcoes.polidor ?? criarPolidorIncremental({ maxFrases: 3, semNegrito: true });
  const ferramentas = comFerramentas ? [...DEFINICOES_LEITURA, ...(opcoes.incluirAcoes ? DEFINICOES_ACAO : [])] : undefined;
  const stream = await streamChatCompletion({
    model: MODELO_DO_AGENTE,
    temperature: 0.5,
    max_tokens: 1400,
    messages: mensagens,
    ...(ferramentas ? { tools: ferramentas } : {}),
  });

  let texto = "";
  const chamadas = new Map<number, { id: string; name: string; arguments: string }>();
  const raciocinio: Raciocinio = [];
  for await (const evento of stream) {
    const chunk = evento;
    somar(uso, chunk.usage);
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;
    for (const detalhe of delta.reasoning_details ?? []) {
      const parsed = detalheRaciocinio.safeParse(detalhe);
      if (parsed.success) raciocinio.push(parsed.data);
    }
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
  // One sentence budget across every tool round, not three new sentences per round.
  opcoes = { ...opcoes, polidor: criarPolidorIncremental({ maxFrases: 3, semNegrito: true }) };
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
    rodadas: for (let i = 0; i < MAX_RODADAS; i++) {
      const ultima = i === MAX_RODADAS - 1;
      const r = await rodada(mensagens, !ultima, opcoes, uso);
      if (!r.chamadas.length) {
        textoFinal += r.texto;
        break;
      }
      // Frase curta antes da ferramenta ("Vou ver seus anúncios") fica no texto.
      if (r.texto.trim()) {
        textoFinal += `${r.texto.trim()}\n\n`;
        const separador = opcoes.polidor?.("\n\n");
        if (separador) opcoes.emitir({ type: "texto", delta: separador });
      }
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
        opcoes.aoUsarFerramenta?.(c.name, Date.now() - inicio, falha, saida);
        mensagens.push({ role: "tool", tool_call_id: c.id || `chamada_${i}_${n}`, content: JSON.stringify(saida).slice(0, 12000) });
        // A blocked action must display the verified reason, not a new model promise or card.
        const recusa = saida as { recusado?: boolean; motivo?: string } | null;
        if (recusa?.recusado && typeof recusa.motivo === "string") {
          textoFinal = recusa.motivo;
          opcoes.emitir({ type: "reinicio" });
          opcoes.emitir({ type: "texto", delta: polirFalaDoTilo(textoFinal, { maxFrases: 3, semNegrito: true }) });
          break rodadas;
        }
      }
    }
  } catch (e) {
    erro = e instanceof GatewayError ? `${e.code ?? "gateway"} ${e.httpStatus ?? ""}`.trim() : e instanceof Error ? e.message.slice(0, 200) : "falha";
    console.error("tilo agente: chamada com ferramentas falhou", erro);
    // SDK already retries safe transport failures. Never replay a possibly billed stream.
    if (e instanceof GatewayError) console.error("tilo gateway", JSON.stringify({ code: e.code, outcome: e.outcome, recovery: e.recovery, ids: e.ids }));
    opcoes.ctx.acoes.length = 0;
    textoFinal = textoFinal.trim()
      ? `${textoFinal.trim()}

Não consegui concluir a consulta agora. Tenta de novo em um minuto?`
      : "Não consegui responder agora. Tenta de novo em um minuto?";

  }

  return {
    message: polirFalaDoTilo(textoFinal.trim() || "Não consegui responder agora. Tenta de novo em um minuto?", { maxFrases: 3, semNegrito: true }),
    actions: opcoes.ctx.acoes,
    memoriaAtualizada: opcoes.ctx.memoriaAtualizada,
    ferramentasUsadas,
    uso,
    erro,
  };
};

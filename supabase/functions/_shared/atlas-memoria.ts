/**
 * Memória do Tilo (02/12/2026, pedido do dono): o Tilo lembra do lojista entre
 * conversas e dias diferentes, como o ChatGPT. Quem volta outro dia não precisa
 * repetir o que vende, o nicho, a loja, a marca ou o público.
 *
 * Guarda poucas linhas de fatos duráveis por pessoa em `atlas_user_memory`
 * (migration 20261202120000_atlas_memoria.sql). O servidor lê antes de responder
 * e, depois da resposta, o modelo mais barato reescreve a lista com o que a
 * conversa trouxe de novo. A pessoa vê e apaga tudo pelo chat ("Memória do Tilo").
 */

type Client = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- superfície mínima do client Supabase
  from: (table: string) => any;
} | null;

export const ATLAS_ETAPA_MEMORIA = "memoria";
export const MODELO_MEMORIA = "google/gemini-2.5-flash-lite";
/** Teto da memória guardada (cabe folgado no contexto de toda resposta). */
export const MEMORIA_MAX_CARACTERES = 1500;

const PROMPT_MEMORIA =
  "Você mantém a memória do Tilo, assistente da Velo (plataforma de dropshipping no Mercado Livre), sobre UM lojista. " +
  "Recebe a memória atual e a última troca de mensagens. Devolva a memória ATUALIZADA, em português brasileiro, " +
  "como tópicos curtos começando com \"- \", no máximo 15 tópicos e 1200 caracteres.\n" +
  "Guarde só fatos duráveis e úteis em outro dia: o que a pessoa vende ou quer vender, nicho, produtos escolhidos (nome), " +
  "nome e tipo da loja, marca (cores, fonte, personalidade), público, diferencial, objetivos, experiência com vendas, " +
  "se disse que já conectou o Mercado Livre, preferências de como quer ser atendida.\n" +
  "Não guarde: saudações, dúvidas passageiras já respondidas, o que o Tilo disse sem a pessoa confirmar, dados sensíveis " +
  "(CPF, senha, cartão, conta bancária, endereço completo, telefone, saúde), nem nada que você esteja supondo.\n" +
  "Se um fato novo contradiz um antigo, fique com o novo. Se a pessoa pedir para esquecer algo, tire.\n" +
  "Se não houver nada novo, devolva a memória atual igual. Se a memória estiver vazia e não houver nada a guardar, devolva só: (vazia)\n" +
  "Responda só com os tópicos, sem título nem comentário.";

export type MemoriaDeps = {
  apiKey: string;
  onUso?: (info: { modelo: string; data: unknown; duracaoMs: number; erro?: string }) => void;
};

/** Texto guardado → texto pronto para guardar (limpo e dentro do teto). */
export const limparMemoria = (texto: string | null | undefined): string => {
  const limpo = String(texto ?? "")
    .replace(/```[a-z]*\n?|```/gi, "")
    .trim();
  if (!limpo || /^\(?vazia\)?\.?$/i.test(limpo)) return "";
  const linhas = limpo
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith("- ") ? l : `- ${l.replace(/^[-*•]\s*/, "")}`));
  let saida = "";
  for (const linha of linhas) {
    if ((saida + linha).length + 1 > MEMORIA_MAX_CARACTERES) break;
    saida += (saida ? "\n" : "") + linha;
  }
  return saida;
};

/** Vale a pena atualizar? Saudação, "ok", "valeu" e afins não trazem fato novo. */
export const mensagemTemConteudo = (mensagem: string): boolean => {
  const t = mensagem
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length < 12) return false;
  return !/^(oi|ola|opa|e ai|bom dia|boa tarde|boa noite|tudo bem|tudo bom|obrigad[oa]|valeu|ok|beleza|show|legal|sim|nao)( [a-z]+){0,3}$/.test(t);
};

/** Mensagem de sistema com a memória, para ir logo depois do prompt fixo. */
export const mensagemDaMemoria = (memoria: string): string | null =>
  memoria
    ? `O que você já sabe sobre este lojista (memória de conversas anteriores, pode estar desatualizada):\n${memoria}`
    : null;

export const lerMemoria = async (cliente: Client, userId: string): Promise<string> => {
  if (!cliente) return "";
  try {
    const { data, error } = await cliente
      .from("atlas_user_memory")
      .select("memoria")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("atlas memória: leitura falhou", error.message);
      return "";
    }
    return limparMemoria((data as { memoria?: string } | null)?.memoria);
  } catch (e) {
    console.error("atlas memória: leitura falhou", e);
    return "";
  }
};

/**
 * Reescreve a memória com a última troca. Nunca derruba nada: falhou, a memória
 * antiga continua valendo.
 */
export const atualizarMemoria = async (
  cliente: Client,
  userId: string,
  atual: string,
  troca: { usuario: string; tilo: string },
  deps: MemoriaDeps,
): Promise<void> => {
  if (!cliente || !mensagemTemConteudo(troca.usuario)) return;
  const inicio = Date.now();
  try {
    const resp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${deps.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODELO_MEMORIA,
        messages: [
          { role: "system", content: PROMPT_MEMORIA },
          {
            role: "user",
            content:
              `MEMÓRIA ATUAL:\n${atual || "(vazia)"}\n\n` +
              `ÚLTIMA TROCA:\nLojista: ${troca.usuario.slice(0, 1500)}\nTilo: ${troca.tilo.slice(0, 1500)}`,
          },
        ],
        temperature: 0.1,
        max_tokens: 500,
      }),
    });
    if (!resp.ok) {
      deps.onUso?.({ modelo: MODELO_MEMORIA, data: null, duracaoMs: Date.now() - inicio, erro: `gateway ${resp.status}` });
      return;
    }
    const data = await resp.json();
    deps.onUso?.({ modelo: MODELO_MEMORIA, data, duracaoMs: Date.now() - inicio });
    const nova = limparMemoria(data?.choices?.[0]?.message?.content);
    if (nova === atual) return;
    const { error } = await cliente
      .from("atlas_user_memory")
      .upsert({ user_id: userId, memoria: nova, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) console.error("atlas memória: gravação falhou", error.message);
  } catch (e) {
    deps.onUso?.({
      modelo: MODELO_MEMORIA,
      data: null,
      duracaoMs: Date.now() - inicio,
      erro: e instanceof Error ? e.message.slice(0, 200) : "erro na memória",
    });
  }
};

/** Roda depois da resposta sem segurá-la (Supabase Edge: EdgeRuntime.waitUntil). */
export const emSegundoPlano = (tarefa: Promise<unknown>) => {
  const seguro = tarefa.catch((e) => console.error("atlas memória: tarefa falhou", e));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(seguro);
};

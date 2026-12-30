// Estilo do painel admin (antigo × atual). A escolha mora na conta (tabela
// admin_preferencias, 0119) e vale em qualquer computador ou celular. O navegador só
// guarda uma cópia, por conta, para quando o banco não responder.
import { isSupabaseEnabled, supabase } from "@/integrations/supabase/client";

export type AdminPanelStyle = "old" | "current";

export const ADMIN_PANEL_STYLE_STORAGE_KEY = "velo:admin-panel-style";
export const ADMIN_PANEL_STYLE_CHANGED_EVENT = "velo:admin-panel-style-changed";
const ESPERA_MAXIMA_MS = 4000;

let atual: { userId: string; estilo: AdminPanelStyle } | null = null;

const chaveDaConta = (userId: string) => `${ADMIN_PANEL_STYLE_STORAGE_KEY}:${userId}`;
const lerLocal = (chave: string): AdminPanelStyle | null => {
  try {
    const v = window.localStorage.getItem(chave);
    return v === "old" || v === "current" ? v : null;
  } catch {
    return null;
  }
};

const aplicar = (userId: string, estilo: AdminPanelStyle) => {
  const mudou = atual?.userId !== userId || atual.estilo !== estilo;
  atual = { userId, estilo };
  try {
    window.localStorage.setItem(chaveDaConta(userId), estilo);
  } catch {
    // Sem armazenamento local: vale a memória desta aba e o banco.
  }
  if (mudou) window.dispatchEvent(new CustomEvent(ADMIN_PANEL_STYLE_CHANGED_EVENT, { detail: estilo }));
};

/** Estilo já carregado (o AdminRoute carrega antes de abrir o painel). */
export const getAdminPanelStyle = (): AdminPanelStyle => atual?.estilo ?? "current";

const gravar = async (userId: string, estilo: AdminPanelStyle) => {
  const { error } = await supabase
    .from("admin_preferencias")
    .upsert({ user_id: userId, painel_estilo: estilo, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
};

/** Lê a escolha da conta. Se o banco falhar, usa a última escolha vista neste navegador. */
export const loadAdminPanelStyle = async (userId: string): Promise<AdminPanelStyle> => {
  // A escolha antiga ficava só no navegador, sem dono.
  const doNavegador = () => lerLocal(chaveDaConta(userId)) ?? lerLocal(ADMIN_PANEL_STYLE_STORAGE_KEY) ?? "current";
  if (!isSupabaseEnabled) {
    aplicar(userId, doNavegador());
    return getAdminPanelStyle();
  }
  let relogio: number | undefined;
  try {
    const { data, error } = await Promise.race([
      supabase.from("admin_preferencias").select("painel_estilo").eq("user_id", userId).maybeSingle(),
      new Promise<never>((_, falhar) => {
        relogio = window.setTimeout(() => falhar(new Error("tempo esgotado")), ESPERA_MAXIMA_MS);
      }),
    ]);
    if (error) throw error;
    if (data) {
      aplicar(userId, data.painel_estilo === "old" ? "old" : "current");
    } else {
      // Conta ainda sem escolha: leva para o banco a que estava neste navegador, uma vez só.
      const antiga = lerLocal(ADMIN_PANEL_STYLE_STORAGE_KEY);
      aplicar(userId, antiga ?? "current");
      if (antiga) {
        await gravar(userId, antiga);
        window.localStorage.removeItem(ADMIN_PANEL_STYLE_STORAGE_KEY);
      }
    }
  } catch (e) {
    console.error("[adminPanelStyle] não deu para ler ou levar a escolha para a conta:", e);
    if (atual?.userId !== userId) aplicar(userId, doNavegador());
  } finally {
    window.clearTimeout(relogio);
  }
  return getAdminPanelStyle();
};

/** Grava a escolha na conta. Só muda a tela depois de gravar; se falhar, avisa quem chamou. */
export const saveAdminPanelStyle = async (userId: string, estilo: AdminPanelStyle): Promise<void> => {
  if (isSupabaseEnabled) await gravar(userId, estilo);
  aplicar(userId, estilo);
};

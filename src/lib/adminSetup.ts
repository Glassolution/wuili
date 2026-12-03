/**
 * Passos de configuração do admin novo (cartão no rodapé da sidebar).
 * Cada passo é conferido de verdade: permissão do navegador, tema
 * escolhido ou uma ação feita pelo admin neste navegador.
 */

export type AdminSetupStepId = "avisos" | "teste" | "aparencia" | "busca";

export const ADMIN_SETUP_STEPS: AdminSetupStepId[] = ["avisos", "teste", "aparencia", "busca"];

const DONE_KEY = "velo:admin-setup-done";
const HIDDEN_KEY = "velo:admin-setup-hidden";
const THEME_KEY = "velo:admin-theme";
export const ADMIN_SETUP_CHANGED_EVENT = "velo:admin-setup-changed";

const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // armazenamento bloqueado: vale só nesta visita
  }
  window.dispatchEvent(new Event(ADMIN_SETUP_CHANGED_EVENT));
};

const readMarked = (): AdminSetupStepId[] => {
  try {
    const parsed = JSON.parse(read(DONE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is AdminSetupStepId => ADMIN_SETUP_STEPS.includes(id)) : [];
  } catch {
    return [];
  }
};

/** Marca um passo feito por ação do admin (venda de teste, busca aberta). */
export const markAdminSetupStep = (id: AdminSetupStepId) => {
  const marked = readMarked();
  if (marked.includes(id)) return;
  write(DONE_KEY, JSON.stringify([...marked, id]));
};

export const hideAdminSetup = () => write(HIDDEN_KEY, "1");

export const isAdminSetupHidden = () => read(HIDDEN_KEY) === "1";

/** Passos concluídos agora, conferidos na fonte de cada um. */
export const completedAdminSetupSteps = (): Set<AdminSetupStepId> => {
  const done = new Set(readMarked());
  // sem suporte a notificações, o passo não tem o que pedir
  if (typeof Notification === "undefined" || Notification.permission === "granted") done.add("avisos");
  if (read(THEME_KEY) !== null) done.add("aparencia");
  return done;
};

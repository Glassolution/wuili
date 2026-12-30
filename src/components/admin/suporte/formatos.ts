import type { TicketCategory } from "@/components/admin/suporte/tipos";

/** Nome de cada motivo de ticket. */
export const CATEGORIAS: Record<TicketCategory, string> = {
  financeiro: "Financeiro",
  bug: "Bug / Erro",
  integracao: "Integração",
  conta: "Conta",
  reembolso: "Reembolso",
  outros: "Outros",
};

export const relativeTime = (value: string | null) => {
  if (!value) return "Sem atividade";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Sem atividade";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes} min atrás`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h atrás`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "ontem" : `${days} dias atrás`;
};

export const elapsedTime = (value: string | null) => {
  if (!value) return "Não informado";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Não informado";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 2) return "menos de 2 minutos";
  if (minutes < 60) return `${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hora" : `${hours} horas`;
  const days = Math.floor(hours / 24);
  if (days < 30) return days === 1 ? "1 dia" : `${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? "1 mês" : `${months} meses`;
  const years = Math.floor(months / 12);
  return years === 1 ? "1 ano" : `${years} anos`;
};

export const formatPlan = (plan: string | null) => {
  const normalized = (plan ?? "gratuito").toLowerCase();
  if (normalized === "business") return "Business";
  if (normalized === "pro") return "Pro";
  if (["base", "starter"].includes(normalized)) return "Base";
  if (["free", "gratis", "gratuito"].includes(normalized)) return "Gratuito";
  return plan || "Não informado";
};

export const formatSubscriptionStatus = (status: string | null) => {
  const normalized = (status ?? "").toLowerCase();
  if (["active", "paid", "approved", "authorized"].includes(normalized)) return "Ativa";
  if (["pending", "in_process", "waiting_payment"].includes(normalized)) return "Pendente";
  if (["cancelled", "canceled", "inactive"].includes(normalized)) return "Cancelada";
  if (["past_due", "overdue"].includes(normalized)) return "Em atraso";
  return status || "Sem assinatura";
};

export const formatPaymentMethod = (method: string | null) => {
  const normalized = (method ?? "").toLowerCase();
  if (!normalized) return "Não informado";
  if (normalized.includes("pix")) return "Pix";
  if (normalized.includes("credit") || normalized.includes("credito") || normalized.includes("cartao")) return "Cartão de crédito";
  if (normalized.includes("debit") || normalized.includes("debito")) return "Cartão de débito";
  if (normalized.includes("boleto")) return "Boleto";
  return method ?? "Não informado";
};

export const formatDevice = (userAgent: string | null) => {
  if (!userAgent) return "Não identificado";
  if (/mobile|android|iphone|ipad|ipod|windows phone/i.test(userAgent)) return "Celular";
  return "PC";
};

export const formatPreviousTickets = (count: number) => {
  if (count <= 0) return "Não";
  if (count === 1) return "Sim, 1 ticket anterior";
  return `Sim, ${count} tickets anteriores`;
};

/** Hora se foi hoje, "Ontem", ou o dia. */
export const quandoFoi = (value: string, agora = new Date()) => {
  const data = new Date(value);
  if (Number.isNaN(data.getTime())) return "";
  const dia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((dia(agora) - dia(data)) / 86_400_000);
  if (dias <= 0) return data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (dias === 1) return "Ontem";
  return `${data.getDate()} ${data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}`;
};

/** Carimbo da mensagem: "Hoje · 10:12", "Ontem · 20:54", "28 dez · 23:53". */
export const carimbo = (value: string, agora = new Date()) => {
  const hora = quandoFoi(value, new Date(value));
  const dia = quandoFoi(value, agora);
  return `${dia === hora ? "Hoje" : dia} · ${hora}`;
};

/**
 * Resumo que a IA grava ao pedir um humano (aviso interno criado em
 * `support-assistant`, função `marcarHumano`). Outros avisos devolvem null.
 */
export const resumoDaIA = (texto: string) => {
  const achado = texto.match(/^IA acionou atendimento humano — motivo: [^.]*\.\s*([\s\S]*)$/);
  return achado?.[1].trim() || null;
};

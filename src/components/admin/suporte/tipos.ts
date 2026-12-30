export type TicketCategory = "financeiro" | "bug" | "integracao" | "conta" | "reembolso" | "outros";
export type AdminTicket = {
  id: string;
  user_id: string;
  status: "open" | "closed";
  category: TicketCategory;
  subject: string | null;
  created_at: string;
  updated_at: string;
  user_name: string | null;
  user_email: string | null;
  user_avatar_url: string | null;
  last_message: string | null;
  last_message_at: string | null;
  last_message_sender: "user" | "admin" | "ai" | null;
  message_count: number;
  has_admin_reply: boolean;
  ai_paused: boolean;
  needs_human: boolean;
  needs_human_reason: string | null;
  admin_last_seen_at: string | null;
  /** Última mensagem (não interna, não da IA) é do cliente e mais nova que a última visita do admin. */
  unread: boolean;
  previous_ticket_count?: number;
};

export type SupportMessage = {
  id: string;
  ticket_id: string;
  user_id: string;
  message: string;
  sender: "user" | "admin" | "ai";
  created_at: string;
  internal?: boolean;
};

export type CustomerContextData = {
  name: string | null;
  email: string | null;
  avatar_url: string | null;
  plan: string | null;
  subscription_status: string | null;
  subscription_started_at: string | null;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  customer_since: string | null;
  last_seen_at: string | null;
  payment_method: string | null;
  user_agent: string | null;
};

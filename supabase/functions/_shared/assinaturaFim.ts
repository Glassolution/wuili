// Fim da assinatura: pausar (nunca encerrar) os anúncios, avisar e desconectar o Mercado Livre.
// A regra de quem tem plano e de pedido em aberto mora no banco (migration 0116). Aqui ficam a
// conversa com o Mercado Livre e os textos. Sem imports de rede: testado em assinaturaFim.test.ts.

export const MOTIVO_ASSINATURA = "assinatura_encerrada";
const NO_AR = ["active", "published"];
const FINAIS_NO_ML = ["closed", "inactive", "under_review", "payment_required"];

export type AnuncioNoAr = { id: string; ml_item_id: string };
export type DepsPausa = {
  /** Anúncios que o banco diz estarem no ar. */
  listar(): Promise<AnuncioNoAr[]>;
  temPlano(): Promise<boolean>;
  /** Status no ML por item (até 20). Lança se o ML não responder. */
  statusNoMl(ids: string[]): Promise<Map<string, string>>;
  /** Lança em falha temporária; devolve false se o ML recusar este anúncio. */
  pausarNoMl(id: string): Promise<boolean>;
  gravar(id: string, campos: Record<string, unknown>): Promise<void>;
  agora(): number;
  prazo: number;
};
export type ResultadoPausa = { pausados: number; recusados: number; fim: "tudo" | "falta" | "tem_plano" };

/**
 * Pausa os anúncios no ar de quem ficou sem plano. Confere o plano de novo antes de cada bloco de 20:
 * quem pagar no meio do caminho não tem mais nenhum anúncio pausado.
 * O que a própria pessoa já tinha pausado no ML não ganha o nosso motivo (e por isso não volta sozinho).
 */
export async function pausarAnuncios(d: DepsPausa): Promise<ResultadoPausa> {
  const r: ResultadoPausa = { pausados: 0, recusados: 0, fim: "tudo" };
  const lista = await d.listar();
  for (let i = 0; i < lista.length; i += 20) {
    if (d.agora() > d.prazo) return { ...r, fim: "falta" };
    if (await d.temPlano()) return { ...r, fim: "tem_plano" };
    const bloco = lista.slice(i, i + 20);
    const status = await d.statusNoMl(bloco.map((a) => a.ml_item_id));
    for (const a of bloco) {
      const s = status.get(a.ml_item_id);
      if (!s) { r.recusados++; continue; }
      if (!NO_AR.includes(s)) { await d.gravar(a.id, { status: s }); continue; }
      // O motivo entra antes: se a gravação final falhar, a próxima rodada ainda sabe que a pausa foi nossa.
      await d.gravar(a.id, { paused_reason: MOTIVO_ASSINATURA });
      if (!await d.pausarNoMl(a.ml_item_id)) {
        await d.gravar(a.id, { paused_reason: null });
        r.recusados++;
        continue;
      }
      await d.gravar(a.id, { status: "paused", paused_reason: MOTIVO_ASSINATURA });
      r.pausados++;
    }
  }
  return r.recusados > 0 ? { ...r, fim: "falta" } : r;
}

export const statusFinalNoMl = (erro: string): string | null => {
  const s = /\[status:([a-z_]+)/.exec(erro)?.[1];
  return s && FINAIS_NO_ML.includes(s) ? s : null;
};

/** Espera entre tentativas: 10 min, 20, 40… até 6 h. */
export const proximaTentativa = (tentativas: number, agora = Date.now()) =>
  new Date(agora + Math.min(6 * 60, 10 * 2 ** Math.min(tentativas, 6)) * 60_000).toISOString();

// ---- Avisos -------------------------------------------------------------------------------------

export type Situacao = { user_id: string; situacao: "ativo" | "tolerancia" | "encerrada"; termina_em: string | null; motivo: string | null };
export type Aviso = { tipo: string; referencia: string; title: string; message: string; botao: string };

const FUSO = "America/Sao_Paulo";
export const diaBr = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit" }).format(new Date(iso));
const diaIso = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(iso));
const TRES_DIAS = 3 * 86_400_000;

/** O aviso que cabe agora para esta pessoa (ou nenhum). A chave tipo + referência garante um envio só. */
export function avisoDaSituacao(s: Situacao, agora = Date.now()): Aviso | null {
  if (!s.termina_em) return null;
  const fim = Date.parse(s.termina_em);
  const dia = diaBr(s.termina_em);
  if (s.situacao === "tolerancia" && s.motivo === "pagamento_falhou") {
    return {
      tipo: "pagamento_falhou", referencia: diaIso(s.termina_em), title: "O pagamento do seu plano não passou",
      message: `Você tem 3 dias para regularizar, até ${dia}. Depois disso seus anúncios serão pausados no Mercado Livre.`, botao: "Regularizar plano",
    };
  }
  if (s.situacao === "ativo" && fim - agora <= TRES_DIAS) {
    const passou = fim <= agora;
    return {
      tipo: "fim_3_dias", referencia: diaIso(s.termina_em), title: passou ? "Sua assinatura terminou" : "Sua assinatura está terminando",
      message: passou
        ? `Sua assinatura terminou dia ${dia}. Se não renovar, seus anúncios serão pausados no Mercado Livre.`
        : `Sua assinatura termina dia ${dia}. Depois disso seus anúncios serão pausados no Mercado Livre.`,
      botao: "Continuar com a Velo",
    };
  }
  return null;
}

export function avisoEncerrada(referencia: string, pausados: number): Aviso {
  return {
    tipo: "encerrada", referencia, title: "Seu plano acabou e seus anúncios foram pausados",
    message: `Pausamos ${pausados === 1 ? "1 anúncio" : `${pausados} anúncios`} no Mercado Livre; nenhum foi apagado. ` +
      "Quando não houver mais pedido em aberto, sua conta do Mercado Livre será desconectada da Velo. " +
      "Seu Saldo Velo continua disponível em Pedidos. Se você voltar, os anúncios com estoque são reativados.",
    botao: "Assinar de novo",
  };
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function emailDoAviso(a: Aviso, site: string): string {
  return `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;padding:32px 16px;background:#F4F4F0;font-family:Inter,system-ui,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111111">${esc(a.title)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#3F3F46">${esc(a.message)}</p>
<a href="${esc(site)}/dashboard/planos" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;border-radius:10px;padding:13px 24px;font-size:14px;font-weight:600">${esc(a.botao)}</a>
<p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#8A8A8A">Você recebeu este e-mail porque tem uma conta na Velo.</p>
</div></body></html>`;
}

// Texto único do aviso "publicado sem Mercado Envios": tela, notificação, e-mail, Tilo e suporte.

export const URL_ATIVAR_MERCADO_ENVIOS = "https://www.mercadolivre.com.br/anuncios/lista";
export const CODIGO_SEM_MERCADO_ENVIOS = "SHIPPING_WITHOUT_ME2";

export const TITULO_SEM_MERCADO_ENVIOS = "Anúncio publicado sem Mercado Envios";
export const MOTIVO_MERCADO_ENVIOS = "Sem o Mercado Envios a etiqueta não sai, e a fornecedora não consegue enviar o pedido.";
export const PASSOS_MERCADO_ENVIOS = [
  "Entre no Mercado Livre com a conta conectada na Velo.",
  "Abra Minha conta › Preferências de venda › Formas de entrega.",
  "Ative o Mercado Envios.",
  "Volte ao anúncio e marque Mercado Envios na parte de entrega. Anúncios antigos às vezes continuam “a combinar”.",
];
export const AJUDA_MERCADO_ENVIOS = "Não conseguiu? Fala com a gente pelo WhatsApp ou abra um ticket.";

export const MENSAGEM_SEM_MERCADO_ENVIOS =
  `O anúncio está no ar, mas a entrega ficou como "a combinar". ${MOTIVO_MERCADO_ENVIOS} Toque para ver como ativar.`;

/** Passos numerados numa linha só, para os prompts das IAs. */
export const PASSOS_MERCADO_ENVIOS_TEXTO = PASSOS_MERCADO_ENVIOS.map((p, i) => `${i + 1}) ${p}`).join(" ");

export const rotaDoAviso = (itemId: string) => `/dashboard/publicacoes?ativar-envio=${encodeURIComponent(itemId)}`;

/** O ML aceitou o anúncio, mas trocou o envio por "a combinar" (sem etiqueta). */
export function anuncioSemMercadoEnvios(shipping: Record<string, unknown>): boolean {
  const mode = String(shipping.mode ?? "");
  return mode ? mode !== "me2" : shipping.logistic_type === "not_specified";
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function emailSemMercadoEnvios(produto: string, itemId: string, site: string): string {
  const passos = PASSOS_MERCADO_ENVIOS.map((p) => `<li style="margin:0 0 8px">${esc(p)}</li>`).join("");
  return `<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;padding:32px 16px;background:#F4F4F0;font-family:Inter,system-ui,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111111">Ative o Mercado Envios no seu anúncio</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#3F3F46">"${esc(produto)}" foi publicado, mas a entrega ficou como "a combinar". ${esc(MOTIVO_MERCADO_ENVIOS)}</p>
<ol style="margin:0 0 24px;padding-left:20px;font-size:15px;line-height:1.6;color:#3F3F46">${passos}</ol>
<a href="${URL_ATIVAR_MERCADO_ENVIOS}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;border-radius:10px;padding:13px 24px;font-size:14px;font-weight:600">Abrir o Mercado Livre</a>
<p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#3F3F46">Não conseguiu? <a href="${esc(site)}${esc(rotaDoAviso(itemId))}" style="color:#111111;font-weight:600">Fala com a gente pelo WhatsApp ou abra um ticket</a>.</p>
<p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#8A8A8A">Você recebeu este e-mail porque publicou um anúncio pela Velo.</p>
</div></body></html>`;
}

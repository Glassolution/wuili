/*
  Compra pelo funil /vender (01/12/2026, pedido do dono): quem escolhe um plano no
  funil (anúncio do Meta, bio do Instagram) e paga cai direto no painel, sem a tela
  de "Assinatura ativada!" e sem o quiz de boas-vindas do cadastro.

  - `marcarEscolhaNoFunil`: no clique em "Quero o Plano X" do /vender.
  - `escolheuPlanoNoFunil`: lido em /assinatura/confirmada, que só abre depois do
    pagamento aprovado (redirect da ValidaPay). Vale por 3 dias, o bastante para
    criar a conta e pagar (Pix ou boleto compensando), sem pegar uma compra futura.
  - `limparEscolhaNoFunil`: depois de mandar a pessoa para o painel.

  Sem imports de propósito: o /vender carrega isto sem puxar nada do painel.
*/

const CHAVE_ESCOLHA_NO_FUNIL = "velo_funil_escolheu_plano";
const VALIDADE_MS = 3 * 24 * 60 * 60 * 1000;

export function marcarEscolhaNoFunil(agora = Date.now()): void {
  try {
    window.localStorage.setItem(CHAVE_ESCOLHA_NO_FUNIL, String(agora));
  } catch {
    // Sem localStorage: depois de pagar, a pessoa vê a tela normal de assinatura ativada.
  }
}

export function escolheuPlanoNoFunil(agora = Date.now()): boolean {
  try {
    const quando = Number(window.localStorage.getItem(CHAVE_ESCOLHA_NO_FUNIL));
    return Number.isFinite(quando) && quando > 0 && agora - quando <= VALIDADE_MS;
  } catch {
    return false;
  }
}

export function limparEscolhaNoFunil(): void {
  try {
    window.localStorage.removeItem(CHAVE_ESCOLHA_NO_FUNIL);
  } catch {
    // Nada a limpar.
  }
}

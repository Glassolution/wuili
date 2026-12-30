// Textos que o vendedor lê quando o Mercado Livre trava a conta ou publica sem envio.

const sem = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Conta impedida de anunciar: diz o que falta e onde resolver, sem códigos do ML. */
export function mensagemContaBloqueada(codes: string[]): string {
  const tem = (...partes: string[]) => codes.some((c) => partes.some((p) => sem(c).includes(p)));
  const pendencias: string[] = [];
  if (tem('address', 'endereco')) pendencias.push('complete seu endereço em Minha conta › Meu perfil');
  if (tem('phone', 'telefone')) pendencias.push('confirme seu telefone em Minha conta › Meu perfil');
  if (tem('regul', 'kyc', 'identi', 'document')) pendencias.push('envie os documentos ou dados que aparecerem como pendentes em Minha conta › Meu perfil');
  if (tem('billing', 'fiscal', 'tax')) pendencias.push('complete seus dados fiscais');
  if (tem('payment', 'mercadopago')) pendencias.push('conclua a configuração do Mercado Pago');

  if (pendencias.length > 0) {
    return `O Mercado Livre ainda não liberou sua conta para vender. Abra o Mercado Livre e ${pendencias.join('; ')}. Se não aparecer nada pendente, comece um anúncio em "Vender": o aviso do que falta aparece ali. Depois publique de novo aqui.`;
  }
  if (tem('coliving')) {
    return 'O Mercado Livre bloqueou novos anúncios nesta conta, normalmente por ligação com outra conta (mesmo CPF, endereço, telefone ou aparelho). Só o Mercado Livre pode liberar: abra a Ajuda dele e peça a revisão da restrição da sua conta. Depois publique de novo aqui.';
  }
  return 'O Mercado Livre não está deixando esta conta anunciar e não informou o motivo. Abra o Mercado Livre e comece um anúncio em "Vender": o aviso do que falta aparece ali. Depois publique de novo aqui.';
}

/** O ML aceitou o anúncio, mas trocou o envio por "a combinar" (sem etiqueta). */
export function anuncioSemMercadoEnvios(shipping: Record<string, unknown>): boolean {
  const mode = String(shipping.mode ?? '');
  return mode ? mode !== 'me2' : shipping.logistic_type === 'not_specified';
}

export const TITULO_SEM_MERCADO_ENVIOS = 'Anúncio publicado sem Mercado Envios';
export const MENSAGEM_SEM_MERCADO_ENVIOS =
  'Seu anúncio foi publicado, mas sem o Mercado Envios: o comprador vê "Entrega a combinar" e a etiqueta não é gerada. Para ativar, abra o Mercado Livre, edite este anúncio, vá em Entrega e escolha Mercado Envios. Se a opção não aparecer, complete seu endereço em Minha conta › Meu perfil e tente de novo.';

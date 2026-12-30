/**
 * Traduz os códigos de bloqueio que o Mercado Livre devolve em /users/me e no
 * POST /items (ex.: "address_pending", "phone_pending") para uma explicação
 * acionável: o que falta na conta e onde preencher.
 *
 * Vive num módulo próprio porque o mesmo mapeamento alimenta o modal exibido
 * em todos os fluxos de publicação (catálogo, Tilo e produtos próprios).
 */

export type InfoFaltanteMl = {
  /** Título curto do modal, ex.: "Falta o endereço de cadastro". */
  titulo: string;
  /** Frase de contexto logo abaixo do título. */
  explicacao: string;
  /** Passos numerados para resolver no Mercado Livre. */
  passos: string[];
  /** URL aberta pelo botão principal. */
  url: string;
  /** Texto do botão principal. */
  botao: string;
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();




const ML_CONTA_URL = "https://www.mercadolivre.com.br/minha-conta/dados-pessoais";
const ML_VENDER_URL = "https://www.mercadolivre.com.br/vender";

const GENERICO: InfoFaltanteMl = {
  titulo: "Sua conta do Mercado Livre está incompleta",
  explicacao:
    "O Mercado Livre bloqueou a publicação porque faltam informações no seu cadastro de vendedor. Confirmar o e-mail não basta — o cadastro de vendedor é separado.",
  passos: [
    "Acesse mercadolivre.com.br e entre na sua conta.",
    "Clique no seu nome (canto superior direito) e abra “Minha conta”.",
    "Complete os dados pessoais, endereço e telefone que estiverem pendentes.",
    "Volte aqui e publique novamente.",
  ],
  url: ML_VENDER_URL,
  botao: "Abrir o Mercado Livre",
};

/**
 * Recebe os códigos crus do ML e devolve o conteúdo do modal. O primeiro
 * motivo encontrado vence — a conta raramente tem mais de um bloqueio e o
 * usuário resolve um de cada vez.
 */
export function infoFaltanteDoVendedor(codes: string[] | undefined | null): InfoFaltanteMl {
  const normalized = (codes ?? []).map(normalize);

  const has = (...needles: string[]) => normalized.some((code) => needles.some((n) => code.includes(n)));

  // Conta sem Mercado Envios aceito: anúncio publicado em me2 vira
  // "Entrega a combinar" (sem etiqueta), o que quebra o pós-venda da Velo.
  if (has("mercadoenvios")) {
    return {
      titulo: "Seu Mercado Envios ainda não está ativo",
      explicacao:
        "Seu anúncio foi publicado, mas o Mercado Livre deixou a entrega como “a combinar”. Assim a etiqueta não é gerada quando você vende.",
      passos: [
        "Acesse mercadolivre.com.br e entre na sua conta.",
        "Abra “Meus anúncios” e edite o anúncio que você acabou de publicar.",
        "Na parte de Entrega, escolha Mercado Envios e salve.",
        "Se a opção não aparecer, complete seu endereço em “Minha conta” e tente de novo.",
      ],
      url: "https://www.mercadolivre.com.br/anuncios/lista",
      botao: "Abrir meus anúncios no Mercado Livre",
    };
  }

  if (has("address", "endereco")) {
    return {
      titulo: "Falta o endereço de cadastro",
      explicacao:
        "O Mercado Livre exige um endereço completo no seu cadastro para liberar a publicação de anúncios. Ter o e-mail verificado não é suficiente.",
      passos: [
        "Acesse mercadolivre.com.br e entre na sua conta.",
        "Clique no seu nome no canto superior direito e vá em “Minha conta”.",
        "Abra “Dados pessoais” e depois “Endereços”.",
        "Cadastre o endereço completo: CEP, rua, número e complemento.",
        "Volte aqui e publique o produto novamente.",
      ],
      url: ML_CONTA_URL,
      botao: "Preencher endereço no Mercado Livre",
    };
  }

  if (has("phone", "telefone")) {
    return {
      titulo: "Falta confirmar seu telefone",
      explicacao:
        "O Mercado Livre exige um telefone confirmado no cadastro para liberar a publicação de anúncios.",
      passos: [
        "Acesse mercadolivre.com.br e entre na sua conta.",
        "Clique no seu nome no canto superior direito e vá em “Minha conta”.",
        "Abra “Dados pessoais” e confirme seu número de telefone.",
        "Digite o código enviado por SMS.",
        "Volte aqui e publique o produto novamente.",
      ],
      url: ML_CONTA_URL,
      botao: "Confirmar telefone no Mercado Livre",
    };
  }

  // "restrictions_coliving" é a trava de convivência/reputação do Mercado Livre:
  // a conta aparece como liberada em /users/me, mas o POST /items é recusado.
  // Não adianta mandar o usuário preencher endereço — é revisão da conta lá.
  // "unable_to_list" vem junto de qualquer bloqueio, então não identifica nada.
  if (has("coliving", "convivencia")) {
    return {
      titulo: "Sua conta do Mercado Livre está com restrição para anunciar",
      explicacao:
        "O Mercado Livre bloqueou a criação de novos anúncios nesta conta normalmente porque encontrou outra conta ligada a ela (mesmo CPF, endereço, telefone ou aparelho). Só o Mercado Livre pode liberar.",
      passos: [
        "Acesse mercadolivre.com.br e entre na sua conta.",
        "Abra a Ajuda e procure por restrições da sua conta.",
        "Peça a revisão e diga se você tem ou já teve outra conta.",
        "Assim que o bloqueio for liberado, volte aqui e publique novamente.",
      ],
      url: ML_VENDER_URL,
      botao: "Abrir o Mercado Livre",
    };
  }

  if (has("identity", "identification", "identidade", "kyc", "regulation", "regul", "document")) {
    return {
      titulo: "Documentos pendentes no Mercado Livre",
      explicacao:
        "O Mercado Livre ainda não liberou sua conta para vender: falta confirmar dados ou documentos. Ele não informa para a Velo qual é a pendência, mas mostra na sua conta.",
      passos: [
        "Acesse mercadolivre.com.br e entre na sua conta.",
        "Clique no seu nome no canto superior direito e vá em “Minha conta”.",
        "Abra “Dados pessoais” e envie o que estiver marcado como pendente.",
        "Não achou nada? Comece um anúncio em “Vender”: o aviso do que falta aparece ali.",
        "Volte aqui e publique o produto novamente.",
      ],
      url: ML_CONTA_URL,
      botao: "Ver pendências no Mercado Livre",
    };
  }

  if (has("billing", "fiscal", "tax", "faturamento")) {
    return {
      titulo: "Faltam os dados de faturamento",
      explicacao:
        "O Mercado Livre exige os dados fiscais/de faturamento (CPF ou CNPJ e endereço de cobrança) para liberar a publicação de anúncios.",
      passos: [
        "Acesse mercadolivre.com.br e entre na sua conta.",
        "Clique no seu nome no canto superior direito e vá em “Minha conta”.",
        "Abra “Dados de faturamento” e informe CPF/CNPJ e endereço de cobrança.",
        "Volte aqui e publique o produto novamente.",
      ],
      url: ML_CONTA_URL,
      botao: "Preencher faturamento no Mercado Livre",
    };
  }

  return GENERICO;
}

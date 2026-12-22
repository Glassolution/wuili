/*
  O Catálogo é o início do painel no desktop (22/12/2026, pedido do dono).

  Regra: no desktop, /dashboard leva ao Catálogo. O chat do Tilo em /dashboard só
  aparece quando a pessoa pede (o "Novo chat" do menu manda a marca abaixo no
  `state` da navegação) ou quando trouxe uma ideia escrita na landing.

  Primeira versão (marca "primeira entrada na aba") falhava na entrada real: a
  volta do login trazia parâmetros na URL e o desvio era pulado. Agora vale para
  toda chegada em /dashboard, com os parâmetros e o hash repassados ao Catálogo.

  O /dashboard continua sendo a rota do chat porque é o retorno liberado no OAuth
  do Google; por isso o desvio fica em DashboardHomeRoute, e não nas rotas.
*/
export const ESTADO_NOVO_CHAT = { novoChat: true } as const;

export const veioPeloNovoChat = (state: unknown) =>
  typeof state === "object" && state !== null && (state as { novoChat?: unknown }).novoChat === true;

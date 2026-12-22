/*
  O Catálogo é o novo início do painel no desktop (22/12/2026, pedido do dono).
  Quem abre o painel caindo em /dashboard vai para /dashboard/catalogo uma vez;
  dali em diante "Novo chat" (/dashboard) abre o chat do Tilo normalmente.

  O /dashboard continua sendo a rota do chat porque é o retorno liberado no OAuth
  do Google e o destino do Tilo ao fechar a conversa. Por isso o desvio é feito
  aqui, na primeira entrada, e não trocando as rotas.

  A marca vive na memória da aba: recarregar a página conta como entrar de novo.
*/
let painelJaAberto = false;

export const painelJaFoiAberto = () => painelJaAberto;

export const marcarPainelAberto = () => {
  painelJaAberto = true;
};

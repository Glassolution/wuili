/*
  Depoimento em áudio da etapa de conversa do /vender (01/12/2026, pedido do dono).

  Tem que ser a voz de uma cliente REAL da Velo, contando a experiência dela com
  as próprias palavras, e com autorização por escrito para usar voz, nome e foto
  no funil e nos anúncios. Roteiro-guia: `velo/05 Funcionalidades/Landing e cadastro.md`.

  Para ligar: coloque o arquivo em `public/vender/` (ex.: depoimento.mp3, até 30 s)
  e preencha `endereco` e `nome` abaixo; `foto` (quadrada, em `public/vender/`) é opcional.
  Enquanto `endereco` estiver vazio, o áudio e as frases sobre ele não aparecem
  em produção (no `npm run dev` aparece um balão de exemplo, sem som).
*/
// Rafaela, cliente real da Velo (confirmado pelo dono em 01/12/2026). Áudio tirado
// da gravação que o dono mandou: 15 s, AAC mono 64 kbps, volume normalizado.
export const DEPOIMENTO_EM_AUDIO = {
  endereco: "/vender/depoimento-rafaela.m4a",
  nome: "Rafaela",
  foto: "/vender/rafaela.jpg",
};

export const temDepoimentoEmAudio = () => Boolean(DEPOIMENTO_EM_AUDIO.endereco && DEPOIMENTO_EM_AUDIO.nome);

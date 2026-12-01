// A introdução do dashboard roda uma vez por sessão do app, não uma vez por usuário:
// o estado vive só em memória, então recarregar/reabrir o site rearma a animação.
// Sair da conta também rearma (ver AuthContext), para que o próximo login volte a exibi-la.
let introPlayedForUserId: string | null = null;

export const hasPlayedDashboardIntro = (userId: string) => introPlayedForUserId === userId;

export const markDashboardIntroAsPlayed = (userId: string) => {
  introPlayedForUserId = userId;
};

/**
 * Entrada do dashboard logo depois do onboarding, em segundos contados do clique
 * em "Concluir". O modal começa a sair e a home entra logo em seguida, com a
 * sidebar e a faixa do plano acompanhando o conteúdo em uma sequência curta.
 */
export const ENTRADA_POS_ONBOARDING = {
  modalExit: 0.6,
  homeStart: 0.12,
  sidebar: 0.08,
  banner: 0.16,
  duration: 0.48,
  /** Depois disso a coreografia terminou e o layout volta ao estado normal. */
  total: 0.9,
};

export const resetDashboardIntro = () => {
  introPlayedForUserId = null;
};

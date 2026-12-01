export type AbaDasConfiguracoes =
  | "Perfil"
  | "Minhas Lojas"
  | "Integrações"
  | "Plano"
  | "Uso"
  | "Notificações"
  | "Segurança"
  | "Suporte";

export const ABAS_DAS_CONFIGURACOES: { id: AbaDasConfiguracoes; subtitulo: string }[] = [
  { id: "Perfil", subtitulo: "Seus dados de contato e como você aparece na Velo." },
  { id: "Minhas Lojas", subtitulo: "Lojas completas e páginas de venda criadas pela sua conta." },
  { id: "Integrações", subtitulo: "Conecte suas plataformas de venda e recebimento." },
  { id: "Plano", subtitulo: "Compare os planos da Velo e escolha o nível da sua operação." },
  { id: "Uso", subtitulo: "Acompanhe o consumo dos recursos da Velo e veja quando as cotas reiniciam." },
  { id: "Notificações", subtitulo: "Escolha por onde e sobre o que a Velo avisa você." },
  { id: "Segurança", subtitulo: "Senha, acesso e exclusão da conta." },
  { id: "Suporte", subtitulo: "Abra um atendimento e acompanhe as respostas do time da Velo." },
];

/* Grupos da coluna da esquerda do modal de Configurações (mesma divisão da
   antiga página: "Conta" e "Configurações"). */
export const GRUPOS_DAS_CONFIGURACOES: { titulo: string; abas: AbaDasConfiguracoes[] }[] = [
  { titulo: "Conta", abas: ["Perfil", "Notificações", "Plano", "Uso", "Suporte"] },
  { titulo: "Configurações", abas: ["Minhas Lojas", "Integrações", "Segurança"] },
];

export const ROTA_DAS_CONFIGURACOES = "/dashboard/configuracoes";
export const ROTA_DO_USO = `${ROTA_DAS_CONFIGURACOES}?tab=Uso`;

export const ehAbaDasConfiguracoes = (valor: string | null): valor is AbaDasConfiguracoes =>
  ABAS_DAS_CONFIGURACOES.some((aba) => aba.id === valor);

export const abaAtualDasConfiguracoes = (valor: string | null): AbaDasConfiguracoes =>
  ehAbaDasConfiguracoes(valor) ? valor : "Perfil";

/* Só a página principal das Configurações abre como modal; a Central da
   Assinatura (`/dashboard/configuracoes/central-da-assinatura`) segue página. */
export const ehRotaDoModalDasConfiguracoes = (pathname: string) =>
  /^\/dashboard\/configuracoes\/?$/i.test(pathname);

/**
 * Bloco <contexto_do_lojista> montado a cada mensagem (Parte A4 do prompt mestre).
 *
 * Texto simples com dados reais. Campo cuja consulta falhou vira
 * "indisponível agora". Nada de segredo, cost_price ou dado de outra pessoa.
 */
import { descreverPlano, nomeDoPlano } from "../../_shared/atlas-planos.ts";
import {
  lerPlanoEUso,
  lerResumoAnuncios,
  lerResumoPedidos,
  lerStatusMl,
  type Db,
} from "./dados.ts";

export type PerfilBasico = {
  nome: string | null;
  experiencia: "iniciante" | "experiente" | "desconhecida";
  nichoConhecido: string | null;
};

const INDISPONIVEL = "indisponível agora";

const agoraEmBrasilia = () =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

const texto = (v: unknown) => {
  if (Array.isArray(v)) return v.map(String).filter(Boolean).join(", ");
  const s = String(v ?? "").trim();
  return s;
};

export const montarContextoDoLojista = async (opcoes: {
  db: Db;
  userId: string;
  perfil: PerfilBasico;
  memoria: string;
  rota?: string | null;
  nomeDaTela?: string | null;
  mensagensRestantesHoje: number | null;
}): Promise<string> => {
  const { db, userId, perfil } = opcoes;

  const [cadastro, plano, ml, anuncios, pedidos] = await Promise.all([
    db
      ? db.from("profiles")
        .select("experiencia,objetivo,nicho,onboarding_niche,categorias,disponibilidade_semanal,loja_nome")
        .eq("user_id", userId).maybeSingle()
        .then((r: { data: Record<string, unknown> | null; error: unknown }) => (r.error ? null : r.data ?? {}))
        .catch(() => null)
      : null,
    db ? lerPlanoEUso(db, userId) : null,
    db ? lerStatusMl(db, userId) : null,
    db ? lerResumoAnuncios(db, userId).catch(() => null) : null,
    db ? lerResumoPedidos(db, userId).catch(() => null) : null,
  ]);

  const linhas: string[] = [];
  linhas.push(`Primeiro nome: ${perfil.nome ?? "não informado (fale você)"}`);
  linhas.push(`Experiência com vendas: ${perfil.experiencia === "experiente" ? "já vende" : perfil.experiencia === "iniciante" ? "nunca vendeu" : "não informada"}`);

  if (cadastro === null) {
    linhas.push(`Cadastro: ${INDISPONIVEL}`);
  } else {
    const campos: Array<[string, unknown]> = [
      ["Objetivo", cadastro.objetivo],
      ["Nicho no cadastro", cadastro.nicho || cadastro.onboarding_niche],
      ["Categorias de interesse", cadastro.categorias],
      ["Tempo por semana", cadastro.disponibilidade_semanal],
      ["Nome da loja", cadastro.loja_nome],
      ["Experiência escrita no cadastro", cadastro.experiencia],
    ];
    for (const [rotulo, valor] of campos) {
      const t = texto(valor);
      if (t) linhas.push(`${rotulo}: ${t.slice(0, 200)}`);
    }
  }
  if (perfil.nichoConhecido) linhas.push(`Nicho já conhecido: ${perfil.nichoConhecido}`);

  if (!plano) {
    linhas.push(`Plano: ${INDISPONIVEL}`);
  } else {
    linhas.push(`Plano atual: ${nomeDoPlano(plano.plano)}. ${descreverPlano(plano.plano)}`);
    if (plano.plano === "gratis") {
      linhas.push(
        plano.publicacoesNaVida === null
          ? `Publicação incluída: ${INDISPONIVEL}`
          : plano.publicacoesNaVida > 0
            ? "Publicação incluída: já foi usada. Para publicar mais, precisa de um plano."
            : "Publicação incluída: ainda não usada, a pessoa pode publicar 1 anúncio agora.",
      );
    } else {
      const teto = plano.limites.mlPublicationsPerMonth;
      linhas.push(
        plano.publicacoesNoMes === null
          ? `Publicações neste mês: ${INDISPONIVEL}`
          : `Publicações neste mês: ${plano.publicacoesNoMes}${teto === null ? " (sem limite)" : ` de ${teto}`}`,
      );
    }
  }
  linhas.push(`Imagens com IA usadas neste mês: ${plano?.imagensNoMes ?? INDISPONIVEL}; vídeos usados neste mês: ${INDISPONIVEL}`);
  linhas.push(`Rascunhos: ${INDISPONIVEL} (não há registro central dos rascunhos)`);
  if (opcoes.mensagensRestantesHoje !== null) linhas.push(`Mensagens do Tilo que ainda restam hoje: ${opcoes.mensagensRestantesHoje}`);

  if (!ml) {
    linhas.push(`Mercado Livre: ${INDISPONIVEL}`);
  } else if (!ml.conectado) {
    linhas.push("Mercado Livre: não conectado");
  } else {
    linhas.push(
      `Mercado Livre: conectado${ml.apelido ? ` como ${ml.apelido}` : ""}; ${ml.precisaReconectar ? "a autorização expirou e precisa reconectar" : ml.tokenValido ? "autorização válida" : "autorização precisa ser renovada"}` +
        (ml.pendencias.length ? `; pendências da conta: ${ml.pendencias.join(", ")}` : ""),
    );
  }

  linhas.push(
    anuncios
      ? `Anúncios: ${anuncios.ativos} ativos, ${anuncios.pausados} pausados (${anuncios.pausadosPelaVelo} pela Velo por falta de estoque), ${anuncios.emRevisao} em revisão no Mercado Livre`
      : `Anúncios: ${INDISPONIVEL}`,
  );
  linhas.push(
    pedidos
      ? `Pedidos: ${pedidos.ultimos30Dias} nos últimos 30 dias; ${pedidos.paraPagarFornecedor} aguardando encaminhamento ao fornecedor; ${pedidos.semEtiqueta ?? INDISPONIVEL} sem etiqueta`
      : `Pedidos: ${INDISPONIVEL}`,
  );

  linhas.push(`Agora em Brasília: ${agoraEmBrasilia()}`);
  if (opcoes.rota || opcoes.nomeDaTela) linhas.push(`Tela aberta no app: ${opcoes.nomeDaTela ?? ""} ${opcoes.rota ? `(${opcoes.rota})` : ""}`.trim());
  linhas.push(`Memória do Tilo sobre a pessoa:\n${opcoes.memoria || "(vazia)"}`);

  return `<contexto_do_lojista>\n${linhas.join("\n")}\n</contexto_do_lojista>`;
};

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowsClockwise, DownloadSimple, MagnifyingGlass } from "@phosphor-icons/react";
import { AtAvatar } from "@/components/admin/AdminAtelier";
import { supabase } from "@/integrations/supabase/client";
import { RasAviso, RasCabeca, RasCorpo, RasLinhasCarregando, RasNome, RasNumeros, RasSelect } from "./RasUi";
import { int } from "@/lib/adminRastreioAcessos";

/*
  Suporte: quem pagou e ainda não publicou, com o motivo provável, há quanto
  tempo está parado e o contato. As RPCs só respondem para administradores.
*/

type Linha = {
  user_id: string;
  nome: string | null;
  email: string | null;
  whatsapp: string | null;
  plano: string | null;
  pago_em: string;
  dias_parado: number;
  categoria: string;
  detalhe: string | null;
};
type Resumo = { categoria: string; pessoas: number; mediana_dias: number | null };

/** `curto` é o nome que cabe no cartão do topo. */
const MOTIVOS: Record<string, { rotulo: string; curto?: string; cor: string; acao: string }> = {
  conexao_expirada: { rotulo: "Conexão expirada", cor: "#ef4444", acao: "Pedir para reconectar o Mercado Livre." },
  erro_ao_publicar: { rotulo: "Erro ao publicar", cor: "#f97316", acao: "Ver o erro e ajudar a corrigir o anúncio." },
  ml_nao_conectado: { rotulo: "Mercado Livre não conectado", curto: "ML não ligado", cor: "#eab308", acao: "Ajudar a conectar a conta do Mercado Livre." },
  sem_perfil_vendedor: { rotulo: "Sem perfil de vendedor", curto: "Sem perfil", cor: "#a855f7", acao: "Orientar a completar o cadastro de vendedor no Mercado Livre." },
  apto_nunca_tentou: { rotulo: "Apto, nunca tentou", curto: "Nunca tentou", cor: "#3b82f6", acao: "Mostrar como publicar o primeiro produto." },
  desconhecido: { rotulo: "Motivo desconhecido", curto: "Desconhecido", cor: "#8b8b93", acao: "Entrar em contato para entender o que travou." },
};
const ORDEM = Object.keys(MOTIVOS);
const motivo = (categoria: string) => MOTIVOS[categoria] ?? { ...MOTIVOS.desconhecido, curto: undefined, rotulo: categoria };

type Dias = "7" | "30" | "90";
const PERIODOS: Array<{ value: Dias; label: string }> = [
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
];

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
const diasTexto = (n: number) => (Math.round(n) === 1 ? "1 dia" : `${int(n)} dias`);
/** Parado a partir daqui aparece em vermelho e entra no número do topo. */
const DIAS_DE_ALERTA = 7;
const PLANOS: Record<string, string> = { base: "Velo Base", pro: "Velo Pro", vitalicio: "Vitalício" };

/** Link do WhatsApp: números brasileiros sem DDI ganham o 55. */
const linkWhatsapp = (numero: string) => {
  const digitos = numero.replace(/\D/g, "");
  if (digitos.length < 10) return null;
  return `https://wa.me/${digitos.length <= 11 ? `55${digitos}` : digitos}`;
};

const PagouTab = () => {
  const queryClient = useQueryClient();
  const [dias, setDias] = useState<Dias>("30");
  const [filtro, setFiltro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [verificando, setVerificando] = useState(false);
  const [aviso, setAviso] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const days = Number(dias);

  const dados = useQuery({
    queryKey: ["admin-pagou-sem-publicar", days],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs ainda não estão nos tipos gerados
      const client = supabase as any;
      const [l, r] = await Promise.all([
        client.rpc("rpc_admin_paid_not_published", { p_days: days }),
        client.rpc("rpc_admin_paid_not_published_summary", { p_days: days }),
      ]);
      if (l.error) throw l.error;
      if (r.error) throw r.error;
      return { linhas: (l.data ?? []) as Linha[], resumo: (r.data ?? []) as Resumo[] };
    },
    staleTime: 60_000,
  });

  const categorias = useMemo(
    () =>
      (dados.data?.resumo ?? [])
        .slice()
        .sort((a, b) => (ORDEM.indexOf(a.categoria) + 1 || 99) - (ORDEM.indexOf(b.categoria) + 1 || 99)),
    [dados.data],
  );
  const total = categorias.reduce((acc, r) => acc + Number(r.pessoas), 0);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (dados.data?.linhas ?? [])
      .filter((l) => !filtro || l.categoria === filtro)
      .filter((l) => !termo || [l.nome, l.email, l.whatsapp].some((v) => (v ?? "").toLowerCase().includes(termo)))
      .sort((a, b) => b.dias_parado - a.dias_parado);
  }, [dados.data, filtro, busca]);

  const verificarAgora = async () => {
    setVerificando(true);
    setAviso(null);
    const { data, error } = await supabase.functions.invoke("ml-seller-readiness-refresh");
    setVerificando(false);
    if (error) {
      setAviso({ tone: "error", text: "Não foi possível verificar agora. Tente de novo em alguns minutos." });
      return;
    }
    const d = (data ?? {}) as { verificados?: number; aptos?: number; bloqueados?: number; semResposta?: number };
    setAviso({
      tone: "info",
      text: `Verificamos ${d.verificados ?? 0} contas no Mercado Livre: ${d.aptos ?? 0} podem anunciar, ${d.bloqueados ?? 0} bloqueadas e ${d.semResposta ?? 0} sem resposta.`,
    });
    void queryClient.invalidateQueries({ queryKey: ["admin-pagou-sem-publicar"] });
  };

  const exportar = () => {
    const cab = ["nome", "email", "whatsapp", "plano", "pago_em", "dias_parado", "motivo", "detalhe"];
    const corpo = visiveis.map((l) =>
      [l.nome ?? "", l.email ?? "", l.whatsapp ?? "", l.plano ?? "", l.pago_em, String(l.dias_parado), motivo(l.categoria).rotulo, l.detalhe ?? ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[cab.join(","), ...corpo].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pagou-sem-publicar-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resumoAtual = categorias.find((r) => r.categoria === filtro);
  const linhas = dados.data?.linhas ?? [];
  const alerta = linhas.filter((l) => Math.round(l.dias_parado) >= DIAS_DE_ALERTA).length;
  const maisComuns = categorias.slice().sort((a, b) => Number(b.pessoas) - Number(a.pessoas)).slice(0, 2);
  const parteDe = (n: number, base: number) => (base ? { fatia: `${Math.round((n / base) * 100)}%`, parte: n / base } : { parte: 0 });
  const semDados = dados.isError && !dados.data;

  return (
    <>
      <RasCabeca titulo="Pagaram e ainda não publicaram" apoio="O motivo provável, há quanto tempo e como falar com cada pessoa">
        <RasSelect<Dias> periodo rotulo="Período" valor={dias} opcoes={PERIODOS} onChange={setDias} />
      </RasCabeca>

      <RasNumeros
        carregando={dados.isLoading}
        itens={[
          { rotulo: total === 1 ? "Pessoa" : "Pessoas", valor: semDados ? "—" : int(total), parte: total ? 1 : 0 },
          {
            rotulo: `Há ${DIAS_DE_ALERTA}+ dias`,
            valor: semDados ? "—" : int(alerta),
            ...parteDe(alerta, linhas.length),
            info: `Pessoas paradas há ${DIAS_DE_ALERTA} dias ou mais. Na lista, aparecem em vermelho.`,
          },
          ...maisComuns.map((r) => ({
            rotulo: motivo(r.categoria).curto ?? motivo(r.categoria).rotulo,
            valor: int(Number(r.pessoas)),
            ...parteDe(Number(r.pessoas), total),
          })),
        ]}
      />

      <RasCorpo>
        <div className="ras-linha">
          <label className="ras-busca">
            <MagnifyingGlass aria-hidden="true" weight="bold" />
            <span className="sr-only">Buscar por nome, e-mail ou WhatsApp</span>
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, e-mail ou WhatsApp" />
          </label>
          <RasSelect
            rotulo="Motivo"
            valor={filtro ?? ""}
            onChange={(v) => setFiltro(v || null)}
            opcoes={[
              { value: "", label: `Todos (${int(total)})` },
              ...categorias.map((r) => ({ value: r.categoria, label: `${motivo(r.categoria).rotulo} (${int(Number(r.pessoas))})` })),
              // o motivo escolhido pode não existir no novo período
              ...(filtro && !resumoAtual ? [{ value: filtro, label: `${motivo(filtro).rotulo} (0)` }] : []),
            ]}
          />
          <div className="ras-linha-fim">
            <button
              type="button"
              className="ras-botao"
              onClick={() => void verificarAgora()}
              disabled={verificando}
              title="Consulta no Mercado Livre se cada pessoa já pode anunciar, usando a conexão que ela autorizou."
            >
              <ArrowsClockwise aria-hidden="true" weight="bold" className={verificando ? "animate-spin" : ""} />
              {verificando ? "Verificando…" : "Verificar contas"}
            </button>
            <button type="button" className="ras-botao" onClick={exportar} disabled={!visiveis.length} title="Baixar lista em CSV">
              <DownloadSimple aria-hidden="true" weight="bold" />
              Baixar CSV
            </button>
          </div>
        </div>

        {aviso ? <RasAviso erro={aviso.tone === "error"}>{aviso.text}</RasAviso> : null}
        {dados.isError ? (
          <RasAviso erro onRetry={() => void dados.refetch()}>
            Não foi possível carregar a lista.
          </RasAviso>
        ) : null}
        {filtro ? (
          <p className="ras-dizer">
            <b>O que fazer:</b> {motivo(filtro).acao}
            {resumoAtual?.mediana_dias != null ? ` Parados há ${diasTexto(Number(resumoAtual.mediana_dias))}, em geral.` : ""}
          </p>
        ) : null}

        <div className="ras-tabela-caixa">
          <table className="ras-tabela" data-empilha>
            <thead>
              <tr>
                <th scope="col" className="ras-col-pessoa">Pessoa</th>
                <th scope="col">Motivo</th>
                <th scope="col">WhatsApp</th>
                <th scope="col">Plano</th>
                <th scope="col">Pagou em</th>
                <th scope="col" className="num">
                  Parado há
                </th>
              </tr>
            </thead>
            <tbody>
              {dados.isLoading ? (
                <RasLinhasCarregando colunas={6} />
              ) : visiveis.length ? (
                visiveis.map((l) => {
                  const wa = l.whatsapp ? linkWhatsapp(l.whatsapp) : null;
                  const parado = Math.round(l.dias_parado);
                  const m = motivo(l.categoria);
                  return (
                    <tr key={l.user_id}>
                      <td>
                        <span className="ras-pessoa">
                          <AtAvatar name={l.nome || l.email || "?"} />
                          <RasNome nome={l.nome || "Sem nome"} sub={l.email || "sem e-mail"} />
                        </span>
                      </td>
                      <td data-rotulo="Motivo">
                        <span className="ras-motivo" title={l.detalhe ?? undefined}>
                          <i className="ras-ponto" style={{ background: m.cor }} aria-hidden="true" />
                          <RasNome nome={m.rotulo} sub={l.detalhe} />
                        </span>
                      </td>
                      <td data-rotulo="WhatsApp">
                        {wa ? (
                          <a href={wa} target="_blank" rel="noreferrer" title="Abrir conversa no WhatsApp">
                            {l.whatsapp}
                          </a>
                        ) : (
                          l.whatsapp || "—"
                        )}
                      </td>
                      <td data-rotulo="Plano">{l.plano ? (PLANOS[l.plano] ?? l.plano) : "—"}</td>
                      <td data-rotulo="Pagou em">{dataCurta(l.pago_em)}</td>
                      <td data-rotulo="Parado há" className="num" data-alerta={parado >= DIAS_DE_ALERTA || undefined}>
                        {diasTexto(parado)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="ras-vazio">
                    {semDados
                      ? "A lista não carregou."
                      : busca.trim()
                        ? "Ninguém encontrado com essa busca."
                        : total === 0
                          ? "Ninguém pagou e ficou sem publicar neste período."
                          : "Nenhuma pessoa com esse motivo."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </RasCorpo>
    </>
  );
};

export default PagouTab;

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { ArrowDownToLine, CreditCard, RefreshCw } from "lucide-react";
import { AtAvatar, AtSegmented, AtShimmer } from "@/components/admin/AdminAtelier";
import { supabase } from "@/integrations/supabase/client";
import { TrkCard, TrkMessage, TrkToolbar } from "./RastreioUi";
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

const MOTIVOS: Record<string, { rotulo: string; cor: string; acao: string }> = {
  conexao_expirada: { rotulo: "Conexão expirada", cor: "#ef4444", acao: "Pedir para reconectar o Mercado Livre." },
  erro_ao_publicar: { rotulo: "Erro ao publicar", cor: "#f97316", acao: "Ver o erro e ajudar a corrigir o anúncio." },
  ml_nao_conectado: { rotulo: "Mercado Livre não conectado", cor: "#eab308", acao: "Ajudar a conectar a conta do Mercado Livre." },
  sem_perfil_vendedor: { rotulo: "Sem perfil de vendedor", cor: "#a855f7", acao: "Orientar a completar o cadastro de vendedor no Mercado Livre." },
  apto_nunca_tentou: { rotulo: "Apto, nunca tentou", cor: "#3b82f6", acao: "Mostrar como publicar o primeiro produto." },
  desconhecido: { rotulo: "Motivo desconhecido", cor: "#8b8b93", acao: "Entrar em contato para entender o que travou." },
};
const ORDEM = Object.keys(MOTIVOS);
const motivo = (categoria: string) => MOTIVOS[categoria] ?? { ...MOTIVOS.desconhecido, rotulo: categoria };

type Dias = "7" | "30" | "90";
const PERIODOS: Array<{ value: Dias; label: string }> = [
  { value: "7", label: "7 dias" },
  { value: "30", label: "30 dias" },
  { value: "90", label: "90 dias" },
];

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
const diasTexto = (n: number) => (Math.round(n) === 1 ? "1 dia" : `${int(n)} dias`);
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

  const filtroAtual = filtro ? motivo(filtro) : null;

  return (
    <>
      <TrkToolbar
        icon={CreditCard}
        value={int(total)}
        label={`${total === 1 ? "pessoa pagou" : "pessoas pagaram"} nos últimos ${days} dias e ainda não publicou`}
        loading={dados.isLoading}
      >
        <AtSegmented<Dias> label="Período" value={dias} onChange={setDias} options={PERIODOS} />
        <button
          type="button"
          className="trk-button"
          onClick={() => void verificarAgora()}
          disabled={verificando}
          title="Consulta no Mercado Livre se cada pessoa já pode anunciar, usando a conexão que ela autorizou."
        >
          <RefreshCw aria-hidden="true" className={verificando ? "animate-spin" : ""} />
          {verificando ? "Verificando…" : "Verificar contas"}
        </button>
      </TrkToolbar>

      <div className="trk-stack">
        {aviso ? <TrkMessage tone={aviso.tone}>{aviso.text}</TrkMessage> : null}
        {dados.isError ? (
          <TrkMessage tone="error" onRetry={() => void dados.refetch()}>
            Não foi possível carregar a lista.
          </TrkMessage>
        ) : null}

        {categorias.length ? (
          <div>
            <div className="trk-chips" role="group" aria-label="Filtrar por motivo">
              <button type="button" className="trk-chip" aria-pressed={!filtro} onClick={() => setFiltro(null)}>
                Todos <b>{int(total)}</b>
              </button>
              {categorias.map((r) => {
                const m = motivo(r.categoria);
                const ativo = filtro === r.categoria;
                return (
                  <button
                    key={r.categoria}
                    type="button"
                    className="trk-chip"
                    aria-pressed={ativo}
                    style={{ ["--trk-chip-color" as string]: m.cor }}
                    onClick={() => setFiltro(ativo ? null : r.categoria)}
                    title={r.mediana_dias != null ? `Parados há ${diasTexto(Number(r.mediana_dias))}, em geral` : undefined}
                  >
                    <span className="trk-dot" style={{ background: m.cor }} aria-hidden="true" />
                    {m.rotulo}
                    <b>{int(Number(r.pessoas))}</b>
                  </button>
                );
              })}
            </div>
            {filtroAtual ? (
              <p className="mt-3 text-[13px] text-[color:var(--at-text-3)]">
                <span className="font-medium text-[color:var(--at-text)]">O que fazer:</span> {filtroAtual.acao}
              </p>
            ) : null}
          </div>
        ) : null}

        <TrkCard
          title={
            <>
              {dados.isLoading ? "Pessoas" : `${int(visiveis.length)} ${visiveis.length === 1 ? "pessoa" : "pessoas"}`}
              <span className="text-[13px] font-normal text-[color:var(--at-text-3)]">parado há mais tempo primeiro</span>
            </>
          }
          aside={
            <div className="flex flex-wrap items-center gap-2">
              <label className="at-table-search !h-9 !min-w-[220px]">
                <MagnifyingGlassIcon aria-hidden="true" />
                <span className="sr-only">Buscar por nome, e-mail ou WhatsApp</span>
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, e-mail…" />
              </label>
              <button type="button" onClick={exportar} disabled={!visiveis.length} className="at-icon-btn !h-9 !w-9" aria-label="Baixar lista em CSV" title="Baixar lista em CSV">
                <ArrowDownToLine aria-hidden="true" strokeWidth={1.8} />
              </button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="trk-table min-w-[820px]">
              <thead>
                <tr>
                  <th>Pessoa</th>
                  <th>WhatsApp</th>
                  <th>Plano</th>
                  <th>Pagou em</th>
                  <th className="num">Parado há</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {dados.isLoading ? (
                  Array.from({ length: 5 }, (_, i) => (
                    <tr key={i}>
                      <td colSpan={6}>
                        <AtShimmer className="h-6 w-full" />
                      </td>
                    </tr>
                  ))
                ) : visiveis.length ? (
                  visiveis.map((l) => {
                    const wa = l.whatsapp ? linkWhatsapp(l.whatsapp) : null;
                    const parado = Math.round(l.dias_parado);
                    const m = motivo(l.categoria);
                    return (
                      <tr key={l.user_id}>
                        <td className="max-w-[280px]">
                          <div className="flex items-center gap-3">
                            <AtAvatar name={l.nome || l.email || "?"} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[color:var(--at-text)]">{l.nome || "Sem nome"}</p>
                              <p className="truncate text-[12.5px] text-[color:var(--at-text-3)]">{l.email || "sem e-mail"}</p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap">
                          {l.whatsapp ? (
                            wa ? (
                              <a href={wa} target="_blank" rel="noreferrer" className="trk-link" title="Abrir conversa no WhatsApp">
                                {l.whatsapp}
                              </a>
                            ) : (
                              l.whatsapp
                            )
                          ) : (
                            <span className="text-[color:var(--at-text-4)]">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap">{l.plano ? (PLANOS[l.plano] ?? l.plano) : "—"}</td>
                        <td className="whitespace-nowrap tabular-nums">{dataCurta(l.pago_em)}</td>
                        <td className="num whitespace-nowrap">
                          <span className={parado >= 7 ? "font-medium text-[color:var(--at-bad)]" : ""}>{diasTexto(parado)}</span>
                        </td>
                        <td>
                          <span className="trk-pill" style={{ color: m.cor, background: `color-mix(in srgb, ${m.cor} 14%, transparent)` }}>
                            <span className="trk-dot" style={{ background: m.cor }} aria-hidden="true" />
                            {m.rotulo}
                          </span>
                          {l.detalhe ? (
                            <p className="mt-1 max-w-[300px] truncate text-[12px] text-[color:var(--at-text-4)]" title={l.detalhe}>
                              {l.detalhe}
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="trk-empty">
                      {busca.trim()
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
        </TrkCard>
        <p className="px-1 text-[12px] text-[color:var(--at-text-4)]">Em vermelho, quem está parado há 7 dias ou mais. Uso interno do suporte.</p>
      </div>
    </>
  );
};

export default PagouTab;

// Carteira do vendedor (Saldo Velo) no topo de Pedidos:
//  • disponível (usa e saca), a entrar (a C7 ainda vai creditar) e reservado (pedidos
//    pagos esperando o envio), cada um com um texto miúdo explicando; histórico;
//  • "Colocar dinheiro": PIX de recarga dentro da Velo (mínimo R$ 10);
//  • "Pagar automaticamente" (padrão desligado): ligado, a Velo paga sozinha com o
//    saldo as vendas com etiqueta pronta e envio todo ligado à C7; sem saldo, o
//    pedido espera e o vendedor é avisado;
//  • "Pedir reembolso" (venda cancelada/reembolsada no ML, até 48 h);
//  • "Sacar": saque semanal (pedido até quinta é pago na sexta), com a data prevista.
// Só aparece com a compra pela API liberada para o usuário (c7-compra "acesso").
// Em Pedidos fica só uma linha fina (saldo, a entrar/reservado, Colocar dinheiro e
// Ver carteira; pedido do dono, 22/12/2026). "Ver carteira" abre o painel lateral no
// desktop e a folha de baixo no celular, com tudo acima. Claro e escuro.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, ChevronRight, CircleAlert, Loader2, Plus, ReceiptText, Wallet } from "lucide-react";
import PixKeyModal from "@/components/dashboard/PixKeyModal";
import { veloToast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import ColocarDinheiroJanela from "./ColocarDinheiroJanela";
import { BotoesJanela, classeBotao, JanelaCarteira, type Variante } from "./JanelaCarteira";
import PedirReembolsoJanela from "./PedirReembolsoJanela";
import { type AcessoC7, CHAVE_ACESSO_C7, chamarC7, formatBRL, type LivroSaldo, ORIGENS_DO_CREDITO, TIPOS_DO_SALDO, useAcessoC7 } from "./compraC7";

const dataCurta = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

function Historico({ variante, onFechar }: { variante: Variante; onFechar: () => void }) {
  const [pagina, setPagina] = useState(0);
  const q = useQuery({
    queryKey: ["c7-saldo-livro", pagina],
    staleTime: 30_000,
    retry: false,
    queryFn: () => chamarC7<LivroSaldo>({ acao: "livro", pagina }),
  });
  const movimentos = q.data?.ok ? q.data.movimentos : [];
  const creditos = q.data?.ok ? q.data.creditos ?? [] : [];
  const total = q.data?.total ?? 0;
  const porPagina = q.data?.por_pagina ?? 30;
  return (
    <JanelaCarteira variante={variante} titulo="Histórico do Saldo Velo" onFechar={onFechar}>
      {q.isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[#A3A3A3]" size={20} /></div>
      ) : q.data && !q.data.ok ? (
        <p className="py-8 text-center text-[13px] text-[#737373]">{q.data.mensagem ?? "Não deu para abrir o histórico agora."}</p>
      ) : movimentos.length === 0 && creditos.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-[#737373]">Nenhuma movimentação ainda.</p>
      ) : (
        <>
        {pagina === 0 && creditos.length > 0 && (
          <div className="mt-3 rounded-xl bg-[#FFFBEB] px-3 py-1 dark:bg-[#422006]">
            <p className="pt-2 text-[12px] font-semibold text-[#92400E] dark:text-[#FDE68A]">A entrar · ficam disponíveis assim que forem confirmados</p>
            <ul className="divide-y divide-[#92400E]/10 dark:divide-white/10">
              {creditos.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] text-[#111111] dark:text-white">{ORIGENS_DO_CREDITO[k.origem] ?? "Crédito da C7"}</span>
                    <span className="block text-[12px] text-[#8E8E93]">
                      {dataCurta(k.created_at)}{k.status === "cancelado" ? ` · não creditado${k.cancelado_motivo ? `: ${k.cancelado_motivo}` : ""}` : " · aguardando confirmação"}
                    </span>
                  </span>
                  <span className={`shrink-0 text-[14px] font-semibold tabular-nums ${k.status === "cancelado" ? "text-[#A1A1AA] line-through" : "text-[#92400E] dark:text-[#FDE68A]"}`}>
                    {formatBRL(k.valor)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="mt-3 divide-y divide-black/[0.06] dark:divide-white/10">
          {movimentos.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="block truncate text-[14px] text-[#111111] dark:text-white">{TIPOS_DO_SALDO[m.tipo] ?? m.tipo}</span>
                <span className="block text-[12px] text-[#8E8E93]">{dataCurta(m.created_at)} · saldo {formatBRL(m.saldo_depois)}</span>
              </span>
              <span className={`shrink-0 text-[14px] font-semibold tabular-nums ${Number(m.valor) >= 0 ? "text-[#15803D] dark:text-[#86EFAC]" : "text-[#111111] dark:text-white"}`}>
                {Number(m.valor) >= 0 ? "+" : "−"}{formatBRL(Math.abs(Number(m.valor)))}
              </span>
            </li>
          ))}
        </ul>
        </>
      )}
      {total > porPagina && (
        <div className="mt-3 flex items-center justify-between text-[13px]">
          <button type="button" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)} className="h-9 rounded-lg px-3 font-semibold text-[#2563EB] disabled:text-[#C7C7CC]">Mais recentes</button>
          <span className="text-[#8E8E93]">{pagina + 1} de {Math.ceil(total / porPagina)}</span>
          <button type="button" disabled={(pagina + 1) * porPagina >= total} onClick={() => setPagina((p) => p + 1)} className="h-9 rounded-lg px-3 font-semibold text-[#2563EB] disabled:text-[#C7C7CC]">Mais antigas</button>
        </div>
      )}
    </JanelaCarteira>
  );
}

/** Últimos lançamentos no painel da carteira (1ª página do livro, 5 linhas). */
function UltimosLancamentos({ onVerTudo }: { onVerTudo: () => void }) {
  const q = useQuery({
    queryKey: ["c7-saldo-livro", 0],
    staleTime: 30_000,
    retry: false,
    queryFn: () => chamarC7<LivroSaldo>({ acao: "livro", pagina: 0 }),
  });
  const movimentos = q.data?.ok ? q.data.movimentos.slice(0, 5) : [];
  return (
    <div className="mt-5">
      <div className="flex items-center justify-between">
        <p className="text-[14px] font-semibold text-[#18181B] dark:text-white">Últimos lançamentos</p>
        <button type="button" onClick={onVerTudo} className="inline-flex items-center text-[13px] font-semibold text-[#2563EB] active:opacity-70 dark:text-[#60A5FA]">
          Ver tudo <ChevronRight size={14} strokeWidth={2} />
        </button>
      </div>
      {q.isLoading ? (
        <div className="flex justify-center py-6"><Loader2 className="animate-spin text-[#A3A3A3]" size={18} /></div>
      ) : movimentos.length === 0 ? (
        <p className="py-5 text-center text-[13px] text-[#8E8E93]">{q.data && !q.data.ok ? q.data.mensagem ?? "Não deu para abrir agora." : "Nenhuma movimentação ainda."}</p>
      ) : (
        <ul className="mt-1 divide-y divide-black/[0.06] dark:divide-white/10">
          {movimentos.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-[13px] text-[#111111] dark:text-white">{TIPOS_DO_SALDO[m.tipo] ?? m.tipo}</span>
                <span className="block text-[12px] text-[#8E8E93]">{dataCurta(m.created_at)}</span>
              </span>
              <span className={`shrink-0 text-[13px] font-semibold tabular-nums ${Number(m.valor) >= 0 ? "text-[#15803D] dark:text-[#86EFAC]" : "text-[#111111] dark:text-white"}`}>
                {Number(m.valor) >= 0 ? "+" : "−"}{formatBRL(Math.abs(Number(m.valor)))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Liga-desliga "Pagar automaticamente". */
function Interruptor({ ligado, ocupado, onMudar, rotulo }: { ligado: boolean; ocupado: boolean; onMudar: () => void; rotulo: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={ocupado}
      onClick={onMudar}
      className={`inline-flex h-[28px] w-[48px] shrink-0 items-center rounded-full p-[3px] transition-colors disabled:opacity-60 ${
        ligado ? "justify-end bg-[#2563EB]" : "justify-start bg-[#D4D4D8] dark:bg-white/20"
      }`}
    >
      <span className="block h-[22px] w-[22px] rounded-full bg-white shadow" />
    </button>
  );
}

export default function SaldoVeloCartao({ variante }: { variante: Variante }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const acesso = useAcessoC7(user?.id);
  const [janela, setJanela] = useState<null | "historico" | "devolucao" | "colocar" | "reembolso" | "automatico">(null);
  const [chavePix, setChavePix] = useState(false);
  const [pedindo, setPedindo] = useState(false);
  const [mudandoAuto, setMudandoAuto] = useState(false);
  const [carteira, setCarteira] = useState(false);

  const a = acesso.data;
  if (!a?.ativo) return null;
  const saldo = Number(a.saldo ?? 0);
  const aEntrar = Number(a.a_entrar?.valor ?? 0);
  const reservado = Number(a.reservado?.valor ?? 0);
  const devolucao = a.devolucao ?? null;
  // Saque (22/12/2026): pago à mão toda sexta; mínimo R$ 20; recarga só 7 dias depois;
  // chave Pix trocada há menos de 24 h bloqueia. Sacar fica disponível com saldo e sem saque aberto;
  // a janela explica quanto está liberado e quando libera o resto.
  const lib = a.saque_liberado ?? null;
  const liberado = Number(lib?.liberado ?? saldo);
  const minimoSaque = Number(lib?.minimo ?? 20);
  const chaveBloqueadaAte = lib?.chave_bloqueada_ate ?? null;
  const podeSacarAgora = !chaveBloqueadaAte && liberado >= minimoSaque;
  const podePedirDevolucao = saldo > 0 && !devolucao;
  const automatico = a.pagar_automatico === true;
  const espera = a.espera ?? null;
  const mobile = variante === "mobile";

  const recarregar = () => queryClient.invalidateQueries({ queryKey: [CHAVE_ACESSO_C7] });

  const mudarAutomatico = async (valor: boolean) => {
    setMudandoAuto(true);
    // Mostra na hora; se falhar, volta.
    queryClient.setQueriesData<AcessoC7>({ queryKey: [CHAVE_ACESSO_C7] }, (v) => (v ? { ...v, pagar_automatico: valor } : v));
    try {
      const r = await chamarC7<{ ok: boolean; pagar_automatico?: boolean; mensagem?: string }>({ acao: "preferencias", pagar_automatico: valor });
      if (!r.ok) throw new Error(r.mensagem ?? "Não deu para salvar agora.");
      veloToast.success(valor ? "Pagamento automático ligado." : "Pagamento automático desligado.");
      setJanela(null);
    } catch (e) {
      veloToast.error((e as Error).message);
    } finally {
      setMudandoAuto(false);
      void recarregar();
    }
  };

  const abrirDevolucao = () => {
    if (!a.tem_chave_pix) {
      setChavePix(true);
      return;
    }
    setJanela("devolucao");
  };

  const pedirDevolucao = async () => {
    setPedindo(true);
    try {
      const r = await chamarC7({ acao: "devolver_saldo" });
      if (r.motivo === "sem_chave_pix") {
        setJanela(null);
        setChavePix(true);
        veloToast.error(r.mensagem ?? "Cadastre sua chave Pix.");
      } else if (!r.ok) veloToast.error(r.mensagem ?? "Não deu para pedir agora.");
      else {
        setJanela(null);
        veloToast.success(r.mensagem ?? "Saque pedido. O PIX é pago na sexta-feira, na sua chave Pix.");
        void queryClient.invalidateQueries({ queryKey: ["c7-compra-lista"] });
        void queryClient.invalidateQueries({ queryKey: ["c7-saldo-livro"] });
      }
    } catch (e) {
      veloToast.error((e as Error).message);
    } finally {
      setPedindo(false);
      void recarregar();
    }
  };

  const textoFraco = "text-[#71717A] dark:text-[#A1A1AA]";

  const avisoEspera =
    automatico && espera && espera.quantidade > 0 ? (
      <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#FEF3C7] px-3 py-2.5 text-[13px] leading-snug text-[#92400E] dark:bg-[#78350F] dark:text-[#FDE68A]">
        <CircleAlert size={16} className="mt-0.5 shrink-0" />
        <span className="min-w-0 flex-1">
          {espera.quantidade === 1 ? "1 pedido espera" : `${espera.quantidade} pedidos esperam`} saldo para o pagamento automático.
          {espera.falta > 0 ? ` Faltam ${formatBRL(espera.falta)}.` : " O saldo já cobre: o pedido entra no próximo lote."}
        </span>
        {espera.falta > 0 && (
          <button type="button" onClick={() => setJanela("colocar")} className="shrink-0 font-semibold underline underline-offset-2">
            Colocar
          </button>
        )}
      </div>
    ) : null;

  // Textos miúdos de cada item (pedido do dono, 21/12/2026).
  const DICA_DISPONIVEL = "Dinheiro que você pode usar nos pedidos ou sacar.";
  const DICA_A_ENTRAR = "Valor esperando confirmação, como um pedido que a fornecedora cancelou. Pode levar alguns dias úteis. Reembolso de venda aprovado costuma cair direto no disponível.";
  const DICA_RESERVADO = "Separado para pedidos pagos que vão para a fornecedora no próximo envio.";
  const DICA_AUTOMATICO = "Ligado: quando a etiqueta sair, a Velo paga o pedido sozinha com o seu saldo. Sem saldo, o pedido espera e você é avisado.";
  const DICA_SACAR = "Os saques são pagos uma vez por semana, toda sexta-feira, na chave Pix cadastrada. Pedidos até quinta entram no pagamento da semana.";
  const DICA_MINIMO = `Valor mínimo de saque: ${formatBRL(minimoSaque)}. Depósitos e reembolsos de venda podem ser sacados depois de 7 dias; para pagar pedidos, valem na hora.`;
  const dataCurtaDia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const dataHoraCurta = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  const outrosItens: Array<{ rotulo: string; valor: number; dica: string; cor: string; onClick?: () => void }> = [
    { rotulo: "A entrar", valor: aEntrar, dica: DICA_A_ENTRAR, cor: aEntrar > 0 ? "text-[#15803D] dark:text-[#4ADE80]" : "text-[#18181B] dark:text-white", onClick: () => setJanela("historico") },
    { rotulo: "Reservado", valor: reservado, dica: DICA_RESERVADO, cor: reservado > 0 ? "text-[#C2410C] dark:text-[#FDBA74]" : "text-[#18181B] dark:text-white" },
  ];
  const itensSecundarios = (
    <div className="mt-4 space-y-2">
      {outrosItens.map((it) => {
        const Tag = it.onClick ? "button" : "div";
        return (
          <Tag
            key={it.rotulo}
            {...(it.onClick ? { type: "button" as const, onClick: it.onClick } : {})}
            className={`block w-full rounded-xl px-3.5 py-3 text-left ${mobile ? "bg-[#F2F2F7] active:opacity-80 dark:bg-white/5" : "bg-[#FAFAFA] dark:bg-white/[0.04]"}`}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-semibold text-[#18181B] dark:text-white">{it.rotulo}</span>
              <span className={`text-[15px] font-semibold tabular-nums ${it.cor}`}>{formatBRL(it.valor)}</span>
            </span>
            <span className={`mt-0.5 block text-[12px] leading-snug ${textoFraco}`}>{it.dica}</span>
          </Tag>
        );
      })}
    </div>
  );

  const linhaDevolucao = devolucao ? (
    <p className={`mt-3 text-[12px] leading-snug ${textoFraco}`}>
      {devolucao.status === "falhou"
        ? `O PIX do saque de ${formatBRL(devolucao.valor)} não foi. A Velo confere a sua chave e paga de novo.`
        : `Saque de ${formatBRL(devolucao.valor)} pedido. Pagamento previsto: ${devolucao.previsto_texto ?? "sexta-feira"}, na sua chave Pix.`}
    </p>
  ) : null;

  const linhaReembolsos =
    (a.reembolsos_abertos ?? 0) > 0 ? (
      <p className={`mt-1 text-[12px] ${textoFraco}`}>
        {a.reembolsos_abertos === 1 ? "1 reembolso em análise." : `${a.reembolsos_abertos} reembolsos em análise.`}
      </p>
    ) : null;

  const blocoAutomatico = (
    <div className={`mt-4 flex items-center gap-3 rounded-xl px-3.5 py-3 ${mobile ? "bg-[#F2F2F7] dark:bg-white/5" : "border border-black/[0.06] dark:border-white/10"}`}>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-[#18181B] dark:text-white">Pagar automaticamente</span>
        <span className={`block text-[12px] leading-snug ${textoFraco}`}>{DICA_AUTOMATICO}</span>
        {!automatico && <span className={`mt-0.5 block text-[12px] leading-snug ${textoFraco}`}>Desligado: você clica em Pagar em cada pedido.</span>}
      </span>
      <Interruptor
        ligado={automatico}
        ocupado={mudandoAuto}
        rotulo="Pagar automaticamente"
        onMudar={() => (automatico ? void mudarAutomatico(false) : setJanela("automatico"))}
      />
    </div>
  );

  // Botões da carteira: Colocar dinheiro (principal), Sacar e Pedir reembolso.
  const botaoSec = mobile
    ? "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#F2F2F7] text-[14px] font-semibold text-[#111111] active:opacity-70 disabled:opacity-40 dark:bg-white/10 dark:text-white"
    : "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-black/[0.1] text-[13px] font-semibold text-[#18181B] hover:bg-[#FAFAFA] disabled:opacity-40 dark:border-white/15 dark:text-white dark:hover:bg-white/5";
  const botoesCarteira = (
    <div className="mt-4 grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => setJanela("colocar")}
        className={`col-span-2 inline-flex items-center justify-center gap-1.5 bg-[#2563EB] font-semibold text-white hover:bg-[#1D4ED8] active:opacity-80 ${mobile ? "h-12 rounded-xl text-[15px]" : "h-10 rounded-lg text-[13px]"}`}
      >
        <Plus size={15} strokeWidth={2.2} /> Colocar dinheiro
      </button>
      <button type="button" onClick={abrirDevolucao} disabled={!podePedirDevolucao} className={botaoSec}>
        <ArrowUpRight size={15} strokeWidth={1.8} /> Sacar
      </button>
      <button type="button" onClick={() => setJanela("reembolso")} className={botaoSec}>
        <ReceiptText size={15} strokeWidth={1.8} /> Pedir reembolso
      </button>
    </div>
  );

  const painelCarteira = (
    <JanelaCarteira variante={variante} titulo="Carteira Velo" lateral onFechar={() => setCarteira(false)}>
      <div className="mt-3">
        <p className={`text-[13px] ${textoFraco}`}>Saldo disponível</p>
        <p className="text-[32px] font-semibold leading-tight tracking-tight tabular-nums text-[#111111] dark:text-white">{formatBRL(saldo)}</p>
        <p className={`mt-0.5 text-[12px] leading-snug ${textoFraco}`}>{DICA_DISPONIVEL}</p>
      </div>
      {itensSecundarios}
      {botoesCarteira}
      {linhaDevolucao}
      {linhaReembolsos}
      {avisoEspera}
      {blocoAutomatico}
      <UltimosLancamentos onVerTudo={() => setJanela("historico")} />
    </JanelaCarteira>
  );

  const janelas = (
    <>
      {carteira && !janela && !chavePix && painelCarteira}
      {janela === "historico" && <Historico variante={variante} onFechar={() => setJanela(null)} />}
      {janela === "colocar" && <ColocarDinheiroJanela variante={variante} sugestao={espera?.falta} onFechar={() => setJanela(null)} />}
      {janela === "reembolso" && <PedirReembolsoJanela variante={variante} onFechar={() => setJanela(null)} />}
      {janela === "automatico" && (
        <JanelaCarteira variante={variante} titulo="Ligar o pagamento automático?" onFechar={() => !mudandoAuto && setJanela(null)}>
          <ul className={`mt-3 space-y-2 text-[14px] leading-relaxed ${mobile ? "text-[#3C3C43] dark:text-[#D4D4D8]" : "text-[#525252] dark:text-[#D4D4D8]"}`}>
            <li>• Quando uma venda chega e a etiqueta do Mercado Livre fica pronta, a Velo reserva o valor no seu Saldo Velo e manda o pedido no próximo lote da C7 (dias úteis: 12h; FLEX 11h).</li>
            <li>• Só vale para vendas com todos os produtos ligados à C7.</li>
            <li>• Sem saldo suficiente, o pedido espera e você recebe um aviso para colocar dinheiro.</li>
            <li>• Dá para desligar quando quiser.</li>
          </ul>
          <BotoesJanela variante={variante}>
            <button type="button" disabled={mudandoAuto} onClick={() => setJanela(null)} className={classeBotao(variante, "secundario")}>Agora não</button>
            <button type="button" disabled={mudandoAuto} onClick={() => void mudarAutomatico(true)} className={classeBotao(variante, "principal")}>
              {mudandoAuto && <Loader2 size={15} className="animate-spin" />} Ligar
            </button>
          </BotoesJanela>
        </JanelaCarteira>
      )}
      {janela === "devolucao" && (
        <JanelaCarteira variante={variante} titulo="Sacar o Saldo Velo" onFechar={() => !pedindo && setJanela(null)}>
          <div className={`mt-3 rounded-xl px-3.5 py-3 ${mobile ? "bg-[#F2F2F7] dark:bg-white/5" : "bg-[#FAFAFA] dark:bg-white/[0.04]"}`}>
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] font-semibold text-[#18181B] dark:text-white">Liberado para saque</span>
              <span className="text-[17px] font-semibold tabular-nums text-[#18181B] dark:text-white">{formatBRL(liberado)}</span>
            </span>
            {lib && lib.bloqueado > 0 ? (
              <ul className={`mt-1.5 space-y-0.5 text-[12px] leading-snug ${textoFraco}`}>
                {(lib.liberacoes.length ? lib.liberacoes : [{ valor: lib.bloqueado, em: "", tipo: undefined }]).map((x, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>{x.tipo === "reembolso" ? "Reembolso recente" : "Recarga recente"}{x.em ? `, libera em ${dataCurtaDia(x.em)}` : ""}</span>
                    <span className="tabular-nums">{formatBRL(x.valor)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {chaveBloqueadaAte ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-[#FEF3C7] px-3 py-2.5 text-[13px] leading-snug text-[#92400E] dark:bg-[#78350F] dark:text-[#FDE68A]">
              <CircleAlert size={16} className="mt-0.5 shrink-0" />
              Sua chave Pix foi alterada há pouco. Por segurança, novos saques ficam liberados a partir de {dataHoraCurta(chaveBloqueadaAte)}.
            </p>
          ) : podeSacarAgora ? (
            <p className="mt-3 text-[14px] leading-relaxed text-[#525252] dark:text-[#D4D4D8]">
              Os <strong className="font-semibold text-[#111111] dark:text-white">{formatBRL(liberado)}</strong> liberados saem agora do saldo e são pagos{" "}
              <strong className="font-semibold text-[#111111] dark:text-white">{a.saque?.previsto_texto ? `na ${a.saque.previsto_texto}` : "na sexta-feira"}</strong>, na sua chave Pix.
            </p>
          ) : (
            <p className="mt-3 text-[14px] leading-relaxed text-[#525252] dark:text-[#D4D4D8]">
              Ainda não dá para sacar: o mínimo é {formatBRL(minimoSaque)}
              {lib?.liberacoes[0] ? `. Mais ${formatBRL(lib.liberacoes[0].valor)} liberam em ${dataCurtaDia(lib.liberacoes[0].em)}.` : "."}
            </p>
          )}
          <p className={`mt-2 text-[12px] leading-snug ${textoFraco}`}>{DICA_SACAR}</p>
          <p className={`mt-1 text-[12px] leading-snug ${textoFraco}`}>{DICA_MINIMO}</p>
          <BotoesJanela variante={variante}>
            <button type="button" disabled={pedindo} onClick={() => setJanela(null)} className={classeBotao(variante, "secundario")}>{podeSacarAgora ? "Agora não" : "Fechar"}</button>
            {podeSacarAgora && (
              <button type="button" disabled={pedindo} onClick={pedirDevolucao} className={classeBotao(variante, "principal")}>
                {pedindo && <Loader2 size={15} className="animate-spin" />} Sacar {formatBRL(liberado)}
              </button>
            )}
          </BotoesJanela>
        </JanelaCarteira>
      )}
      <PixKeyModal open={chavePix} onClose={() => { setChavePix(false); void recarregar(); }} />
    </>
  );

  // Linha fina em Pedidos (pedido do dono, 22/12/2026): o resto fica no painel "Ver carteira".
  const temExtras = aEntrar > 0 || reservado > 0;
  const extras = (
    <>
      {aEntrar > 0 && <span className="text-[#15803D] dark:text-[#4ADE80]">+ {formatBRL(aEntrar)} a entrar</span>}
      {aEntrar > 0 && reservado > 0 && <span className={textoFraco}> · </span>}
      {reservado > 0 && <span className="text-[#C2410C] dark:text-[#FDBA74]">{formatBRL(reservado)} reservado</span>}
    </>
  );
  const esperando = automatico && espera && espera.quantidade > 0
    ? (espera.quantidade === 1 ? "1 pedido esperando saldo" : `${espera.quantidade} pedidos esperando saldo`)
    : null;
  const seloAutomatico = automatico ? (
    <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-[#EFF6FF] px-2 text-[11px] font-semibold text-[#1D4ED8] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]">Automático</span>
  ) : null;

  if (mobile) {
    return (
      <div className="relative mx-5 mt-3 overflow-hidden rounded-2xl bg-[#F2F2F7] py-2.5 pl-4 pr-3.5 ring-1 ring-inset ring-[#DBEAFE] dark:bg-[#1C1C1E] dark:ring-[#1E3A8A]/60">
        <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[#93C5FD] dark:bg-[#3B82F6]" />
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => setCarteira(true)} aria-label="Ver carteira" className="flex min-w-0 flex-1 items-center gap-2.5 text-left active:opacity-70">
            <Wallet size={17} strokeWidth={1.8} className="shrink-0 text-[#111111] dark:text-white" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-[12px] text-[#8E8E93]">Saldo Velo</span>
                {automatico && (
                  <span className="inline-flex h-4 items-center rounded-full bg-[#DBEAFE] px-1.5 text-[10px] font-semibold text-[#1D4ED8] dark:bg-[#1E3A8A]/60 dark:text-[#93C5FD]">Automático</span>
                )}
              </span>
              <span className="block text-[16px] font-semibold leading-tight tabular-nums text-[#111111] dark:text-white">{formatBRL(saldo)}</span>
            </span>
          </button>
          <button type="button" onClick={() => setJanela("colocar")} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#2563EB] px-3 text-[13px] font-semibold text-white active:opacity-80">
            <Plus size={14} strokeWidth={2.2} /> Colocar dinheiro
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-1.5 dark:border-white/10">
          <span className={`min-w-0 text-[12px] leading-snug tabular-nums ${esperando ? "font-medium text-[#B45309] dark:text-[#FCD34D]" : textoFraco}`}>
            {esperando ?? (temExtras ? extras : "Nada a entrar nem reservado")}
          </span>
          <button type="button" onClick={() => setCarteira(true)} className="inline-flex shrink-0 items-center text-[13px] font-semibold text-[#2563EB] active:opacity-70 dark:text-[#60A5FA]">
            Ver carteira <ChevronRight size={14} strokeWidth={2} />
          </button>
        </div>
        {janelas}
      </div>
    );
  }

  return (
    <div className="relative mb-4 flex min-h-[48px] flex-wrap items-center gap-x-3 gap-y-1 overflow-hidden rounded-xl border border-[#DBEAFE] bg-white py-2 pl-[18px] pr-4 dark:border-[#1E3A8A]/60 dark:bg-[#18181B]">
      <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[#93C5FD] dark:bg-[#3B82F6]" />
      <Wallet size={16} strokeWidth={1.8} className="shrink-0 text-[#18181B] dark:text-white" />
      <span className="text-[13px] text-[#52525B] dark:text-[#A1A1AA]">Saldo Velo</span>
      <span className="text-[15px] font-semibold tabular-nums text-[#18181B] dark:text-white">{formatBRL(saldo)}</span>
      {temExtras && <span className={`text-[12px] tabular-nums ${textoFraco}`}>{extras}</span>}
      {seloAutomatico}
      {esperando && <span className="text-[12px] font-medium text-[#B45309] dark:text-[#FCD34D]">{esperando}</span>}
      <span className="ml-auto flex items-center gap-1">
        <button type="button" onClick={() => setJanela("colocar")} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#2563EB] px-3 text-[13px] font-semibold text-white hover:bg-[#1D4ED8]">
          <Plus size={14} strokeWidth={2.2} /> Colocar dinheiro
        </button>
        <button type="button" onClick={() => setCarteira(true)} className="inline-flex h-8 items-center rounded-lg pl-3 pr-2 text-[13px] font-semibold text-[#2563EB] hover:bg-[#F5F9FF] dark:text-[#60A5FA] dark:hover:bg-white/5">
          Ver carteira <ChevronRight size={14} strokeWidth={2} />
        </button>
      </span>
      {janelas}
    </div>
  );
}

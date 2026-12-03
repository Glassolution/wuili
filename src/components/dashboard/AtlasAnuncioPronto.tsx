import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, ExternalLink, Loader2, PencilLine } from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { useAtlasChat } from "@/contexts/AtlasChatContext";
import { supabase } from "@/integrations/supabase/client";
import { veloToast } from "@/components/ui/velo-toast";
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import AtlasThinkingText from "@/components/dashboard/AtlasThinkingText";
import MlMissingInfoModal from "@/components/dashboard/MlMissingInfoModal";
import { startMercadoLivreOAuth } from "@/lib/mercadoLivreOAuth";
import { salvarRetornoMl } from "@/lib/mlOauthRetorno";
import { atlasEmModoDemo } from "@/lib/atlasDemo";
import {
  ErroDePublicacao,
  GENERIC_BRAND,
  MAX_TITULO_ML,
  MULTIPLICADOR_SUGERIDO,
  gerarDescricaoComIa,
  inferProductBrand,
  inferStickerAlbumName,
  isStickerAlbumProduct,
  listaDeImagens,
  montarAtributosMl,
  publicarNoMercadoLivre,
  usouPublicacaoGratis,
  type ProdutoDoCatalogo,
} from "@/lib/publicacaoMercadoLivre";

/**
 * Anúncio do Mercado Livre montado pela IA dentro da conversa (28/11/2026).
 *
 * Substitui o formulário em etapas do AtlasPublishComposer na sequência nova
 * (src/lib/vendaNoMl.ts): a pessoa não preenche nada. O Tilo mostra o que está
 * fazendo (lendo o produto, título, preço, descrição), entrega um anúncio limpo
 * e só no "Publicar" aparece o que falta:
 *   - sem plano e sem publicação anterior → publica a única publicação grátis;
 *   - depois da publicação grátis → modal de planos (PlansUpgradeModal);
 *   - com plano e sem conta do ML → conectar;
 *   - com tudo → publica, com as mesmas regras do catálogo.
 * No modo demonstração nunca publica: o botão sempre abre o modal de pagamento.
 *
 * O anúncio pronto fica no sessionStorage da aba: quem sai para pagar ou para
 * conectar o ML volta e encontra o mesmo anúncio, sem a IA refazer tudo.
 */

type Props = { produtoId: string; compacto?: boolean };

type Rascunho = { titulo: string; preco: number; descricao: string; marca: string; nomeDoAlbum: string };

type Passo = { titulo: string; detalhe?: string };

const PASSO_MINIMO_MS = 650;
const chaveDoRascunho = (id: string) => `velo_anuncio_ml_${id}`;

const lerRascunho = (id: string): Rascunho | null => {
  try {
    const bruto = window.sessionStorage.getItem(chaveDoRascunho(id));
    const dado = bruto ? (JSON.parse(bruto) as Rascunho) : null;
    return dado && typeof dado.titulo === "string" && typeof dado.preco === "number" ? dado : null;
  } catch {
    return null;
  }
};

const guardarRascunho = (id: string, rascunho: Rascunho) => {
  try {
    window.sessionStorage.setItem(chaveDoRascunho(id), JSON.stringify(rascunho));
  } catch {
    /* aba anônima: segue sem guardar */
  }
};

const brl = (valor: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
const esperar = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const IconeDoPasso = ({ estado }: { estado: "feito" | "agora" }) =>
  estado === "agora" ? (
    <span className="relative grid h-[18px] w-[18px] place-items-center">
      <span className="absolute h-[14px] w-[14px] animate-ping rounded-full bg-[#2563EB]/25" />
      <span className="h-[8px] w-[8px] rounded-full bg-[#2563EB] shadow-[0_0_0_3px_rgba(37,99,235,0.16)]" />
    </span>
  ) : (
    <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-[#ECECEA] text-[#555]">
      <Check className="h-[11px] w-[11px]" strokeWidth={2.6} />
    </span>
  );

const entrada =
  "w-full rounded-[10px] border border-black/[0.10] bg-white px-2.5 py-2 text-[13px] text-[#111111] outline-none transition-colors focus:border-[#2563EB]/50";

const AtlasAnuncioPronto = ({ produtoId, compacto = false }: Props) => {
  const { user } = useAuth();
  const planLimits = usePlanLimits();
  const upgradeModal = useUpgradeModal();
  const { avisarContaDeVendedorBloqueada } = useAtlasChat();
  const reduzirMovimento = useReducedMotion();

  const [produto, setProduto] = useState<ProdutoDoCatalogo | null>(null);
  const [conectadoAoMl, setConectadoAoMl] = useState(false);
  const [passos, setPassos] = useState<Passo[]>([]);
  const [pronto, setPronto] = useState(false);
  const [escrevendoDescricao, setEscrevendoDescricao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [rascunho, setRascunho] = useState<Rascunho>({ titulo: "", preco: 0, descricao: "", marca: "", nomeDoAlbum: "" });
  const [editando, setEditando] = useState(false);
  const [descricaoAberta, setDescricaoAberta] = useState(false);

  const [publicando, setPublicando] = useState(false);
  const [conectando, setConectando] = useState(false);
  const [faltaConectar, setFaltaConectar] = useState(false);
  const [mlMissingCodes, setMlMissingCodes] = useState<string[] | null>(null);
  const [resultado, setResultado] = useState<{ permalink: string } | null>(null);
  const [mensagemPendente, setMensagemPendente] = useState<string | null>(null);
  const publicandoRef = useRef(false);

  /* Montagem: cada passo aparece quando termina de verdade, com um mínimo de tempo para dar para ler. */
  useEffect(() => {
    let ativo = true;

    void (async () => {
      try {
        setPassos([{ titulo: "Lendo o produto" }]);
        const passoInicio = Date.now();
        const [{ data, error }, integracao] = await Promise.all([
          supabase.from("catalog_products").select("*").eq("id", produtoId).maybeSingle(),
          user?.id
            ? supabase.from("user_integrations").select("access_token").eq("user_id", user.id).eq("platform", "mercadolivre").maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        if (error) throw new Error(error.message);
        if (!data) throw new Error("Não encontrei esse produto no catálogo. Escolha outro na vitrine.");
        const item = data as unknown as ProdutoDoCatalogo;
        if (!ativo) return;
        setProduto(item);
        setConectadoAoMl(Boolean((integracao.data as { access_token?: string } | null)?.access_token));

        const salvo = lerRascunho(produtoId);
        if (salvo) {
          setRascunho(salvo);
          setPronto(true);
          return;
        }

        const titulo = item.title.replace(/\s+/g, " ").trim().slice(0, MAX_TITULO_ML).trim();
        const custo = item.cost_price ?? 0;
        const preco = Math.round(custo * MULTIPLICADOR_SUGERIDO * 100) / 100;

        // A descrição é a parte lenta (a IA escreve 300+ palavras, uns 20 s):
        // começa já, em paralelo, e o card aparece antes, com ela sendo escrita.
        const descricaoNaIa = gerarDescricaoComIa({ titulo, categoria: item.category, preco }).catch(() =>
          // Sem a IA, usa o texto do fornecedor: melhor do que travar o anúncio.
          (item.description ?? "").replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").trim(),
        );

        const fotos = listaDeImagens(item.images).length;
        const estoque = item.stock_quantity ?? 0;
        await esperar(Math.max(0, PASSO_MINIMO_MS - (Date.now() - passoInicio)));
        if (!ativo) return;
        const lido: Passo = {
          titulo: "Li o produto",
          detalhe: `${fotos} ${fotos === 1 ? "foto" : "fotos"} · ${estoque} em estoque no fornecedor`,
        };

        setPassos([lido, { titulo: "Escrevendo o título" }]);
        await esperar(PASSO_MINIMO_MS);
        if (!ativo) return;
        const tituloFeito: Passo = { titulo: "Título pronto", detalhe: titulo };

        setPassos([lido, tituloFeito, { titulo: "Calculando o preço" }]);
        await esperar(PASSO_MINIMO_MS);
        if (!ativo) return;
        setPassos([lido, tituloFeito, { titulo: "Preço definido", detalhe: `${brl(preco)} · sobra ${brl(preco - custo)} por venda` }]);
        await esperar(350);
        if (!ativo) return;

        const base: Rascunho = {
          titulo,
          preco,
          descricao: "",
          marca: inferProductBrand(item, titulo),
          nomeDoAlbum: inferStickerAlbumName(item, titulo),
        };
        setRascunho(base);
        setEscrevendoDescricao(true);
        setPronto(true);

        const descricao = await descricaoNaIa;
        if (!ativo) return;
        // Quem já editou o anúncio enquanto a IA escrevia não perde o que mudou.
        setRascunho((atual) => {
          const novo = { ...atual, descricao: atual.descricao || descricao };
          guardarRascunho(produtoId, novo);
          return novo;
        });
        setEscrevendoDescricao(false);
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : "Não consegui montar o anúncio agora.");
      }
    })();

    return () => {
      ativo = false;
    };
  }, [produtoId, user?.id]);

  const custo = produto?.cost_price ?? 0;
  const estoque = produto?.stock_quantity ?? 0;
  const lucro = Math.round((rascunho.preco - custo) * 100) / 100;
  const margem = rascunho.preco > 0 ? Math.round((lucro / rascunho.preco) * 100) : 0;
  const imagem = useMemo(() => (produto ? listaDeImagens(produto.images)[0] ?? null : null), [produto]);
  const exigeAlbum = isStickerAlbumProduct(produto, rascunho.titulo);

  const mudar = (campo: keyof Rascunho, valor: string | number) => {
    setRascunho((atual) => {
      const novo = { ...atual, [campo]: valor };
      guardarRascunho(produtoId, novo);
      return novo;
    });
  };

  const conectar = async () => {
    if (conectando) return;
    setConectando(true);
    try {
      salvarRetornoMl({ origem: "atlas", rota: `${window.location.pathname}${window.location.search}`, threadId: null });
      await startMercadoLivreOAuth({ novaAba: false });
    } catch (e) {
      veloToast.error(e instanceof Error ? e.message : "Não foi possível abrir a conexão com o Mercado Livre");
    } finally {
      setConectando(false);
    }
  };

  const publicar = useCallback(async () => {
    if (publicandoRef.current || !produto) return;

    // Demonstração: mostra o que um usuário novo vê, sem publicar nada de verdade.
    if (atlasEmModoDemo()) {
      upgradeModal.open({ origin: "atlas-anuncio", productId: produto.id });
      return;
    }

    const titulo = rascunho.titulo.trim();
    if (!titulo || titulo.length > MAX_TITULO_ML) {
      setEditando(true);
      return veloToast.error(titulo ? `O título pode ter até ${MAX_TITULO_ML} caracteres` : "Escreva o título do anúncio");
    }
    if (rascunho.preco <= custo) {
      setEditando(true);
      return veloToast.error("O preço precisa ser maior que o custo do produto");
    }
    if (estoque <= 0) return veloToast.error("Esse produto ficou sem estoque. Escolha outro na vitrine.");

    if (planLimits.loading) return veloToast.info("Conferindo seu plano...");
    if (!planLimits.canPublishProducts) {
      upgradeModal.open({ origin: "atlas-anuncio", productId: produto.id });
      return;
    }
    // O pagamento não depende da descrição; publicar de verdade, sim.
    if (escrevendoDescricao) {
      veloToast.info("Só um instante: estou terminando a descrição do anúncio.");
      return;
    }
    if (!conectadoAoMl) {
      setFaltaConectar(true);
      return;
    }
    if (exigeAlbum && !rascunho.nomeDoAlbum.trim()) {
      setEditando(true);
      return veloToast.error("Informe o nome do álbum");
    }

    publicandoRef.current = true;
    setPublicando(true);
    setMlMissingCodes(null);
    try {
      const { data } = await supabase.functions.invoke("ml-seller-status");
      if (data?.connected && data?.canList === false) {
        setMlMissingCodes(Array.isArray(data?.codes) ? data.codes : []);
        avisarContaDeVendedorBloqueada();
        return;
      }
    } catch {
      // Sem resposta do ML, segue: a própria publicação devolve o erro da conta.
    }

    try {
      const marca = rascunho.marca.trim() || GENERIC_BRAND;
      const modelo = (produto.model ?? "").trim();
      const dados = await publicarNoMercadoLivre({
        produto,
        titulo,
        preco: rascunho.preco,
        descricao: rascunho.descricao,
        marca,
        modelo,
        atributos: montarAtributosMl({ marca, modelo, nomeDoAlbum: rascunho.nomeDoAlbum, exigeAtributosDeAlbum: exigeAlbum }),
        estoque,
      });
      if (dados.pendente) {
        setMensagemPendente(dados.mensagem ?? "Seu anúncio entrou na fila e sai assim que o Mercado Livre liberar a sua conta.");
        return;
      }
      setResultado({ permalink: dados.permalink });
      void planLimits.refreshUsage();
      veloToast.success(dados.mensagem ?? "Anúncio publicado no Mercado Livre");
    } catch (e) {
      const codigo = e instanceof ErroDePublicacao ? e.codigo : undefined;
      if (usouPublicacaoGratis(e)) {
        upgradeModal.open({ defaultPlan: "base", origin: "atlas-anuncio", productId: produto.id });
        return;
      }
      if (codigo === "ML_SELLER_CANNOT_LIST" || codigo === "ML_SHIPPING_NOT_ACCEPTED") {
        setMlMissingCodes(e instanceof ErroDePublicacao ? (e.sellerCodes ?? []) : []);
        avisarContaDeVendedorBloqueada();
        return;
      }
      if (codigo === "CATEGORY_REQUIRES_MANUAL" || codigo === "CATEGORY_LOW_CONFIDENCE") {
        veloToast.error("O Mercado Livre não aceitou esse produto agora. Escolha outro na vitrine.");
        return;
      }
      veloToast.error(e instanceof Error ? e.message : "Não consegui publicar agora");
    } finally {
      publicandoRef.current = false;
      setPublicando(false);
    }
  }, [avisarContaDeVendedorBloqueada, conectadoAoMl, custo, escrevendoDescricao, estoque, exigeAlbum, planLimits, produto, rascunho, upgradeModal]);

  const aparecer = reduzirMovimento
    ? {}
    : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, ease: "easeOut" as const } };

  if (erro) {
    return <p className="mt-1 rounded-[12px] border border-black/[0.08] bg-white px-4 py-3 text-[13px] text-[#B42318]">{erro}</p>;
  }

  /* ---------- A IA trabalhando ---------- */
  if (!pronto) {
    return (
      <div className="mt-1 w-full max-w-[560px] rounded-[14px] border border-black/[0.08] bg-white px-4 py-4" aria-live="polite">
        <ol className="space-y-3">
          <AnimatePresence initial={false}>
            {passos.map((passo, i) => {
              const agora = i === passos.length - 1 && !passo.detalhe;
              return (
                <motion.li key={i} {...aparecer} className="flex items-start gap-3">
                  <span className="mt-[2px] shrink-0">
                    <IconeDoPasso estado={agora ? "agora" : "feito"} />
                  </span>
                  <div className="min-w-0 flex-1">
                    {agora ? (
                      <AtlasThinkingText className="text-[13.5px] font-medium text-[#141414]" text={`${passo.titulo}...`} />
                    ) : (
                      <p className="text-[13.5px] font-medium leading-5 text-[#141414]">{passo.titulo}</p>
                    )}
                    {passo.detalhe && <p className="mt-0.5 truncate text-[12.5px] leading-5 text-[#7A7A7A]">{passo.detalhe}</p>}
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      </div>
    );
  }

  /* ---------- Publicado ---------- */
  if (resultado || mensagemPendente) {
    return (
      <motion.div {...aparecer} className="mt-1 w-full max-w-[560px] rounded-[14px] border border-black/[0.08] bg-white px-4 py-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-[#16A34A] text-white">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
          </span>
          <p className="text-[14px] font-semibold text-[#141414]">{resultado ? "Anúncio no ar!" : "Anúncio na fila"}</p>
        </div>
        <p className="mt-2 text-[13px] leading-5 text-[#5A5A5A]">
          {resultado
            ? "Quando sair uma venda, o pedido aparece em Pedidos e você confirma o envio com o fornecedor."
            : mensagemPendente}
        </p>
        {resultado && (
          <p className="mt-2 rounded-[10px] bg-[#EFF6FF] px-3 py-2 text-[12.5px] leading-5 text-[#1E3A8A]">
            Nos primeiros 5 a 10 minutos o Mercado Livre verifica todo anúncio novo, e ele pode aparecer como pausado ou em revisão. Isso é normal, não é erro: depois da verificação ele entra no ar sozinho.
          </p>
        )}
        {resultado?.permalink && (
          <a
            href={resultado.permalink}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#2563EB] hover:underline"
          >
            Ver no Mercado Livre <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </motion.div>
    );
  }

  /* ---------- Anúncio pronto ---------- */
  return (
    <>
      <motion.div {...aparecer} className="mt-1 w-full max-w-[560px] overflow-hidden rounded-[14px] border border-black/[0.08] bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-2.5">
          {escrevendoDescricao ? (
            <AtlasThinkingText className="text-[12px] font-medium text-[#2563EB]" text="Escrevendo a descrição..." />
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#16A34A]">
              <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
              Anúncio pronto
            </span>
          )}
          <span className="text-[11.5px] text-[#9A9A9A]">Mercado Livre</span>
        </div>

        <div className={`flex gap-3.5 px-4 pt-4 ${compacto ? "flex-col" : ""}`}>
          {imagem && (
            <img
              src={imagem}
              alt=""
              className={`${compacto ? "h-40 w-full" : "h-[104px] w-[104px]"} shrink-0 rounded-[10px] border border-black/[0.06] bg-[#F5F5F3] object-contain`}
            />
          )}
          <div className="min-w-0 flex-1">
            {editando ? (
              <div className="space-y-2.5">
                <label className="block">
                  <span className="mb-1 flex justify-between text-[11.5px] font-semibold text-[#4B4B46]">
                    Título <span className="font-normal text-[#9A9A94]">{rascunho.titulo.length}/{MAX_TITULO_ML}</span>
                  </span>
                  <input className={entrada} value={rascunho.titulo} maxLength={MAX_TITULO_ML} onChange={(e) => mudar("titulo", e.target.value)} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-[#4B4B46]">Preço (R$)</span>
                  <input
                    className={entrada}
                    inputMode="decimal"
                    value={rascunho.preco ? String(rascunho.preco).replace(".", ",") : ""}
                    onChange={(e) => {
                      const numero = Number(e.target.value.replace(/\./g, "").replace(",", "."));
                      mudar("preco", Number.isFinite(numero) ? numero : 0);
                    }}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-[#4B4B46]">Marca</span>
                  <input className={entrada} value={rascunho.marca} onChange={(e) => mudar("marca", e.target.value)} />
                </label>
                {exigeAlbum && (
                  <label className="block">
                    <span className="mb-1 block text-[11.5px] font-semibold text-[#4B4B46]">Nome do álbum</span>
                    <input className={entrada} value={rascunho.nomeDoAlbum} onChange={(e) => mudar("nomeDoAlbum", e.target.value)} />
                  </label>
                )}
              </div>
            ) : (
              <>
                <p className="line-clamp-2 text-[14.5px] font-medium leading-5 text-[#141414]">{rascunho.titulo}</p>
                <p className="mt-1.5 text-[22px] font-semibold leading-7 tracking-[-0.02em] text-[#141414]">{brl(rascunho.preco)}</p>
                <p className="mt-0.5 text-[12.5px] text-[#16A34A]">
                  Sobra {brl(lucro)} por venda ({margem}%)
                  <span className="text-[#9A9A9A]"> · antes das tarifas do ML</span>
                </p>
              </>
            )}
          </div>
        </div>

        <div className="px-4 pt-3.5">
          {escrevendoDescricao && !rascunho.descricao ? (
            <div aria-hidden className="space-y-1.5">
              <div className="h-2.5 w-full animate-pulse rounded-full bg-[#EFEFEC]" />
              <div className="h-2.5 w-[92%] animate-pulse rounded-full bg-[#EFEFEC]" />
              <div className="h-2.5 w-[64%] animate-pulse rounded-full bg-[#EFEFEC]" />
            </div>
          ) : editando ? (
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-semibold text-[#4B4B46]">Descrição</span>
              <textarea className={`${entrada} min-h-[140px] resize-y leading-5`} value={rascunho.descricao} onChange={(e) => mudar("descricao", e.target.value)} />
            </label>
          ) : rascunho.descricao ? (
            <div>
              <p className={`whitespace-pre-line text-[13px] leading-5 text-[#5A5A5A] ${descricaoAberta ? "" : "line-clamp-3"}`}>{rascunho.descricao}</p>
              <button
                type="button"
                onClick={() => setDescricaoAberta((aberta) => !aberta)}
                className="mt-1 text-[12.5px] font-medium text-[#2563EB] hover:underline"
              >
                {descricaoAberta ? "Mostrar menos" : "Ler a descrição inteira"}
              </button>
            </div>
          ) : null}
        </div>

        {faltaConectar && !conectadoAoMl && (
          <div className="mx-4 mt-3.5 rounded-[10px] bg-[#F4F7FF] px-3 py-2.5 text-[12.5px] leading-5 text-[#1E3A8A]">
            Falta só conectar a sua conta do Mercado Livre. Você entra pelo site do ML e autoriza a Velo; a senha nunca passa por aqui.
            <button
              type="button"
              onClick={() => void conectar()}
              disabled={conectando}
              className="ml-1 font-semibold underline underline-offset-2 disabled:opacity-60"
            >
              {conectando ? "Abrindo..." : "Conectar agora"}
            </button>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-black/[0.06] px-4 py-3">
          <button
            type="button"
            onClick={() => setEditando((e) => !e)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[9px] px-2.5 text-[13px] font-medium text-[#4A4A4A] transition-colors hover:bg-[#F4F4F2]"
          >
            {editando ? <Check className="h-4 w-4" /> : <PencilLine className="h-4 w-4" />}
            {editando ? "Pronto" : "Editar"}
          </button>
          <button
            type="button"
            onClick={() => void publicar()}
            disabled={publicando}
            className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[#2563EB] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-wait disabled:opacity-70"
          >
            {publicando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {publicando ? "Publicando..." : "Publicar no Mercado Livre"}
            {!publicando && <ArrowRight className="h-4 w-4" />}
          </button>
        </div>
      </motion.div>

      <MlMissingInfoModal open={mlMissingCodes !== null} sellerCodes={mlMissingCodes ?? []} onClose={() => setMlMissingCodes(null)} />
    </>
  );
};

export default AtlasAnuncioPronto;

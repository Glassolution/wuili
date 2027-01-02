import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BriefcaseBusiness, CirclePlus, ExternalLink, Link2, MoreHorizontal, Search, Settings2, Star, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { deleteOwnedProjects, fetchUserProjects, type UserProject } from "@/lib/userProjects";
import { useLocalFavorites } from "@/hooks/useLocalFavorites";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { veloToast } from "@/components/ui/velo-toast";
import { RostoDoTilo } from "@/components/tilo/RostoDoTilo";

const POR_PAGINA = 18;

const TIPO = { loja_completa: "Loja completa", pagina_venda: "Página de venda" } as const;

const metaDoProjeto = (projeto: UserProject) => {
  const meta = projeto.metadata;
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>) : null;
};
const slugDoProjeto = (projeto: UserProject) => {
  const slug = metaDoProjeto(projeto)?.slug;
  return projeto.status === "publicado" && typeof slug === "string" && slug.trim() ? slug.trim() : null;
};
const logoDoProjeto = (projeto: UserProject) => {
  const logo = metaDoProjeto(projeto)?.logoImage;
  return typeof logo === "string" && logo.trim() ? logo : null;
};

const CORES = ["#2563EB", "#7C3AED", "#0E9F6E", "#F08A24", "#E11D74", "#0F766E"];
const corDoProjeto = (id: string) => {
  let soma = 0;
  for (const letra of id) soma = (soma + letra.charCodeAt(0)) % 9973;
  return CORES[soma % CORES.length];
};

const quandoMexeu = (projeto: UserProject) => projeto.last_edited_at ?? projeto.published_at ?? projeto.created_at;

// "24 nov", ou "21 jul 2025" quando é de outro ano.
const dataCurta = (iso: string) => {
  const data = new Date(iso);
  const mes = data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  const ano = data.getFullYear() === new Date().getFullYear() ? "" : ` ${data.getFullYear()}`;
  return `${data.getDate()} ${mes}${ano}`;
};

const LogoDoProjeto = ({ projeto, tamanho }: { projeto: UserProject; tamanho: number }) => {
  const [logoComErro, setLogoComErro] = useState<string | null>(null);
  const logo = logoDoProjeto(projeto);
  const mostrarLogo = logo && logo !== logoComErro;

  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center overflow-hidden rounded-[10px] font-semibold text-white"
      style={{
        width: tamanho,
        height: tamanho,
        fontSize: Math.round(tamanho * 0.43),
        background: mostrarLogo ? "var(--projetos-hover)" : corDoProjeto(projeto.id),
      }}
    >
      {mostrarLogo ? (
        <img src={logo} alt="" onError={() => setLogoComErro(logo)} className="h-full w-full object-contain" />
      ) : (projeto.nome || "P").trim().charAt(0).toUpperCase()}
    </span>
  );
};

const AcoesDoProjeto = ({
  nome,
  selecionado,
  podeExcluir,
  favorito,
  onSelecionar,
  onFavoritar,
}: {
  nome: string;
  selecionado: boolean;
  podeExcluir: boolean;
  favorito: boolean;
  onSelecionar: () => void;
  onFavoritar: () => void;
}) => (
  <div className="velo-projetos-card-controls relative flex shrink-0 items-center">
    <label
      title={podeExcluir ? "Selecionar para excluir" : "Só o proprietário pode excluir"}
      className="grid size-7 cursor-pointer place-items-center rounded-full hover:bg-[var(--projetos-hover)] has-[:disabled]:cursor-not-allowed"
    >
      <input
        type="checkbox"
        aria-label={`Selecionar ${nome} para excluir`}
        checked={selecionado}
        disabled={!podeExcluir}
        onChange={onSelecionar}
        className="size-3.5 cursor-pointer accent-[var(--projetos-accent)] disabled:cursor-not-allowed disabled:opacity-50"
      />
    </label>
    <button
      type="button"
      aria-label={`Favoritar ${nome}`}
      aria-pressed={favorito}
      title={favorito ? "Remover dos favoritos" : "Favoritar projeto"}
      onClick={onFavoritar}
      className="grid size-7 place-items-center rounded-full text-[var(--projetos-muted)] transition-colors hover:bg-[var(--projetos-hover)] aria-pressed:text-amber-600"
    >
      <Star aria-hidden="true" size={15} fill={favorito ? "currentColor" : "none"} />
    </button>
  </div>
);

// Menu "..." do card: abrir e configurar, ver o site e copiar o link (os dois últimos só no ar).
const MenuDoProjeto = ({
  projeto,
  aberto,
  onAlternar,
  onFechar,
  onAbrir,
}: {
  projeto: UserProject;
  aberto: boolean;
  onAlternar: () => void;
  onFechar: () => void;
  onAbrir: () => void;
}) => {
  const navigate = useNavigate();
  const caixa = useRef<HTMLDivElement>(null);
  const slug = slugDoProjeto(projeto);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) onFechar();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto, onFechar]);

  const copiarLink = async () => {
    if (!slug) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/loja/${slug}`);
      veloToast.success("Link do site copiado");
    } catch {
      veloToast.error("Não foi possível copiar o link");
    }
    onFechar();
  };

  const itens = [
    { rotulo: "Abrir e configurar", Icone: Settings2, acao: () => { onFechar(); onAbrir(); } },
    ...(slug
      ? [
          { rotulo: "Ver site publicado", Icone: ExternalLink, acao: () => { onFechar(); navigate(`/loja/${slug}`); } },
          { rotulo: "Copiar link do site", Icone: Link2, acao: copiarLink },
        ]
      : []),
  ];

  return (
    <div ref={caixa} className="velo-projetos-menu-wrap relative">
      <button
        type="button"
        onClick={onAlternar}
        aria-label={`Opções de ${projeto.nome}`}
        aria-haspopup="menu"
        aria-expanded={aberto}
        className="grid size-8 place-items-center rounded-full text-[var(--projetos-muted)] transition-colors hover:bg-[var(--projetos-hover)] hover:text-[var(--projetos-text)] aria-expanded:bg-[var(--projetos-hover)]"
      >
        <MoreHorizontal aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
      </button>
      <AnimatePresence>
        {aberto ? (
          <motion.div
            role="menu"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -2 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="velo-projetos-menu absolute right-0 top-9 z-20 w-[196px] origin-top-right rounded-xl border border-[var(--projetos-line)] bg-[var(--projetos-surface)] p-1 text-[var(--projetos-text)] shadow-lg"
          >
            {itens.map(({ rotulo, Icone, acao }) => (
              <button
                key={rotulo}
                type="button"
                role="menuitem"
                onClick={acao}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors hover:bg-[var(--projetos-hover)]"
              >
                <Icone aria-hidden="true" className="size-4 text-[var(--projetos-muted)]" strokeWidth={1.8} />
                {rotulo}
              </button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

const ProjetosPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { favoritedIds, removeFavorites, toggleFavorite } = useLocalFavorites("velo-project-favorites", "velo:project-favorites-changed");
  const reduzir = !!useReducedMotion();
  const [visao, setVisao] = useState<"grade" | "lista">("grade");
  const [busca, setBusca] = useState("");
  const [quantos, setQuantos] = useState(POR_PAGINA);
  const [menuAberto, setMenuAberto] = useState<string | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(() => new Set());
  const [confirmacao, setConfirmacao] = useState<UserProject[] | null>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const focarBusca = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || !buscaRef.current) return;
      event.preventDefault();
      buscaRef.current.focus();
    };
    window.addEventListener("keydown", focarBusca);
    return () => window.removeEventListener("keydown", focarBusca);
  }, []);

  // Mesma leitura da sidebar e da tela "Minha loja" (RPC get_user_projects), sem consulta nova.
  const projetosDaLoja = useQuery({
    queryKey: ["home-projetos-da-loja", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 60_000,
    queryFn: fetchUserProjects,
  });

  const favoritos = useMemo(() => new Set(favoritedIds), [favoritedIds]);
  const projetos = useMemo(() => {
    const lista = [...(projetosDaLoja.data ?? [])];
    lista.sort((a, b) =>
      Number(favoritos.has(b.id)) - Number(favoritos.has(a.id)) ||
      new Date(quandoMexeu(b)).getTime() - new Date(quandoMexeu(a)).getTime(),
    );
    return lista;
  }, [projetosDaLoja.data, favoritos]);

  const projetosSelecionados = projetos.filter((projeto) => projeto.user_id === user?.id && selecionados.has(projeto.id));
  const exclusao = useMutation({
    mutationFn: ({ userId, ids }: { userId: string; ids: string[] }) => deleteOwnedProjects(userId, ids),
    onSuccess: async (idsExcluidos, { userId, ids }) => {
      const excluidos = new Set(idsExcluidos);
      const queryKey = ["home-projetos-da-loja", userId];
      if (excluidos.size > 0) {
        await queryClient.cancelQueries({ queryKey });
        queryClient.setQueryData<UserProject[]>(queryKey, (atual) => atual?.filter((projeto) => !excluidos.has(projeto.id)));
        if (user?.id === userId) {
          setSelecionados((atual) => new Set([...atual].filter((id) => !excluidos.has(id))));
          removeFavorites(excluidos);
        }
      }
      void queryClient.invalidateQueries({ queryKey });
      setConfirmacao(null);

      if (excluidos.size === 0) {
        veloToast.error("Não foi possível excluir os projetos selecionados.");
      } else if (excluidos.size < ids.length) {
        veloToast.error(
          excluidos.size === 1
            ? "1 projeto excluído. A exclusão dos demais não foi confirmada."
            : `${excluidos.size} projetos excluídos. A exclusão dos demais não foi confirmada.`,
        );
      } else {
        veloToast.success(excluidos.size === 1 ? "Projeto excluído." : `${excluidos.size} projetos excluídos.`);
      }
    },
  });

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return termo ? projetos.filter((p) => (p.nome ?? "").toLowerCase().includes(termo)) : projetos;
  }, [projetos, busca]);
  const visiveis = filtrados.slice(0, quantos);

  const carregando = projetosDaLoja.isLoading;
  const semProjetos = !carregando && !projetosDaLoja.isError && projetos.length === 0;

  const criarProjeto = () => navigate("/dashboard/minha-loja", { state: { abrirCriacao: true } });
  const abrirEditor = (projeto: UserProject) =>
    navigate(`/minha-loja/editor/${projeto.id}`, { state: { projectId: projeto.id, sourceId: projeto.source_id } });

  const entrada = (atraso: number) =>
    reduzir
      ? { initial: false as const }
      : {
          initial: { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: { delay: atraso, duration: 0.35, ease: [0.22, 1, 0.36, 1] as const },
        };

  const menuDoProjeto = (projeto: UserProject) => (
    <MenuDoProjeto
      projeto={projeto}
      aberto={menuAberto === projeto.id}
      onAlternar={() => setMenuAberto((atual) => (atual === projeto.id ? null : projeto.id))}
      onFechar={() => setMenuAberto(null)}
      onAbrir={() => abrirEditor(projeto)}
    />
  );

  const acoesDoProjeto = (projeto: UserProject) => (
    <AcoesDoProjeto
      nome={projeto.nome}
      selecionado={selecionados.has(projeto.id) && projeto.user_id === user?.id}
      podeExcluir={projeto.user_id === user?.id}
      favorito={favoritos.has(projeto.id)}
      onSelecionar={() => {
        setSelecionados((atuais) => {
          const proximos = new Set(atuais);
          if (proximos.has(projeto.id)) proximos.delete(projeto.id);
          else proximos.add(projeto.id);
          return proximos;
        });
      }}
      onFavoritar={() => toggleFavorite(projeto.id)}
    />
  );

  return (
    <section aria-labelledby="projetos-titulo" className="velo-projetos-page velo-fonte-inter flex flex-1 flex-col">
      <div className="velo-projetos-container">
        <motion.header {...entrada(0)} className="velo-projetos-toolbar">
          <div className="flex min-w-0 items-center gap-2.5">
            <BriefcaseBusiness aria-hidden="true" className="size-[17px] shrink-0 text-[var(--projetos-muted)]" />
            <h1 id="projetos-titulo" ref={tituloRef} tabIndex={-1} className="m-0 text-sm font-semibold">Projetos</h1>
          </div>

          {!semProjetos && (
            <>
              <div role="group" aria-label="Modo de exibição" className="velo-projetos-views">
                {(["lista", "grade"] as const).map((modo) => (
                  <button
                    key={modo}
                    type="button"
                    aria-pressed={visao === modo}
                    onClick={() => {
                      setVisao(modo);
                      setMenuAberto(null);
                    }}
                  >
                    {modo === "lista" ? "Lista" : "Grade"}
                  </button>
                ))}
              </div>

              <div className="velo-projetos-actions">
                <label className="velo-projetos-search">
                  <Search aria-hidden="true" className="size-3.5 shrink-0" />
                  <input
                    ref={buscaRef}
                    type="search"
                    value={busca}
                    onChange={(e) => {
                      setBusca(e.target.value);
                      setQuantos(POR_PAGINA);
                      setMenuAberto(null);
                    }}
                    placeholder="Buscar"
                    aria-label="Buscar projeto pelo nome"
                    aria-keyshortcuts="Meta+K Control+K"
                  />
                  {!busca && <kbd aria-hidden="true">⌘ K</kbd>}
                </label>
                <button type="button" onClick={criarProjeto} className="velo-projetos-primary">
                  <CirclePlus aria-hidden="true" className="size-3.5 shrink-0" />
                  Novo projeto
                </button>
              </div>
            </>
          )}
        </motion.header>

        <AlertDialog open={confirmacao !== null} onOpenChange={(aberto) => {
          if (aberto) {
            setMenuAberto(null);
            setConfirmacao(projetosSelecionados);
          } else if (!exclusao.isPending) {
            setConfirmacao(null);
          }
        }}>
          {projetosSelecionados.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--projetos-line)] bg-white px-3 py-2">
              <span aria-live="polite" className="text-xs font-medium">
                {projetosSelecionados.length === 1 ? "1 selecionado" : `${projetosSelecionados.length} selecionados`}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setSelecionados(new Set())} className="min-h-8 rounded-full px-2.5 text-xs text-[var(--projetos-muted)] hover:bg-[var(--projetos-hover)]">
                  Limpar seleção
                </button>
                <AlertDialogTrigger asChild>
                  <button type="button" className="flex min-h-8 items-center gap-1.5 rounded-full bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100">
                    <Trash2 aria-hidden="true" size={14} />
                    Excluir
                  </button>
                </AlertDialogTrigger>
              </div>
            </div>
          )}
          {confirmacao && (
            <AlertDialogContent
              className="w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white text-[#18181b]"
              onEscapeKeyDown={(event) => { if (exclusao.isPending) event.preventDefault(); }}
              onCloseAutoFocus={(event) => {
                if (projetosSelecionados.length === 0) {
                  event.preventDefault();
                  tituloRef.current?.focus();
                }
              }}
            >
              <AlertDialogTitle>{confirmacao.length === 1 ? "Excluir projeto?" : `Excluir ${confirmacao.length} projetos?`}</AlertDialogTitle>
              <AlertDialogDescription className="text-[#62626d]">A exclusão é permanente.</AlertDialogDescription>
              <ul className="m-0 max-h-40 list-disc overflow-y-auto break-words pl-5 text-sm">
                {confirmacao.map((projeto) => <li key={projeto.id}>{projeto.nome}</li>)}
              </ul>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={exclusao.isPending}>Cancelar</AlertDialogCancel>
                <button
                  type="button"
                  disabled={exclusao.isPending}
                  className="min-h-10 rounded-md bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                  onClick={() => {
                    if (user?.id && confirmacao.every((projeto) => projeto.user_id === user.id)) {
                      exclusao.mutate({ userId: user.id, ids: confirmacao.map(({ id }) => id) });
                    }
                  }}
                >
                  {exclusao.isPending ? "Excluindo…" : "Confirmar exclusão"}
                </button>
              </AlertDialogFooter>
            </AlertDialogContent>
          )}
        </AlertDialog>

        {carregando ? (
          <div className="velo-projetos-grid" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="velo-projetos-card animate-pulse motion-reduce:animate-none">
                <span className="row-start-2 size-10 place-self-center rounded-lg bg-[var(--projetos-hover)]" />
                <span className="h-7 w-2/3 place-self-center rounded bg-[var(--projetos-hover)]" />
              </div>
            ))}
          </div>
        ) : projetosDaLoja.isError ? (
          <p role="status" className="velo-projetos-message">Não foi possível carregar seus projetos agora. Tente de novo em instantes.</p>
        ) : semProjetos ? (
          <div className="grid flex-1 place-items-center py-12">
            <motion.div {...entrada(0.08)} className="flex w-full max-w-[350px] flex-col items-center rounded-2xl border border-dashed border-[var(--projetos-line)] bg-[var(--projetos-surface)] px-6 py-8 text-center">
              <RostoDoTilo expressao="feliz" largura={96} className="text-[#2563EB]" />
              <h2 className="mt-5 text-lg font-semibold">Crie seu primeiro projeto</h2>
              <button type="button" onClick={criarProjeto} className="velo-projetos-primary mt-5">
                <CirclePlus aria-hidden="true" className="size-3.5" />
                Criar projeto
              </button>
            </motion.div>
          </div>
        ) : filtrados.length === 0 ? (
          <p role="status" className="velo-projetos-message">Nenhum projeto com “{busca.trim()}”.</p>
        ) : visao === "grade" ? (
          <ul aria-label="Projetos" className="velo-projetos-grid">
            {visiveis.map((projeto, i) => (
              <motion.li
                key={projeto.id}
                {...entrada(0.035 + Math.min(i, 12) * 0.015)}
                className="velo-projetos-card"
                data-selecionado={selecionados.has(projeto.id) && projeto.user_id === user?.id}
                style={{ zIndex: menuAberto === projeto.id ? 10 : undefined }}
              >
                <button
                  type="button"
                  className="velo-projetos-open"
                  aria-label={`Abrir e configurar ${projeto.nome}`}
                  onClick={() => abrirEditor(projeto)}
                />
                <div className="velo-projetos-card-top">
                  {acoesDoProjeto(projeto)}
                  {menuDoProjeto(projeto)}
                </div>

                <div className="grid place-items-center">
                  <LogoDoProjeto projeto={projeto} tamanho={40} />
                </div>

                <div className="min-w-0 text-center">
                  <p title={projeto.nome} className="m-0 truncate text-xs font-semibold">{projeto.nome}</p>
                  <p className="m-0 mt-1 truncate text-[11px] text-[var(--projetos-muted)]">{TIPO[projeto.tipo_projeto] ?? "Projeto"}</p>
                </div>
              </motion.li>
            ))}
          </ul>
        ) : (
          <motion.ul aria-label="Projetos" {...entrada(0.05)} className="velo-projetos-list">
            {visiveis.map((projeto) => {
              const slug = slugDoProjeto(projeto);
              return (
                <li
                  key={projeto.id}
                  className="velo-projetos-row"
                  data-selecionado={selecionados.has(projeto.id) && projeto.user_id === user?.id}
                  style={{ zIndex: menuAberto === projeto.id ? 10 : undefined }}
                >
                  <button
                    type="button"
                    className="velo-projetos-open"
                    aria-label={`Abrir e configurar ${projeto.nome}`}
                    onClick={() => abrirEditor(projeto)}
                  />
                  {acoesDoProjeto(projeto)}
                  <LogoDoProjeto projeto={projeto} tamanho={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold">{projeto.nome}</span>
                    <span className="block truncate text-xs text-[var(--projetos-muted)]">
                      {TIPO[projeto.tipo_projeto] ?? "Projeto"}
                      {slug ? ` · /loja/${slug}` : ""}
                    </span>
                  </span>
                  <span className="hidden w-[76px] shrink-0 text-right text-xs text-[var(--projetos-muted)] sm:block">{dataCurta(quandoMexeu(projeto))}</span>
                  {menuDoProjeto(projeto)}
                </li>
              );
            })}
          </motion.ul>
        )}

        {!carregando && filtrados.length > quantos && (
          <div className="mt-6 flex justify-center">
            <button type="button" onClick={() => setQuantos((q) => q + POR_PAGINA)} className="velo-projetos-secondary">
              Carregar mais ({filtrados.length - quantos})
            </button>
          </div>
        )}
      </div>
    </section>
  );
};

export default ProjetosPage;

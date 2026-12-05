import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import GeneratedStoreEditorPage from "@/pages/GeneratedStoreEditorPage";
import VitrineEditorial, { LARGURA_DA_VITRINE } from "@/components/modelos-de-loja/VitrineEditorial";
import VitrineVariedades from "@/components/modelos-de-loja/VitrineVariedades";
import VitrineLeve from "@/components/modelos-de-loja/VitrineLeve";
import LojaModa from "@/components/modelos-de-loja/PaginasDaLojaModa";
import { montarMontagem } from "@/lib/montagemDaVitrine";
import { fetchUserProject } from "@/lib/userProjects";
import { vitrineDoProjeto, type VitrineDoAtlas } from "@/lib/vitrineDoProjeto";

/** Depois do fim da montagem: a vitrine aparece pronta, sem animação. */
const PRONTA = Number.MAX_SAFE_INTEGER;

/** A loja criada pelo Tilo, pronta e navegável (moda), escalada para a largura da tela. */
const VitrineSalva = ({ id, nome, vitrine }: { id: string; nome: string; vitrine: VitrineDoAtlas }) => {
  const navigate = useNavigate();
  const folha = useRef<HTMLDivElement>(null);
  const loja = useRef<HTMLDivElement>(null);
  const [medidas, setMedidas] = useState({ largura: 0, altura: 0 });
  const montagem = useMemo(() => montarMontagem(vitrine.dados), [vitrine]);

  useEffect(() => {
    const f = folha.current;
    const l = loja.current;
    if (!f || !l) return;
    const medir = () => setMedidas({ largura: f.clientWidth, altura: l.offsetHeight });
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(f);
    obs.observe(l);
    return () => obs.disconnect();
  }, []);

  // Tela larga: a loja estica até a borda. Tela estreita: desenha a 1200px e encolhe.
  const largura = Math.max(LARGURA_DA_VITRINE, medidas.largura);
  const escala = medidas.largura > 0 ? medidas.largura / largura : 0;

  return (
    <div className="flex h-[100dvh] flex-col bg-[#F5F5F4]">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-black/[0.07] bg-white px-4">
        <button
          type="button"
          onClick={() => navigate("/dashboard/projetos")}
          className="inline-flex h-9 items-center gap-1.5 rounded-[9px] px-2.5 text-[13.5px] font-medium text-[#3A3A3A] transition-colors hover:bg-black/[0.05]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.8} />
          Projetos
        </button>
        <span className="h-5 w-px bg-black/10" />
        <p className="min-w-0 truncate text-[14px] font-semibold text-[#141414]">{nome}</p>
        <span className="shrink-0 rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[12px] font-medium text-[#555]">Rascunho</span>
        <p className="ml-auto hidden text-[12.5px] text-[#8A8A8A] sm:block">Salvo em Projetos. Só você vê até publicar.</p>
      </header>
      <div ref={folha} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-white [scrollbar-width:thin]">
        <div style={{ height: medidas.altura * escala, opacity: escala > 0 ? 1 : 0 }} className="relative">
          <div ref={loja} style={{ width: largura, transform: `scale(${escala})`, transformOrigin: "top left" }} className="absolute left-0 top-0">
            {montagem.modelo === "vitrine-moda" ? (
              <LojaModa dados={vitrine.dados} montagem={montagem} largura={largura} chave={id} previa aoTrocarDePagina={() => folha.current?.scrollTo({ top: 0 })} />
            ) : montagem.modelo === "vitrine-leve" ? (
              <VitrineLeve dados={vitrine.dados} montagem={montagem} t={PRONTA} largura={largura} />
            ) : montagem.modelo === "vitrine-variedades" ? (
              <VitrineVariedades dados={vitrine.dados} montagem={montagem} t={PRONTA} largura={largura} />
            ) : (
              <VitrineEditorial dados={vitrine.dados} montagem={montagem} t={PRONTA} largura={largura} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Rota /minha-loja/editor/:projectId. Loja criada pelo Tilo (metadata.vitrineDoAtlas)
 * reabre como foi montada; os outros projetos seguem para o editor de sempre.
 */
const EditorDoProjeto = () => {
  const { projectId } = useParams();
  const [resultado, setResultado] = useState<{ id: string; nome: string; vitrine: VitrineDoAtlas | null } | null>(null);

  useEffect(() => {
    if (!projectId) return;
    let ativo = true;
    fetchUserProject(projectId)
      .then((projeto) => {
        if (ativo) setResultado({ id: projectId, nome: projeto?.nome ?? "", vitrine: vitrineDoProjeto(projeto) });
      })
      // Sem conseguir ler: o editor de sempre trata o erro do jeito dele.
      .catch(() => {
        if (ativo) setResultado({ id: projectId, nome: "", vitrine: null });
      });
    return () => {
      ativo = false;
    };
  }, [projectId]);

  if (!projectId) return <GeneratedStoreEditorPage />;
  if (!resultado || resultado.id !== projectId)
    return (
      <div className="grid h-[100dvh] place-items-center bg-[#F5F5F4]">
        <Loader2 className="h-5 w-5 animate-spin text-black/40" />
      </div>
    );
  if (resultado.vitrine) return <VitrineSalva id={resultado.id} nome={resultado.nome} vitrine={resultado.vitrine} />;
  return <GeneratedStoreEditorPage />;
};

export default EditorDoProjeto;

import { useState, type ReactNode } from "react";
import { CaretDown } from "@phosphor-icons/react";

const GRUPOS_FECHADOS_KEY = "velo:sidebar:grupos-fechados";

const lerGruposFechados = (): string[] => {
  try {
    const valor: unknown = JSON.parse(window.localStorage.getItem(GRUPOS_FECHADOS_KEY) ?? "[]");
    return Array.isArray(valor) ? valor.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

type SidebarGrupoProps = {
  id: string;
  titulo: string;
  recolhida: boolean;
  /** Botão opcional à direita do título (ex.: "+" de nova conversa). */
  acao?: ReactNode;
  children: ReactNode;
};

/*
  Grupo da sidebar com título que abre e fecha (seta ▾), como na referência.
  O que a pessoa fechou fica guardado no navegador. Com a sidebar recolhida
  o título some e os itens aparecem sempre.
*/
const SidebarGrupo = ({ id, titulo, recolhida, acao, children }: SidebarGrupoProps) => {
  const [aberto, setAberto] = useState(() => !lerGruposFechados().includes(id));
  const tituloId = `velo-sidebar-grupo-${id}`;
  const conteudoId = `${tituloId}-itens`;

  const alternar = () => {
    const proximo = !aberto;
    setAberto(proximo);
    try {
      const outros = lerGruposFechados().filter((grupo) => grupo !== id);
      window.localStorage.setItem(GRUPOS_FECHADOS_KEY, JSON.stringify(proximo ? outros : [...outros, id]));
    } catch {
      // Sem armazenamento, o grupo só não lembra o estado na próxima visita.
    }
  };

  return (
    <section className="velo-sidebar-group" aria-labelledby={tituloId}>
      {recolhida ? (
        <h2 id={tituloId} className="sr-only">{titulo}</h2>
      ) : (
        <div className="velo-sidebar-section-head">
          <h2 className="velo-sidebar-section-title">
            <button
              id={tituloId}
              type="button"
              className="velo-sidebar-section-toggle"
              aria-expanded={aberto}
              aria-controls={conteudoId}
              onClick={alternar}
            >
              <span>{titulo}</span>
              <CaretDown aria-hidden="true" size={10} weight="fill" className="velo-sidebar-section-caret" />
            </button>
          </h2>
          {acao}
        </div>
      )}
      {(recolhida || aberto) && <div id={conteudoId}>{children}</div>}
    </section>
  );
};

export default SidebarGrupo;

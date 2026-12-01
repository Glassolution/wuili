import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { BubbleChatIcon } from "hugeicons-react";
import { Link, useMatch } from "react-router-dom";
import { useAtlasChat } from "@/contexts/AtlasChatContext";
import { atlasRecentThreadsQueryKey, fetchRecentAtlasThreads } from "@/lib/atlasHistory";

const SidebarRecentAtlasChats = ({ userId }: { userId: string }) => {
  const { aberto, abrir, abrirConversa, novaConversa, threadId } = useAtlasChat();
  const paginaAtlas = useMatch("/dashboard/atlas/*");
  const conversaDaPagina = useMatch("/dashboard/atlas/:threadId")?.params.threadId;
  const conversaAtiva = aberto ? threadId : conversaDaPagina;
  const conversas = useQuery({
    queryKey: atlasRecentThreadsQueryKey(userId),
    queryFn: ({ signal }) => fetchRecentAtlasThreads(userId, signal),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  // Seção com rótulo simples, sem seta de abrir/fechar (como o "Projects" da referência, 29/11/2026).
  return (
    <section className="velo-sidebar-section" aria-labelledby="velo-sidebar-conversas">
      <div className="velo-sidebar-section-head">
        <h2 id="velo-sidebar-conversas" className="velo-sidebar-section-label">Conversas recentes</h2>
        <Link
          to="/dashboard/atlas"
          className="velo-sidebar-section-action"
          aria-label="Nova conversa com o Tilo"
          title="Nova conversa"
          onClick={(event) => {
            // Mesma regra dos links abaixo: na tela cheia a própria página abre a
            // conversa nova; no painel, ela abre no Tilo atual.
            if (paginaAtlas && !aberto) return;
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            novaConversa();
            abrir();
          }}
        >
          <Plus size={15} strokeWidth={1.7} aria-hidden="true" />
        </Link>
      </div>
      {conversas.data?.length ? (
        <ul className="velo-sidebar-links">
          {conversas.data.map(({ id, title }) => {
            const titulo = title.trim() || "Nova conversa";
            return (
              <li key={id}>
                <Link
                  to={`/dashboard/atlas/${id}`}
                  aria-current={conversaAtiva === id ? "true" : undefined}
                  title={titulo}
                  className="velo-sidebar-link velo-sidebar-recent-link"
                  onClick={(event) => {
                    // Na tela cheia, o link troca a conversa da própria página.
                    // No painel, os cliques comuns abrem a conversa pelo Tilo atual.
                    if (paginaAtlas && !aberto) return;
                    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    void abrirConversa(id);
                  }}
                >
                  <span className="velo-sidebar-nav-icon" aria-hidden="true">
                    <BubbleChatIcon size={16} strokeWidth={1.5} />
                  </span>
                  <span className="velo-sidebar-link-label">{titulo}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="velo-sidebar-recent-status" role="status">
          {conversas.isPending ? "Carregando conversas…" : conversas.isError ? "Não foi possível carregar as conversas." : "Nenhuma conversa com o Tilo ainda."}
        </p>
      )}
    </section>
  );
};

export default SidebarRecentAtlasChats;

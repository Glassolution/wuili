import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { WorkPage } from "@/components/admin/work/WorkPage";
import { MemberBadge, UpdateComposer, UpdateKindBadge, WorkEmpty, WorkNotInstalled } from "@/components/admin/work/WorkParts";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  UPDATE_KIND_LABEL,
  deleteUpdate,
  isWorkNotInstalled,
  memberName,
  todayInBelem,
  useWorkMembers,
  useWorkRealtime,
  useWorkUpdates,
  workKeys,
  type WorkUpdateKind,
} from "@/lib/adminWork";

type Filter = "todas" | WorkUpdateKind | "minhas";

const dayLabel = (day: string, today: string) => {
  if (day === today) return "Hoje";
  const yesterday = todayInBelem(new Date(Date.now() - 24 * 60 * 60_000));
  if (day === yesterday) return "Ontem";
  const [year, month, date] = day.split("-").map(Number);
  const label = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(
    new Date(Date.UTC(year, month - 1, date, 12)),
  );
  return label.charAt(0).toUpperCase() + label.slice(1);
};

const timeOf = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const readFilter = (params: URLSearchParams): Filter => {
  if (params.get("autor") === "eu") return "minhas";
  const tipo = params.get("tipo");
  return tipo && tipo in UPDATE_KIND_LABEL ? (tipo as WorkUpdateKind) : "todas";
};

/** Mural da equipe: o que andou, decisões, bloqueios e conquistas, por dia. */
const AdminWorkUpdatesPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  useWorkRealtime();
  const members = useWorkMembers();
  const updates = useWorkUpdates();
  const [params, setParams] = useSearchParams();
  const filter = readFilter(params);
  const myName = memberName(members.data, user?.id) ?? user?.email?.split("@")[0] ?? "Você";

  const groups = useMemo(() => {
    const list = (updates.data ?? []).filter((update) =>
      filter === "todas" ? true : filter === "minhas" ? update.author_id === user?.id : update.kind === filter,
    );
    const map = new Map<string, typeof list>();
    for (const update of list) {
      const day = todayInBelem(new Date(update.created_at));
      map.set(day, [...(map.get(day) ?? []), update]);
    }
    return [...map.entries()];
  }, [updates.data, filter, user?.id]);

  const setFilter = (value: Filter) => {
    const next = new URLSearchParams();
    if (value === "minhas") next.set("autor", "eu");
    else if (value !== "todas") next.set("tipo", value);
    setParams(next, { replace: true });
  };

  const remove = async (id: string) => {
    if (!window.confirm("Apagar esta atualização?")) return;
    try {
      await deleteUpdate(id);
      await queryClient.invalidateQueries({ queryKey: workKeys.updates });
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para apagar");
    }
  };

  const today = todayInBelem();
  const notInstalled = isWorkNotInstalled(updates.error);
  const options: Array<{ value: Filter; label: string }> = [
    { value: "todas", label: "Todas" },
    ...(Object.keys(UPDATE_KIND_LABEL) as WorkUpdateKind[]).map((kind) => ({ value: kind, label: UPDATE_KIND_LABEL[kind] })),
    { value: "minhas", label: "Minhas" },
  ];

  return (
    <AdminShell active="work" userId={user?.id ?? "admin"} fullBleed>
      <WorkPage title={filter === "minhas" ? "Minhas atualizações" : "Atualizações"}>
        {notInstalled ? (
          <WorkNotInstalled />
        ) : (
          <>
            <div className="nt-viewbar">
              <div role="tablist" aria-label="Filtrar atualizações" className="nt-views">
                {options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={filter === option.value}
                    className="nt-view"
                    onClick={() => setFilter(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <UpdateComposer authorId={user?.id} authorName={myName} />
            <div className="nt-divider" />

            {updates.isLoading ? (
              <p className="nt-placeholder">Carregando…</p>
            ) : groups.length === 0 ? (
              <WorkEmpty
                title="Nada por aqui"
                text="Escreva acima o que andou: a equipe vê na hora, aqui e no início do Work."
              />
            ) : (
              groups.map(([day, items]) => (
                <section key={day} className="nt-section" aria-label={dayLabel(day, today)}>
                  <h2 className="nt-h3">{dayLabel(day, today)}</h2>
                  <ul className="nt-feed">
                    {items.map((update) => (
                      <li key={update.id} className="nt-feed-item">
                        <div className="nt-feed-head">
                          <MemberBadge members={members.data} id={update.author_id} />
                          <span className="nt-row-meta">{timeOf(update.created_at)}</span>
                          <UpdateKindBadge kind={update.kind} />
                          {update.author_id === user?.id ? (
                            <button
                              type="button"
                              className="nt-icon-btn nt-feed-delete"
                              aria-label="Apagar atualização"
                              onClick={() => void remove(update.id)}
                            >
                              <Trash2 aria-hidden="true" size={14} strokeWidth={1.5} absoluteStrokeWidth />
                            </button>
                          ) : null}
                        </div>
                        <p className="nt-feed-body">{update.body}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </>
        )}
      </WorkPage>
    </AdminShell>
  );
};

export default AdminWorkUpdatesPage;

import type { Db } from "./dados.ts";
import type { Proposta, Resultado } from "./confirmacoes.ts";
import { lerEstadoMl, pendenciaDoEstadoMl, sincronizarEstadoMl, type ClienteEstadoMl } from "./estadoMl.ts";

/** Read only at ML: no uncertain command is ever resent. Current state proves only the observed outcome. */
export async function conferirResultadoIncerto(db: Db, userId: string, proposta: Proposta,
  deps: Partial<ClienteEstadoMl> = {}): Promise<Resultado | null> {
  const { data: anuncio, error } = await db.from("user_publications").select("*")
    .eq("id", proposta.publication_id).eq("user_id", userId).maybeSingle();
  if (error || !anuncio?.ml_item_id || anuncio.ml_item_id !== proposta.snapshot.ml_item_id) {
    throw new Error("Não consegui conferir o resultado anterior deste anúncio. Nenhuma alteração foi enviada.");
  }
  const vivo = await lerEstadoMl(db, userId, anuncio.ml_item_id, deps);
  await sincronizarEstadoMl(db, userId, anuncio, vivo);
  let confirmado = false;
  if (!pendenciaDoEstadoMl(vivo)) {
    const alvo = proposta.action === "pausar_anuncio" ? "paused"
      : proposta.action === "reativar_anuncio" ? "active" : proposta.action === "encerrar_anuncio" ? "closed" : null;
    if (alvo) confirmado = vivo.status === alvo;
    if (proposta.action === "editar_anuncio") {
      // A GET of the item does not verify description; keep that outcome uncertain.
      const p = proposta.params;
      confirmado = p.descricao === undefined && (p.preco !== undefined || p.titulo !== undefined) &&
        (p.preco === undefined || vivo.price === p.preco) && (p.titulo === undefined || vivo.title === p.titulo);
    }
  }
  console.info("tilo reconciliacao GET", JSON.stringify({ userId, proposta_id: proposta.id,
    ml_item_id: vivo.id, status: vivo.status, sub_status: vivo.sub_status, tags: vivo.tags ?? null,
    confirmado, horario: new Date().toISOString() }));
  return confirmado ? { ok: true, message: "O resultado anterior foi conferido no Mercado Livre. Nenhuma ação foi reenviada.",
    reconciliacao: { status: vivo.status, sub_status: vivo.sub_status, tags: vivo.tags ?? null,
      conferido_em: new Date().toISOString(), resultado_anterior: proposta.result } } : null;
}
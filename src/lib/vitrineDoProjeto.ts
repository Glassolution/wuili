/*
  Loja criada pelo Tilo guardada no projeto (metadata.vitrineDoAtlas).

  A Vitrine moda e a Vitrine editorial ainda não são templates do editor
  (GeneratedStoreEditorPage): abrir o projeto lá mostraria outra loja. Por isso
  a construção (construcaoDaLoja.ts) grava os dados da vitrine montada e
  EditorDoProjeto reabre exatamente ela.
*/

import type { DadosDoPalco } from "@/lib/palcoDoSite";
import type { UserProject } from "@/lib/userProjects";

export type VitrineDoAtlas = { modelo: string; dados: DadosDoPalco };

/** A vitrine montada pelo Tilo, se o projeto tiver uma válida. */
export function vitrineDoProjeto(projeto: Pick<UserProject, "metadata"> | null): VitrineDoAtlas | null {
  const meta = projeto?.metadata;
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const v = (meta as Record<string, unknown>).vitrineDoAtlas;
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { modelo, dados } = v as { modelo?: unknown; dados?: unknown };
  // O modelo gravado não decide nada (as primeiras lojas gravaram "loja-2" por engano):
  // a vitrine é escolhida pelos dados (montarMontagem). Basta ter os dados da montagem.
  if (typeof modelo !== "string" || !dados || typeof dados !== "object") return null;
  const d = dados as Partial<DadosDoPalco>;
  if (typeof d.nome !== "string" || !Array.isArray(d.menu) || !Array.isArray(d.itens)) return null;
  return { modelo, dados: d as DadosDoPalco };
}

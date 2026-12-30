import { useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useAdminTabActive } from "@/components/admin/adminLayoutContext";

/**
 * Telas do admin cuja aba interna mora na URL (`?aba=`). A sidebar aponta para
 * essas abas e a tela troca de aba sem remontar: busca, texto digitado e
 * rolagem continuam como estavam (ver `chaveDaBusca` no AdminLayout).
 */
export const TELAS_COM_ABA_NA_URL = new Set([
  "/admin/suporte",
  "/admin/usuarios",
  "/admin/reembolsos",
  "/admin/comissoes",
  "/admin/carteira-c7",
  "/admin/catalogo-c7",
  "/admin/assistente-ia",
  "/admin/central-de-ajuda",
]);

/** O que da busca da URL obriga a tela a reabrir: tudo, menos a `aba` das telas acima. */
export const chaveDaBusca = (pathname: string, search: string) => {
  if (!TELAS_COM_ABA_NA_URL.has(pathname)) return search;
  const params = new URLSearchParams(search);
  params.delete("aba");
  return params.toString();
};

/**
 * Aba da tela, lida da URL. A primeira da lista é a padrão e fica fora da URL.
 * Com a tela escondida a URL é de outra página, então vale a última aba vista.
 */
export const useAdminAba = <T extends string>(abas: readonly [T, ...T[]]) => {
  const [params, setParams] = useSearchParams();
  const visivel = useAdminTabActive();
  const pedida = params.get("aba");
  const daUrl = abas.find((id) => id === pedida) ?? abas[0];
  const ultima = useRef<T>(daUrl);
  if (visivel) ultima.current = daUrl;

  const trocar = (id: T) => {
    const next = new URLSearchParams(params);
    if (id === abas[0]) next.delete("aba");
    else next.set("aba", id);
    setParams(next, { replace: true });
  };

  return [ultima.current, trocar] as const;
};

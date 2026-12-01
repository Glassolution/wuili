import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Plug01Icon } from "hugeicons-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { startMercadoLivreOAuth } from "@/lib/mercadoLivreOAuth";
import { veloToast } from "@/components/ui/velo-toast";

/*
  Bandeja da caixa do Tilo na Início (30/11/2026, pedido do dono: os três botões
  só navegavam). Aqui fica o único que abre um painel, "Integrações": estado real
  da conexão com o Mercado Livre e o botão de conectar. "Escolher produto" e
  "Produtos" só disparam o Tilo e vivem na própria página.
*/

const CLASSE_DO_BOTAO =
  "velo-home-bandeja flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 text-[14px] text-[#3F3F46]";

/** Painel preso ao botão: fecha ao clicar fora ou com Esc. */
function PainelDaBandeja({
  aberto,
  aoFechar,
  ancoraRef,
  largura,
  rotulo,
  alinhar = "esquerda",
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  ancoraRef: React.RefObject<HTMLDivElement>;
  largura: number;
  rotulo: string;
  /** Integrações fica à direita da bandeja: o painel abre para a esquerda para não sair da tela. */
  alinhar?: "esquerda" | "direita";
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (!aberto) return;
    const aoClicarFora = (event: PointerEvent) => {
      if (event.target instanceof Node && ancoraRef.current?.contains(event.target)) return;
      aoFechar();
    };
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") aoFechar();
    };
    window.addEventListener("pointerdown", aoClicarFora);
    window.addEventListener("keydown", aoTeclar);
    return () => {
      window.removeEventListener("pointerdown", aoClicarFora);
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [aberto, aoFechar, ancoraRef]);

  return (
    <AnimatePresence>
      {aberto && (
        <motion.div
          role="dialog"
          aria-label={rotulo}
          initial={reduceMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: reduceMotion ? 0 : 0.14, ease: "easeOut" }}
          className={`absolute ${alinhar === "direita" ? "right-0" : "left-0"} top-[calc(100%+8px)] z-50 max-w-[calc(100vw-48px)] rounded-[16px] border border-[#E4E4E7] bg-white p-1.5`}
          style={{ width: largura, boxShadow: "0 12px 32px rgba(17,17,20,0.12)" }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

type EstadoDoMl =
  | { tipo: "conectado"; apelido: string | null }
  | { tipo: "expirado"; apelido: string | null }
  | { tipo: "desconectado" };

/**
 * "Integrações": estado real do Mercado Livre (`user_integrations`). Conexão
 * com `refresh_failed_at` está morta (o ML recusou renovar) e pede reconectar.
 */
export function TiloIntegracoes() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [conectando, setConectando] = useState(false);
  const ancoraRef = useRef<HTMLDivElement>(null);

  const estado = useQuery({
    queryKey: ["tilo-bandeja-ml", user?.id],
    enabled: Boolean(user?.id),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<EstadoDoMl> => {
      const { data, error } = await supabase
        .from("user_integrations")
        .select("access_token,ml_nickname,refresh_failed_at")
        .eq("user_id", user!.id)
        .eq("platform", "mercadolivre")
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data?.access_token) return { tipo: "desconectado" };
      if (data.refresh_failed_at) return { tipo: "expirado", apelido: data.ml_nickname };
      return { tipo: "conectado", apelido: data.ml_nickname };
    },
  });

  useEffect(() => {
    if (aberto) void estado.refetch();
    // Só ao abrir: confere de novo quem acabou de conectar em outra aba.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const conectar = async () => {
    if (conectando) return;
    setConectando(true);
    try {
      await startMercadoLivreOAuth({ novaAba: true });
    } catch (erro) {
      veloToast.error(erro instanceof Error ? erro.message : "Não foi possível abrir a conexão com o Mercado Livre");
    } finally {
      setConectando(false);
    }
  };

  const ml = estado.data;
  const cor =
    ml?.tipo === "conectado" ? "#16A34A" : ml?.tipo === "expirado" ? "#D97706" : ml ? "#A1A1AA" : "transparent";
  const texto = estado.isLoading
    ? "Verificando…"
    : estado.isError
      ? "Não consegui verificar agora"
      : ml?.tipo === "conectado"
        ? ml.apelido
          ? `Conectado como ${ml.apelido}`
          : "Conectado"
        : ml?.tipo === "expirado"
          ? "A conexão expirou. Conecte de novo para publicar."
          : "Não conectado. Conecte para o Tilo publicar.";

  return (
    <div ref={ancoraRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => setAberto((atual) => !atual)}
        className={CLASSE_DO_BOTAO}
      >
        <span className="relative flex">
          <Plug01Icon size={17} strokeWidth={1.5} aria-hidden="true" />
          {ml && ml.tipo !== "desconectado" ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-[#F7F7F8]"
              style={{ background: cor }}
            />
          ) : null}
        </span>
        Integrações
      </button>
      <PainelDaBandeja
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        ancoraRef={ancoraRef}
        largura={340}
        rotulo="Integrações"
        alinhar="direita"
      >
        <div className="flex items-center gap-3 rounded-[12px] px-2.5 py-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FFF159]">
            <img src="/brand/mercado-livre-transparente.png" alt="" className="h-7 w-7 object-contain" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-medium text-[#18181B]">Mercado Livre</span>
            <span className="flex items-start gap-1.5 text-[12px] leading-[16px] text-[#71717A]">
              {ml ? <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: cor }} /> : null}
              <span>{texto}</span>
            </span>
          </span>
          {ml && ml.tipo !== "conectado" ? (
            <button
              type="button"
              onClick={() => void conectar()}
              disabled={conectando}
              className="velo-home-enviar h-8 shrink-0 rounded-full bg-[#2563EB] px-3 text-[13px] font-medium text-white disabled:opacity-60"
            >
              {conectando ? "Abrindo…" : ml.tipo === "expirado" ? "Reconectar" : "Conectar"}
            </button>
          ) : null}
        </div>
        <div className="mt-1 border-t border-[#F0F0F2] pt-1">
          <button
            type="button"
            onClick={() => {
              setAberto(false);
              navigate("/dashboard/conexoes");
            }}
            className="velo-home-menu-item flex h-9 w-full items-center rounded-[10px] px-2.5 text-left text-[14px] text-[#3F3F46]"
          >
            Ver todas as conexões
          </button>
        </div>
      </PainelDaBandeja>
    </div>
  );
}

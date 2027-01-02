import type React from "react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { AnimatePresence, motion } from "framer-motion";
import { Cancel01Icon, Tick02Icon } from "hugeicons-react";
import { toast as sonnerToast, Toaster as SonnerToaster } from "sonner";
import { VeloLoadingScreen } from "@/components/ui/velo-loading-screen";
import { RostoDoTilo, type ExpressaoDoTilo } from "@/components/tilo/RostoDoTilo";

type ToastId = ReturnType<typeof sonnerToast.message>;

type ToastAction = {
  label: string;
  onClick: () => void;
};

type VeloToastOptions = {
  id?: ToastId;
  action?: ToastAction;
  duration?: number;
  fullscreen?: boolean;
  minDuration?: number;
};

type FullscreenToast = {
  id: ToastId;
  message: string;
  visibleAt: number;
  minDuration: number;
};

const fullscreenListeners = new Set<() => void>();
let fullscreenToast: FullscreenToast | null = null;
let fullscreenSequence = 0;

const emitFullscreenChange = () => fullscreenListeners.forEach((listener) => listener());

const setFullscreenToast = (toast: FullscreenToast | null) => {
  fullscreenToast = toast;
  emitFullscreenChange();
};

const subscribeToFullscreenToast = (listener: () => void) => {
  fullscreenListeners.add(listener);
  return () => fullscreenListeners.delete(listener);
};

const getFullscreenToast = () => fullscreenToast;

const getFullscreenDelay = (id: ToastId) => {
  if (!fullscreenToast || fullscreenToast.id !== id) return 0;
  return Math.max(0, fullscreenToast.minDuration - (Date.now() - fullscreenToast.visibleAt));
};

const dismissFullscreenToast = (id?: ToastId) => {
  if (!fullscreenToast || (id !== undefined && fullscreenToast.id !== id)) return false;
  setFullscreenToast(null);
  return true;
};

/*
  Notificações da Velo (22/12/2026, pedido do dono): pílula azul no topo da tela
  com o rosto do Tilo à esquerda. O tipo aparece num selo no canto do Tilo:
  anel girando (carregando), check verde (deu certo), X vermelho (erro).
*/
type StatusDoTilo = "loading" | "success" | "error" | "info";

const EXPRESSAO_DO_AVISO: Record<StatusDoTilo, ExpressaoDoTilo> = { loading: "pensando", success: "feliz", error: "desculpa", info: "ouvindo" };

const TiloDoAviso = ({ status }: { status: StatusDoTilo }) => (
  <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#2563EB]">
    <RostoDoTilo expressao={EXPRESSAO_DO_AVISO[status]} largura={23} pisca={false} className="!m-0" />
    {status === "loading" && (
      <span
        aria-hidden
        className="absolute -inset-[3px] animate-spin rounded-full border-2 border-white/25 border-t-white"
      />
    )}
    {status === "success" && (
      <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#16A34A] ring-2 ring-[#2563EB]">
        <Tick02Icon size={10} strokeWidth={3} className="!m-0 text-white" />
      </span>
    )}
    {status === "error" && (
      <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#DC2626] ring-2 ring-[#2563EB]">
        <Cancel01Icon size={10} strokeWidth={3} className="!m-0 text-white" />
      </span>
    )}
  </span>
);

const LoadingIcon = () => <TiloDoAviso status="loading" />;
const SuccessIcon = () => <TiloDoAviso status="success" />;
const ErrorIcon = () => <TiloDoAviso status="error" />;
const InfoIcon = () => <TiloDoAviso status="info" />;

// Também valem para quem chama o `toast` do sonner direto, sem passar pelo veloToast.
const ICONES_DO_TILO = {
  loading: <LoadingIcon />,
  success: <SuccessIcon />,
  error: <ErrorIcon />,
  info: <InfoIcon />,
  warning: <InfoIcon />,
};

export const veloToast = {
  loading: (message: string, options?: VeloToastOptions) => {
    if (options?.fullscreen) {
      const id = options.id ?? `velo-fullscreen-${++fullscreenSequence}`;
      setFullscreenToast({
        id,
        message,
        visibleAt: Date.now(),
        minDuration: options.minDuration ?? 3000,
      });
      return id;
    }

    // Sem `icon` aqui: o sonner 1.7 deixa vazio o ícone de um toast de carregamento
    // que traz ícone próprio. O Tilo girando vem de `icons.loading` do Toaster.
    return sonnerToast.loading(message, {
      id: options?.id,
      duration: Number.POSITIVE_INFINITY,
      action: options?.action,
    });
  },
  success: (message: string, options?: VeloToastOptions) =>
    sonnerToast.success(message, {
      id: options?.id,
      icon: <SuccessIcon />,
      duration: options?.duration ?? 4500,
      action: options?.action,
    }),
  error: (message: string, options?: VeloToastOptions) =>
    sonnerToast.error(message, {
      id: options?.id,
      icon: <ErrorIcon />,
      duration: options?.duration ?? 5000,
      action: options?.action,
    }),
  info: (message: string, options?: VeloToastOptions) =>
    sonnerToast.message(message, {
      id: options?.id,
      icon: <InfoIcon />,
      duration: options?.duration ?? 4500,
      action: options?.action,
    }),
  waitForMinimum: (id: ToastId) =>
    new Promise<void>((resolve) => window.setTimeout(resolve, getFullscreenDelay(id))),
  dismiss: (id?: ToastId) => {
    const dismissedFullscreen = dismissFullscreenToast(id);
    if (!dismissedFullscreen || id === undefined) sonnerToast.dismiss(id);
  },
};

export const toast = veloToast;

export const useLoadingToast = (active: boolean, message: string) => {
  const toastIdRef = useRef<ToastId | undefined>(undefined);

  useEffect(() => {
    if (active) {
      if (!toastIdRef.current) {
        toastIdRef.current = veloToast.loading(message);
      }
      return;
    }

    if (toastIdRef.current) {
      veloToast.dismiss(toastIdRef.current);
      toastIdRef.current = undefined;
    }
  }, [active, message]);

  useEffect(() => {
    return () => {
      if (toastIdRef.current) {
        veloToast.dismiss(toastIdRef.current);
      }
    };
  }, []);
};

type ToasterProps = React.ComponentProps<typeof SonnerToaster>;

export const VeloToaster = (props: ToasterProps) => {
  const { theme = "system" } = useTheme();
  const activeFullscreenToast = useSyncExternalStore(
    subscribeToFullscreenToast,
    getFullscreenToast,
    getFullscreenToast
  );

  return (
    <>
      <SonnerToaster
        theme={theme as ToasterProps["theme"]}
        position="top-center"
        offset={16}
        expand={false}
        closeButton={false}
        icons={ICONES_DO_TILO}
        // No celular (até 600px) o sonner usa largura 100% com recuo à esquerda e
        // a fila vazava 16px pela direita: aqui ela fica entre os dois recuos.
        className="[@media(max-width:600px)]:!left-4 [@media(max-width:600px)]:!right-4 [@media(max-width:600px)]:!w-auto"
        toastOptions={{
          classNames: {
            // Pílula do tamanho do texto, centralizada com margem automática: o
            // transform fica livre para as animações de entrada do sonner.
            toast:
              "group toast !left-0 !right-0 !mx-auto !w-max max-w-[min(calc(100vw-32px),560px)] !rounded-full !border !border-white/15 !bg-[#2563EB] !py-2 !pl-2 !pr-5 !shadow-[0_12px_32px_-8px_rgba(37,99,235,0.6)] !backdrop-blur-0 flex items-center !gap-3",
            title: "!text-[14px] !font-medium !leading-[18px] !text-white",
            description: "hidden",
            icon: "relative z-[1] !m-0 !h-8 !w-8 shrink-0",
            actionButton:
              "!relative !z-[1] !ml-1 !h-8 !rounded-full !bg-white !px-3.5 !py-0 !text-[13px] !font-semibold !leading-[18px] !text-[#2563EB] hover:!bg-white/90",
            cancelButton: "hidden",
            closeButton: "hidden",
          },
        }}
        {...props}
      />

      <AnimatePresence>
        {activeFullscreenToast && (
          <motion.div
            key={String(activeFullscreenToast.id)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-white px-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            role="status"
            aria-live="polite"
            aria-label={activeFullscreenToast.message}
            data-velo-toast="fullscreen"
          >
            {/*
              Antes era a pílula preta com spinner. Agora reusa a tela de
              carregamento da marca — mesma identidade do carregamento de rota,
              com a logo atual vinda do componente compartilhado.
            */}
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.99, y: -6 }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="w-full"
            >
              <VeloLoadingScreen message={activeFullscreenToast.message} fill={false} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

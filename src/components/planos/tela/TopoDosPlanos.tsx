import { type ReactNode, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, LogOut } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

/*
  Barra do topo da tela de planos, nas medidas da referência do dono (30/12/2026):
  48px de altura, logo no centro, bandeira e avatar quadrado cinza à direita.
*/
const Menu = ({ rotulo, gatilho, children }: { rotulo: string; gatilho: (aberto: boolean) => ReactNode; children: ReactNode }) => {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (evento: PointerEvent) => {
      if (!raiz.current?.contains(evento.target as Node)) setAberto(false);
    };
    const esc = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAberto(false);
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        onClick={() => setAberto((valor) => !valor)}
        aria-expanded={aberto}
        aria-label={rotulo}
        className="flex h-11 min-w-11 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]"
      >
        {gatilho(aberto)}
      </button>
      {aberto && (
        <div className="absolute right-0 top-[46px] w-[260px] rounded-xl border border-[#DDE5F0] bg-white p-1.5 text-[#04204F] shadow-[0_18px_44px_-18px_rgba(4,32,79,0.38)]">
          {children}
        </div>
      )}
    </div>
  );
};

const Bandeira = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
    <circle cx="10" cy="10" r="10" fill="#229E45" />
    <path d="M10 3.4 18 10l-8 6.6L2 10z" fill="#F8E509" />
    <circle cx="10" cy="10" r="3.7" fill="#2B49A3" />
    <path d="M6.7 9.1c2.4-.4 4.9.3 6.7 2" stroke="#fff" strokeWidth=".9" fill="none" />
  </svg>
);

const TopoDosPlanos = ({ email }: { email: string }) => {
  const { signOut } = useAuth();

  const sair = async () => {
    try {
      await signOut();
    } catch {
      // Sessão já inválida no servidor: segue para o login do mesmo jeito.
    }
    window.location.replace("/login");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E3E7EE] bg-white">
      <div className="relative flex h-12 items-center px-4 sm:justify-center sm:px-6">
        <span className="flex items-center gap-2">
          <img src="/landing/logo-96.webp" alt="" width={28} height={28} className="h-7 w-7 object-contain" />
          <span className="[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif] text-[25px] font-semibold leading-none tracking-[-0.035em] text-[#04204F]">Velo</span>
        </span>

        {/* Saída da conta: sem ela, quem entrou no e-mail errado ficaria preso aqui. */}
        <div className="absolute right-3 flex items-center gap-0.5 sm:right-5 sm:gap-1.5">
          <Menu
            rotulo="Idioma e moeda"
            gatilho={(aberto) => (
              <span className="flex items-center gap-1 text-[#04204F]">
                <Bandeira />
                <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" className={`transition-transform ${aberto ? "rotate-180" : ""}`} />
              </span>
            )}
          >
            <p className="flex items-center gap-2.5 px-3 py-2.5 text-[14px] font-medium">
              <Bandeira />
              <span className="whitespace-nowrap">Português, em reais</span>
              <Check size={16} aria-hidden="true" className="ml-auto text-[#2563EB]" />
            </p>
          </Menu>
          <Menu
            rotulo="Sua conta"
            gatilho={() => (
              <span className="flex size-8 items-center justify-center rounded-[6px] bg-[#6E7883] text-[14px] text-white">
                {(email.slice(0, 2) || "V").toUpperCase()}
              </span>
            )}
          >
            <p className="truncate px-3 py-2 text-[13px] text-[#52627C]">{email}</p>
            <button
              type="button"
              onClick={() => void sair()}
              className="flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[15px] font-medium hover:bg-[#F1F5FB]"
            >
              <LogOut size={17} aria-hidden="true" />
              Sair da conta
            </button>
          </Menu>
        </div>
      </div>
    </header>
  );
};

export default TopoDosPlanos;

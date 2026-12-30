import tiloAcenando from "@/assets/mascote/acenando.webp";

/** O rosto do Tilo recortado em círculo. O recorte acompanha o tamanho. */
export const RostoDoTilo = ({ tamanho, className = "" }: { tamanho: number; className?: string }) => (
  <span aria-hidden="true" className={`relative block shrink-0 overflow-hidden rounded-full bg-[rgb(226,236,255)] ${className}`} style={{ width: tamanho, height: tamanho }}>
    <img src={tiloAcenando} alt="" loading="lazy" decoding="async" className="absolute max-w-none" style={{ width: tamanho * 1.4, left: tamanho * -0.26, top: tamanho * 0.03 }} />
  </span>
);

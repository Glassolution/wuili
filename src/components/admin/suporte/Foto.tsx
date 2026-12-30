import { useState } from "react";
import { IconePessoa } from "@/components/admin/AdminSidebarIcons";
import "@/styles/admin-suporte-caixa.css";

/** Foto do cliente; sem foto (ou se ela falhar), uma silhueta. */
export const Foto = ({ image }: { image: string | null }) => {
  const [falhou, setFalhou] = useState<string | null>(null);
  return (
    <span className="cx-foto">
      {image && image !== falhou ? <img src={image} alt="" onError={() => setFalhou(image)} /> : <IconePessoa aria-hidden="true" />}
    </span>
  );
};

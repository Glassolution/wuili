import { useState } from "react";
import { IconePessoa } from "@/components/admin/AdminSidebarIcons";
import "@/styles/admin-suporte-caixa.css";

/** Foto do cliente; sem foto (ou se ela falhar), uma silhueta. */
export const Foto = ({ image }: { image: string | null }) => {
  const [falhou, setFalhou] = useState<string | null>(null);
  return (
    <span className="cx-foto">
      {/* tamanho no próprio elemento: sem o CSS, a foto não passa do tamanho do círculo */}
      {image && image !== falhou ? (
        <img src={image} alt="" width={40} height={40} style={{ maxWidth: "100%", aspectRatio: "1 / 1", objectFit: "cover" }} onError={() => setFalhou(image)} />
      ) : <IconePessoa aria-hidden="true" />}
    </span>
  );
};

/**
 * Ícones da barra inferior do celular (19/12/2026).
 *
 * Desenho da referência de app de compras que o dono mandou: contorno grosso e
 * arredondado, todos na mesma grade 24×24 e no mesmo traço. Ordem a pedido do
 * dono: casa, catálogo (caixa), pedidos (comprovante), menu de três listras e o
 * ícone de IA colorido. O ícone
 * de IA é um desenho próprio do Tilo (faísca em degradê azul), não a marca da
 * referência.
 */

export type MobileNavIconProps = {
  size?: number;
};

const baseProps = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none" as const,
  xmlns: "http://www.w3.org/2000/svg",
  "aria-hidden": true,
});

const strokeProps = {
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Início: casa de cantos redondos com a porta aberta na base. */
export const NavHomeIcon = ({ size = 28 }: MobileNavIconProps) => (
  <svg {...baseProps(size)}>
    <path
      {...strokeProps}
      d="M3.75 10.4 11.1 4.3a1.4 1.4 0 0 1 1.8 0l7.35 6.1v8.85a1.5 1.5 0 0 1-1.5 1.5H15v-5.1a1.4 1.4 0 0 0-1.4-1.4h-3.2A1.4 1.4 0 0 0 9 15.65v5.1H5.25a1.5 1.5 0 0 1-1.5-1.5z"
    />
  </svg>
);

/** Catálogo: caixa de produto fechada (o estoque da Velo, de onde a pessoa escolhe o que vender). */
export const NavCatalogIcon = ({ size = 28 }: MobileNavIconProps) => (
  <svg {...baseProps(size)}>
    <path {...strokeProps} d="M12 3.2 19.8 7v9.9L12 20.8 4.2 16.9V7z" />
    <path {...strokeProps} d="M4.4 7.1 12 11l7.6-3.9M12 11v9.6M8.1 5.1l7.7 3.9" />
  </svg>
);

/** Pedidos: comprovante com a borda de baixo picotada. O número vai num selo desenhado pelo item da barra. */
export const NavOrdersIcon = ({ size = 28 }: MobileNavIconProps) => (
  <svg {...baseProps(size)}>
    <path {...strokeProps} d="M5.5 4.6c0-.6.5-1.1 1.1-1.1h10.8c.6 0 1.1.5 1.1 1.1v15.9l-2.25-1.5-2.25 1.5-2-1.5-2 1.5-2.25-1.5-2.25 1.5z" />
    <path {...strokeProps} d="M9 8.5h6M9 12h6M9 15.5h3.5" />
  </svg>
);

/** Menu: três listras, abrem as outras opções (conta, plano, publicações, configurações...). */
export const NavMenuIcon = ({ size = 28 }: MobileNavIconProps) => (
  <svg {...baseProps(size)}>
    <path {...strokeProps} d="M4 6.5h16M4 12h16M4 17.5h16" />
  </svg>
);

/** Tilo: faísca em degradê azul, no lugar do ícone colorido de IA da referência. */
export const NavAtlasIcon = ({ size = 28 }: MobileNavIconProps) => (
  <svg {...baseProps(size)}>
    <defs>
      <linearGradient id="velo-nav-tilo" x1="3" y1="21" x2="21" y2="3" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#1D4ED8" />
        <stop offset="0.55" stopColor="#2563EB" />
        <stop offset="1" stopColor="#38BDF8" />
      </linearGradient>
    </defs>
    <path
      fill="url(#velo-nav-tilo)"
      d="M10.2 3.6c.3-.9 1.6-.9 1.9 0l1.2 3.6a4 4 0 0 0 2.5 2.5l3.6 1.2c.9.3.9 1.6 0 1.9l-3.6 1.2a4 4 0 0 0-2.5 2.5l-1.2 3.6c-.3.9-1.6.9-1.9 0L9 16.5a4 4 0 0 0-2.5-2.5l-3.6-1.2c-.9-.3-.9-1.6 0-1.9l3.6-1.2A4 4 0 0 0 9 7.2z"
    />
    <path fill="#38BDF8" d="M18.6 2.4c.1-.4.7-.4.8 0l.4 1.2c.1.3.3.5.6.6l1.2.4c.4.1.4.7 0 .8l-1.2.4c-.3.1-.5.3-.6.6l-.4 1.2c-.1.4-.7.4-.8 0l-.4-1.2a1 1 0 0 0-.6-.6l-1.2-.4c-.4-.1-.4-.7 0-.8l1.2-.4c.3-.1.5-.3.6-.6z" />
  </svg>
);

import type { ReactNode } from "react";
import { Check } from "lucide-react";

/**
 * Peças de página do modo Work, no desenho de um app de anotações: título
 * grande, lista de propriedades (ícone, rótulo cinza, valor), etiquetas
 * coloridas e itens com caixa de marcar.
 */

export type WorkProperty = { icon: ReactNode; label: string; value: ReactNode };

export const WorkPage = ({
  title,
  width = "doc",
  actions,
  properties,
  propertiesBeside = false,
  layer,
  children,
}: {
  title: ReactNode;
  width?: "doc" | "wide";
  actions?: ReactNode;
  properties?: WorkProperty[];
  /** propriedades à direita do título, em vez de embaixo dele */
  propertiesBeside?: boolean;
  /** camada por cima da página inteira (o desenho da nota) */
  layer?: ReactNode;
  children: ReactNode;
}) => (
  <div className="nt-page" data-width={width} data-admin-native="">
    <div className="nt-page-inner" data-layer={layer ? "" : undefined}>
      <div className="nt-page-actions">{actions}</div>
      <div className="nt-page-head" data-beside={propertiesBeside || undefined}>
        <h1 className="nt-title">{title}</h1>
        {properties && properties.length > 0 ? (
          <dl className="nt-props">
            {properties.map((property) => (
              <div key={property.label} className="nt-prop">
                <dt>
                  <span className="nt-prop-icon" aria-hidden="true">
                    {property.icon}
                  </span>
                  {property.label}
                </dt>
                <dd>{property.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      {children}
      {layer}
    </div>
  </div>
);

export type TagColor = "gray" | "blue" | "green" | "red" | "purple" | "orange" | "yellow" | "brown" | "pink";

export const Tag = ({ color = "gray", children }: { color?: TagColor; children: ReactNode }) => (
  <span className="nt-tag" data-color={color}>
    {children}
  </span>
);

export const Empty = ({ children }: { children: ReactNode }) => <span className="nt-empty-value">{children}</span>;

export const TodoBox = ({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) => (
  <button type="button" role="checkbox" aria-checked={checked} aria-label={label} className="nt-check" onClick={onToggle}>
    {checked ? <Check aria-hidden="true" size={12} strokeWidth={3} /> : null}
  </button>
);

export const WorkHeading = ({ children, aside, id }: { children: ReactNode; aside?: ReactNode; id?: string }) => (
  <div className="nt-h2-row">
    <h2 id={id} className="nt-h2">
      {children}
    </h2>
    {aside}
  </div>
);

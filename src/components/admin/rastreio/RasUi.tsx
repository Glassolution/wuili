import { useState, type ReactNode } from "react";
import * as Popover from "@radix-ui/react-popover";
import { CalendarBlank, CaretDown, Info, TrendDown, TrendUp, Warning } from "@phosphor-icons/react";
import { AtShimmer } from "@/components/admin/AdminAtelier";
import { int } from "@/lib/adminRastreioAcessos";

/*
 * Peças das cinco abas do Rastreio (30/12/2026, imagem do dono). Estilos em
 * src/styles/admin-rastreio-abas.css. A tela de Trackeamento segue com as
 * peças de RastreioUi.tsx.
 */

/** Título, linha de apoio e período. O lugar de cada um na página vem do CSS. */
export const RasCabeca = ({ titulo, apoio, children }: { titulo: string; apoio: ReactNode; children?: ReactNode }) => (
  <>
    <header className="ras-topo">
      <h1>{titulo}</h1>
      <p>{apoio}</p>
    </header>
    {children ? <div className="ras-periodo">{children}</div> : null}
  </>
);

/** Explicação num balão: abre com o mouse, o toque ou o teclado. */
export const RasInfo = ({ children, rotulo, texto }: { children: ReactNode; rotulo: string; texto?: ReactNode }) => {
  const [aberto, setAberto] = useState(false);
  return (
    <Popover.Root open={aberto} onOpenChange={setAberto}>
      <Popover.Trigger
        type="button"
        className="ras-info"
        aria-label={rotulo}
        onPointerEnter={(e) => e.pointerType === "mouse" && setAberto(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setAberto(false)}
        // com o mouse o balão já abriu ao passar: o clique não pode fechá-lo
        onClick={(e) => {
          e.preventDefault();
          setAberto(true);
        }}
      >
        {texto}
        <Info aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Content className="ras-balao" side="top" sideOffset={6} collisionPadding={12} onOpenAutoFocus={(e) => e.preventDefault()}>
        {children}
      </Popover.Content>
    </Popover.Root>
  );
};

const TRACOS = 16;

/** Barrinha de traços: quanto da medida (0 a 1) está preenchido. */
const Tracos = ({ parte, cor }: { parte: number; cor?: string }) => {
  const cheios = parte > 0 ? Math.max(1, Math.round(Math.min(parte, 1) * TRACOS)) : 0;
  return (
    <span className="ras-tracos" style={cor ? { ["--ras-cor" as string]: cor } : undefined} aria-hidden="true">
      {Array.from({ length: TRACOS }, (_, i) => (
        <i key={i} data-cheio={i < cheios || undefined} />
      ))}
    </span>
  );
};

export type RasNumero = {
  rotulo: string;
  valor: ReactNode;
  /** Valor do período anterior: aparece ao lado do número e vira a variação. */
  comparacao?: { agora: number; antes: number };
  /** Porcentagem do número sobre a base, quando não há comparação. */
  fatia?: string;
  /** 0 a 1: preenche a barrinha de traços. */
  parte?: number;
  cor?: string;
  /** Texto curto no lugar da barrinha. */
  nota?: ReactNode;
  info?: ReactNode;
};

const Variacao = ({ agora, antes }: { agora: number; antes: number }) => {
  const diff = agora - antes;
  if (diff === 0) return <span className="ras-variacao">igual</span>;
  const Icone = diff > 0 ? TrendUp : TrendDown;
  const quanto = antes > 0 ? `${Math.round((Math.abs(diff) / antes) * 100)}%` : int(Math.abs(diff));
  return (
    <span className="ras-variacao" data-tom={diff > 0 ? "sobe" : "desce"}>
      <Icone aria-hidden="true" weight="bold" />
      {diff > 0 ? "+" : "−"}
      {quanto}
    </span>
  );
};

export const RasNumeros = ({ itens, carregando }: { itens: RasNumero[]; carregando?: boolean }) => (
  <div className="ras-numeros" data-n={itens.length}>
    {itens.map((item) => (
      <article key={item.rotulo} className="ras-numero">
        <div className="ras-numero-topo">
          {carregando ? <AtShimmer className="h-8 w-16" /> : <strong>{item.valor}</strong>}
          {!carregando && item.comparacao ? <span className="ras-antes">antes {int(item.comparacao.antes)}</span> : null}
          {item.info ? <RasInfo rotulo={`O que é ${item.rotulo}`}>{item.info}</RasInfo> : null}
        </div>
        <div className="ras-numero-pe">
          {!carregando && item.comparacao ? <Variacao {...item.comparacao} /> : null}
          {!carregando && !item.comparacao && item.fatia ? <span className="ras-variacao">{item.fatia}</span> : null}
          <span className="ras-rotulo">{item.rotulo}</span>
          {carregando ? null : item.nota ? (
            <span className="ras-nota">{item.nota}</span>
          ) : item.parte !== undefined ? (
            <Tracos parte={item.parte} cor={item.cor} />
          ) : null}
        </div>
      </article>
    ))}
  </div>
);

export const RasCorpo = ({ children }: { children: ReactNode }) => <div className="ras-corpo">{children}</div>;

/** Seletor em pílula: nome cinza, valor escuro. Usa o seletor do aparelho. */
export const RasSelect = <T extends string>({
  rotulo,
  valor,
  opcoes,
  onChange,
  periodo,
}: {
  rotulo: string;
  valor: T;
  opcoes: ReadonlyArray<{ value: T; label: string }>;
  onChange: (valor: T) => void;
  /** Mostra o calendário no lugar do nome. */
  periodo?: boolean;
}) => (
  <label className="ras-select">
    {periodo ? <CalendarBlank aria-hidden="true" /> : <span aria-hidden="true">{rotulo}</span>}
    <select value={valor} onChange={(e) => onChange(e.target.value as T)} aria-label={rotulo}>
      {opcoes.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
    <CaretDown aria-hidden="true" weight="bold" />
  </label>
);

/** Troca do que aparece no bloco (Gráfico/Tabela, assuntos da Navegação). */
export const RasTroca = <T extends string>({
  rotulo,
  valor,
  opcoes,
  onChange,
}: {
  rotulo: string;
  valor: T;
  opcoes: ReadonlyArray<{ value: T; label: string }>;
  onChange: (valor: T) => void;
}) => (
  <div className="ras-troca" role="group" aria-label={rotulo}>
    {opcoes.map((o) => (
      <button key={o.value} type="button" aria-pressed={o.value === valor} onClick={() => onChange(o.value)}>
        {o.label}
      </button>
    ))}
  </div>
);

export const RasLegenda = ({ itens }: { itens: ReadonlyArray<{ label: string; color: string }> }) => (
  <ul className="ras-legenda">
    {itens.map((item) => (
      <li key={item.label}>
        <i style={{ background: item.color }} aria-hidden="true" />
        {item.label}
      </li>
    ))}
  </ul>
);

export const RasAviso = ({ erro, children, onRetry }: { erro?: boolean; children: ReactNode; onRetry?: () => void }) => (
  <div className="ras-aviso" data-erro={erro || undefined} role={erro ? "alert" : "status"}>
    {erro ? <Warning aria-hidden="true" weight="fill" /> : <Info aria-hidden="true" weight="fill" />}
    <span>{children}</span>
    {onRetry ? (
      <button type="button" className="ras-botao" onClick={onRetry}>
        Tentar de novo
      </button>
    ) : null}
  </div>
);

export type RasColuna = { titulo: string; num?: boolean };

/** Tabela de ponta a ponta: a primeira coluna é o nome, as outras são números. */
export const RasTabela = ({
  colunas,
  linhas,
  vazio,
  carregando,
}: {
  colunas: RasColuna[];
  linhas: Array<{ key: string; celulas: ReactNode[] }>;
  vazio: string;
  carregando?: boolean;
}) => (
  <div className="ras-tabela-caixa">
    <table className="ras-tabela">
      <thead>
        <tr>
          {colunas.map((c) => (
            <th key={c.titulo} scope="col" className={c.num ? "num" : undefined}>
              {c.titulo}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {carregando ? (
          <RasLinhasCarregando colunas={colunas.length} />
        ) : linhas.length ? (
          linhas.map((linha) => (
            <tr key={linha.key}>
              {linha.celulas.map((celula, i) => (
                <td key={colunas[i].titulo} className={colunas[i].num ? "num" : undefined}>
                  {celula}
                </td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan={colunas.length} className="ras-vazio">
              {vazio}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  </div>
);

export const RasLinhasCarregando = ({ colunas, linhas = 6 }: { colunas: number; linhas?: number }) => (
  <>
    {Array.from({ length: linhas }, (_, i) => (
      <tr key={i}>
        <td colSpan={colunas}>
          <AtShimmer className="h-5 w-full" />
        </td>
      </tr>
    ))}
  </>
);

/** Nome com uma segunda linha discreta (caminho, detalhe). */
export const RasNome = ({ nome, sub }: { nome: ReactNode; sub?: ReactNode }) => (
  <span className="ras-nome">
    <b>{nome}</b>
    {sub ? <small>{sub}</small> : null}
  </span>
);

import { int } from "@/lib/adminRastreioAcessos";
import type { NumerosDaTela as Numeros } from "@/lib/lousa/numerosDoFluxo";

/** Os números soltos embaixo de cada tela da lousa. */

const parte = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : "");

type Props = {
  numeros?: Numeros;
  /** O que é passar por esta tela, no singular e no plural. */
  passar?: [string, string];
  /** Mostrando ainda o período ou o aparelho anterior. */
  trocando: boolean;
};

export const NumerosDaTela = ({ numeros, passar = ["passou", "passaram"], trocando }: Props) => {
  if (!numeros) return <div className="lousa-contas lousa-contas-espera" aria-hidden="true" />;
  const { chegaram, passaram, pularam, sairam, maiorSaida } = numeros;
  return (
    <dl className="lousa-contas" data-trocando={trocando || undefined} data-maior={maiorSaida || undefined}>
      <div className="lousa-conta lousa-chegaram">
        <dd>{int(chegaram)}</dd>
        <dt>{chegaram === 1 ? "pessoa chegou" : "pessoas chegaram"}</dt>
      </div>
      <div className="lousa-conta lousa-passaram">
        <dd>{int(passaram)}</dd>
        <dt>
          {passaram === 1 ? passar[0] : passar[1]} <span>{parte(passaram, chegaram)}</span>
        </dt>
      </div>
      <div className="lousa-conta lousa-sairam">
        <dd>{int(sairam)}</dd>
        <dt>
          {sairam === 1 ? "saiu" : "saíram"} <span>{parte(sairam, chegaram)}</span>
        </dt>
      </div>
      {maiorSaida ? <p className="lousa-maior">Onde mais saem</p> : null}
      {pularam ? <p className="lousa-pularam">{int(pularam)} {pularam === 1 ? "pulou" : "pularam"} esta tela</p> : null}
    </dl>
  );
};

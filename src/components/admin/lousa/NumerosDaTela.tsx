import { int } from "@/lib/adminRastreioAcessos";
import type { NumerosDaTela as Numeros } from "@/lib/lousa/numerosDoFluxo";

/** Os números soltos embaixo de cada tela da lousa. */

const parte = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : "");

type Props = {
  numeros?: Numeros;
  /** No pagamento, passar é pagar. */
  ultima: boolean;
  /** Mostrando ainda o período ou o aparelho anterior. */
  trocando: boolean;
};

export const NumerosDaTela = ({ numeros, ultima, trocando }: Props) => {
  if (!numeros) return <div className="lousa-contas lousa-contas-espera" aria-hidden="true" />;
  const { chegaram, passaram, sairam, maiorSaida } = numeros;
  return (
    <dl className="lousa-contas" data-trocando={trocando || undefined} data-maior={maiorSaida || undefined}>
      <div className="lousa-conta lousa-chegaram">
        <dd>{int(chegaram)}</dd>
        <dt>{chegaram === 1 ? "pessoa acessou" : "pessoas acessaram"}</dt>
      </div>
      <div className="lousa-conta lousa-passaram">
        <dd>{int(passaram)}</dd>
        <dt>
          {ultima ? (passaram === 1 ? "pagou" : "pagaram") : passaram === 1 ? "passou" : "passaram"} <span>{parte(passaram, chegaram)}</span>
        </dt>
      </div>
      <div className="lousa-conta lousa-sairam">
        <dd>{int(sairam)}</dd>
        <dt>
          {sairam === 1 ? "saiu" : "saíram"} <span>{parte(sairam, chegaram)}</span>
        </dt>
      </div>
      {maiorSaida ? <p className="lousa-maior">Onde mais saem</p> : null}
    </dl>
  );
};

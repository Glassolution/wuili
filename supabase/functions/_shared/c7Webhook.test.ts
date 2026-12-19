import { describe, expect, it } from "vitest";
import { assinarComoC7, lerAssinatura, verificarAssinaturaC7 } from "./c7Webhook";

const SEGREDO = "segredo-de-teste";
const CORPO = JSON.stringify({ id: "evt_1", evento: "recarga.paga", dados: { id: "rc1", valor: 10 } });
const T = 1_800_000_000;

describe("assinatura do webhook da C7", () => {
  it("aceita a assinatura certa dentro da janela", async () => {
    const cab = await assinarComoC7(CORPO, SEGREDO, T);
    expect(await verificarAssinaturaC7(CORPO, cab, SEGREDO, T + 60)).toEqual({ ok: true });
  });
  it("recusa corpo alterado", async () => {
    const cab = await assinarComoC7(CORPO, SEGREDO, T);
    const r = await verificarAssinaturaC7(CORPO.replace("10", "1000"), cab, SEGREDO, T);
    expect(r).toEqual({ ok: false, motivo: "assinatura_invalida" });
  });
  it("recusa outro segredo", async () => {
    const cab = await assinarComoC7(CORPO, "outro", T);
    expect((await verificarAssinaturaC7(CORPO, cab, SEGREDO, T)).ok).toBe(false);
  });
  it("recusa fora da janela de 5 minutos (repetição antiga)", async () => {
    const cab = await assinarComoC7(CORPO, SEGREDO, T);
    expect(await verificarAssinaturaC7(CORPO, cab, SEGREDO, T + 301)).toEqual({ ok: false, motivo: "fora_da_janela" });
    expect((await verificarAssinaturaC7(CORPO, cab, SEGREDO, T + 300)).ok).toBe(true);
  });
  it("recusa sem cabeçalho ou mal formado", async () => {
    expect(await verificarAssinaturaC7(CORPO, null, SEGREDO, T)).toEqual({ ok: false, motivo: "sem_assinatura" });
    expect(await verificarAssinaturaC7(CORPO, "v1=abc", SEGREDO, T)).toEqual({ ok: false, motivo: "sem_assinatura" });
  });
  it("aceita se uma das v1 bate (troca de segredo)", async () => {
    const boa = (await assinarComoC7(CORPO, SEGREDO, T)).split("v1=")[1];
    expect((await verificarAssinaturaC7(CORPO, `t=${T},v1=${"0".repeat(64)},v1=${boa}`, SEGREDO, T)).ok).toBe(true);
  });
  it("lê t e v1 com espaços", () => {
    expect(lerAssinatura(" t=1 , v1=AB ")).toEqual({ t: 1, v1: ["ab"] });
  });
});

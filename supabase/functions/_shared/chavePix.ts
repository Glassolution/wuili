// Chave Pix: máscara, validação e o formato que a ValidaPay aceita (22/12/2026).
// Usado na tela (PixKeyModal) e no envio do saque (c7-carteira-admin). Sem Deno: roda nos dois.
// Testado em chavePix.test.ts.
//
// Formatos da ValidaPay (POST /v1/wallet/withdraw, docs.validapay.com.br › Saques):
//   CPF    11 dígitos, sem pontuação        CNPJ  14 dígitos, sem pontuação
//   EMAIL  o e-mail cadastrado como chave   PHONE "+55" + DDD + número, sem espaços
//   EVP    chave aleatória (UUID)
// No perfil: profiles.pix_key no formato acima e profiles.pix_key_type
// ('cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria'). Perfis antigos podem ter a chave
// com máscara ou 'cpf' para CNPJ: paraValidaPay normaliza e deduz pelo tamanho.

export type TipoChavePix = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
export type TipoValidaPay = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";

export const TIPOS_CHAVE_PIX: Array<{ valor: TipoChavePix; rotulo: string; exemplo: string }> = [
  { valor: "cpf", rotulo: "CPF", exemplo: "000.000.000-00" },
  { valor: "cnpj", rotulo: "CNPJ", exemplo: "00.000.000/0000-00" },
  { valor: "telefone", rotulo: "Telefone", exemplo: "+55 (11) 98765-4321" },
  { valor: "email", rotulo: "E-mail", exemplo: "voce@exemplo.com" },
  { valor: "aleatoria", rotulo: "Chave aleatória", exemplo: "123e4567-e89b-12d3-a456-426614174000" },
];

const PARA_VALIDAPAY: Record<TipoChavePix, TipoValidaPay> = {
  cpf: "CPF", cnpj: "CNPJ", email: "EMAIL", telefone: "PHONE", aleatoria: "EVP",
};

export const soDigitos = (s: string) => s.replace(/\D/g, "");

export function cpfValido(texto: string): boolean {
  const d = soDigitos(texto);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function cnpjValido(texto: string): boolean {
  const d = soDigitos(texto);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((s, p, i) => s + p * Number(d[i]), 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Telefone em dígitos com o país (ex.: 5522997125948). Brasil: DDD válido + 8 ou 9 dígitos (celular começa com 9). */
function telefoneValido(digitos: string): boolean {
  if (!digitos.startsWith("55")) return digitos.length >= 8 && digitos.length <= 15;
  const resto = digitos.slice(2);
  if (resto.length !== 10 && resto.length !== 11) return false;
  if (!/^[1-9][1-9]/.test(resto)) return false;
  return resto.length === 10 || resto[2] === "9";
}

/** Máscara enquanto digita. Telefone sempre com "+" e o país (padrão +55, editável). */
export function mascararChavePix(tipo: TipoChavePix, texto: string): string {
  if (tipo === "cpf") {
    const d = soDigitos(texto).slice(0, 11);
    return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
  }
  if (tipo === "cnpj") {
    const d = soDigitos(texto).slice(0, 14);
    return d
      .replace(/^(\d{2})(\d)/, "$1.$2")
      .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3/$4")
      .replace(/\/(\d{4})(\d{1,2})$/, "/$1-$2");
  }
  if (tipo === "telefone") {
    const d = soDigitos(texto).slice(0, 15);
    if (!d) return "+";
    if (!d.startsWith("55")) return `+${d}`;
    const r = d.slice(2, 13);
    let s = "+55";
    if (r.length) s += ` (${r.slice(0, 2)}`;
    if (r.length >= 2) s += ")";
    if (r.length > 2) {
      const n = r.slice(2);
      const corte = n.length > 8 ? 5 : 4;
      s += ` ${n.slice(0, corte)}${n.length > corte ? `-${n.slice(corte)}` : ""}`;
    }
    return s;
  }
  if (tipo === "aleatoria") return texto.trim().toLowerCase().slice(0, 36);
  return texto.trim().slice(0, 140);
}

export type ChaveConferida = { ok: true; valor: string; tipoValidaPay: TipoValidaPay } | { ok: false; erro: string };

/** Confere a chave e devolve o formato da ValidaPay (o que vai para profiles.pix_key). */
export function conferirChavePix(tipo: TipoChavePix, texto: string): ChaveConferida {
  const t = texto.trim();
  if (tipo === "cpf") return cpfValido(t) ? { ok: true, valor: soDigitos(t), tipoValidaPay: "CPF" } : { ok: false, erro: "CPF inválido" };
  if (tipo === "cnpj") return cnpjValido(t) ? { ok: true, valor: soDigitos(t), tipoValidaPay: "CNPJ" } : { ok: false, erro: "CNPJ inválido" };
  if (tipo === "telefone") {
    const d = soDigitos(t);
    return telefoneValido(d) ? { ok: true, valor: `+${d}`, tipoValidaPay: "PHONE" } : { ok: false, erro: "Telefone inválido: use +55, DDD e o número" };
  }
  if (tipo === "email") {
    const e = t.toLowerCase();
    return EMAIL.test(e) && e.length <= 77 ? { ok: true, valor: e, tipoValidaPay: "EMAIL" } : { ok: false, erro: "E-mail inválido" };
  }
  const u = t.toLowerCase();
  return UUID.test(u) ? { ok: true, valor: u, tipoValidaPay: "EVP" } : { ok: false, erro: "Chave aleatória inválida (formato 00000000-0000-0000-0000-000000000000)" };
}

/** Tipo salvo que ainda não existe na lista nova (perfis antigos: 'cpf' valia para CPF/CNPJ). */
export function tipoDoPerfil(tipo: string | null | undefined, chave: string | null | undefined): TipoChavePix {
  const t = String(tipo ?? "").toLowerCase();
  const c = String(chave ?? "").trim();
  if (t === "cpf" && soDigitos(c).length === 14 && !c.includes("@")) return "cnpj";
  if (t === "cpf" || t === "cnpj" || t === "email" || t === "telefone" || t === "aleatoria") return t;
  if (t === "phone" || t === "celular") return "telefone";
  if (t === "evp" || t === "random") return "aleatoria";
  return deduzirTipo(c) ?? "cpf";
}

/** Deduz o tipo pela própria chave (perfis sem tipo). */
export function deduzirTipo(chave: string): TipoChavePix | null {
  const c = chave.trim();
  if (EMAIL.test(c)) return "email";
  if (UUID.test(c)) return "aleatoria";
  if (c.startsWith("+")) return "telefone";
  const d = soDigitos(c);
  if (d.length === 11 && cpfValido(d)) return "cpf";
  if (d.length === 14 && cnpjValido(d)) return "cnpj";
  if (d.length === 10 || d.length === 11 || (d.length >= 12 && d.startsWith("55"))) return "telefone";
  return null;
}

/** Chave do perfil → corpo da ValidaPay. Telefone sem país ganha +55. Inválida: null. */
export function paraValidaPay(chave: string | null | undefined, tipo: string | null | undefined): { pixKey: string; pixKeyType: TipoValidaPay } | null {
  const c = String(chave ?? "").trim();
  if (!c) return null;
  const t = tipoDoPerfil(tipo, c);
  let texto = c;
  if (t === "telefone") {
    const d = soDigitos(c);
    texto = c.startsWith("+") || (d.startsWith("55") && d.length >= 12) ? d : `55${d}`;
  }
  const r = conferirChavePix(t, texto);
  return r.ok ? { pixKey: r.valor, pixKeyType: PARA_VALIDAPAY[t] } : null;
}

/** Chave salva → texto com máscara para mostrar no campo. */
export function chaveParaTela(tipo: TipoChavePix, chave: string): string {
  if (tipo === "telefone") {
    const d = soDigitos(chave);
    return mascararChavePix("telefone", chave.trim().startsWith("+") || d.startsWith("55") ? d : `55${d}`);
  }
  return mascararChavePix(tipo, chave);
}

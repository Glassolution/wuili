/**
 * Escrita ao vivo nas notas do modo Work: cada mudança vira um "recorte"
 * (onde, o que saiu, o que entrou) com um pouco do texto em volta. Quem recebe
 * acha o lugar pelo texto em volta, e não só pela posição, para a mudança cair
 * no lugar certo mesmo que os dois estejam escrevendo ao mesmo tempo.
 */

export type TextSplice = {
  /** posição no texto de quem mandou */
  pos: number;
  /** texto que saiu (vazio quando só entrou texto) */
  del: string;
  /** texto que entrou (vazio quando só saiu texto) */
  ins: string;
  /** até 24 caracteres antes e depois do trecho, para achar o lugar */
  before: string;
  after: string;
};

const CONTEXT = 24;

/** O que mudou de `prev` para `next`, como um recorte só. `null` se nada mudou. */
export const diffSplice = (prev: string, next: string): TextSplice | null => {
  if (prev === next) return null;
  let start = 0;
  const max = Math.min(prev.length, next.length);
  while (start < max && prev[start] === next[start]) start += 1;
  let end = 0;
  while (end < max - start && prev[prev.length - 1 - end] === next[next.length - 1 - end]) end += 1;
  return {
    pos: start,
    del: prev.slice(start, prev.length - end),
    ins: next.slice(start, next.length - end),
    before: prev.slice(Math.max(0, start - CONTEXT), start),
    after: prev.slice(prev.length - end, prev.length - end + CONTEXT),
  };
};

/** Ocorrência de `needle` mais perto de `near`, ou -1. */
const nearest = (text: string, needle: string, near: number) => {
  let best = -1;
  let from = text.indexOf(needle);
  while (from !== -1) {
    if (best === -1 || Math.abs(from - near) < Math.abs(best - near)) best = from;
    from = text.indexOf(needle, from + 1);
  }
  return best;
};

/** Onde o trecho que saiu começa em `text`, ou -1 se não deu para achar com segurança. */
const locate = (text: string, op: TextSplice) => {
  const { pos, del, before, after } = op;
  if (before || after) {
    const full = nearest(text, before + del + after, pos - before.length);
    if (full !== -1) return full + before.length;
  }
  if (before) {
    const left = nearest(text, before + del, pos - before.length);
    if (left !== -1) return left + before.length;
  }
  if (after) {
    const right = nearest(text, del + after, pos);
    if (right !== -1) return right;
  }
  // texto curto (sem nada em volta) ou sumiu o que estava em volta: confia na posição
  if (text.slice(pos, pos + del.length) === del && pos <= text.length) return pos;
  return -1;
};

export type AppliedSplice = { text: string; at: number; removed: number; inserted: number };

/** Aplica um recorte do sócio. `null` quando o trecho já não existe (o banco acerta depois). */
export const applySplice = (text: string, op: TextSplice): AppliedSplice | null => {
  const at = locate(text, op);
  if (at === -1) return null;
  return {
    text: text.slice(0, at) + op.ins + text.slice(at + op.del.length),
    at,
    removed: op.del.length,
    inserted: op.ins.length,
  };
};

/** Onde o seu cursor vai parar depois da mudança do sócio. */
export const shiftCaret = (caret: number, change: Pick<AppliedSplice, "at" | "removed" | "inserted">) => {
  if (caret <= change.at) return caret;
  if (caret >= change.at + change.removed) return caret + change.inserted - change.removed;
  return change.at + change.inserted;
};

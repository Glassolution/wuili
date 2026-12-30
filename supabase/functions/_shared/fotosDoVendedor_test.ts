import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { escolherFotos, fotosDoVendedor } from './fotosDoVendedor.ts';

const f = (n: number) => `https://arquivos.c7drop.com.br/produto-${n}.jpg`;
const oito = [1, 2, 3, 4, 5, 6, 7, 8].map(f);

Deno.test('cada vendedor tem principal e ordem próprias, sempre entre as aprovadas e sempre as mesmas', () => {
  const principais = [f(1), f(3), f(5)];
  const combinacoes = new Set<string>(), capas = new Set<string>();
  for (let v = 0; v < 60; v++) {
    const entrada = { aprovadas: oito, principais, semente: `vendedor-${v}:p` };
    const fotos = escolherFotos(entrada);
    assertEquals(fotos, escolherFotos(entrada));
    assert(principais.includes(fotos[0]));
    assert(fotos.length >= 4 && fotos.length <= 6 && new Set(fotos).size === fotos.length);
    assert(fotos.every(x => oito.includes(x)));
    combinacoes.add(fotos.join()); capas.add(fotos[0]);
  }
  assertEquals(capas.size, 3);
  assert(combinacoes.size > 50, String(combinacoes.size));
});

Deno.test('sem outra principal aprovada usa a mesma, inclusive a criada pela IA', () => {
  const ia = 'https://velo/ia.png';
  for (let v = 0; v < 20; v++) assertEquals(escolherFotos({ aprovadas: [ia, ...oito], principais: [ia], semente: String(v) })[0], ia);
});

Deno.test('com três aprovadas vão as três; principal fora das aprovadas é ignorada', () => {
  const r = escolherFotos({ aprovadas: oito.slice(0, 3), principais: [f(9), f(2)], semente: 'x' });
  assertEquals([...r].sort(), oito.slice(0, 3)); assertEquals(r[0], f(2));
});

Deno.test('prefere a principal que os outros ainda não usam', () => {
  for (let v = 0; v < 20; v++) assertEquals(escolherFotos({ aprovadas: oito, principais: [f(1), f(2)], usadas: [f(1), f(1), f(2)], semente: String(v) })[0], f(2));
});

Deno.test('a combinação guardada vale mesmo quando novas fotos são aprovadas; só muda se uma foto cair', () => {
  const guardada = [f(3), f(1), f(2), f(4)];
  assertEquals(escolherFotos({ aprovadas: oito, principais: [f(1), f(3)], guardada, semente: 'x' }), guardada);
  const semUma = escolherFotos({ aprovadas: oito.filter(u => u !== f(2)), principais: [f(1), f(3)], guardada, semente: 'x' });
  assertEquals(semUma[0], f(3)); assertEquals(semUma.includes(f(2)), false);
  assertEquals(escolherFotos({ aprovadas: oito, principais: [f(1)], guardada, semente: 'x' })[0], f(1));
});

function banco(linhas: Array<{ user_id: string; photos: string[]; main_url: string }>, erro = false) {
  const gravadas: Array<Record<string, unknown>> = [];
  const db = { from: () => ({
    select: (coluna: string) => { let eu = ''; const q: Record<string, unknown> = {};
      q.eq = (c: string, v: string) => { if (c === 'user_id') eu = v; return q; };
      q.neq = (_c: string, v: string) => { eu = v; return q; };
      q.maybeSingle = () => Promise.resolve({ data: linhas.find(l => l.user_id === eu) ?? null, error: erro ? { message: 'tabela não existe' } : null });
      q.limit = () => Promise.resolve({ data: coluna === 'main_url' ? linhas.filter(l => l.user_id !== eu) : [], error: null });
      return q; },
    upsert: (l: Record<string, unknown>) => { gravadas.push(l); return Promise.resolve({ error: null }); },
  }) } as unknown as SupabaseClient;
  return { db, gravadas };
}
const base = { userId: 'eu', productKey: 'p', aprovadas: oito, principais: [f(1), f(2)], gravar: true };

Deno.test('guarda a escolha; no modo teste não guarda', async () => {
  const b = banco([{ user_id: 'outro', photos: [], main_url: f(1) }]);
  const fotos = await fotosDoVendedor(b.db, base, () => Promise.resolve('eligible'));
  assertEquals(fotos[0], f(2)); assertEquals(b.gravadas[0].photos, fotos); assertEquals(b.gravadas[0].main_url, f(2));
  await fotosDoVendedor(b.db, { ...base, gravar: false }, () => Promise.resolve('eligible'));
  assertEquals(b.gravadas.length, 1);
});

Deno.test('principal pequena demais volta para a padrão; banco fora do ar não segura a publicação', async () => {
  const b = banco([{ user_id: 'outro', photos: [], main_url: f(1) }]);
  assertEquals((await fotosDoVendedor(b.db, base, () => Promise.resolve('too_small')))[0], f(1));
  const caido = await fotosDoVendedor(banco([], true).db, base, () => Promise.resolve('eligible'));
  assertEquals(caido[0], f(1)); assert(caido.length >= 4);
});

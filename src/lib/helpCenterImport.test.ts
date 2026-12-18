import { describe, expect, it } from "vitest";
import type { HelpArticle, HelpCategory } from "@/lib/helpCenter";
import { diffFaq, parseFaqMarkdown } from "@/lib/helpCenterImport";

const FILE = `# Central de Ajuda Velo

_Recado do arquivo._

---

## Categoria: Pós-venda e envio (slug: \`pos-venda\`)

### O que fazer depois de uma venda (slug: \`pos-venda-fluxo\` — status: published)

### O que fazer depois de uma venda (slug: \`pos-venda-fluxo\` — status: published)

**Resumo:** Faça o pedido na fornecedora.

1. Abra **Pedidos**.
2. Veja [o frete](#frete-venda).

---

### Como funciona o frete (slug: \`frete-venda\` — status: published)

**Resumo:** Frete novo.

Texto novo do frete.

---

### Artigo sem slug

Texto escrito à mão.

---

## Categoria: Área nova (slug: \`area-nova\`)

### Primeiro artigo da área (slug: \`primeiro-artigo\` — status: draft)

Conteúdo.

---

_Pendente de confirmação interna._
`;

const categories: HelpCategory[] = [
  { id: "c1", slug: "pos-venda", title: "Pós-venda e envio", description: null, icon: null, section: "Central de ajuda", featured: false, position: 4 },
];

const article = (over: Partial<HelpArticle>): HelpArticle => ({
  id: "a",
  category_id: "c1",
  slug: "x",
  title: "X",
  summary: null,
  content: "",
  keywords: [],
  status: "published",
  position: 1,
  published_at: null,
  updated_at: "2026-12-01T00:00:00Z",
  ...over,
});

const articles: HelpArticle[] = [
  article({
    id: "a1",
    slug: "pos-venda-fluxo",
    title: "O que fazer depois de uma venda",
    summary: "Faça o pedido na fornecedora.",
    content: "1. Abra **Pedidos**.\n2. Veja [o frete](/ajuda/pos-venda/frete-venda).",
  }),
  article({ id: "a2", slug: "frete-venda", title: "Como funciona o frete", summary: "Frete antigo.", content: "Texto antigo." }),
  article({ id: "a3", slug: "nota-fiscal", title: "Nota fiscal", content: "Fica como está." }),
];

describe("parseFaqMarkdown", () => {
  const parsed = parseFaqMarkdown(FILE);

  it("lê áreas e artigos, ignora título repetido sem texto e o recado final", () => {
    expect(parsed.categories.map((c) => c.slug)).toEqual(["pos-venda", "area-nova"]);
    expect(parsed.articles.map((a) => a.slug)).toEqual(["pos-venda-fluxo", "frete-venda", "artigo-sem-slug", "primeiro-artigo"]);
    expect(parsed.articles[0].summary).toBe("Faça o pedido na fornecedora.");
    expect(parsed.articles[0].content.startsWith("1. Abra")).toBe(true);
    expect(parsed.articles[3].content).toBe("Conteúdo.");
    expect(parsed.articles[3].status).toBe("draft");
  });

  it("aceita artigo com a área escrita no título", () => {
    const p = parseFaqMarkdown("# Correções\n\n### Nota fiscal (slug: `nota-fiscal`, categoria: Pós-venda e envio)\n\nNovo.\n\n### Texto de apoio\n\nnada");
    expect(p.articles).toHaveLength(1);
    expect(p.articles[0].categoryTitle).toBe("Pós-venda e envio");
    expect(p.ignored).toEqual(["Texto de apoio"]);
  });
});

describe("diffFaq", () => {
  const diff = diffFaq(parseFaqMarkdown(FILE), categories, articles);
  const bySlug = (slug: string) => diff.changes.find((c) => c.article.slug === slug);

  it("igual quando só o formato do link muda", () => {
    expect(bySlug("pos-venda-fluxo")?.kind).toBe("igual");
  });

  it("alterado com os campos que mudaram", () => {
    const change = bySlug("frete-venda");
    expect(change?.kind).toBe("alterado");
    expect(change && change.kind === "alterado" ? change.fields : []).toEqual(["resumo", "texto"]);
  });

  it("novo para artigo e área que não existem", () => {
    expect(bySlug("artigo-sem-slug")?.kind).toBe("novo");
    expect(bySlug("primeiro-artigo")?.kind).toBe("novo");
    expect(diff.newCategories.map((c) => c.slug)).toEqual(["area-nova"]);
  });

  it("não mexe no que não veio no arquivo", () => {
    expect(diff.untouched.map((a) => a.slug)).toEqual(["nota-fiscal"]);
  });

  it("acha pelo título quando o slug do arquivo é outro", () => {
    const d = diffFaq(parseFaqMarkdown("## Categoria: Pós-venda e envio (slug: `pos-venda`)\n\n### Nota fiscal (slug: `nota-fiscal-nova`)\n\nFica como está."), categories, articles);
    expect(d.changes[0].kind).toBe("igual");
  });
});

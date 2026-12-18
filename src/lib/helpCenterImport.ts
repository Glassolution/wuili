import type { HelpArticle, HelpArticleStatus, HelpCategory } from "@/lib/helpCenter";
import { slugify } from "@/lib/helpCenter";

/*
  Envio do FAQ inteiro em /admin/ia-suporte. Lê o arquivo no formato que a
  equipe já usa (central-de-ajuda.md):

    ## Categoria: Pós-venda e envio (slug: `pos-venda`)
    ### Título do artigo (slug: `meu-artigo` — status: published)
    **Resumo:** uma frase.
    Texto em Markdown…
    ---

  e compara com a Central de Ajuda: artigo novo entra, artigo diferente é
  atualizado, igual fica como está. Artigo que não está no arquivo não é mexido.
*/

export type ParsedCategory = { slug: string; title: string };

export type ParsedArticle = {
  slug: string;
  title: string;
  summary: string | null;
  content: string;
  status: HelpArticleStatus;
  categorySlug: string | null;
  /** Nome da área escrito no título (ex.: "categoria: Conta e suporte"), quando não há slug. */
  categoryTitle: string | null;
};

export type ParsedFaq = { categories: ParsedCategory[]; articles: ParsedArticle[]; ignored: string[] };

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const metaValue = (meta: string, key: string) => {
  const match = meta.match(new RegExp(`${key}\\s*:\\s*\`?([^\`,—–;)]+?)\`?\\s*(?:[,—–;]|$)`, "i"));
  return match ? match[1].trim() : null;
};

/** "Título (slug: `x` — status: published)" → título + metadados. */
const splitHeading = (text: string) => {
  const match = text.match(/^(.*?)\s*\(([^()]*\b(?:slug|status|categoria)\s*:[^()]*)\)\s*$/i);
  if (!match) return { title: text.trim(), meta: "" };
  return { title: match[1].trim(), meta: match[2] };
};

const cleanBody = (lines: string[]) => {
  let body = lines.join("\n").replace(/\r/g, "");
  let summary: string | null = null;
  body = body.replace(/^\s*\*\*Resumo:\*\*\s*(.+)\n?/i, (_all, text: string) => {
    summary = text.trim();
    return "";
  });
  return { summary, content: body.replace(/^\s+|\s+$/g, "") };
};

export function parseFaqMarkdown(markdown: string): ParsedFaq {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const categories: ParsedCategory[] = [];
  const articles: ParsedArticle[] = [];
  const ignored: string[] = [];

  let category: ParsedCategory | null = null;
  let current: { head: Omit<ParsedArticle, "summary" | "content">; lines: string[] } | null = null;

  const close = () => {
    if (!current) return;
    const { summary, content } = cleanBody(current.lines);
    const article: ParsedArticle = { ...current.head, summary, content };
    current = null;
    if (!article.content) return; // título repetido sem texto (acontece no arquivo)
    const same = articles.findIndex((a) => a.slug === article.slug);
    if (same >= 0) articles[same] = article;
    else articles.push(article);
  };

  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const { title, meta } = splitHeading(heading[2]);
      close();
      if (level === 1) {
        category = null;
        continue;
      }
      if (level === 2) {
        const name = title.replace(/^(categoria|área|area)\s*:\s*/i, "").trim();
        const slug = metaValue(meta, "slug") ?? slugify(name);
        category = { slug, title: name };
        if (!categories.some((c) => c.slug === slug)) categories.push(category);
        continue;
      }
      const slug = metaValue(meta, "slug");
      const categoryTitle = metaValue(meta, "categoria");
      // Sem slug e fora de uma área: é texto de apoio do arquivo, não artigo.
      if (!slug && !category) {
        ignored.push(title);
        continue;
      }
      const status = metaValue(meta, "status")?.toLowerCase() === "draft" ? "draft" : "published";
      current = {
        head: {
          slug: slug ?? slugify(title),
          title,
          status,
          categorySlug: categoryTitle ? null : category?.slug ?? null,
          categoryTitle,
        },
        lines: [],
      };
      continue;
    }
    if (!current) continue;
    if (/^---\s*$/.test(line)) {
      close();
      continue;
    }
    current.lines.push(line);
  }
  close();
  return { categories, articles, ignored };
}

/* ------------------------------------------------------------ comparação */

export type FaqChange =
  | { kind: "novo"; article: ParsedArticle; categoryId: string | null; categorySlug: string; content: string }
  | { kind: "alterado"; article: ParsedArticle; current: HelpArticle; categoryId: string | null; categorySlug: string; content: string; fields: string[] }
  | { kind: "igual"; article: ParsedArticle; current: HelpArticle };

export type FaqDiff = {
  changes: FaqChange[];
  /** Áreas do arquivo que ainda não existem na Central: são criadas ao aplicar. */
  newCategories: ParsedCategory[];
  /** Artigos da Central que não vieram no arquivo (ficam como estão). */
  untouched: HelpArticle[];
  /** Artigos sem área definida: não dá para aplicar. */
  withoutCategory: ParsedArticle[];
  ignored: string[];
};

const sameText = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").replace(/\r/g, "").trim() === (b ?? "").replace(/\r/g, "").trim();

export function diffFaq(parsed: ParsedFaq, categories: HelpCategory[], articles: HelpArticle[]): FaqDiff {
  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));
  const categoryByTitle = new Map(categories.map((c) => [normalize(c.title), c]));
  const parsedCategoryByTitle = new Map(parsed.categories.map((c) => [normalize(c.title), c]));
  const articleBySlug = new Map(articles.map((a) => [a.slug, a]));
  const articleByTitle = new Map(articles.map((a) => [normalize(a.title), a]));

  const newCategories = parsed.categories.filter((c) => !categoryBySlug.has(c.slug) && !categoryByTitle.has(normalize(c.title)));

  /** Slug da área no banco (ou do arquivo, se for área nova). */
  const resolveCategorySlug = (article: ParsedArticle) => {
    if (article.categorySlug) {
      const existing = categoryBySlug.get(article.categorySlug);
      if (existing) return existing.slug;
      const parsedCat = parsed.categories.find((c) => c.slug === article.categorySlug);
      const byTitle = parsedCat ? categoryByTitle.get(normalize(parsedCat.title)) : undefined;
      return byTitle?.slug ?? article.categorySlug;
    }
    if (article.categoryTitle) {
      const key = normalize(article.categoryTitle);
      return categoryByTitle.get(key)?.slug ?? parsedCategoryByTitle.get(key)?.slug ?? null;
    }
    return null;
  };

  // Para trocar link "#slug" pelo endereço real: arquivo primeiro, banco depois.
  const categoryOfArticle = new Map<string, string>();
  for (const a of articles) {
    const cat = categories.find((c) => c.id === a.category_id);
    if (cat) categoryOfArticle.set(a.slug, cat.slug);
  }
  const resolved = parsed.articles.map((article) => {
    const current = articleBySlug.get(article.slug) ?? articleByTitle.get(normalize(article.title));
    const categorySlug = resolveCategorySlug(article) ?? (current ? categoryOfArticle.get(current.slug) ?? null : null);
    return { article, current, categorySlug };
  });
  for (const r of resolved) if (r.categorySlug) categoryOfArticle.set(r.current?.slug ?? r.article.slug, r.categorySlug);

  const fixLinks = (content: string) =>
    content.replace(/\]\(#([a-z0-9-]+)\)/g, (all, slug: string) => {
      const target = articleBySlug.get(slug) ?? null;
      const finalSlug = target?.slug ?? slug;
      const cat = categoryOfArticle.get(finalSlug);
      return cat ? `](/ajuda/${cat}/${finalSlug})` : all;
    });

  const changes: FaqChange[] = [];
  const withoutCategory: ParsedArticle[] = [];
  const touched = new Set<string>();

  for (const { article, current, categorySlug } of resolved) {
    if (!categorySlug) {
      withoutCategory.push(article);
      continue;
    }
    const categoryId = categoryBySlug.get(categorySlug)?.id ?? null;
    const content = fixLinks(article.content);
    if (!current) {
      changes.push({ kind: "novo", article, categoryId, categorySlug, content });
      continue;
    }
    touched.add(current.id);
    const fields: string[] = [];
    if (!sameText(current.title, article.title)) fields.push("título");
    if (article.summary !== null && !sameText(current.summary, article.summary)) fields.push("resumo");
    if (!sameText(current.content, content)) fields.push("texto");
    if (categoryId !== current.category_id) fields.push("área");
    if (current.status !== article.status) fields.push(article.status === "published" ? "publicar" : "tirar do ar");
    if (fields.length) changes.push({ kind: "alterado", article, current, categoryId, categorySlug, content, fields });
    else changes.push({ kind: "igual", article, current });
  }

  return {
    changes,
    newCategories,
    untouched: articles.filter((a) => !touched.has(a.id)),
    withoutCategory,
    ignored: parsed.ignored,
  };
}

import { describe, expect, it } from "vitest";
import { ADMIN_AREAS, areaDaRota, diaEmBelem, itemAberto, itensDaSecao, linkDoItem, secoesVisiveis } from "@/components/admin/adminAreas";
import { chaveDaBusca } from "@/lib/adminAbas";
import { adminPageLoaders } from "@/pages/admin/adminPages";

const todos = ADMIN_AREAS.flatMap((area) => area.secoes.flatMap(itensDaSecao).map((item) => ({ area, item })));

describe("menu do admin", () => {
  it("só aponta para telas que existem e não deixa nenhuma de fora (o Work tem sidebar própria)", () => {
    const telas = Object.keys(adminPageLoaders).filter((path) => !path.startsWith("/admin/work"));
    expect(new Set(todos.map(({ item }) => item.path))).toEqual(new Set(telas));
  });

  it("cada tela pertence a uma área só", () => {
    todos.filter(({ item }) => !item.atalho).forEach(({ area, item }) => expect(areaDaRota(item.path).id).toBe(area.id));
  });

  it("cada link marca exatamente o item clicado", () => {
    todos
      .filter(({ item }) => !item.atalho && !item.filhos)
      .forEach(({ item }) => {
        const url = new URL(linkDoItem(item), "https://velo.test");
        const abertos = todos.filter(
          (outro) => !outro.item.filhos && itemAberto(outro.item, url.pathname, url.searchParams.get("aba")),
        );
        expect(abertos.map((outro) => outro.item)).toEqual([item]);
      });
  });

  it("Para resolver só mostra o que tem pendência e some quando está tudo em dia", () => {
    const nomes = (naoLidos: number, reembolsos: number, contasNovas: number) =>
      secoesVisiveis(ADMIN_AREAS[0], { naoLidos, reembolsos, contasNovas })
        .filter((secao) => secao.id === "atencao")
        .flatMap((secao) => secao.itens.map((item) => item.label));
    expect(nomes(1, 0, 6)).toEqual(["Tickets sem resposta", "Contas novas hoje"]);
    expect(nomes(0, 0, 0)).toEqual([]);
    // nas outras áreas o item é a própria tela: continua lá mesmo zerado
    const financeiro = ADMIN_AREAS.find((area) => area.id === "financeiro")!;
    expect(secoesVisiveis(financeiro, { naoLidos: 0, reembolsos: 0, contasNovas: 0 })).toEqual(financeiro.secoes);
  });

  it("trocar de aba não reabre a tela, mas abrir um ticket sim", () => {
    expect(chaveDaBusca("/admin/suporte", "?aba=new")).toBe(chaveDaBusca("/admin/suporte", ""));
    expect(chaveDaBusca("/admin/suporte", "?ticket=1&aba=new")).toBe("ticket=1");
    expect(chaveDaBusca("/admin/rastreio", "?aba=funil")).toBe("?aba=funil");
  });

  it("conta o resto do dia pelo horário de Belém (UTC-3)", () => {
    expect(diaEmBelem(Date.parse("2026-12-30T04:24:00Z")).faltam).toBe("22 h");
    expect(diaEmBelem(Date.parse("2026-12-31T02:30:00Z")).faltam).toBe("30 min");
    expect(diaEmBelem(Date.parse("2026-12-30T15:00:00Z")).porcento).toBe(50);
  });
});

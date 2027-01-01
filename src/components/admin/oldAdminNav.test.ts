import { describe, expect, it } from "vitest";
import { OLD_ADMIN_SEARCH_ITEMS } from "@/components/admin/oldAdminNav";
import { adminPageLoaders } from "@/pages/admin/adminPages";

describe("busca do painel antigo", () => {
  it("encontra todas as telas do admin, sem repetir", () => {
    const caminhos = OLD_ADMIN_SEARCH_ITEMS.map((item) => item.to);
    expect(new Set(caminhos).size).toBe(caminhos.length);
    expect([...caminhos].sort()).toEqual(Object.keys(adminPageLoaders).sort());
  });
});

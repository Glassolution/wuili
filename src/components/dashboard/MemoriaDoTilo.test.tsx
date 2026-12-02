import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ memoria: "- Vende roupa fitness\n- Loja: Treino Leve" as string | null, apagou: false }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: estado.memoria === null ? null : { memoria: estado.memoria }, error: null }),
        }),
      }),
      delete: () => ({
        eq: () => {
          estado.apagou = true;
          return Promise.resolve({ error: null });
        },
      }),
    }),
  },
}));

import MemoriaDoTilo from "./MemoriaDoTilo";

describe("MemoriaDoTilo", () => {
  beforeEach(() => {
    estado.memoria = "- Vende roupa fitness\n- Loja: Treino Leve";
    estado.apagou = false;
  });

  it("mostra o que o Tilo lembra e apaga depois de confirmar", async () => {
    render(<MemoriaDoTilo aberto onFechar={() => undefined} userId="u1" />);
    expect(await screen.findByText("Vende roupa fitness")).toBeInTheDocument();
    expect(screen.getByText("Loja: Treino Leve")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apagar memória" }));
    fireEvent.click(screen.getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(estado.apagou).toBe(true));
    expect(await screen.findByText(/ainda não guardou nada/)).toBeInTheDocument();
  });

  it("sem memória explica o que ela faz", async () => {
    estado.memoria = null;
    render(<MemoriaDoTilo aberto onFechar={() => undefined} userId="u1" />);
    expect(await screen.findByText(/ainda não guardou nada/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apagar memória" })).not.toBeInTheDocument();
  });
});

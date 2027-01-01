import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}", "supabase/functions/_shared/subscriptionLifecycle*.test.ts", "supabase/functions/_shared/assinaturaFim.test.ts", "supabase/functions/_shared/c7Link.test.ts", "supabase/functions/_shared/c7Sync.test.ts", "supabase/functions/_shared/c7Foto.test.ts",
      "supabase/functions/_shared/c7Variacao.test.ts", "supabase/functions/_shared/c7Perfil.test.ts", "supabase/functions/_shared/c7Compra.test.ts", "supabase/functions/_shared/c7Escolha.test.ts", "supabase/functions/_shared/vendaDaVelo.test.ts", "supabase/functions/_shared/c7Webhook.test.ts", "supabase/functions/_shared/c7Chaves.test.ts", "supabase/functions/_shared/chavePix.test.ts", "supabase/functions/_shared/c7CreditoAuto.test.ts", "supabase/functions/_shared/c7Api.test.ts", "supabase/functions/_shared/mlIntegrationOwner.test.ts", "supabase/functions/_shared/mlShipmentTracking.test.ts", "supabase/functions/_shared/c7Reembolso.test.ts", "supabase/functions/_shared/c7Criar.test.ts", "supabase/functions/_shared/c7Lote.test.ts", "supabase/functions/_shared/c7Publico.test.ts", "supabase/functions/_shared/c7E2e.test.ts", "supabase/functions/_shared/c7PedidoAgora.test.ts", "supabase/functions/_shared/c7ReembolsoVenda.test.ts", "supabase/functions/_shared/tituloMarca.test.ts", "supabase/functions/_shared/categoriasVelo.test.ts", "supabase/functions/_shared/c7Suspeita.test.ts", "supabase/functions/_shared/c7Sugestao.test.ts", "supabase/functions/_shared/avaliacoesMl.test.ts", "supabase/functions/_shared/mlErroPublicacao.test.ts", "supabase/functions/_shared/filaPublicacao.test.ts", "supabase/functions/_shared/filaContaVendedor.test.ts", "supabase/functions/_shared/mercadoEnvios.test.ts", "supabase/functions/_shared/estoqueConferencia.test.ts", "supabase/functions/_shared/cancelamentoEtiqueta.test.ts", "supabase/functions/_shared/mlAnunciosEmLote.test.ts", "supabase/functions/_shared/avisoStatusAnuncios.test.ts"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});

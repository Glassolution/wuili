// Números da etapa "Os números da Velo" do funil /vender (01/12/2026, pedido do dono).
//
// Pública, sem login, só agregados: nenhum id, nome ou pedido sai daqui.
// Usa a service role porque `orders` e `subscriptions` têm RLS por usuário.
//
//   movimentadoMes        soma das vendas no Mercado Livre dos lojistas, últimos 30 dias (só as pagas)
//   brutoMes              o mesmo, contando também as vendas reembolsadas depois (valor bruto)
//   faturamentoMediano    mediana do total vendido por lojista que vendeu nesses 30 dias
//   lojistasQueVenderam   quantos lojistas venderam nesses 30 dias (a base da mediana)
//   diasAtePrimeiraVenda  mediana de dias entre a 1ª assinatura e a 1ª venda, de quem já vendeu
//   amostraPrimeiraVenda  quantos lojistas entram nessa mediana
//   crescimento           vendas brutas mês a mês (até 6 meses fechados, horário de Brasília),
//                         total bruto desde o início e quantos lojistas já venderam
//
// Venda = pedido do Mercado Livre em `orders` que não está pendente, cancelado
// nem reembolsado (mesmos status normalizados por ml-sync-orders). Ficam de fora
// as contas de admin e o histórico importado de antes do cadastro na Velo
// (pedido com data anterior ao perfil): o número é só o que aconteceu com a Velo.
// Conferência do dono (01/12/2026): de 01/11 a 30/11, R$ 210.885,47 pagos = ~R$ 7.030/dia
// (o bruto era ~R$ 16.302/dia, mas 56,88% do valor foi reembolsado).
//
// Abaixo de FUNIL_MIN_AMOSTRA lojistas, o número volta como null e a página não
// mostra aquele bloco: mediana de meia dúzia de pessoas não prova nada e ainda
// expõe o negócio. Mesmo raciocínio do piso de landing-stats.
//
// Com `?hoje=1` responde só o que foi vendido HOJE (bruto, dia de Brasília),
// leve e com cache de 1 min: é o número "ao vivo" do cartão do funil.
//   vendidoHoje  soma bruta dos pedidos de hoje · lojistasHoje  quantos venderam hoje
//
// Deploy:
//   supabase functions deploy funil-numeros --no-verify-jwt
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const JANELA_DIAS = 30;
const MIN_AMOSTRA = Number(Deno.env.get("FUNIL_MIN_AMOSTRA") ?? "20");
const STATUS_QUE_NAO_SAO_VENDA = '("pending","cancelled","canceled","refunded")';
// Bruto: a venda aconteceu, mesmo que tenha sido reembolsada depois.
const STATUS_FORA_DO_BRUTO = '("pending","cancelled","canceled")';
// Os números mudam em dias. Cache na borda evita varrer pedidos a cada visita.
const CACHE_SEGUNDOS = 3600;
const CACHE_DE_HOJE_SEGUNDOS = 60;
// Com pouca gente vendendo (madrugada), o "hoje" ainda não diz nada: a página usa a média.
const MIN_LOJISTAS_HOJE = Number(Deno.env.get("FUNIL_MIN_LOJISTAS_HOJE") ?? "10");
const TAMANHO_DA_PAGINA = 1000;
const MAX_PAGINAS = 150;

type Pagina<T> = (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function lerTudo<T>(buscarPagina: Pagina<T>): Promise<T[]> {
  const linhas: T[] = [];
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const de = pagina * TAMANHO_DA_PAGINA;
    const { data, error } = await buscarPagina(de, de + TAMANHO_DA_PAGINA - 1);
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if (!data || data.length < TAMANHO_DA_PAGINA) break;
  }
  return linhas;
}

const mediana = (valores: number[]): number | null => {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
};

const valorDoPedido = (pedido: { total_amount: number | null; sale_price: number | null }) => {
  const valor = Number(pedido.total_amount ?? pedido.sale_price ?? 0);
  return Number.isFinite(valor) && valor > 0 ? valor : 0;
};

// Sem tipos gerados do banco nas functions: mesmo tipo que o createClient devolve aqui.
// deno-lint-ignore no-explicit-any
type Banco = SupabaseClient<any, "public", any>;

/** Meia-noite de hoje no horário de Brasília (UTC-3, sem horário de verão). */
const inicioDeHojeNoBrasil = () => {
  const agoraNoBrasil = new Date(Date.now() - 3 * 3_600_000);
  agoraNoBrasil.setUTCHours(0, 0, 0, 0);
  return new Date(agoraNoBrasil.getTime() + 3 * 3_600_000).toISOString();
};

async function vendasDeHoje(supabase: Banco) {
  const pedidos = await lerTudo<{ user_id: string; total_amount: number | null; sale_price: number | null; ordered_at: string | null }>(
    (de, ate) =>
      supabase
        .from("orders")
        .select("user_id,total_amount,sale_price,ordered_at")
        .eq("platform", "mercadolivre").not("da_velo", "is", false)
        .not("status", "in", STATUS_FORA_DO_BRUTO)
        .gte("ordered_at", inicioDeHojeNoBrasil())
        .order("id", { ascending: true })
        .range(de, ate),
  );
  const usuarios = [...new Set(pedidos.map((pedido) => pedido.user_id).filter(Boolean))];
  const [perfis, papeisDeAdmin] = usuarios.length
    ? await Promise.all([
        supabase.from("profiles").select("user_id,created_at,is_admin").in("user_id", usuarios),
        supabase.from("user_roles").select("user_id").eq("role", "admin").in("user_id", usuarios),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (perfis.error) throw new Error(perfis.error.message);
  if (papeisDeAdmin.error) throw new Error(papeisDeAdmin.error.message);

  const admins = new Set((papeisDeAdmin.data ?? []).map((papel: { user_id: string }) => papel.user_id as string));
  const cadastroEm = new Map<string, number>();
  for (const perfil of (perfis.data ?? []) as { user_id: string; created_at: string; is_admin: boolean | null }[]) {
    if (perfil.is_admin) admins.add(perfil.user_id);
    cadastroEm.set(perfil.user_id, Date.parse(perfil.created_at));
  }

  let vendido = 0;
  const lojistas = new Set<string>();
  for (const pedido of pedidos) {
    const valor = valorDoPedido(pedido);
    const cadastrou = cadastroEm.get(pedido.user_id);
    const vendeu = pedido.ordered_at ? Date.parse(pedido.ordered_at) : NaN;
    if (valor === 0 || admins.has(pedido.user_id) || cadastrou === undefined || !(vendeu >= cadastrou)) continue;
    vendido += valor;
    lojistas.add(pedido.user_id);
  }
  const basta = lojistas.size >= MIN_LOJISTAS_HOJE;

  return new Response(
    JSON.stringify({
      vendidoHoje: basta ? Math.floor(vendido) : null,
      lojistasHoje: basta ? lojistas.size : null,
      atualizadoEm: new Date().toISOString(),
    }),
    {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": `public, max-age=${CACHE_DE_HOJE_SEGUNDOS}, s-maxage=${CACHE_DE_HOJE_SEGUNDOS}`,
      },
    },
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    // Mesmo arranjo das outras functions: o banco pode viver em outro projeto.
    const supabase = createClient(Deno.env.get("DB_URL") ?? supabaseUrl, Deno.env.get("DB_SERVICE_ROLE_KEY") ?? serviceKey);

    if (new URL(req.url).searchParams.has("hoje")) {
      return await vendasDeHoje(supabase);
    }

    const desde = new Date(Date.now() - JANELA_DIAS * 86_400_000).toISOString();

    const [pedidosDoMes, pedidosEmOrdem, assinaturas, perfis, papeisDeAdmin, pedidosBrutos, brutosDesdeOInicio] = await Promise.all([
      lerTudo<{ user_id: string; total_amount: number | null; sale_price: number | null; ordered_at: string | null }>((de, ate) =>
        supabase
          .from("orders")
          .select("user_id,total_amount,sale_price,ordered_at")
          .eq("platform", "mercadolivre").not("da_velo", "is", false)
          .not("status", "in", STATUS_QUE_NAO_SAO_VENDA)
          .gte("ordered_at", desde)
          .order("id", { ascending: true })
          .range(de, ate),
      ),
      // Em ordem de data: a primeira vez que um lojista aparece é a 1ª venda dele.
      lerTudo<{ user_id: string; ordered_at: string }>((de, ate) =>
        supabase
          .from("orders")
          .select("user_id,ordered_at")
          .eq("platform", "mercadolivre").not("da_velo", "is", false)
          .not("status", "in", STATUS_QUE_NAO_SAO_VENDA)
          .not("ordered_at", "is", null)
          .order("ordered_at", { ascending: true })
          .order("id", { ascending: true })
          .range(de, ate),
      ),
      lerTudo<{ user_id: string; created_at: string }>((de, ate) =>
        supabase
          .from("subscriptions")
          .select("user_id,created_at")
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(de, ate),
      ),
      lerTudo<{ user_id: string; created_at: string; is_admin: boolean | null }>((de, ate) =>
        supabase.from("profiles").select("user_id,created_at,is_admin").order("user_id", { ascending: true }).range(de, ate),
      ),
      lerTudo<{ user_id: string }>((de, ate) =>
        supabase.from("user_roles").select("user_id").eq("role", "admin").order("user_id", { ascending: true }).range(de, ate),
      ),
      lerTudo<{ user_id: string; total_amount: number | null; sale_price: number | null; ordered_at: string | null }>((de, ate) =>
        supabase
          .from("orders")
          .select("user_id,total_amount,sale_price,ordered_at")
          .eq("platform", "mercadolivre").not("da_velo", "is", false)
          .not("status", "in", STATUS_FORA_DO_BRUTO)
          .gte("ordered_at", desde)
          .order("id", { ascending: true })
          .range(de, ate),
      ),
      lerTudo<{ user_id: string; total_amount: number | null; sale_price: number | null; ordered_at: string | null }>((de, ate) =>
        supabase
          .from("orders")
          .select("user_id,total_amount,sale_price,ordered_at")
          .eq("platform", "mercadolivre").not("da_velo", "is", false)
          .not("status", "in", STATUS_FORA_DO_BRUTO)
          .not("ordered_at", "is", null)
          .order("id", { ascending: true })
          .range(de, ate),
      ),
    ]);

    // Admins não entram; e só vale pedido feito depois do cadastro na Velo.
    const admins = new Set(papeisDeAdmin.map((papel) => papel.user_id));
    const cadastroEm = new Map<string, number>();
    for (const perfil of perfis) {
      if (perfil.is_admin) admins.add(perfil.user_id);
      cadastroEm.set(perfil.user_id, Date.parse(perfil.created_at));
    }
    const contaComoVenda = (pedido: { user_id: string; ordered_at: string | null }) => {
      if (!pedido.user_id || admins.has(pedido.user_id)) return false;
      const cadastrou = cadastroEm.get(pedido.user_id);
      const vendeu = pedido.ordered_at ? Date.parse(pedido.ordered_at) : NaN;
      return cadastrou !== undefined && Number.isFinite(cadastrou) && Number.isFinite(vendeu) && vendeu >= cadastrou;
    };

    // Últimos 30 dias: total e total por lojista.
    let movimentado = 0;
    const porLojista = new Map<string, number>();
    for (const pedido of pedidosDoMes) {
      const valor = valorDoPedido(pedido);
      if (valor === 0 || !contaComoVenda(pedido)) continue;
      movimentado += valor;
      porLojista.set(pedido.user_id, (porLojista.get(pedido.user_id) ?? 0) + valor);
    }
    const lojistasQueVenderam = porLojista.size;
    let bruto = 0;
    for (const pedido of pedidosBrutos) {
      if (contaComoVenda(pedido)) bruto += valorDoPedido(pedido);
    }
    const amostraDoMesBasta = lojistasQueVenderam >= MIN_AMOSTRA;

    // Crescimento: bruto por mês (Brasília) e total desde o início.
    const mesNoBrasil = (iso: string) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 7);
    const mesAtual = mesNoBrasil(new Date().toISOString());
    const brutoPorMes = new Map<string, number>();
    const jaVenderam = new Set<string>();
    let brutoTotal = 0;
    for (const pedido of brutosDesdeOInicio) {
      const valor = valorDoPedido(pedido);
      if (valor === 0 || !contaComoVenda(pedido) || !pedido.ordered_at) continue;
      brutoTotal += valor;
      jaVenderam.add(pedido.user_id);
      const mes = mesNoBrasil(pedido.ordered_at);
      brutoPorMes.set(mes, (brutoPorMes.get(mes) ?? 0) + valor);
    }
    // Só meses fechados no gráfico: o mês corrente pela metade pareceria queda.
    const mesesFechados = [...brutoPorMes.entries()]
      .filter(([mes]) => mes < mesAtual)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([mes, bruto]) => ({ mes, bruto: Math.floor(bruto) }));
    const crescimento =
      jaVenderam.size >= MIN_AMOSTRA && mesesFechados.length >= 2
        ? { meses: mesesFechados, brutoTotal: Math.floor(brutoTotal), lojistasQueJaVenderam: jaVenderam.size }
        : null;

    // Tempo até a 1ª venda, contado a partir da 1ª assinatura.
    const inicioDaAssinatura = new Map<string, number>();
    for (const assinatura of assinaturas) {
      if (assinatura.user_id && !inicioDaAssinatura.has(assinatura.user_id)) {
        inicioDaAssinatura.set(assinatura.user_id, Date.parse(assinatura.created_at));
      }
    }
    const primeiraVenda = new Map<string, number>();
    for (const pedido of pedidosEmOrdem) {
      if (contaComoVenda(pedido) && !primeiraVenda.has(pedido.user_id)) {
        primeiraVenda.set(pedido.user_id, Date.parse(pedido.ordered_at));
      }
    }
    const diasAteVender: number[] = [];
    for (const [usuario, vendeuEm] of primeiraVenda) {
      const assinouEm = inicioDaAssinatura.get(usuario);
      // Quem vendeu antes de assinar não diz nada sobre o tempo com a Velo.
      if (assinouEm === undefined || !Number.isFinite(assinouEm) || !Number.isFinite(vendeuEm) || vendeuEm < assinouEm) continue;
      diasAteVender.push((vendeuEm - assinouEm) / 86_400_000);
    }
    const medianaDeDias = diasAteVender.length >= MIN_AMOSTRA ? mediana(diasAteVender) : null;

    return new Response(
      JSON.stringify({
        janelaDias: JANELA_DIAS,
        movimentadoMes: amostraDoMesBasta ? Math.floor(movimentado) : null,
        brutoMes: amostraDoMesBasta ? Math.floor(bruto) : null,
        faturamentoMediano: amostraDoMesBasta ? Math.floor(mediana([...porLojista.values()]) ?? 0) || null : null,
        lojistasQueVenderam: amostraDoMesBasta ? lojistasQueVenderam : null,
        // Arredonda para cima: nunca mostrar um prazo menor do que o real.
        diasAtePrimeiraVenda: medianaDeDias === null ? null : Math.max(1, Math.ceil(medianaDeDias)),
        amostraPrimeiraVenda: medianaDeDias === null ? null : diasAteVender.length,
        crescimento,
        atualizadoEm: new Date().toISOString(),
      }),
      {
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${CACHE_SEGUNDOS}, s-maxage=${CACHE_SEGUNDOS}`,
        },
      },
    );
  } catch (err) {
    console.error("[funil-numeros]", err);
    return new Response(JSON.stringify({ error: "falha ao calcular" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

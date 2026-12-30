// Corrige peso e medidas dos anúncios que já estão no ar.
// Somente GET + PUT dos campos de embalagem: não toca em preço, título,
// fotos ou estoque. Roda em lotes (cron) e pode ser disparada por um admin.
// Só entra quem tem plano E conta do Mercado Livre conectada: sem conexão não há
// como ler nem corrigir, e tentar só gastava as 8 tentativas. Quem já tinha dado
// errado volta para a fila uma vez por semana (e logo que reconecta).
import { vendedoresComPlano } from '../_shared/planoDoVendedor.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { getSellerAccessToken } from '../_shared/mlSellerToken.ts'
import { avisarAdminUmaVezPorDia } from '../_shared/avisoAdmin.ts'
import { vendedoresConectados } from '../_shared/vendedoresConectados.ts'
import { montarPesoMedidas, garantirMedidasNoAnuncio, reativarAnuncio } from '../_shared/mlPackage.ts'

// Backoff progressivo entre as tentativas de auto-correcao (1min .. ~2h).
const proximaTentativa = (tentativas: number) => {
  const minutos = Math.min(120, Math.max(1, 2 ** tentativas))
  return new Date(Date.now() + minutos * 60_000).toISOString()
}

const REFAZER_APOS_DIAS = 7
const PAUSA_ENTRE_ANUNCIOS_MS = 400
const PRAZO_MS = 110_000

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const inicio = Date.now()
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  // Autorização: cron (segredo interno / service role) ou usuário admin.
  const authHeader = req.headers.get('Authorization') ?? ''
  const token = authHeader.replace('Bearer ', '').trim()
  const cronHeader = req.headers.get('x-cron-secret') ?? ''
  const envSecret = Deno.env.get('ML_DIMENSIONS_CRON_SECRET') ?? ''
  let isCron = token === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    (envSecret.length > 0 && cronHeader === envSecret)
  if (!isCron && cronHeader.length > 0) {
    const { data: row } = await supabase
      .from('cron_tokens')
      .select('token')
      .eq('name', 'ml-fix-dimensions')
      .maybeSingle()
    isCron = Boolean(row?.token) && row!.token === cronHeader
  }
  if (!isCron) {
    const { data: userData } = await supabase.auth.getUser(token)
    const uid = userData?.user?.id
    if (!uid) return json({ error: 'Não autenticado' }, 401)
    const { data: admin } = await supabase.rpc('is_admin', { _user_id: uid })
    if (!admin) return json({ error: 'Acesso restrito a administradores' }, 403)
  }

  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch (_e) { /* cron pode chamar sem corpo */ }

  const limit = Math.min(Number(body.limit ?? 40) || 40, 100)

  // Só mexe em anúncio de vendedor com plano.
  const comPlano = await vendedoresComPlano(supabase)

  const conectados = await vendedoresConectados(supabase, comPlano)

  // 1) Enfileira anúncios ativos ainda não verificados.
  const pendentes: Array<{ id: string; user_id: string; ml_item_id: string; catalog_product_id: string | null }> = []
  const donos = [...conectados]
  const refazerAntesDe = new Date(Date.now() - REFAZER_APOS_DIAS * 86_400_000).toISOString()
  const refazer: typeof pendentes = []
  for (let i = 0; i < donos.length && pendentes.length < 500; i += 150) {
    const { data } = await supabase
      .from('user_publications')
      .select('id, user_id, ml_item_id, catalog_product_id')
      .eq('status', 'active')
      .is('dimensions_ok', null)
      .not('ml_item_id', 'is', null)
      .in('user_id', donos.slice(i, i + 150))
      .limit(500)
    pendentes.push(...(data ?? []))
    const { data: errados } = await supabase
      .from('user_publications')
      .select('id, user_id, ml_item_id, catalog_product_id')
      .in('status', ['active', 'published'])
      .eq('dimensions_ok', false)
      .lt('dimensions_checked_at', refazerAntesDe)
      .not('ml_item_id', 'is', null)
      .in('user_id', donos.slice(i, i + 150))
      .limit(500)
    refazer.push(...(errados ?? []))
  }
  if (refazer.length > 0) {
    const agora = new Date().toISOString()
    const { error } = await supabase.from('ml_dimension_fixes').upsert(
      refazer.map((p) => ({
        user_id: p.user_id, ml_item_id: p.ml_item_id, publication_id: p.id,
        status: 'pending', attempts: 0, next_attempt_at: agora,
      })),
      { onConflict: 'ml_item_id' },
    )
    if (error) console.error('[ml-fix-dimensions] refazer:', error.message)
    else {
      // Marca a data para não voltar à fila a cada rodada enquanto espera a vez.
      const ids = refazer.map((p) => p.id)
      for (let i = 0; i < ids.length; i += 200) {
        await supabase.from('user_publications').update({ dimensions_checked_at: agora }).in('id', ids.slice(i, i + 200))
      }
    }
  }

  if (pendentes.length > 0) {
    await supabase.from('ml_dimension_fixes').upsert(
      pendentes.map((p) => ({
        user_id: p.user_id,
        ml_item_id: p.ml_item_id,
        publication_id: p.id,
        status: 'pending',
      })),
      { onConflict: 'ml_item_id', ignoreDuplicates: true },
    )
  }

  // 2) Processa um lote.
  const { data: naFila } = await supabase
    .from('ml_dimension_fixes')
    .select('id, user_id, ml_item_id, publication_id, attempts, paused_by_velo')
    .eq('status', 'pending')
    .lt('attempts', 8)
    .lte('next_attempt_at', new Date().toISOString())
    .order('created_at', { ascending: true })
    .limit(1000)
  // Sem plano: volta a olhar em 7 dias, para não travar a fila.
  const semPlano = (naFila ?? []).filter((f) => !comPlano.has(f.user_id)).map((f) => f.id)
  const daquiSeteDias = new Date(Date.now() + 7 * 86_400_000).toISOString()
  for (let i = 0; i < semPlano.length; i += 200) {
    await supabase.from('ml_dimension_fixes').update({ next_attempt_at: daquiSeteDias }).in('id', semPlano.slice(i, i + 200))
  }
  // Com plano mas desconectado: espera um dia sem gastar tentativa.
  const semConexao = (naFila ?? []).filter((f) => comPlano.has(f.user_id) && !conectados.has(f.user_id)).map((f) => f.id)
  const amanha = new Date(Date.now() + 86_400_000).toISOString()
  for (let i = 0; i < semConexao.length; i += 200) {
    await supabase.from('ml_dimension_fixes').update({ next_attempt_at: amanha, error: 'esperando o vendedor reconectar o Mercado Livre' })
      .in('id', semConexao.slice(i, i + 200))
  }
  const fila = (naFila ?? []).filter((f) => conectados.has(f.user_id)).slice(0, limit)

  const tokensPorUsuario = new Map<string, string | null>()
  let corrigidos = 0
  let jaOk = 0
  let falhas = 0
  let reativados = 0
  let recusados = 0
  let processados = 0
  let limiteDoMl = false

  for (const item of fila) {
    if (Date.now() - inicio > PRAZO_MS) break
    if (processados > 0) await new Promise((r) => setTimeout(r, PAUSA_ENTRE_ANUNCIOS_MS))
    processados++
    // Anúncio recém-criado entra na fila antes de existir em user_publications.
    const daPublicacao = item.publication_id ? { id: item.publication_id } : { user_id: item.user_id, ml_item_id: item.ml_item_id }
    let accessToken = tokensPorUsuario.get(item.user_id) ?? null
    if (!tokensPorUsuario.has(item.user_id)) {
      const res = await getSellerAccessToken(supabase, item.user_id)
      accessToken = res.ok ? res.accessToken : null
      tokensPorUsuario.set(item.user_id, accessToken)
    }

    if (!accessToken) {
      falhas++
      const tentativasSemToken = item.attempts + 1
      await supabase.from('ml_dimension_fixes').update({
        status: tentativasSemToken >= 8 ? 'failed' : 'pending',
        attempts: tentativasSemToken,
        next_attempt_at: proximaTentativa(tentativasSemToken),
        error: 'não foi possível renovar o acesso ao Mercado Livre',
        processed_at: new Date().toISOString(),
      }).eq('id', item.id)
      await supabase.from('user_publications').update({
        dimensions_ok: false,
        dimensions_checked_at: new Date().toISOString(),
      }).match(daPublicacao)
      continue
    }

    // Peso/medidas a partir do produto de origem (mesma regra da publicação).
    let pesoKg: number | null = null
    let categoria: string | null = null
    {
      const { data: pub } = await supabase
        .from('user_publications')
        .select('catalog_product_id')
        .match(daPublicacao)
        .limit(1)
        .maybeSingle()
      const externalId = pub?.catalog_product_id
      if (externalId) {
        const { data: prod } = await supabase
          .from('catalog_products')
          .select('weight, category')
          .eq('external_id', externalId)
          .maybeSingle()
        pesoKg = typeof prod?.weight === 'number' ? prod.weight : null
        categoria = (prod?.category as string | null) ?? null
      }
    }
    const pacote = montarPesoMedidas(pesoKg, categoria)

    try {
      const r = await garantirMedidasNoAnuncio(accessToken, item.ml_item_id, pacote)
      // O ML pediu para esperar: para a rodada sem gastar a tentativa.
      if (r.limite) { limiteDoMl = true; processados--; break }
      if (r.ok) {
        if (r.jaEstavaOk) jaOk++
        else corrigidos++
      } else {
        falhas++
      }

      // Se fomos nos que pausamos o anuncio durante a publicacao, reativamos
      // assim que as medidas entram - o usuario nao precisa fazer nada.
      let reativado = false
      if (r.ok && item.paused_by_velo) {
        reativado = await reativarAnuncio(accessToken, item.ml_item_id)
        if (reativado) reativados++
      }

      // 403/404: o anúncio não é desta conta ou não existe mais. Repetir não muda.
      const naoAdianta = !r.ok && /\((403|404)\)$/.test(r.erro ?? '')
      const tentativas = naoAdianta ? 8 : item.attempts + 1
      if (!r.ok && !naoAdianta && tentativas >= 8) recusados++
      await supabase.from('ml_dimension_fixes').update({
        status: r.ok
          ? (r.jaEstavaOk ? 'already_ok' : 'fixed')
          : (tentativas >= 8 ? 'failed' : 'pending'),
        attempts: tentativas,
        next_attempt_at: proximaTentativa(tentativas),
        paused_by_velo: item.paused_by_velo && !reativado,
        reactivated_at: reativado ? new Date().toISOString() : null,
        before_dimensions: r.antes,
        after_dimensions: r.depois,
        weight_g: pacote.weightGrams,
        error: r.erro ?? null,
        processed_at: new Date().toISOString(),
      }).eq('id', item.id)

      await supabase.from('user_publications').update({
        package_weight_g: pacote.weightGrams,
        package_dimensions: r.ok ? pacote.shippingDimensions : null,
        dimensions_ok: r.ok,
        dimensions_checked_at: new Date().toISOString(),
        ...(reativado ? { status: 'active' } : {}),
      }).match(daPublicacao)
    } catch (err) {
      falhas++
      const tentativas = item.attempts + 1
      await supabase.from('ml_dimension_fixes').update({
        status: tentativas >= 8 ? 'failed' : 'pending',
        attempts: tentativas,
        next_attempt_at: proximaTentativa(tentativas),
        error: err instanceof Error ? err.message : 'erro desconhecido',
        processed_at: new Date().toISOString(),
      }).eq('id', item.id)
      if (tentativas >= 8) {
        await supabase.from('user_publications').update({
          dimensions_ok: false,
          dimensions_checked_at: new Date().toISOString(),
        }).match(daPublicacao)
      }
    }
  }

  if (recusados > 0) {
    await avisarAdminUmaVezPorDia(supabase, 'ml_embalagem_no_ar', 'Anúncios sem as medidas da embalagem',
      `O Mercado Livre recusou gravar as medidas em ${recusados} anúncio(s) depois de 8 tentativas. Eles podem estar com frete de produto grande. O motivo de cada um está em ml_dimension_fixes.`)
  }

  const { count: restantes } = await supabase
    .from('ml_dimension_fixes')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending')
    .lt('attempts', 8)

  return json({
    processados,
    recolocados_na_fila: refazer.length,
    limite_do_ml: limiteDoMl,
    corrigidos,
    reativados,
    ja_estavam_ok: jaOk,
    falhas,
    restantes: restantes ?? 0,
  })
})

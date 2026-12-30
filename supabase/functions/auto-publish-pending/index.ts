// Publica automaticamente os anúncios que ficaram pendentes porque a conta do
// Mercado Livre ainda não estava habilitada a vender quando o usuário pagou.
//
// Regra: só entram aqui rascunhos criados por uma tentativa real de publicação
// de quem já tem plano ativo. A cada rodada conferimos no próprio Mercado Livre
// se a conta já pode anunciar; quando puder, publicamos com a mesma função
// `ml-publish` usada pelo app e avisamos a pessoa. Quem continua pendente
// recebe lembretes em D+1 e D+3.
//
// Fila de conta sem permissão (_shared/filaContaVendedor.ts): só quem tem plano
// hoje; até 30 dias publica com preço e estoque atuais; mais antigo só avisa a
// pessoa para revisar; sem plano fica guardado, sem aviso.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'
import { authenticateCronRequest } from '../_shared/cron-auth.ts'
import { attemptsAfterPublishFailure } from '../_shared/catalogVisionReview.ts'
import { destinoNaFila } from '../_shared/filaPublicacao.ts'
import { atualizarProduto, avisoParaRevisar, produtoDisponivel, separarFila, type ItemDaFila, type ProdutoAtual } from '../_shared/filaContaVendedor.ts'
import { getSellerAccessToken } from '../_shared/mlSellerToken.ts'
import { PLAN_LIMITS, type PlanKey } from '../_shared/plan-limits.ts'
import { vendedoresComPlano } from '../_shared/planoDoVendedor.ts'
import { readAccessPlan } from '../_shared/subscriptionAccess.ts'
import { utcUsageMonth } from '../_shared/usagePeriods.ts'
import { fulfilledPublication, publicationCatalogKeys } from '../_shared/publication-recovery.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

type Pendente = {
  id: string
  user_id: string
  product_id: string | null
  title: string | null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo do ml-publish, formato varia por produto
  payload: Record<string, any>
  attempts: number
  created_at: string
  reminder_1d_at: string | null
  reminder_3d_at: string | null
  reason: string
  support_notified_at: string | null
  last_error: string | null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const repairToken = Deno.env.get('ML_REPAIR_TOKEN')
  const cronSecret = Deno.env.get('CRON_SECRET')
  if (!supabaseUrl || !serviceKey || !repairToken) return json({ error: 'Configuração incompleta' }, 500)

  // Aceita chamada do cron (segredo) ou de um usuário autenticado pedindo a
  // verificação da própria fila ("Já criei minha conta, verificar de novo").
  const headerSecret = req.headers.get('x-cron-secret')
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  // O agendamento usa um token guardado em cron_tokens (mesmo padrão já usado
  // por outros jobs), para não escrever segredo dentro do SQL do cron.
  let cronOk = Boolean(cronSecret && headerSecret && headerSecret === cronSecret) || authenticateCronRequest(req) === null
  if (!cronOk && headerSecret) {
    const { data: tok } = await admin
      .from('cron_tokens')
      .select('token')
      .eq('name', 'auto-publish-pending')
      .maybeSingle()
    cronOk = Boolean(tok?.token && tok.token === headerSecret)
  }

  let escopoUsuario: string | null = null
  if (!cronOk) {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Não autorizado' }, 401)
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const authed = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
    const { data, error } = await authed.auth.getUser()
    if (error || !data?.user) return json({ error: 'Token inválido' }, 401)
    escopoUsuario = data.user.id
  }

  const input = await req.json().catch(() => ({})) as { reprocess_ids?: unknown }
  const requestedIds = Array.isArray(input.reprocess_ids) ? input.reprocess_ids : []
  if (requestedIds.length && (!cronOk || requestedIds.length > 5 || requestedIds.some(id => typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)))) {
    return json({ error: 'Reprocessamento restrito à rotina interna, até cinco IDs válidos.' }, 400)
  }

  const owner = crypto.randomUUID()
  const { data: locked, error: lockError } = await admin.rpc('claim_publication_worker', { p_owner: owner })
  if (lockError) return json({ error: lockError.message }, 500)
  if (!locked) return json({ ok: true, busy: true })
  try {
  // Fila de fotos parada há mais de um dia: aviso ao admin, no máximo um por dia.
  if (!escopoUsuario) {
    const { error: avisoError } = await admin.rpc('avisar_fila_de_fotos_parada')
    if (avisoError) console.warn('[auto-publish-pending] aviso ao admin falhou:', avisoError.message)
  }
  // Two lanes so the "seller not ready" items never starve the photo queue;
  // each lane rotates by last attempt (seller_ready_at).
  const colunas = 'id,user_id,product_id,title,payload,attempts,created_at,reminder_1d_at,reminder_3d_at,reason,support_notified_at,last_error'
  const produtosAtuais = new Map<string, ProdutoAtual>()
  const daqui = (horas: number) => new Date(Date.now() + horas * 36e5).toISOString()

  const publicacoesDe = async (userId: string, keys: string[]) => {
    const { data, error } = await admin.from('user_publications')
      .select('ml_item_id,permalink,status,published_at').eq('user_id', userId).in('catalog_product_id', keys)
      .neq('status', 'archived_duplicate').order('published_at', { ascending: false }).limit(50)
    if (error) throw new Error(error.message)
    return data ?? []
  }

  /** Marca para revisão e manda um aviso só por vendedor. */
  const pedirRevisao = async (userId: string, itens: ItemDaFila[]) => {
    const { data: marcados, error } = await admin.from('pending_publications')
      .update({ status: 'needs_review' }).in('id', itens.map((i) => i.id)).eq('status', 'pending').select('id,product_id,title')
    if (error) throw new Error(error.message)
    if (!marcados?.length) return 0
    const { error: avisoError } = await admin.from('notifications').insert(avisoParaRevisar(userId, marcados))
    if (avisoError) {
      // Sem aviso a pessoa não saberia: volta para a fila e tenta na próxima.
      await admin.from('pending_publications').update({ status: 'pending' }).in('id', marcados.map((m) => m.id))
      throw new Error(avisoError.message)
    }
    return marcados.length
  }

  const filaDeVendedores = async () => {
    // Paginado: os pedidos de quem não tem plano ficam guardados e não podem
    // esconder os demais atrás do limite de 1.000 linhas da API.
    const itens: ItemDaFila[] = []
    for (let de = 0; ; de += 1000) {
      let q = admin.from('pending_publications').select('id,user_id,product_id,title,created_at,retomar_em,seller_ready_at')
        .eq('status', 'pending').neq('reason', 'image_compliance_unavailable')
      if (escopoUsuario) q = q.eq('user_id', escopoUsuario)
      if (requestedIds.length) q = q.in('id', requestedIds)
      const { data, error } = await q.order('id').range(de, de + 999)
      if (error) throw new Error(error.message)
      itens.push(...((data ?? []) as ItemDaFila[]))
      if ((data?.length ?? 0) < 1000) break
    }
    if (!itens.length) return { ids: [] as string[], avisados: 0 }
    const comPlano = await vendedoresComPlano(admin)
    const { publicar, revisar } = separarFila(itens, comPlano, Date.now(), Boolean(escopoUsuario || requestedIds.length))
    const ids = [...new Set([...publicar, ...revisar].map((i) => i.product_id).filter((x): x is string => Boolean(x)))]
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await admin.from('catalog_products')
        .select('id,external_id,title,is_active,is_blocked,stock_quantity,cost_price,variants').in('id', ids.slice(i, i + 100))
      if (error) throw new Error(error.message)
      for (const p of (data ?? []) as ProdutoAtual[]) produtosAtuais.set(p.id, p)
    }
    const produto = (i: ItemDaFila) => produtosAtuais.get(i.product_id ?? '')
    // Produto sem estoque não dá para publicar: o aviso sai quando ele voltar.
    const porVendedor = new Map<string, ItemDaFila[]>()
    for (const i of revisar) if (produtoDisponivel(produto(i))) porVendedor.set(i.user_id, [...(porVendedor.get(i.user_id) ?? []), i])
    const lote = [...porVendedor].slice(0, 20)

    let avisados = 0
    for (const [userId, lista] of lote) {
      const paraAvisar: ItemDaFila[] = []
      for (const i of lista) {
        const keys = publicationCatalogKeys(i.product_id, produto(i)?.external_id ?? null)
        const feito = keys.length ? (await publicacoesDe(userId, keys)).some((p) => fulfilledPublication(p.status, p.published_at, i.created_at)) : false
        if (feito) {
          // A pessoa já publicou este produto: não há o que revisar.
          await admin.from('pending_publications').update({ status: 'duplicate' }).eq('id', i.id).eq('status', 'pending')
        } else paraAvisar.push(i)
      }
      if (paraAvisar.length) avisados += await pedirRevisao(userId, paraAvisar)
    }
    // Produto sem estoque ou fora do catálogo espera guardado, sem ocupar a vez.
    return { ids: publicar.filter((i) => produtoDisponivel(produto(i))).slice(0, 5).map((i) => i.id), avisados }
  }

  /** Cabe no plano? Uma escolha com várias opções pode virar vários anúncios. */
  const cabeNoPlano = async (userId: string, anuncios: number) => {
    const plano = String(await readAccessPlan(admin, userId)).toLowerCase()
    const chave = ({ go: 'base', plus: 'pro', free: 'gratis' } as Record<string, PlanKey>)[plano] ?? (plano as PlanKey)
    const limite = PLAN_LIMITS[chave] ?? PLAN_LIMITS.gratis
    const contar = () => admin.from('user_publications').select('id', { count: 'exact', head: true }).eq('user_id', userId)
    const [ativos, mes] = await Promise.all([
      contar().in('status', ['active', 'published']), contar().gte('created_at', utcUsageMonth().start),
    ])
    // Sem conseguir contar, não arrisca passar do limite.
    if (ativos.error || mes.error) return false
    return (limite.mlActiveListings === null || (ativos.count ?? 0) + anuncios <= limite.mlActiveListings)
      && (limite.mlPublicationsPerMonth === null || (mes.count ?? 0) + anuncios <= limite.mlPublicationsPerMonth)
  }

  const listaDeFotos = () => {
    let q = admin
      .from('pending_publications')
      .select(colunas)
      .eq('status', 'pending').eq('reason', 'image_compliance_unavailable')
    if (escopoUsuario) q = q.eq('user_id', escopoUsuario)
    if (requestedIds.length) q = q.in('id', requestedIds)
    // Só a repetição automática espera; quem pede agora é atendido agora.
    if (!escopoUsuario && !requestedIds.length) q = q.or(`retomar_em.is.null,retomar_em.lte.${new Date().toISOString()}`)
    return q.order('seller_ready_at', { ascending: true, nullsFirst: true }).order('created_at', { ascending: true }).limit(5)
  }
  const imagens = await listaDeFotos()
  if (imagens.error) return json({ error: imagens.error.message }, 500)
  let daConta: Pendente[] = []
  let avisados = 0
  try {
    const fila = await filaDeVendedores()
    avisados = fila.avisados
    if (fila.ids.length) {
      const { data, error } = await admin.from('pending_publications').select(colunas).in('id', fila.ids).eq('status', 'pending')
      if (error) throw new Error(error.message)
      daConta = fila.ids.flatMap((id) => (data ?? []).filter((d) => d.id === id)) as Pendente[]
    }
  } catch (e) {
    // Sem saber quem tem plano, esta fila espera; a de fotos continua.
    console.error('[auto-publish-pending] fila de contas não processada:', e instanceof Error ? e.message : String(e))
  }
  const pendentes = [...daConta, ...(imagens.data ?? [])]

  let publicados = 0
  let aguardando = 0
  const agora = Date.now()
  const lembrados = new Set<string>()

  for (const item of (pendentes ?? []) as Pendente[]) {
    const recovery = item.payload?._image_recovery as { silent?: boolean; preserve_attempts?: boolean } | undefined
    const silent = recovery?.silent === true
    const filaDaConta = item.reason !== 'image_compliance_unavailable'
    const complete = async (itemId: string, permalink: string | null, publishedAt?: string | null) => {
      if (silent) {
        const { error } = await admin.from('pending_publications').update({
          status: 'published', published_at: publishedAt ?? new Date().toISOString(), ml_item_id: itemId,
          permalink, last_error: null,
          payload: { ...item.payload, _image_recovery: { ...recovery, processed_at: new Date().toISOString(), outcome: 'published' } },
        }).eq('id', item.id).eq('status', 'pending')
        return error
      }
      const { error } = await admin.rpc('complete_pending_publication', { p_id: item.id, p_item_id: itemId, p_permalink: permalink })
      return error
    }
    const { data: catalog, error: catalogError } = item.product_id
      ? await admin.from('catalog_products').select('external_id').eq('id', item.product_id).maybeSingle()
      : { data: null, error: null }
    if (catalogError) return json({ error: catalogError.message }, 500)
    const keys = publicationCatalogKeys(item.product_id, catalog?.external_id ?? null)
    // A saved successful publication is idempotent progress, not another provider request.
    const { data: previous, error: existingError } = keys.length ? await admin.from('user_publications')
      .select('ml_item_id,permalink,status,published_at').eq('user_id',item.user_id).in('catalog_product_id',keys)
      .neq('status','archived_duplicate').order('published_at',{ascending:false}).limit(50) : { data: [], error: null }
    if (existingError) return json({error:existingError.message},500)
    const existing = previous?.find(pub => fulfilledPublication(pub.status, pub.published_at, item.created_at))
    if(existing?.ml_item_id) {
      // Fila da conta: foi a própria pessoa que publicou, então não dizemos "publicamos automaticamente".
      const error = filaDaConta
        ? (await admin.from('pending_publications').update({
          status: 'published', published_at: existing.published_at ?? new Date().toISOString(),
          ml_item_id: existing.ml_item_id, permalink: existing.permalink, last_error: null,
        }).eq('id', item.id).eq('status', 'pending')).error
        : await complete(existing.ml_item_id, existing.permalink, existing.published_at)
      if(error) return json({error:error.message},500)
      publicados++; continue
    }
    // 1. A conta já pode anunciar?
    // Renova o token vencido: com o token velho a conta parecia nunca liberada.
    const integ = filaDaConta ? await getSellerAccessToken(admin as never, item.user_id) : null

    let apta: boolean | null = null
    if (integ?.ok) {
      try {
        const res = await fetch('https://api.mercadolibre.com/users/me', {
          headers: { Authorization: `Bearer ${integ.accessToken}` },
        })
        if (res.ok) {
          const me = await res.json().catch(() => ({}))
          const allow = me?.status?.list?.allow
          apta = typeof allow === 'boolean' ? allow : null
        }
      } catch (_) {
        apta = null
      }
    }

    if (apta !== true && filaDaConta) {
      aguardando += 1
      // Confere de novo em 1 hora e passa a vez; vale para todos os pedidos da mesma conta.
      const doVendedor = <T extends Record<string, unknown>>(campos: T) => admin.from('pending_publications').update(campos)
        .eq('user_id', item.user_id).eq('status', 'pending').neq('reason', 'image_compliance_unavailable')
      const { error: esperaError } = await doVendedor({ seller_ready_at: new Date().toISOString(), retomar_em: daqui(1) })
      if (esperaError) return json({ error: esperaError.message }, 500)
      // Lembretes proativos para quem pagou e ainda não conseguiu publicar.
      const idadeHoras = (agora - new Date(item.created_at).getTime()) / 36e5
      const lembrete = !item.reminder_3d_at && idadeHoras >= 72
        ? 'reminder_3d_at'
        : !item.reminder_1d_at && idadeHoras >= 24
          ? 'reminder_1d_at'
          : null
      // Um lembrete por conta, mesmo com vários anúncios guardados.
      if (lembrete && !silent && !lembrados.has(item.user_id)) {
        lembrados.add(item.user_id)
        await admin.from('notifications').insert({
          user_id: item.user_id,
          type: 'ml_seller_pending',
          title: 'Seu anúncio está pronto esperando sua conta de vendedor',
          message:
            'Falta liberar sua conta do Mercado Livre para vender. Assim que estiver liberada, publicamos seu anúncio automaticamente. Se precisar, fale com a gente pelo suporte.',
          action_url: '/dashboard/catalogo',
          metadata: { pending_publication_id: item.id },
        })
        const quando = new Date().toISOString()
        await doVendedor(lembrete === 'reminder_3d_at' ? { reminder_1d_at: quando, reminder_3d_at: quando } : { reminder_1d_at: quando })
      }
      continue
    }

    // Pedido da fila da conta: preço e estoque de hoje, dentro do limite do plano.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo do ml-publish, formato varia por produto
    let produtoParaPublicar: Record<string, any> = item.payload?.product ?? item.payload
    if (filaDaConta) {
      const novo = atualizarProduto(produtoParaPublicar, produtosAtuais.get(item.product_id ?? ''))
      if (!novo.ok && novo.motivo === 'sem_margem') {
        avisados += await pedirRevisao(item.user_id, [{ ...item, retomar_em: null, seller_ready_at: null }])
        continue
      }
      const cabe = novo.ok && await cabeNoPlano(item.user_id, novo.anuncios)
      if (!novo.ok || !cabe) {
        aguardando++
        const { error } = await admin.from('pending_publications').update({
          seller_ready_at: new Date().toISOString(), retomar_em: daqui(24),
          last_error: novo.ok ? 'Limite de anúncios do plano atingido' : 'Opção escolhida sem estoque no fornecedor',
        }).eq('id', item.id).eq('status', 'pending')
        if (error) return json({ error: error.message }, 500)
        continue
      }
      produtoParaPublicar = novo.product
    }

    // 2. Conta apta → publica com a mesma rotina do app.
    // A mesma recusa não vira uma notificação nova a cada tentativa automática.
    const semAviso = silent || Boolean(item.last_error)
    const res = await fetch(`${supabaseUrl}/functions/v1/ml-publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-repair-token': repairToken,
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({ user_id: item.user_id, product: { ...produtoParaPublicar, ...(item.product_id ? { id: item.product_id } : {}), ...(catalog?.external_id ? { catalog_product_id: catalog.external_id } : {}) }, suppress_notifications: semAviso }),
    })
    const corpo = await res.json().catch(() => ({}))

    if (res.ok && !corpo?.error && corpo?.item_id) {
      publicados += 1
      const error = await complete(String(corpo.item_id), corpo.permalink ?? null)
      if(error) return json({error:error.message},500)
    } else {
      // Instabilidade (503/429/5xx) não consome as 25 tentativas.
      // Erro que não muda sozinho sai da fila automática com motivo claro, em
      // vez de repetir a cada rodada. Publicar pela tela continua liberado.
      const motivo = String(corpo?.error ?? `HTTP ${res.status}`).slice(0, 400)
      const destino = destinoNaFila(res.status, corpo?.code)
      if (destino.acao === 'parar' || destino.acao === 'encerrar') {
        const { error } = await admin.from('pending_publications').update({
          status: destino.status,
          attempts: item.attempts + 1,
          seller_ready_at: new Date().toISOString(),
          last_error: motivo,
        }).eq('id', item.id).eq('status', 'pending')
        if (error) return json({ error: error.message }, 500)
        // Quando a recusa veio do ML (details), o ml-publish já avisou.
        if (destino.acao === 'parar' && !silent && (semAviso || !corpo?.details)) {
          await admin.from('notifications').insert({
            user_id: item.user_id,
            type: 'publication_error',
            title: 'Seu anúncio precisa de um ajuste para publicar',
            message: `${item.title ?? 'Produto'}: ${motivo}`,
            action_url: '/dashboard/catalogo',
            metadata: { pending_publication_id: item.id, code: corpo?.code ?? null },
          })
        }
        continue
      }
      const { attempts, unavailable } = attemptsAfterPublishFailure(item.attempts, res.status, corpo?.code)
      const { error } = await admin.from('pending_publications').update({
        attempts: recovery?.preserve_attempts ? item.attempts : attempts,
        seller_ready_at: new Date().toISOString(),
        retomar_em: destino.acao === 'esperar' ? new Date(Date.now() + destino.horas * 36e5).toISOString() : null,
        last_error: motivo,
        ...(recovery ? { payload: { ...item.payload, _image_recovery: { ...recovery, processed_at: new Date().toISOString(), outcome: corpo?.code ?? `HTTP_${res.status}` } } } : {}),
      }).eq('id', item.id)
      if(error) return json({error:error.message},500)
      // Aviso de 24h DESLIGADO: abria um chamado de suporte em nome do cliente,
      // sem mensagem dele, um por anúncio (21 em 16/11). Só religar com
      // OVERDUE_IMAGE_TICKETS=on depois que o aviso deixar de criar ticket.
      const avisoAtrasoLigado = Deno.env.get('OVERDUE_IMAGE_TICKETS') === 'on'
      if (!silent && avisoAtrasoLigado && item.reason === 'image_compliance_unavailable' && !item.support_notified_at && agora - new Date(item.created_at).getTime() >= 864e5) {
        const { error: notifyError } = await admin.rpc('notify_overdue_image_publication', { p_id: item.id })
        if (notifyError) console.error('[auto-publish-pending] aviso de fila atrasada falhou:', item.id, notifyError.message)
      }
      // Sem IA, este item permanece na fila sem consumir tentativa; os demais,
      // inclusive os que já têm vereditos aprovados, continuam sendo processados.
      if (corpo?.code === 'IMAGE_COMPLIANCE_UNAVAILABLE') {
        aguardando++
        // Falta de crédito nos dois caminhos: no máximo uma sondagem por rodada.
        if (corpo?.retry_kind === 'credit') break
        continue
      }
      if (unavailable) { aguardando++; break }
    }
  }

  return json({ ok: true, analisados: pendentes?.length ?? 0, publicados, aguardando, avisados })
  } finally {
    const {error}=await admin.rpc('release_publication_worker',{p_owner:owner})
    if(error) console.error('Não foi possível liberar execução:',error.message)
  }
})

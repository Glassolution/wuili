import { exigirPlano } from "../_shared/exigirPlano.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { GatewayError, generateChatCompletion } from "npm:@lovable.dev/ai-gateway@0.1.11";
import type {} from "../_shared/gateway-models.d.ts";
import { z } from "npm:zod@3";
import { bannerDimensions, bearerToken, decodeBanner } from "./banner-image.ts";
import { baixarFotoDoProduto, gerarNoGemini, tentativasDoGemini, type ImagemDeEntrada } from "./gemini-imagem.ts";

const BodySchema = z.object({
  brandName: z.string().max(255).optional(),
  persona: z.string().max(1000).optional(),
  salesAngle: z.string().max(2000).optional(),
  palette: z.string().max(200).optional(),
  layout: z.string().max(80).optional(),
  scene: z.string().max(600).optional(),
  people: z.string().max(80).optional(),
  formato: z.enum(["capa", "detalhe", "produto", "estilo-de-vida", "estudio"]).optional(),
  /** Formato "estudio": a foto do produto do catálogo que vira foto de estúdio. */
  productImage: z.string().url().max(2000).optional(),
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const started = performance.now();
    const token = bearerToken(req.headers.get("Authorization"));
    const unauthorized = () => new Response(JSON.stringify({ error: "Entre na sua conta para gerar a imagem." }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    if (!token) return unauthorized();
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("Serviço de imagens indisponível");
    const storage = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await storage.auth.getUser(token);
    if (authError || !auth.user) return unauthorized();
    const acesso = await exigirPlano(storage, auth.user.id);
    if (acesso) return acesso;

    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return new Response(JSON.stringify({ error: "Dados da capa inválidos." }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    const { brandName, persona, salesAngle, palette, layout, scene, people, formato, productImage } = parsed.data;
    const detalhe = formato === "detalhe";
    // "estudio" (05/12/2026): Vitrine minimalista. A foto do catálogo vira um packshot de estúdio
    // (o MESMO produto, isolado, fundo branco, sombra suave). Só no Gemini direto (precisa da foto).
    const estudio = formato === "estudio";
    let fotoDoProduto: ImagemDeEntrada | null = null;
    if (estudio) {
      fotoDoProduto = productImage ? await baixarFotoDoProduto(productImage) : null;
      if (!fotoDoProduto) return new Response(JSON.stringify({ error: "Não consegui abrir a foto do produto." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Capa da Vitrine editorial (montagem do Tilo): foto de ponta a ponta, sem
    // painel/moldura, pessoa à direita e as cores escolhidas pela pessoa, suaves.
    // "produto" (05/12/2026): capa da Vitrine variedades, foto de produto em tela cheia (16:9 2K, Pro).
    const produto = formato === "produto";
    // "estilo-de-vida" (05/12/2026): capa da Vitrine leve, pessoa com o produto perto do rosto (16:9 2K, Pro).
    const estiloDeVida = formato === "estilo-de-vida";
    const telaCheia = layout === "tela-cheia" || produto || estiloDeVida;
    const paleta = typeof palette === "string" && palette.trim() ? palette.trim().slice(0, 200) : "";
    // Cena e modelos escolhidos pela variação da capa da loja (Vitrine moda).
    const cena = typeof scene === "string" && scene.trim() ? scene.trim().slice(0, 600) : "";
    const pessoas = typeof people === "string" && people.trim() ? people.trim().slice(0, 80) : "";
    const promptTelaCheia = `Full-bleed horizontal 16:9 fashion campaign photograph for an online store hero. The photo fills the ENTIRE frame edge to edge.

Scene:
- Store: ${salesAngle || "modern clothing store"}. Audience: ${persona || "confident young adults"}.
- ONE continuous setting across the whole image (never split into panels). The side away from the people is simply more of that same setting, calmer, where the store's headline will go.
${cena
  ? `- Composition: ${cena}\n- People: ${pessoas || "models"} wearing the store's kind of clothing.\n- Keep calm negative space on the side away from the people, as described in the composition.`
  : `- One or two ${pessoas || "models"} wearing the store's kind of clothing, standing in the RIGHT half of the frame, cropped naturally from about the knees or thighs up, slight low camera angle, confident editorial pose, looking toward or past the camera.\n- The LEFT 45% is calm negative space of the same background (no objects), where the store's headline will be placed later.`}

Color:
- Light, mood and color grade follow the composition above (hard sun, direct flash, night, black-and-white or golden hour): bold art direction like a real sportswear or fashion ad campaign, never a soft stock or catalogue photo.
- Store palette: ${paleta || "neutral tones"}. Use it as an accent (the backdrop, one garment or a light), never everyone dressed in matching palette colors, never an all-over color filter, never neon. If the composition says black-and-white, keep it black-and-white.

Strict constraints:
- NO borders, NO frames, NO margins, NO letterboxing, NO split screen, NO panels, NO collage, NO inset photo, NO poster-inside-a-photo.
- NO text, NO letters, NO typography, NO logos, NO brand marks, NO watermarks, NO UI anywhere (including on clothes and bags).
- Ultra sharp, magazine-quality, feels like a premium fashion campaign. (Do not write any brand name in the image.)`;

    const promptPadrao = `Wide cinematic e-commerce hero banner, horizontal 16:9 composition, high-end editorial fashion/lifestyle photography.

STYLE & MOOD (most important — drive the entire aesthetic from this):
- Brand vibe: ${salesAngle || "modern, timeless, aspirational"}
- Target audience feel: ${persona || "confident young adults with refined taste"}

Composition rules:
- Left third of the image MUST be visually calm and uncluttered (soft neutral background, empty space or minimal props) so overlaid text remains legible.
- Right two thirds contain the main visual subject that expresses the style/mood above (models, styled scene, atmospheric setting).
- Warm neutral palette: creams, beiges (#eeece7), soft whites, muted earthy tones. No saturated colors unless the vibe strictly demands it.
- Natural soft daylight, shallow depth of field, magazine-quality retouching.

Strict constraints:
- NO text, NO typography, NO logos, NO watermarks, NO UI elements anywhere in the image.
- NO product-focused catalog shots. This is a mood/style banner, not a product photo.
- Ultra sharp, cohesive, aspirational — feels like a luxury brand campaign for ${brandName || "the brand"}.`;
    // Imagem dos cards de categoria e atalhos da loja (mesma campanha da capa).
    const promptDetalhe = `Editorial fashion detail photograph for an online store's category card, same campaign as the store hero. The photo fills the entire frame.

Composition: ${cena}

Color: same light and color grade as the composition; palette (${paleta}) only as an accent, never an all-over filter or neon.

Strict constraints: NO text, letters, logos, brand marks, watermarks or UI anywhere (including on clothes, shoes and bags). NO borders, frames, margins, split screen, panels or collage. No empty area reserved for a headline. Ultra sharp, magazine quality.`;
    // Capa da Vitrine variedades (eletrônicos, casa, utilidades): produto na mão, sem modelo de moda.
    const promptProduto = `Full-bleed horizontal 16:9 premium product campaign photograph for an online store hero (consumer electronics, home and lifestyle). The photo fills the ENTIRE frame edge to edge.

Composition: ${cena || "Close-up of two hands gently raising one product toward the light in the upper center of the frame, cropped at the wrists, in front of a large soft translucent silk wave flowing across the frame."}

Store: ${salesAngle || "lifestyle products"}.
Color: soft, airy studio light on a misty pale background; the store palette (${paleta || "soft violet and white"}) lives in the flowing silk and the light, never as an all-over filter, never neon.
The lower-left third stays calm and soft (more of the same background and silk), where a very large headline will be placed later.

Strict constraints:
- Only hands, never a face or a full person.
- ONE product only, real and plausible, no brand marks.
- NO text, letters, numbers, logos, watermarks, UI, packaging text, borders, frames, panels or collage.
- Ultra sharp, high-end tech brand campaign, never a stock or catalogue photo.`;
    // Capa da Vitrine leve (beleza, cuidado pessoal, casa): retrato natural com UM produto, céu claro.
    const promptEstiloDeVida = `Full-bleed horizontal 16:9 premium lifestyle campaign photograph for an online store hero (personal care, beauty, home and wellness). The photo fills the ENTIRE frame edge to edge.

Composition: ${cena || "One natural-looking young adult, shoulders up, slightly right of center, relaxed smile, holding one product close to the face, clear soft sky, gentle sunlight. Left third and right edge calm."}

Store: ${salesAngle || "personal care products"}. Audience: ${persona || "adults who enjoy self-care"}.
Color: bright, airy natural daylight; the store palette (${paleta || "soft pastel"}) lives in the sky, the product and the clothing, never as an all-over filter, never neon. Real skin texture, no heavy retouching.
The left third stays calm (more of the same sky) for a headline; the right edge stays calm for a small floating card.

Strict constraints:
- ONE person only, ONE product only, real and plausible, label turned away.
- NO text, letters, numbers, logos, brand marks, watermarks, UI, borders, frames, panels or collage.
- Ultra sharp, high-end skincare or wellness brand campaign, never a stock or catalogue photo.`;
    const promptEstudio = `Use the product in the attached photo. Recreate it as ONE professional e-commerce studio packshot of that SAME product.

Keep the product exactly as it is: same shape, proportions, colors, materials, finish, buttons, lights and details. Do not redesign it, do not add or remove parts.

Studio treatment:
- Only the single main product, centered, filling about 65% of a square 1:1 frame, in a clean three-quarter view (or the angle of the source if it is already good).
- Seamless pure white background (#FFFFFF) edge to edge, like a cut-out PNG placed on white.
- Soft diffused studio lighting from above and the left, gentle highlights, true-to-life color, crisp focus.
- One soft, natural contact shadow directly under the product on the white floor. Nothing else.

Remove everything that is not the product: other objects, props, pedestals, plants, hands, people, packaging, boxes, cables and accessories lying around, extra views, collage panels, insets, borders, frames, scenery, reflections of rooms, and any text, price tags, badges, stickers, watermarks or logos added by the seller.

Strict: NO text, letters, numbers, logos or watermarks anywhere. Photorealistic, high-end catalogue quality, never an illustration or 3D render look.`;
    const prompt = estudio ? promptEstudio : detalhe ? promptDetalhe : estiloDeVida ? promptEstiloDeVida : produto ? promptProduto : telaCheia ? promptTelaCheia : promptPadrao;

    let imageUrl: string | undefined;
    let usedModel = "";
    let usedConfig = false;
    // Com GEMINI_API_KEY a imagem sai direto do Google e não gasta crédito da
    // Lovable. O gateway da Lovable fica de reserva: sem a chave, ou se o Gemini
    // falhar (cota, cobrança desligada, modelo fora do ar), para a loja não ficar sem imagem.
    const chaveGemini = Deno.env.get("GEMINI_API_KEY");
    if (chaveGemini) {
      // Só a capa em tela cheia usa o Pro; cards e atalhos saem no Flash (custo, 05/12/2026).
      const tentativasGemini = tentativasDoGemini(estudio ? "estudio" : detalhe ? "detalhe" : telaCheia ? "telaCheia" : "padrao");
      for (const [model, config] of tentativasGemini) {
        const resultado = await gerarNoGemini(chaveGemini, model, prompt, config, fetch, fotoDoProduto);
        usedModel = model;
        usedConfig = Boolean(config);
        if (resultado.ok) { imageUrl = resultado.imageUrl; break; }
        console.warn("generate-store-banner: gemini", JSON.stringify({ model, status: resultado.status, motivo: resultado.motivo }));
        // Cota ou chave sem acesso valem para todos os modelos: vai direto para a reserva.
        if ([401, 403, 429].includes(resultado.status)) break;
      }
      if (!imageUrl) console.warn("generate-store-banner: gemini_falhou_usando_lovable");
    }
    // A reserva da Lovable não recebe a foto do produto: sem o Gemini, a loja fica com a foto do catálogo.
    if (estudio && !imageUrl) return new Response(JSON.stringify({ error: "Não consegui tratar a foto agora." }), {
      status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

    // Capa em tela cheia: tenta o modelo de imagem mais forte (mais resolução,
    // segue melhor as cores e a proporção) e cai para o atual se o gateway não
    // tiver o modelo ou recusar a configuração de proporção/tamanho.
    const pedir = async (model: string, config: Record<string, string> | null) => {
      try {
        const messages = [{ role: "user" as const, content: prompt }];
        const options = { maxRetries: 0 };
        const data = model === "google/gemini-3-pro-image"
          ? await generateChatCompletion({ model: "google/gemini-3-pro-image", messages, modalities: ["image", "text"],
              ...(config ? { image_config: detalhe ? { aspect_ratio: "4:3", image_size: "1K" } as const : { aspect_ratio: "16:9", image_size: "2K" } as const } : {}) }, options)
          : await generateChatCompletion({ model: "google/gemini-2.5-flash-image", messages, modalities: ["image", "text"],
              ...(config ? { image_config: detalhe ? { aspect_ratio: "4:3" } as const : { aspect_ratio: "16:9" } as const } : {}) }, options);
        return { ok: true as const, status: 200, data };
      } catch (error) {
        if (!(error instanceof GatewayError)) throw error;
        console.warn("generate-store-banner: gateway", JSON.stringify({ model, image_config: Boolean(config),
          code: error.code, status: error.httpStatus, request_id: error.ids?.requestId }));
        // Never replay an ambiguous generation, credit/rate failure or provider denial.
        if (error.outcome === "unknown" || ["permission_denied", "authentication_error", "configuration_error"].includes(error.code)) throw error;
        return { ok: false as const, status: error.httpStatus ?? 500, error: error.code };
      }
    };
    const tentativas: [string, Record<string, string> | null][] = detalhe
      ? [
          // Reserva da Lovable também no Flash para os cards (custo, 05/12/2026).
          ["google/gemini-2.5-flash-image", { aspect_ratio: "4:3" }],
          ["google/gemini-2.5-flash-image", null],
        ]
      : telaCheia
      ? [
          ["google/gemini-3-pro-image", { aspect_ratio: "16:9", image_size: "2K" }],
          ["google/gemini-3-pro-image", null],
          ["google/gemini-2.5-flash-image", { aspect_ratio: "16:9" }],
          ["google/gemini-2.5-flash-image", null],
        ]
      : [["google/gemini-2.5-flash-image", null]];
    if (!imageUrl) {
    let response: Awaited<ReturnType<typeof pedir>> | undefined;
    for (const [model, config] of tentativas) {
      response = await pedir(model, config);
      usedModel = model;
      usedConfig = Boolean(config);
      // Limite e créditos valem para todos os modelos: não adianta tentar outro.
      if (response.ok || response.status === 429 || response.status === 402) break;
      console.warn(`generate-store-banner: ${model} ${config ? "com" : "sem"} image_config → ${response.status}`);
    }
    if (!response) throw new Error("Nenhuma tentativa de geração disponível");
    if (!response.ok) {
      const text = response.error;
      if (response.status === 429) return new Response(JSON.stringify({ error: "Limite de uso atingido. Tente novamente em alguns instantes." }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      if (response.status === 402) return new Response(JSON.stringify({ error: "Créditos esgotados. Adicione créditos ao seu workspace." }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      throw new Error(`Gateway error: ${response.status} ${text}`);
    }

    imageUrl = response.data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    }
    if (!imageUrl) throw new Error("Nenhuma imagem retornada pela IA");

    let dimensions: { width: number; height: number } | null = null;
    let stored = false;
    try {
      const image = decodeBanner(imageUrl);
      dimensions = bannerDimensions(image.bytes);
      const path = `${auth.user.id}/capas/${crypto.randomUUID()}.${image.extension}`;
      const { error: uploadError } = await storage.storage.from("assets").upload(path, image.bytes, {
        contentType: image.mime, cacheControl: "31536000", upsert: false,
      });
      if (uploadError) {
        console.warn("generate-store-banner: upload_failed", JSON.stringify({ code: uploadError.name }));
      } else {
        imageUrl = storage.storage.from("assets").getPublicUrl(path).data.publicUrl;
        stored = true;
      }
    } catch {
      // Keep the original data URL so storage failure cannot break store creation.
      console.warn("generate-store-banner: storage_fallback");
    }
    console.log("generate-store-banner: generated", JSON.stringify({ provedor: usedModel.startsWith("google/") ? "lovable" : "gemini", formato: formato ?? "capa", model: usedModel, image_config: usedConfig,
      width: dimensions?.width ?? null, height: dimensions?.height ?? null, elapsed_ms: Math.round(performance.now() - started), stored }));

    // `provedor` diz de onde veio a imagem ("gemini" = chave própria, "lovable" = reserva).
    return new Response(JSON.stringify({ imageUrl, provedor: usedModel.startsWith("google/") ? "lovable" : "gemini" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

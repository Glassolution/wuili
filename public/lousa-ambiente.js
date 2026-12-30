/*
 * Ambiente das telas ao vivo da lousa do admin (/admin/trackeamento).
 *
 * A lousa abre as telas reais da Velo em quadros (iframe). Este arquivo roda
 * antes do app, só dentro desses quadros (o index.html confere), e garante que
 * olhar a lousa não mexa em nada:
 *   - localStorage, sessionStorage e cookies viram memória: o login do admin
 *     não é lido pelo app do quadro nem alterado;
 *   - nenhuma gravação, medição, pixel ou cobrança sai daqui: só passam as
 *     leituras públicas da landing e as do catálogo;
 *   - as telas de dentro do painel abrem com um cliente de demonstração.
 *
 * Também leva a tela até o passo certo (cliques de `passos`), estica o quadro
 * até caber a tela inteira e avisa a lousa. O que cada tela pede vem no nome do
 * quadro, montado por src/lib/lousa/fluxo.ts.
 */
(function () {
  "use strict";

  var PREFIXO = "velo-lousa:";
  var mesmaOrigem = false;
  try {
    mesmaOrigem = window.parent !== window && window.parent.location.origin === window.location.origin;
  } catch (e) {
    mesmaOrigem = false;
  }
  if (!mesmaOrigem || window.name.indexOf(PREFIXO) !== 0) return;

  /** @type {{id:string,banco:string,logado?:boolean,pago?:boolean,quiz?:boolean,mlConectado?:boolean,passos?:Array<{clicar?:string,escrever?:string}>,sessao?:Record<string,string>}} */
  var tela = JSON.parse(window.name.slice(PREFIXO.length));
  var BANCO = new URL(tela.banco);
  var CHAVE_DA_SESSAO = "sb-" + BANCO.hostname.split(".")[0] + "-auth-token";

  /* ── Isolamento ─────────────────────────────────────────────────────────── */

  function trocar(alvo, nome, valor) {
    Object.defineProperty(alvo, nome, { configurable: true, get: function () { return valor; } });
  }

  function memoria(inicial) {
    var dados = new Map(Object.entries(inicial));
    var metodos = {
      getItem: function (k) { return dados.has(String(k)) ? dados.get(String(k)) : null; },
      setItem: function (k, v) { dados.set(String(k), String(v)); },
      removeItem: function (k) { dados.delete(String(k)); },
      clear: function () { dados.clear(); },
      key: function (i) { return Array.from(dados.keys())[i] ?? null; },
    };
    return new Proxy(metodos, {
      get: function (alvo, k) {
        if (k === "length") return dados.size;
        return k in alvo ? alvo[k] : dados.get(k);
      },
      set: function (_, k, v) { dados.set(String(k), String(v)); return true; },
      has: function (alvo, k) { return k in alvo || dados.has(k); },
      deleteProperty: function (_, k) { dados.delete(k); return true; },
      ownKeys: function () { return Array.from(dados.keys()); },
      getOwnPropertyDescriptor: function (_, k) {
        return dados.has(k) ? { configurable: true, enumerable: true, writable: true, value: dados.get(k) } : undefined;
      },
    });
  }

  var agora = new Date().toISOString();
  var CLIENTE = {
    id: "00000000-0000-4000-8000-00000000d3a0",
    aud: "authenticated",
    role: "authenticated",
    email: "cliente@velo.demonstracao",
    email_confirmed_at: agora,
    created_at: agora,
    last_sign_in_at: agora,
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { full_name: "Cliente Velo", velo_onboarding_pending: Boolean(tela.quiz) },
    identities: [],
  };
  var fim = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;
  var base64 = function (o) { return btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  var SESSAO = {
    access_token: base64({ alg: "HS256", typ: "JWT" }) + "." + base64({ sub: CLIENTE.id, role: "authenticated", exp: fim }) + ".demonstracao",
    refresh_token: "demonstracao",
    token_type: "bearer",
    expires_in: 30 * 24 * 3600,
    expires_at: fim,
    user: CLIENTE,
  };

  var guardado = {};
  if (tela.logado) {
    guardado[CHAVE_DA_SESSAO] = JSON.stringify(SESSAO);
    guardado["velo-onboarding-" + (tela.quiz ? "pending:" : "done:") + CLIENTE.id] = "1";
  }

  // Só o crachá do admin, lido na hora de buscar o catálogo e nunca entregue ao app.
  var guardadoDeVerdade = window.localStorage;
  var buscarDeVerdade = window.fetch.bind(window);
  function crachaDoAdmin() {
    try {
      return JSON.parse(guardadoDeVerdade.getItem(CHAVE_DA_SESSAO) || "null").access_token || null;
    } catch (e) {
      return null;
    }
  }

  try {
    trocar(window, "localStorage", memoria(guardado));
    trocar(window, "sessionStorage", memoria(tela.sessao || {}));
    Object.defineProperty(document, "cookie", { configurable: true, get: function () { return ""; }, set: function () {} });
    // Sem isto o login de demonstração seria anunciado às outras abas do admin.
    trocar(window, "BroadcastChannel", undefined);
    trocar(navigator, "locks", undefined);
    // Os pixels da Velo (Meta e TikTok) respeitam este aviso e nem carregam.
    trocar(navigator, "globalPrivacyControl", true);
    if (window.localStorage === guardadoDeVerdade) throw new Error("memória não trocada");
  } catch (e) {
    // Sem isolamento garantido, a tela não abre.
    window.stop();
    document.documentElement.textContent = "";
    throw e;
  }

  window.addEventListener("submit", function (e) { e.preventDefault(); });
  navigator.sendBeacon = function () { return true; };
  window.open = function () { return null; };
  window.print = function () {};
  window.alert = function () {};
  window.confirm = function () { return false; };

  var srcDeScript = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src");
  Object.defineProperty(HTMLScriptElement.prototype, "src", {
    configurable: true,
    enumerable: true,
    get: srcDeScript.get,
    set: function (v) {
      if (new URL(v, location.href).origin === location.origin) srcDeScript.set.call(this, v);
    },
  });

  function Mudo() {}
  Mudo.prototype = { readyState: 0, send: function () {}, close: function () {}, addEventListener: function () {}, removeEventListener: function () {}, open: function () {}, abort: function () {}, setRequestHeader: function () {} };
  window.WebSocket = Mudo;
  window.EventSource = Mudo;
  window.XMLHttpRequest = Mudo;

  /* ── Rede: só leitura ───────────────────────────────────────────────────── */

  var NUMEROS_PUBLICOS = /^\/functions\/v1\/(landing-stats|funil-numeros|catalog)$/;
  var CATALOGO = /^\/rest\/v1\/(catalog_products|collections|collection_products)$/;
  var CATALOGO_RPC = /^\/rest\/v1\/rpc\/(get_trending_products|mobile_catalog_popularity)$/;

  function responder(corpo, status, cabecalhos) {
    return new Response(corpo === null ? null : JSON.stringify(corpo), {
      status: status || 200,
      headers: Object.assign({ "content-type": "application/json", "content-range": "*/0" }, cabecalhos || {}),
    });
  }

  function vazio(caminho, metodo, aceita) {
    if (caminho === "/auth/v1/user") return tela.logado ? responder(CLIENTE) : responder({ message: "sem sessão" }, 401);
    if (caminho === "/auth/v1/token") return tela.logado ? responder(SESSAO) : responder({ message: "sem sessão" }, 400);
    if (caminho === "/functions/v1/auth-email-exists") return responder({ exists: false });
    if (caminho === "/functions/v1/ml-seller-status") return responder({ connected: true, canList: true });
    if (caminho === "/functions/v1/chat") {
      return responder({ response: "Aqui entra a descrição que a Velo escreve sozinha para o produto escolhido, pronta para o anúncio." });
    }
    if (caminho === "/rest/v1/user_integrations" && tela.mlConectado) {
      var conta = { platform: "mercadolivre", access_token: "demonstracao" };
      return responder(aceita.indexOf("pgrst.object") >= 0 ? conta : [conta]);
    }
    // Sem plano pago o painel manda para /planos (ExigePlano).
    if (caminho === "/rest/v1/subscriptions" && tela.pago) {
      var plano = { id: "demonstracao", user_id: CLIENTE.id, plan: "base", status: "active", provider: "validapay", purchase_kind: "subscription", billing_cycle: "monthly", current_period_end: new Date(fim * 1000).toISOString(), created_at: agora };
      return responder(aceita.indexOf("pgrst.object") >= 0 ? plano : [plano]);
    }
    if (caminho.indexOf("/rest/v1/") !== 0) return responder({});
    if (metodo === "HEAD") return responder(null);
    if (aceita.indexOf("pgrst.object") >= 0) return responder({ code: "PGRST116", message: "0 rows", details: "0 rows", hint: null }, 406);
    return responder([]);
  }

  var emVoo = 0;
  window.fetch = function (entrada, opcoes) {
    var pedido;
    try {
      pedido = new Request(entrada, opcoes);
    } catch (e) {
      return Promise.reject(e);
    }
    var url = new URL(pedido.url);
    if (url.protocol === "data:" || url.protocol === "blob:") return buscarDeVerdade(pedido);
    var leitura = pedido.method === "GET" || pedido.method === "HEAD";
    if (url.origin !== BANCO.origin || (url.origin === location.origin && !/^\/(rest|auth|functions|storage|realtime)\/v1\//.test(url.pathname))) {
      if (url.origin === location.origin && leitura) return buscarDeVerdade(pedido);
      return Promise.resolve(responder({}));
    }
    var liberado =
      NUMEROS_PUBLICOS.test(url.pathname) || (leitura && CATALOGO.test(url.pathname)) || CATALOGO_RPC.test(url.pathname);
    if (!liberado) return Promise.resolve(vazio(url.pathname, pedido.method, pedido.headers.get("accept") || ""));

    var cabecalhos = new Headers(pedido.headers);
    if ((cabecalhos.get("authorization") || "").indexOf(".demonstracao") >= 0 || !NUMEROS_PUBLICOS.test(url.pathname)) {
      var cracha = crachaDoAdmin();
      if (cracha) cabecalhos.set("authorization", "Bearer " + cracha);
      else cabecalhos.delete("authorization");
    }
    emVoo += 1;
    return buscarDeVerdade(new Request(pedido, { headers: cabecalhos })).finally(function () { emVoo -= 1; });
  };

  /* ── Tela parada e inteira à vista ──────────────────────────────────────── */

  var consultar = window.matchMedia.bind(window);
  window.matchMedia = function (regra) {
    return consultar(/prefers-reduced-motion/.test(regra) ? "all" : regra);
  };

  // Tudo conta como visível: a lousa mostra a tela toda, sem rolagem.
  window.IntersectionObserver = function (aoVer) {
    var eu = this;
    this.root = null;
    this.rootMargin = "0px";
    this.thresholds = [0];
    this.observe = function (alvo) {
      setTimeout(function () {
        var caixa = alvo.getBoundingClientRect();
        aoVer([{ target: alvo, isIntersecting: true, intersectionRatio: 1, boundingClientRect: caixa, intersectionRect: caixa, rootBounds: null, time: performance.now() }], eu);
      }, 0);
    };
    this.unobserve = this.disconnect = function () {};
    this.takeRecords = function () { return []; };
  };

  var estilo = document.createElement("style");
  estilo.textContent =
    "*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:1ms!important;transition-delay:0s!important;caret-color:transparent!important;will-change:auto!important;scrollbar-width:none!important}" +
    // Avisos passageiros ficariam parados por cima da tela.
    "[data-sonner-toaster],[data-velo-toast]{display:none!important}" +
    "::-webkit-scrollbar{display:none!important}";
  document.head.appendChild(estilo);
  document.addEventListener("playing", function (e) { e.target.pause(); }, true);
  // O app foca campos sozinho; aqui isso puxaria o teclado da lousa.
  HTMLElement.prototype.focus = function () {};
  // O original rola também quem está em volta do quadro, e a lousa sairia do lugar.
  Element.prototype.scrollIntoView = function () {
    var caixa = this.getBoundingClientRect();
    for (var pai = this.parentElement; pai; pai = pai.parentElement) {
      if (pai.scrollHeight <= pai.clientHeight + 1) continue;
      var area = pai === document.documentElement ? { top: 0, bottom: window.innerHeight } : pai.getBoundingClientRect();
      if (caixa.top < area.top) pai.scrollTop += caixa.top - area.top;
      else if (caixa.bottom > area.bottom) pai.scrollTop += caixa.bottom - area.bottom;
      caixa = this.getBoundingClientRect();
    }
  };

  function esperar(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  var mudouEm = performance.now();
  new MutationObserver(function () { mudouEm = performance.now(); }).observe(document, { childList: true, subtree: true, characterData: true });

  /** Espera a tela assentar: sem busca em andamento nem mudança por um instante. */
  async function assentar(limite) {
    var comecou = performance.now();
    await esperar(250);
    while (performance.now() - comecou < limite) {
      if (emVoo === 0 && performance.now() - mudouEm > 450) return;
      await esperar(120);
    }
  }

  /** Está na tela e por cima: com um modal aberto, o que ficou atrás não conta. */
  function aparece(el) {
    if (!el.getClientRects().length || el.disabled) return false;
    el.scrollIntoView();
    var caixa = el.getBoundingClientRect();
    var emCima = document.elementFromPoint(caixa.left + caixa.width / 2, caixa.top + caixa.height / 2);
    return Boolean(emCima && (el.contains(emCima) || emCima.contains(el)));
  }

  function botao(texto) {
    var alvo = texto.toLocaleLowerCase("pt-BR");
    var ler = function (el) { return (el.innerText || "").trim().toLocaleLowerCase("pt-BR"); };
    var todos = Array.from(document.querySelectorAll("button, a, [role=button]"))
      .filter(function (el) { return ler(el).indexOf(alvo) === 0; })
      .filter(aparece);
    return todos.find(function (el) { return ler(el) === alvo; }) || todos[0];
  }

  /** Dá um passo como a pessoa daria. Devolve false se o botão ou campo não existe mais. */
  async function dar(passo) {
    for (var i = 0; i < 40; i += 1) {
      if (passo.clicar) {
        var alvo = botao(passo.clicar);
        if (alvo) { alvo.click(); return true; }
      } else {
        var campo = Array.from(document.querySelectorAll("input:not([type=hidden]):not([type=checkbox])")).filter(aparece).pop();
        if (campo) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, passo.escrever);
          campo.dispatchEvent(new Event("input", { bubbles: true }));
          // Numa troca de tela o campo pode ser recriado vazio: só segue se o texto ficou.
          await esperar(500);
          if (campo.isConnected && campo.value === passo.escrever && aparece(campo)) return true;
        }
      }
      await esperar(150);
    }
    return false;
  }

  /* Página que rola inteira: os `vh` viram px antes de esticar, senão a dobra
     (100vh) cresceria junto com o quadro. */
  var ALTURA = window.innerHeight;
  var LARGURA = window.innerWidth;
  var congelada = false;
  var UNIDADE = /(-?\d*\.?\d+)(?:[sld])?(vh|vmin|vmax)\b/g;
  var emPx = function (texto) {
    return texto.replace(UNIDADE, function (_, n, u) {
      var base = u === "vh" ? ALTURA : u === "vmin" ? Math.min(ALTURA, LARGURA) : Math.max(ALTURA, LARGURA);
      return (Number(n) * base) / 100 + "px";
    });
  };
  var soMinimos = false;
  function congelarEstilo(estilo) {
    for (var i = 0; i < estilo.length; i += 1) {
      var nome = estilo[i];
      if (soMinimos && nome !== "min-height") continue;
      var valor = estilo.getPropertyValue(nome);
      UNIDADE.lastIndex = 0;
      if (UNIDADE.test(valor)) estilo.setProperty(nome, emPx(valor), estilo.getPropertyPriority(nome));
    }
  }
  function congelarRegras(regras) {
    Array.from(regras).forEach(function (regra) {
      if (regra.style) congelarEstilo(regra.style);
      if (!soMinimos && regra.media && /height/.test(regra.media.mediaText)) {
        regra.media.mediaText = consultar(regra.media.mediaText).matches ? "all" : "not all";
      }
      if (regra.cssRules) congelarRegras(regra.cssRules);
    });
  }
  /** No painel a janela cresce de verdade; só o mínimo de cada bloco (`min-h-screen`) fica no tamanho original. */
  function congelar(minimos) {
    soMinimos = Boolean(minimos);
    Array.from(document.styleSheets).forEach(function (folha) {
      try { congelarRegras(folha.cssRules); } catch (e) { /* folha de outro site (fontes): não tem vh */ }
    });
    document.querySelectorAll("[style*='vh']").forEach(function (el) { congelarEstilo(el.style); });
    if (!soMinimos) trocar(window, "innerHeight", ALTURA);
    congelada = true;
  }

  /** O meio da tela é um modal ou o painel, que ficam presos à janela? */
  function presaNaJanela() {
    var el = document.elementFromPoint(LARGURA * 0.55, window.innerHeight / 2);
    for (; el && el !== document.body; el = el.parentElement) {
      if (getComputedStyle(el).position === "fixed") return true;
    }
    return false;
  }

  /** Quanto falta de altura na área que rola no meio da tela (painel ou modal). */
  function sobraNoMeio() {
    var sobra = 0;
    var altura = window.innerHeight;
    var el = document.elementFromPoint(LARGURA * 0.55, altura / 2);
    for (; el && el !== document.body; el = el.parentElement) {
      var rola = /auto|scroll/.test(getComputedStyle(el).overflowY);
      if (rola && el.clientHeight > altura * 0.3) sobra = Math.max(sobra, el.scrollHeight - el.clientHeight);
    }
    return sobra;
  }

  function avisar(dados) {
    window.parent.postMessage(Object.assign({ fonte: "velo-lousa", id: tela.id }, dados), location.origin);
  }

  // Página que rola inteira ou janela com área que rola por dentro: decidido uma vez só,
  // porque depois de esticar o quadro as duas medem igual.
  var modo = "";
  async function inteira() {
    var pagina = function () { return Math.max(document.documentElement.scrollHeight, document.body.scrollHeight); };
    window.scrollTo(0, 0);
    // Sobra pequena na página é folga de layout fixo, não conteúdo.
    if (!modo && sobraNoMeio() > 4) modo = "janela";
    if (!modo && pagina() > ALTURA + 40 && !presaNaJanela()) modo = "pagina";
    if (modo === "pagina") {
      if (!congelada) congelar();
      avisar({ altura: pagina() });
      return;
    }
    if (modo === "janela" && !congelada) congelar(true);
    // Painel e modais: a janela cresce o que falta (duas voltas bastam).
    for (var i = 0; i < 3; i += 1) {
      var falta = sobraNoMeio();
      if (falta < 4) break;
      var altura = window.innerHeight + falta;
      avisar({ altura: altura });
      // Só mede de novo depois que o quadro cresceu; senão a mesma falta entra duas vezes.
      for (var volta = 0; volta < 20 && window.innerHeight < altura - 1; volta += 1) await esperar(100);
      await esperar(150);
    }
  }

  /**
   * Tela pronta é uma foto: nada mais rola, gruda ou anima. Sem isso cada uma delas vira
   * dezenas de camadas de vídeo, a memória acaba e aparecem quadros em branco ao dar zoom.
   */
  function parar() {
    document.getAnimations().forEach(function (animacao) {
      try { animacao.commitStyles(); animacao.cancel(); } catch (e) { /* de pseudo-elemento: não dá para fixar */ }
    });
    // Lê tudo antes de escrever, para o navegador calcular o layout uma vez só.
    var trocas = [];
    var grudados = [];
    document.querySelectorAll("*").forEach(function (el) {
      var visto = getComputedStyle(el);
      var troca = {};
      if (/auto|scroll/.test(visto.overflowY)) troca["overflow-y"] = "hidden";
      if (/auto|scroll/.test(visto.overflowX)) troca["overflow-x"] = "hidden";
      if (visto.position === "sticky") {
        troca.position = "relative";
        troca.inset = "auto";
        grudados.push([el, el.getBoundingClientRect().top]);
      }
      // `translate3d` e afins viram a mesma posição em 2D.
      if (visto.transform.indexOf("matrix(") === 0) troca.transform = visto.transform;
      if (visto.backfaceVisibility === "hidden") troca["backface-visibility"] = "visible";
      // Vidro fosco em botão miúdo não se nota; nos painéis grandes ele fica.
      if (visto.backdropFilter && visto.backdropFilter !== "none" && el.offsetWidth * el.offsetHeight < 9000) troca["backdrop-filter"] = "none";
      if (Object.keys(troca).length) trocas.push([el, troca]);
    });
    trocas.forEach(function (par) {
      Object.keys(par[1]).forEach(function (nome) { par[0].style.setProperty(nome, par[1][nome], "important"); });
    });
    // O que estava grudado fica onde aparecia, e não na posição de origem.
    grudados.forEach(function (par) {
      var falta = par[1] - par[0].getBoundingClientRect().top;
      if (Math.abs(falta) > 0.5) par[0].style.setProperty("top", falta + "px", "important");
    });
  }

  async function preparar() {
    if (document.readyState !== "complete") await new Promise(function (ok) { window.addEventListener("load", ok, { once: true }); });
    await assentar(9000);
    var chegou = true;
    for (var passo of tela.passos || []) {
      chegou = await dar(passo);
      if (!chegou) break;
      await assentar(3500);
    }
    document.querySelectorAll("img[loading=lazy]").forEach(function (img) { img.loading = "eager"; });
    await assentar(2500);
    await inteira();
    avisar({ pronta: true, chegou: chegou });
    // Fotos que chegam depois ainda mudam a altura.
    for (var espera of [1500, 4000]) {
      await esperar(espera);
      document.querySelectorAll("img[loading=lazy]").forEach(function (img) { img.loading = "eager"; });
      await inteira();
    }
    parar();
  }

  void preparar();
})();

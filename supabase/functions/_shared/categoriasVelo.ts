// Categorias fixas da Velo (28/12/2026, pedido do dono): pelo TIPO do produto.
//
// Antes, catalog_products.category recebia o nome cru da C7: 358 produtos ativos em "Fora de Estoque",
// campanhas ("Copa do Mundo", "Mais vendidos") e nomes repetidos. Agora:
//   • category        = uma das CATEGORIAS_VELO, escolhida aqui
//   • c7_category     = nome cru da C7 (fica guardado, dá para refazer ou voltar atrás)
//   • etiqueta        = campanha da C7, opcional; nunca é categoria
//   • category_regra  = versão desta regra; mudou a regra, suba REGRA_CATEGORIAS e a sync reclassifica
//
// Ordem: título → categoria do Mercado Livre → categoria da C7 → "Casa e Organização".
// Quando o título não decide, ou briga com uma categoria específica da C7, o produto sai como `duvidoso`
// (só para conferência; nada é bloqueado por isso).
// Usado pela sync da API, por "Criar produtos pela API" e pelo scraper. Roda em Deno e no Vite.

export const REGRA_CATEGORIAS = 1;

export const CATEGORIAS_VELO = [
  "Casa e Organização",
  "Cozinha",
  "Iluminação",
  "Elétrica",
  "Ferramentas",
  "Áudio",
  "Celulares e Tablets",
  "Informática",
  "Games",
  "TV e Vídeo",
  "Foto e Criação de Conteúdo",
  "Segurança",
  "Relógios e Smartwatches",
  "Beleza e Cuidados Pessoais",
  "Saúde e Bem-estar",
  "Bebês",
  "Brinquedos e Jogos",
  "Automotivo e Motos",
  "Esporte e Lazer",
  "Papelaria e Escritório",
  "Festas e Decoração",
  "Moda e Acessórios",
  "Pet",
] as const;
export type CategoriaVelo = (typeof CATEGORIAS_VELO)[number];

const CONJUNTO = new Set<string>(CATEGORIAS_VELO);
export const ehCategoriaVelo = (nome: unknown): nome is CategoriaVelo => typeof nome === "string" && CONJUNTO.has(nome);

const limpar = (s: unknown): string =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Primeira que casar vence, então o específico vem antes do genérico ("fone infantil" antes de "fone",
// "suporte de celular para moto" antes de "moto"). \b em tudo: "pet" não pode casar com "tapete".
const REGRAS: Array<[CategoriaVelo, RegExp]> = [
  // ── exceções que enganariam as regras gerais
  ["Papelaria e Escritório", /\b(livros? de colorir|bobbie goods|codigos? de barras?|codigo de barra|impressora (de )?(etiquetas?|termica)|mini impressora (portatil|termica)|papel (termico|para impressora)|etiquetas?|etiquetadora|relogio (de )?ponto|maquina ponto|calculadora|apresentador de slides|cracha|telefone gondola|material escolar|cadernos?|canetinhas?|aquarela|papelaria|scrapbook|livro cozy)\b/],
  ["Foto e Criação de Conteúdo", /\bring light\b/],
  ["Ferramentas", /\b(alicate (crimpar|de corte|de bico|de pressao|tesoura)|testador(?! de pilha)|jogo de ferramentas|kit chaves|motosserras?|endoscopi(ca|co|o)|desempenadeira|anemometro|detector de metais)\b/],
  ["Casa e Organização", /\b(sabonete liquido 350ml|mata mosquitos?|isqueiro eletronico|(mala bagagem|bagagem mala)|limpa telas|aspirador portatil anti)\b/],
  ["Iluminação", /\b(lampada bluetooth|mini lanterna|lanterna tatica|lanterna led portatil)\b/],
  ["Celulares e Tablets", /^smartphone\b|\bcarregador sem fio magnetico\b/],
  ["Informática", /\b(webcam|repetidor|memoria ram)\b/],
  ["Saúde e Bem-estar", /\bcocix\b/],
  ["Esporte e Lazer", /\b(ping pong|contencao p pesca|boxe|protecao de corrida)\b/],
  ["Festas e Decoração", /\bquebra nozes\b/],
  ["Bebês", /\b(baba eletronica|baby monitor|mamadeiras?|tira leite|recem nascidos?|ruido branco|sonar fetal|balanca digital pediatrica|formas de gelo papinha)\b/],
  ["Automotivo e Motos", /\b(placa carro|pinca de freio|embolo)\b/],
  ["Pet", /\b(pet tosa|tosa pet|maquina tosa|gatos? e caes|caes gatos)\b/],
  ["Brinquedos e Jogos", /\b(pelucia|brinquedos?|bichinho virtual|carrinho|bate (e )?volta|blocos? (de )?montar|blocos magneticos|beyblades?|lego|cubo magico|domino|quebra cabeca|montessori|montessoriano|xadrez|bilhar|sinuca|pebolim|poker|embaralhador|bonec[ao]|figura articulada|dummy|fidget|squishy|arminha|arma (de )?agua|metralhadora|lanca teia|album|figurinhas?|jogo (da velha|de tabuleiro|crocodilo|pula pirata|stop|p famila|do pinguim)|stop tapple|animais (selvagens|da fazenda)|cobras de|hover ball|bola magica|bola flutuante|mini bola de futebol|carro controle remoto|capivara que pula|coelho de|teclado eletronico musical|violao|xilofone|gaita|mini bateria infantil|tablet lousa|lousa magica|quadro (magico|educativo)|prancheta magnetica infantil|pista de carrinhos|caminhao (bate|carretinha|de bombeiro|dino|maquina|transformers)|helicoptero maluco|triciclo|walk(ie)? talk(ie)?( radio comunicador)? infantil|ballon|simulador bebe|velociracer|ben 10|patocaminhao|formula 1|cofrinho infantil|tabuleiro em madeira|classificacao em forma|raquetes velcro|parafusadeira furadeira eletrica pilha infantil|ferramentas infantil|maquiagem para criancas|livro educativo infantil|diverbloc|bola abre|alimentos de borracha|microfone infantil recarregavel|cacto dancante|torta na cara)\b/],
  ["Papelaria e Escritório", /\b(caneta (3d|brush|esferografica|hidrografica|marcador|apagavel)|estojo (box|escolar)|kit estojo escolar|grampeador|pasta (organizadora|sanfonada)|(organizador|gavetas?) .*(escritorio|porta arquivos)|porta arquivos)\b/],
  ["Moda e Acessórios", /\b(mochila|camisas?|camisetas?|colar|tiara(?! laco)|sutia|bone|vestido|bolsa (cintura|transparente)|brinco|pulseiras unissex|cachecol|broche|furar orelha|porta joias|porta oculos|estojo porta oculos|oculos (de sol|inteligente)|fita sutia)\b/],
  ["Festas e Decoração", /\b(natal|natalin[ao]s?|noel|juninos?|festao|maneki neko|vela (led|decorativa|artificial)|quebra nozes|estrela (brilhante|dourada)|ponteira para arvore|arvore|taca copa|torcida|bandeira|mao inflavel|leque|pisca pisca|bola dourada|luz de festa|globo jogo de luz|fontes de agua internas|happy baby|jogo de luz)\b/],

  // ── veículos (antes de câmera, som, suporte e carregador)
  ["Automotivo e Motos", /\b(automotiv[ao]s?|veicular(es)?|carplay|android auto|2 ?din|1 ?din|multimidia (mp5|mp10|2|universal|1)|dash ?cam|camera (de )?(re|carro|para carro)|camera re|espelhamento camera traseira|pneus?|parabrisa|estacionamento|echo auto|auxiliar de partida|calibrador|giroflex|motosserra ?0|escapamento|chave de roda|fluido de freio|pastilhas encolher|encosto de cabeca|(almofada|suporte|carregador|ventilador|inversor|organizador|adaptador|apoio|alarme|trava|assento|lampada|tomada|led)\b.*\b(carro|moto|caminhao|isqueiro)|dvr|capacete|ar condicionado automotivo|bateria 12v|teste de bateria|voltagem carro|carro musica|rolagem de janelas|cinta catraca|rastreador por gps|tela (monitor )?(tft|de toque portatil|monitor espelhamento)|chamada som carro|radio veicular|bluetooth usb musica|inversor (de|carro|conversor))\b/],
  ["Celulares e Tablets", /\b(suporte (ajustavel dobravel tablet|apoiador de celular|celular|de celular|de telefone|magnetico (celular|dobravel)|giratorio ajustavel tablet|de pescoco magnetico|case capa celular|gimbal)|capa para xiaomi|keyboard case|suporte de mao dedos|bolsa case prova|chave para abrir celular|novo suporte magnetico)\b/],

  // ── áudio, telas e informática
  ["Games", /^(?!.*\b(fire tv|fire stick|case|usb 4 40gbps)\b).*\b(gamepad|game pad|joystick|fliperama|controle para celular|controle memo|ps5|ps4 xbox|xbox|nintendo|wii|switch2|dualsense|oculos (vr|de realidade)|realidade virtual|controle remoto vr|mobilador|cadeira gamer|volante de mesa)\b/],
  ["Foto e Criação de Conteúdo", /\b(ring light|tripe (bluetooth|suporte|profissional|estabilizador)|bastao (tripe|de luz|tubo)|estabilizador|gimbal|stedicam|iluminador|selfie|vlogg?|led de (video|preenchimento)|luz de preenchimento|led camera celular|camera (digital|infantil|de foto|de impressao)|impressora (camera|fotografica)|plataforma giratoria fotografia|porta retrato digital|lapela|hollyland|microfone duplo|condensador|fotografia)\b(?!.*\bespelho ima\b)|\btela selfie\b/],
  ["Relógios e Smartwatches", /\b(smart ?watch|smart ?band|mi band|redmi watch|amazfit|relogio (smart|a prova|xiaomi)|pulseira loop|watch \d)\b/],
  ["Bebês", /\b(tapete atividade|girafinha bebe|para bebes?)\b/],
  ["TV e Vídeo", /\b(fire (tv|stick)|chromecast|google tv|tv (box|stick)|mi (box|stick|tv)|conversor (digital|dtv)|projetor (t6|portatil)|mini projetor|antena digital|smart tv|suporte tv|suporte aquario de tv|tv samsung|dvd player|(transmissor|splitter|extensor) .*hdmi|transmissor hdmi|hdmi 1x8|tela monitor|mini teclado keybooar|controle mini teclado|placa de captura|limpa lente)\b/],
  ["Áudio", /\b(cabo de audio|radio portatil|fones?|headphone|headset|earbuds?|redmi buds|caixinha|caixa (de )?som|alto falante|speaker|subwoofer|amplificador (de|professor)|megafone|microfones?|karaoke|radio (classic|retro)|gravador (de voz|digital)|echo (dot|pop|show|spot)|sound pocket|mixer de audio|transmissor bluetooth|walk talk|intercomunicador|adaptador (bluetooth entrada|p2 x)|adaptador receptor bluetooth)\b/],
  ["Segurança", /\b(cameras? (de )?(seguranca|video|ip|externa|solar|inteligente|xiaomi)|camera (movel|escondida)|cameras escutas|tapo|campainha|olho magico|fechadura|garagem|alarme|cadeado|trava (para porta|cadeado)|(camera|cabo) .*cftv|reconhecimento facial|detector (de camera|localizador)|localizador|rastreador|placas de sinalizacao)\b/],
  ["Cozinha", /\b(cafe expresso|cafeteira)\b/],
  ["Celulares e Tablets", /\b(celular (caterpillar|para idoso)|positivo p\d+|tablet|power ?bank|bateria externa|carregador (portatil|usb|sem fio|turbo|de tomada|por inducao|duplo ps)|estacao de carrega|cabo (carregador|celular|usb|tipo c|2 metros|kd|adaptador (p|type))|cabo tipo|otg|kit adaptador kd|caneta (stylus|touch)|telefone|carregador de carro|controlador de carregamento)\b/],
  ["Informática", /^(?!.*\b(tomadas?|lanterna|mascara|bateria)\b).*\b(mouse ?pad|mouse|teclado|hub|pendrive|ssd|hd externo|disco (rigido|solido)|case (hd|usb|p hd)|cartao de memoria|leitor de cartao|webcam|roteador|modem|repetidor|wi ?fi usb|usb (sem fio|wi ?fi|bluetooth|3 0)|wifi usb|ethernet|rj45|(cabo|placa|conversor) de rede|starlink|notebook|displayport|hdmi|usb c|usb 4|monitor com|gravador externo|fonte de alimentacao atx|dissipador|adaptador wifi|switch 8 portas|repetidor sinal|fonte carregador)\b/],

  // ── corpo
  ["Pet", /\b(pets?|cao|caes|gatos?|aquario)\b(?!.*\b(sorte|led bluetooth|sofa)\b)/],
  ["Beleza e Cuidados Pessoais", /\b(limpeza facial|esponjas redondas para maquiagem|secador (profissional|de cabelo)|maquina (de )?acabamento)\b/],
  ["Saúde e Bem-estar", /\b(massagead?or[ae]?|massagem|massageadora|shiatsu|pressao (arterial|digital)|aparelho de pressao|medidor (de pressao|de glicose|profissional pressao)|oximetro|nebulizador|joelheira|cotoveleira|munhequeira|ombreira|corretor postural|corretivo ortopedico|lombar|acupuntura|ortopedic[ao]|bioimpedancia|aquecedor eletrico da articulacao|auditiv(a|as)?|tampoes de ouvido|termometro digital infravermelho|spa dos pes|irrigador bucal|escova de dentes|almofada de pescoco|abafador|fisioterapia|terapeutica)\b(?!.*\b(couro cabeludo|facial corporal|rosto)\b)/],
  ["Beleza e Cuidados Pessoais", /\b(barbeador|barbear|barba|cabelo|capilar|cabelei?reiro|kemei|aparador (de pelo|cortador|eletrico|portatil)|aparador|depilador|depilar|depilatta|chapinha|prancha|modelador|manicure|unhas?|cilios|sombras?|maquiagem|blush|batom|hidratante|micelar|demaquilante|pinceis|paleta|gloss|facial|sabonete (facial|liquido)|locao|creme|dermaroller|massageador|lixa|lixador|radio frequencia|mascara led|argila|bath bomb|bomba de banho|navalha|cosmeticos|clipper|cortar e aparar|pezinho|pes eletrico|maquina de corte|gel e)\b/],

  // ── casa
  ["Esporte e Lazer", /\b(pesca|isca|iscas|molinete|carretilha|covo|dyneema|camping|barraca|bicicleta|bike|academia meio dedo|luva (de academia|para pratica)|levantamento de peso|hand grip|plataforma vibratoria|ping pong|boias|cooler vira|praia|sobrevivencia|faca de caca|drone|kite|chuveiro portatil|squeeze|metais manual|corrida)\b(?!.*\b(lanterna|lampada|led)\b)/],
  ["Cozinha", /^(?!.*\blixeira\b).*\b(cozinha|acucareiro|sanduicheira|panelas?|frigideira|fritadeira|air fryer|cafeteira|cafe|chaleira|liquidificador|processador|triturador|moedor|espremedor|mixer|batedor|descascador|fatiador|ralador|facas?|cutelo|talher(es)?|churrasco|churrasqueira|hamburguer|crepeira|donuts|bolos?|ovos|pipoqueira|torradeira|grill|assadeira|formas?|marmita|lancheira|lunch|garrafas?|garrafoes|caneca|copo|potes?|temperos?|condimento|cereais|azeite|sal e|abridor|vinho|caipirinha|bomboniere|escorredor|louca|fruteira|cesto (de frutas|p fritura)|guardanapo|geladeira hermetico|geladeira caixa|organizador geladeira|organizadores geladeira|seladora|selagem|tabua|afiador|amolar|cooktop|fogareiro|fogao eletrico|batata|alimentos?|balanca digital (alimento|de precisao)|sanduiche|colheres|torneira eletrica|carne|cronometro magnetico rotatorio|bandeja)\b(?!.*\b(suporte de rodinhas)\b)/],
  ["Iluminação", /\b(luminarias?|lampadas?|lampiao|lanternas?|holofote|abajur|plafon|downlight|spot|ventilador com luz|fita de rgb|projetor (astronauta|de luz)|luz (de trabalho|led)|cordao de luz|led portatil|modulo de luz|refletor|maquina de luz)\b/],
  ["Ferramentas", /\b(alicate|chaves?|ferramentas?|broca|brocas|furadeira|parafusadeira|retifica|lixadeira|serra|serrote|motosserras?|multimetro|amperimetro|solda|soldador|soprador|macarico|torquimetro|paquimetro|nivel laser|trena|detector de metais|estilete|tesouras?|martelete|desempenadeira|pistola (de pintura|de pino|succao)|aerografo|tupia|cortador de vidro|instalador hidraulico|machadinha|endoscopi[ac]|endoscopio|microscopio|termometro laser|caneta (detectora|teste)|testador|tensao|ponta de prova|haste elevacao|compressor|pulverizador|ponteiras|anemometro|pistola de|relojoaria|pincas|ima de neodimio|medidor digital de ph|maleta organizadora ferramenta|guia base|bomba de ar)\b/],
  ["Elétrica", /^(?!.*\b(ventilador|relogio|raquete)\b).*\b(tomadas?|benjam[i]?[nm]|adaptador (de tomada|eletrico|tomada)|extensao|filtro de linha|plug(ue)?|interruptor|fonte (de alimentacao|universal|carregador)|transformador|nobreak|pilhas?|pilas|bateria alcalina|baterias?|carregador (de pilha|com 4 pilhas|bateria|duplo com fio)|inversor|gerador|cabo coaxial)\b/],
  ["Casa e Organização", /\b(aspirador|limpador|limpeza|esfregao|rodo|vassoura|espanador|escova|esponjas?|lixeira|lixo|organizador[ae]?s?|organizadoras|sapateira|cestos?|varal|cabideiro|prendedor|ferro de passar|vaporizador|vaporizadora|maquina de (lavar|costura)|lavar|umidificador|difusor|aromatizador|ventilador|climatizador|ar condicionado|aquecedor|banheiro|sanitari[ao]|papel higienico|toalheiro|ducha|torneira|ralo|dispenser|bebedouro|repelente|mosquitos?|raquete eletrica|despertador|relogio|balanca|suporte|levantador|veda porta|pano de chao|papa bolinha|isqueiro|acendedor|ganchos?|colmeia|aquario|mangueira|engate|temporizador|cofre|tapete|costura|agulha|ratoeiras?|passadeira|saco de roupas|pastilhas?|piso molhado|proibido estacionar|termometro|sacola|tradutor)\b/],
];

const ETIQUETAS: Record<string, string> = {
  "produto de natal": "Natal",
  "copa do mundo": "Copa do Mundo",
  "mais vendidos": "Mais vendidos da C7",
  "promocoes do mes": "Promoções do Mês",
};
/** Campanha da C7 → etiqueta opcional. Categoria normal não vira etiqueta. */
export const etiquetaDaC7 = (c7: string | null | undefined): string | null => ETIQUETAS[limpar(c7)] ?? null;

// Categoria da C7 que diz o tipo do produto. As que não dizem ("Fora de Estoque", "Produtos diversos",
// "Outros", campanhas) ficam de fora de propósito. O 1º item é o palpite; os outros também são aceitos
// sem marcar o produto como duvidoso.
const DA_C7: Record<string, CategoriaVelo[]> = {
  // "Casa" da C7 é um balaio: aceita qualquer resposta do título (ver C7_AMPLAS).
  "casa e utensilios domesticos": ["Casa e Organização"],
  "casa": ["Casa e Organização"],
  "garrafas copos e canecas": ["Cozinha"],
  "brinquedos": ["Brinquedos e Jogos", "Bebês", "Foto e Criação de Conteúdo", "Games", "Papelaria e Escritório", "Iluminação", "Esporte e Lazer"],
  "ferramentas": ["Ferramentas", "Elétrica", "Automotivo e Motos", "Segurança", "Iluminação", "Casa e Organização", "Esporte e Lazer", "Papelaria e Escritório", "Saúde e Bem-estar", "Cozinha"],
  "beleza e cuidado pessoal": ["Beleza e Cuidados Pessoais", "Saúde e Bem-estar"],
  "beleza e cuidados pessoais": ["Beleza e Cuidados Pessoais", "Saúde e Bem-estar"],
  "beleza": ["Beleza e Cuidados Pessoais"],
  "maquiagem": ["Beleza e Cuidados Pessoais"],
  "salao barbearia": ["Beleza e Cuidados Pessoais"],
  "iluminacao": ["Iluminação", "Festas e Decoração", "Foto e Criação de Conteúdo", "Esporte e Lazer"],
  "relogios e smartwatchs": ["Relógios e Smartwatches", "Casa e Organização"],
  "caixas de som": ["Áudio", "Automotivo e Motos", "Foto e Criação de Conteúdo"],
  "fones de ouvido": ["Áudio", "Automotivo e Motos"],
  "carregadores power banks": ["Celulares e Tablets", "Elétrica", "Automotivo e Motos", "Informática", "Áudio"],
  "cameras": ["Segurança", "Automotivo e Motos", "Foto e Criação de Conteúdo", "Informática", "Bebês"],
  "papelaria": ["Papelaria e Escritório", "Moda e Acessórios"],
  "ring light suportes": ["Foto e Criação de Conteúdo", "Celulares e Tablets", "TV e Vídeo", "Automotivo e Motos", "Informática"],
  "umidificadores ventiladores": ["Casa e Organização", "Automotivo e Motos", "Iluminação"],
  "materiais de pesca": ["Esporte e Lazer"],
  "media streaming": ["TV e Vídeo", "Foto e Criação de Conteúdo"],
  "celulares e smartphones": ["Celulares e Tablets", "Automotivo e Motos", "Relógios e Smartwatches"],
  "informatica": ["Informática", "Papelaria e Escritório", "Games", "Celulares e Tablets", "TV e Vídeo", "Elétrica", "Áudio", "Automotivo e Motos", "Foto e Criação de Conteúdo"],
  "games": ["Games"],
  "bijuterias": ["Moda e Acessórios"],
  "moda": ["Moda e Acessórios"],
  "decoracao": ["Festas e Decoração", "Iluminação"],
  "pet": ["Pet"],
  "embalagens e etiquetas": ["Papelaria e Escritório"],
};

const C7_AMPLAS = new Set(["casa e utensilios domesticos", "casa"]);

// Categorias do Mercado Livre que aparecem no catálogo (só as com 4+ produtos e tipo claro).
const DO_ML: Record<string, CategoriaVelo> = {
  MLB196208: "Áudio", MLB3843: "Áudio", MLB270925: "Áudio", MLB3378: "Áudio",
  MLB135384: "Relógios e Smartwatches",
  MLB7073: "Segurança", MLB277555: "Segurança",
  MLB430121: "Beleza e Cuidados Pessoais", MLB5411: "Beleza e Cuidados Pessoais", MLB32137: "Beleza e Cuidados Pessoais", MLB446228: "Beleza e Cuidados Pessoais",
  MLB430264: "Iluminação", MLB1586: "Iluminação",
  MLB1714: "Informática", MLB9635: "Informática", MLB5867: "Informática", MLB9575: "Informática",
  MLB133950: "TV e Vídeo",
  MLB255051: "Elétrica", MLB63114: "Elétrica", MLB269930: "Elétrica",
  MLB117801: "Festas e Decoração",
  MLB6883: "Brinquedos e Jogos", MLB46243: "Brinquedos e Jogos", MLB2963: "Brinquedos e Jogos", MLB1166: "Brinquedos e Jogos",
  MLB270080: "Foto e Criação de Conteúdo", MLB278166: "Foto e Criação de Conteúdo",
  MLB457530: "Casa e Organização",
  MLB244658: "Cozinha", MLB194032: "Cozinha", MLB244659: "Cozinha", MLB31674: "Cozinha", MLB107482: "Cozinha",
  MLB180327: "Saúde e Bem-estar",
  MLB99889: "Celulares e Tablets", MLB5080: "Celulares e Tablets",
  MLB270879: "Ferramentas",
};

export type EntradaCategoria = { titulo: string | null | undefined; mlCategoryId?: string | null; c7Categoria?: string | null };
export type ResultadoCategoria = {
  categoria: CategoriaVelo;
  etiqueta: string | null;
  por: "titulo" | "mercado_livre" | "c7" | "padrao";
  duvidoso: boolean;
};

export function classificarProduto(e: EntradaCategoria): ResultadoCategoria {
  const titulo = limpar(e.titulo);
  const c7 = limpar(e.c7Categoria);
  const aceitas = DA_C7[c7] ?? null;
  const c7Especifica = aceitas !== null && !C7_AMPLAS.has(c7);
  const doMl = DO_ML[String(e.mlCategoryId ?? "").trim()] ?? null;
  const etiqueta = etiquetaDaC7(e.c7Categoria);
  const doTitulo = REGRAS.find(([, re]) => re.test(titulo))?.[0] ?? null;
  if (doTitulo) {
    const briga = c7Especifica && !aceitas!.includes(doTitulo) && doMl !== doTitulo;
    return { categoria: doTitulo, etiqueta, por: "titulo", duvidoso: briga };
  }
  if (doMl) return { categoria: doMl, etiqueta, por: "mercado_livre", duvidoso: c7Especifica && !aceitas!.includes(doMl) };
  if (aceitas) return { categoria: aceitas[0], etiqueta, por: "c7", duvidoso: true };
  return { categoria: "Casa e Organização", etiqueta, por: "padrao", duvidoso: true };
}

/** Colunas de catalog_products que esta regra cuida. */
export function colunasDeCategoria(e: EntradaCategoria): { category: CategoriaVelo; c7_category: string | null; etiqueta: string | null; category_regra: number } {
  const r = classificarProduto(e);
  return { category: r.categoria, c7_category: String(e.c7Categoria ?? "").trim() || null, etiqueta: r.etiqueta, category_regra: REGRA_CATEGORIAS };
}

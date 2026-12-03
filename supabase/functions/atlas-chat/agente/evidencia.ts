/** Log safe identifiers and numeric evidence only, never buyer details or credentials. */
const campos = new Set([
  "id", "anuncio_id", "pedido_id", "nome", "titulo", "mlb", "status", "preco", "preco_sugerido",
  "sobra_estimada_por_venda", "sobra_bruta_antes_das_tarifas_e_frete", "estoque", "categoria",
  "estoque_do_fornecedor", "vendas_do_produto_nesta_conta", "total", "total_mostrado", "plano",
  "publicacoes_neste_mes", "limite_de_publicacoes_no_mes", "mensagens_do_tilo_restantes_hoje",
  "publicacao_incluida_ja_usada", "conectado", "autorizacao", "pode_publicar", "ok", "recusado",
  "aguardando_confirmacao", "valor_da_venda", "anuncios", "produtos", "pedidos",
]);
export const evidenciaSegura = (valor: unknown): unknown => {
  if (Array.isArray(valor)) return valor.slice(0, 20).map(evidenciaSegura);
  if (!valor || typeof valor !== "object") return typeof valor === "string" ? valor.slice(0, 200) : valor;
  return Object.fromEntries(Object.entries(valor).filter(([k]) => campos.has(k)).map(([k, v]) => [k, evidenciaSegura(v)]));
};
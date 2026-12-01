const BRASILIA_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function brasiliaUsageDay(now = Date.now()) {
  // O dia da cota do Tilo começa à meia-noite de Brasília (UTC−3).
  const local = new Date(now - BRASILIA_OFFSET_MS);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + BRASILIA_OFFSET_MS;
  return { start: new Date(start).toISOString(), reset: new Date(start + DAY_MS).toISOString() };
}

export function utcUsageMonth(now = Date.now()) {
  const date = new Date(now);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1)).toISOString(),
    reset: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

// Regras de retenção dos backups automáticos guardados no R2.
// Mantém: todos dos últimos 14 dias, 1 por semana nas 8 semanas seguintes e
// 1 por mês até 12 meses. Nomes fora do padrão nunca são apagados.
const PATTERN = /^backups\/estado-(\d{4})-(\d{2})-(\d{2})\.json$/;
const DAY = 86400000;

function dayNumber(y, m, d) {
  const t = Date.UTC(y, m - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return Math.floor(t / DAY);
}

export function backupKeysToDelete(keys, today, options = {}) {
  const dailyDays = options.dailyDays ?? 14;
  const weeklyWeeks = options.weeklyWeeks ?? 8;
  const monthlyMonths = options.monthlyMonths ?? 12;
  const todayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(today || ''));
  if (!todayMatch) return [];
  const todayNumber = dayNumber(+todayMatch[1], +todayMatch[2], +todayMatch[3]);
  if (todayNumber === null) return [];

  const entries = [];
  for (const key of keys || []) {
    const match = PATTERN.exec(key);
    if (!match) continue;
    const number = dayNumber(+match[1], +match[2], +match[3]);
    if (number === null) continue;
    entries.push({ key, number, month: match[1] + '-' + match[2] });
  }
  entries.sort((a, b) => a.number - b.number || (a.key < b.key ? -1 : 1));

  const keep = new Set();
  // Os 3 backups mais recentes nunca são apagados.
  for (const entry of entries.slice(-3)) keep.add(entry.key);

  const weeklyLimit = dailyDays + weeklyWeeks * 7;
  const monthlyLimit = 31 * monthlyMonths;
  const weeks = new Set();
  const months = new Set();
  for (const entry of entries) {
    const age = todayNumber - entry.number;
    if (age < dailyDays) { keep.add(entry.key); continue; }
    if (age < weeklyLimit) {
      const week = Math.floor(entry.number / 7);
      if (!weeks.has(week)) { weeks.add(week); keep.add(entry.key); }
      continue;
    }
    if (age < monthlyLimit && !months.has(entry.month)) { months.add(entry.month); keep.add(entry.key); }
  }
  return entries.filter(entry => !keep.has(entry.key)).map(entry => entry.key);
}

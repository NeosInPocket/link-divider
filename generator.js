export const PART_COUNT = 14;
const reserved = ['privacyPolicy', 'support', 'termsOfUse'];

function randomInt(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do { crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % max;
}

export function splitUrl(url) {
  const characters = Array.from(url);
  if (characters.length < PART_COUNT) {
    throw new Error('Основная ссылка должна содержать минимум 14 символов для 14 непустых частей.');
  }
  const boundaries = Array.from({ length: characters.length - 1 }, (_, i) => i + 1);
  // Выбираем 13 различных границ: каждая часть содержит хотя бы один символ.
  for (let i = 0; i < PART_COUNT - 1; i++) {
    const j = i + randomInt(boundaries.length - i);
    [boundaries[i], boundaries[j]] = [boundaries[j], boundaries[i]];
  }
  const cuts = [0, ...boundaries.slice(0, PART_COUNT - 1).sort((a, b) => a - b), characters.length];
  return Object.fromEntries(cuts.slice(0, -1).map((start, i) => {
    const suffix = Array.from({ length: 3 + randomInt(6) }, () => String.fromCharCode(97 + randomInt(26))).join('');
    return [String.fromCharCode(97 + i) + suffix, characters.slice(start, cuts[i + 1]).join('')];
  }));
}

export function generateJson(fields) {
  const data = Object.fromEntries(['url', 'primary', 'secondary', ...reserved].map(key => [key, String(fields[key] ?? '').trim()]));
  if (!data.primary || !data.secondary) throw new Error('Введите первичный и вторичный ключи.');
  if (reserved.includes(data.secondary)) throw new Error('Вторичный ключ не должен совпадать с privacyPolicy, support или termsOfUse.');
  for (const key of ['url', ...reserved]) {
    let parsed;
    try { parsed = new URL(data[key]); } catch { throw new Error(`Введите полную ссылку http:// или https:// в поле ${key === 'url' ? '«Основная ссылка»' : key}.`); }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Ссылки должны начинаться с http:// или https://.');
  }
  return { [data.primary]: { ...Object.fromEntries(reserved.map(key => [key, data[key]])), [data.secondary]: splitUrl(data.url) } };
}

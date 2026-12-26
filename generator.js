export const defaults = {
  primary: 'publicContent', secondary: 'news', prefix: '', titleKey: 'title', detailKey: 'detail',
  priorityKey: 'priority', partCount: '14', position: '1', titles: '', details: '', paragraphs: false,
  url: '', privacyPolicy: '', support: '', termsOfUse: '', project: ''
};
const reserved = ['privacyPolicy', 'support', 'termsOfUse'];

function randomInt(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do { crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
  return buffer[0] % max;
}

export function splitUrl(url, count = 14) {
  const characters = Array.from(url);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Количество частей должно быть целым числом от 1.');
  if (characters.length < count) {
    throw new Error(`Для ${count} непустых частей нужно минимум ${count} символов. В ссылке ${characters.length}.`);
  }
  const boundaries = Array.from({ length: characters.length - 1 }, (_, i) => i + 1);
  // Выбираем различные границы: каждая часть содержит хотя бы один символ.
  for (let i = 0; i < count - 1; i++) {
    const j = i + randomInt(boundaries.length - i);
    [boundaries[i], boundaries[j]] = [boundaries[j], boundaries[i]];
  }
  const cuts = [0, ...boundaries.slice(0, count - 1).sort((a, b) => a - b), characters.length];
  const width = (count - 1).toString(26).length;
  return Object.fromEntries(cuts.slice(0, -1).map((start, i) => {
    const suffix = Array.from({ length: 3 + randomInt(6) }, () => String.fromCharCode(97 + randomInt(26))).join('');
    const prefix = Array.from(i.toString(26).padStart(width, '0'), digit =>
      String.fromCharCode(97 + parseInt(digit, 26))).join('');
    return [prefix + suffix, characters.slice(start, cuts[i + 1]).join('')];
  }));
}

export function readTexts(fields) {
  const lines = (text, separator) => text.replace(/\r\n?/g, '\n').split(separator).map(s => s.trim()).filter(Boolean);
  return {
    titles: lines(fields.titles, /\n/),
    details: lines(fields.details, fields.paragraphs ? /\n[ \t]*\n+/ : /\n/)
  };
}

export function itemKey(prefix, number) {
  return prefix + '-' + String(number).padStart(2, '0');
}

export function generateJson(fields, { partsOnly = false } = {}) {
  const data = { ...defaults, ...fields };
  for (const key of Object.keys(defaults)) {
    if (typeof data[key] === 'string') data[key] = data[key].trim();
  }
  for (const key of partsOnly ? ['url'] : ['url', ...reserved]) {
    if (!URL.canParse(data[key]) || !/^https?:\/\//i.test(data[key]) || /\s/.test(data[key])) {
      throw new Error(`Введите полную ссылку с http:// или https:// в поле ${key === 'url' ? '«Основная ссылка»' : key}.`);
    }
  }
  if (partsOnly) return splitUrl(data.url, Number(data.partCount));
  const { primary, secondary, titleKey, detailKey, priorityKey } = data;
  if (![primary, secondary, titleKey, detailKey, priorityKey].every(Boolean)) {
    throw new Error('Заполните имена полей JSON.');
  }
  if (reserved.includes(secondary)) throw new Error('Название раздела совпадает с одной из юридических ссылок.');
  if (new Set([titleKey, detailKey, priorityKey]).size !== 3) {
    throw new Error('Имена полей заголовка, описания и приоритета должны различаться.');
  }
  const { titles, details } = readTexts(data);
  if (titles.length !== details.length) throw new Error(`Заголовков — ${titles.length}, описаний — ${details.length}. Для каждой новости нужны оба текста.`);
  const position = Number(data.position);
  const total = titles.length + 1;
  if (!Number.isSafeInteger(position) || position < 1 || position > total) {
    throw new Error(`Выберите позицию ссылки от 1 до ${total}. Ссылка занимает отдельное место.`);
  }
  const parts = splitUrl(data.url, Number(data.partCount));
  const entries = {};
  for (let n = 1; n <= total; n++) {
    const index = n < position ? n - 1 : n - 2;
    entries[itemKey(data.prefix || secondary, n)] = n === position ? parts : {
      [titleKey]: titles[index], [detailKey]: details[index], [priorityKey]: n
    };
  }
  return { [primary]: { ...Object.fromEntries(reserved.map(key => [key, data[key]])), [secondary]: entries } };
}

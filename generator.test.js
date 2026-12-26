import test from 'node:test';
import assert from 'node:assert/strict';
import { splitUrl, generateJson } from './generator.js';

test('режим «Только ссылка» возвращает плоский объект без полей новостей и юридических ссылок', () => {
  const url = 'https://example.org/path?a=1#точка';
  const mode = { partsOnly: true };
  for (const partCount of ['1', '7', '14', '30']) {
    const pieces = generateJson({ url, partCount }, mode);
    assert.equal(Object.keys(pieces).length, Number(partCount));
    assert.ok(Object.values(pieces).every(value => typeof value === 'string' && value.length));
    assert.equal(Object.values(pieces).join(''), url);
  }
  assert.throws(() => generateJson({ url: 'invalid', partCount: 1 }, mode));
  assert.throws(() => generateJson({ url, partCount: 100 }, mode));
});

test('14 непустых частей с уникальными упорядоченными ключами точно восстанавливают URL', () => {
  for (const url of ['https://a.co/x/', 'https://snapjoygames.com/', 'https://пример.рф/🎮?a=%20#section']) {
    for (let run = 0; run < 200; run++) {
      const result = splitUrl(url);
      assert.equal(Object.keys(result).length, 14);
      assert.ok(Object.values(result).every(value => value.length > 0));
      assert.equal(Object.values(result).join(''), url);
      assert.deepEqual(Object.keys(result), Object.keys(result).sort());
      assert.ok(Object.keys(result).every(key => /^[a-n][a-z]{3,8}$/.test(key)));
    }
  }
});
test('слишком короткая ссылка отклоняется', () => assert.throws(() => splitUrl('https://a.co/'), /14/));
const fields = {
  url: 'https://google.com/', privacyPolicy: 'https://example.com/privacy.html',
  support: 'https://example.com/support.html', termsOfUse: 'https://example.com/privacy.html',
  titles: Array.from({ length: 9 }, (_, i) => 'Название ' + (i + 1)).join('\r\n'),
  details: Array.from({ length: 9 }, (_, i) => 'Описание ' + (i + 1)).join('\n\n'),
  partCount: '10', position: '9'
};

test('девятая запись содержит 10 частей, последняя новость сохраняет номер 10', () => {
  const { publicContent } = generateJson(fields);
  const { news, ...links } = publicContent;
  assert.deepEqual(Object.keys(links), ['privacyPolicy', 'support', 'termsOfUse']);
  for (const key of Object.keys(links)) assert.equal(links[key], fields[key]);
  assert.equal(Object.keys(news).length, 10);
  assert.equal(Object.values(news['news-09']).length, 10);
  assert.equal(Object.values(news['news-09']).join(''), fields.url);
  assert.deepEqual(news['news-10'], { title: 'Название 9', detail: 'Описание 9', priority: 10 });
});

test('имена полей независимы, абзацы могут содержать переносы строк', () => {
  const custom = { ...fields, primary: 'root', secondary: 'items', prefix: 'tip',
    titleKey: 'name', detailKey: 'text', priorityKey: 'order', paragraphs: true,
    titles: 'One\nTwo', details: 'A\r\nB\r\n \r\nC' };
  for (const position of [1, 2, 3]) {
    const result = generateJson({ ...custom, position }).root.items;
    const news = Object.values(result);
    assert.equal(Object.values(news.splice(position - 1, 1)[0]).join(''), fields.url);
    assert.deepEqual(news[0], { name: 'One', text: 'A\nB', order: position === 1 ? 2 : 1 });
    assert.equal(news[1].text, 'C');
    assert.deepEqual(Object.keys(result), ['tip-01', 'tip-02', 'tip-03']);
  }
  assert.ok(generateJson({ ...fields, secondary: 'tip' }).publicContent.tip['tip-01']);
});

test('число частей от одной до длины ссылки, в том числе больше 26', () => {
  const url = 'https://example.com/path?text=🧁' + 'я'.repeat(680);
  for (const count of [1, 2, 14, 26, 27, 40, 676, 677, Array.from(url).length]) {
    const result = splitUrl(url, count);
    assert.equal(Object.keys(result).length, count);
    assert.ok(Object.values(result).every(Boolean));
    assert.equal(Object.keys(result).sort().map(k => result[k]).join(''), url);
  }
  for (const count of [0, -2, NaN, 1.2, 999]) assert.throws(() => splitUrl(url, count));
});

test('невалидные ссылки, конфликт имён, неверная позиция и непарные тексты отклоняются', () => {
  for (const patch of [{ position: 11 }, { position: 0 }, { position: 1.5 }, { secondary: 'support' },
    { titleKey: 'priority' }, { details: 'one' }, { partCount: 20 }, { support: 'ftp://a.co' }]) {
    assert.throws(() => generateJson({ ...fields, ...patch }));
  }
});

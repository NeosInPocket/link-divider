import test from 'node:test';
import assert from 'node:assert/strict';
import { splitUrl, generateJson } from './generator.js';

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
const fields = { url: 'https://snapjoygames.com/', primary: 'rebuild_rush', secondary: 'voxel', privacyPolicy: 'https://example.com/privacy.html', support: 'https://example.com/support.html', termsOfUse: 'https://example.com/privacy.html' };
test('структура JSON и вспомогательные ссылки соответствуют форме', () => {
  const result = generateJson(fields).rebuild_rush;
  assert.deepEqual(Object.keys(result), ['privacyPolicy', 'support', 'termsOfUse', 'voxel']);
  for (const key of ['privacyPolicy', 'support', 'termsOfUse']) assert.equal(result[key], fields[key]);
  assert.equal(Object.values(result.voxel).join(''), fields.url);
});
test('конфликт ключей и неверные ссылки отклоняются', () => {
  for (const secondary of ['privacyPolicy', 'support', 'termsOfUse']) assert.throws(() => generateJson({ ...fields, secondary }));
  for (const url of ['example.com', 'javascript:alert(1)', 'ftp://example.com']) assert.throws(() => generateJson({ ...fields, url }));
});
test('особые имена ключей безопасно сохраняются в JSON', () => {
  const result = JSON.parse(JSON.stringify(generateJson({ ...fields, primary: '__proto__', secondary: '__proto__' })));
  assert.ok(Object.hasOwn(result, '__proto__'));
  assert.equal(Object.values(result.__proto__.__proto__).join(''), fields.url);
});

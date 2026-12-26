import test from 'node:test';
import assert from 'node:assert/strict';
import { connectCloud, mergeRecords } from './sync.js';

test('два устройства передают проекты и черновики в зашифрованном виде, неверный пароль не меняет данные', async t => {
  let gist;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.ok(url.startsWith('https://api.github.com/gists'));
    const body = options.body && JSON.parse(options.body);
    if (options.method === 'POST') {
      assert.equal(body.public, false);
      gist = { ...body, id: '12' };
    }
    if (options.method === 'PATCH') Object.assign(gist.files, body.files);
    return Response.json(url.includes('?') ? (gist ? [gist] : []) : gist);
  });
  const pass = 'A test password';
  const a = await connectCloud('test-token', pass, 'a');
  const first = { records: [{ id: 'one', updated: 1, json: 'personal content' }], draft: { title: 'secret draft' } };
  await a.exchange(first);
  assert.doesNotMatch(JSON.stringify(gist), /personal content|secret draft|test-token|A test password/);
  const b = await connectCloud('test-token', pass, 'b');
  assert.deepEqual(await b.exchange(null), [first]);
  const second = { records: [{ id: 'one', updated: 2, json: 'updated' }, { id: 'two', updated: 3 }] };
  await Promise.all([a.exchange(first), b.exchange(second)]);
  const [copy] = await a.exchange(null);
  assert.deepEqual(mergeRecords(first.records, copy.records), second.records.slice().reverse());
  const original = JSON.stringify(gist);
  await assert.rejects(connectCloud('test-token', 'wrong password', 'c'), /пароль/);
  assert.equal(JSON.stringify(gist), original);
});

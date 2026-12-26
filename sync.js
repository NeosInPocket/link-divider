const filename = 'link-divider-v2.json';
const marker = 'Link Divider · encrypted v2';
const encoder = new TextEncoder();

function encode(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
const decode = value => Uint8Array.from(atob(value), ch => ch.charCodeAt(0));

export async function derive(password, salt = encode(crypto.getRandomValues(new Uint8Array(16)))) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({
    name: 'PBKDF2', salt: decode(salt), iterations: 600000, hash: 'SHA-256'
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { key, salt };
}

export async function seal(value, keys, purpose) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(purpose) },
    keys.key, encoder.encode(JSON.stringify(value)));
  return JSON.stringify({ salt: keys.salt, iv: encode(iv), data: encode(new Uint8Array(encoded)) });
}

export async function unseal(text, keys, purpose) {
  try {
    const { iv, data } = JSON.parse(text);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv), additionalData: encoder.encode(purpose) },
      keys.key, decode(data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('Не удалось расшифровать данные. Проверьте пароль. Облачная копия не изменена.');
  }
}

export function mergeRecords(...lists) {
  const map = new Map();
  for (const record of lists.flat()) {
    const previous = map.get(record.id);
    if (!previous || record.updated > previous.updated) map.set(record.id, record);
  }
  return [...map.values()].sort((a, b) => b.updated - a.updated);
}

function content(file) {
  if (!file || file.truncated || !file.content) throw new Error('Не удалось получить полный файл Gist. Запись остановлена.');
  return file.content;
}

export async function connectCloud(token, password, device) {
  async function request(path, method = 'GET', body) {
    const response = await fetch('https://api.github.com/gists' + path, {
      method, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body), cache: 'no-store', redirect: 'error', credentials: 'omit',
      signal: AbortSignal.timeout(20000)
    });
    if ([401, 403, 404].includes(response.status)) {
      throw new Error('Проверьте срок действия токена и разрешение Gists на чтение и запись.');
    }
    if (!response.ok) throw new Error('GitHub вернул ошибку ' + response.status + '. Повторите синхронизацию.');
    return response.json();
  }

  let gist;
  for (let page = 1; !gist; page++) {
    const list = await request('?per_page=100&page=' + page);
    gist = list.find(item => !item.public && item.description === marker && Object.hasOwn(item.files, filename));
    if (list.length < 100) break;
  }
  const proof = 'link-divider/v2';
  let keys;
  if (gist) {
    gist = await request('/' + gist.id);
    const header = content(gist.files[filename]);
    keys = await derive(password, JSON.parse(header).salt);
    if (await unseal(header, keys, 'header') !== proof) throw new Error('Неизвестный формат данных.');
  } else {
    keys = await derive(password);
    gist = await request('', 'POST', {
      public: false, description: marker, files: { [filename]: { content: await seal(proof, keys, 'header') } }
    });
  }

  // One encrypted file per device, so a concurrent save never replaces another device's file.
  const ownFile = 'device-' + device + '.json';
  const path = '/' + gist.id;
  async function exchange(local) {
    let latest = await request(path);
    if (latest.public || await unseal(content(latest.files[filename]), keys, 'header') !== proof) {
      throw new Error('Проверьте настройки Gist. Запись остановлена.');
    }
    if (local) {
      const encrypted = await seal(local, keys, ownFile);
      if (encrypted.length > 950000) throw new Error('Данные слишком велики для синхронизации через Gist. Локальная копия сохранена.');
      latest = await request(path, 'PATCH', { files: { [ownFile]: { content: encrypted } } });
    }
    const copies = [];
    for (const [name, file] of Object.entries(latest.files)) {
      if (/^device-[\da-f-]+\.json$/.test(name) && name !== ownFile) {
        copies.push(await unseal(content(file), keys, name));
      }
    }
    return copies;
  }
  return { exchange, keys };
}

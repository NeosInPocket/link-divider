import { defaults, generateJson, itemKey, readTexts } from './generator.js?v=b4a1e172ba8c';
import { connectCloud, derive, mergeRecords, seal, unseal } from './sync.js?v=d5cf46877398';

const $ = id => document.getElementById(id);
const form = $('generator');
const inputs = form.elements;
const storageKey = 'link-divider-v2';
const tokenKey = 'link-divider-encrypted-token';
const empty = (partsOnly = false) => ({ id: crypto.randomUUID(), partsOnly, fields: { ...defaults }, updated: 0, json: '' });

function loadState() {
  const initial = { device: crypto.randomUUID(), records: [], draft: empty(), remote: [], dirty: false };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved) return saved;
    const old = JSON.parse(localStorage.getItem('link-divider-v1'));
    if (old) {
      const migrate = (fields, json = '') => ({
        ...empty(), fields: { ...defaults, ...fields, project: fields.primary || '' }, json, legacy: true
      });
      initial.records = old.records.map(record => migrate(record.fields, record.json));
      initial.draft = initial.records.find(record => Object.keys(old.draft).every(k => record.fields[k] === old.draft[k]))
        ?? migrate(old.draft);
      initial.dirty = true;
    }
  } catch { $('notice').hidden = false; $('notice').textContent = 'Не удалось прочитать сохранения в браузере.'; }
  return initial;
}
const state = loadState();
let session = null;
let timer;
let busy = false;
let revision = 0;
let stored = true;
let remembered;
try { remembered = localStorage.getItem(tokenKey); } catch { /* storage may be blocked */ }

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    stored = true;
    $('save-status').textContent = session ? (state.dirty ? 'Ожидает отправки' : 'Синхронизировано') : 'На этом устройстве';
  } catch {
    stored = false;
    $('save-status').textContent = 'Нет локального сохранения';
  }
}

function changed(immediate = false) {
  revision++;
  state.dirty = true;
  save();
  clearTimeout(timer);
  if (session) timer = setTimeout(sync, immediate ? 0 : 2200);
}

function readFields() {
  return Object.fromEntries(Object.keys(defaults).map(key => [key,
    inputs[key].type === 'checkbox' ? inputs[key].checked : inputs[key].value]));
}

function nameOf(record) {
  const f = record.fields;
  return f.project.trim() || (URL.canParse(f.url) ? new URL(f.url).hostname : '') || 'Без названия';
}

function projects() {
  return mergeRecords(state.records, ...state.remote.map(copy => copy.records));
}

function otherDrafts() {
  return state.remote.flatMap(copy => [copy.draft, copy.otherDraft]).filter(d => d?.updated && !d.json)
    .sort((a, b) => b.updated - a.updated);
}

function updateList() {
  const select = $('saved');
  select.replaceChildren(new Option('Новый проект', ''));
  for (const record of projects()) {
    const suffix = record.partsOnly ? ' · частей — ' + record.fields.partCount : record.legacy ? ' · прежний формат' : '';
    select.add(new Option(nameOf(record) + suffix, record.id));
  }
  for (const draft of otherDrafts()) {
    select.add(new Option('Черновик · ' + nameOf(draft) + ' · ' + new Date(draft.updated).toLocaleString('ru'), 'draft-' + draft.id + '-' + draft.updated));
  }
  select.value = projects().some(r => r.id === state.draft.id) ? state.draft.id : '';
  if (state.draft.updated && !state.draft.json) {
    select.add(new Option('Черновик · ' + nameOf(state.draft), 'editing'));
    select.value = 'editing';
  }
}

function preview() {
  const { fields, json, legacy, partsOnly } = state.draft;
  const { titles, details } = readTexts(fields);
  const prefix = fields.prefix.trim() || fields.secondary.trim();
  const total = titles.length + 1;
  const number = Number(fields.position);
  const slot = itemKey(prefix, number);
  const length = Array.from(fields.url.trim()).length;
  inputs.prefix.placeholder = fields.secondary.trim();
  $('slot').textContent = (partsOnly ? 'Каждая часть содержит хотя бы один символ.' :
    `Ссылка займёт ${slot}. Доступные позиции от 1 до ${total}.`) +
    (length ? ` В ссылке ${length} симв.` : '');
  $('totals').textContent = `Заголовков — ${titles.length} · описаний — ${details.length}`;
  $('pairing').textContent = titles.length !== details.length ? 'Количество заголовков и описаний должно совпадать.' :
    `Всего записей с учётом ссылки — ${total}.`;
  $('how').textContent = fields.paragraphs ? '· через пустую строку' : '· один абзац в строке';
  $('parts-status').textContent = partsOnly ? 'Частей — ' + fields.partCount : legacy && json ? 'Прежний формат' : slot;
  $('copy').disabled = $('download').disabled = !json;
  $('output').classList.toggle('empty', !json);
  $('output').textContent = json || (partsOnly ? 'Здесь появится JSON с фрагментами ссылки.' : [
    fields.primary, '  ├─ privacyPolicy', '  ├─ support', '  ├─ termsOfUse', '  └─ ' + fields.secondary,
    '      └─ ' + slot + ' · частей — ' + fields.partCount
  ].join('\n'));
  $('error').hidden = true;
  $('action-status').textContent = '';
}

function openDraft(record) {
  const partsOnly = !!record.partsOnly;
  if (partsOnly !== !!state.draft.partsOnly) state.otherDraft = state.draft;
  state.draft = structuredClone(record);
  form.classList.toggle('parts-only', partsOnly);
  $('full-mode').setAttribute('aria-pressed', String(!partsOnly));
  $('parts-mode').setAttribute('aria-pressed', String(partsOnly));
  for (const control of form.querySelectorAll('.full-only :is(input, textarea, button)')) {
    control.disabled = partsOnly;
  }
  for (const [key, value] of Object.entries(state.draft.fields)) {
    if (inputs[key].type === 'checkbox') inputs[key].checked = value;
    else inputs[key].value = value;
  }
  updateList();
  preview();
  save();
}
openDraft(state.draft);

function switchMode(partsOnly) {
  if (partsOnly === !!state.draft.partsOnly) return;
  const next = state.otherDraft ?? empty(partsOnly);
  if (!state.otherDraft) {
    next.fields.url = inputs.url.value;
    next.fields.partCount = inputs.partCount.value;
  }
  openDraft(next);
}
$('full-mode').onclick = () => switchMode(false);
$('parts-mode').onclick = () => switchMode(true);
if (new URLSearchParams(location.search).get('mode') === 'parts') switchMode(true);

form.addEventListener('input', () => {
  state.draft = { id: state.draft.id, partsOnly: !!state.draft.partsOnly, fields: readFields(), json: '', updated: Date.now() };
  updateList();
  preview();
  changed();
});
$('saved').addEventListener('change', event => {
  const value = event.target.value;
  const record = projects().find(r => r.id === value) ||
    otherDrafts().find(d => 'draft-' + d.id + '-' + d.updated === value);
  openDraft(record || empty(!!state.draft.partsOnly));
});
$('create').onclick = () => {
  openDraft(empty(!!state.draft.partsOnly));
  (state.draft.partsOnly ? inputs.url : inputs.project).focus();
};
form.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const fields = readFields();
    const partsOnly = !!state.draft.partsOnly;
    const json = JSON.stringify(generateJson(fields, { partsOnly }), null, 2);
    const record = { id: state.draft.id, partsOnly, fields, json, updated: Date.now() };
    state.records = mergeRecords([record], state.records);
    openDraft(record);
    changed(true);
    $('output').scrollTop = 0;
    if (matchMedia('(max-width: 800px)').matches) $('output-title').scrollIntoView({ block: 'start' });
  } catch (error) {
    $('error').textContent = error.message;
    $('error').hidden = false;
    $('error').scrollIntoView({ block: 'nearest' });
  }
});
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(state.draft.json); $('action-status').textContent = 'JSON скопирован.'; }
  catch { $('action-status').textContent = 'Не удалось скопировать. Выделите текст вручную или скачайте файл.'; }
};
$('download').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([state.draft.json], { type: 'application/json' }));
  link.download = nameOf(state.draft).replace(/[^\p{L}\p{N}_-]/gu, '_') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

function syncMessage(message, failed = false) {
  $('cloud-message').textContent = message;
  $('notice').hidden = !failed;
  $('notice').textContent = failed ? message : '';
  if (failed) $('save-status').textContent = 'Ошибка синхронизации';
}

async function sync() {
  if (!session || busy) return;
  const current = session;
  const version = revision;
  busy = true;
  $('refresh').disabled = true;
  $('save-status').textContent = 'Синхронизация…';
  try {
    const local = state.dirty ? { records: state.records, draft: state.draft, otherDraft: state.otherDraft } : null;
    const copies = await current.exchange(local);
    if (session !== current) return;
    state.remote = copies;
    if (revision === version) state.dirty = false;
    const newest = projects().find(record => record.id === state.draft.id);
    if (!state.otherDraft && !state.draft.updated && !state.draft.json && !state.draft.legacy) {
      const latest = mergeRecords(projects(), otherDrafts())[0];
      if (latest) openDraft(latest);
    } else if (state.draft.json && newest && newest.updated > state.draft.updated) {
      openDraft(newest);
    }
    updateList();
    save();
    syncMessage(state.dirty ? 'Отправляем изменения…' : stored ? 'Проекты синхронизированы.' : 'Данные получены, но локальное сохранение недоступно.');
  } catch (error) {
    if (session === current) syncMessage('Синхронизация не завершена. ' + error.message, true);
  } finally {
    busy = false;
    $('refresh').disabled = false;
    if (revision !== version && session) {
      clearTimeout(timer);
      timer = setTimeout(sync, 500);
    }
  }
}

function renderConnection() {
  $('credentials').hidden = !!session;
  $('connected').hidden = !session;
  $('token').required = !remembered;
  $('token').placeholder = remembered ? 'Сохранён · введите новый для замены' : 'github_pat_…';
  $('remember').checked = !!remembered;
  $('connect').textContent = session ? 'Подключено' : remembered ? 'Разблокировать синхронизацию' : 'Синхронизация';
}
renderConnection();
$('connect').onclick = () => { renderConnection(); $('sync').showModal(); };
$('close').onclick = () => $('sync').close();
$('sync').onclose = () => $('credentials').reset();
$('refresh').onclick = sync;
$('disconnect').onclick = () => {
  session = null;
  clearTimeout(timer);
  remembered = null;
  try { localStorage.removeItem(tokenKey); } catch { /* storage may be blocked */ }
  save();
  renderConnection();
  syncMessage('Отключено. Копии проектов остались на устройстве.');
};
$('credentials').onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  const submit = $('credentials').querySelector('button');
  const password = $('pass').value;
  let token = $('token').value.trim();
  const remember = $('remember').checked;
  submit.disabled = true;
  syncMessage('Подключение к GitHub…');
  try {
    if (!token && remembered) {
      const keys = await derive(password, JSON.parse(remembered).salt);
      token = await unseal(remembered, keys, 'token');
    }
    const cloud = await connectCloud(token, password, state.device);
    remembered = remember ? await seal(token, cloud.keys, 'token') : null;
    if (remembered) localStorage.setItem(tokenKey, remembered);
    else localStorage.removeItem(tokenKey);
    session = cloud;
    $('credentials').reset();
    renderConnection();
    await sync();
  } catch (error) { syncMessage(error.message, true); }
  finally { submit.disabled = false; }
};
window.addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (session && !document.hidden && !state.dirty) sync(); }, 60000);

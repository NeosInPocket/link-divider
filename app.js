import { generateJson } from './generator.js';

const storageKey = 'link-divider-v1';
const fields = ['url', 'primary', 'secondary', 'privacyPolicy', 'support', 'termsOfUse'];
const elements = Object.fromEntries(fields.map(key => [key, document.getElementById(key)]));
const form = document.getElementById('generator');
const saved = document.getElementById('saved');
const output = document.getElementById('output');
const error = document.getElementById('error');
const copy = document.getElementById('copy');
const download = document.getElementById('download');
const actionStatus = document.getElementById('action-status');
const saveStatus = document.getElementById('save-status');
let state = { draft: {}, records: [] };
let jsonText = '';
let storageWarning = '';

try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (stored && typeof stored.draft === 'object' && stored.draft && Array.isArray(stored.records)) {
    state.draft = stored.draft;
    state.records = stored.records.filter(record => record && record.fields && typeof record.fields.primary === 'string' && typeof record.json === 'string');
  }
} catch { storageWarning = 'Не удалось прочитать сохранение. Скачайте JSON для резервной копии.'; }

function readFields() { return Object.fromEntries(fields.map(key => [key, elements[key].value])); }
function fillFields(data) { fields.forEach(key => { elements[key].value = typeof data[key] === 'string' ? data[key] : ''; }); }
function persist() {
  state.draft = readFields();
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    saveStatus.textContent = 'Сохранено в браузере';
  } catch { saveStatus.textContent = 'Сохранение недоступно'; storageWarning = 'Браузер не сохранил данные. Скачайте JSON, чтобы не потерять результат.'; }
  if (storageWarning) actionStatus.textContent = storageWarning;
}
function showJson(text = '') {
  jsonText = text;
  output.textContent = text || 'Заполните поля и нажмите\n«Сгенерировать JSON».';
  copy.disabled = download.disabled = !text;
  document.getElementById('parts-status').textContent = text ? '14 непустых частей' : 'JSON';
}
function updateSaved(selected = '') {
  saved.replaceChildren(new Option('Новая запись', ''));
  state.records.forEach(record => saved.add(new Option(record.fields.primary, record.fields.primary)));
  saved.value = selected;
}

fillFields(state.draft);
const matching = state.records.find(record => fields.every(key => record.fields[key] === state.draft[key]));
updateSaved(matching?.fields.primary);
showJson(matching?.json);
if (storageWarning) actionStatus.textContent = storageWarning;

form.addEventListener('input', () => {
  error.hidden = true;
  actionStatus.textContent = '';
  saved.value = '';
  showJson();
  persist();
});
saved.addEventListener('change', () => {
  const record = state.records.find(item => item.fields.primary === saved.value);
  fillFields(record?.fields ?? {});
  showJson(record?.json);
  error.hidden = true;
  actionStatus.textContent = '';
  persist();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const data = Object.fromEntries(Object.entries(readFields()).map(([key, value]) => [key, value.trim()]));
    const json = JSON.stringify(generateJson(data), null, 2);
    fillFields(data);
    state.records = state.records.filter(record => record.fields.primary !== data.primary);
    state.records.push({ fields: data, json });
    updateSaved(data.primary);
    showJson(json);
    error.hidden = true;
    actionStatus.textContent = '';
    persist();
  } catch (cause) { error.textContent = cause.message; error.hidden = false; }
});
copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(jsonText); actionStatus.textContent = 'JSON скопирован.'; }
  catch { actionStatus.textContent = 'Не удалось скопировать. Выделите результат вручную или скачайте файл.'; }
});
download.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([jsonText], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${elements.primary.value.replace(/[^\p{L}\p{N}_-]/gu, '_') || 'links'}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  actionStatus.textContent = 'JSON подготовлен к скачиванию.';
});

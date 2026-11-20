/**
 * Panel de contenido (RF-37). Sin dependencias y sin `innerHTML`: todo texto entra con
 * `textContent`, así lo que escriba el equipo nunca se interpreta como HTML.
 * Sesión: cookie HttpOnly del servidor. CSRF: token en memoria, enviado en `X-CSRF-Token`.
 */
const $ = (selector) => document.querySelector(selector);
const RANK = { editor: 1, publisher: 2, owner: 3 };
let csrfToken = '';
let me = null;
let modules = [];

function say(text, error = false) {
  const status = $('#status');
  status.textContent = text;
  status.classList.toggle('error', error);
}

async function refreshCsrf() {
  const res = await fetch('/admin/v1/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
  if (res.ok) csrfToken = (await res.json()).csrf_token;
}

async function api(method, path, body) {
  const headers = {};
  if (method !== 'GET') headers['x-csrf-token'] = csrfToken;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text === '' ? null : JSON.parse(text);
  if (!res.ok) {
    const detail = data?.problems?.join(' · ') ?? data?.detail ?? `Error ${res.status}`;
    const error = new Error(detail);
    error.status = res.status;
    throw error;
  }
  return data;
}

function cell(row, value) {
  const td = document.createElement('td');
  td.textContent = value ?? '';
  row.append(td);
  return td;
}

function table(target, headers, rows) {
  target.replaceChildren();
  const head = document.createElement('tr');
  for (const header of headers) {
    const th = document.createElement('th');
    th.textContent = header;
    head.append(th);
  }
  target.append(head);
  for (const row of rows) target.append(row);
}

// ---------- Sesión ----------
async function start() {
  await refreshCsrf();
  // Si el panel no pide TOTP (decisión temporal), el campo del código no se muestra.
  try {
    const config = await api('GET', '/admin/v1/auth/config');
    if (!config.totp_required) {
      $('#totp-field').hidden = true;
      $('#login-form').elements.totp.required = false;
    }
  } catch {
    // Sin configuración: se deja el campo, que es lo más seguro.
  }
  try {
    me = await api('GET', '/admin/v1/me');
    showPanel();
  } catch {
    $('#login').hidden = false;
  }
}

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const totp = String(form.get('totp') ?? '').trim();
    const result = await api('POST', '/admin/v1/auth/login', {
      email: form.get('email'),
      password: form.get('password'),
      ...(totp === '' ? {} : { totp }),
    });
    me = result.admin;
    event.target.reset();
    $('#login').hidden = true;
    say('');
    showPanel();
  } catch (error) {
    say(error.message, true);
    await refreshCsrf();
  }
});

$('#logout').addEventListener('click', async () => {
  try {
    await api('POST', '/admin/v1/auth/logout');
  } finally {
    location.reload();
  }
});

function showPanel() {
  $('#panel').hidden = false;
  $('#logout').hidden = false;
  $('#who').textContent = `${me.email} · ${me.role}`;
  for (const element of document.querySelectorAll('[data-role]')) {
    element.hidden = RANK[me.role] < RANK[element.dataset.role];
  }
  showTab('help');
}

// ---------- Pestañas ----------
for (const button of document.querySelectorAll('[data-tab]')) {
  button.addEventListener('click', () => showTab(button.dataset.tab));
}

function showTab(name) {
  for (const view of document.querySelectorAll('[data-view]')) view.hidden = view.dataset.view !== name;
  for (const button of document.querySelectorAll('[data-tab]')) {
    if (button.dataset.tab === name) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  say('');
  const loaders = { help: loadHelp, modules: loadModules, formats: loadFormats, publish: loadPublish, audit: loadAudit };
  loaders[name]().catch((error) => say(error.message, true));
}

// ---------- Directorio ----------
const HELP_FIELDS = ['key', 'name', 'description', 'phone', 'sms_number', 'whatsapp_number', 'web_url', 'availability', 'source', 'last_verified_at', 'position', 'status'];

async function loadHelp() {
  const { items } = await api('GET', '/admin/v1/content/help');
  const rows = items.map((item) => {
    const row = document.createElement('tr');
    cell(row, item.key);
    cell(row, item.name);
    cell(row, [item.phone, item.sms_number, item.whatsapp_number, item.web_url].filter(Boolean).join(' · '));
    cell(row, item.source ? `${item.source} (${item.last_verified_at})` : 'Sin verificar');
    cell(row, item.status);
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Editar';
    edit.addEventListener('click', () => {
      const form = $('#help-form');
      for (const field of HELP_FIELDS) form.elements[field].value = item[field] ?? '';
      form.elements.name.focus();
    });
    cell(row, '').append(edit);
    return row;
  });
  table($('#help-table'), ['Clave', 'Nombre', 'Canales', 'Verificación', 'Estado', ''], rows);
}

$('#help-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const body = {};
  for (const field of HELP_FIELDS) {
    if (field === 'key') continue;
    const value = form.elements[field].value.trim();
    body[field] = field === 'position' ? Number(value) : value === '' ? null : value;
  }
  body.status = form.elements.status.value;
  try {
    await api('PUT', `/admin/v1/content/help/${encodeURIComponent(form.elements.key.value.trim())}`, body);
    say('Línea guardada. Publica para que llegue a los teléfonos.');
    form.reset();
    await loadHelp();
  } catch (error) {
    say(error.message, true);
  }
});

// ---------- Módulos ----------
async function loadModules() {
  modules = (await api('GET', '/admin/v1/content/modules')).items;
  const select = $('#module-select');
  select.replaceChildren();
  for (const module of modules) {
    const option = document.createElement('option');
    option.value = module.key;
    option.textContent = `${module.key} · ${module.title}`;
    select.append(option);
  }
  showModule();
}

function showModule() {
  const module = modules.find((item) => item.key === $('#module-select').value);
  if (module === undefined) {
    $('#module-json').value = '';
    return;
  }
  const { key: _key, ...body } = module;
  $('#module-json').value = JSON.stringify(body, null, 2);
}

$('#module-select').addEventListener('change', showModule);

$('#module-save').addEventListener('click', async () => {
  let body;
  try {
    body = JSON.parse($('#module-json').value);
  } catch {
    say('El contenido no es JSON válido. Revisa comas y comillas.', true);
    return;
  }
  try {
    await api('PUT', `/admin/v1/content/modules/${encodeURIComponent($('#module-select').value)}`, body);
    say('Tema guardado. Publica para que llegue a los teléfonos.');
    await loadModules();
  } catch (error) {
    say(error.message, true);
  }
});

// ---------- Formatos ----------
async function loadFormats() {
  const { items } = await api('GET', '/admin/v1/content/formats');
  const list = $('#formats-list');
  list.replaceChildren();
  for (const item of items) {
    const form = document.createElement('form');
    const title = document.createElement('h3');
    title.textContent = `${item.key} · ${item.is_free ? 'gratuito' : `${item.price_coins} monedas`}${item.is_neutral ? ' · neutro' : ''}`;
    const name = labeled('Nombre', 'input', item.name);
    const description = labeled('Descripción', 'input', item.description ?? '');
    const status = labeled('Estado', 'select', item.status, ['draft', 'published', 'archived']);
    const save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Guardar formato';
    form.append(title, name.label, description.label, status.label, save);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        await api('PUT', `/admin/v1/content/formats/${encodeURIComponent(item.key)}`, {
          name: name.field.value,
          description: description.field.value === '' ? null : description.field.value,
          position: item.position,
          status: status.field.value,
        });
        say('Formato guardado. Publica para que llegue a los teléfonos.');
      } catch (error) {
        say(error.message, true);
      }
    });
    list.append(form);
  }
}

function labeled(text, tag, value, options) {
  const label = document.createElement('label');
  label.textContent = text;
  const field = document.createElement(tag);
  if (options) {
    for (const optionValue of options) {
      const option = document.createElement('option');
      option.value = optionValue;
      option.textContent = optionValue;
      field.append(option);
    }
  }
  field.value = value;
  label.append(field);
  return { label, field };
}

// ---------- Publicar ----------
async function loadPublish() {
  const { problems } = await api('GET', '/admin/v1/content/problems');
  const list = $('#problems');
  list.replaceChildren();
  for (const problem of problems) {
    const item = document.createElement('li');
    item.textContent = problem;
    list.append(item);
  }
  if (problems.length === 0) {
    const item = document.createElement('li');
    item.textContent = 'Sin problemas: se puede publicar.';
    list.append(item);
  }
  const { items } = await api('GET', '/admin/v1/content/versions');
  table(
    $('#versions'),
    ['Versión', 'Fecha', 'Quién', 'Nota'],
    items.map((item) => {
      const row = document.createElement('tr');
      cell(row, String(item.version));
      cell(row, new Date(item.published_at).toLocaleString('es-MX'));
      cell(row, item.published_by ?? '—');
      cell(row, item.notes ?? '');
      return row;
    }),
  );
}

// Confirmación en dos toques, sin diálogos del navegador: el primero pregunta, el segundo publica.
let publishArmed = null;
$('#publish').addEventListener('click', async () => {
  const button = $('#publish');
  if (publishArmed === null) {
    button.textContent = 'Confirmar: publicar ahora';
    say('Llegará a los teléfonos la próxima vez que abran la app con internet. Toca otra vez para confirmar.');
    publishArmed = setTimeout(() => {
      publishArmed = null;
      button.textContent = 'Publicar versión nueva';
      say('');
    }, 8000);
    return;
  }
  clearTimeout(publishArmed);
  publishArmed = null;
  button.textContent = 'Publicar versión nueva';
  try {
    const result = await api('POST', '/admin/v1/content/publish', { notes: $('#publish-notes').value || null });
    say(`Versión ${result.version} publicada.`);
    $('#publish-notes').value = '';
    await loadPublish();
  } catch (error) {
    say(error.message, true);
  }
});

// ---------- Bitácora ----------
async function loadAudit() {
  if (RANK[me.role] < RANK.owner) return;
  const { items } = await api('GET', '/admin/v1/audit-log');
  table(
    $('#audit-table'),
    ['Fecha', 'Quién', 'Acción', 'Elemento'],
    items.map((item) => {
      const row = document.createElement('tr');
      cell(row, new Date(item.occurred_at).toLocaleString('es-MX'));
      cell(row, item.admin_email);
      cell(row, item.action);
      cell(row, item.entity_key ?? '');
      return row;
    }),
  );
}

void start();

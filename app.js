(() => {
  'use strict';

  const CFG = window.KAUPPALISTA;
  const LS = {
    code: 'kauppalista.code', // the open household
    households: 'kauppalista.households', // every household on this device
    lang: 'kauppalista.lang',
    store: 'kauppalista.store', // + ':' + household code
  };
  const POLL_MS = 4000;
  const NEW_STORE = '__new_store__'; // the "add a new store" choice in the order dropdown

  // ---------------------------------------------------------------- helpers

  const $ = (sel, root = document) => root.querySelector(sel);

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value; // only for our own static icons
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  const ICON = {
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    leave: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/></svg>',
    grip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3.5"/></svg>',
  };

  // ------------------------------------------------------------------ i18n

  let lang = localStorage.getItem(LS.lang) === 'en' ? 'en' : 'fi';

  function t(key, ...args) {
    const value = I18N[lang][key] ?? I18N.fi[key] ?? key;
    return typeof value === 'function' ? value(...args) : value;
  }

  function applyStaticTexts() {
    document.documentElement.lang = lang;
    document.title = t('appTitle');
    for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
    for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = t(node.dataset.i18nPlaceholder);
    for (const node of document.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
  }

  // ------------------------------------------------------------- households
  //
  // A household is one list code: its own list, stores, departments and past lists.
  // This device remembers every household it belongs to; a household's name is shared
  // with all its members through the database.

  function newCode() {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  const validCode = (c) => typeof c === 'string' && c.length >= 16 && !/[\s,]/.test(c);

  function loadHouseholdCodes() {
    let codes = [];
    try { codes = JSON.parse(localStorage.getItem(LS.households) || '[]'); } catch { codes = []; }
    if (!Array.isArray(codes)) codes = [];
    const earlier = localStorage.getItem(LS.code); // the single list of the first version
    if (validCode(earlier)) codes.unshift(earlier);
    return [...new Set(codes.filter(validCode))];
  }

  let householdCodes = loadHouseholdCodes();
  const householdNames = {}; // code -> shared name, or null when the household has none yet
  let code = '';

  const storeKey = (c = code) => `${LS.store}:${c}`;

  function saveHouseholds() {
    localStorage.setItem(LS.households, JSON.stringify(householdCodes));
    localStorage.setItem(LS.code, code);
  }

  function householdName(c = code) {
    if (householdNames[c]) return householdNames[c];
    return householdCodes.length > 1 ? t('householdNumber', householdCodes.indexOf(c) + 1) : t('defaultHousehold');
  }

  // Codes in an invite link (#lista=<code>), a link to all of a person's households
  // (#ruokakunnat=<a>,<b>) or a bare code.
  function codesIn(text) {
    const one = text.match(/lista=([^&\s]+)/);
    const many = text.match(/ruokakunnat=([^&\s]+)/);
    const found = [];
    if (one) found.push(decodeURIComponent(one[1]));
    if (many) found.push(...decodeURIComponent(many[1]).split(','));
    if (!one && !many) found.push(text);
    return [...new Set(found.map((c) => c.trim()).filter(validCode))];
  }

  // Adds the given codes to this device; returns the ones that were new.
  function addHouseholdCodes(codes) {
    const added = codes.filter((c) => !householdCodes.includes(c));
    householdCodes.push(...added);
    return added;
  }

  // ---------------------------------------------------------------- backend

  // Calls a database function for a household (the open one unless given). If the user
  // switches household while the call runs, its result is thrown away as stale.
  async function rpc(name, args = {}, forCode = code) {
    const forOpen = forCode === code;
    const headers = { apikey: CFG.key, 'Content-Type': 'application/json' };
    if (CFG.key.startsWith('eyJ')) headers.Authorization = `Bearer ${CFG.key}`;
    const res = await fetch(`${CFG.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_code: forCode, ...args }),
    });
    if (forOpen && forCode !== code) {
      const stale = new Error('stale');
      stale.stale = true;
      throw stale;
    }
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try { message = (await res.json()).message || message; } catch { /* keep status */ }
      throw new Error(message);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async function loadHouseholdName(c) {
    const rows = await rpc('get_household', {}, c);
    householdNames[c] = rows && rows[0] ? rows[0].name : null;
  }

  const loadHouseholdNames = () => Promise.all(householdCodes.map((c) => loadHouseholdName(c).catch(() => {})));

  // ------------------------------------------------------------------ state

  const state = {
    items: [],
    departments: [],
    stores: [],
    history: [],
    archives: [],
    storeId: '',
    orderStoreId: '',
    loaded: false,
  };
  let busy = 0;
  let changeCount = 0; // grows with every change the user makes, so a poll can tell its data is old
  let editingId = null;

  const deptName = (d) => d.name || t('dept')[d.preset] || d.preset || '?';
  const deptById = (id) => state.departments.find((d) => d.id === id);
  const activeNames = () => new Set(state.items.filter((i) => !i.done).map((i) => i.name.toLowerCase()));
  const deptEmoji = (id) => Products.departmentEmoji(deptById(id));
  const itemEmoji = (name, departmentId) => Products.emojiFor(name) || deptEmoji(departmentId);
  const emojiSpan = (emoji) => el('span', { class: 'emoji', 'aria-hidden': 'true', text: emoji });

  // The department for a new item: where the family put it last time, otherwise a guess from its name.
  function guessDepartment(name) {
    const key = name.trim().toLowerCase();
    if (!key) return null;
    const known = state.history.find((h) => h.name.toLowerCase() === key);
    if (known && deptById(known.department_id)) return known.department_id;
    const preset = Products.guessPreset(name);
    const d = preset && state.departments.find((x) => x.preset === preset);
    return d ? d.id : null;
  }

  // Departments in walking order: the store's saved order first, then any department it does not know yet.
  function orderedDepartments(storeId) {
    const store = state.stores.find((s) => s.id === storeId);
    if (!store) return state.departments.slice();
    const seen = new Set();
    const out = [];
    for (const id of store.department_ids) {
      const d = deptById(id);
      if (d && !seen.has(id)) { out.push(d); seen.add(id); }
    }
    for (const d of state.departments) if (!seen.has(d.id)) out.push(d);
    return out;
  }

  // ------------------------------------------------------------------ toast

  let toastTimer;
  function toast(message) {
    const node = $('#toast');
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 3200);
  }

  async function mutate(fn) {
    busy++;
    changeCount++;
    try {
      return await fn();
    } catch (err) {
      if (err.stale) return undefined; // the user switched household meanwhile
      console.error(err);
      toast(t('errorNetwork'));
      await loadAll().catch(() => {});
      return undefined;
    } finally {
      busy--;
    }
  }

  // ---------------------------------------------------------------- loading

  // With `since`, the result is dropped when the user changed something while it loaded.
  const outdated = (since) => since !== undefined && (since !== changeCount || busy > 0);

  async function loadItems(since) {
    const items = await rpc('get_items');
    if (outdated(since)) return false;
    const changed = JSON.stringify(items) !== JSON.stringify(state.items);
    state.items = items;
    return changed;
  }

  async function loadDepartments(since) {
    const [departments, stores] = await Promise.all([rpc('get_departments'), rpc('get_stores')]);
    if (outdated(since)) return false;
    const changed = JSON.stringify([departments, stores]) !== JSON.stringify([state.departments, state.stores]);
    state.departments = departments;
    state.stores = stores;
    if (state.storeId && !stores.some((s) => s.id === state.storeId)) setStore('');
    return changed;
  }

  async function loadHistory(since) {
    const history = await rpc('get_history');
    if (outdated(since)) return false;
    const changed = JSON.stringify(history) !== JSON.stringify(state.history);
    state.history = history;
    return changed;
  }

  async function loadAll() {
    await loadDepartments();
    await Promise.all([loadItems(), loadHistory()]);
    state.loaded = true;
    renderAll();
  }

  let pollCount = 0;
  async function poll() {
    if (document.hidden || busy > 0 || !state.loaded || document.body.classList.contains('is-dragging')) return;
    pollCount++;
    const since = changeCount;
    try {
      let changed = await loadItems(since);
      if (pollCount % 5 === 0) {
        const deps = await loadDepartments(since);
        const hist = await loadHistory(since);
        changed = changed || deps || hist;
        if (deps && $('#storesDialog').open) renderStoresDialog();
        const before = householdNames[code];
        await loadHouseholdName(code);
        if (householdNames[code] !== before) renderHouseholds();
      }
      if (changed && busy === 0) renderMain();
    } catch (err) {
      console.warn('poll failed', err);
    }
  }

  // -------------------------------------------------------------- rendering

  function renderAll() {
    applyStaticTexts();
    renderHouseholds();
    renderMain();
    if ($('#storesDialog').open) renderStoresDialog();
    if ($('#archiveDialog').open) renderArchives();
  }

  function renderMain() {
    renderStoreSelect();
    fillDeptSelect($('#addDept'), $('#addDept').value);
    renderList();
    renderHistory();
  }

  function renderStoreSelect() {
    const select = $('#storeSelect');
    select.replaceChildren(
      el('option', { value: '', text: t('defaultOrder') }),
      ...state.stores.map((s) => el('option', { value: s.id, text: s.name })),
    );
    select.value = state.storeId;
  }

  function fillDeptSelect(select, value) {
    select.replaceChildren(
      el('option', { value: '', text: `${Products.departmentEmoji(null)} ${t('other')}` }),
      ...orderedDepartments(state.storeId).map((d) => el('option', { value: d.id, text: `${Products.departmentEmoji(d)} ${deptName(d)}` })),
    );
    select.value = deptById(value) ? value : '';
  }

  function renderList() {
    const list = $('#list');
    const total = state.items.length;
    const done = state.items.filter((i) => i.done).length;
    $('#progress').textContent = total ? t('progress', done, total) : '';
    $('#listBadge').textContent = total - done || '';
    $('#doneActions').hidden = done === 0;
    $('#finishTrip').hidden = done === 0;

    if (!state.loaded) {
      list.replaceChildren(el('p', { class: 'empty', text: t('loading') }));
      return;
    }
    if (!total) {
      list.replaceChildren(el('p', { class: 'empty', text: t('emptyList') }));
      return;
    }

    // Items still to buy by department in walking order; bought items move to the end of the list.
    const groups = orderedDepartments(state.storeId).map((d) => ({ id: d.id, name: deptName(d), emoji: Products.departmentEmoji(d), items: [] }));
    const other = { id: '', name: t('other'), emoji: Products.departmentEmoji(null), items: [], kind: 'other' };
    groups.push(other);
    const byId = new Map(groups.map((g) => [g.id, g]));
    const walkIndex = (item) => groups.indexOf(byId.get(item.department_id) || other);
    const byAdded = (a, b) => a.created_at.localeCompare(b.created_at);
    for (const item of state.items) if (!item.done) (byId.get(item.department_id) || other).items.push(item);
    const bought = {
      name: t('bought'), emoji: '✅', kind: 'bought',
      items: state.items.filter((i) => i.done).sort((a, b) => walkIndex(a) - walkIndex(b) || byAdded(a, b)),
    };
    groups.push(bought);

    const sections = [];
    for (const group of groups) {
      if (!group.items.length) continue;
      if (group !== bought) group.items.sort(byAdded);
      sections.push(el('section', { class: `group${group.kind ? ` ${group.kind}` : ''}` },
        el('h2', {},
          el('span', { class: 'group-name' }, emojiSpan(group.emoji), group.name),
          el('span', { class: 'count', text: String(group.items.length) })),
        el('ul', { class: 'items' }, group.items.map(renderItem)),
      ));
    }
    list.replaceChildren(...sections);
  }

  function renderItem(item) {
    const checkbox = el('input', { type: 'checkbox', checked: item.done, onchange: (e) => toggleDone(item.id, e.target.checked) });
    return el('li', { class: `item${item.done ? ' done' : ''}`, dataset: { id: item.id } },
      el('label', {},
        checkbox,
        emojiSpan(itemEmoji(item.name, item.department_id)),
        el('span', { class: 'name', text: item.name }),
        item.qty ? el('span', { class: 'qty', text: item.qty }) : null,
      ),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': t('edit', item.name), html: ICON.edit, onclick: () => openEdit(item.id) }),
    );
  }

  function renderHistory() {
    const list = $('#history');
    const query = $('#historySearch').value.trim().toLowerCase();
    const onList = activeNames();
    $('#historyNames').replaceChildren(...state.history.map((h) => el('option', { value: h.name })));

    if (!state.history.length) {
      list.replaceChildren(el('li', { class: 'muted small', text: t('historyEmpty') }));
      return;
    }
    const rows = state.history.filter((h) => !query || h.name.toLowerCase().includes(query));
    if (!rows.length) {
      list.replaceChildren(el('li', { class: 'muted small', text: t('historyNoMatch') }));
      return;
    }
    list.replaceChildren(...rows.map((h) => {
      const listed = activeItem(h.name);
      const isOn = Boolean(listed);
      const dept = deptById(h.department_id);
      const meta = [isOn ? null : h.qty, dept ? deptName(dept) : t('other'), isOn ? t('onListQty', listed.qty) : t('times', h.times)].filter(Boolean).join(' · ');
      return el('li', { class: isOn ? 'on-list' : '' },
        el('button', { type: 'button', class: 'hist-add', onclick: () => addFromHistory(h) },
          emojiSpan(itemEmoji(h.name, h.department_id)),
          el('span', { class: 'hist-text' },
            el('span', { class: 'hist-name', text: h.name }),
            el('span', { class: 'hist-meta', text: meta }),
          ),
          el('span', { class: 'hist-plus', html: ICON.plus }),
        ),
        el('button', { type: 'button', class: 'icon-btn forget', 'aria-label': t('forget', h.name), html: ICON.close, onclick: () => forgetHistory(h) }),
      );
    }));
  }

  // ---------------------------------------------------------------- actions

  function setStore(id) {
    state.storeId = id;
    if (id) localStorage.setItem(storeKey(), id);
    else localStorage.removeItem(storeKey());
  }

  // Units counted in pieces: one more of these is +1 (3 → 4, 6 kpl → 7 kpl).
  const COUNT_UNITS = new Set(['', 'kpl', 'pkt', 'prk', 'pss', 'tlk', 'rs', 'pullo', 'pulloa', 'purkki', 'purkkia',
    'paketti', 'pakettia', 'pussi', 'pussia', 'x', 'pcs', 'pc', 'pack', 'packs', 'bag', 'bags', 'can', 'cans',
    'bottle', 'bottles']);

  function parseQty(qty) {
    const m = String(qty ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
    return m ? { n: parseFloat(m[1].replace(',', '.')), unit: m[2].trim(), comma: m[1].includes(',') } : null;
  }

  // The quantity of an item already on the list after adding more of it: the typed amount when
  // it fits the unit, otherwise one more piece, or one usual amount of a weight or volume
  // (400 g → 800 g). Null when the quantity is not a number ("iso pussi").
  function raiseQty(current, usual, typed) {
    const cur = current && current.trim() ? parseQty(current) : { n: 1, unit: '', comma: false };
    if (!cur) return null;
    const unitOf = (p) => p.unit.toLowerCase();
    const counted = (p) => COUNT_UNITS.has(unitOf(p));
    const add = parseQty(typed);
    const usualQty = parseQty(usual);
    let step;
    if (add && (unitOf(add) === unitOf(cur) || (counted(add) && counted(cur)))) step = add.n;
    else if (counted(cur)) step = 1;
    else step = usualQty && unitOf(usualQty) === unitOf(cur) ? usualQty.n : cur.n;
    const n = Math.round((cur.n + step) * 100) / 100;
    const number = !Number.isInteger(n) && (cur.comma || lang === 'fi') ? String(n).replace('.', ',') : String(n);
    const unit = cur.unit || (add && add.unit) || '';
    return unit ? `${number} ${unit}` : number;
  }

  const activeItem = (name) => state.items.find((i) => !i.done && i.name.toLowerCase() === name.trim().toLowerCase());
  const usualQty = (name) => (state.history.find((h) => h.name.toLowerCase() === name.trim().toLowerCase()) || {}).qty;

  async function raiseExisting(item, usual, typed) {
    const qty = raiseQty(item.qty, usual, typed);
    if (qty === null) {
      toast(t('alreadyOnList', item.name));
      return false;
    }
    item.qty = qty;
    renderList();
    renderHistory();
    const ok = await mutate(async () => {
      await rpc('update_item', { p_id: item.id, p_name: item.name, p_qty: qty, p_department_id: item.department_id });
      return true;
    });
    if (ok) toast(t('qtyRaised', item.name, qty));
    return Boolean(ok);
  }

  async function addItem(name, qty, departmentId) {
    name = name.trim();
    if (!name) return false;
    const existing = activeItem(name);
    if (existing) return raiseExisting(existing, usualQty(name), qty);
    const ok = await mutate(async () => {
      const id = await rpc('add_item', { p_name: name, p_qty: qty || null, p_department_id: departmentId || null });
      state.items.push({ id, name, qty: qty || null, department_id: departmentId || null, done: false, created_at: new Date().toISOString() });
      renderList();
      renderHistory();
      await Promise.all([loadItems(), loadHistory()]);
      return true;
    });
    renderMain();
    return Boolean(ok);
  }

  // Clicking an item bought before adds it to the list, or one more of it when it is already there.
  async function addFromHistory(h) {
    const existing = activeItem(h.name);
    if (existing) {
      await raiseExisting(existing, h.qty, null);
      return;
    }
    const dept = deptById(h.department_id) ? h.department_id : guessDepartment(h.name);
    await addItem(h.name, h.qty, dept);
  }

  async function forgetHistory(h) {
    if (!confirm(t('forgetConfirm', h.name))) return;
    await mutate(async () => {
      await rpc('forget_history', { p_name: h.name });
      state.history = state.history.filter((x) => x !== h);
      renderHistory();
    });
  }

  async function toggleDone(id, done) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    item.done = done;
    renderList();
    await mutate(() => rpc('set_done', { p_id: id, p_done: done }));
  }

  // Shopping done: bought items are saved as a past list. Items not bought stay on the
  // list unless the user chooses otherwise.
  function finishTrip() {
    const done = state.items.filter((i) => i.done).length;
    if (!done) return;
    const unbought = state.items.length - done;
    $('#tripText').textContent = t('tripText', done);
    $('#tripChoice').hidden = unbought === 0;
    $('#tripKeepLabel').textContent = t('tripKeep', unbought);
    $('#tripClearLabel').textContent = t('tripClear', unbought);
    $('#tripForm').elements.unbought.value = 'keep';
    $('#tripDialog').showModal();
  }

  async function confirmTrip(event) {
    event.preventDefault();
    const keep = $('#tripForm').elements.unbought.value !== 'clear';
    $('#tripDialog').close();
    await mutate(async () => {
      await rpc('finish_trip', { p_store_id: state.storeId || null, p_keep_unbought: keep });
      state.items = keep ? state.items.filter((i) => !i.done) : [];
      renderMain();
      toast(t('tripSaved'));
    });
  }

  // Moves the bought items straight to a new past list; the items not bought stay on the list.
  async function saveBought() {
    const done = state.items.filter((i) => i.done).length;
    if (!done) return;
    await mutate(async () => {
      await rpc('finish_trip', { p_store_id: state.storeId || null, p_keep_unbought: true });
      state.items = state.items.filter((i) => !i.done);
      renderMain();
      toast(t('boughtSaved', done));
    });
  }

  // ------------------------------------------------------------ edit dialog

  function openEdit(id) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    editingId = id;
    $('#editName').value = item.name;
    $('#editQty').value = item.qty || '';
    fillDeptSelect($('#editDept'), item.department_id);
    $('#editDialog').showModal();
  }

  async function saveEdit(event) {
    event.preventDefault();
    const item = state.items.find((i) => i.id === editingId);
    const name = $('#editName').value.trim();
    if (!item || !name) return;
    const qty = $('#editQty').value.trim() || null;
    const departmentId = $('#editDept').value || null;
    $('#editDialog').close();
    Object.assign(item, { name, qty, department_id: departmentId });
    renderList();
    await mutate(async () => {
      await rpc('update_item', { p_id: item.id, p_name: name, p_qty: qty, p_department_id: departmentId });
      await loadHistory();
      renderHistory();
    });
  }

  async function deleteEdited() {
    const id = editingId;
    $('#editDialog').close();
    state.items = state.items.filter((i) => i.id !== id);
    renderList();
    renderHistory();
    await mutate(() => rpc('remove_item', { p_id: id }));
  }

  // ------------------------------------------- stores and departments dialog

  function renderStoresDialog() {
    if (state.orderStoreId && !state.stores.some((s) => s.id === state.orderStoreId)) state.orderStoreId = '';
    const select = $('#orderStore');
    select.replaceChildren(
      el('option', { value: NEW_STORE, text: t('newStoreOption') }),
      el('option', { value: '', text: t('defaultOrder') }),
      ...state.stores.map((s) => el('option', { value: s.id, text: s.name })),
    );
    select.value = state.orderStoreId;

    const ordered = orderedDepartments(state.orderStoreId);
    $('#deptOrder').replaceChildren(...ordered.map((d, index) => {
      const name = deptName(d);
      return el('li', { dataset: { id: d.id } },
        el('button', { type: 'button', class: 'icon-btn drag-handle', 'aria-label': t('dragHandle', name), html: ICON.grip }),
        el('span', { class: 'num', text: `${index + 1}.` }),
        emojiSpan(Products.departmentEmoji(d)),
        el('span', { class: 'label', text: name }),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': t('rename', name), html: ICON.edit, onclick: () => renameDepartment(d) }),
        el('button', { type: 'button', class: 'icon-btn danger', 'aria-label': t('remove', name), html: ICON.trash, onclick: () => removeDepartment(d) }),
      );
    }));

    $('#storeList').replaceChildren(...(state.stores.length
      ? state.stores.map((s) => el('li', {},
        el('span', { class: 'label', text: s.name }),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': t('rename', s.name), html: ICON.edit, onclick: () => renameStore(s) }),
        el('button', { type: 'button', class: 'icon-btn danger', 'aria-label': t('remove', s.name), html: ICON.trash, onclick: () => removeStore(s) }),
      ))
      : [el('li', { class: 'empty-note small', text: t('noStores') })]));
  }

  async function saveOrder(ids) {
    const storeId = state.orderStoreId;
    if (storeId) {
      const store = state.stores.find((s) => s.id === storeId);
      if (store) store.department_ids = ids;
    } else {
      ids.forEach((id, index) => { const d = deptById(id); if (d) d.position = index + 1; });
      state.departments.sort((a, b) => a.position - b.position);
    }
    renderStoresDialog();
    renderMain();
    await mutate(() => (storeId
      ? rpc('set_store_order', { p_store_id: storeId, p_ids: ids })
      : rpc('set_department_order', { p_ids: ids })));
  }

  async function renameDepartment(d) {
    const name = prompt(t('renamePrompt'), deptName(d));
    if (!name || !name.trim() || name.trim() === deptName(d)) return;
    await mutate(async () => {
      await rpc('rename_department', { p_id: d.id, p_name: name.trim() });
      await loadDepartments();
      renderStoresDialog();
      renderMain();
    });
  }

  async function removeDepartment(d) {
    if (!confirm(t('deleteDeptConfirm', deptName(d)))) return;
    await mutate(async () => {
      await rpc('remove_department', { p_id: d.id });
      await Promise.all([loadDepartments(), loadItems(), loadHistory()]);
      renderStoresDialog();
      renderMain();
    });
  }

  async function addDepartment(event) {
    event.preventDefault();
    const input = $('#newDeptName');
    const name = input.value.trim();
    if (!name) return;
    await mutate(async () => {
      const id = await rpc('add_department', { p_name: name });
      await loadDepartments();
      // A new department goes last in the store being edited as well.
      const store = state.stores.find((s) => s.id === state.orderStoreId);
      if (store) {
        const ids = orderedDepartments(store.id).map((d) => d.id);
        await rpc('set_store_order', { p_store_id: store.id, p_ids: ids });
        store.department_ids = ids;
      }
      input.value = '';
      renderStoresDialog();
      renderMain();
      return id;
    });
  }

  // Creates a store (with the default department order) and opens its order for editing.
  async function createStore(name) {
    name = name.trim();
    if (!name) return false;
    const ok = await mutate(async () => {
      const id = await rpc('add_store', { p_name: name });
      await loadDepartments();
      state.orderStoreId = id;
      setStore(id);
      renderStoresDialog();
      renderMain();
      return true;
    });
    return Boolean(ok);
  }

  async function addStore(event) {
    event.preventDefault();
    const input = $('#newStoreName');
    if (await createStore(input.value)) input.value = '';
  }

  // The first choice of the order dropdown adds a new store.
  async function pickOrderStore(event) {
    const select = event.target;
    if (select.value !== NEW_STORE) {
      state.orderStoreId = select.value;
      renderStoresDialog();
      return;
    }
    select.value = state.orderStoreId; // until the new store exists
    const name = prompt(t('newStorePrompt'), '');
    if (name && name.trim()) await createStore(name);
  }

  async function renameStore(s) {
    const name = prompt(t('renamePrompt'), s.name);
    if (!name || !name.trim() || name.trim() === s.name) return;
    await mutate(async () => {
      await rpc('rename_store', { p_id: s.id, p_name: name.trim() });
      await loadDepartments();
      renderStoresDialog();
      renderMain();
    });
  }

  async function removeStore(s) {
    if (!confirm(t('deleteStoreConfirm', s.name))) return;
    await mutate(async () => {
      await rpc('remove_store', { p_id: s.id });
      await loadDepartments();
      renderStoresDialog();
      renderMain();
    });
  }

  // Drag and drop with pointer events (works with mouse, touch and pen) plus arrow keys.
  function makeSortable(list, onDrop) {
    list.addEventListener('pointerdown', (event) => {
      const handle = event.target.closest('.drag-handle');
      if (!handle || event.button > 0) return;
      const row = handle.closest('li');
      const pointerId = event.pointerId;
      event.preventDefault();
      row.classList.add('dragging');
      document.body.classList.add('is-dragging');
      const scroller = list.closest('.sheet-body');
      const before = [...list.children].map((c) => c.dataset.id).join();

      // Moving the row in the DOM releases pointer capture, so listen on the whole window.
      const onMove = (ev) => {
        if (ev.pointerId !== pointerId) return;
        const y = ev.clientY;
        let next = null;
        for (const sibling of list.children) {
          if (sibling === row) continue;
          const box = sibling.getBoundingClientRect();
          if (y < box.top + box.height / 2) { next = sibling; break; }
        }
        if (next !== row.nextElementSibling) list.insertBefore(row, next);
        if (scroller) {
          const box = scroller.getBoundingClientRect();
          if (y < box.top + 40) scroller.scrollTop -= 12;
          else if (y > box.bottom - 40) scroller.scrollTop += 12;
        }
      };
      const onEnd = (ev) => {
        if (ev.pointerId !== pointerId) return;
        if (ev.type === 'pointerup') onMove(ev);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        row.classList.remove('dragging');
        document.body.classList.remove('is-dragging');
        const ids = [...list.children].map((c) => c.dataset.id);
        if (ids.join() !== before) onDrop(ids);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    });

    list.addEventListener('keydown', (event) => {
      const handle = event.target.closest('.drag-handle');
      if (!handle || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
      event.preventDefault();
      const row = handle.closest('li');
      const ids = [...list.children].map((c) => c.dataset.id);
      const from = ids.indexOf(row.dataset.id);
      const to = event.key === 'ArrowUp' ? from - 1 : from + 1;
      if (to < 0 || to >= ids.length) return;
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      onDrop(ids).then(() => $(`#deptOrder li[data-id="${row.dataset.id}"] .drag-handle`)?.focus());
    });
  }

  // ----------------------------------------------------------- past lists

  const dateFormat = () => new Intl.DateTimeFormat(lang === 'fi' ? 'fi-FI' : 'en-GB', {
    weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  async function openArchive() {
    $('#archiveList').replaceChildren(el('p', { class: 'muted', text: t('loading') }));
    $('#archiveDialog').showModal();
    try {
      state.archives = await rpc('get_archives');
      renderArchives();
    } catch (err) {
      console.error(err);
      $('#archiveList').replaceChildren(el('p', { class: 'muted', text: t('errorNetwork') }));
    }
  }

  function renderArchives() {
    const box = $('#archiveList');
    if (!state.archives.length) {
      box.replaceChildren(el('p', { class: 'muted', text: t('archiveEmpty') }));
      return;
    }
    const format = dateFormat();
    box.replaceChildren(...state.archives.map((a) => el('details', { class: 'archive' },
      el('summary', {},
        el('span', { class: 'when', text: format.format(new Date(a.created_at)) }),
        el('span', { class: 'muted small', text: `${a.store_name || t('noStore')} · ${t('itemCount', a.items.length)}` }),
      ),
      el('ul', {}, a.items.map((i) => el('li', { class: i.done === false ? 'not-bought' : '' },
        emojiSpan(itemEmoji(i.name, i.department_id)), i.name, i.qty ? el('span', { class: 'qty', text: i.qty }) : null,
        i.done === false ? el('span', { class: 'tag', text: t('notBought') }) : null))),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn primary', onclick: () => restoreArchive(a) },
          el('span', { html: ICON.plus }), t('addAllToList')),
        el('button', { type: 'button', class: 'btn danger', text: t('delete'), onclick: () => removeArchive(a) }),
      ),
    )));
  }

  async function restoreArchive(a) {
    const onList = activeNames();
    const toAdd = [];
    for (const i of a.items) {
      const key = i.name.toLowerCase();
      if (onList.has(key)) continue;
      onList.add(key);
      toAdd.push(i);
    }
    await mutate(async () => {
      for (const i of toAdd) {
        await rpc('add_item', { p_name: i.name, p_qty: i.qty, p_department_id: deptById(i.department_id) ? i.department_id : guessDepartment(i.name) });
      }
      await Promise.all([loadItems(), loadHistory()]);
      renderMain();
      toast(t('addedN', toAdd.length));
    });
  }

  async function removeArchive(a) {
    if (!confirm(t('deleteArchiveConfirm'))) return;
    await mutate(async () => {
      await rpc('remove_archive', { p_id: a.id });
      state.archives = state.archives.filter((x) => x.id !== a.id);
      renderArchives();
      await loadHistory();
      renderHistory();
    });
  }

  // ----------------------------------------------------------------- share

  function shareUrl() {
    return `${location.origin}${location.pathname}#lista=${encodeURIComponent(code)}`;
  }

  function openShare() {
    $('#shareTitle').textContent = t('shareTitle', householdName());
    $('#shareLink').value = shareUrl();
    $('#shareDialog').showModal();
  }

  async function copyLink() {
    const input = $('#shareLink');
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      input.select();
      document.execCommand('copy');
    }
    toast(t('copied'));
  }

  // ------------------------------------------------------------- households

  function renderHouseholds() {
    $('#householdName').textContent = householdName();
    $('#copyInviteLink').textContent = t('copyInviteLink', householdName());
    $('#openHouseholds').setAttribute('aria-label', `${t('switchHousehold')}: ${householdName()}`);
    if (!$('#householdsDialog').open) return;
    $('#householdList').replaceChildren(...householdCodes.map((c) => {
      const name = householdName(c);
      const isOpen = c === code;
      return el('li', { class: isOpen ? 'current' : '' },
        el('button', { type: 'button', class: 'household-pick', 'aria-current': isOpen ? 'true' : null, onclick: () => pickHousehold(c) },
          el('span', { class: 'emoji', 'aria-hidden': 'true', text: '🏠' }),
          el('span', { class: 'label', text: name }),
          isOpen ? el('span', { class: 'current-mark', html: ICON.check, title: t('openNow') }) : null,
        ),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': t('rename', name), html: ICON.edit, onclick: () => renameHousehold(c) }),
        el('button', { type: 'button', class: 'icon-btn danger', 'aria-label': t('leave', name), html: ICON.leave, onclick: () => leaveHousehold(c) }),
      );
    }));
  }

  async function openHouseholds() {
    $('#householdsDialog').showModal();
    renderHouseholds();
    await loadHouseholdNames();
    renderHouseholds();
  }

  // Opens another household: its own list, stores, departments, past lists and suggestions.
  async function switchHousehold(c) {
    if (c === code) return;
    code = c;
    saveHouseholds();
    Object.assign(state, {
      items: [], departments: [], stores: [], history: [], archives: [],
      storeId: localStorage.getItem(storeKey()) || '', orderStoreId: '', loaded: false,
    });
    $('#historySearch').value = '';
    renderAll();
    try {
      await Promise.all([loadAll(), loadHouseholdName(c).then(renderHouseholds)]);
    } catch (err) {
      if (!err.stale) toast(t('errorNetwork'));
    }
  }

  async function pickHousehold(c) {
    $('#householdsDialog').close();
    if (c !== code) {
      await switchHousehold(c);
      toast(t('switched', householdName()));
    }
  }

  async function createHousehold(event) {
    event.preventDefault();
    const name = $('#newHouseholdName').value.trim();
    if (!name) return;
    const c = newCode();
    await mutate(async () => {
      await rpc('set_household_name', { p_name: name }, c);
      householdNames[c] = name;
      addHouseholdCodes([c]);
      $('#newHouseholdName').value = '';
      $('#householdsDialog').close();
      await switchHousehold(c);
      toast(t('created', name));
    });
  }

  // Adds households from an invite link and opens the first of them.
  async function joinHouseholds(codes) {
    if (!codes.length) {
      toast(t('joinInvalid'));
      return false;
    }
    const added = addHouseholdCodes(codes);
    saveHouseholds();
    await Promise.all(codes.map((c) => loadHouseholdName(c).catch(() => {})));
    if (codes[0] !== code) await switchHousehold(codes[0]);
    else renderHouseholds();
    if (added.length > 1) toast(t('householdsAdded', added.length));
    else if (added.length === 1) toast(t('joinedNamed', householdName(added[0])));
    else toast(t('switched', householdName()));
    return true;
  }

  async function joinFromInput(event) {
    event.preventDefault();
    const input = $('#joinCode');
    const ok = await joinHouseholds(codesIn(input.value.trim()));
    if (ok) {
      input.value = '';
      $('#householdsDialog').close();
    }
  }

  async function renameHousehold(c) {
    const name = prompt(t('renamePrompt'), householdName(c));
    if (!name || !name.trim() || name.trim() === householdName(c)) return;
    await mutate(async () => {
      await rpc('set_household_name', { p_name: name.trim() }, c);
      householdNames[c] = name.trim();
      renderHouseholds();
    });
  }

  // Leaving only forgets the household on this device; its list stays for the other members.
  async function leaveHousehold(c) {
    if (!confirm(t('leaveConfirm', householdName(c)))) return;
    householdCodes = householdCodes.filter((x) => x !== c);
    localStorage.removeItem(storeKey(c));
    delete householdNames[c];
    if (!householdCodes.length) householdCodes.push(newCode());
    if (c === code) {
      code = '';
      await switchHousehold(householdCodes[0]);
    } else {
      saveHouseholds();
    }
    renderHouseholds();
  }

  function devicesUrl() {
    return `${location.origin}${location.pathname}#ruokakunnat=${householdCodes.map(encodeURIComponent).join(',')}`;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = el('textarea', { readonly: true });
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    toast(t('copied'));
  }

  // ------------------------------------------------------------------ setup

  function setView(view) {
    $('.layout').dataset.view = view;
    $('#tabList').setAttribute('aria-selected', String(view === 'list'));
    $('#tabHistory').setAttribute('aria-selected', String(view === 'history'));
  }

  function bindEvents() {
    let deptTouched = false;
    const nameInput = $('#addName');

    // While typing, the department follows the name until the user picks one by hand.
    const showGuess = () => {
      const guess = guessDepartment(nameInput.value);
      $('#addDept').value = guess || '';
      $('#addDept').classList.toggle('guessed', Boolean(guess));
      $('#addEmoji').textContent = nameInput.value.trim() ? itemEmoji(nameInput.value, guess) : '🛒';
    };
    nameInput.addEventListener('input', () => {
      const match = state.history.find((h) => h.name.toLowerCase() === nameInput.value.trim().toLowerCase());
      if (!deptTouched) showGuess();
      else $('#addEmoji').textContent = nameInput.value.trim() ? itemEmoji(nameInput.value, $('#addDept').value) : '🛒';
      if (match && !$('#addQty').value) $('#addQty').placeholder = match.qty || t('qtyPlaceholder');
      else if (!match) $('#addQty').placeholder = t('qtyPlaceholder');
    });
    $('#addDept').addEventListener('change', () => {
      deptTouched = true;
      $('#addDept').classList.remove('guessed');
      if (nameInput.value.trim()) $('#addEmoji').textContent = itemEmoji(nameInput.value, $('#addDept').value);
    });
    $('#addForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = nameInput.value;
      const qty = $('#addQty').value.trim();
      const dept = deptTouched ? $('#addDept').value : guessDepartment(name);
      const added = await addItem(name, qty, dept);
      if (added) {
        nameInput.value = '';
        $('#addQty').value = '';
        $('#addQty').placeholder = t('qtyPlaceholder');
        deptTouched = false;
        showGuess();
      }
      nameInput.focus();
    });

    let editDeptTouched = false;
    $('#editDialog').addEventListener('close', () => { editDeptTouched = false; });
    $('#editDept').addEventListener('change', () => { editDeptTouched = true; });
    $('#editName').addEventListener('input', () => {
      const guess = editDeptTouched ? null : guessDepartment($('#editName').value);
      if (guess) $('#editDept').value = guess;
    });

    $('#storeSelect').addEventListener('change', (e) => { setStore(e.target.value); renderMain(); });
    $('#historySearch').addEventListener('input', renderHistory);
    $('#finishTrip').addEventListener('click', finishTrip);
    $('#tripForm').addEventListener('submit', confirmTrip);
    $('#saveBought').addEventListener('click', saveBought);
    $('#tabList').addEventListener('click', () => setView('list'));
    $('#tabHistory').addEventListener('click', () => setView('history'));

    $('#openStores').addEventListener('click', () => {
      state.orderStoreId = state.storeId;
      renderStoresDialog();
      $('#storesDialog').showModal();
    });
    $('#orderStore').addEventListener('change', pickOrderStore);
    $('#addDeptForm').addEventListener('submit', addDepartment);
    $('#addStoreForm').addEventListener('submit', addStore);
    makeSortable($('#deptOrder'), saveOrder);

    $('#openArchive').addEventListener('click', openArchive);
    $('#openShare').addEventListener('click', openShare);
    $('#copyLink').addEventListener('click', copyLink);

    $('#editForm').addEventListener('submit', saveEdit);
    $('#editDelete').addEventListener('click', deleteEdited);

    for (const dialog of document.querySelectorAll('dialog')) {
      let downOnBackdrop = false;
      dialog.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dialog; });
      dialog.addEventListener('click', (e) => {
        if ((e.target === dialog && downOnBackdrop) || e.target.closest('[data-close]')) dialog.close();
      });
    }

    $('#langToggle').addEventListener('click', () => {
      lang = lang === 'fi' ? 'en' : 'fi';
      localStorage.setItem(LS.lang, lang);
      renderAll();
    });

    $('#openHouseholds').addEventListener('click', openHouseholds);
    $('#newHouseholdForm').addEventListener('submit', createHousehold);
    $('#joinForm').addEventListener('submit', joinFromInput);
    $('#copyDevicesLink').addEventListener('click', () => copyText(devicesUrl()));
    $('#copyInviteLink').addEventListener('click', () => copyText(shareUrl()));

    window.addEventListener('hashchange', () => {
      if (!/lista=|ruokakunnat=/.test(location.hash)) return;
      const codes = codesIn(location.hash);
      history.replaceState(null, '', location.pathname + location.search);
      joinHouseholds(codes);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
    setInterval(poll, POLL_MS);
  }

  function start() {
    // Households from an invite link in the address are added to this device.
    let fromLink = [];
    let added = [];
    if (/lista=|ruokakunnat=/.test(location.hash)) {
      fromLink = codesIn(location.hash);
      history.replaceState(null, '', location.pathname + location.search);
      added = addHouseholdCodes(fromLink);
    }
    code = fromLink[0] || localStorage.getItem(LS.code);
    if (!householdCodes.includes(code)) code = householdCodes[0];
    if (!code) {
      code = newCode();
      householdCodes.push(code);
    }
    saveHouseholds();
    // The first version kept one store choice for the whole device.
    const oldStore = localStorage.getItem(LS.store);
    if (oldStore) {
      if (!localStorage.getItem(storeKey())) localStorage.setItem(storeKey(), oldStore);
      localStorage.removeItem(LS.store);
    }
    state.storeId = localStorage.getItem(storeKey()) || '';

    applyStaticTexts();
    renderHouseholds();
    renderList();
    bindEvents();
    Promise.all([loadAll(), loadHouseholdNames()])
      .then(() => {
        renderHouseholds();
        if (added.length > 1) toast(t('householdsAdded', added.length));
        else if (added.length === 1) toast(t('joinedNamed', householdName(added[0])));
      })
      .catch((err) => { if (!err.stale) { console.error(err); toast(t('errorNetwork')); } });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('service worker', err));
    }
  }

  start();
})();

// Kauppalista: perheen yhteinen kauppalista.
// Tiedot ovat Supabasessa, ja niihin pääsee vain tietokannan funktioiden kautta
// listakoodilla, jonka vain perhe tietää.
(function () {
  'use strict';

  const CONFIG = window.KAUPPALISTA;
  const CATALOG = window.KAUPPALISTA_CATALOG;
  const I18N = window.I18N;
  const t = I18N.t;
  I18N.apply();

  const STORAGE = 'kauppalista.';
  const MIN_CODE_LENGTH = 16;
  const POLL_MS = 5000;
  const META_POLL_MS = 30000;
  const LONG_PRESS_MS = 260;
  const FREQUENT_LIMIT = 60;
  const EMOJI_CHOICES = ('🥛 🧀 🥚 🥩 🐟 🍗 🍞 🥐 🥦 🍎 🥕 🌱 🧊 🍦 🥫 🍝 🍚 🧂 🍫 🍪 🥤 🧃 ☕ 🍺 🍷 ' +
    '🧽 🧻 🧴 💊 👶 🐾 🌸 🎁 📦 🔧 🛒').split(' ');

  const $ = (id) => document.getElementById(id);
  const els = {
    status: $('status'),
    tabs: Array.from(document.querySelectorAll('.tab')),
    views: { list: $('view-list'), history: $('view-history'), depts: $('view-depts'), stores: $('view-stores') },
    addForm: $('add-form'),
    input: $('new-item'),
    productNames: $('product-names'),
    storeSelect: $('store-select'),
    storeHint: $('store-hint'),
    frequent: $('frequent'),
    frequentFilter: $('frequent-filter'),
    frequentChips: $('frequent-chips'),
    frequentNone: $('frequent-none'),
    todoGroups: $('todo-groups'),
    todoCount: $('todo-count'),
    empty: $('empty'),
    doneSection: $('done-section'),
    doneList: $('done-list'),
    doneCount: $('done-count'),
    clearDone: $('clear-done'),
    trips: $('trips'),
    tripsEmpty: $('trips-empty'),
    products: $('products'),
    productsCount: $('products-count'),
    depts: $('depts'),
    deptNew: $('dept-new'),
    deptEditor: $('dept-editor'),
    deptEditorTitle: $('dept-editor-title'),
    deptName: $('dept-name'),
    deptEmoji: $('dept-emoji'),
    deptEmojiPreview: $('dept-emoji-preview'),
    deptEmojiPicker: $('dept-emoji-picker'),
    deptCancel: $('dept-cancel'),
    stores: $('stores'),
    storeNew: $('store-new'),
    storeEditor: $('store-editor'),
    storeEditorTitle: $('store-editor-title'),
    storeName: $('store-name'),
    storeDepts: $('store-depts'),
    storeCancel: $('store-cancel'),
    deptDialog: $('dept-dialog'),
    deptTitle: $('dept-title'),
    deptOptions: $('dept-options'),
    shareOpen: $('share-open'),
    shareDialog: $('share-dialog'),
    shareLink: $('share-link'),
    shareCopy: $('share-copy'),
    shareNative: $('share-native'),
    joinInput: $('join-input'),
    joinButton: $('join-button'),
    langToggle: $('lang-toggle'),
  };

  // ---------- Tila ----------

  let code = null;
  let items = [];
  let products = [];
  let trips = [];
  let stores = [];
  let deptRows = [];
  let activeStoreId = '';
  let loaded = false;
  let tmpSeq = 0;
  let pending = 0;          // tallennuksia kesken: kyselyt eivät saa kumota niitä
  let loadSeq = 0;
  let metaSeq = 0;
  let dragActive = false;
  let editingStore = null;  // { id, order }
  let editingDept = null;   // { id }
  let assignAfterCreate = null;
  let deptDialogItem = null;
  const openTrips = {};

  // ---------- Tallennus selaimeen (localStorage voi puuttua) ----------

  function storageGet(key) {
    try { return window.localStorage.getItem(STORAGE + key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { window.localStorage.setItem(STORAGE + key, value); } catch (e) { /* ei haittaa */ }
  }
  function readCache(name) {
    try { return JSON.parse(storageGet(code + '.' + name)) || null; } catch (e) { return null; }
  }
  function writeCache(name, value) { storageSet(code + '.' + name, JSON.stringify(value)); }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---------- Listakoodi ----------

  function validCode(value) {
    return typeof value === 'string' && value.length >= MIN_CODE_LENGTH && value.length <= 128 &&
      /^[A-Za-z0-9_-]+$/.test(value);
  }
  function codeFrom(text) {
    const match = /lista=([^&\s]+)/.exec(text || '');
    const value = match ? decodeURIComponent(match[1]) : (text || '').trim();
    return validCode(value) ? value : null;
  }
  function newCode() {
    const bytes = new Uint8Array(18);
    window.crypto.getRandomValues(bytes);
    return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_');
  }
  const shareUrl = () => window.location.href.split('#')[0] + '#lista=' + code;

  function useCode(next) {
    code = next;
    storageSet('code', code);
    if (codeFrom(window.location.hash) !== code) window.history.replaceState(null, '', '#lista=' + code);
    items = readCache('items') || [];
    products = readCache('products') || [];
    trips = readCache('trips') || [];
    stores = readCache('stores') || [];
    deptRows = readCache('departments') || [];
    activeStoreId = storageGet(code + '.store') || '';
    loaded = items.length > 0;
    CATALOG.setOverrides(deptRows);
    closeStoreEditor();
    closeDeptEditor();
    renderAll();
    refresh();
    refreshMeta();
  }

  // ---------- Tietokanta ----------

  async function rpc(name, params) {
    const headers = { apikey: CONFIG.key, 'Content-Type': 'application/json' };
    if (CONFIG.key.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + CONFIG.key;
    const response = await fetch(CONFIG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + name, {
      method: 'POST', headers, body: JSON.stringify(params),
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!response.ok) {
      throw new Error((data && data.message) || t('Palvelin vastasi {status}', { status: response.status }));
    }
    return data;
  }

  // Muutokset tallennetaan yksi kerrallaan siinä järjestyksessä kuin ne tehtiin.
  let queue = Promise.resolve();
  function enqueue(task) {
    pending++;
    const run = queue.then(task);
    queue = run.catch(() => {});
    return run.finally(() => { pending--; });
  }

  // Muutos näkyy heti; tallennus tehdään taustalla. Epäonnistuessa näytetään virhe.
  function mutate(apply, remote, failText) {
    apply();
    renderList();
    renderFrequent();
    return enqueue(remote).then(
      (result) => { clearErrorStatus(); return result; },
      (error) => { showError(error, failText); throw error; }
    ).finally(() => { if (!pending) refresh(); });
  }

  function send(name, params, failText) {
    return enqueue(() => rpc(name, params)).then(
      (result) => { clearErrorStatus(); return result; },
      (error) => { showError(error, failText); throw error; }
    ).finally(() => { if (!pending) refreshMeta(); });
  }

  async function refresh() {
    if (!code) return;
    const seq = ++loadSeq;
    const forCode = code;
    try {
      const rows = await rpc('get_items', { p_code: forCode });
      if (seq !== loadSeq || forCode !== code || pending) return;
      const first = !loaded;
      loaded = true;
      clearErrorStatus();
      if (!first && same(rows, items)) return;
      items = rows;
      writeCache('items', items);
      renderList();
      renderFrequent();
    } catch (error) {
      if (seq === loadSeq) showError(error, loaded ? 'Näytetään viimeksi haettu lista.' : 'Listan haku epäonnistui.');
    }
  }

  async function refreshMeta() {
    if (!code) return;
    const seq = ++metaSeq;
    const forCode = code;
    try {
      const [p, tr, s, d] = await Promise.all([
        rpc('get_products', { p_code: forCode }),
        rpc('get_trips', { p_code: forCode, p_limit: 50 }),
        rpc('get_stores', { p_code: forCode }),
        rpc('get_departments', { p_code: forCode }),
      ]);
      if (seq !== metaSeq || forCode !== code || pending || dragActive) return;
      let changed = false;
      if (!same(p, products)) { products = p; writeCache('products', p); changed = true; }
      if (!same(tr, trips)) { trips = tr; writeCache('trips', tr); changed = true; }
      if (!same(s, stores)) { stores = s; writeCache('stores', s); changed = true; }
      if (!same(d, deptRows)) { deptRows = d; writeCache('departments', d); CATALOG.setOverrides(d); changed = true; }
      if (changed) renderAll();
    } catch (error) { /* lista näytetään silti; virhe näkyy listan haussa */ }
  }

  function refreshAll() { refresh(); refreshMeta(); }

  // ---------- Apufunktiot ----------

  const nameKey = (name) => String(name || '').trim().toLowerCase();

  function deptOf(item) {
    if (item.category) return CATALOG.department(item.category);
    const guess = CATALOG.guess(item.name);
    return CATALOG.department(guess ? guess.dept : 'muut');
  }

  function emojiFor(name, category) {
    const guess = CATALOG.guess(name);
    if (guess && (!category || guess.dept === category)) return guess.emoji;
    return category ? CATALOG.department(category).emoji : (guess ? guess.emoji : '🛒');
  }

  // Osastojärjestys: kaupan oma järjestys tai oletus. Uudet osastot ennen Muut-osastoa.
  function deptOrder(order) {
    const visible = CATALOG.departments.map((dept) => dept.id);
    if (!order || !order.length) return visible;
    const result = order.filter((id, i) => visible.indexOf(id) >= 0 && order.indexOf(id) === i);
    visible.forEach((id) => {
      if (result.indexOf(id) >= 0) return;
      const muut = result.indexOf('muut');
      if (muut >= 0) result.splice(muut, 0, id); else result.push(id);
    });
    return result;
  }

  const activeStore = () => stores.find((store) => store.id === activeStoreId) || null;
  const currentOrder = () => deptOrder(activeStore() && activeStore().dept_order);

  function formatDate(value) {
    const date = new Date(value);
    if (isNaN(date)) return '';
    return date.toLocaleString(I18N.locale, {
      weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(className, text, label, onClick) {
    const node = el('button', className, text);
    node.type = 'button';
    if (label) { node.setAttribute('aria-label', label); node.title = label; }
    if (onClick) node.addEventListener('click', onClick);
    return node;
  }

  function emojiSpan(emoji) {
    const span = el('span', 'emoji', emoji);
    span.setAttribute('aria-hidden', 'true');
    return span;
  }

  // ---------- Ilmoitukset ----------

  let statusTimer = null;
  function setStatus(text, isError) {
    els.status.textContent = text;
    els.status.classList.toggle('error', !!isError);
    window.clearTimeout(statusTimer);
    if (text && !isError) statusTimer = window.setTimeout(() => setStatus(''), 4000);
  }
  function clearErrorStatus() {
    if (els.status.classList.contains('error')) setStatus('');
  }
  function showError(error, failText) {
    const offline = !navigator.onLine || (error && error.name === 'TypeError');
    const text = t(failText);
    setStatus(offline ? t('📡 Ei verkkoyhteyttä.') + ' ' + text : text, true);
  }

  // ---------- Ostoslistan toiminnot ----------

  function addItem(raw, category) {
    const name = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 200);
    if (!name) return;
    const key = nameKey(name);
    const onList = items.find((item) => !item.done && nameKey(item.name) === key);
    if (onList) {
      setStatus(t('{emoji} {name} on jo listalla.', { emoji: emojiFor(onList.name, onList.category), name: onList.name }));
      highlight(onList);
      return;
    }
    const inBasket = items.find((item) => item.done && nameKey(item.name) === key);
    if (inBasket) {
      setDone(inBasket, false);
      return;
    }
    const remembered = products.find((product) => nameKey(product.name) === key);
    const cat = category || (remembered && remembered.category) || null;
    const item = { id: 'tmp-' + (++tmpSeq), name, category: cat, done: false, created_at: new Date().toISOString() };
    const forCode = code;
    mutate(
      () => { items.push(item); },
      () => rpc('add_item', { p_code: forCode, p_name: name, p_category: cat }).then((id) => { item.id = id; }),
      'Tuotteen lisäys epäonnistui.'
    ).catch(() => {
      items = items.filter((other) => other !== item);
      renderList();
      renderFrequent();
    });
    highlight(item);
  }

  function highlight(item) {
    window.requestAnimationFrame(() => {
      const row = els.todoGroups.querySelector('[data-key="' + CSS.escape(nameKey(item.name)) + '"]');
      if (!row) return;
      row.classList.remove('flash');
      void row.offsetWidth;
      row.classList.add('flash');
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  function setDone(item, done) {
    const forCode = code;
    mutate(
      () => { item.done = done; },
      () => rpc('set_done', { p_code: forCode, p_id: item.id, p_done: done }),
      'Muutoksen tallennus epäonnistui.'
    ).catch(() => {});
  }

  function removeItem(item) {
    const forCode = code;
    mutate(
      () => { items = items.filter((other) => other !== item); },
      () => rpc('remove_item', { p_code: forCode, p_id: item.id }),
      'Tuotteen poisto epäonnistui.'
    ).catch(() => {});
  }

  function setCategory(item, category) {
    const forCode = code;
    mutate(
      () => {
        item.category = category;
        const remembered = products.find((product) => nameKey(product.name) === nameKey(item.name));
        if (remembered) remembered.category = category;
      },
      () => rpc('set_category', { p_code: forCode, p_id: item.id, p_category: category }),
      'Osaston vaihto epäonnistui.'
    ).then(() => refreshMeta(), () => {});
  }

  function finishTrip() {
    const count = items.filter((item) => item.done).length;
    if (!count) return;
    if (!window.confirm(t('Tallennetaanko {n} ostettua tuotetta historiaan ja poistetaan ne listalta?', { n: count }))) return;
    const forCode = code;
    mutate(
      () => { items = items.filter((item) => !item.done); },
      () => rpc('clear_done', { p_code: forCode }),
      'Kauppareissun tallennus epäonnistui.'
    ).then(() => {
      setStatus(t('🎉 Kauppareissu tallennettu historiaan.'));
      refreshMeta();
    }, () => {});
  }

  // ---------- Historia ----------

  function readdTrip(trip) {
    send('readd_trip', { p_code: code, p_id: trip.id }, 'Tuotteiden lisäys listalle epäonnistui.').then((added) => {
      setStatus(added ? t('📝 Lisättiin {n} tuotetta listalle.', { n: added }) : t('Tuotteet olivat jo listalla.'));
      refresh();
      showView('list');
    }, () => {});
  }

  function removeTrip(trip) {
    if (!window.confirm(t('Poistetaanko tämä kauppareissu historiasta?'))) return;
    trips = trips.filter((other) => other.id !== trip.id);
    writeCache('trips', trips);
    renderHistory();
    send('remove_trip', { p_code: code, p_id: trip.id }, 'Reissun poisto epäonnistui.').catch(() => {});
  }

  function forgetProduct(product) {
    products = products.filter((other) => other !== product);
    writeCache('products', products);
    renderHistory();
    renderFrequent();
    send('forget_product', { p_code: code, p_name: product.name }, 'Tuotteen poisto muistista epäonnistui.').catch(() => {});
  }

  // ---------- Näkymät ----------

  function showView(name) {
    Object.keys(els.views).forEach((key) => { els.views[key].hidden = key !== name; });
    els.tabs.forEach((tab) => {
      if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
  }

  function renderAll() {
    renderStoreSelect();
    renderList();
    renderFrequent();
    renderHistory();
    renderDepts();
    renderStores();
  }

  // ---------- Näyttö: lista ----------

  function itemRow(item) {
    const dept = deptOf(item);
    const li = el('li');
    li.dataset.key = nameKey(item.name);
    const label = el('label', 'row-label');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = item.done;
    box.addEventListener('change', () => setDone(item, box.checked));
    label.appendChild(box);
    label.appendChild(emojiSpan(emojiFor(item.name, item.category)));
    label.appendChild(el('span', 'name', item.name));
    li.appendChild(label);
    if (!item.done) {
      li.appendChild(button('icon', '⋮', t('Vaihda osasto: {name} (nyt {dept})', { name: item.name, dept: dept.name }),
        () => openDeptDialog(item)));
    }
    li.appendChild(button('icon remove', '×', t('Poista {name}', { name: item.name }), () => removeItem(item)));
    return li;
  }

  function renderList() {
    const todo = items.filter((item) => !item.done);
    const done = items.filter((item) => item.done);
    const byCreated = (a, b) => String(a.created_at).localeCompare(String(b.created_at));

    els.todoGroups.textContent = '';
    currentOrder().forEach((deptId) => {
      const inDept = todo.filter((item) => deptOf(item).id === deptId).sort(byCreated);
      if (!inDept.length) return;
      const dept = CATALOG.department(deptId);
      const group = el('section', 'group');
      const title = el('h3', 'group-title');
      title.appendChild(emojiSpan(dept.emoji));
      title.appendChild(document.createTextNode(' ' + dept.name + ' '));
      title.appendChild(el('span', 'count', '(' + inDept.length + ')'));
      group.appendChild(title);
      const list = el('ul', 'items');
      inDept.forEach((item) => list.appendChild(itemRow(item)));
      group.appendChild(list);
      els.todoGroups.appendChild(group);
    });

    els.doneList.textContent = '';
    done.sort(byCreated).forEach((item) => els.doneList.appendChild(itemRow(item)));
    els.todoCount.textContent = todo.length ? '(' + todo.length + ')' : '';
    els.doneCount.textContent = done.length ? '(' + done.length + ')' : '';
    els.empty.hidden = !loaded || todo.length > 0;
    els.doneSection.hidden = done.length === 0;
  }

  // Aiemmin ostetut: napautus lisää tuotteen listalle.
  function renderFrequent() {
    // Vain oikeasti ostetut; pelkkä muistettu osasto ei tee tuotteesta aiemmin ostettua.
    const bought = products.filter((product) => product.times_bought > 0);
    els.frequent.hidden = bought.length === 0;
    const filter = nameKey(els.frequentFilter.value);
    const onList = {};
    items.forEach((item) => { if (!item.done) onList[nameKey(item.name)] = true; });
    let shown = bought.filter((product) => !filter || nameKey(product.name).indexOf(filter) >= 0);
    if (!filter) shown = shown.slice(0, FREQUENT_LIMIT);

    els.frequentChips.textContent = '';
    shown.forEach((product) => {
      const listed = !!onList[nameKey(product.name)];
      const chip = button('chip' + (listed ? ' on-list' : ''), null,
        listed ? t('{name} on jo listalla', { name: product.name })
          : t('Lisää {name} listalle (ostettu {n} kertaa)', { name: product.name, n: product.times_bought }),
        () => { addItem(product.name, product.category); });
      chip.setAttribute('aria-pressed', listed ? 'true' : 'false');
      chip.appendChild(emojiSpan(emojiFor(product.name, product.category)));
      chip.appendChild(el('span', 'chip-name', product.name));
      chip.appendChild(el('span', 'chip-meta', listed ? '✓' : '+'));
      els.frequentChips.appendChild(chip);
    });
    els.frequentNone.hidden = shown.length > 0 || bought.length === 0;

    // Ehdotukset kirjoittaessa.
    els.productNames.textContent = '';
    products.slice(0, 300).forEach((product) => {
      const option = el('option');
      option.value = product.name;
      els.productNames.appendChild(option);
    });
  }

  function renderStoreSelect() {
    els.storeSelect.textContent = '';
    const none = el('option', null, t('Oletusjärjestys'));
    none.value = '';
    els.storeSelect.appendChild(none);
    stores.forEach((store) => {
      const option = el('option', null, store.name);
      option.value = store.id;
      els.storeSelect.appendChild(option);
    });
    if (activeStoreId && !activeStore()) activeStoreId = '';
    els.storeSelect.value = activeStoreId;
    els.storeSelect.parentNode.hidden = stores.length === 0;
    els.storeHint.hidden = stores.length > 0;
  }

  function chooseStore(id) {
    activeStoreId = id || '';
    storageSet(code + '.store', activeStoreId);
    renderStoreSelect();
    renderList();
  }

  function openDeptDialog(item) {
    deptDialogItem = item;
    const current = deptOf(item).id;
    els.deptTitle.textContent = emojiFor(item.name, item.category) + ' ' + item.name;
    els.deptOptions.textContent = '';
    currentOrder().map((id) => CATALOG.department(id)).forEach((dept) => {
      const option = el('button', 'dept-option' + (dept.id === current ? ' current' : ''));
      option.value = dept.id;
      option.appendChild(emojiSpan(dept.emoji));
      option.appendChild(document.createTextNode(' ' + dept.name));
      if (dept.id === current) option.setAttribute('aria-current', 'true');
      els.deptOptions.appendChild(option);
    });
    els.deptDialog.returnValue = '';
    els.deptDialog.showModal();
  }

  // ---------- Näyttö: historia ----------

  function renderHistory() {
    els.trips.textContent = '';
    els.tripsEmpty.hidden = trips.length > 0;
    const order = deptOrder(null);
    trips.forEach((trip) => {
      const tripItems = Array.isArray(trip.items) ? trip.items : [];
      const details = el('details', 'box trip');
      details.open = !!openTrips[trip.id];
      details.addEventListener('toggle', () => { openTrips[trip.id] = details.open; });

      const summary = el('summary');
      summary.appendChild(el('span', 'trip-date', '🧾 ' + formatDate(trip.finished_at)));
      summary.appendChild(el('span', 'count', ' · ' + I18N.count(tripItems.length, '1 tuote', '{n} tuotetta')));
      const preview = el('span', 'trip-preview', tripItems.slice(0, 12).map((it) => emojiFor(it.name, it.category)).join(''));
      preview.setAttribute('aria-hidden', 'true');
      summary.appendChild(preview);
      details.appendChild(summary);

      const chips = el('div', 'chips');
      const sorted = tripItems.slice().sort((a, b) =>
        order.indexOf(deptOf(a).id) - order.indexOf(deptOf(b).id) || a.name.localeCompare(b.name, I18N.lang));
      sorted.forEach((it) => {
        const chip = el('span', 'chip static');
        chip.appendChild(emojiSpan(emojiFor(it.name, it.category)));
        chip.appendChild(el('span', 'chip-name', it.name));
        chips.appendChild(chip);
      });
      details.appendChild(chips);

      const actions = el('div', 'actions');
      actions.appendChild(button('primary', t('📝 Lisää listalle uudelleen'), null, () => readdTrip(trip)));
      actions.appendChild(button('ghost danger', t('Poista reissu'), null, () => removeTrip(trip)));
      details.appendChild(actions);
      els.trips.appendChild(details);
    });

    els.productsCount.textContent = products.length ? '(' + products.length + ')' : '';
    els.products.textContent = '';
    products.forEach((product) => {
      const li = el('li');
      const label = el('span', 'row-label');
      label.appendChild(emojiSpan(emojiFor(product.name, product.category)));
      label.appendChild(el('span', 'name', product.name));
      label.appendChild(el('span', 'meta', product.times_bought
        ? t('{n}× ostettu', { n: product.times_bought }) : t('ei vielä ostettu')));
      li.appendChild(label);
      li.appendChild(button('icon remove', '×', t('Poista {name} muistista', { name: product.name }),
        () => forgetProduct(product)));
      els.products.appendChild(li);
    });
  }

  // ---------- Näyttö: osastot ----------

  // Piirtää uudelleen niin, että näppäimistöfokus pysyy samassa napissa.
  function keepFocus(container, draw) {
    const active = document.activeElement;
    const label = active && container.contains(active) ? active.getAttribute('aria-label') : null;
    draw();
    if (!label) return;
    const again = Array.from(container.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label);
    if (again && !again.disabled) again.focus();
  }

  function orderRow(dept, index, count, onMove, extra) {
    const li = el('li');
    li.dataset.id = dept.id;
    const handle = el('span', 'drag-handle', '⠿');
    handle.setAttribute('aria-hidden', 'true');
    li.appendChild(handle);
    const label = el('span', 'row-label');
    label.appendChild(el('span', 'position', String(index + 1)));
    label.appendChild(emojiSpan(dept.emoji));
    label.appendChild(el('span', 'name', dept.name));
    li.appendChild(label);
    const up = button('icon kb-only', '↑', t('Siirrä ylemmäs: {name}', { name: dept.name }), () => onMove(index, index - 1));
    up.disabled = index === 0;
    const down = button('icon kb-only', '↓', t('Siirrä alemmas: {name}', { name: dept.name }), () => onMove(index, index + 1));
    down.disabled = index === count - 1;
    li.appendChild(up);
    li.appendChild(down);
    (extra || []).forEach((node) => li.appendChild(node));
    return li;
  }

  function renderDepts() {
    if (dragActive) return;
    keepFocus(els.depts, () => {
      const depts = CATALOG.departments;
      els.depts.textContent = '';
      depts.forEach((dept, index) => {
        const extra = [button('icon', '✎', t('Muokkaa osastoa {name}', { name: dept.name }), () => openDeptEditor(dept))];
        if (dept.id !== 'muut') {
          extra.push(button('icon remove', '×', t('Poista osasto {name}', { name: dept.name }), () => removeDept(dept)));
        } else {
          extra.push(el('span', 'icon-spacer'));
        }
        els.depts.appendChild(orderRow(dept, index, depts.length, moveDefaultDept, extra));
      });
    });
  }

  function moveDefaultDept(from, to) {
    const ids = CATALOG.departments.map((dept) => dept.id);
    if (to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    ids.forEach((id, i) => {
      const row = deptRows.find((r) => r.dept_id === id);
      if (row) row.sort = i + 1;
      else deptRows.push({ dept_id: id, name: null, emoji: null, sort: i + 1, hidden: false });
    });
    CATALOG.setOverrides(deptRows);
    writeCache('departments', deptRows);
    renderDepts();
    renderList();
    renderStores();
    send('set_department_order', { p_code: code, p_ids: ids }, 'Osastojärjestyksen tallennus epäonnistui.').catch(() => {});
  }

  function openDeptEditor(dept) {
    editingDept = { id: dept ? dept.id : null };
    els.deptEditorTitle.textContent = dept ? t('Muokkaa osastoa') : t('Uusi osasto');
    els.deptName.value = dept ? dept.name : '';
    els.deptEmoji.value = dept ? dept.emoji : '';
    updateEmojiPreview();
    els.deptEditor.hidden = false;
    els.deptNew.hidden = true;
    els.deptEditor.scrollIntoView({ behavior: 'smooth', block: 'center' });
    els.deptName.focus({ preventScroll: true });
  }

  function closeDeptEditor() {
    editingDept = null;
    assignAfterCreate = null;
    els.deptEditor.hidden = true;
    els.deptNew.hidden = false;
  }

  function firstEmoji(text) {
    text = String(text || '').trim();
    if (!text) return '';
    if (window.Intl && Intl.Segmenter) {
      const first = new Intl.Segmenter(I18N.lang, { granularity: 'grapheme' }).segment(text)[Symbol.iterator]().next();
      return first.done ? '' : first.value.segment;
    }
    return Array.from(text).slice(0, 2).join('');
  }

  function updateEmojiPreview() {
    els.deptEmojiPreview.textContent = firstEmoji(els.deptEmoji.value) || '🛒';
  }

  function saveDeptEditor(event) {
    event.preventDefault();
    if (!editingDept) return;
    const name = els.deptName.value.trim();
    const emoji = firstEmoji(els.deptEmoji.value) || '🛒';
    if (!name) return;
    const draft = editingDept;
    const itemToAssign = assignAfterCreate;
    send('save_department', { p_code: code, p_dept_id: draft.id, p_name: name, p_emoji: emoji },
      'Osaston tallennus epäonnistui.').then((id) => {
      const row = deptRows.find((r) => r.dept_id === id);
      if (row) { row.name = name; row.emoji = emoji; row.hidden = false; }
      else deptRows.push({ dept_id: id, name, emoji, sort: null, hidden: false });
      if (!draft.id) {
        // Uusi osasto ennen Muut-osastoa.
        const ids = CATALOG.departments.map((dept) => dept.id);
        const muut = ids.indexOf('muut');
        ids.splice(muut >= 0 ? muut : ids.length, 0, id);
        ids.forEach((deptId, i) => {
          const r = deptRows.find((x) => x.dept_id === deptId);
          if (r) r.sort = i + 1; else deptRows.push({ dept_id: deptId, name: null, emoji: null, sort: i + 1, hidden: false });
        });
        send('set_department_order', { p_code: code, p_ids: ids }, 'Osastojärjestyksen tallennus epäonnistui.').catch(() => {});
      }
      CATALOG.setOverrides(deptRows);
      writeCache('departments', deptRows);
      closeDeptEditor();
      renderAll();
      setStatus(t('{emoji} {name} tallennettu.', { emoji, name }));
      if (itemToAssign && items.indexOf(itemToAssign) >= 0) {
        setCategory(itemToAssign, id);
        showView('list');
      }
    }, () => {});
  }

  function removeDept(dept) {
    const count = items.filter((item) => deptOf(item).id === dept.id).length;
    const question = t('Poistetaanko osasto {emoji} {name}?', { emoji: dept.emoji, name: dept.name }) +
      (count ? ' ' + t('Sen {n} tuotetta siirtyvät Muut-osastoon.', { n: count }) : '');
    if (!window.confirm(question)) return;
    const row = deptRows.find((r) => r.dept_id === dept.id);
    if (row) row.hidden = true;
    else deptRows.push({ dept_id: dept.id, name: null, emoji: null, sort: null, hidden: true });
    CATALOG.setOverrides(deptRows);
    writeCache('departments', deptRows);
    items.forEach((item) => { if (item.category === dept.id) item.category = 'muut'; });
    products.forEach((product) => { if (product.category === dept.id) product.category = 'muut'; });
    stores.forEach((store) => { store.dept_order = (store.dept_order || []).filter((id) => id !== dept.id); });
    renderAll();
    send('remove_department', { p_code: code, p_dept_id: dept.id }, 'Osaston poisto epäonnistui.')
      .then(() => refresh(), () => {});
  }

  function renderEmojiPicker() {
    EMOJI_CHOICES.forEach((emoji) => {
      const choice = button('emoji-choice', null, t('Valitse {emoji}', { emoji }), () => {
        els.deptEmoji.value = emoji;
        updateEmojiPreview();
      });
      choice.appendChild(emojiSpan(emoji));
      els.deptEmojiPicker.appendChild(choice);
    });
  }

  // ---------- Näyttö: kaupat ----------

  function renderStores() {
    if (dragActive) return;
    els.stores.textContent = '';
    stores.forEach((store) => {
      const li = el('li');
      const label = el('span', 'row-label');
      label.appendChild(emojiSpan('🏪'));
      const text = el('span', 'name', store.name);
      text.appendChild(el('span', 'meta block',
        deptOrder(store.dept_order).slice(0, 9).map((id) => CATALOG.department(id).emoji).join(' ') + ' …'));
      label.appendChild(text);
      li.appendChild(label);
      li.appendChild(button('ghost small', t('Muokkaa'), t('Muokkaa kauppaa {name}', { name: store.name }), () => openStoreEditor(store)));
      li.appendChild(button('icon remove', '×', t('Poista kauppa {name}', { name: store.name }), () => removeStore(store)));
      els.stores.appendChild(li);
    });
    if (editingStore) renderStoreEditorDepts();
  }

  function openStoreEditor(store) {
    editingStore = { id: store ? store.id : null, order: deptOrder(store ? store.dept_order : null) };
    els.storeEditorTitle.textContent = store ? t('Muokkaa kauppaa') : t('Uusi kauppa');
    els.storeName.value = store ? store.name : '';
    els.storeEditor.hidden = false;
    els.storeNew.hidden = true;
    renderStoreEditorDepts();
    els.storeEditor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!store) els.storeName.focus({ preventScroll: true });
  }

  function closeStoreEditor() {
    editingStore = null;
    els.storeEditor.hidden = true;
    els.storeNew.hidden = false;
  }

  function renderStoreEditorDepts() {
    if (!editingStore) return;
    editingStore.order = deptOrder(editingStore.order);
    keepFocus(els.storeDepts, () => {
      els.storeDepts.textContent = '';
      const order = editingStore.order;
      order.forEach((id, index) => {
        els.storeDepts.appendChild(orderRow(CATALOG.department(id), index, order.length, moveStoreDept));
      });
    });
  }

  function moveStoreDept(from, to) {
    const order = editingStore && editingStore.order;
    if (!order || to < 0 || to >= order.length || from === to) return;
    order.splice(to, 0, order.splice(from, 1)[0]);
    renderStoreEditorDepts();
  }

  function saveStoreEditor(event) {
    event.preventDefault();
    const name = els.storeName.value.trim();
    if (!name || !editingStore) return;
    const draft = editingStore;
    send('save_store', { p_code: code, p_id: draft.id, p_name: name, p_dept_order: draft.order },
      'Kaupan tallennus epäonnistui.').then((id) => {
      const existing = stores.find((store) => store.id === id);
      if (existing) { existing.name = name; existing.dept_order = draft.order.slice(); }
      else stores.push({ id, name, dept_order: draft.order.slice() });
      writeCache('stores', stores);
      closeStoreEditor();
      chooseStore(id);
      renderStores();
      setStatus(t('🏪 {name} tallennettu.', { name }));
    }, () => {});
  }

  function removeStore(store) {
    if (!window.confirm(t('Poistetaanko kauppa {name}?', { name: store.name }))) return;
    stores = stores.filter((other) => other.id !== store.id);
    writeCache('stores', stores);
    if (editingStore && editingStore.id === store.id) closeStoreEditor();
    renderStoreSelect();
    renderStores();
    renderList();
    send('remove_store', { p_code: code, p_id: store.id }, 'Kaupan poisto epäonnistui.').catch(() => {});
  }

  // ---------- Raahaus ----------
  // Rivejä järjestetään vetämällä. Hiirellä veto alkaa, kun riviä vetää vähän;
  // kosketusnäytöllä pitkällä painalluksella (jotta sivua voi vierittää) tai heti
  // ⠿-kahvasta. Muut rivit liukuvat pois tieltä, ja pudotettu rivi liukuu paikalleen.

  function makeSortable(list, onMove) {
    let pressing = false;
    list.addEventListener('contextmenu', (event) => { if (pressing || dragActive) event.preventDefault(); });

    list.addEventListener('pointerdown', (event) => {
      if (event.button > 0 || dragActive || pressing) return;
      const row = event.target.closest('li');
      if (!row || row.parentNode !== list || event.target.closest('button, input, select, a')) return;

      const fromHandle = !!event.target.closest('.drag-handle');
      const touch = event.pointerType !== 'mouse';
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      let lastY = startY;
      let state = null;
      let timer = null;
      let scroller = null;
      pressing = true;

      if (fromHandle || !touch) event.preventDefault();
      if (touch && !fromHandle) {
        row.classList.add('pressing');
        timer = window.setTimeout(begin, LONG_PRESS_MS);
      } else if (fromHandle && touch) {
        begin();
      }

      function begin() {
        timer = null;
        row.classList.remove('pressing');
        const rows = Array.from(list.children);
        const scrollStart = window.scrollY;
        const rects = rows.map((r) => {
          const box = r.getBoundingClientRect();
          return { top: box.top + scrollStart, height: box.height };
        });
        const from = rows.indexOf(row);
        state = { rows, rects, from, to: from, height: rects[from].height, startDocY: startY + scrollStart };
        dragActive = true;
        list.classList.add('sorting');
        row.classList.add('dragging');
        if (navigator.vibrate) navigator.vibrate(15);
        scroller = window.setInterval(autoScroll, 16);
        update();
      }

      function update() {
        const { from, rects } = state;
        let delta = lastY + window.scrollY - state.startDocY;
        const first = rects[0];
        const last = rects[rects.length - 1];
        delta = Math.max(first.top - rects[from].top,
          Math.min(delta, last.top + last.height - rects[from].top - state.height));
        row.style.transform = 'translateY(' + delta + 'px) scale(1.02)';
        const center = rects[from].top + state.height / 2 + delta;
        let to = from;
        state.rows.forEach((other, i) => {
          if (i === from) return;
          const mid = rects[i].top + rects[i].height / 2;
          let shift = 0;
          if (i < from && center < mid) { shift = state.height; to = Math.min(to, i); }
          if (i > from && center > mid) { shift = -state.height; to = Math.max(to, i); }
          other.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
        });
        state.to = to;
      }

      // Vierittää sivua, kun rivi viedään ruudun ylä- tai alareunaan.
      function autoScroll() {
        const top = document.querySelector('.top').offsetHeight + 50;
        const bottom = window.innerHeight - 50;
        let step = 0;
        if (lastY < top) step = -Math.ceil((top - lastY) / 6);
        else if (lastY > bottom) step = Math.ceil((lastY - bottom) / 6);
        if (step) { window.scrollBy(0, step); update(); }
      }

      function move(e) {
        if (e.pointerId !== pointerId) return;
        lastY = e.clientY;
        if (state) { e.preventDefault(); update(); return; }
        const distance = Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY);
        if (timer) {
          if (distance > 10) finish(false);   // sormi liikkui ennen pitkää painallusta: vieritys
        } else if (distance > 4) {
          begin();
        }
      }

      function finish(drop) {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.clearTimeout(timer);
        window.clearInterval(scroller);
        row.classList.remove('pressing');
        pressing = false;
        if (!state) return;
        const { from, rects } = state;
        const to = drop ? state.to : from;
        let offset = 0;
        if (to < from) offset = rects[to].top - rects[from].top;
        if (to > from) offset = rects[to].top + rects[to].height - rects[from].top - state.height;
        row.style.transition = 'transform 140ms ease';
        row.style.transform = 'translateY(' + offset + 'px)';
        if (to === from) state.rows.forEach((other) => { if (other !== row) other.style.transform = ''; });
        const done = state;
        window.setTimeout(() => {
          done.rows.forEach((r) => { r.style.transform = ''; r.style.transition = ''; });
          row.classList.remove('dragging');
          list.classList.remove('sorting');
          dragActive = false;
          if (to !== from) onMove(from, to);
        }, 150);
      }

      function up(e) { if (e.pointerId === pointerId) finish(true); }
      function cancel(e) { if (e.pointerId === pointerId) finish(!!state); }

      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
    });
  }

  // Vedon aikana sivu ei saa vieriä kosketuksesta.
  document.addEventListener('touchmove', (event) => { if (dragActive) event.preventDefault(); }, { passive: false });

  // ---------- Jakaminen ----------

  function openShare() {
    els.shareLink.value = shareUrl();
    els.joinInput.value = '';
    els.shareCopy.textContent = t('Kopioi linkki');
    els.shareNative.hidden = typeof navigator.share !== 'function';
    els.shareDialog.showModal();
  }

  function copyLink() {
    const done = () => { els.shareCopy.textContent = t('Kopioitu ✓'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareUrl()).then(done, () => { els.shareLink.select(); });
    } else {
      els.shareLink.select();
      try { if (document.execCommand('copy')) done(); } catch (e) { /* valittu teksti jää näkyviin */ }
    }
  }

  function nativeShare() {
    navigator.share({ title: t('Kauppalista'), text: t('Meidän yhteinen kauppalista'), url: shareUrl() }).catch(() => {});
  }

  function joinList() {
    const next = codeFrom(els.joinInput.value);
    if (!next) {
      els.joinInput.setCustomValidity(t('Linkistä ei löytynyt listan koodia.'));
      els.joinInput.reportValidity();
      return;
    }
    els.shareDialog.close();
    if (next !== code) useCode(next);
    showView('list');
  }

  // ---------- Tapahtumat ----------

  els.addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    addItem(els.input.value);
    els.input.value = '';
    els.input.focus();
  });
  els.tabs.forEach((tab) => tab.addEventListener('click', () => showView(tab.dataset.view)));
  els.frequentFilter.addEventListener('input', renderFrequent);
  els.storeSelect.addEventListener('change', () => chooseStore(els.storeSelect.value));
  els.storeHint.addEventListener('click', () => { showView('stores'); openStoreEditor(null); });
  els.clearDone.addEventListener('click', finishTrip);

  els.deptNew.addEventListener('click', () => openDeptEditor(null));
  els.deptCancel.addEventListener('click', closeDeptEditor);
  els.deptEditor.addEventListener('submit', saveDeptEditor);
  els.deptEmoji.addEventListener('input', updateEmojiPreview);
  els.storeNew.addEventListener('click', () => openStoreEditor(null));
  els.storeCancel.addEventListener('click', closeStoreEditor);
  els.storeEditor.addEventListener('submit', saveStoreEditor);
  makeSortable(els.depts, moveDefaultDept);
  makeSortable(els.storeDepts, moveStoreDept);

  els.deptDialog.addEventListener('close', () => {
    const chosen = els.deptDialog.returnValue;
    const item = deptDialogItem;
    deptDialogItem = null;
    if (!item || !chosen) return;
    if (chosen === 'new') {
      showView('depts');
      openDeptEditor(null);
      assignAfterCreate = item;
    } else if (chosen !== deptOf(item).id || !item.category) {
      setCategory(item, chosen);
    }
  });

  els.shareOpen.addEventListener('click', openShare);
  els.shareCopy.addEventListener('click', copyLink);
  els.shareNative.addEventListener('click', nativeShare);
  els.joinButton.addEventListener('click', joinList);
  els.joinInput.addEventListener('input', () => els.joinInput.setCustomValidity(''));

  // Kielen vaihto: nappi näyttää toisen kielen.
  if (I18N.lang === 'en') {
    els.langToggle.textContent = 'FI';
    els.langToggle.setAttribute('lang', 'fi');
    els.langToggle.setAttribute('aria-label', 'Suomeksi');
  }
  els.langToggle.title = els.langToggle.getAttribute('aria-label');
  els.langToggle.addEventListener('click', () => I18N.setLang(I18N.lang === 'en' ? 'fi' : 'en'));

  // Yläpalkin korkeus tarttuvaa sivupaneelia varten.
  function measureHeader() {
    document.documentElement.style.setProperty('--header-h', document.querySelector('.top').offsetHeight + 'px');
  }
  measureHeader();
  window.addEventListener('resize', measureHeader);

  window.addEventListener('hashchange', () => {
    const next = codeFrom(window.location.hash);
    if (next && next !== code) useCode(next);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshAll(); });
  window.addEventListener('online', refreshAll);

  renderEmojiPicker();

  if (!CONFIG || !CONFIG.url || !CONFIG.key) {
    setStatus(t('Tietokannan asetukset puuttuvat (config.js).'), true);
    return;
  }

  useCode(codeFrom(window.location.hash) || codeFrom(storageGet('code') || '') || newCode());
  window.setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
  window.setInterval(() => { if (document.visibilityState === 'visible') refreshMeta(); }, META_POLL_MS);

  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

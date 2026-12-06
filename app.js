// Kauppalista: perheen yhteinen kauppalista.
// Tiedot ovat Supabasessa, ja niihin pääsee vain tietokannan funktioiden kautta
// listakoodilla, jonka vain perhe tietää.
(function () {
  'use strict';

  var CONFIG = window.KAUPPALISTA;
  var CATALOG = window.KAUPPALISTA_CATALOG;
  var STORAGE_CODE = 'kauppalista.code';
  var STORAGE_PREFIX = 'kauppalista.';
  var MIN_CODE_LENGTH = 16;
  var POLL_MS = 5000;
  var META_POLL_MS = 30000;
  var FREQUENT_COUNT = 12;   // puhelimessa näytetään näin monta, ellei haeta
  var FREQUENT_MAX = 100;

  function $(id) { return document.getElementById(id); }

  var els = {
    status: $('status'),
    tabs: Array.prototype.slice.call(document.querySelectorAll('.tab')),
    views: { list: $('view-list'), history: $('view-history'), stores: $('view-stores') },
    form: $('add-form'),
    input: $('new-item'),
    productNames: $('product-names'),
    storeBar: $('store-bar'),
    storeSelect: $('store-select'),
    storeHint: $('store-hint'),
    frequent: $('frequent'),
    frequentChips: $('frequent-chips'),
    frequentFilter: $('frequent-filter'),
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
    shareNative: $('share-native'),
    shareCopy: $('share-copy'),
    joinInput: $('join-input'),
    joinButton: $('join-button'),
  };

  var code = null;
  var items = [];
  var products = [];
  var trips = [];
  var stores = [];
  var loaded = false;
  var pending = 0;              // listan muutoksia matkalla palvelimelle
  var queue = Promise.resolve(); // muutokset lähetetään järjestyksessä
  var loadSeq = 0;              // vanhentuneiden latausten tunnistamiseen
  var metaSeq = 0;
  var activeStoreId = '';
  var deptItemId = null;        // tuote, jonka osastoa ollaan vaihtamassa
  var editing = null;           // { id, order } kun kauppaa muokataan
  var openTrips = {};           // historiasta auki olevat reissut

  // ---------- Tallennus (localStorage voi puuttua tai heittää virheen) ----------

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* ei haittaa */ }
  }

  function cacheKey(name) { return STORAGE_PREFIX + name + '.' + code; }

  function readCache(name) {
    var raw = storageGet(cacheKey(name));
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function writeCache(name, value) { storageSet(cacheKey(name), JSON.stringify(value)); }

  // ---------- Listakoodi ----------

  function randomCode() {
    var alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += alphabet[bytes[i] % alphabet.length];
    return out;
  }

  function isValidCode(value) {
    return typeof value === 'string' && value.length >= MIN_CODE_LENGTH && /^[A-Za-z0-9_-]+$/.test(value);
  }

  function codeFromHash() {
    var match = /(?:^#|&)lista=([^&]+)/.exec(window.location.hash);
    if (!match) return null;
    var value = decodeURIComponent(match[1]);
    return isValidCode(value) ? value : null;
  }

  // Hyväksyy koko linkin, pelkän #lista=-osan tai pelkän koodin.
  function codeFromText(text) {
    text = (text || '').trim();
    var match = /lista=([A-Za-z0-9_-]+)/.exec(text);
    var value = match ? match[1] : text;
    return isValidCode(value) ? value : null;
  }

  function shareUrl() {
    return window.location.href.split('#')[0] + '#lista=' + code;
  }

  function useCode(newCode) {
    if (newCode === code) return;
    code = newCode;
    storageSet(STORAGE_CODE, code);
    if (codeFromHash() !== code) window.history.replaceState(null, '', '#lista=' + code);

    var cachedItems = readCache('items');
    items = Array.isArray(cachedItems) ? cachedItems : [];
    loaded = Array.isArray(cachedItems);
    products = readCache('products') || [];
    trips = readCache('trips') || [];
    stores = readCache('stores') || [];
    activeStoreId = storageGet(cacheKey('store')) || '';
    editing = null;
    els.storeEditor.hidden = true;
    renderAll();
    refresh();
    refreshMeta();
  }

  function pickInitialCode() {
    var saved = storageGet(STORAGE_CODE);
    return codeFromHash() || (isValidCode(saved) ? saved : null) || randomCode();
  }

  // ---------- Tietokanta ----------

  function rpc(name, params) {
    var headers = { 'apikey': CONFIG.key, 'Content-Type': 'application/json' };
    if (CONFIG.key.indexOf('eyJ') === 0) headers['Authorization'] = 'Bearer ' + CONFIG.key;
    return fetch(CONFIG.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(params),
    }).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = text; }
        }
        if (!response.ok) {
          throw new Error(data && data.message ? data.message : 'Palvelin vastasi ' + response.status);
        }
        return data;
      });
    });
  }

  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  function refresh() {
    if (!code || pending > 0) return Promise.resolve();
    var seq = ++loadSeq;
    var forCode = code;
    return rpc('get_items', { p_code: forCode })
      .then(function (rows) {
        if (seq !== loadSeq || forCode !== code || pending > 0) return;
        var fresh = Array.isArray(rows) ? rows : [];
        var changed = !loaded || !same(fresh, items);
        items = fresh;
        loaded = true;
        clearErrorStatus();
        if (changed) {
          writeCache('items', items);
          renderList();
        }
      })
      .catch(function (error) {
        if (seq !== loadSeq) return;
        showError(error, loaded ? 'Näytetään viimeksi haettu lista.' : 'Listan haku epäonnistui.');
      });
  }

  // Muistetut tuotteet, historia ja kaupat.
  function refreshMeta() {
    if (!code) return Promise.resolve();
    var seq = ++metaSeq;
    var forCode = code;
    return Promise.all([
      rpc('get_products', { p_code: forCode }),
      rpc('get_trips', { p_code: forCode }),
      rpc('get_stores', { p_code: forCode }),
    ]).then(function (results) {
      if (seq !== metaSeq || forCode !== code) return;
      var p = results[0] || [], t = results[1] || [], s = results[2] || [];
      var listChanged = false;
      if (!same(p, products)) { products = p; writeCache('products', p); listChanged = true; renderHistory(); }
      if (!same(t, trips)) { trips = t; writeCache('trips', t); renderHistory(); }
      if (!same(s, stores)) { stores = s; writeCache('stores', s); listChanged = true; renderStores(); }
      if (listChanged) renderList();
    }).catch(function () { /* lista näyttää virheen; nämä yritetään myöhemmin uudelleen */ });
  }

  // Lähettää muutoksen jonossa, jotta muutokset tallentuvat siinä järjestyksessä kuin ne tehtiin.
  function enqueue(request) {
    var sent = queue.then(request);
    queue = sent.catch(function () {});
    return sent;
  }

  // Listan muutos: näytetään heti, lähetetään taustalla. Virheessä haetaan oikea tila.
  function mutate(apply, request, failText) {
    apply();
    writeCache('items', items);
    renderList();
    pending++;
    loadSeq++;
    return enqueue(request)
      .then(function (result) { clearErrorStatus(); return result; })
      .catch(function (error) { showError(error, failText); throw error; })
      .finally(function () {
        pending--;
        if (pending === 0) refresh();
      });
  }

  // Muu muutos (historia, kaupat, muistetut): lähetetään ja haetaan sitten uusi tila.
  function send(name, params, failText) {
    return enqueue(function () { return rpc(name, params); })
      .then(function (result) { clearErrorStatus(); return result; })
      .catch(function (error) { showError(error, failText); throw error; })
      .finally(function () { refreshMeta(); });
  }

  // ---------- Tuotteet ja osastot ----------

  function nameKey(name) { return String(name || '').trim().toLowerCase(); }

  function rememberedProduct(name) {
    var key = nameKey(name);
    for (var i = 0; i < products.length; i++) {
      if (nameKey(products[i].name) === key) return products[i];
    }
    return null;
  }

  function categoryFor(name) {
    var remembered = rememberedProduct(name);
    if (remembered) return remembered.category;
    var guessed = CATALOG.guess(name);
    return guessed ? guessed.dept : 'muut';
  }

  function emojiFor(name, category) {
    var guessed = CATALOG.guess(name);
    return guessed ? guessed.emoji : CATALOG.department(category).emoji;
  }

  function activeStore() {
    for (var i = 0; i < stores.length; i++) {
      if (stores[i].id === activeStoreId) return stores[i];
    }
    return null;
  }

  // Osastojen järjestys valitussa kaupassa. Puuttuvat osastot tulevat loppuun.
  function deptOrder(order) {
    var known = CATALOG.departments.map(function (d) { return d.id; });
    var result = [];
    (order || []).forEach(function (id) {
      if (known.indexOf(id) >= 0 && result.indexOf(id) < 0) result.push(id);
    });
    known.forEach(function (id) { if (result.indexOf(id) < 0) result.push(id); });
    return result;
  }

  function currentOrder() {
    var store = activeStore();
    return deptOrder(store ? store.dept_order : null);
  }

  // ---------- Listan toiminnot ----------

  function addItem(name, category) {
    var key = nameKey(name);
    var existing = items.filter(function (item) { return nameKey(item.name) === key; })[0];
    if (existing && !existing.done) {
      setStatus(emojiFor(existing.name, existing.category) + ' ' + existing.name + ' on jo listalla.');
      return;
    }
    if (existing && existing.done) {
      setDone(existing.id, false);
      return;
    }

    var tempId = 'tmp-' + Math.random().toString(36).slice(2);
    var forCode = code;
    var dept = category || categoryFor(name);
    mutate(
      function () {
        items.push({ id: tempId, name: name, done: false, category: dept, created_at: new Date().toISOString() });
      },
      function () {
        return rpc('add_item', { p_code: forCode, p_name: name, p_category: dept }).then(function (newId) {
          items.forEach(function (item) { if (item.id === tempId) item.id = newId; });
          writeCache('items', items);
        });
      },
      'Tuotteen lisäys epäonnistui.'
    ).catch(function () {
      items = items.filter(function (item) { return item.id !== tempId; });
      renderList();
      if (!els.input.value) els.input.value = name;
    });
  }

  function setDone(id, done) {
    var forCode = code;
    mutate(
      function () { items.forEach(function (item) { if (item.id === id) item.done = done; }); },
      function () { return rpc('set_done', { p_code: forCode, p_id: id, p_done: done }); },
      'Muutoksen tallennus epäonnistui.'
    ).catch(function () {});
  }

  function removeItem(id) {
    var forCode = code;
    mutate(
      function () { items = items.filter(function (item) { return item.id !== id; }); },
      function () { return rpc('remove_item', { p_code: forCode, p_id: id }); },
      'Tuotteen poisto epäonnistui.'
    ).catch(function () {});
  }

  function setCategory(id, category) {
    var forCode = code;
    var target = items.filter(function (item) { return item.id === id; })[0];
    if (!target || target.category === category) return;
    mutate(
      function () {
        target.category = category;
        var remembered = rememberedProduct(target.name);
        if (remembered) remembered.category = category;
        else products.push({ name: target.name, category: category, times_bought: 0, last_bought: null });
      },
      function () { return rpc('set_category', { p_code: forCode, p_id: id, p_category: category }); },
      'Osaston vaihto epäonnistui.'
    ).then(function () { refreshMeta(); }, function () {});
  }

  function finishTrip() {
    var count = items.filter(function (item) { return item.done; }).length;
    if (!count) return;
    if (!window.confirm('Tallennetaanko ' + count + ' ostettua tuotetta historiaan ja poistetaan ne listalta?')) return;
    var forCode = code;
    mutate(
      function () { items = items.filter(function (item) { return !item.done; }); },
      function () { return rpc('clear_done', { p_code: forCode }); },
      'Kauppareissun tallennus epäonnistui.'
    ).then(function () {
      setStatus('🎉 Kauppareissu tallennettu historiaan.');
      refreshMeta();
    }, function () {});
  }

  // ---------- Historian ja kauppojen toiminnot ----------

  function readdTrip(trip) {
    send('readd_trip', { p_code: code, p_id: trip.id }, 'Tuotteiden lisäys listalle epäonnistui.')
      .then(function (added) {
        setStatus(added ? '📝 Lisättiin ' + added + ' tuotetta listalle.' : 'Tuotteet olivat jo listalla.');
        refresh();
        showView('list');
      }, function () {});
  }

  function removeTrip(trip) {
    if (!window.confirm('Poistetaanko tämä kauppareissu historiasta?')) return;
    trips = trips.filter(function (t) { return t.id !== trip.id; });
    renderHistory();
    send('remove_trip', { p_code: code, p_id: trip.id }, 'Reissun poisto epäonnistui.').catch(function () {});
  }

  function forgetProduct(product) {
    products = products.filter(function (p) { return p !== product; });
    renderHistory();
    renderList();
    send('forget_product', { p_code: code, p_name: product.name }, 'Tuotteen poisto muistista epäonnistui.').catch(function () {});
  }

  function removeStore(store) {
    if (!window.confirm('Poistetaanko kauppa ' + store.name + '?')) return;
    stores = stores.filter(function (s) { return s.id !== store.id; });
    if (activeStoreId === store.id) chooseStore('');
    renderStores();
    renderList();
    send('remove_store', { p_code: code, p_id: store.id }, 'Kaupan poisto epäonnistui.').catch(function () {});
  }

  function chooseStore(id) {
    activeStoreId = id || '';
    storageSet(cacheKey('store'), activeStoreId);
  }

  // ---------- Näyttö: yleiset ----------

  var statusTimer = null;
  function setStatus(text, isError) {
    els.status.textContent = text;
    els.status.classList.toggle('error', !!isError);
    window.clearTimeout(statusTimer);
    // Ilmoitukset häviävät hetken päästä; virheet jäävät näkyviin kunnes yhteys palaa.
    if (text && !isError) statusTimer = window.setTimeout(function () { setStatus(''); }, 4000);
  }

  function clearErrorStatus() {
    if (els.status.classList.contains('error')) setStatus('');
  }

  function showError(error, text) {
    var offline = !navigator.onLine || (error && error.name === 'TypeError');
    setStatus(offline ? '📡 Ei verkkoyhteyttä. ' + text : text, true);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(className, text, label, onClick) {
    var node = el('button', className, text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    node.addEventListener('click', onClick);
    return node;
  }

  function byCreated(a, b) { return String(a.created_at).localeCompare(String(b.created_at)); }

  function formatDate(value) {
    var date = new Date(value);
    if (isNaN(date)) return '';
    return date.toLocaleString('fi-FI', {
      weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }

  function showView(name) {
    Object.keys(els.views).forEach(function (key) { els.views[key].hidden = key !== name; });
    els.tabs.forEach(function (tab) {
      if (tab.getAttribute('data-view') === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    if (name !== 'list') refreshMeta();
    window.scrollTo(0, 0);
  }

  function renderAll() {
    renderList();
    renderHistory();
    renderStores();
  }

  // ---------- Näyttö: lista ----------

  function itemRow(item) {
    var li = el('li');
    var isTemp = String(item.id).indexOf('tmp-') === 0;

    var label = el('label');
    var box = el('input');
    box.type = 'checkbox';
    box.checked = !!item.done;
    box.disabled = isTemp;
    box.addEventListener('change', function () { setDone(item.id, box.checked); });
    label.appendChild(box);
    label.appendChild(el('span', 'emoji', emojiFor(item.name, item.category)));
    label.appendChild(el('span', 'name', item.name));
    li.appendChild(label);

    if (!item.done) {
      var dept = CATALOG.department(item.category);
      var move = button('icon', '⋮', 'Vaihda osasto: ' + item.name + ' (nyt ' + dept.name + ')', function () { openDeptDialog(item); });
      move.title = 'Vaihda osasto';
      move.disabled = isTemp;
      li.appendChild(move);
    }

    var remove = button('icon remove', '×', 'Poista ' + item.name, function () { removeItem(item.id); });
    remove.disabled = isTemp;
    li.appendChild(remove);
    return li;
  }

  function renderList() {
    var todo = items.filter(function (item) { return !item.done; });
    var done = items.filter(function (item) { return item.done; }).sort(byCreated);

    // Ostettavat osastoittain valitun kaupan järjestyksessä.
    els.todoGroups.textContent = '';
    currentOrder().forEach(function (deptId) {
      var inDept = todo.filter(function (item) { return CATALOG.department(item.category).id === deptId; }).sort(byCreated);
      if (!inDept.length) return;
      var dept = CATALOG.department(deptId);
      var group = el('section', 'group');
      var title = el('h3', 'group-title');
      title.appendChild(el('span', 'emoji', dept.emoji));
      title.appendChild(document.createTextNode(' ' + dept.name + ' '));
      title.appendChild(el('span', 'count', '(' + inDept.length + ')'));
      group.appendChild(title);
      var list = el('ul', 'items');
      inDept.forEach(function (item) { list.appendChild(itemRow(item)); });
      group.appendChild(list);
      els.todoGroups.appendChild(group);
    });

    els.doneList.textContent = '';
    done.forEach(function (item) { els.doneList.appendChild(itemRow(item)); });

    els.todoCount.textContent = todo.length ? '(' + todo.length + ')' : '';
    els.doneCount.textContent = done.length ? '(' + done.length + ')' : '';
    els.empty.hidden = !loaded || todo.length > 0;
    els.doneSection.hidden = done.length === 0;

    renderStoreSelect();
    renderFrequent();
    renderProductNames();
  }

  function renderStoreSelect() {
    els.storeBar.hidden = stores.length === 0;
    els.storeHint.hidden = stores.length > 0;
    if (activeStoreId && !activeStore()) activeStoreId = '';
    els.storeSelect.textContent = '';
    var none = el('option', null, 'Oletusjärjestys');
    none.value = '';
    els.storeSelect.appendChild(none);
    stores.forEach(function (store) {
      var option = el('option', null, store.name);
      option.value = store.id;
      els.storeSelect.appendChild(option);
    });
    els.storeSelect.value = activeStoreId;
  }

  // Aiemmin ostetut: leveällä näytöllä listan oikealla puolella, puhelimessa listan yläpuolella.
  function renderFrequent() {
    var onList = {};
    items.forEach(function (item) { if (!item.done) onList[nameKey(item.name)] = true; });
    var bought = products.filter(function (p) { return p.times_bought > 0 && !onList[nameKey(p.name)]; });
    var filter = nameKey(els.frequentFilter.value);
    var shown = bought
      .filter(function (p) { return !filter || nameKey(p.name).indexOf(filter) >= 0; })
      .slice(0, FREQUENT_MAX);

    els.frequent.hidden = bought.length === 0 && !filter;
    els.frequentFilter.hidden = bought.length <= FREQUENT_COUNT && !filter;
    els.frequent.classList.toggle('filtering', !!filter);
    els.frequentNone.hidden = shown.length > 0 || !filter;

    // Fokus säilyy samassa kohdassa, kun napautettu tuote poistuu listasta.
    var focusIndex = -1;
    var chips = els.frequentChips.children;
    for (var i = 0; i < chips.length; i++) if (chips[i] === document.activeElement) focusIndex = i;

    els.frequentChips.textContent = '';
    shown.forEach(function (product, index) {
      var chip = button('chip' + (index >= FREQUENT_COUNT ? ' more' : ''), null,
        'Lisää ' + product.name + ' listalle (ostettu ' + product.times_bought + ' kertaa)',
        function () { addItem(product.name, product.category); });
      chip.appendChild(el('span', 'emoji', emojiFor(product.name, product.category)));
      chip.appendChild(el('span', 'chip-name', product.name));
      chip.appendChild(el('span', 'chip-meta', product.times_bought + '×'));
      chip.appendChild(el('span', 'chip-add', '+'));
      els.frequentChips.appendChild(chip);
    });

    if (focusIndex >= 0 && els.frequentChips.children.length) {
      var next = els.frequentChips.children[Math.min(focusIndex, els.frequentChips.children.length - 1)];
      if (next) next.focus({ preventScroll: true });
    }
  }

  function renderProductNames() {
    els.productNames.textContent = '';
    products.forEach(function (product) {
      var option = el('option');
      option.value = product.name;
      els.productNames.appendChild(option);
    });
  }

  function openDeptDialog(item) {
    deptItemId = item.id;
    els.deptTitle.textContent = emojiFor(item.name, item.category) + ' ' + item.name;
    els.deptOptions.textContent = '';
    CATALOG.departments.forEach(function (dept) {
      var option = el('button', 'dept-option' + (dept.id === item.category ? ' current' : ''));
      option.value = dept.id;
      option.appendChild(el('span', 'emoji', dept.emoji));
      option.appendChild(document.createTextNode(' ' + dept.name));
      if (dept.id === item.category) option.setAttribute('aria-current', 'true');
      els.deptOptions.appendChild(option);
    });
    els.deptDialog.returnValue = '';
    els.deptDialog.showModal();
  }

  // ---------- Näyttö: historia ----------

  function renderHistory() {
    els.trips.textContent = '';
    els.tripsEmpty.hidden = trips.length > 0;
    trips.forEach(function (trip) {
      var tripItems = Array.isArray(trip.items) ? trip.items : [];
      var details = el('details', 'box trip');
      details.open = !!openTrips[trip.id];
      details.addEventListener('toggle', function () { openTrips[trip.id] = details.open; });

      var summary = el('summary');
      summary.appendChild(el('span', 'trip-date', '🧾 ' + formatDate(trip.finished_at)));
      summary.appendChild(el('span', 'count', ' · ' + tripItems.length + (tripItems.length === 1 ? ' tuote' : ' tuotetta')));
      var preview = el('span', 'trip-preview', tripItems.slice(0, 12).map(function (it) { return emojiFor(it.name, it.category); }).join(''));
      preview.setAttribute('aria-hidden', 'true');
      summary.appendChild(preview);
      details.appendChild(summary);

      var chips = el('div', 'chips');
      deptOrder(null).forEach(function (deptId) {
        tripItems.forEach(function (it) {
          if (CATALOG.department(it.category).id !== deptId) return;
          var chip = el('span', 'chip static');
          chip.appendChild(el('span', 'emoji', emojiFor(it.name, it.category)));
          chip.appendChild(document.createTextNode(' ' + it.name));
          chips.appendChild(chip);
        });
      });
      details.appendChild(chips);

      var actions = el('div', 'dialog-actions');
      actions.appendChild(button('primary', '📝 Lisää listalle uudelleen', null, function () { readdTrip(trip); }));
      actions.appendChild(button('ghost danger', 'Poista reissu', null, function () { removeTrip(trip); }));
      details.appendChild(actions);
      els.trips.appendChild(details);
    });

    var remembered = products.slice().sort(function (a, b) {
      return (b.times_bought - a.times_bought) || a.name.localeCompare(b.name, 'fi');
    });
    els.productsCount.textContent = remembered.length ? '(' + remembered.length + ')' : '';
    els.products.textContent = '';
    remembered.forEach(function (product) {
      var li = el('li');
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'emoji', emojiFor(product.name, product.category)));
      label.appendChild(el('span', 'name', product.name));
      label.appendChild(el('span', 'meta', product.times_bought ? product.times_bought + '× ostettu' : 'ei vielä ostettu'));
      li.appendChild(label);
      li.appendChild(button('icon remove', '×', 'Poista ' + product.name + ' muistista', function () { forgetProduct(product); }));
      els.products.appendChild(li);
    });
  }

  // ---------- Näyttö: kaupat ----------

  function renderStores() {
    els.stores.textContent = '';
    stores.forEach(function (store) {
      var li = el('li');
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'emoji', '🏪'));
      var text = el('span', 'name');
      text.appendChild(document.createTextNode(store.name));
      text.appendChild(el('span', 'meta block', deptOrder(store.dept_order).slice(0, 8).map(function (id) {
        return CATALOG.department(id).emoji;
      }).join(' ')));
      label.appendChild(text);
      li.appendChild(label);
      li.appendChild(button('ghost small', 'Muokkaa', 'Muokkaa kauppaa ' + store.name, function () { openEditor(store); }));
      li.appendChild(button('icon remove', '×', 'Poista kauppa ' + store.name, function () { removeStore(store); }));
      els.stores.appendChild(li);
    });
    els.stores.hidden = stores.length === 0;
  }

  function openEditor(store) {
    editing = { id: store ? store.id : null, order: deptOrder(store ? store.dept_order : null) };
    els.storeEditorTitle.textContent = store ? 'Muokkaa kauppaa' : 'Uusi kauppa';
    els.storeName.value = store ? store.name : '';
    els.storeEditor.hidden = false;
    els.storeNew.hidden = true;
    renderEditorDepts();
    els.storeEditor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    els.storeName.focus({ preventScroll: true });
  }

  function closeEditor() {
    editing = null;
    els.storeEditor.hidden = true;
    els.storeNew.hidden = false;
  }

  function moveDept(index, delta, focusClass) {
    var target = index + delta;
    if (target < 0 || target >= editing.order.length) return;
    var moved = editing.order.splice(index, 1)[0];
    editing.order.splice(target, 0, moved);
    renderEditorDepts();
    // Pidä fokus samassa osastossa, jotta järjestäminen onnistuu myös näppäimistöllä.
    var row = els.storeDepts.children[target];
    var again = row && (row.querySelector('.' + focusClass + ':not(:disabled)') || row.querySelector('button:not(:disabled)'));
    if (again) again.focus();
  }

  function renderEditorDepts() {
    els.storeDepts.textContent = '';
    editing.order.forEach(function (id, index) {
      var dept = CATALOG.department(id);
      var li = el('li');
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'position', String(index + 1)));
      label.appendChild(el('span', 'emoji', dept.emoji));
      label.appendChild(el('span', 'name', dept.name));
      li.appendChild(label);
      var up = button('icon up', '↑', 'Siirrä ylemmäs: ' + dept.name, function () { moveDept(index, -1, 'up'); });
      up.disabled = index === 0;
      var down = button('icon down', '↓', 'Siirrä alemmas: ' + dept.name, function () { moveDept(index, 1, 'down'); });
      down.disabled = index === editing.order.length - 1;
      li.appendChild(up);
      li.appendChild(down);
      els.storeDepts.appendChild(li);
    });
  }

  function saveEditor(event) {
    event.preventDefault();
    var name = els.storeName.value.trim();
    if (!name || !editing) return;
    var draft = editing;
    send('save_store', { p_code: code, p_id: draft.id, p_name: name, p_dept_order: draft.order }, 'Kaupan tallennus epäonnistui.')
      .then(function (id) {
        if (!draft.id && id) {
          chooseStore(id);
          stores.push({ id: id, name: name, dept_order: draft.order });
        } else {
          stores.forEach(function (s) { if (s.id === draft.id) { s.name = name; s.dept_order = draft.order; } });
        }
        closeEditor();
        renderStores();
        renderList();
        setStatus('🏪 ' + name + ' tallennettu.');
      }, function () {});
  }

  // ---------- Jakaminen ----------

  function openShare() {
    els.shareLink.value = shareUrl();
    els.joinInput.value = '';
    els.shareCopy.textContent = 'Kopioi linkki';
    els.shareNative.hidden = typeof navigator.share !== 'function';
    if (typeof els.shareDialog.showModal === 'function') els.shareDialog.showModal();
    else window.prompt('Listan linkki:', shareUrl());
  }

  function copyLink() {
    var url = shareUrl();
    function done() { els.shareCopy.textContent = 'Kopioitu ✓'; }
    function fallback() {
      els.shareLink.focus();
      els.shareLink.select();
      try { if (document.execCommand('copy')) done(); } catch (e) { /* valittu teksti jää näkyviin */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, fallback);
    else fallback();
  }

  function nativeShare() {
    navigator.share({ title: 'Kauppalista', text: 'Meidän yhteinen kauppalista', url: shareUrl() }).catch(function () {});
  }

  function joinList() {
    var newCode = codeFromText(els.joinInput.value);
    if (!newCode) {
      els.joinInput.setCustomValidity('Linkistä ei löytynyt listan koodia.');
      els.joinInput.reportValidity();
      return;
    }
    els.joinInput.setCustomValidity('');
    els.shareDialog.close();
    useCode(newCode);
  }

  // ---------- Käynnistys ----------

  els.form.addEventListener('submit', function (event) {
    event.preventDefault();
    var name = els.input.value.trim().slice(0, 200);
    if (!name) return;
    els.input.value = '';
    els.input.focus();
    addItem(name);
  });

  els.tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { showView(tab.getAttribute('data-view')); });
  });

  els.frequentFilter.addEventListener('input', renderFrequent);

  // Yläpalkin korkeus, jotta oikean reunan paneeli pysyy näkyvissä sen alla.
  function measureHeader() {
    document.documentElement.style.setProperty('--header-h', document.querySelector('.top').offsetHeight + 'px');
  }
  window.addEventListener('resize', measureHeader);
  measureHeader();

  els.storeSelect.addEventListener('change', function () {
    chooseStore(els.storeSelect.value);
    renderList();
  });
  els.storeHint.addEventListener('click', function () {
    showView('stores');
    if (!stores.length) openEditor(null);
  });

  els.clearDone.addEventListener('click', finishTrip);
  els.storeNew.addEventListener('click', function () { openEditor(null); });
  els.storeCancel.addEventListener('click', closeEditor);
  els.storeEditor.addEventListener('submit', saveEditor);

  els.deptDialog.addEventListener('close', function () {
    var chosen = els.deptDialog.returnValue;
    if (deptItemId && chosen && chosen !== 'close') setCategory(deptItemId, chosen);
    deptItemId = null;
  });

  els.shareOpen.addEventListener('click', openShare);
  els.shareCopy.addEventListener('click', copyLink);
  els.shareNative.addEventListener('click', nativeShare);
  els.joinButton.addEventListener('click', joinList);
  els.joinInput.addEventListener('input', function () { els.joinInput.setCustomValidity(''); });

  window.addEventListener('hashchange', function () {
    var fromHash = codeFromHash();
    if (fromHash) useCode(fromHash);
  });

  function refreshAll() {
    refresh();
    refreshMeta();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') refreshAll();
  });
  window.addEventListener('online', refreshAll);
  window.addEventListener('focus', refresh);

  if (!CONFIG || !CONFIG.url || !CONFIG.key) {
    setStatus('Tietokannan asetukset puuttuvat (config.js).', true);
    return;
  }

  useCode(pickInitialCode());
  window.setInterval(function () { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
  window.setInterval(function () { if (document.visibilityState === 'visible') refreshMeta(); }, META_POLL_MS);

  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();

// Kauppalista: perheen yhteinen kauppalista.
// Tiedot ovat Supabasessa, ja niihin pääsee vain tietokannan funktioiden kautta
// listakoodilla, jonka vain perhe tietää.
(function () {
  'use strict';

  var CONFIG = window.KAUPPALISTA;
  var CATALOG = window.KAUPPALISTA_CATALOG;
  var I18N = window.I18N;
  var t = I18N.t;
  I18N.apply();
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
    views: { list: $('view-list'), history: $('view-history'), depts: $('view-depts'), stores: $('view-stores') },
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
    depts: $('depts'),
    ownDeptsBox: $('own-depts-box'),
    ownDepts: $('own-depts'),
    storeDeptName: $('store-dept-name'),
    storeDeptEmoji: $('store-dept-emoji'),
    storeDeptAdd: $('store-dept-add'),
    deptNew: $('dept-new'),
    deptEditor: $('dept-editor'),
    deptEditorTitle: $('dept-editor-title'),
    deptName: $('dept-name'),
    deptEmoji: $('dept-emoji'),
    deptEmojiPreview: $('dept-emoji-preview'),
    deptEmojiPicker: $('dept-emoji-picker'),
    deptCancel: $('dept-cancel'),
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
  var deptRows = [];            // listan omat osastomuutokset tietokannasta
  var deptEditing = null;       // { id } kun osastoa muokataan
  var assignAfterCreate = null; // tuote, joka siirretään juuri luotuun osastoon
  var renamingTrip = null;      // historian reissu, jonka nimeä muokataan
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
    deptRows = readCache('departments') || [];
    CATALOG.setOverrides(deptRows);
    deptEditing = null;
    els.deptEditor.hidden = true;
    els.deptNew.hidden = false;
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
          throw new Error(data && data.message ? data.message : t('Palvelin vastasi {status}', { status: response.status }));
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
      rpc('get_departments', { p_code: forCode }),
    ]).then(function (results) {
      if (seq !== metaSeq || forCode !== code) return;
      var p = results[0] || [], t = results[1] || [], s = results[2] || [], d = results[3] || [];
      var deptsChanged = !same(d, deptRows);
      if (deptsChanged) {
        deptRows = d;
        writeCache('departments', d);
        CATALOG.setOverrides(d);
      }
      var listChanged = false, historyChanged = false, storesChanged = false;
      if (!same(p, products)) { products = p; writeCache('products', p); listChanged = historyChanged = true; }
      if (!same(t, trips)) { trips = t; writeCache('trips', t); historyChanged = true; }
      if (!same(s, stores)) { stores = s; writeCache('stores', s); listChanged = storesChanged = true; }
      // Osastot näkyvät kaikkialla, joten niiden muuttuessa piirretään kaikki.
      if (deptsChanged || listChanged) renderList();
      if (deptsChanged || historyChanged) renderHistory();
      if (deptsChanged || storesChanged) renderStores();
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
    if (remembered && CATALOG.has(remembered.category)) return remembered.category;
    var guessed = CATALOG.guess(name);
    return guessed && CATALOG.has(guessed.dept) ? guessed.dept : 'muut';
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

  // Osastojen järjestys kaupassa: kaupan tallentama järjestys, puuttuvat osastot loppuun.
  // Kaupan omat osastot ovat mukana vain sen kaupan järjestyksessä.
  function deptOrder(order, storeId) {
    var known = CATALOG.forStore(storeId || null).map(function (d) { return d.id; });
    var result = [];
    (order || []).forEach(function (id) {
      if (known.indexOf(id) >= 0 && result.indexOf(id) < 0) result.push(id);
    });
    known.forEach(function (id) { if (result.indexOf(id) < 0) result.push(id); });
    return result;
  }

  function currentOrder() {
    var store = activeStore();
    return store ? deptOrder(store.dept_order, store.id) : deptOrder(null, null);
  }

  // ---------- Listan toiminnot ----------

  function addItem(name, category) {
    var key = nameKey(name);
    var existing = items.filter(function (item) { return nameKey(item.name) === key; })[0];
    if (existing && !existing.done) {
      var more = (existing.quantity || 1) + 1;
      setQuantity(existing.id, more);
      setStatus(emojiFor(existing.name, existing.category) + ' ' + existing.name + ': ' + t('{n} kpl', { n: more }));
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
        items.push({ id: tempId, name: name, done: false, category: dept, quantity: 1, created_at: new Date().toISOString() });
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

  function setQuantity(id, quantity) {
    var forCode = code;
    quantity = Math.max(1, Math.min(999, quantity));
    mutate(
      function () { items.forEach(function (item) { if (item.id === id) item.quantity = quantity; }); },
      function () { return rpc('set_quantity', { p_code: forCode, p_id: id, p_quantity: quantity }); },
      'Määrän tallennus epäonnistui.'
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
    if (!window.confirm(t('Tallennetaanko {n} ostettua tuotetta historiaan ja poistetaan ne listalta?', { n: count }))) return;
    var forCode = code;
    mutate(
      function () { items = items.filter(function (item) { return !item.done; }); },
      function () { return rpc('clear_done', { p_code: forCode }); },
      'Kauppareissun tallennus epäonnistui.'
    ).then(function () {
      setStatus(t('🎉 Kauppareissu tallennettu historiaan.'));
      refreshMeta();
    }, function () {});
  }

  // ---------- Historian ja kauppojen toiminnot ----------

  function readdTrip(trip) {
    send('readd_trip', { p_code: code, p_id: trip.id }, 'Tuotteiden lisäys listalle epäonnistui.')
      .then(function (added) {
        setStatus(added ? t('📝 Lisättiin {n} tuotetta listalle.', { n: added }) : t('Tuotteet olivat jo listalla.'));
        refresh();
        showView('list');
      }, function () {});
  }

  function removeTrip(trip) {
    if (!window.confirm(t('Poistetaanko tämä kauppareissu historiasta?'))) return;
    trips = trips.filter(function (t) { return t.id !== trip.id; });
    renderHistory(true);
    send('remove_trip', { p_code: code, p_id: trip.id }, 'Reissun poisto epäonnistui.').catch(function () {});
  }

  function renameTrip(trip, value) {
    var name = value.trim().slice(0, 80) || null;
    renamingTrip = null;
    trip.name = name;
    writeCache('trips', trips);
    renderHistory(true);
    send('rename_trip', { p_code: code, p_id: trip.id, p_name: name || '' }, 'Reissun nimeäminen epäonnistui.')
      .then(function () {
        setStatus(name ? t('🧾 Reissun nimi: {name}', { name: name }) : t('🧾 Reissun nimi poistettu.'));
      }, function () {});
  }

  function forgetProduct(product) {
    products = products.filter(function (p) { return p !== product; });
    renderHistory(true);
    renderList();
    send('forget_product', { p_code: code, p_name: product.name }, 'Tuotteen poisto muistista epäonnistui.').catch(function () {});
  }

  function removeStore(store) {
    if (!window.confirm(t('Poistetaanko kauppa {name}?', { name: store.name }))) return;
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
    text = t(text);
    setStatus(offline ? t('📡 Ei verkkoyhteyttä.') + ' ' + text : text, true);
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
    return date.toLocaleString(I18N.locale, {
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

  // Osastot- ja Kaupat-välilehdet.
  function renderStores() {
    renderDepts();
    renderStoreList();
    if (editing) renderEditorDepts();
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
    var quantity = item.quantity || 1;
    label.appendChild(box);
    label.appendChild(el('span', 'emoji', emojiFor(item.name, item.category)));
    label.appendChild(el('span', 'name', item.name));
    if (item.done && quantity > 1) label.appendChild(el('span', 'meta', t('{n} kpl', { n: quantity })));
    li.appendChild(label);

    if (item.done) {
      var removeDone = button('icon remove', '×', t('Poista {name}', { name: item.name }), function () { removeItem(item.id); });
      removeDone.disabled = isTemp;
      li.appendChild(removeDone);
      return li;
    }

    var stepper = el('span', 'stepper');
    var minus = quantity > 1
      ? button('step', '−', t('Vähennä: {name}, nyt {n} kpl', { name: item.name, n: quantity }), function () { setQuantity(item.id, quantity - 1); })
      : button('step remove', '🗑', t('Poista {name}', { name: item.name }), function () { removeItem(item.id); });
    var count = el('span', 'qty', String(quantity));
    count.setAttribute('aria-label', t('{n} kpl', { n: quantity }));
    var plus = button('step', '+', t('Lisää: {name}, nyt {n} kpl', { name: item.name, n: quantity }), function () { setQuantity(item.id, quantity + 1); });
    minus.disabled = plus.disabled = isTemp;
    stepper.appendChild(minus);
    stepper.appendChild(count);
    stepper.appendChild(plus);
    li.appendChild(stepper);

    var dept = CATALOG.department(item.category);
    var move = button('icon', '⋮', t('Vaihda osasto: {name} (nyt {dept})', { name: item.name, dept: dept.name }), function () { openDeptDialog(item); });
    move.title = t('Vaihda osasto');
    move.disabled = isTemp;
    li.appendChild(move);
    return li;
  }

  function renderList() {
    var todo = items.filter(function (item) { return !item.done; });
    var done = items.filter(function (item) { return item.done; }).sort(byCreated);

    // Ostettavat osastoittain valitun kaupan järjestyksessä.
    els.todoGroups.textContent = '';
    var order = currentOrder();
    function groupOf(item) {
      var id = CATALOG.department(item.category).id;
      return order.indexOf(id) >= 0 ? id : 'muut';
    }
    order.forEach(function (deptId) {
      var inDept = todo.filter(function (item) { return groupOf(item) === deptId; }).sort(byCreated);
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
    var none = el('option', null, t('Oletusjärjestys'));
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
    items.forEach(function (item) { if (!item.done) onList[nameKey(item.name)] = item.quantity || 1; });
    var bought = products.filter(function (p) { return p.times_bought > 0; });
    var filter = nameKey(els.frequentFilter.value);
    var shown = bought
      .filter(function (p) { return !filter || nameKey(p.name).indexOf(filter) >= 0; })
      .slice(0, FREQUENT_MAX);

    els.frequent.hidden = bought.length === 0 && !filter;
    els.frequentFilter.hidden = bought.length <= FREQUENT_COUNT && !filter;
    els.frequent.classList.toggle('filtering', !!filter);
    els.frequentNone.hidden = shown.length > 0 || !filter;

    // Fokus säilyy samassa kohdassa, kun lista piirretään uudelleen.
    var focusIndex = -1;
    var chips = els.frequentChips.children;
    for (var i = 0; i < chips.length; i++) if (chips[i] === document.activeElement) focusIndex = i;

    els.frequentChips.textContent = '';
    shown.forEach(function (product, index) {
      var listed = onList[nameKey(product.name)];
      var chip = button('chip' + (index >= FREQUENT_COUNT ? ' more' : '') + (listed ? ' on-list' : ''), null,
        listed
          ? t('Lisää yksi {name} (listalla {n} kpl)', { name: product.name, n: listed })
          : t('Lisää {name} listalle (ostettu {n} kertaa)', { name: product.name, n: product.times_bought }),
        function () { addItem(product.name, product.category); });
      chip.appendChild(el('span', 'emoji', emojiFor(product.name, product.category)));
      chip.appendChild(el('span', 'chip-name', product.name));
      if (listed) chip.appendChild(el('span', 'chip-count', t('{n} kpl', { n: listed })));
      else chip.appendChild(el('span', 'chip-meta', product.times_bought + '×'));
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
    currentOrder().map(CATALOG.department).forEach(function (dept) {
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

  function tripRenameForm(trip) {
    var form = el('form', 'add trip-rename');
    var label = el('label', 'visually-hidden', t('Kauppareissun nimi'));
    var input = el('input');
    input.id = 'trip-name-' + trip.id;
    label.htmlFor = input.id;
    input.type = 'text';
    input.maxLength = 80;
    input.placeholder = t('esim. Juhannusostokset');
    input.value = trip.name || '';
    input.autocomplete = 'off';
    form.appendChild(label);
    form.appendChild(input);
    var save = el('button', 'primary', t('Tallenna'));
    save.type = 'submit';
    form.appendChild(save);
    form.appendChild(button('ghost', t('Peruuta'), null, function () { renamingTrip = null; renderHistory(true); }));
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { renamingTrip = null; renderHistory(true); }
    });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      renameTrip(trip, input.value);
    });
    return form;
  }

  function renderHistory(force) {
    // Ei piirretä uudelleen kesken nimen kirjoittamisen.
    if (renamingTrip && !force) return;
    els.trips.textContent = '';
    els.tripsEmpty.hidden = trips.length > 0;
    trips.forEach(function (trip) {
      var tripItems = Array.isArray(trip.items) ? trip.items : [];
      var details = el('details', 'box trip');
      details.open = !!openTrips[trip.id];
      details.addEventListener('toggle', function () { openTrips[trip.id] = details.open; });

      var summary = el('summary');
      if (trip.name) {
        summary.appendChild(el('span', 'trip-date', '🧾 ' + trip.name));
        summary.appendChild(el('span', 'count', ' · ' + formatDate(trip.finished_at)));
      } else {
        summary.appendChild(el('span', 'trip-date', '🧾 ' + formatDate(trip.finished_at)));
      }
      summary.appendChild(el('span', 'count', ' · ' + I18N.count(tripItems.length, '1 tuote', '{n} tuotetta')));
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
          chip.appendChild(document.createTextNode(' ' + ((it.quantity || 1) > 1 ? it.quantity + ' × ' : '') + it.name));
          chips.appendChild(chip);
        });
      });
      details.appendChild(chips);

      if (renamingTrip === trip.id) details.appendChild(tripRenameForm(trip));

      var actions = el('div', 'dialog-actions');
      actions.appendChild(button('primary', t('📝 Lisää listalle uudelleen'), null, function () { readdTrip(trip); }));
      actions.appendChild(button('ghost', t('✎ Nimeä'), t('Nimeä kauppareissu uudelleen'), function () {
        renamingTrip = trip.id;
        renderHistory(true);
        var input = document.getElementById('trip-name-' + trip.id);
        if (input) { input.focus(); input.select(); }
      }));
      actions.appendChild(button('ghost danger', t('Poista reissu'), null, function () { removeTrip(trip); }));
      details.appendChild(actions);
      els.trips.appendChild(details);
    });

    var remembered = products.slice().sort(function (a, b) {
      return (b.times_bought - a.times_bought) || a.name.localeCompare(b.name, I18N.lang);
    });
    els.productsCount.textContent = remembered.length ? '(' + remembered.length + ')' : '';
    els.products.textContent = '';
    remembered.forEach(function (product) {
      var li = el('li');
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'emoji', emojiFor(product.name, product.category)));
      label.appendChild(el('span', 'name', product.name));
      label.appendChild(el('span', 'meta', product.times_bought ? t('{n}× ostettu', { n: product.times_bought }) : t('ei vielä ostettu')));
      li.appendChild(label);
      li.appendChild(button('icon remove', '×', t('Poista {name} muistista', { name: product.name }), function () { forgetProduct(product); }));
      els.products.appendChild(li);
    });
  }

  // ---------- Näyttö: kaupat ----------

  function renderStoreList() {
    els.stores.textContent = '';
    stores.forEach(function (store) {
      var li = el('li');
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'emoji', '🏪'));
      var text = el('span', 'name');
      text.appendChild(document.createTextNode(store.name));
      text.appendChild(el('span', 'meta block', deptOrder(store.dept_order, store.id).slice(0, 8).map(function (id) {
        return CATALOG.department(id).emoji;
      }).join(' ')));
      label.appendChild(text);
      li.appendChild(label);
      li.appendChild(button('ghost small', t('Muokkaa'), t('Muokkaa kauppaa {name}', { name: store.name }), function () { openEditor(store); }));
      li.appendChild(button('icon remove', '×', t('Poista kauppa {name}', { name: store.name }), function () { removeStore(store); }));
      els.stores.appendChild(li);
    });
    els.stores.hidden = stores.length === 0;
  }

  function openEditor(store) {
    editing = { id: store ? store.id : null, order: store ? deptOrder(store.dept_order, store.id) : deptOrder(null, null) };
    els.storeDeptName.value = '';
    els.storeDeptEmoji.value = '';
    els.storeEditorTitle.textContent = store ? t('Muokkaa kauppaa') : t('Uusi kauppa');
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
    moveStoreDeptTo(index, target);
    // Pidä fokus samassa osastossa, jotta järjestäminen onnistuu myös näppäimistöllä.
    var row = els.storeDepts.children[target];
    var again = row && (row.querySelector('.' + focusClass + ':not(:disabled)') || row.querySelector('button:not(:disabled)'));
    if (again) again.focus();
  }

  function moveStoreDeptTo(from, to) {
    var moved = editing.order.splice(from, 1)[0];
    editing.order.splice(to, 0, moved);
    renderEditorDepts();
  }

  function renderEditorDepts() {
    if (dragActive) return;
    // Poistetut osastot pois, uudet yhteiset osastot mukaan.
    editing.order = deptOrder(editing.order, editing.id);
    els.storeDepts.textContent = '';
    editing.order.forEach(function (id, index) {
      var dept = CATALOG.department(id);
      var li = el('li');
      li.appendChild(dragHandle());
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'position', String(index + 1)));
      label.appendChild(el('span', 'emoji', dept.emoji));
      label.appendChild(el('span', 'name', dept.name));
      if (dept.storeId) label.appendChild(el('span', 'badge', t('vain tässä kaupassa')));
      li.appendChild(label);
      var up = button('icon up kb-only', '↑', t('Siirrä ylemmäs: {name}', { name: dept.name }), function () { moveDept(index, -1, 'up'); });
      up.disabled = index === 0;
      var down = button('icon down kb-only', '↓', t('Siirrä alemmas: {name}', { name: dept.name }), function () { moveDept(index, 1, 'down'); });
      down.disabled = index === editing.order.length - 1;
      li.appendChild(up);
      li.appendChild(down);
      if (dept.storeId) {
        li.appendChild(button('icon remove', '×', t('Poista osasto {name}', { name: dept.name }), function () { removeDept(dept); }));
      }
      els.storeDepts.appendChild(li);
    });
  }

  // Lisää osaston vain muokattavaan kauppaan. Uusi kauppa tallennetaan ensin, jotta osasto voi kuulua siihen.
  function addStoreDept() {
    if (!editing) return;
    var name = els.storeDeptName.value.trim();
    var emoji = firstEmoji(els.storeDeptEmoji.value) || '🛒';
    if (!name) {
      els.storeDeptName.focus();
      return;
    }
    var storeName = els.storeName.value.trim();
    if (!editing.id && !storeName) {
      els.storeName.reportValidity();
      return;
    }
    var draft = editing;
    els.storeDeptAdd.disabled = true;
    var ready = draft.id
      ? Promise.resolve(draft.id)
      : send('save_store', { p_code: code, p_id: null, p_name: storeName, p_dept_order: draft.order }, 'Kaupan tallennus epäonnistui.')
        .then(function (id) {
          draft.id = id;
          stores.push({ id: id, name: storeName, dept_order: draft.order.slice() });
          chooseStore(id);
          els.storeEditorTitle.textContent = t('Muokkaa kauppaa');
          return id;
        });
    ready.then(function (storeId) {
      return send('save_department', { p_code: code, p_dept_id: null, p_name: name, p_emoji: emoji, p_store_id: storeId },
        'Osaston tallennus epäonnistui.').then(function (deptId) {
        deptRows.push({ dept_id: deptId, name: name, emoji: emoji, sort: null, hidden: false, store_id: storeId });
        CATALOG.setOverrides(deptRows);
        writeCache('departments', deptRows);
        if (editing === draft) {
          var muut = draft.order.indexOf('muut');
          draft.order.splice(muut >= 0 ? muut : draft.order.length, 0, deptId);
          renderEditorDepts();
          els.storeDeptName.value = '';
          els.storeDeptEmoji.value = '';
        }
        renderStoreList();
        renderDepts();
        setStatus(t('{emoji} {name} lisätty kauppaan. Muista tallentaa kauppa.', { emoji: emoji, name: name }));
      });
    }).catch(function () {}).then(function () { els.storeDeptAdd.disabled = false; });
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
        setStatus(t('🏪 {name} tallennettu.', { name: name }));
      }, function () {});
  }

  // ---------- Raahaus ----------
  // Osastorivejä järjestetään vetämällä. Hiirellä veto alkaa, kun riviä vetää vähän,
  // kosketusnäytöllä pitkällä painalluksella (jotta sivua voi vierittää normaalisti)
  // tai heti ⠿-kahvasta. Rivi seuraa sormea, muut rivit liukuvat pois tieltä ja
  // pudotettaessa rivi liukuu paikalleen. Nuolinapit jäävät näppäimistöä varten.

  var dragActive = false;
  var LONG_PRESS_MS = 260;

  function dragHandle() {
    var handle = el('span', 'drag-handle', '⠿');
    handle.setAttribute('aria-hidden', 'true');
    return handle;
  }

  // Kosketusnäytöllä sivu ei saa vieriä, kun riviä vedetään.
  document.addEventListener('touchmove', function (event) {
    if (dragActive) event.preventDefault();
  }, { passive: false });

  function makeSortable(list, onMove) {
    list.addEventListener('contextmenu', function (event) {
      if (pressing || dragActive) event.preventDefault();
    });

    var pressing = false;

    list.addEventListener('pointerdown', function (event) {
      if (event.button > 0 || dragActive || pressing) return;
      var row = event.target.closest('li');
      if (!row || row.parentNode !== list) return;
      if (event.target.closest('button, input, select, a')) return;

      var fromHandle = !!event.target.closest('.drag-handle');
      var touch = event.pointerType !== 'mouse';
      var pointerId = event.pointerId;
      var startX = event.clientX;
      var startY = event.clientY;
      var lastY = startY;
      var state = null;
      var timer = null;
      var scroller = null;
      pressing = true;

      if (fromHandle || !touch) event.preventDefault();
      if (touch && !fromHandle) {
        row.classList.add('pressing');
        timer = window.setTimeout(begin, LONG_PRESS_MS);
      }

      function begin() {
        timer = null;
        row.classList.remove('pressing');
        var rows = Array.prototype.slice.call(list.children);
        var scrollStart = window.scrollY;
        var rects = rows.map(function (r) {
          var box = r.getBoundingClientRect();
          return { top: box.top + scrollStart, height: box.height };
        });
        var from = rows.indexOf(row);
        state = { rows: rows, rects: rects, from: from, to: from, height: rects[from].height, startDocY: startY + scrollStart };
        dragActive = true;
        list.classList.add('sorting');
        row.classList.add('dragging');
        if (navigator.vibrate) navigator.vibrate(15);
        scroller = window.setInterval(autoScroll, 16);
        update();
      }

      function update() {
        var from = state.from;
        var rects = state.rects;
        var delta = lastY + window.scrollY - state.startDocY;
        // Rivi pysyy listan sisällä.
        var first = rects[0], last = rects[rects.length - 1];
        delta = Math.max(first.top - rects[from].top, Math.min(delta, last.top + last.height - rects[from].top - state.height));
        row.style.transform = 'translateY(' + delta + 'px) scale(1.02)';

        var center = rects[from].top + state.height / 2 + delta;
        var to = from;
        state.rows.forEach(function (other, i) {
          if (i === from) return;
          var mid = rects[i].top + rects[i].height / 2;
          var shift = 0;
          if (i < from && center < mid) { shift = state.height; to = Math.min(to, i); }
          if (i > from && center > mid) { shift = -state.height; to = Math.max(to, i); }
          other.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
        });
        state.to = to;
      }

      // Vierittää sivua, kun rivi viedään ruudun ylä- tai alareunaan.
      function autoScroll() {
        var top = document.querySelector('.top').offsetHeight + 60;
        var bottom = window.innerHeight - 60;
        var step = 0;
        if (lastY < top) step = -Math.ceil((top - lastY) / 6);
        else if (lastY > bottom) step = Math.ceil((lastY - bottom) / 6);
        if (step) {
          window.scrollBy(0, step);
          update();
        }
      }

      function move(e) {
        if (e.pointerId !== pointerId) return;
        lastY = e.clientY;
        if (state) {
          e.preventDefault();
          update();
          return;
        }
        var distance = Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY);
        if (timer) {
          // Sormi liikkui ennen pitkää painallusta: käyttäjä vierittää.
          if (distance > 10) finish(false);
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

        var from = state.from, to = drop ? state.to : state.from;
        var rects = state.rects;
        var offset = 0;
        if (to < from) offset = rects[to].top - rects[from].top;
        if (to > from) offset = rects[to].top + rects[to].height - rects[from].top - state.height;
        row.style.transition = 'transform 140ms ease';
        row.style.transform = 'translateY(' + offset + 'px)';
        if (to === from) state.rows.forEach(function (other) { if (other !== row) other.style.transform = ''; });

        var done = state;
        window.setTimeout(function () {
          done.rows.forEach(function (r) { r.style.transform = ''; r.style.transition = ''; });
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

  // ---------- Osastot ----------

  var EMOJI_CHOICES = ('🥛 🧀 🥚 🥩 🐟 🍗 🍞 🥐 🥦 🍎 🥕 🌱 🧊 🍦 🥫 🍝 🍚 🧂 🍫 🍪 🥤 🧃 ☕ 🍺 🍷 ' +
    '🧽 🧻 🧴 💊 👶 🐾 🌸 🎁 📦 🔧 🛒').split(' ');

  // Piirtää listan uudelleen niin, että näppäimistöfokus pysyy samassa napissa.
  function keepFocus(container, render) {
    var active = document.activeElement;
    var label = active && container.contains(active) ? active.getAttribute('aria-label') : null;
    render();
    if (!label) return;
    var buttons = container.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].getAttribute('aria-label') === label && !buttons[i].disabled) { buttons[i].focus(); return; }
    }
  }

  function renderDepts() {
    if (dragActive) return;
    keepFocus(els.depts, drawDepts);
    drawOwnDepts();
  }

  function storeName(id) {
    var store = stores.filter(function (s) { return s.id === id; })[0];
    return store ? store.name : t('Kauppa');
  }

  function drawOwnDepts() {
    var own = CATALOG.storeDepartments;
    els.ownDeptsBox.hidden = own.length === 0;
    els.ownDepts.textContent = '';
    own.forEach(function (dept) {
      var li = el('li');
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'emoji', dept.emoji));
      var text = el('span', 'name', dept.name);
      text.appendChild(el('span', 'meta block', '🏪 ' + storeName(dept.storeId)));
      label.appendChild(text);
      li.appendChild(label);
      li.appendChild(button('icon', '✎', t('Muokkaa osastoa {name}', { name: dept.name }), function () { openDeptEditor(dept); }));
      li.appendChild(button('icon remove', '×', t('Poista osasto {name}', { name: dept.name }), function () { removeDept(dept); }));
      els.ownDepts.appendChild(li);
    });
  }

  function drawDepts() {
    var depts = CATALOG.departments;
    els.depts.textContent = '';
    depts.forEach(function (dept, index) {
      var li = el('li');
      li.appendChild(dragHandle());
      var label = el('span', 'row-label');
      label.appendChild(el('span', 'position', String(index + 1)));
      label.appendChild(el('span', 'emoji', dept.emoji));
      label.appendChild(el('span', 'name', dept.name));
      li.appendChild(label);

      var up = button('icon up kb-only', '↑', t('Siirrä ylemmäs: {name}', { name: dept.name }), function () { moveDefaultDept(index, -1, 'up'); });
      up.disabled = index === 0;
      var down = button('icon down kb-only', '↓', t('Siirrä alemmas: {name}', { name: dept.name }), function () { moveDefaultDept(index, 1, 'down'); });
      down.disabled = index === depts.length - 1;
      var edit = button('icon', '✎', t('Muokkaa osastoa {name}', { name: dept.name }), function () { openDeptEditor(dept); });
      li.appendChild(up);
      li.appendChild(down);
      li.appendChild(edit);
      if (dept.id !== 'muut') {
        li.appendChild(button('icon remove', '×', t('Poista osasto {name}', { name: dept.name }), function () { removeDept(dept); }));
      } else {
        li.appendChild(el('span', 'icon-spacer'));
      }
      els.depts.appendChild(li);
    });
  }

  // Tallentaa osastojärjestyksen sekä näytölle heti että tietokantaan.
  function saveDeptOrder(ids) {
    var byId = {};
    deptRows.forEach(function (row) { byId[row.dept_id] = row; });
    ids.forEach(function (id, i) {
      if (byId[id]) byId[id].sort = i + 1;
      else deptRows.push({ dept_id: id, name: null, emoji: null, sort: i + 1, hidden: false });
    });
    CATALOG.setOverrides(deptRows);
    writeCache('departments', deptRows);
    return send('set_department_order', { p_code: code, p_ids: ids }, 'Osastojärjestyksen tallennus epäonnistui.');
  }

  function moveDefaultDeptTo(from, to) {
    var ids = CATALOG.departments.map(function (d) { return d.id; });
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    saveDeptOrder(ids).catch(function () {});
    renderAll();
  }

  function moveDefaultDept(index, delta, focusClass) {
    var target = index + delta;
    if (target < 0 || target >= CATALOG.departments.length) return;
    moveDefaultDeptTo(index, target);
    var row = els.depts.children[target];
    var again = row && (row.querySelector('.' + focusClass + ':not(:disabled)') || row.querySelector('button:not(:disabled)'));
    if (again) again.focus();
  }

  function openDeptEditor(dept) {
    deptEditing = { id: dept ? dept.id : null };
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
    deptEditing = null;
    assignAfterCreate = null;
    els.deptEditor.hidden = true;
    els.deptNew.hidden = false;
  }

  function firstEmoji(text) {
    text = (text || '').trim();
    if (!text) return '';
    if (window.Intl && Intl.Segmenter) {
      var first = new Intl.Segmenter('fi', { granularity: 'grapheme' }).segment(text)[Symbol.iterator]().next();
      return first.done ? '' : first.value.segment;
    }
    return Array.from(text).slice(0, 2).join('');
  }

  function updateEmojiPreview() {
    els.deptEmojiPreview.textContent = firstEmoji(els.deptEmoji.value) || '🛒';
  }

  function saveDeptEditor(event) {
    event.preventDefault();
    if (!deptEditing) return;
    var name = els.deptName.value.trim();
    var emoji = firstEmoji(els.deptEmoji.value) || '🛒';
    if (!name) return;
    var draft = deptEditing;
    var itemToAssign = assignAfterCreate;
    send('save_department', { p_code: code, p_dept_id: draft.id, p_name: name, p_emoji: emoji }, 'Osaston tallennus epäonnistui.')
      .then(function (id) {
        var row = deptRows.filter(function (r) { return r.dept_id === id; })[0];
        if (row) { row.name = name; row.emoji = emoji; row.hidden = false; }
        else deptRows.push({ dept_id: id, name: name, emoji: emoji, sort: null, hidden: false, store_id: null });
        CATALOG.setOverrides(deptRows);
        if (!draft.id) {
          // Uusi yhteinen osasto ennen Muut-osastoa.
          var ids = CATALOG.departments.map(function (d) { return d.id; }).filter(function (x) { return x !== id; });
          var muut = ids.indexOf('muut');
          ids.splice(muut >= 0 ? muut : ids.length, 0, id);
          saveDeptOrder(ids).catch(function () {});
        }
        writeCache('departments', deptRows);
        closeDeptEditor();
        renderAll();
        setStatus(t('{emoji} {name} tallennettu.', { emoji: emoji, name: name }));
        if (itemToAssign) {
          setCategory(itemToAssign, id);
          showView('list');
        }
      }, function () {});
  }

  function removeDept(dept) {
    var count = items.filter(function (item) { return item.category === dept.id; }).length;
    var question = t('Poistetaanko osasto {emoji} {name}?', { emoji: dept.emoji, name: dept.name }) +
      (count ? ' ' + t('Sen {n} tuotetta siirtyvät Muut-osastoon.', { n: count }) : '');
    if (!window.confirm(question)) return;
    var row = deptRows.filter(function (r) { return r.dept_id === dept.id; })[0];
    if (row) row.hidden = true;
    else deptRows.push({ dept_id: dept.id, name: null, emoji: null, sort: null, hidden: true });
    CATALOG.setOverrides(deptRows);
    writeCache('departments', deptRows);
    items.forEach(function (item) { if (item.category === dept.id) item.category = 'muut'; });
    products.forEach(function (product) { if (product.category === dept.id) product.category = 'muut'; });
    renderAll();
    send('remove_department', { p_code: code, p_dept_id: dept.id }, 'Osaston poisto epäonnistui.')
      .then(function () { refresh(); }, function () {});
  }

  function renderEmojiPicker() {
    EMOJI_CHOICES.forEach(function (emoji) {
      var choice = button('emoji-choice', null, t('Valitse {emoji}', { emoji: emoji }), function () {
        els.deptEmoji.value = emoji;
        updateEmojiPreview();
      });
      choice.appendChild(el('span', 'emoji', emoji));
      els.deptEmojiPicker.appendChild(choice);
    });
  }

  // ---------- Jakaminen ----------

  function openShare() {
    els.shareLink.value = shareUrl();
    els.joinInput.value = '';
    els.shareCopy.textContent = t('Kopioi linkki');
    els.shareNative.hidden = typeof navigator.share !== 'function';
    if (typeof els.shareDialog.showModal === 'function') els.shareDialog.showModal();
    else window.prompt(t('Listan linkki:'), shareUrl());
  }

  function copyLink() {
    var url = shareUrl();
    function done() { els.shareCopy.textContent = t('Kopioitu ✓'); }
    function fallback() {
      els.shareLink.focus();
      els.shareLink.select();
      try { if (document.execCommand('copy')) done(); } catch (e) { /* valittu teksti jää näkyviin */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, fallback);
    else fallback();
  }

  function nativeShare() {
    navigator.share({ title: t('Kauppalista'), text: t('Meidän yhteinen kauppalista'), url: shareUrl() }).catch(function () {});
  }

  function joinList() {
    var newCode = codeFromText(els.joinInput.value);
    if (!newCode) {
      els.joinInput.setCustomValidity(t('Linkistä ei löytynyt listan koodia.'));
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
  els.deptNew.addEventListener('click', function () { openDeptEditor(null); });
  els.deptCancel.addEventListener('click', closeDeptEditor);
  els.deptEditor.addEventListener('submit', saveDeptEditor);
  els.deptEmoji.addEventListener('input', updateEmojiPreview);
  els.storeDeptAdd.addEventListener('click', addStoreDept);
  els.storeDeptName.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') { event.preventDefault(); addStoreDept(); }
  });
  makeSortable(els.depts, moveDefaultDeptTo);
  makeSortable(els.storeDepts, moveStoreDeptTo);
  renderEmojiPicker();

  els.deptDialog.addEventListener('close', function () {
    var chosen = els.deptDialog.returnValue;
    if (deptItemId && chosen === 'new') {
      // Uusi osasto tuotteelle: luodaan osasto ja siirretään tuote siihen.
      var itemId = deptItemId;
      showView('depts');
      openDeptEditor(null);
      assignAfterCreate = itemId;
    } else if (deptItemId && chosen && chosen !== 'close') {
      setCategory(deptItemId, chosen);
    }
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

  // Kielen vaihto: nappi näyttää toisen kielen.
  var langToggle = document.getElementById('lang-toggle');
  if (I18N.lang === 'en') {
    langToggle.textContent = 'FI';
    langToggle.setAttribute('lang', 'fi');
    langToggle.setAttribute('aria-label', 'Suomeksi');
  }
  langToggle.title = langToggle.getAttribute('aria-label');
  langToggle.addEventListener('click', function () { I18N.setLang(I18N.lang === 'en' ? 'fi' : 'en'); });

  if (!CONFIG || !CONFIG.url || !CONFIG.key) {
    setStatus(t('Tietokannan asetukset puuttuvat (config.js).'), true);
    return;
  }

  useCode(pickInitialCode());
  window.setInterval(function () { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
  window.setInterval(function () { if (document.visibilityState === 'visible') refreshMeta(); }, META_POLL_MS);

  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();

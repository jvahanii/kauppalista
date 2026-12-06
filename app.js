// Kauppalista: perheen yhteinen ostoslista osastoittain.
// Tiedot ovat Supabasessa, ja niihin päästään vain RPC-funktioiden kautta.
(function () {
  'use strict';

  var CFG = window.KAUPPALISTA;
  var I18N = window.KL_I18N;
  var BUILTIN = I18N.DEPARTMENTS;
  var POLL_MS = 4000;

  // ---------- Pienet apurit ----------

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'class') node.className = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function svgIcon(path) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', path);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
    return svg;
  }
  var ICON_X = 'M6 6l12 12M18 6L6 18';
  var ICON_TAG = 'M3 12V4h8l10 10-8 8L3 12zM7.5 7.5h.01';
  var ICON_UP = 'M12 19V5M5 12l7-7 7 7';
  var ICON_DOWN = 'M12 5v14M5 12l7 7 7-7';

  function lower(s) { return String(s || '').trim().toLowerCase(); }

  function storageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* täynnä tai estetty */ }
  }

  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // ---------- Listakoodi ja jakolinkki ----------

  var CODE_RE = /^[A-Za-z0-9_-]{16,128}$/;

  function newCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    var bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += chars[bytes[i] % chars.length];
    return out;
  }

  function codeFromHash() {
    var m = /(?:^|[#&])lista=([^&]+)/.exec(location.hash);
    if (!m) return null;
    var c = decodeURIComponent(m[1]);
    return CODE_RE.test(c) ? c : null;
  }

  function resolveCode() {
    var c = codeFromHash() || storageGet('kl.code');
    if (!c || !CODE_RE.test(c)) c = newCode();
    storageSet('kl.code', c);
    if (codeFromHash() !== c) history.replaceState(null, '', '#lista=' + c);
    return c;
  }

  function shareUrl() {
    return location.origin + location.pathname + '#lista=' + code;
  }

  // ---------- Kieli ----------

  var lang = storageGet('kl.lang') === 'en' ? 'en' : 'fi';
  function S() { return I18N.STRINGS[lang]; }

  function applyLanguage() {
    var s = S();
    document.documentElement.lang = lang;
    document.title = s.appTitle;
    document.querySelectorAll('[data-t]').forEach(function (n) {
      var v = s[n.getAttribute('data-t')];
      if (typeof v === 'string') n.textContent = v;
    });
    document.querySelectorAll('[data-t-ph]').forEach(function (n) {
      n.placeholder = s[n.getAttribute('data-t-ph')];
    });
    document.querySelectorAll('[data-t-label]').forEach(function (n) {
      n.setAttribute('aria-label', s[n.getAttribute('data-t-label')]);
    });
    var lb = $('lang-btn');
    lb.textContent = s.language;
    lb.setAttribute('lang', lang === 'fi' ? 'en' : 'fi');
    renderAll();
  }

  // ---------- Supabase RPC ----------

  function rpc(name, args) {
    var headers = { 'Content-Type': 'application/json', apikey: CFG.key };
    if (CFG.key.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + CFG.key;
    return fetch(CFG.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(args || {}),
      cache: 'no-store'
    }).catch(function (err) {
      var e = new Error('network');
      e.network = true;
      e.cause = err;
      throw e;
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
        if (!res.ok) {
          var e = new Error((data && data.message) || ('HTTP ' + res.status));
          e.status = res.status;
          throw e;
        }
        return data;
      });
    });
  }

  // Yritetään uudelleen, jos verkkoa ei ole (muutos ei katoa yhteyskatkoon).
  function withRetry(fn) {
    function attempt(n) {
      return fn().catch(function (err) {
        if (err && err.network && n < 30) {
          setSync('offline');
          return delay(Math.min(30000, 1000 * Math.pow(2, n))).then(function () { return attempt(n + 1); });
        }
        throw err;
      });
    }
    return attempt(0);
  }

  // ---------- Tila ----------

  var code = resolveCode();
  var data = emptyState();
  var pending = 0;
  var queue = Promise.resolve();
  var loadSeq = 0;
  var lastError = false;
  var tmpCounter = 0;

  function emptyState() { return { items: [], departments: [], stores: [], history: [] }; }

  function cacheKey() { return 'kl.state.' + code; }
  function loadCache() {
    try {
      var c = JSON.parse(storageGet(cacheKey()) || 'null');
      if (c && Array.isArray(c.items)) return c;
    } catch (e) { /* rikkinäinen välimuisti */ }
    return emptyState();
  }
  function saveCache() { storageSet(cacheKey(), JSON.stringify(data)); }

  function storeKey() { return 'kl.store.' + code; }
  function currentStore() {
    var id = storageGet(storeKey());
    return data.stores.filter(function (s) { return s.id === id; })[0] || null;
  }

  // Kaikki osastot oletusjärjestyksessä: valmiit, omat ja lopuksi Muut.
  function allDepartments() {
    var list = BUILTIN.filter(function (d) { return d.id !== 'other'; }).map(function (d) {
      return { id: d.id, name: d[lang], icon: d.icon };
    });
    data.departments.forEach(function (d) { list.push({ id: d.id, name: d.name, icon: '🏷️', custom: true }); });
    var other = BUILTIN.filter(function (d) { return d.id === 'other'; })[0];
    list.push({ id: other.id, name: other[lang], icon: other.icon });
    return list;
  }

  function deptExists(id) {
    return allDepartments().some(function (d) { return d.id === id; });
  }

  function deptInfo(id) {
    var all = allDepartments();
    return all.filter(function (d) { return d.id === id; })[0] || all[all.length - 1];
  }

  // Osastojärjestys valitulle kaupalle (tai oletus).
  function orderedDepartments(store) {
    var all = allDepartments();
    if (!store || !store.dept_order || !store.dept_order.length) return all;
    var byId = {};
    all.forEach(function (d) { byId[d.id] = d; });
    var out = [];
    store.dept_order.forEach(function (id) {
      if (byId[id]) { out.push(byId[id]); delete byId[id]; }
    });
    all.forEach(function (d) { if (byId[d.id]) out.push(d); });
    return out;
  }

  function effectiveDept(id) { return deptExists(id) ? id : 'other'; }

  // ---------- Tilarivi ja ilmoitukset ----------

  function setSync(mode) {
    var n = $('sync');
    var s = S();
    n.classList.remove('warn');
    if (mode === 'offline') { n.textContent = s.offline; n.classList.add('warn'); }
    else if (pending > 0) n.textContent = s.saving;
    else if (lastError) { n.textContent = s.loadError; n.classList.add('warn'); }
    else n.textContent = '';
  }

  var toastTimer = null;
  function toast(text, actionLabel, action) {
    var t = $('toast');
    $('toast-text').textContent = text;
    var btn = $('toast-action');
    btn.hidden = !actionLabel;
    btn.textContent = actionLabel || '';
    btn.onclick = function () { hideToast(); if (action) action(); };
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actionLabel ? 6000 : 3500);
  }
  function hideToast() { $('toast').hidden = true; }

  // ---------- Tallennus: paikallinen muutos heti, palvelimelle jonossa ----------

  function mutate(applyLocally, send) {
    if (applyLocally) applyLocally();
    saveCache();
    renderAll();
    pending++;
    setSync();
    var p = queue.then(function () { return withRetry(send); });
    queue = p.catch(function () { /* virhe käsitellään alla */ });
    return p.catch(function (err) {
      console.error(err);
      toast(S().error);
    }).then(function () {
      pending--;
      setSync();
      if (pending === 0) refresh();
    });
  }

  function refresh() {
    var seq = ++loadSeq;
    return rpc('get_state', { p_code: code }).then(function (state) {
      if (seq !== loadSeq || pending > 0 || !state) return;
      data = {
        items: state.items || [],
        departments: state.departments || [],
        stores: state.stores || [],
        history: state.history || []
      };
      lastError = false;
      saveCache();
      renderAll();
      setSync();
    }).catch(function (err) {
      if (seq !== loadSeq) return;
      console.error(err);
      if (err.network) setSync('offline');
      else { lastError = true; setSync(); }
    });
  }

  // ---------- Toiminnot ----------

  function findOpenItem(name) {
    var key = lower(name);
    return data.items.filter(function (i) { return !i.done && lower(i.name) === key; })[0] || null;
  }

  function deptForNewItem(name) {
    var key = lower(name);
    var h = data.history.filter(function (x) { return lower(x.name) === key; })[0];
    if (h && deptExists(h.dept)) return h.dept;
    return I18N.guessDepartment(name);
  }

  function addItem(name, dept) {
    name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!name) return;
    if (findOpenItem(name)) { toast(S().alreadyOnList(name)); return; }
    // Jos sama tuote on jo korissa, palautetaan se listalle.
    var inCart = data.items.filter(function (i) { return i.done && lower(i.name) === lower(name); })[0];
    if (inCart) { setDone(inCart, false); return; }
    var item = {
      id: 'tmp-' + (++tmpCounter),
      name: name,
      done: false,
      dept: dept && deptExists(dept) ? dept : deptForNewItem(name),
      created_at: new Date().toISOString()
    };
    mutate(function () { data.items.push(item); }, function () {
      return rpc('add_item', { p_code: code, p_name: item.name, p_dept: item.dept }).then(function (id) {
        item.id = id;
      });
    });
  }

  function setDone(item, done) {
    mutate(function () { item.done = done; }, function () {
      return rpc('set_done', { p_code: code, p_id: item.id, p_done: done });
    });
  }

  function setDept(item, dept) {
    mutate(function () { item.dept = dept; }, function () {
      return rpc('set_item_dept', { p_code: code, p_id: item.id, p_dept: dept });
    });
  }

  function removeItem(item) {
    mutate(function () {
      data.items = data.items.filter(function (i) { return i !== item; });
    }, function () {
      return rpc('remove_item', { p_code: code, p_id: item.id });
    });
    toast(S().removedItem(item.name), S().undo, function () {
      addItem(item.name, item.dept);
    });
  }

  function finishTrip() {
    var done = data.items.filter(function (i) { return i.done; });
    if (!done.length) { toast(S().nothingInCart); return; }
    var store = currentStore();
    mutate(function () {
      var now = new Date().toISOString();
      done.forEach(function (i) {
        var h = data.history.filter(function (x) { return lower(x.name) === lower(i.name); })[0];
        if (h) { h.times += 1; h.last = now; h.dept = i.dept; }
        else data.history.push({ name: i.name, dept: i.dept, times: 1, last: now });
      });
      data.items = data.items.filter(function (i) { return !i.done; });
    }, function () {
      return rpc('finish_trip', { p_code: code, p_store_name: store ? store.name : null });
    }).then(function () { if (!lastError) toast(S().tripSaved); });
  }

  function clearDone() {
    if (!confirm(S().confirmClearDone)) return;
    mutate(function () {
      data.items = data.items.filter(function (i) { return !i.done; });
    }, function () {
      return rpc('clear_done', { p_code: code });
    });
  }

  // Muut tallennukset (kaupat, osastot, vanhat listat) samaan jonoon.
  function act(send) {
    pending++;
    setSync();
    var p = queue.then(function () { return withRetry(send); });
    queue = p.catch(function () {});
    return p.then(function (result) {
      pending--;
      setSync();
      return refresh().then(function () { return result; });
    }, function (err) {
      pending--;
      setSync();
      console.error(err);
      toast(S().error);
      throw err;
    });
  }

  // ---------- Piirtäminen: lista ----------

  function itemRow(item) {
    var s = S();
    var cb = el('input', { type: 'checkbox' });
    cb.checked = item.done;
    cb.addEventListener('change', function () { setDone(item, cb.checked); });
    var row = el('li', { class: 'item' + (item.done ? ' done' : '') }, [
      el('label', null, [cb, el('span', { text: item.name })]),
      item.done ? null : el('button', {
        type: 'button', class: 'small', title: s.changeDept, 'aria-label': s.changeDept + ': ' + item.name,
        onclick: function () { openDeptDialog(item); }
      }, [svgIcon(ICON_TAG)]),
      el('button', {
        type: 'button', class: 'small', title: s.remove, 'aria-label': s.remove + ': ' + item.name,
        onclick: function () { removeItem(item); }
      }, [svgIcon(ICON_X)])
    ]);
    return row;
  }

  function renderList() {
    var store = currentStore();
    var open = data.items.filter(function (i) { return !i.done; });
    var done = data.items.filter(function (i) { return i.done; });
    var groups = $('groups');
    groups.textContent = '';

    orderedDepartments(store).forEach(function (d) {
      var inDept = open.filter(function (i) { return effectiveDept(i.dept) === d.id; });
      if (!inDept.length) return;
      var ul = el('ul', { class: 'items' }, inDept.map(itemRow));
      groups.appendChild(el('section', { class: 'group' }, [
        el('h2', null, [el('span', { 'aria-hidden': 'true', text: d.icon }), d.name]),
        ul
      ]));
    });

    $('empty').hidden = open.length > 0;
    $('cart').hidden = done.length === 0;
    $('cart-count').textContent = '(' + done.length + ')';
    var cartList = $('cart-list');
    cartList.textContent = '';
    done.forEach(function (i) { cartList.appendChild(itemRow(i)); });
  }

  // ---------- Piirtäminen: aiemmin ostetut ----------

  function renderHistory() {
    var s = S();
    var q = lower($('history-search').value);
    var list = $('history-list');
    list.textContent = '';
    var shown = data.history.filter(function (h) { return !q || lower(h.name).indexOf(q) !== -1; });
    shown.forEach(function (h) {
      var onList = !!findOpenItem(h.name);
      list.appendChild(el('li', null, [
        el('button', {
          type: 'button',
          disabled: onList,
          onclick: function () { addItem(h.name, effectiveDept(h.dept)); }
        }, [
          el('span', { class: 'plus', 'aria-hidden': 'true', text: onList ? '✓' : '+' }),
          el('span', { class: 'name', text: h.name }),
          el('span', { class: 'meta', text: onList ? s.onList : s.times(h.times) })
        ])
      ]));
    });
    $('history-empty').hidden = data.history.length > 0;
  }

  // ---------- Piirtäminen: kauppavalinta ----------

  function renderStoreSelect() {
    var s = S();
    var sel = $('store-select');
    var current = currentStore();
    sel.textContent = '';
    sel.appendChild(el('option', { value: '', text: s.noStore }));
    data.stores.forEach(function (st) { sel.appendChild(el('option', { value: st.id, text: st.name })); });
    sel.appendChild(el('option', { value: '__edit', text: s.editStores }));
    sel.value = current ? current.id : '';
  }

  function renderAll() {
    renderStoreSelect();
    renderList();
    renderHistory();
    if ($('depts-dialog').open) renderCustomDepts();
  }

  // ---------- Osaston vaihto ----------

  function openDeptDialog(item) {
    var s = S();
    $('dept-dialog-title').textContent = s.deptFor(item.name);
    var box = $('dept-choices');
    box.textContent = '';
    var current = effectiveDept(item.dept);
    allDepartments().forEach(function (d) {
      box.appendChild(el('button', {
        type: 'button',
        class: d.id === current ? 'current' : null,
        onclick: function () {
          $('dept-dialog').close();
          if (d.id !== item.dept) setDept(item, d.id);
        }
      }, [el('span', { 'aria-hidden': 'true', text: d.icon }), d.name]));
    });
    $('dept-dialog').showModal();
  }

  // ---------- Kaupat ja osastojärjestys ----------

  var draft = null; // { id, name, order: [deptId] }

  function startDraft(store) {
    draft = {
      id: store ? store.id : null,
      name: store ? store.name : '',
      order: orderedDepartments(store).map(function (d) { return d.id; })
    };
    renderStoresDialog();
  }

  function renderStoresDialog() {
    var s = S();
    var tabs = $('store-tabs');
    tabs.textContent = '';
    data.stores.forEach(function (st) {
      tabs.appendChild(el('button', {
        type: 'button',
        class: draft.id === st.id ? 'current' : null,
        onclick: function () { startDraft(st); }
      }, [st.name]));
    });
    tabs.appendChild(el('button', {
      type: 'button',
      class: draft.id === null ? 'current' : null,
      onclick: function () { startDraft(null); }
    }, ['+ ' + s.newStore]));

    $('store-name').value = draft.name;
    $('store-delete').hidden = !draft.id;

    var list = $('order-list');
    list.textContent = '';
    draft.order.forEach(function (id, idx) {
      var d = deptInfo(id);
      list.appendChild(el('li', null, [
        el('span', { class: 'n', text: String(idx + 1) }),
        el('span', { class: 'label' }, [d.icon + ' ' + d.name]),
        el('button', {
          type: 'button', title: s.moveUp, 'aria-label': s.moveUp + ': ' + d.name, disabled: idx === 0,
          onclick: function () { moveDept(idx, -1); }
        }, [svgIcon(ICON_UP)]),
        el('button', {
          type: 'button', title: s.moveDown, 'aria-label': s.moveDown + ': ' + d.name,
          disabled: idx === draft.order.length - 1,
          onclick: function () { moveDept(idx, 1); }
        }, [svgIcon(ICON_DOWN)])
      ]));
    });
  }

  function moveDept(idx, dir) {
    draft.name = $('store-name').value;
    var to = idx + dir;
    var tmp = draft.order[to];
    draft.order[to] = draft.order[idx];
    draft.order[idx] = tmp;
    renderStoresDialog();
    // Pidetään fokus siirretyn osaston napissa.
    var btns = $('order-list').children[to].querySelectorAll('button');
    var b = btns[dir < 0 ? 0 : 1];
    if (b.disabled) b = btns[dir < 0 ? 1 : 0];
    b.focus();
  }

  function openStoresDialog() {
    startDraft(currentStore() || data.stores[0] || null);
    $('stores-dialog').showModal();
  }

  $('store-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('store-name').value.trim();
    if (!name) return;
    var d = { id: draft.id, name: name, order: draft.order.slice() };
    act(function () {
      return rpc('save_store', { p_code: code, p_id: d.id, p_name: d.name, p_order: d.order });
    }).then(function (id) {
      if (id) storageSet(storeKey(), id);
      var saved = data.stores.filter(function (st) { return st.id === id; })[0];
      startDraft(saved || null);
      renderAll();
    }).catch(function () {});
  });

  $('store-delete').addEventListener('click', function () {
    if (!draft.id) return;
    var st = data.stores.filter(function (x) { return x.id === draft.id; })[0];
    if (!confirm(S().confirmDeleteStore(st ? st.name : draft.name))) return;
    var id = draft.id;
    act(function () { return rpc('remove_store', { p_code: code, p_id: id }); }).then(function () {
      if (storageGet(storeKey()) === id) storageSet(storeKey(), '');
      startDraft(data.stores[0] || null);
      renderAll();
    }).catch(function () {});
  });

  $('store-select').addEventListener('change', function (e) {
    var v = e.target.value;
    if (v === '__edit') {
      renderStoreSelect();
      openStoresDialog();
      return;
    }
    storageSet(storeKey(), v);
    renderAll();
  });

  // ---------- Omat osastot ----------

  function renderCustomDepts() {
    var s = S();
    var list = $('custom-depts');
    list.textContent = '';
    data.departments.forEach(function (d) {
      list.appendChild(el('li', null, [
        el('span', { text: '🏷️ ' + d.name }),
        el('button', {
          type: 'button', class: 'danger', 'aria-label': s.remove + ': ' + d.name,
          onclick: function () {
            if (!confirm(s.confirmDeleteDept(d.name))) return;
            act(function () { return rpc('remove_department', { p_code: code, p_id: d.id }); }).catch(function () {});
          }
        }, [s.remove])
      ]));
    });
    $('no-depts').hidden = data.departments.length > 0;
  }

  $('dept-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('dept-name');
    var name = input.value.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return;
    input.value = '';
    act(function () { return rpc('add_department', { p_code: code, p_name: name }); }).catch(function () {});
  });

  // ---------- Vanhat listat ----------

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleString(S().dateFmt, {
        weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) { return iso; }
  }

  function openOldLists() {
    $('old-lists').textContent = '';
    $('old-empty').hidden = true;
    $('old-dialog').showModal();
    loadOldLists();
  }

  function loadOldLists() {
    return rpc('get_old_lists', { p_code: code }).then(function (lists) {
      renderOldLists(lists || []);
    }).catch(function (err) {
      console.error(err);
      toast(S().loadError);
    });
  }

  function renderOldLists(lists) {
    var s = S();
    var box = $('old-lists');
    box.textContent = '';
    $('old-empty').hidden = lists.length > 0;
    lists.forEach(function (ol, idx) {
      var items = Array.isArray(ol.items) ? ol.items : [];
      var details = el('details', { class: 'old', open: idx === 0 }, [
        el('summary', null, [
          el('strong', { text: formatDate(ol.finished_at) }),
          ol.store_name ? el('span', { text: ol.store_name }) : null,
          el('span', { text: s.items(items.length) })
        ]),
        el('div', { class: 'old-body' }, [
          el('ul', null, items.map(function (it) { return el('li', { text: it.name }); })),
          el('div', { class: 'actions' }, [
            el('button', {
              type: 'button', class: 'primary',
              onclick: function () {
                act(function () { return rpc('reuse_old_list', { p_code: code, p_id: ol.id }); }).then(function (n) {
                  toast(s.reused(n || 0));
                }).catch(function () {});
              }
            }, [s.reuse]),
            el('span', { class: 'spacer' }),
            el('button', {
              type: 'button', class: 'danger',
              onclick: function () {
                if (!confirm(s.confirmDeleteOld)) return;
                act(function () { return rpc('remove_old_list', { p_code: code, p_id: ol.id }); })
                  .then(loadOldLists).catch(function () {});
              }
            }, [s.remove])
          ])
        ])
      ]);
      box.appendChild(details);
    });
  }

  // ---------- Jakaminen ----------

  function openShare() {
    $('share-url').value = shareUrl();
    $('share-dialog').showModal();
    $('share-url').select();
  }

  $('share-copy').addEventListener('click', function () {
    var url = shareUrl();
    var done = function () { toast(S().copied); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () {
        $('share-url').select();
        document.execCommand('copy');
        done();
      });
    } else {
      $('share-url').select();
      document.execCommand('copy');
      done();
    }
  });

  // ---------- Valikko, välilehdet ja dialogit ----------

  var menu = $('menu');
  var menuBtn = $('menu-btn');
  function setMenu(open) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) menu.querySelector('button').focus();
  }
  menuBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    setMenu(menu.hidden);
  });
  document.addEventListener('click', function (e) {
    if (!menu.hidden && !menu.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); }
  });
  menu.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-action]');
    if (!b) return;
    setMenu(false);
    var a = b.getAttribute('data-action');
    if (a === 'old-lists') openOldLists();
    else if (a === 'stores') openStoresDialog();
    else if (a === 'depts') { renderCustomDepts(); $('depts-dialog').showModal(); $('dept-name').focus(); }
    else if (a === 'share') openShare();
  });

  document.querySelectorAll('dialog').forEach(function (d) {
    d.addEventListener('click', function (e) {
      if (e.target === d) d.close(); // klikkaus taustalle sulkee
    });
    d.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { d.close(); });
    });
  });

  function setTab(tab) {
    document.querySelector('.layout').setAttribute('data-tab', tab);
    $('tab-list').setAttribute('aria-selected', tab === 'list' ? 'true' : 'false');
    $('tab-history').setAttribute('aria-selected', tab === 'history' ? 'true' : 'false');
  }
  $('tab-list').addEventListener('click', function () { setTab('list'); });
  $('tab-history').addEventListener('click', function () { setTab('history'); });

  $('lang-btn').addEventListener('click', function () {
    lang = lang === 'fi' ? 'en' : 'fi';
    storageSet('kl.lang', lang);
    applyLanguage();
    setSync();
  });

  // ---------- Lomakkeet ----------

  $('add-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('add-input');
    addItem(input.value);
    input.value = '';
    input.focus();
  });

  $('history-search').addEventListener('input', renderHistory);
  $('finish-btn').addEventListener('click', finishTrip);
  $('clear-btn').addEventListener('click', clearDone);

  // ---------- Synkronointi ----------

  function tick() {
    if (document.visibilityState === 'visible' && pending === 0) refresh();
  }
  setInterval(tick, POLL_MS);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('focus', tick);
  window.addEventListener('online', function () { setSync(); tick(); });
  window.addEventListener('offline', function () { setSync('offline'); });

  window.addEventListener('hashchange', function () {
    var c = codeFromHash();
    if (c && c !== code) {
      code = c;
      storageSet('kl.code', c);
      data = loadCache();
      renderAll();
      refresh();
    }
  });

  // ---------- Käynnistys ----------

  setTab('list');
  data = loadCache();
  applyLanguage();
  refresh();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function (err) { console.warn(err); });
  }
})();

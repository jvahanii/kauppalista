// Kauppalista – perheen yhteinen ostoslista osastoittain.
// Tiedot ovat Supabasessa, ja sovellus käyttää vain RPC-funktioita julkaistavalla avaimella.
(function () {
  'use strict';

  var CFG = window.KAUPPALISTA;
  var KL = window.KL;
  var POLL_MS = 4000;

  // ===================== Apurit =====================

  function $(id) { return document.getElementById(id); }

  // Luo elementin: h('button', { cls: 'x', text: 'Hei', onclick: fn }, [lapset])
  function h(tag, props, kids) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      var val = props[key];
      if (val === null || val === undefined || val === false) return;
      if (key === 'text') node.textContent = val;
      else if (key === 'cls') node.className = val;
      else if (key.slice(0, 2) === 'on') node.addEventListener(key.slice(2), val);
      else node.setAttribute(key, val === true ? '' : String(val));
    });
    (kids || []).forEach(function (kid) {
      if (kid === null || kid === undefined || kid === false) return;
      node.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    });
    return node;
  }

  var ICONS = {
    close: 'M6 6l12 12M18 6L6 18',
    tag: 'M3 12V3h9l9 9-9 9-9-9zM7.5 7.5h.01',
    up: 'M12 19V5M6 11l6-6 6 6',
    down: 'M12 5v14M6 13l6 6 6-6'
  };

  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', ICONS[name]);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function low(s) { return String(s || '').trim().toLowerCase(); }
  function clean(s, max) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max); }
  function find(list, test) {
    for (var i = 0; i < list.length; i++) if (test(list[i])) return list[i];
    return null;
  }
  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  function load(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function save(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* täynnä tai estetty */ } }
  function loadJSON(key, fallback) {
    try {
      var value = JSON.parse(load(key));
      return value === null || value === undefined ? fallback : value;
    } catch (e) { return fallback; }
  }

  // ===================== Listakoodi ja jakolinkki =====================

  var CODE_RE = /^[A-Za-z0-9_-]{16,128}$/;

  function makeCode() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    var bytes = crypto.getRandomValues(new Uint8Array(24));
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += abc[bytes[i] % abc.length];
    return out;
  }

  function codeInHash() {
    var m = /lista=([^&]+)/.exec(location.hash);
    if (!m) return null;
    var c;
    try { c = decodeURIComponent(m[1]); } catch (e) { return null; }
    return CODE_RE.test(c) ? c : null;
  }

  // Koodi tulee linkistä (#lista=...), aiemmasta käynnistä tai luodaan uusi.
  function startCode() {
    var c = codeInHash() || load('kl.code');
    if (!c || !CODE_RE.test(c)) c = makeCode();
    save('kl.code', c);
    if (codeInHash() !== c) history.replaceState(null, '', location.pathname + location.search + '#lista=' + c);
    return c;
  }

  function shareLink() { return location.origin + location.pathname + '#lista=' + code; }

  // ===================== Kieli =====================

  var lang = load('kl.lang') === 'en' ? 'en' : 'fi';

  function tr(key, arg) {
    var value = KL.texts[lang][key];
    return typeof value === 'function' ? value(arg) : value;
  }

  function applyTexts() {
    document.documentElement.lang = lang;
    document.title = tr('appName');
    document.querySelectorAll('[data-t]').forEach(function (n) { n.textContent = tr(n.getAttribute('data-t')); });
    document.querySelectorAll('[data-t-ph]').forEach(function (n) { n.setAttribute('placeholder', tr(n.getAttribute('data-t-ph'))); });
    document.querySelectorAll('[data-t-aria]').forEach(function (n) { n.setAttribute('aria-label', tr(n.getAttribute('data-t-aria'))); });
    var btn = $('lang');
    btn.textContent = tr('otherLang');
    btn.setAttribute('lang', lang === 'fi' ? 'en' : 'fi');
    btn.setAttribute('aria-label', tr('otherLangLabel'));
  }

  // ===================== Supabase =====================

  var offline = false;

  function rpc(fn, args) {
    var headers = { 'Content-Type': 'application/json', apikey: CFG.key };
    if (CFG.key.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + CFG.key;
    return fetch(CFG.url + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(args),
      cache: 'no-store'
    }).then(function (res) {
      offline = false;
      return res.text().then(function (body) {
        var json = null;
        if (body) { try { json = JSON.parse(body); } catch (e) { json = null; } }
        if (!res.ok) {
          var err = new Error((json && json.message) || ('HTTP ' + res.status));
          err.status = res.status;
          throw err;
        }
        return json;
      });
    }, function () {
      offline = true;
      showSync();
      var err = new Error('offline');
      err.offline = true;
      throw err;
    });
  }

  // Yhteyskatkon aikana yritetään uudelleen, jotta muutos ei katoa.
  function persist(send) {
    var tries = 0;
    function attempt() {
      return send().catch(function (err) {
        if (!err.offline || tries >= 40) throw err;
        tries++;
        return wait(Math.min(30000, 500 * Math.pow(2, tries))).then(attempt);
      });
    }
    return attempt();
  }

  // ===================== Tila =====================

  var code = startCode();
  var state = readCache();
  var lastServer = '';
  var pending = 0;
  var chain = Promise.resolve();
  var loadSeq = 0;
  var loadFailed = false;
  var tmpId = 0;

  function blank() { return { items: [], departments: [], stores: [], history: [] }; }

  function normalize(s) {
    s = s || {};
    return {
      items: Array.isArray(s.items) ? s.items : [],
      departments: Array.isArray(s.departments) ? s.departments : [],
      stores: Array.isArray(s.stores) ? s.stores : [],
      history: Array.isArray(s.history) ? s.history : []
    };
  }

  function cacheKey() { return 'kl.state.' + code; }
  function readCache() {
    var cached = loadJSON(cacheKey(), null);
    return cached ? normalize(cached) : blank();
  }
  function writeCache() { save(cacheKey(), JSON.stringify(state)); }

  // ===================== Osastot ja kaupat =====================

  // Kaikki osastot oletusjärjestyksessä: valmiit, omat ja lopuksi Muut.
  function departments() {
    var list = [];
    KL.departments.forEach(function (d) {
      if (d.id !== 'other') list.push({ id: d.id, name: d[lang], icon: d.icon });
    });
    state.departments.forEach(function (d) {
      list.push({ id: d.id, name: d.name, icon: '🏷️', own: true });
    });
    var other = find(KL.departments, function (d) { return d.id === 'other'; });
    list.push({ id: 'other', name: other[lang], icon: other.icon });
    return list;
  }

  function knownDept(id) { return !!find(departments(), function (d) { return d.id === id; }); }
  function deptById(id) {
    var all = departments();
    return find(all, function (d) { return d.id === id; }) || all[all.length - 1];
  }
  function deptOf(item) { return knownDept(item.dept) ? item.dept : 'other'; }

  function storeKey() { return 'kl.store.' + code; }
  function selectedStore() {
    var id = load(storeKey());
    return id ? find(state.stores, function (s) { return s.id === id; }) : null;
  }

  // Osastot valitun kaupan järjestyksessä. Uudet osastot, joita kaupan
  // järjestyksessä ei vielä ole, tulevat loppuun ennen Muut-osastoa.
  function orderFor(store) {
    var all = departments();
    var saved = store && Array.isArray(store.dept_order) ? store.dept_order : [];
    if (!saved.length) return all;
    var byId = {};
    all.forEach(function (d) { byId[d.id] = d; });
    var out = [];
    saved.forEach(function (id) {
      if (byId[id]) { out.push(byId[id]); delete byId[id]; }
    });
    var missing = all.filter(function (d) { return byId[d.id]; });
    if (out.length && out[out.length - 1].id === 'other') {
      var last = out.pop();
      return out.concat(missing, [last]);
    }
    return out.concat(missing);
  }

  // ===================== Tilarivi ja ilmoitukset =====================

  function showSync() {
    var el = $('sync');
    var text = '';
    var warn = false;
    if (offline) { text = tr('offline'); warn = true; }
    else if (pending > 0) text = tr('saving');
    else if (loadFailed) { text = tr('loadError'); warn = true; }
    el.textContent = text;
    el.classList.toggle('warn', warn);
  }

  var toastTimer = 0;
  function toast(text, actionText, action) {
    $('toast-text').textContent = text;
    var btn = $('toast-btn');
    btn.hidden = !actionText;
    btn.textContent = actionText || '';
    btn.onclick = function () { hideToast(); if (action) action(); };
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actionText ? 6000 : 3200);
  }
  function hideToast() { $('toast').hidden = true; }

  // ===================== Tallennus ja synkronointi =====================

  // Kaikki tallennukset kulkevat yhdessä jonossa, jotta ne menevät
  // palvelimelle samassa järjestyksessä kuin ne tehtiin.
  function enqueue(send) {
    pending++;
    showSync();
    var run = chain.then(function () { return persist(send); });
    chain = run.catch(function () {});
    return run.then(function (result) {
      pending--;
      showSync();
      return pending ? result : refresh().then(function () { return result; });
    }, function (err) {
      pending--;
      showSync();
      if (!pending) refresh();
      throw err;
    });
  }

  function changed() {
    lastServer = '';
    writeCache();
    render();
  }

  // Ostoksen muutos näkyy heti, ja palvelimelle se lähtee jonossa.
  function mutate(local, send) {
    local();
    changed();
    return enqueue(send).then(function () { return true; }, function (err) {
      console.error(err);
      toast(tr('saveError'));
      return false;
    });
  }

  // Kaupat, osastot ja vanhat listat: tallennetaan ensin, sitten päivitetään näkymä.
  function act(send) {
    return enqueue(send).catch(function (err) {
      console.error(err);
      toast(tr('saveError'));
      throw err;
    });
  }

  function refresh() {
    var mine = ++loadSeq;
    return rpc('get_state', { p_code: code }).then(function (s) {
      if (mine !== loadSeq) return;
      loadFailed = false;
      if (!pending && s) {
        var next = normalize(s);
        var json = JSON.stringify(next);
        if (json !== lastServer) {
          lastServer = json;
          state = next;
          writeCache();
          render();
        }
      }
      showSync();
    }, function (err) {
      if (mine !== loadSeq) return;
      if (!err.offline) loadFailed = true;
      showSync();
    });
  }

  // ===================== Ostokset =====================

  function learnedKey() { return 'kl.learned.' + code; }

  // Osaston ehdotus: ensin perheen oma korjaus, sitten aiempi osto, lopuksi arvaus.
  function suggestDept(name) {
    var key = low(name);
    var learned = loadJSON(learnedKey(), {});
    if (learned && typeof learned === 'object' && learned[key] && knownDept(learned[key])) return learned[key];
    var past = find(state.history, function (x) { return low(x.name) === key; });
    if (past && knownDept(past.dept)) return past.dept;
    return KL.guessDepartment(name);
  }

  function learn(name, dept) {
    var map = loadJSON(learnedKey(), {});
    if (!map || typeof map !== 'object') map = {};
    map[low(name)] = dept;
    var keys = Object.keys(map);
    if (keys.length > 500) delete map[keys[0]];
    save(learnedKey(), JSON.stringify(map));
  }

  function addItem(raw, dept) {
    var name = clean(raw, 120);
    if (!name) return;
    var key = low(name);
    if (find(state.items, function (i) { return !i.done && low(i.name) === key; })) {
      toast(tr('alreadyOnList', name));
      return;
    }
    var inCart = find(state.items, function (i) { return i.done && low(i.name) === key; });
    if (inCart) { setDone(inCart, false); return; }
    var item = {
      id: 'tmp-' + (++tmpId),
      name: name,
      done: false,
      dept: dept && knownDept(dept) ? dept : suggestDept(name),
      created_at: new Date().toISOString()
    };
    mutate(function () { state.items.push(item); }, function () {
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

  function moveItem(item, dept) {
    learn(item.name, dept);
    mutate(function () { item.dept = dept; }, function () {
      return rpc('set_item_dept', { p_code: code, p_id: item.id, p_dept: dept });
    });
  }

  function removeItem(item) {
    mutate(function () {
      state.items = state.items.filter(function (i) { return i !== item; });
    }, function () {
      return rpc('remove_item', { p_code: code, p_id: item.id });
    });
    toast(tr('removed', item.name), tr('undo'), function () { addItem(item.name, item.dept); });
  }

  function finishTrip() {
    var bought = state.items.filter(function (i) { return i.done; });
    if (!bought.length) { toast(tr('cartEmpty')); return; }
    var store = selectedStore();
    mutate(function () {
      var now = new Date().toISOString();
      bought.forEach(function (i) {
        var past = find(state.history, function (x) { return low(x.name) === low(i.name); });
        if (past) { past.times += 1; past.last = now; past.dept = i.dept; }
        else state.history.unshift({ name: i.name, dept: i.dept, times: 1, last: now });
      });
      state.items = state.items.filter(function (i) { return !i.done; });
    }, function () {
      return rpc('finish_trip', { p_code: code, p_store_name: store ? store.name : null });
    }).then(function (ok) { if (ok) toast(tr('tripSaved')); });
  }

  function clearCart() {
    if (!state.items.some(function (i) { return i.done; })) return;
    if (!window.confirm(tr('confirmClear'))) return;
    mutate(function () {
      state.items = state.items.filter(function (i) { return !i.done; });
    }, function () {
      return rpc('clear_done', { p_code: code });
    });
  }

  // ===================== Piirtäminen =====================

  function render() {
    renderStoreSelect();
    renderList();
    renderHistory();
    renderSuggestions();
    if ($('depts-dialog').open) renderOwnDepts();
  }

  function itemRow(item) {
    var box = h('input', { type: 'checkbox' });
    box.checked = !!item.done;
    box.addEventListener('change', function () { setDone(item, box.checked); });
    return h('li', { cls: 'row' + (item.done ? ' is-done' : '') }, [
      h('label', { cls: 'row-main' }, [box, h('span', { cls: 'row-name', text: item.name })]),
      item.done ? null : h('button', {
        type: 'button',
        cls: 'icon-btn ghost',
        title: tr('changeDept'),
        'aria-label': tr('changeDept') + ': ' + item.name,
        onclick: function () { openPicker(item); }
      }, [icon('tag')]),
      h('button', {
        type: 'button',
        cls: 'icon-btn ghost',
        title: tr('remove'),
        'aria-label': tr('remove') + ': ' + item.name,
        onclick: function () { removeItem(item); }
      }, [icon('close')])
    ]);
  }

  function renderList() {
    var open = state.items.filter(function (i) { return !i.done; });
    var bought = state.items.filter(function (i) { return i.done; });

    var groups = $('groups');
    groups.textContent = '';
    orderFor(selectedStore()).forEach(function (d) {
      var rows = open.filter(function (i) { return deptOf(i) === d.id; });
      if (!rows.length) return;
      groups.appendChild(h('section', { cls: 'group' }, [
        h('h2', { cls: 'group-title' }, [
          h('span', { 'aria-hidden': 'true', text: d.icon }),
          h('span', { text: d.name }),
          h('span', { cls: 'group-count', text: String(rows.length) })
        ]),
        h('ul', { cls: 'rows' }, rows.map(itemRow))
      ]));
    });

    var empty = $('list-empty');
    empty.hidden = open.length > 0;
    empty.textContent = bought.length ? tr('allBought') : tr('listEmpty');

    $('cart').hidden = bought.length === 0;
    $('cart-count').textContent = '(' + bought.length + ')';
    var cart = $('cart-items');
    cart.textContent = '';
    bought.forEach(function (i) { cart.appendChild(itemRow(i)); });
  }

  function renderHistory() {
    var q = low($('history-filter').value);
    var list = $('history');
    list.textContent = '';
    state.history.forEach(function (x) {
      if (q && low(x.name).indexOf(q) === -1) return;
      var onList = !!find(state.items, function (i) { return !i.done && low(i.name) === low(x.name); });
      var d = deptById(knownDept(x.dept) ? x.dept : 'other');
      list.appendChild(h('li', null, [
        h('button', {
          type: 'button',
          cls: 'history-btn',
          disabled: onList,
          'aria-label': onList ? x.name + ', ' + tr('onList') : tr('addNamed', x.name),
          onclick: function () { addItem(x.name, knownDept(x.dept) ? x.dept : null); }
        }, [
          h('span', { cls: 'history-icon', 'aria-hidden': 'true', text: d.icon }),
          h('span', { cls: 'history-name', text: x.name }),
          h('span', { cls: 'history-meta', text: onList ? tr('onList') : tr('times', x.times) }),
          h('span', { cls: 'history-plus', 'aria-hidden': 'true', text: onList ? '✓' : '+' })
        ])
      ]));
    });
    $('history-empty').hidden = state.history.length > 0;
  }

  // Kirjoittaessa ehdotetaan aiemmin ostettuja.
  function renderSuggestions() {
    var dl = $('suggest');
    dl.textContent = '';
    state.history.forEach(function (x) { dl.appendChild(h('option', { value: x.name })); });
  }

  function renderStoreSelect() {
    var sel = $('store');
    var current = selectedStore();
    sel.textContent = '';
    sel.appendChild(h('option', { value: '', text: tr('defaultOrder') }));
    state.stores.forEach(function (s) { sel.appendChild(h('option', { value: s.id, text: s.name })); });
    sel.appendChild(h('option', { value: '__manage', text: tr('manageStores') }));
    sel.value = current ? current.id : '';
  }

  // ===================== Osaston vaihto =====================

  function openPicker(item) {
    $('picker-title').textContent = tr('pickDeptFor', item.name);
    var box = $('picker-options');
    box.textContent = '';
    var current = deptOf(item);
    departments().forEach(function (d) {
      box.appendChild(h('button', {
        type: 'button',
        cls: 'choice' + (d.id === current ? ' is-current' : ''),
        'aria-pressed': d.id === current ? 'true' : 'false',
        onclick: function () {
          $('picker').close();
          var live = find(state.items, function (i) { return i.id === item.id; }) || item;
          if (d.id !== live.dept) moveItem(live, d.id);
        }
      }, [h('span', { 'aria-hidden': 'true', text: d.icon }), h('span', { text: d.name })]));
    });
    $('picker').showModal();
  }

  // ===================== Kaupat ja osastojärjestys =====================

  var draft = null; // { id, name, order: [osaston id] }

  function editStore(store) {
    draft = {
      id: store ? store.id : null,
      name: store ? store.name : '',
      order: orderFor(store).map(function (d) { return d.id; })
    };
    drawStores();
  }

  function drawStores() {
    var tabs = $('store-tabs');
    tabs.textContent = '';
    state.stores.forEach(function (s) {
      tabs.appendChild(h('button', {
        type: 'button',
        cls: 'pill' + (draft.id === s.id ? ' is-current' : ''),
        onclick: function () { editStore(s); }
      }, [s.name]));
    });
    tabs.appendChild(h('button', {
      type: 'button',
      cls: 'pill' + (draft.id ? '' : ' is-current'),
      onclick: function () { editStore(null); }
    }, ['+ ' + tr('newStore')]));

    $('store-name').value = draft.name;
    $('store-delete').hidden = !draft.id;

    var list = $('order');
    list.textContent = '';
    draft.order.forEach(function (id, i) {
      var d = deptById(id);
      list.appendChild(h('li', null, [
        h('span', { cls: 'order-n', text: String(i + 1) }),
        h('span', { cls: 'order-name', text: d.icon + ' ' + d.name }),
        h('button', {
          type: 'button', cls: 'icon-btn ghost', title: tr('moveUp'),
          'aria-label': tr('moveUp') + ': ' + d.name, disabled: i === 0,
          onclick: function () { moveDept(i, -1); }
        }, [icon('up')]),
        h('button', {
          type: 'button', cls: 'icon-btn ghost', title: tr('moveDown'),
          'aria-label': tr('moveDown') + ': ' + d.name, disabled: i === draft.order.length - 1,
          onclick: function () { moveDept(i, 1); }
        }, [icon('down')])
      ]));
    });
  }

  function moveDept(i, step) {
    var j = i + step;
    if (j < 0 || j >= draft.order.length) return;
    draft.name = $('store-name').value;
    var tmp = draft.order[i];
    draft.order[i] = draft.order[j];
    draft.order[j] = tmp;
    drawStores();
    // Fokus pysyy siirretyn osaston napissa, jotta siirtoa voi jatkaa.
    var btns = $('order').children[j].querySelectorAll('button');
    var target = btns[step < 0 ? 0 : 1];
    (target.disabled ? btns[step < 0 ? 1 : 0] : target).focus();
  }

  function openStores() {
    editStore(selectedStore() || state.stores[0] || null);
    $('stores-dialog').showModal();
  }

  $('store-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = clean($('store-name').value, 60);
    if (!name) { $('store-name').focus(); return; }
    var d = { id: draft.id, name: name, order: draft.order.slice() };
    act(function () {
      return rpc('save_store', { p_code: code, p_id: d.id, p_name: d.name, p_order: d.order });
    }).then(function (id) {
      if (id) save(storeKey(), id);
      $('stores-dialog').close();
      render();
      toast(tr('storeSaved', name));
    }, function () {});
  });

  $('store-delete').addEventListener('click', function () {
    if (!draft || !draft.id) return;
    var id = draft.id;
    var current = find(state.stores, function (s) { return s.id === id; });
    if (!window.confirm(tr('confirmDeleteStore', current ? current.name : draft.name))) return;
    act(function () {
      return rpc('remove_store', { p_code: code, p_id: id });
    }).then(function () {
      if (load(storeKey()) === id) save(storeKey(), '');
      editStore(state.stores[0] || null);
      render();
    }, function () {});
  });

  $('store').addEventListener('change', function () {
    var value = $('store').value;
    if (value === '__manage') {
      renderStoreSelect();
      openStores();
      return;
    }
    save(storeKey(), value);
    render();
  });

  // ===================== Omat osastot =====================

  function renderOwnDepts() {
    var list = $('own-depts');
    list.textContent = '';
    state.departments.forEach(function (d) {
      list.appendChild(h('li', null, [
        h('span', { text: '🏷️ ' + d.name }),
        h('button', {
          type: 'button',
          cls: 'danger',
          'aria-label': tr('remove') + ': ' + d.name,
          onclick: function () {
            if (!window.confirm(tr('confirmDeleteDept', d.name))) return;
            act(function () {
              return rpc('remove_department', { p_code: code, p_id: d.id });
            }).catch(function () {});
          }
        }, [tr('remove')])
      ]));
    });
    $('own-empty').hidden = state.departments.length > 0;
  }

  $('dept-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('dept-input');
    var name = clean(input.value, 40);
    if (!name) return;
    if (find(departments(), function (d) { return low(d.name) === low(name); })) {
      toast(tr('deptExists', name));
      return;
    }
    input.value = '';
    act(function () {
      return rpc('add_department', { p_code: code, p_name: name });
    }).then(function () { renderOwnDepts(); }, function () {});
  });

  // ===================== Vanhat listat =====================

  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString(tr('locale'), {
      weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function openOld() {
    $('old-list').textContent = '';
    $('old-empty').hidden = true;
    $('old-loading').hidden = false;
    $('old-dialog').showModal();
    loadOld();
  }

  function loadOld() {
    return rpc('get_old_lists', { p_code: code }).then(function (lists) {
      $('old-loading').hidden = true;
      drawOld(Array.isArray(lists) ? lists : []);
    }, function (err) {
      console.error(err);
      $('old-loading').hidden = true;
      toast(tr('loadError'));
    });
  }

  function drawOld(lists) {
    var box = $('old-list');
    box.textContent = '';
    $('old-empty').hidden = lists.length > 0;
    lists.forEach(function (ol, idx) {
      var items = Array.isArray(ol.items) ? ol.items : [];
      box.appendChild(h('details', { cls: 'old', open: idx === 0 }, [
        h('summary', null, [
          h('span', { cls: 'old-date', text: formatDate(ol.finished_at) }),
          ol.store_name ? h('span', { cls: 'old-store', text: ol.store_name }) : null,
          h('span', { cls: 'old-count', text: tr('itemCount', items.length) })
        ]),
        h('div', { cls: 'old-body' }, [
          h('ul', { cls: 'old-items' }, items.map(function (it) {
            var d = deptById(knownDept(it.dept) ? it.dept : 'other');
            return h('li', null, [h('span', { 'aria-hidden': 'true', text: d.icon + ' ' }), String(it.name || '')]);
          })),
          h('div', { cls: 'actions' }, [
            h('button', {
              type: 'button',
              cls: 'primary',
              onclick: function () {
                act(function () {
                  return rpc('reuse_old_list', { p_code: code, p_id: ol.id });
                }).then(function (n) { toast(tr('reused', n || 0)); }, function () {});
              }
            }, [tr('reuse')]),
            h('span', { cls: 'grow' }),
            h('button', {
              type: 'button',
              cls: 'danger',
              onclick: function () {
                if (!window.confirm(tr('confirmDeleteOld'))) return;
                act(function () {
                  return rpc('remove_old_list', { p_code: code, p_id: ol.id });
                }).then(loadOld, function () {});
              }
            }, [tr('remove')])
          ])
        ])
      ]));
    });
  }

  // ===================== Jakaminen =====================

  function openShare() {
    $('share-url').value = shareLink();
    $('share-native').hidden = typeof navigator.share !== 'function';
    $('share-dialog').showModal();
  }

  $('share-copy').addEventListener('click', function () {
    var url = shareLink();
    var input = $('share-url');
    function fallback() {
      input.focus();
      input.select();
      try { if (document.execCommand('copy')) toast(tr('copied')); } catch (e) { /* valitse käsin */ }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(url).then(function () { toast(tr('copied')); }, fallback);
    } else {
      fallback();
    }
  });

  $('share-native').addEventListener('click', function () {
    navigator.share({ title: tr('appName'), text: tr('shareText'), url: shareLink() }).catch(function () {});
  });

  // ===================== Valikko, välilehdet ja dialogit =====================

  var menu = $('menu');
  var menuBtn = $('menu-btn');

  function setMenu(open) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  menuBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    setMenu(menu.hidden);
    if (!menu.hidden) menu.querySelector('button').focus();
  });
  document.addEventListener('click', function (e) {
    if (!menu.hidden && !menu.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); }
  });
  menu.addEventListener('click', function (e) {
    var b = e.target.closest('[data-open]');
    if (!b) return;
    setMenu(false);
    var what = b.getAttribute('data-open');
    if (what === 'old') openOld();
    else if (what === 'stores') openStores();
    else if (what === 'depts') { renderOwnDepts(); $('depts-dialog').showModal(); }
    else if (what === 'share') openShare();
  });

  document.querySelectorAll('dialog').forEach(function (dlg) {
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); }); // tausta sulkee
    dlg.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { dlg.close(); });
    });
  });

  function showTab(name) {
    $('layout').setAttribute('data-tab', name);
    $('tab-list').setAttribute('aria-selected', name === 'list' ? 'true' : 'false');
    $('tab-history').setAttribute('aria-selected', name === 'history' ? 'true' : 'false');
  }
  $('tab-list').addEventListener('click', function () { showTab('list'); });
  $('tab-history').addEventListener('click', function () { showTab('history'); });

  $('lang').addEventListener('click', function () {
    lang = lang === 'fi' ? 'en' : 'fi';
    save('kl.lang', lang);
    applyTexts();
    render();
    showSync();
    measureTop();
  });

  // Yläpalkin korkeus oikean palstan kiinnitystä varten.
  function measureTop() {
    document.documentElement.style.setProperty('--top-h', $('top').offsetHeight + 'px');
  }
  window.addEventListener('resize', measureTop);

  // ===================== Lomakkeet ja napit =====================

  $('add-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('add-input');
    addItem(input.value);
    input.value = '';
    input.focus();
  });

  $('history-filter').addEventListener('input', renderHistory);
  $('finish').addEventListener('click', finishTrip);
  $('clear').addEventListener('click', clearCart);

  // ===================== Päivitys muilta laitteilta =====================

  function poll() {
    if (document.visibilityState === 'visible' && !pending) refresh();
  }
  setInterval(poll, POLL_MS);
  document.addEventListener('visibilitychange', poll);
  window.addEventListener('focus', poll);
  window.addEventListener('online', function () { offline = false; showSync(); poll(); });
  window.addEventListener('offline', function () { offline = true; showSync(); });

  window.addEventListener('hashchange', function () {
    var c = codeInHash();
    if (!c || c === code) return;
    code = c;
    save('kl.code', c);
    state = readCache();
    lastServer = '';
    render();
    refresh();
  });

  // ===================== Käynnistys =====================

  showTab('list');
  applyTexts();
  render();
  measureTop();
  showSync();
  refresh();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(function (err) { console.warn(err); });
  }
})();

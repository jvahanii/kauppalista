// Kauppalista: perheen yhteinen kauppalista.
// Tiedot ovat Supabasessa, ja niihin pääsee vain tietokannan funktioiden kautta
// listakoodilla, jonka vain perhe tietää.
(function () {
  'use strict';

  var CONFIG = window.KAUPPALISTA;
  var STORAGE_CODE = 'kauppalista.code';
  var STORAGE_CACHE = 'kauppalista.cache.';
  var MIN_CODE_LENGTH = 16;
  var POLL_MS = 5000;

  var els = {
    form: document.getElementById('add-form'),
    input: document.getElementById('new-item'),
    status: document.getElementById('status'),
    todoList: document.getElementById('todo-list'),
    todoCount: document.getElementById('todo-count'),
    doneSection: document.getElementById('done-section'),
    doneList: document.getElementById('done-list'),
    doneCount: document.getElementById('done-count'),
    empty: document.getElementById('empty'),
    clearDone: document.getElementById('clear-done'),
    shareOpen: document.getElementById('share-open'),
    shareDialog: document.getElementById('share-dialog'),
    shareLink: document.getElementById('share-link'),
    shareNative: document.getElementById('share-native'),
    shareCopy: document.getElementById('share-copy'),
    joinInput: document.getElementById('join-input'),
    joinButton: document.getElementById('join-button'),
  };

  var code = null;
  var items = [];
  var loaded = false;
  var pending = 0;      // muutoksia matkalla palvelimelle
  var queue = Promise.resolve();
  var loadSeq = 0;      // vanhentuneiden latausten tunnistamiseen
  var pollTimer = null;

  // ---------- Tallennus (localStorage voi puuttua tai heittää virheen) ----------

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* ei haittaa */ }
  }

  // ---------- Listakoodi ----------

  function randomCode() {
    var alphabet = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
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
    var base = window.location.href.split('#')[0];
    return base + '#lista=' + code;
  }

  function useCode(newCode) {
    if (newCode === code) return;
    code = newCode;
    storageSet(STORAGE_CODE, code);
    if (codeFromHash() !== code) {
      window.history.replaceState(null, '', '#lista=' + code);
    }
    var cached = storageGet(STORAGE_CACHE + code);
    items = [];
    loaded = false;
    if (cached) {
      try { items = JSON.parse(cached) || []; loaded = true; } catch (e) { items = []; }
    }
    render();
    refresh();
  }

  function pickInitialCode() {
    return codeFromHash() || (isValidCode(storageGet(STORAGE_CODE)) ? storageGet(STORAGE_CODE) : null) || randomCode();
  }

  // ---------- Tietokanta ----------

  function rpc(name, params) {
    var headers = {
      'apikey': CONFIG.key,
      'Content-Type': 'application/json',
    };
    if (CONFIG.key.indexOf('eyJ') === 0) {
      headers['Authorization'] = 'Bearer ' + CONFIG.key;
    }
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
          var message = data && data.message ? data.message : 'Palvelin vastasi ' + response.status;
          throw new Error(message);
        }
        return data;
      });
    });
  }

  function saveCache() {
    storageSet(STORAGE_CACHE + code, JSON.stringify(items));
  }

  function refresh() {
    if (!code || pending > 0) return Promise.resolve();
    var seq = ++loadSeq;
    var forCode = code;
    return rpc('get_items', { p_code: forCode })
      .then(function (rows) {
        if (seq !== loadSeq || forCode !== code || pending > 0) return;
        var fresh = Array.isArray(rows) ? rows : [];
        var changed = !loaded || JSON.stringify(fresh) !== JSON.stringify(items);
        items = fresh;
        loaded = true;
        setStatus('');
        if (changed) {
          saveCache();
          render();
        }
      })
      .catch(function (error) {
        if (seq !== loadSeq) return;
        showError(error, loaded ? 'Ei yhteyttä. Näytetään viimeksi haettu lista.' : 'Listan haku epäonnistui.');
      });
  }

  // Tekee muutoksen heti näytölle ja lähettää sen palvelimelle.
  // Muutokset lähetetään jonossa yksi kerrallaan, jotta niiden järjestys säilyy.
  // Jos lähetys epäonnistuu, haetaan oikea tila palvelimelta.
  function mutate(apply, request, failText) {
    apply();
    saveCache();
    render();
    pending++;
    loadSeq++;
    var sent = queue.then(request);
    queue = sent.catch(function () {});
    return sent
      .then(function (result) {
        setStatus('');
        return result;
      })
      .catch(function (error) {
        showError(error, failText);
        throw error;
      })
      .finally(function () {
        pending--;
        if (pending === 0) refresh();
      });
  }

  // ---------- Toiminnot ----------

  function addItem(name) {
    var tempId = 'tmp-' + Math.random().toString(36).slice(2);
    var forCode = code;
    return mutate(
      function () {
        items.push({ id: tempId, name: name, done: false, created_at: new Date().toISOString() });
      },
      function () {
        return rpc('add_item', { p_code: forCode, p_name: name }).then(function (newId) {
          items.forEach(function (item) { if (item.id === tempId) item.id = newId; });
          saveCache();
        });
      },
      'Tuotteen lisäys epäonnistui.'
    ).catch(function () {
      items = items.filter(function (item) { return item.id !== tempId; });
      render();
      if (!els.input.value) els.input.value = name;
    });
  }

  function setDone(id, done) {
    var forCode = code;
    mutate(
      function () {
        items.forEach(function (item) { if (item.id === id) item.done = done; });
      },
      function () { return rpc('set_done', { p_code: forCode, p_id: id, p_done: done }); },
      'Muutoksen tallennus epäonnistui.'
    ).catch(function () {});
  }

  function removeItem(id) {
    var forCode = code;
    mutate(
      function () {
        items = items.filter(function (item) { return item.id !== id; });
      },
      function () { return rpc('remove_item', { p_code: forCode, p_id: id }); },
      'Tuotteen poisto epäonnistui.'
    ).catch(function () {});
  }

  function clearDone() {
    var count = items.filter(function (item) { return item.done; }).length;
    if (!count) return;
    if (!window.confirm('Poistetaanko ' + count + ' ostettua tuotetta listalta?')) return;
    var forCode = code;
    mutate(
      function () {
        items = items.filter(function (item) { return !item.done; });
      },
      function () { return rpc('clear_done', { p_code: forCode }); },
      'Ostettujen poisto epäonnistui.'
    ).catch(function () {});
  }

  // ---------- Näyttö ----------

  function setStatus(text, isError) {
    els.status.textContent = text;
    els.status.classList.toggle('error', !!isError);
  }

  function showError(error, text) {
    var offline = !navigator.onLine || (error && error.name === 'TypeError');
    setStatus(offline ? 'Ei verkkoyhteyttä. ' + text : text, true);
  }

  function byCreated(a, b) {
    return String(a.created_at).localeCompare(String(b.created_at));
  }

  function itemRow(item) {
    var li = document.createElement('li');

    var label = document.createElement('label');
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !!item.done;
    box.disabled = String(item.id).indexOf('tmp-') === 0;
    box.addEventListener('change', function () { setDone(item.id, box.checked); });

    var name = document.createElement('span');
    name.className = 'name';
    name.textContent = item.name;

    label.appendChild(box);
    label.appendChild(name);

    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Poista ' + item.name);
    remove.disabled = box.disabled;
    remove.addEventListener('click', function () { removeItem(item.id); });

    li.appendChild(label);
    li.appendChild(remove);
    return li;
  }

  function fill(list, rows) {
    list.textContent = '';
    rows.forEach(function (item) { list.appendChild(itemRow(item)); });
  }

  function render() {
    var todo = items.filter(function (item) { return !item.done; }).sort(byCreated);
    var done = items.filter(function (item) { return item.done; }).sort(byCreated);

    fill(els.todoList, todo);
    fill(els.doneList, done);

    els.todoCount.textContent = todo.length ? '(' + todo.length + ')' : '';
    els.doneCount.textContent = done.length ? '(' + done.length + ')' : '';
    els.empty.hidden = !loaded || todo.length > 0;
    els.doneSection.hidden = done.length === 0;
  }

  // ---------- Jakaminen ----------

  function openShare() {
    els.shareLink.value = shareUrl();
    els.joinInput.value = '';
    els.shareCopy.textContent = 'Kopioi linkki';
    els.shareNative.hidden = typeof navigator.share !== 'function';
    if (typeof els.shareDialog.showModal === 'function') {
      els.shareDialog.showModal();
    } else {
      window.prompt('Listan linkki:', shareUrl());
    }
  }

  function copyLink() {
    var url = shareUrl();
    function done() { els.shareCopy.textContent = 'Kopioitu ✓'; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, fallback);
    } else {
      fallback();
    }
    function fallback() {
      els.shareLink.focus();
      els.shareLink.select();
      try { if (document.execCommand('copy')) done(); } catch (e) { /* valittu teksti jää näkyviin */ }
    }
  }

  function nativeShare() {
    navigator.share({
      title: 'Kauppalista',
      text: 'Meidän yhteinen kauppalista',
      url: shareUrl(),
    }).catch(function () {});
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

  // ---------- Päivitys taustalla ----------

  function startPolling() {
    stopPolling();
    pollTimer = window.setInterval(function () {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
  }

  function stopPolling() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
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

  els.clearDone.addEventListener('click', clearDone);
  els.shareOpen.addEventListener('click', openShare);
  els.shareCopy.addEventListener('click', copyLink);
  els.shareNative.addEventListener('click', nativeShare);
  els.joinButton.addEventListener('click', joinList);
  els.joinInput.addEventListener('input', function () { els.joinInput.setCustomValidity(''); });

  window.addEventListener('hashchange', function () {
    var fromHash = codeFromHash();
    if (fromHash) useCode(fromHash);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') refresh();
  });
  window.addEventListener('online', refresh);
  window.addEventListener('focus', refresh);

  if (!CONFIG || !CONFIG.url || !CONFIG.key) {
    setStatus('Tietokannan asetukset puuttuvat (config.js).', true);
    return;
  }

  useCode(pickInitialCode());
  startPolling();

  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();

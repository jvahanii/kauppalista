(() => {
  'use strict';

  const CFG = window.OSTOSLISTA || window.KAUPPALISTA; // the old name, in case an old config.js is still cached

  // The app used to be called Kauppalista: its saved keys move over once, so nobody is logged out.
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith('kauppalista.')) continue;
    const renamed = `ostoslista.${key.slice('kauppalista.'.length)}`;
    if (localStorage.getItem(renamed) === null) localStorage.setItem(renamed, localStorage.getItem(key));
    localStorage.removeItem(key);
  }

  const LS = {
    secrets: 'ostoslista.secrets', // the secret of every household on this device
    open: 'ostoslista.open', // the secret of the open household
    members: 'ostoslista.members', // household secret -> this person's member id
    names: 'ostoslista.names', // household secret -> its name, to name it also after it is gone
    name: 'ostoslista.name', // the user's own name
    lang: 'ostoslista.lang',
    store: 'ostoslista.store', // + ':' + household secret
    legacyCode: 'ostoslista.code', // before encryption: the open household's plain code
    legacyHouseholds: 'ostoslista.households', // before encryption: plain codes
  };
  const POLL_MS = 4000;
  const NEW_STORE = '__new_store__'; // the "add a new store" choice in the order dropdown
  const NEW_DEPT = '__new_dept__'; // the "add a new department" choice in the item's department dropdown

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
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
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
    document.title = t(onLanding() ? 'landPageTitle' : 'appTitle');
    for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
    for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.placeholder = t(node.dataset.i18nPlaceholder);
    for (const node of document.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
    for (const node of document.querySelectorAll('[data-i18n-title]')) node.title = t(node.dataset.i18nTitle);
  }

  // ------------------------------------------------------------- households
  //
  // A household has a secret: the random string in its secret link (#ruokakunta=<secret>).
  // The secret never leaves the devices of the household's members. From it the browser
  // derives the list code the database knows the household by (a one-way hash) and the
  // key that encrypts every text before it is saved, so the database only ever holds
  // ciphertext that nobody without the link can read.

  function newCode() {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    return b64u(bytes);
  }

  const validCode = (c) => typeof c === 'string' && c.length >= 16 && !/[\s,]/.test(c);

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || 'null');
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  let householdCodes = readJson(LS.secrets, []).filter(validCode); // the secrets of this device's households
  let memberIds = readJson(LS.members, {}); // secret -> this person's member id in that household
  let userName = localStorage.getItem(LS.name) || '';
  const householdNames = readJson(LS.names, {}); // secret -> shared name, or null when the household has none yet
  const householdMembers = {}; // secret -> members as { id, name }, the founder first
  let code = ''; // the secret of the open household

  const storeKey = (c = code) => `${LS.store}:${c}`;
  const loggedIn = () => Boolean(userName && householdCodes.length);

  function saveHouseholds() {
    localStorage.setItem(LS.secrets, JSON.stringify(householdCodes));
    localStorage.setItem(LS.members, JSON.stringify(memberIds));
    saveHouseholdNames();
    if (code) localStorage.setItem(LS.open, code);
    else localStorage.removeItem(LS.open);
    if (userName) localStorage.setItem(LS.name, userName);
    else localStorage.removeItem(LS.name);
  }

  function householdName(c = code) {
    if (householdNames[c]) return householdNames[c];
    return householdCodes.length > 1 ? t('householdNumber', householdCodes.indexOf(c) + 1) : t('defaultHousehold');
  }

  // The household in a secret link (#ruokakunta=<secret>), a link of the version before
  // encryption (#lista=<code>), or a bare secret. The text can be a whole message: the full stop
  // after a link is not part of it, and the last link counts, as a new one may have been pasted
  // after one that did not work.
  function linkIn(text) {
    text = String(text || '').trim();
    const found = text.match(/.*ruokakunta=([\w%-]+)/s);
    const legacy = text.match(/(?:lista|ruokakunnat)=([^&\s,]+)/);
    let value = found ? found[1] : legacy ? legacy[1] : text;
    try { value = decodeURIComponent(value); } catch { /* keep as typed */ }
    return validCode(value) ? { secret: value, legacy: !found && Boolean(legacy) } : null;
  }

  // The secret link alone, without the words around it, or '' when the text has none.
  const linkInMessage = (text) => (text.match(/\S*#(?:ruokakunta|ruokakunnat|lista)=[\w%-]+/) || [''])[0];

  // ------------------------------------------------------------- encryption

  const utf8 = new TextEncoder();
  const fromUtf8 = new TextDecoder();

  function b64u(bytes) {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function unb64u(text) {
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  }

  const keyCache = new Map();

  // The list code, the content key and the name-tag key of a household, all derived from its secret.
  function householdKeys(secret) {
    if (!keyCache.has(secret)) {
      keyCache.set(secret, (async () => {
        const base = await crypto.subtle.importKey('raw', utf8.encode(secret), 'HKDF', false, ['deriveBits', 'deriveKey']);
        // The salt keeps the app's old name: changing it would change every list code and key.
        const hkdf = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: utf8.encode('kauppalista'), info: utf8.encode(info) });
        const codeBits = await crypto.subtle.deriveBits(hkdf('list code'), base, 192);
        const aes = await crypto.subtle.deriveKey(hkdf('content key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        const mac = await crypto.subtle.deriveKey(hkdf('name tag'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
        return { code: `h1${b64u(new Uint8Array(codeBits))}`, aes, mac };
      })());
    }
    return keyCache.get(secret);
  }

  async function encryptText(keys, text) {
    if (text === null || text === undefined || text === '') return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(keys.code) }, keys.aes, utf8.encode(String(text)));
    const out = new Uint8Array(iv.length + sealed.byteLength);
    out.set(iv);
    out.set(new Uint8Array(sealed), iv.length);
    return `e1.${b64u(out)}`;
  }

  // Opens a sealed text; throws when it cannot be opened with these keys.
  async function openSealed(keys, value) {
    if (typeof value !== 'string' || !value.startsWith('e1.')) return value; // nothing to open
    const bytes = unb64u(value.slice(3));
    const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: utf8.encode(keys.code) }, keys.aes, bytes.slice(12));
    return fromUtf8.decode(open);
  }

  async function decryptText(keys, value) {
    try {
      return await openSealed(keys, value);
    } catch {
      return '🔒';
    }
  }

  // Lets the database recognise the same person joining again without learning the name.
  async function nameTag(keys, name) {
    const sig = await crypto.subtle.sign('HMAC', keys.mac, utf8.encode(name.trim().toLowerCase()));
    return b64u(new Uint8Array(sig));
  }

  // Texts are cleaned here, as the database cannot look inside them.
  const LIMITS = { p_name: 100, p_qty: 30, p_member: 40 };
  const SECRET_ARGS = {
    add_item: ['p_name', 'p_qty'],
    update_item: ['p_name', 'p_qty'],
    add_department: ['p_name'],
    rename_department: ['p_name'],
    add_store: ['p_name'],
    rename_store: ['p_name'],
    set_household_name: ['p_name'],
    join_household: ['p_name'],
    create_household: ['p_name', 'p_member'],
    remember_department: ['p_name'],
  };
  const SECRET_FIELDS = {
    get_items: ['name', 'qty', 'department'],
    get_departments: ['name', 'preset'],
    get_stores: ['name'],
    get_history: ['name', 'qty', 'department'],
    get_household: ['name'],
    get_members: ['name'],
    get_product_departments: ['name', 'department'],
  };

  async function openRows(name, keys, rows) {
    if (!Array.isArray(rows)) return rows;
    const fields = SECRET_FIELDS[name];
    // An item's department is stored encrypted too; here it becomes department_id again.
    const openDepartment = async (row) => {
      if (!('department' in row)) return;
      row.department_id = (await decryptText(keys, row.department)) || null;
      delete row.department;
    };
    const openRow = async (row) => {
      for (const f of fields) if (f !== 'department') row[f] = await decryptText(keys, row[f]);
      await openDepartment(row);
      return row;
    };
    if (fields) await Promise.all(rows.map(openRow));
    if (name === 'get_archives') {
      await Promise.all(rows.map(async (a) => {
        a.store_name = await decryptText(keys, a.store_name);
        await Promise.all(a.items.map(async (i) => {
          i.name = await decryptText(keys, i.name);
          i.qty = await decryptText(keys, i.qty);
          await openDepartment(i);
        }));
      }));
    }
    return rows;
  }

  // ---------------------------------------------------------------- backend

  // A phone coming back from sleep or changing networks can leave a request waiting on a dead
  // connection for a minute. Reads are therefore given up after a while and tried again by the
  // polling; the limit grows while they keep timing out, so a slow network gets its data too.
  // Changes have no limit: one that was given up might still have been saved.
  const READ_LIMIT_MS = 8000;
  let readLimit = READ_LIMIT_MS;

  async function callDatabase(name, body) {
    const headers = { apikey: CFG.key, 'Content-Type': 'application/json' };
    if (CFG.key.startsWith('eyJ')) headers.Authorization = `Bearer ${CFG.key}`;
    const reading = name.startsWith('get_') || name === 'needs_sealing';
    const limit = readLimit;
    const control = new AbortController();
    const timer = reading ? setTimeout(() => {
      readLimit = Math.min(limit * 2, 4 * READ_LIMIT_MS);
      control.abort(new Error(`${name} timed out`));
    }, limit) : 0;
    try {
      const res = await fetch(`${CFG.url}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body), signal: control.signal });
      if (!res.ok) {
        let message = `HTTP ${res.status}`;
        try { message = (await res.json()).message || message; } catch { /* keep status */ }
        throw new Error(message);
      }
      const text = await res.text();
      if (reading) readLimit = READ_LIMIT_MS;
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Calls a database function for a household (the open one unless given): texts going in
  // are encrypted and texts coming back decrypted. If the user switches household while
  // the call runs, its result is thrown away as stale.
  async function rpc(name, args = {}, forCode = code) {
    const forOpen = forCode === code;
    if (!forCode) throw Object.assign(new Error('stale'), { stale: true });
    const keys = await householdKeys(forCode);
    const body = { p_code: keys.code, ...args };
    for (const key of SECRET_ARGS[name] || []) {
      const value = body[key] === null || body[key] === undefined ? '' : String(body[key]).trim().slice(0, LIMITS[key] || 60);
      body[key] = await encryptText(keys, value);
    }
    if ('p_department_id' in body) { // which department an item is in is hidden too
      body.p_department = await encryptText(keys, body.p_department_id || '');
      delete body.p_department_id;
    }
    if (Array.isArray(body.p_presets)) body.p_presets = await Promise.all(body.p_presets.map((x) => encryptText(keys, x)));
    const result = await callDatabase(name, body);
    if (forOpen && forCode !== code) throw Object.assign(new Error('stale'), { stale: true });
    return openRows(name, keys, result);
  }

  // Only this device's households, so a forgotten household leaves no name behind.
  function saveHouseholdNames() {
    const names = {};
    for (const c of householdCodes) if (householdNames[c]) names[c] = householdNames[c];
    localStorage.setItem(LS.names, JSON.stringify(names));
  }

  async function loadHouseholdName(c) {
    const rows = await rpc('get_household', {}, c);
    if (!Array.isArray(rows) || !rows.length) return; // gone: its name is still known here
    if (householdNames[c] === rows[0].name) return;
    householdNames[c] = rows[0].name;
    saveHouseholdNames();
  }

  const loadHouseholdNames = () => Promise.all(householdCodes.map((c) => loadHouseholdName(c).catch(() => {})));

  async function loadMembers(c = code) {
    const rows = await rpc('get_members', {}, c);
    const seen = new Set();
    householdMembers[c] = rows.filter((m) => typeof m.name === 'string').filter((m) => {
      const key = m.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((m) => ({ id: m.id, name: m.name }));
    // The user is a member under their own name; an id from an older join is set right. If
    // the household has members but not the user, the founder has removed them.
    const mine = rows.find((m) => m.id === memberIds[c])
      || rows.find((m) => typeof m.name === 'string' && m.name.toLowerCase() === userName.toLowerCase());
    if (mine) {
      if (memberIds[c] !== mine.id) { memberIds[c] = mine.id; saveHouseholds(); }
    } else if (memberIds[c] && rows.length) {
      if (!changingLink) await removedFromHousehold(c, 'removedFromHousehold');
    } else if (memberIds[c] && !changingLink) {
      // No members and no household: its secret link has been changed.
      const household = await rpc('get_household', {}, c);
      if (!household || !household.length) await removedFromHousehold(c, 'householdGone');
    }
  }

  // The founder of a household is its first member (the one who created it, or after they
  // have left, the member who has been there longest). Only the founder removes members.
  const founderId = (c = code) => (householdMembers[c] && householdMembers[c][0] ? householdMembers[c][0].id : null);
  const isFounder = (c = code) => Boolean(memberIds[c]) && founderId(c) === memberIds[c];

  // Joins a household under the user's name; throws `not_found` for a wrong link.
  async function joinWithName(secret, name) {
    const keys = await householdKeys(secret);
    try {
      memberIds[secret] = await rpc('join_household', { p_name: name, p_tag: await nameTag(keys, name) }, secret);
    } catch (err) {
      if (/household_not_found/.test(err.message)) throw Object.assign(new Error('not_found'), { notFound: true });
      throw err;
    }
  }

  // ------------------------------------------- households from before encryption
  //
  // The first versions kept households under a plain code that the database also saw.
  // Such a household is moved to a new secret: its texts are encrypted here and
  // everything is moved under the new code, leaving nothing readable behind.

  function legacyCodes() {
    const codes = readJson(LS.legacyHouseholds, []);
    const single = localStorage.getItem(LS.legacyCode);
    return [...new Set([...(Array.isArray(codes) ? codes : []), single].filter(validCode))]
      .filter((c) => !c.startsWith('h1') && !householdCodes.includes(c));
  }

  async function encryptLegacy(oldCode) {
    const data = await callDatabase('export_household', { p_code: oldCode });
    if (!data || !data.exists) return null;
    const secret = newCode();
    const keys = await householdKeys(secret);
    const seal = (v) => encryptText(keys, v);
    const sealAll = (rows, withQty) => Promise.all(rows.map(async (r) => ({
      id: r.id, name: await seal(r.name), ...(withQty ? { qty: await seal(r.qty) } : {}),
    })));
    await callDatabase('import_encrypted', {
      p_code: oldCode,
      p_new_code: keys.code,
      p_data: {
        name: await seal(data.name),
        departments: await sealAll(data.departments),
        stores: await sealAll(data.stores),
        archives: await sealAll(data.archives),
        items: await sealAll(data.items, true),
      },
    });
    return secret;
  }

  // Returns how many households were moved; ones another device already moved are dropped
  // from this device, and ones that fail for a network error are tried again next time.
  async function migrateLegacy() {
    const old = legacyCodes();
    let left = [];
    let moved = 0;
    for (const oldCode of old) {
      try {
        const secret = await encryptLegacy(oldCode);
        if (!secret) continue;
        householdCodes.push(secret);
        const store = localStorage.getItem(`${LS.store}:${oldCode}`);
        if (store) localStorage.setItem(storeKey(secret), store);
        if (localStorage.getItem(LS.legacyCode) === oldCode) code = secret;
        moved++;
      } catch (err) {
        console.warn('could not encrypt a household', err);
        if (!/household_not_found|household_exists/.test(err.message)) left.push(oldCode);
      }
      localStorage.removeItem(`${LS.store}:${oldCode}`);
    }
    localStorage.removeItem(LS.store); // the very first version's single store choice
    if (left.length) localStorage.setItem(LS.legacyHouseholds, JSON.stringify(left));
    else localStorage.removeItem(LS.legacyHouseholds);
    localStorage.removeItem(LS.legacyCode);
    saveHouseholds();
    return moved;
  }

  // ------------------------------------------------------------------ state

  const state = {
    items: [],
    departments: [],
    stores: [],
    history: [],
    archives: [],
    remembered: new Map(), // product name (lower case) → department chosen for it by hand, null for Other
    storeId: '',
    orderStoreId: '',
    addTarget: '', // the department new items go to, chosen by clicking its heading: its id, 'other' or ''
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

  // The department for a new item: the one the family chose for it by hand, else where it was
  // last time, otherwise a guess from its name.
  function guessDepartment(name) {
    const key = name.trim().toLowerCase();
    if (!key) return null;
    const chosen = chosenDepartment(key);
    if (chosen !== undefined) return chosen;
    const known = state.history.find((h) => h.name.toLowerCase() === key);
    if (known && deptById(known.department_id)) return known.department_id;
    return presetDepartment(name);
  }

  function presetDepartment(name) {
    const preset = Products.guessPreset(name);
    const d = preset && state.departments.find((x) => x.preset === preset);
    return d ? d.id : null;
  }

  // The department chosen by hand for a product: its id, null for Other, or undefined when
  // nothing was chosen or that department has been deleted since.
  function chosenDepartment(name) {
    const key = name.trim().toLowerCase();
    if (!state.remembered.has(key)) return undefined;
    const id = state.remembered.get(key);
    if (!id) return null;
    return deptById(id) ? id : undefined;
  }

  // The department for an item added again: the one chosen for it by hand, else its own, else a guess.
  function departmentFor(name, own) {
    const chosen = chosenDepartment(name);
    if (chosen !== undefined) return chosen;
    return deptById(own) ? own : guessDepartment(name);
  }

  // The department that items from the add field go to, chosen by clicking its heading in the
  // list: its id, null for Other, or undefined when none is chosen (or it has been deleted).
  function addTargetDepartment() {
    if (state.addTarget === 'other') return null;
    return state.addTarget && deptById(state.addTarget) ? state.addTarget : undefined;
  }

  const deptLabel = (id) => `${deptEmoji(id)} ${deptById(id) ? deptName(deptById(id)) : t('other')}`;

  // A department chosen by hand is remembered for the product, for the whole household and
  // also after the item has left the list. The name is recognised by a tag, as it is encrypted.
  async function rememberDepartment(name, departmentId) {
    const key = name.trim().toLowerCase();
    const id = departmentId || null;
    if (!key || (state.remembered.has(key) && state.remembered.get(key) === id)) return;
    state.remembered.set(key, id);
    const keys = await householdKeys(code);
    await rpc('remember_department', { p_tag: await nameTag(keys, `product:${key}`), p_name: name.trim(), p_department_id: id });
  }

  // An item taken off the list without buying it keeps its department for next time, unless a
  // guess from its name would give the same one anyway. A department chosen by hand is never
  // replaced here: only choosing another one by hand changes it.
  function keepDepartment(item) {
    if (state.remembered.has(item.name.trim().toLowerCase())) return Promise.resolve();
    if ((item.department_id || null) === presetDepartment(item.name)) return Promise.resolve();
    return rememberDepartment(item.name, item.department_id);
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
    // An open window covers the page and the messages on it, so then the message is shown in the window.
    const place = $('dialog[open]') || $('.toasts');
    if (node.parentNode !== place) place.prepend(node);
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 3200);
  }

  // A message that stays on screen until it is closed with its ✕ (or the person signs out).
  // Given a household, it also has a button that copies that household's secret link.
  let noticeHousehold = '';
  function notice(message, household = '') {
    noticeHousehold = household;
    $('#noticeText').textContent = message;
    $('#noticeCopy').hidden = !household;
    $('#notice').hidden = false;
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

  const PRESETS = ['produce', 'bread', 'meat', 'dairy', 'frozen', 'dry', 'drinks', 'snacks', 'household', 'hygiene'];

  async function loadDepartments(since) {
    let [departments, stores] = await Promise.all([rpc('get_departments'), rpc('get_stores')]);
    if (!departments.length && since === undefined) {
      // A new household: its ready-made departments are created here, as their names are encrypted.
      await rpc('seed_departments', { p_presets: PRESETS });
      departments = await rpc('get_departments');
    }
    if (outdated(since)) return false;
    stores.sort((a, b) => a.name.localeCompare(b.name, lang)); // names are encrypted, so sorted here
    const changed = JSON.stringify([departments, stores]) !== JSON.stringify([state.departments, state.stores]);
    state.departments = departments;
    state.stores = stores;
    if (state.storeId && !stores.some((s) => s.id === state.storeId)) setStore('');
    return changed;
  }

  // Compares timestamps, newest first; a missing one goes last.
  const newestFirst = (a, b) => (a === b ? 0 : !a ? 1 : !b ? -1 : a < b ? 1 : -1);

  // Past purchases by name, most recently bought first (never bought last). The database
  // cannot group encrypted names, so it sends the rows (newest first) and they are grouped here.
  function groupHistory(rows) {
    const byName = new Map();
    for (const row of rows) {
      const key = row.name.trim().toLowerCase();
      const h = byName.get(key);
      const bought = row.bought_at || null;
      if (h) {
        h.times++;
        h.ids.push(row.id);
        if (bought && (!h.bought_at || bought > h.bought_at)) h.bought_at = bought;
      } else {
        byName.set(key, { name: row.name, qty: row.qty, department_id: row.department_id, times: 1, last_at: row.created_at, bought_at: bought, ids: [row.id] });
      }
    }
    return [...byName.values()]
      .sort((a, b) => newestFirst(a.bought_at, b.bought_at) || b.times - a.times || newestFirst(a.last_at, b.last_at))
      .slice(0, 300);
  }

  async function loadHistory(since) {
    const [rows, chosen] = await Promise.all([rpc('get_history'), rpc('get_product_departments')]);
    const history = groupHistory(rows);
    if (outdated(since)) return false;
    const remembered = new Map(chosen.filter((r) => typeof r.name === 'string')
      .map((r) => [r.name.trim().toLowerCase(), r.department_id || null]));
    const changed = JSON.stringify(history) !== JSON.stringify(state.history)
      || JSON.stringify([...remembered]) !== JSON.stringify([...state.remembered]);
    state.history = history;
    state.remembered = remembered;
    return changed;
  }

  // Households from before department information was hidden still have it in plain
  // form: it is encrypted here and the plain values are removed from the database.
  const sealed = new Set();
  async function sealDepartments(c = code) {
    if (sealed.has(c)) return;
    if (await rpc('needs_sealing', {}, c)) {
      const keys = await householdKeys(c);
      const data = await rpc('export_departments', {}, c);
      await rpc('seal_departments', {
        p_data: {
          departments: await Promise.all(data.departments.map(async (d) => ({ id: d.id, preset: await encryptText(keys, d.preset) }))),
          items: await Promise.all(data.items.map(async (i) => ({ id: i.id, department: await encryptText(keys, i.department_id) }))),
        },
      }, c);
    }
    sealed.add(c);
  }

  let loading = 0; // loads of the whole list under way
  let loadFailed = false; // the last one failed, so the polling tries again

  async function loadAll() {
    loading++;
    try {
      await sealDepartments();
      await loadDepartments();
      await Promise.all([loadItems(), loadHistory()]);
      state.loaded = true;
      loadFailed = false;
      renderAll();
    } catch (err) {
      if (!err.stale) loadFailed = true;
      throw err;
    } finally {
      loading--;
    }
  }

  let pollCount = 0;
  let pollRun = 0; // the number of the newest poll
  let polling = false;
  let unshown = false; // data has been loaded that is not on the screen yet

  function showLoaded() {
    if (!unshown || busy > 0) return;
    unshown = false;
    renderMain();
  }

  // Fetches what others have changed: the items every time, the rest every fifth time. One poll
  // runs at a time, but a `fresh` one (the app came back to the screen or online) starts at once,
  // loads everything and makes an older one, perhaps stuck on a dead connection, outdated.
  async function poll(fresh = false) {
    if (document.hidden || busy > 0 || document.body.classList.contains('is-dragging')) return;
    if (!state.loaded) { // the list could not be loaded when it was opened
      if (code && loadFailed && !loading) await loadAll().catch((err) => console.warn('load failed', err));
      return;
    }
    if (polling && !fresh) return;
    const run = ++pollRun;
    polling = true;
    pollCount++;
    if (fresh) changeCount++;
    const since = changeCount;
    try {
      // Each part is shown as soon as it is here, so a later one that fails cannot hide it.
      if (await loadItems(since)) unshown = true;
      showLoaded();
      if (run === pollRun && (fresh || pollCount % 5 === 0)) {
        const deps = await loadDepartments(since);
        if (deps) unshown = true;
        if (deps && $('#storesDialog').open) renderStoresDialog();
        if (await loadHistory(since)) unshown = true;
        showLoaded();
        const before = JSON.stringify([householdNames[code], householdMembers[code]]);
        await Promise.all([loadHouseholdName(code), loadMembers(code)]);
        if (JSON.stringify([householdNames[code], householdMembers[code]]) !== before) renderHouseholds();
      }
    } catch (err) {
      if (!err.stale) console.warn('poll failed', err);
    } finally {
      if (run === pollRun) polling = false;
    }
  }

  // -------------------------------------------------------------- rendering

  function renderAll() {
    applyStaticTexts();
    if (!$('#loginView').hidden) renderLogin();
    renderHouseholds();
    renderMain();
    if ($('#storesDialog').open) renderStoresDialog();
    if ($('#archiveDialog').open) renderArchives();
  }

  function renderMain() {
    renderStoreSelect();
    renderList();
    renderHistory();
    renderAddTarget();
  }

  // Under the add field: the department new items go to, with a button that lets go of it.
  function renderAddTarget() {
    const id = addTargetDepartment();
    $('#addTarget').hidden = id === undefined;
    $('#addForm').classList.toggle('has-target', id !== undefined);
    if (id !== undefined) $('#addTargetName').textContent = deptLabel(id);
    showAddEmoji();
  }

  // The emoji in the add field: the typed item's own, or the chosen department's.
  function showAddEmoji() {
    const name = $('#addName').value;
    const chosen = addTargetDepartment();
    const id = chosen === undefined ? guessDepartment(name) : chosen;
    $('#addEmoji').textContent = name.trim() ? itemEmoji(name, id) : chosen === undefined ? '🛒' : deptEmoji(chosen);
  }

  // Clicking a department's heading chooses it for new items; clicking it again lets go of it.
  function chooseAddTarget(key) {
    state.addTarget = state.addTarget === key ? '' : key;
    markAddTarget();
    renderAddTarget();
    const id = addTargetDepartment();
    if (id !== undefined) toast(t('deptChosen', deptLabel(id)));
  }

  // Marks the chosen department in the list without redrawing it, so that focus stays put.
  function markAddTarget() {
    for (const section of document.querySelectorAll('#list section.group:not(.bought)')) {
      const on = section.dataset.key === state.addTarget;
      section.classList.toggle('chosen', on);
      const button = section.querySelector('button.group-name');
      button.setAttribute('aria-pressed', String(on));
      button.title = t(on ? 'unchooseDept' : 'chooseDept', button.dataset.name);
    }
  }

  function renderStoreSelect() {
    const select = $('#storeSelect');
    select.replaceChildren(
      el('option', { value: '', text: t('defaultOrder') }),
      ...state.stores.map((s) => el('option', { value: s.id, text: s.name })),
      el('option', { value: NEW_STORE, text: t('newStoreOption') }),
    );
    select.value = state.storeId;
  }

  // The last choice of the store picker adds a new store, which then becomes the chosen one.
  async function pickStore(event) {
    const select = event.target;
    if (select.value !== NEW_STORE) {
      setStore(select.value);
      renderMain();
      return;
    }
    select.value = state.storeId; // until the new store exists
    const name = prompt(t('newStorePrompt'), '');
    if (name && name.trim()) await createStore(name);
  }

  function fillDeptSelect(select, value) {
    select.replaceChildren(
      el('option', { value: '', text: `${Products.departmentEmoji(null)} ${t('other')}` }),
      ...orderedDepartments(state.storeId).map((d) => el('option', { value: d.id, text: `${Products.departmentEmoji(d)} ${deptName(d)}` })),
      el('option', { value: NEW_DEPT, text: t('newDeptOption') }),
    );
    select.value = deptById(value) ? value : '';
    select.dataset.value = select.value;
  }

  // The last choice of the department dropdown adds a new department, which then becomes the
  // chosen one. A name that is already a department chooses that department.
  async function pickNewDepartment(select) {
    select.value = select.dataset.value; // until the new department exists
    const name = (prompt(t('newDeptPrompt'), '') || '').trim();
    if (!name) return null;
    const same = state.departments.find((d) => deptName(d).toLowerCase() === name.toLowerCase());
    const id = same ? same.id : await mutate(async () => {
      const newId = await rpc('add_department', { p_name: name });
      await loadDepartments();
      // It goes last in the store chosen now, as when added in the stores dialog.
      const store = state.stores.find((s) => s.id === state.storeId);
      if (store) {
        const ids = orderedDepartments(store.id).map((d) => d.id);
        await rpc('set_store_order', { p_store_id: store.id, p_ids: ids });
        store.department_ids = ids;
      }
      renderMain();
      return newId;
    });
    if (!id) return null;
    fillDeptSelect(select, id);
    return id;
  }

  const byAdded = (a, b) => a.created_at.localeCompare(b.created_at);
  // Within a department, items with a place in its order come first, in that order; the rest
  // follow, oldest first.
  const byOrder = (a, b) => (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity) || byAdded(a, b);

  // The items still to buy in a department (null for Other), in the order they are shown.
  function departmentItems(id) {
    const home = (item) => (deptById(item.department_id) ? item.department_id : null);
    return state.items.filter((i) => !i.done && home(i) === (id || null)).sort(byOrder);
  }

  // Scrolls a department (null for Other) into view below the add field, which stays at the top
  // of the screen meanwhile. Nothing moves when its heading and first item are already in view.
  function showDepartment(id) {
    const section = $(`#list section.group[data-key="${id || 'other'}"]`);
    if (!section) return;
    const form = $('#addForm').getBoundingClientRect();
    const top = section.getBoundingClientRect().top;
    const end = section.querySelector('.item').getBoundingClientRect().bottom;
    const view = window.visualViewport;
    const bottom = view ? view.offsetTop + view.height : window.innerHeight; // above a phone's keyboard
    if (top >= form.bottom && end <= bottom) return;
    window.scrollTo({
      top: window.scrollY + top - $('.topbar').offsetHeight - form.height - 16,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }

  function renderList() {
    if (document.body.classList.contains('is-dragging')) return; // redrawn after the drop
    const list = $('#list');
    const total = state.items.length;
    const done = state.items.filter((i) => i.done).length;
    $('#progress').textContent = total ? t('progress', done, total) : '';
    $('#listBadge').textContent = total - done || '';
    $('#doneActions').hidden = done === 0;
    $('#finishTrip').hidden = done === 0;
    renderFind();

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
    for (const item of state.items) if (!item.done) (byId.get(item.department_id) || other).items.push(item);
    const bought = {
      name: t('bought'), emoji: '✅', kind: 'bought',
      items: state.items.filter((i) => i.done).sort((a, b) => walkIndex(a) - walkIndex(b) || byAdded(a, b)),
    };
    groups.push(bought);

    const sections = [];
    for (const group of groups) {
      if (!group.items.length) continue;
      if (group !== bought) group.items.sort(byOrder);
      const movable = !group.kind;
      const key = group.kind || group.id;
      const chosen = group !== bought && key === state.addTarget;
      const name = [emojiSpan(group.emoji), group.name];
      sections.push(el('section', { class: `group${group.kind ? ` ${group.kind}` : ' dept'}${chosen ? ' chosen' : ''}`, dataset: { key } },
        el('h2', {},
          group === bought
            ? el('span', { class: 'group-name' }, name)
            : el('button', {
              type: 'button', class: 'group-name', 'aria-pressed': String(chosen),
              title: t(chosen ? 'unchooseDept' : 'chooseDept', group.name), dataset: { name: group.name },
            }, name),
          el('span', { class: 'group-end' },
            el('span', { class: 'count', text: String(group.items.length) }),
            movable ? el('button', { type: 'button', class: 'icon-btn drag-handle', 'aria-label': t('dragHandle', group.name), html: ICON.grip }) : null)),
        el('ul', { class: 'items' }, group.items.map(renderItem)),
      ));
    }
    list.replaceChildren(...sections);
  }

  // ------------------------------------------------- finding an item on the list

  let findActive = ''; // the id of the match that Enter chooses
  let findOpen = false;
  let foundId = ''; // the item just chosen, highlighted for a moment
  let foundTimer = 0;

  // The matches: names that start with the text first, items still to buy before bought ones.
  function findMatches() {
    const query = $('#findItem').value.trim().toLowerCase();
    if (!query) return [];
    const starts = (item) => item.name.toLowerCase().startsWith(query);
    return state.items.filter((i) => i.name.toLowerCase().includes(query))
      .sort((a, b) => a.done - b.done || starts(b) - starts(a) || a.name.localeCompare(b.name, lang));
  }

  // The search field and its matches; the field is there whenever the list has items.
  function renderFind() {
    const input = $('#findItem');
    $('#find').hidden = !state.items.length;
    if (!state.items.length) input.value = '';
    const open = findOpen && Boolean(input.value.trim());
    const matches = open ? findMatches() : [];
    if (!matches.some((i) => i.id === findActive)) findActive = matches.length ? matches[0].id : '';
    $('#findBox').hidden = !open;
    $('#findNone').textContent = open && !matches.length ? t('findNoMatch') : '';
    $('#findResults').replaceChildren(...matches.map((item) => el('li', {
      id: `find-${item.id}`, role: 'option', 'aria-selected': String(item.id === findActive),
      class: item.done ? 'done' : '', dataset: { id: item.id },
    },
    emojiSpan(itemEmoji(item.name, item.department_id)),
    el('span', { class: 'find-name', text: item.name }),
    el('span', { class: 'muted small', text: [item.qty, item.done ? t('findBought') : deptLabel(item.department_id)].filter(Boolean).join(' · ') }))));
    input.setAttribute('aria-expanded', String(open && matches.length > 0));
    if (findActive) input.setAttribute('aria-activedescendant', `find-${findActive}`);
    else input.removeAttribute('aria-activedescendant');
  }

  function closeFind(clear) {
    if (clear) $('#findItem').value = '';
    findOpen = false;
    findActive = '';
    renderFind();
  }

  // Scrolls to the item and highlights it. Its checkbox takes the focus, which also closes a
  // phone's keyboard, so on a computer the space bar then marks the item bought.
  function goToItem(id) {
    const row = $(`#list .item[data-id="${id}"]`);
    if (!row) return;
    closeFind(true);
    for (const other of document.querySelectorAll('#list .item.found')) other.classList.remove('found');
    foundId = id;
    row.classList.add('found');
    clearTimeout(foundTimer);
    foundTimer = setTimeout(() => {
      foundId = '';
      $('#list .item.found')?.classList.remove('found');
    }, 3000);
    row.querySelector('input').focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function bindFind() {
    const input = $('#findItem');
    const results = $('#findResults');
    input.addEventListener('input', () => { findOpen = true; findActive = ''; renderFind(); results.scrollTop = 0; });
    input.addEventListener('focus', () => { findOpen = true; renderFind(); });
    input.addEventListener('blur', () => closeFind(false));
    input.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        if (!input.value) return;
        event.preventDefault();
        closeFind(true);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        findOpen = true;
        renderFind();
        if (findActive) goToItem(findActive);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        findOpen = true;
        const ids = findMatches().map((i) => i.id);
        if (!ids.length) return;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        findActive = ids[(ids.indexOf(findActive) + step + ids.length) % ids.length];
        renderFind();
        document.getElementById(`find-${findActive}`)?.scrollIntoView({ block: 'nearest' });
      }
    });
    // Pressing the matches keeps the focus in the field, so they do not close before the click.
    $('#findBox').addEventListener('mousedown', (event) => event.preventDefault());
    results.addEventListener('click', (event) => {
      const option = event.target.closest('[role="option"]');
      if (option) goToItem(option.dataset.id);
    });
  }

  function renderItem(item) {
    const checkbox = el('input', { type: 'checkbox', checked: item.done, onchange: (e) => toggleDone(item.id, e.target.checked) });
    const steps = stepper(item);
    return el('li', { class: `item${item.done ? ' done' : ''}${item.id === foundId ? ' found' : ''}`, dataset: { id: item.id } },
      el('label', {},
        checkbox,
        emojiSpan(itemEmoji(item.name, item.department_id)),
        el('span', { class: 'name', text: item.name }),
        item.qty && !steps ? el('span', { class: 'qty', text: item.qty }) : null,
      ),
      steps,
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': t('edit', item.name), html: ICON.edit, onclick: () => openEdit(item.id) }),
    );
  }

  // − quantity + beside an item not yet bought, when its quantity is a number (or none, which counts as 1).
  // At the smallest amount − takes the item off the list.
  function stepper(item) {
    if (item.done || stepQty(item.qty, 1) === null) return null;
    const last = stepQty(item.qty, -1) === null;
    return el('span', { class: 'stepper' },
      el('button', {
        type: 'button', class: 'icon-btn step-btn', dataset: { step: '-1' }, html: ICON.minus,
        'aria-label': last ? t('remove', item.name) : t('qtyLess', item.name),
        onclick: () => (last ? removeFromList(item) : changeQty(item, -1)),
      }),
      el('span', { class: `qty${item.qty ? '' : ' implied'}`, text: item.qty || '1', 'aria-live': 'polite' }),
      el('button', {
        type: 'button', class: 'icon-btn step-btn', dataset: { step: '1' }, html: ICON.plus,
        'aria-label': t('qtyMore', item.name), onclick: () => changeQty(item, 1),
      }));
  }

  // Taps are shown at once and saved together once they stop; meanwhile polling waits (busy).
  const qtySaves = new Map();

  function changeQty(item, dir) {
    const qty = stepQty(item.qty, dir);
    if (qty === null) return;
    const refocus = document.activeElement && document.activeElement.classList.contains('step-btn');
    item.qty = qty;
    changeCount++;
    renderList();
    renderHistory();
    if (refocus) $(`.item[data-id="${item.id}"] .step-btn[data-step="${dir}"]`)?.focus();
    if (qtySaves.has(item.id)) clearTimeout(qtySaves.get(item.id));
    else busy++;
    qtySaves.set(item.id, setTimeout(async () => {
      qtySaves.delete(item.id);
      try {
        await mutate(() => rpc('update_item', { p_id: item.id, p_name: item.name, p_qty: item.qty, p_department_id: item.department_id }));
      } finally {
        busy--;
      }
    }, 600));
  }

  async function removeFromList(item) {
    if (qtySaves.has(item.id)) { // a quantity change still waiting to be saved is not needed now
      clearTimeout(qtySaves.get(item.id));
      qtySaves.delete(item.id);
      busy--;
    }
    state.items = state.items.filter((i) => i.id !== item.id);
    renderList();
    renderHistory();
    const ok = await mutate(async () => {
      await rpc('remove_item', { p_id: item.id });
      await keepDepartment(item);
      return true;
    });
    if (ok) toast(t('removedFromList', item.name));
  }

  // "bought today", "bought yesterday", "bought 9.12." or, from another year, "bought 9.12.2025".
  function boughtWhen(at) {
    if (!at) return t('notBought');
    const day = new Date(at);
    const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const daysAgo = Math.round((midnight(new Date()) - midnight(day)) / 86400000);
    if (daysAgo <= 0) return t('boughtToday');
    if (daysAgo === 1) return t('boughtYesterday');
    const sameYear = day.getFullYear() === new Date().getFullYear();
    const date = lang === 'fi'
      ? `${day.getDate()}.${day.getMonth() + 1}.${sameYear ? '' : day.getFullYear()}`
      : day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
    return t('boughtOn', date);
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
    // Items already on the list come first; otherwise the most recently bought first.
    const rows = state.history.filter((h) => !query || h.name.toLowerCase().includes(query))
      .map((h) => ({ h, on: Boolean(activeItem(h.name)) }))
      .sort((a, b) => b.on - a.on)
      .map(({ h }) => h);
    if (!rows.length) {
      list.replaceChildren(el('li', { class: 'muted small', text: t('historyNoMatch') }));
      return;
    }
    list.replaceChildren(...rows.map((h) => {
      const listed = activeItem(h.name);
      const isOn = Boolean(listed);
      const dept = deptById(h.department_id);
      // On the list: where it is in the store. Otherwise: when it was last bought.
      const meta = (isOn
        ? [dept ? deptName(dept) : t('other'), t('onListQty', listed.qty)]
        : [h.qty, boughtWhen(h.bought_at)]).filter(Boolean).join(' · ');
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

  // Steps of a weight or volume for the − and + buttons; other units go one at a time.
  const UNIT_STEPS = { g: 100, kg: 0.5, ml: 100, cl: 10, dl: 1, l: 0.5 };

  // The quantity one step up (dir 1) or down (dir -1) for the − and + buttons.
  // Null when it cannot go lower or is not a number ("iso pussi").
  function stepQty(current, dir) {
    const cur = current && current.trim() ? parseQty(current) : { n: 1, unit: '', comma: false };
    if (!cur) return null;
    const unit = cur.unit.toLowerCase();
    const step = UNIT_STEPS[unit] || 1;
    const n = Math.round((cur.n + dir * step) * 100) / 100;
    if (n <= 0 || (COUNT_UNITS.has(unit) && n < 1)) return null;
    const number = !Number.isInteger(n) && (cur.comma || lang === 'fi') ? String(n).replace('.', ',') : String(n);
    return cur.unit ? `${number} ${cur.unit}` : number;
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

  // With `first`, a new item goes to the top of its department instead of the end.
  async function addItem(name, qty, departmentId, first = false) {
    name = name.trim();
    if (!name) return false;
    const existing = activeItem(name);
    if (existing) return raiseExisting(existing, usualQty(name), qty);
    const ok = await mutate(async () => {
      const id = await rpc('add_item', { p_name: name, p_qty: qty || null, p_department_id: departmentId || null });
      state.items.push({ id, name, qty: qty || null, department_id: departmentId || null, done: false, created_at: new Date().toISOString() });
      const others = first ? departmentItems(departmentId).map((i) => i.id).filter((i) => i !== id) : [];
      if (others.length) orderItems([id, ...others]);
      renderList();
      renderHistory();
      if (others.length) {
        // The item is on the list even if its place cannot be saved.
        await rpc('set_item_order', { p_ids: [id, ...others] }).catch((err) => {
          if (err.stale) throw err;
          console.warn('order not saved', err);
        });
      }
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
    await addItem(h.name, h.qty, departmentFor(h.name, h.department_id));
  }

  // Forgetting an item bought before keeps the department chosen for it by hand.
  async function forgetHistory(h) {
    if (!confirm(t('forgetConfirm', h.name))) return;
    await mutate(async () => {
      await rpc('forget_history', { p_ids: h.ids });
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
      refreshBoughtDates();
    });
  }

  // Finishing a trip gives the bought items their purchase date in Bought before.
  function refreshBoughtDates() {
    loadHistory().then(renderHistory, (err) => console.warn(err));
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
      refreshBoughtDates();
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
    // Remembered when changed in the dialog, or when it is not the one the item would get anyway.
    const chosenByHand = departmentId !== (item.department_id || null) || departmentId !== guessDepartment(name);
    $('#editDialog').close();
    Object.assign(item, { name, qty, department_id: departmentId });
    renderList();
    await mutate(async () => {
      await rpc('update_item', { p_id: item.id, p_name: name, p_qty: qty, p_department_id: departmentId });
      if (chosenByHand) await rememberDepartment(name, departmentId);
      await loadHistory();
      renderHistory();
    });
  }

  async function deleteEdited() {
    const id = editingId;
    const item = state.items.find((i) => i.id === id);
    $('#editDialog').close();
    state.items = state.items.filter((i) => i.id !== id);
    renderList();
    renderHistory();
    await mutate(async () => {
      await rpc('remove_item', { p_id: id });
      if (item) await keepDepartment(item);
    });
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

    renderStoreList();
  }

  // A store's name is edited right in the list; `storeEdit` names the store being edited.
  let storeEdit = null;

  function renderStoreList() {
    if (storeEdit && !state.stores.some((s) => s.id === storeEdit)) storeEdit = null;
    if (storeEdit && $('#storeList .rename-input')) return; // a refresh must not wipe what is being typed
    $('#storeList').replaceChildren(...(state.stores.length
      ? state.stores.map((s) => (s.id === storeEdit
        ? el('li', { class: 'editing' },
          el('input', {
            type: 'text', class: 'rename-input', value: s.name, maxlength: 60, enterkeyhint: 'done',
            'aria-label': t('rename', s.name),
            onkeydown: (e) => {
              if (e.key === 'Enter') { e.preventDefault(); finishStoreRename(true); }
              if (e.key === 'Escape') { e.preventDefault(); finishStoreRename(false); }
            },
            onblur: () => finishStoreRename(true),
          }),
          el('button', {
            type: 'button', class: 'icon-btn', 'aria-label': t('save'), html: ICON.check,
            onmousedown: (e) => e.preventDefault(), // keeps the field focused until the click
            onclick: () => finishStoreRename(true),
          }))
        : el('li', {},
          el('button', { type: 'button', class: 'label store-name', text: s.name, 'aria-label': t('rename', s.name), onclick: () => startStoreRename(s) }),
          el('button', { type: 'button', class: 'icon-btn', 'aria-label': t('rename', s.name), html: ICON.edit, onclick: () => startStoreRename(s) }),
          el('button', { type: 'button', class: 'icon-btn danger', 'aria-label': t('remove', s.name), html: ICON.trash, onclick: () => removeStore(s) }),
        )))
      : [el('li', { class: 'empty-note small', text: t('noStores') })]));
  }

  function startStoreRename(s) {
    storeEdit = s.id;
    renderStoreList();
    const input = $('#storeList .rename-input');
    input.focus();
    input.select();
  }

  async function finishStoreRename(save) {
    if (!storeEdit) return;
    const s = state.stores.find((x) => x.id === storeEdit);
    const input = $('#storeList .rename-input');
    const name = input ? input.value.trim() : '';
    storeEdit = null;
    if (!save || !s || !name || name === s.name) {
      renderStoreList();
      return;
    }
    s.name = name; // shown at once; the reload below confirms it
    renderStoresDialog();
    renderStoreSelect();
    await mutate(async () => {
      await rpc('rename_store', { p_id: s.id, p_name: name });
      await loadDepartments();
      renderStoresDialog();
      renderMain();
    });
  }

  // The departments with items keep the places of departments in the walking order; the ones
  // without items stay where they were ("A B C D", with B empty, dragged to "D A C" → "D B A C").
  function saveListOrder(visibleIds) {
    const full = orderedDepartments(state.storeId).map((d) => d.id);
    const moved = new Set(visibleIds);
    const queue = visibleIds.slice();
    return saveOrder(full.map((id) => (moved.has(id) ? queue.shift() : id)), state.storeId);
  }

  async function saveOrder(ids, storeId = state.orderStoreId) {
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

  async function removeStore(s) {
    if (!confirm(t('deleteStoreConfirm', s.name))) return;
    await mutate(async () => {
      await rpc('remove_store', { p_id: s.id });
      await loadDepartments();
      renderStoresDialog();
      renderMain();
    });
  }

  // Drag and drop with pointer events (works with mouse, touch and pen) plus arrow keys,
  // for the department order in the stores dialog.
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
      onDrop(ids).then(() => list.querySelector(`li[data-id="${row.dataset.id}"] .drag-handle`)?.focus());
    });
  }

  // --------------------------------------------------- dragging in the list
  //
  // A department moves by its heading: at once by the grip, or by a long press (with a mouse,
  // by pressing and moving) anywhere on the heading. An item not yet bought moves the same way
  // by its row, to another place in its department or into another department. Nothing in the
  // list moves while dragging: a copy follows the finger, a line shows where the department or
  // item would go, and another department the item would go to lights up. On the drop
  // everything glides to its new place.

  const LONG_PRESS_MS = 300;
  let listDrag = null; // the drag going on
  let listPress = null; // a press that may turn into a drag

  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const listKey = (node) => (node.matches('li.item') ? `item:${node.dataset.id}` : `group:${node.dataset.key}`);

  // Redraws the list with `update` and lets every department and item glide from where it was
  // to where it is now. `from` can give one of them another starting place: the dropped one
  // starts where its copy was let go.
  function animateList(update, from = new Map()) {
    const list = $('#list');
    const nodes = () => [...list.querySelectorAll('section.group, li.item')];
    const before = new Map(nodes().map((n) => [listKey(n), n.getBoundingClientRect()]));
    update();
    if (reduceMotion()) return;
    const groupShift = new Map();
    for (const node of nodes()) {
      const key = listKey(node);
      const now = node.getBoundingClientRect();
      const real = before.get(key);
      const was = from.get(key) || real;
      if (node.matches('section.group')) groupShift.set(node, real ? [real.left - now.left, real.top - now.top] : [0, 0]);
      if (from.has(key)) { // shows for a moment where the dropped one landed
        node.classList.add('just-dropped');
        node.addEventListener('animationend', () => node.classList.remove('just-dropped'), { once: true });
      }
      if (!was) continue;
      let dx = was.left - now.left;
      let dy = was.top - now.top;
      // An item moves along with its department; only the rest of the way is its own.
      const shift = node.matches('li.item') && groupShift.get(node.closest('section.group'));
      if (shift) { dx -= shift[0]; dy -= shift[1]; }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
    }
  }

  // The copy that follows the finger. A long department is cut short so the list stays in view.
  function dragGhost(kind, source, rect) {
    const copy = source.cloneNode(true);
    copy.classList.remove('pressing', 'drag-source');
    const body = el('div', { class: 'drag-ghost-body' }, kind === 'item' ? el('ul', { class: 'items' }, copy) : copy);
    const ghost = el('div', { class: `drag-ghost ${kind}-ghost`, 'aria-hidden': 'true' }, body,
      kind === 'item' ? el('span', { class: 'drag-badge', hidden: true }) : null);
    ghost.style.width = `${rect.width}px`;
    const tallest = Math.min(window.innerHeight * 0.45, 360);
    if (kind === 'dept' && rect.height > tallest) {
      body.style.maxHeight = `${tallest}px`;
      body.classList.add('clipped');
    }
    document.body.append(ghost);
    return ghost;
  }

  // A click right after a drop is the end of the drag, not a tap on the item.
  function swallowClick() {
    const stop = (event) => { event.preventDefault(); event.stopPropagation(); };
    window.addEventListener('click', stop, true);
    setTimeout(() => window.removeEventListener('click', stop, true), 350);
  }

  function beginListDrag(kind, source, point) {
    if (listDrag) return;
    if (!source.isConnected) { // the list was redrawn during the press
      source = $('#list').querySelector(kind === 'item'
        ? `li.item:not(.done)[data-id="${source.dataset.id}"]`
        : `section.dept[data-key="${source.dataset.key}"]`);
      if (!source) return;
    }
    const list = $('#list');
    const rect = source.getBoundingClientRect();
    const ghost = dragGhost(kind, source, rect);
    const drag = {
      kind, source, ghost, list,
      key: listKey(source),
      home: kind === 'item' ? source.closest('section.group') : null,
      dx: point.clientX - rect.left,
      dy: Math.min(point.clientY - rect.top, ghost.offsetHeight - 12),
      x: point.clientX,
      y: point.clientY,
      pointerId: point.pointerId,
      gap: parseFloat(getComputedStyle(list).rowGap) || 12,
      target: null,
      order: null,
      raf: 0,
    };
    listDrag = drag;
    source.classList.remove('pressing');
    source.classList.add('drag-source');
    document.body.classList.add('is-dragging');
    drag.line = el('div', { class: `drop-line${kind === 'item' ? ' item-line' : ''}`, hidden: true });
    // An item's line is always near the finger, so it is drawn above the copy, not under it.
    (kind === 'item' ? document.body : list).append(drag.line);
    // A short buzz where the phone allows it (only after the page has been tapped once).
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(10);

    const onMove = (ev) => { if (ev.pointerId === drag.pointerId) moveListDrag(ev.clientX, ev.clientY); };
    const onUp = (ev) => {
      if (ev.pointerId !== drag.pointerId) return;
      moveListDrag(ev.clientX, ev.clientY);
      endListDrag(true);
    };
    const onCancel = (ev) => { if (ev.pointerId === drag.pointerId) endListDrag(false); };
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); endListDrag(false); } };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    drag.stop = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(drag.raf);
    };
    moveListDrag(point.clientX, point.clientY);
    drag.raf = requestAnimationFrame(autoScrollList);
  }

  function moveListDrag(x, y) {
    const drag = listDrag;
    if (!drag) return;
    drag.x = x;
    drag.y = y;
    drag.ghost.style.transform = `translate3d(${x - drag.dx}px, ${y - drag.dy}px, 0)`;
    if (drag.kind === 'item') findItemTarget(drag);
    else findDeptPlace(drag);
  }

  // Where an item would go: the department under the finger (not the bought items), and in it
  // before the first other item whose middle is below the finger. In its own department this
  // puts it in another place; another department lights up as well.
  function findItemTarget(drag) {
    const box = drag.list.getBoundingClientRect();
    let target = null;
    if (drag.x > box.left - 48 && drag.x < box.right + 48) {
      let nearest = Infinity;
      for (const group of drag.list.querySelectorAll('section.group:not(.bought)')) {
        const r = group.getBoundingClientRect();
        const away = drag.y < r.top ? r.top - drag.y : drag.y > r.bottom ? drag.y - r.bottom : 0;
        if (away < nearest) { nearest = away; target = group; }
      }
      if (nearest > 40) target = null;
    }
    let order = null;
    let at = 0;
    if (target) {
      const rows = [...target.querySelectorAll('li.item')];
      const others = rows.filter((r) => r !== drag.source);
      let index = others.findIndex((r) => { const b = r.getBoundingClientRect(); return drag.y < b.top + b.height / 2; });
      if (index < 0) index = others.length;
      order = others.map((r) => r.dataset.id);
      order.splice(index, 0, drag.source.dataset.id);
      if (target === drag.home && order.join() === rows.map((r) => r.dataset.id).join()) {
        target = null;
        order = null;
      } else {
        at = index < others.length ? others[index].getBoundingClientRect().top : others[others.length - 1].getBoundingClientRect().bottom;
      }
    }
    drag.order = order;
    drag.line.hidden = !target;
    if (target) Object.assign(drag.line.style, { top: `${at}px`, left: `${box.left}px`, width: `${box.width}px` });
    if (target === drag.target) return;
    if (drag.target) drag.target.classList.remove('drop-target');
    drag.target = target;
    const away = target && target !== drag.home;
    const badge = drag.ghost.querySelector('.drag-badge');
    if (away) {
      target.classList.add('drop-target');
      const words = [...target.querySelector('.group-name').childNodes].map((n) => n.textContent.trim());
      badge.textContent = `→ ${words.filter(Boolean).join(' ')}`;
    }
    badge.hidden = !away;
  }

  // Where a department would go: before the first other department whose middle is below the finger.
  function findDeptPlace(drag) {
    const depts = [...drag.list.querySelectorAll('section.dept')];
    const others = depts.filter((d) => d !== drag.source);
    let index = others.findIndex((d) => { const r = d.getBoundingClientRect(); return drag.y < r.top + r.height / 2; });
    if (index < 0) index = others.length;
    const order = others.map((d) => d.dataset.key);
    order.splice(index, 0, drag.source.dataset.key);
    const unchanged = order.join() === depts.map((d) => d.dataset.key).join();
    drag.order = unchanged ? null : order;
    drag.line.hidden = unchanged;
    if (unchanged) return;
    const at = index < others.length
      ? others[index].getBoundingClientRect().top - drag.gap / 2
      : others[others.length - 1].getBoundingClientRect().bottom + drag.gap / 2;
    drag.line.style.top = `${at - drag.list.getBoundingClientRect().top}px`;
  }

  // Near the top or bottom of the screen the page scrolls, faster the closer the finger is.
  function autoScrollList() {
    const drag = listDrag;
    if (!drag) return;
    const top = Math.max(0, $('.topbar').getBoundingClientRect().bottom);
    const bottom = window.innerHeight;
    const zone = Math.min(80, (bottom - top) / 5);
    let speed = 0;
    if (drag.y < top + zone) speed = -(top + zone - drag.y) / zone;
    else if (drag.y > bottom - zone) speed = (drag.y - (bottom - zone)) / zone;
    if (speed) {
      const was = window.scrollY;
      window.scrollBy(0, Math.round(Math.max(-1, Math.min(1, speed)) * 18));
      if (window.scrollY !== was) moveListDrag(drag.x, drag.y);
    }
    drag.raf = requestAnimationFrame(autoScrollList);
  }

  function endListDrag(drop) {
    const drag = listDrag;
    if (!drag) return;
    listDrag = null;
    drag.stop();
    const letGo = drag.ghost.getBoundingClientRect();
    drag.ghost.remove();
    if (drag.line) drag.line.remove();
    if (drag.target) drag.target.classList.remove('drop-target');
    drag.source.classList.remove('drag-source');
    document.body.classList.remove('is-dragging');
    swallowClick();
    const from = new Map([[drag.key, letGo]]);

    if (drop && drag.kind === 'dept' && drag.order) {
      animateList(() => { saveListOrder(drag.order); }, from);
      return;
    }
    const item = drag.kind === 'item' && state.items.find((i) => `item:${i.id}` === drag.key);
    if (drop && item && drag.target && drag.order) {
      if (drag.target === drag.home) {
        saveItemOrder(drag.order, from);
        return;
      }
      const key = drag.target.dataset.key;
      moveItemToDepartment(item, key === 'other' ? null : key, from, drag.order);
      return;
    }
    animateList(renderList, from); // back to where it was
  }

  // The items of one department in the order given, for the whole household.
  function orderItems(ids) {
    ids.forEach((id, index) => {
      const item = state.items.find((i) => i.id === id);
      if (item) item.sort_order = index + 1;
    });
  }

  async function saveItemOrder(ids, from) {
    animateList(() => {
      orderItems(ids);
      renderList();
    }, from);
    await mutate(() => rpc('set_item_order', { p_ids: ids }));
  }

  // An item dragged to another department stays there, in the place it was dropped, and its
  // department is remembered for the whole household like one chosen with the pencil.
  async function moveItemToDepartment(item, departmentId, from, order = null) {
    if ((item.department_id || null) === departmentId) return;
    animateList(() => {
      item.department_id = departmentId;
      if (order) orderItems(order);
      renderList();
    }, from);
    const dept = deptById(departmentId);
    toast(t('movedTo', item.name, dept ? deptName(dept) : t('other')));
    await mutate(async () => {
      await rpc('update_item', { p_id: item.id, p_name: item.name, p_qty: item.qty, p_department_id: departmentId });
      if (order) await rpc('set_item_order', { p_ids: order });
      await rememberDepartment(item.name, departmentId);
      await loadHistory();
      renderHistory();
    });
  }

  function bindListDrag() {
    const list = $('#list');

    list.addEventListener('pointerdown', (event) => {
      if (listDrag || listPress || event.button > 0 || !event.isPrimary) return;
      const heading = event.target.closest('section.dept > h2');
      const row = event.target.closest('li.item:not(.done)');
      let kind = null;
      let source = null;
      if (heading) { kind = 'dept'; source = heading.parentElement; }
      else if (row && !event.target.closest('button')) { kind = 'item'; source = row; }
      if (!source) return;
      if (event.target.closest('.drag-handle')) { // the grip lifts at once
        event.preventDefault();
        beginListDrag(kind, source, event);
        return;
      }

      // A mouse drags once it moves; a finger after holding still for a moment, so that
      // scrolling the list still works.
      const press = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, mouse: event.pointerType === 'mouse' };
      listPress = press;
      const stop = () => {
        clearTimeout(press.timer);
        clearTimeout(press.hint);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        source.classList.remove('pressing');
        if (listPress === press) listPress = null;
      };
      const onMove = (ev) => {
        if (ev.pointerId !== press.pointerId) return;
        const moved = Math.hypot(ev.clientX - press.x, ev.clientY - press.y);
        if (press.mouse && moved > 6) {
          stop();
          beginListDrag(kind, source, ev);
        } else if (!press.mouse) {
          if (moved > 10) stop(); // a scroll
          else { press.cx = ev.clientX; press.cy = ev.clientY; }
        }
      };
      if (!press.mouse) {
        press.hint = setTimeout(() => source.classList.add('pressing'), 120);
        press.timer = setTimeout(() => {
          const point = { clientX: press.cx ?? press.x, clientY: press.cy ?? press.y, pointerId: press.pointerId };
          stop();
          beginListDrag(kind, source, point);
        }, LONG_PRESS_MS);
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    });

    // Clicking a heading (not its grip) chooses the department for new items. A click that ends
    // a drag never gets here: swallowClick stops it. On a touch screen the add field then takes
    // the focus, so the keyboard opens for typing the new item (a phone has no keys to press
    // first); this has to happen within the tap, or the phone does not open the keyboard.
    list.addEventListener('click', (event) => {
      const heading = event.target.closest('section.group:not(.bought) > h2');
      if (!heading || event.target.closest('.drag-handle')) return;
      chooseAddTarget(heading.parentElement.dataset.key);
      if (addTargetDepartment() !== undefined && matchMedia('(hover: none) and (pointer: coarse)').matches) $('#addName').focus({ preventScroll: true });
    });

    // With a department chosen for new items, typing anywhere outside a field starts a new item:
    // the add field takes the focus, and the key that was pressed goes into it.
    // Escape lets go of the chosen department, unless it closes something else first.
    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') {
        if (listDrag || addTargetDepartment() === undefined || document.querySelector('dialog[open]')) return;
        if ($('#openMenu').getAttribute('aria-expanded') === 'true' || !$('#loginView').hidden) return;
        chooseAddTarget(state.addTarget);
        return;
      }
      if (event.key.length !== 1 || event.key === ' ' || listDrag) return;
      if (addTargetDepartment() === undefined || !loggedIn() || !$('#loginView').hidden) return;
      if (document.querySelector('dialog[open]')) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
      if ($('.layout').dataset.view !== 'list') setView('list');
      $('#addName').focus({ preventScroll: true });
    });

    // While dragging with a finger the page must not scroll under it.
    document.addEventListener('touchmove', (event) => { if (listDrag) event.preventDefault(); }, { passive: false });
    list.addEventListener('contextmenu', (event) => { if (listDrag || listPress) event.preventDefault(); });

    // Alt + up or down arrow moves an item not yet bought within its department.
    list.addEventListener('keydown', (event) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
      const row = event.target.closest('li.item:not(.done)');
      if (!row || listDrag) return;
      event.preventDefault();
      const ids = [...row.parentElement.children].map((r) => r.dataset.id);
      const from = ids.indexOf(row.dataset.id);
      const to = event.key === 'ArrowUp' ? from - 1 : from + 1;
      if (to < 0 || to >= ids.length) return;
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      const focused = event.target.matches('input') ? 'input' : null;
      saveItemOrder(ids);
      const moved = list.querySelector(`li.item[data-id="${row.dataset.id}"]`);
      (focused && moved?.querySelector(focused))?.focus();
    });

    // Arrow keys on a department's grip move it up or down.
    list.addEventListener('keydown', (event) => {
      const handle = event.target.closest('section.dept .drag-handle');
      if (!handle || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
      event.preventDefault();
      const ids = [...list.querySelectorAll('section.dept')].map((d) => d.dataset.key);
      const key = handle.closest('section.dept').dataset.key;
      const from = ids.indexOf(key);
      const to = event.key === 'ArrowUp' ? from - 1 : from + 1;
      if (to < 0 || to >= ids.length) return;
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      animateList(() => { saveListOrder(ids); });
      list.querySelector(`section.dept[data-key="${key}"] .drag-handle`)?.focus();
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
        await rpc('add_item', { p_name: i.name, p_qty: i.qty, p_department_id: departmentFor(i.name, i.department_id) });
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

  // ------------------------------------------------------ add many at once

  let importItems = [];
  let importFetch = 0; // which recipe fetch is the latest; an older one's result is dropped

  const WEB_ADDRESS = /^https?:\/\/\S+$/i;

  function openImport(text = '') {
    importFetch++;
    importStatus('');
    $('#importText').readOnly = false;
    $('#importText').value = text;
    readImport();
    if (!$('#importDialog').open) $('#importDialog').showModal();
    if (!text) $('#importText').focus();
  }

  function importStatus(message, problem = false) {
    $('#importStatus').textContent = message;
    $('#importStatus').classList.toggle('problem', problem);
    $('#importStatus').hidden = !message;
  }

  // A pasted web address is read as a recipe page: the recipe function fetches the page and
  // gives back its ingredient lines, which are then read like a pasted recipe.
  async function importFromLink(address) {
    openImport();
    const run = importFetch;
    importStatus(t('importFetching'));
    $('#importText').readOnly = true;
    let message = t('importFetchFailed');
    let problem = true;
    try {
      const res = await fetch(`${CFG.url}/functions/v1/recipe`, {
        method: 'POST',
        headers: { apikey: CFG.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: address.replace(/#.*$/, '') }), // a household's secret is after the #
      });
      const data = await res.json().catch(() => ({}));
      if (run !== importFetch) return;
      if (res.ok && Array.isArray(data.ingredients) && data.ingredients.length) {
        $('#importText').value = data.ingredients.join('\n');
        readImport();
        message = data.title ? t('importFrom', data.title) : '';
        problem = false;
      } else if (res.status === 404) {
        message = t('importNoRecipe');
      }
    } catch (err) {
      console.warn(err);
    }
    if (run !== importFetch) return;
    $('#importText').readOnly = false;
    importStatus(message, problem);
    if (problem) $('#importText').focus();
  }

  // Reads the pasted recipe or list into rows to check and correct before adding them.
  function readImport() {
    const known = new Set([...state.history.map((h) => h.name), ...state.items.map((i) => i.name)]);
    importItems = Recipe.parse($('#importText').value, {
      known: [...known],
      finnish: lang === 'fi',
      comma: lang === 'fi',
      knows: Products.knows,
      isFood: (name) => Boolean(Products.guessPreset(name)),
    });
    renderImport();
  }

  function renderImport() {
    $('#importRows').replaceChildren(...importItems.map((item) => {
      const emoji = emojiSpan(itemEmoji(item.name, guessDepartment(item.name)));
      const box = el('input', { type: 'checkbox', 'aria-label': t('importInclude', item.name) });
      const name = el('input', { type: 'text', class: 'import-name', maxlength: '100', 'aria-label': t('importName') });
      const qty = el('input', { type: 'text', class: 'import-qty', maxlength: '30', placeholder: t('qtyPlaceholder'), 'aria-label': t('importQty') });
      const row = el('li', { class: item.include ? '' : 'off' }, box, emoji, name, qty);
      box.checked = item.include;
      name.value = item.name;
      qty.value = item.qty;
      box.addEventListener('change', () => {
        item.include = box.checked;
        row.classList.toggle('off', !box.checked);
        countImport();
      });
      name.addEventListener('input', () => {
        item.name = name.value;
        emoji.textContent = itemEmoji(name.value, guessDepartment(name.value));
        box.setAttribute('aria-label', t('importInclude', name.value));
        countImport();
      });
      qty.addEventListener('input', () => { item.qty = qty.value; });
      return row;
    }));
    countImport();
  }

  const importChosen = () => importItems.filter((i) => i.include && i.name.trim())
    .map((i) => ({ name: i.name.trim(), qty: i.qty.trim() || null }));

  function countImport() {
    const n = importChosen().length;
    $('#importAdd').textContent = t('importAdd', n);
    $('#importAdd').disabled = n === 0;
  }

  // Adds the chosen rows like the add form does: an item already on the list gets more.
  async function addImported(event) {
    event.preventDefault();
    const chosen = importChosen();
    if (!chosen.length) return;
    $('#importDialog').close();
    await mutate(async () => {
      let added = 0;
      for (const { name, qty } of chosen) {
        const existing = activeItem(name);
        if (existing) {
          const raised = raiseQty(existing.qty, usualQty(name), qty);
          if (raised === null) continue;
          existing.qty = raised;
          await rpc('update_item', { p_id: existing.id, p_name: existing.name, p_qty: raised, p_department_id: existing.department_id });
        } else {
          const departmentId = guessDepartment(name);
          const id = await rpc('add_item', { p_name: name, p_qty: qty, p_department_id: departmentId });
          state.items.push({ id, name, qty, department_id: departmentId, done: false, created_at: new Date().toISOString() });
        }
        added++;
      }
      await Promise.all([loadItems(), loadHistory()]);
      renderMain();
      toast(t('addedN', added));
    });
  }

  // ----------------------------------------------------------------- share

  // The household's secret link: the secret travels after #, which browsers never send to a server.
  function shareUrl(c = code) {
    return `${location.origin}${location.pathname}#ruokakunta=${encodeURIComponent(c)}`;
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
    if (!code) return;
    $('#householdName').textContent = householdName();
    $('#copyInviteLink').textContent = t('copyInviteLink', householdName());
    $('#openHouseholds').setAttribute('aria-label', `${t('switchHousehold')}: ${householdName()}`);
    $('#signedInAs').textContent = t('signedInAs', userName);
    $('#joinAs').textContent = t('joinAs', userName);
    $('#membersTitle').textContent = t('membersOf', householdName());
    const members = householdMembers[code];
    const founder = isFounder();
    $('#memberList').replaceChildren(...(members || []).map((m) => {
      const me = m.id === memberIds[code];
      return el('li', { class: me ? 'me' : '' },
        el('span', { class: 'emoji', 'aria-hidden': 'true', text: '🙂' }),
        m.name,
        m.id === founderId() ? el('span', { class: 'muted small', text: `(${t('founder')})` }) : null,
        founder && !me ? el('button', {
          type: 'button', class: 'icon-btn member-remove', 'aria-label': t('removeMember', m.name), title: t('removeMember', m.name),
          html: ICON.close, onclick: () => removeMember(m),
        }) : null);
    }));
    $('#membersFounderText').hidden = !founder || !members || members.length < 2;
    $('#changeLink').hidden = !founder;
    renderMemberBar(members && members.map((m) => m.name));
    if (!$('#householdsDialog').open) return;
    const twins = sameNamed();
    $('#householdList').replaceChildren(...householdCodes.map((c) => {
      const name = householdName(c);
      const isOpen = c === code;
      const who = twins.includes(c) && householdMembers[c] ? householdMembers[c].map((m) => m.name).join(', ') : '';
      return el('li', { class: isOpen ? 'current' : '' },
        el('button', { type: 'button', class: 'household-pick', 'aria-current': isOpen ? 'true' : null, onclick: () => pickHousehold(c) },
          el('span', { class: 'emoji', 'aria-hidden': 'true', text: '🏠' }),
          el('span', { class: 'label' }, name, who ? el('span', { class: 'muted small', text: who }) : null),
          isOpen ? el('span', { class: 'current-mark', html: ICON.check, title: t('openNow') }) : null,
        ),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': t('rename', name), html: ICON.edit, onclick: () => renameHousehold(c) }),
        el('button', { type: 'button', class: 'icon-btn danger', 'aria-label': t('leave', name), html: ICON.leave, onclick: () => leaveHousehold(c) }),
      );
    }));
  }

  // Every member of the open household, shown in the main view; the user's own name first.
  function renderMemberBar(members) {
    const bar = $('#memberBar');
    bar.hidden = !members || !members.length;
    if (bar.hidden) return;
    const isMe = (n) => n.toLowerCase() === userName.toLowerCase();
    const ordered = [...members.filter(isMe), ...members.filter((n) => !isMe(n))];
    bar.setAttribute('aria-label', t('membersOf', householdName()));
    $('#memberBarList').replaceChildren(...ordered.map((n) => el('li', { class: isMe(n) ? 'me' : '' },
      el('span', { class: 'emoji', 'aria-hidden': 'true', text: '🙂' }),
      n,
      isMe(n) ? el('span', { class: 'muted small', text: `(${t('you')})` }) : null)));
  }

  // Under the list of households, a row for joining one and a row for creating one open their
  // form, one at a time. The field gets the focus at once, which also opens a phone's keyboard.
  function openHouseholdForm(opened) {
    for (const row of document.querySelectorAll('.add-household-btn')) {
      const form = document.getElementById(row.getAttribute('aria-controls'));
      row.setAttribute('aria-expanded', String(row === opened));
      form.hidden = row !== opened;
    }
    if (opened) $('input', opened.parentNode).focus();
  }

  // Everyone's first household is called Koti, so joining another can bring a second one of the
  // same name. Such households are told apart by their members.
  const sameNamed = () => householdCodes.filter((c) => householdCodes.some((x) => x !== c && householdName(x) === householdName(c)));

  async function openHouseholds() {
    openHouseholdForm(null);
    $('#joinForm').reset();
    $('#newHouseholdForm').reset();
    $('#joinError').hidden = true;
    $('#householdsDialog').showModal();
    renderHouseholds();
    const membersOf = [...new Set([code, ...sameNamed()])];
    await Promise.all([loadHouseholdNames(), ...membersOf.map((c) => loadMembers(c).catch(() => {}))]);
    renderHouseholds();
  }

  // Opens another household: its own list, stores, departments, past lists and suggestions.
  async function switchHousehold(c) {
    if (c === code) return;
    code = c;
    saveHouseholds();
    Object.assign(state, {
      items: [], departments: [], stores: [], history: [], archives: [], remembered: new Map(),
      storeId: localStorage.getItem(storeKey()) || '', orderStoreId: '', addTarget: '', loaded: false,
    });
    $('#historySearch').value = '';
    renderAll();
    try {
      await Promise.all([loadAll(), loadHouseholdName(c).then(renderHouseholds), loadMembers(c).then(renderHouseholds)]);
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

  // A new household with a new secret; its creator is its first member.
  async function newHousehold(householdLabel, person) {
    const c = newCode();
    const keys = await householdKeys(c);
    memberIds[c] = await rpc('create_household', { p_name: householdLabel, p_member: person, p_tag: await nameTag(keys, person) }, c);
    householdNames[c] = householdLabel.trim();
    householdCodes.push(c);
    return c;
  }

  async function createHousehold(event) {
    event.preventDefault();
    const name = $('#newHouseholdName').value.trim();
    if (!name) return;
    await mutate(async () => {
      const c = await newHousehold(name, userName);
      $('#newHouseholdName').value = '';
      $('#householdsDialog').close();
      await switchHousehold(c);
      notice(t('created', name), c);
    });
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

  // The founder removes a member. The member's device notices it and forgets the household.
  async function removeMember(m) {
    if (!isFounder() || m.id === memberIds[code]) return;
    if (!confirm(t('removeMemberConfirm', m.name, householdName()))) return;
    await mutate(async () => {
      await rpc('remove_member', { p_id: m.id });
      await loadMembers();
      renderHouseholds();
      toast(t('memberRemoved', m.name));
    });
    if (confirm(t('changeLinkAfterRemove', m.name))) await changeSecretLink(false);
  }

  // ------------------------------------------------- changing the secret link
  //
  // A new secret gives the household a new list code and new keys. Every text is opened with
  // the old key and sealed with the new one in this browser, and the database moves all rows
  // to the new code at once. The old link stops working on every device; a member joins
  // again with the new link and is recognised by their name.

  let changingLink = false;

  async function changeSecretLink(ask = true) {
    if (!isFounder() || changingLink) return;
    if (ask && !confirm(t('changeLinkConfirm', householdName()))) return;
    const oldSecret = code;
    const newSecret = newCode();
    changingLink = true;
    busy++;
    try {
      const from = await householdKeys(oldSecret);
      const to = await householdKeys(newSecret);
      const raw = await callDatabase('export_sealed', { p_code: from.code });
      const reseal = async (value) => (value === null || value === undefined || value === ''
        ? null : encryptText(to, await openSealed(from, value)));
      const data = {
        name: await reseal(raw.name),
        departments: await Promise.all(raw.departments.map(async (d) => ({ id: d.id, name: await reseal(d.name), preset: await reseal(d.preset) }))),
        stores: await Promise.all(raw.stores.map(async (s) => ({ id: s.id, name: await reseal(s.name) }))),
        archives: await Promise.all(raw.archives.map(async (a) => ({ id: a.id, store_name: await reseal(a.store_name) }))),
        items: await Promise.all(raw.items.map(async (i) => ({
          id: i.id, name: await reseal(i.name), qty: await reseal(i.qty), department: await reseal(i.department),
        }))),
        members: await Promise.all(raw.members.map(async (m) => {
          const name = await openSealed(from, m.name);
          return { id: m.id, name: await encryptText(to, name), tag: await nameTag(to, name) };
        })),
        product_departments: await Promise.all(raw.product_departments.map(async (p) => {
          const name = await openSealed(from, p.name);
          return {
            old_tag: p.tag, tag: await nameTag(to, `product:${name.trim().toLowerCase()}`),
            name: await encryptText(to, name), department: await reseal(p.department),
          };
        })),
      };
      await callDatabase('rekey_household', { p_code: from.code, p_new_code: to.code, p_data: data });
    } catch (err) {
      console.error(err);
      toast(t('changeLinkFailed'));
      changingLink = false;
      busy--;
      return;
    }

    // The household is the same, under its new secret on this device.
    householdCodes[householdCodes.indexOf(oldSecret)] = newSecret;
    for (const map of [memberIds, householdNames, householdMembers]) {
      if (oldSecret in map) map[newSecret] = map[oldSecret];
      delete map[oldSecret];
    }
    const storeChoice = localStorage.getItem(storeKey(oldSecret));
    if (storeChoice) localStorage.setItem(storeKey(newSecret), storeChoice);
    localStorage.removeItem(storeKey(oldSecret));
    code = newSecret;
    saveHouseholds();
    changingLink = false;
    busy--;
    changeCount++;
    await loadAll().catch(() => {});
    await loadMembers().catch(() => {});
    renderAll();
    renderHouseholds();
    if ($('#householdsDialog').open) $('#householdsDialog').close();
    openShare();
    toast(t('linkChanged'));
  }

  // This device's user was removed from a household by its founder: it is forgotten here.
  async function removedFromHousehold(c, message) {
    if (!householdCodes.includes(c)) return;
    const name = householdName(c);
    delete memberIds[c];
    forgetHousehold(c);
    alert(t(message, name));
    if (!householdCodes.length) {
      if ($('#householdsDialog').open) $('#householdsDialog').close();
      code = '';
      state.loaded = false;
      saveHouseholds();
      showLogin('join');
      return;
    }
    if (c === code) {
      code = '';
      await switchHousehold(householdCodes[0]);
    } else {
      saveHouseholds();
    }
    renderHouseholds();
  }

  // Forgets a household on this device and removes the user from its members.
  // Its list stays for the other members.
  function forgetHousehold(c) {
    householdCodes = householdCodes.filter((x) => x !== c);
    localStorage.removeItem(storeKey(c));
    delete householdNames[c];
    delete householdMembers[c];
    delete memberIds[c];
  }

  async function leaveHousehold(c) {
    if (!confirm(t('leaveConfirm', householdName(c)))) return;
    if (memberIds[c]) await rpc('remove_member', { p_id: memberIds[c] }, c).catch((err) => console.warn(err));
    forgetHousehold(c);
    if (!householdCodes.length) {
      $('#householdsDialog').close();
      code = '';
      state.loaded = false;
      saveHouseholds();
      showLogin('join');
      return;
    }
    if (c === code) {
      code = '';
      await switchHousehold(householdCodes[0]);
    } else {
      saveHouseholds();
    }
    renderHouseholds();
  }

  // Logging out forgets every household and the name on this device; the members stay.
  function logOut() {
    if (!confirm(t('logOutConfirm'))) return;
    for (const c of [...householdCodes]) forgetHousehold(c);
    code = '';
    state.loaded = false;
    userName = '';
    saveHouseholds();
    $('#householdsDialog').close();
    showLogin('join');
  }

  // ------------------------------------------------------------------ login
  //
  // Joining happens here: the person's own name and the household's secret link.
  // 'join': the name, the link and a new household as the other choice.
  // 'name': households from before names, only the name is missing.

  let loginMode = 'join';

  // The start page is a landing page for a newcomer: no household on this device and no
  // invite link. Someone joining with a link sees only the card.
  const onLanding = () => !$('#loginView').hidden && $('#loginView').classList.contains('landing');

  function showLogin(mode, link = '') {
    loginMode = mode;
    $('#notice').hidden = true;
    const landing = mode === 'join' && !link && !loggedIn();
    document.body.classList.add('logged-out');
    $('#loginView').classList.toggle('landing', landing);
    $('#loginView').hidden = false;
    $('#loginName').value = userName;
    $('#loginLink').value = link;
    $('#loginError').hidden = true;
    applyStaticTexts();
    renderLogin();
    if (landing) return; // the page starts from the top; "Aloita" takes the visitor to the card
    (userName && mode === 'join' && !link ? $('#loginLink') : userName && link ? $('#loginSubmit') : $('#loginName')).focus();
  }

  function renderLogin() {
    const mode = loginMode;
    if (onLanding()) {
      $('#loginTitle').textContent = t('landCardTitle');
      renderLandingPhone();
    }
    $('#loginIntro').textContent = t(mode === 'name' ? 'loginIntroName' : 'loginIntro');
    $('#loginLinkField').hidden = mode === 'name';
    const hasLink = Boolean($('#loginLink').value.trim());
    $('#loginSubmit').textContent = t(mode === 'name' ? 'continue' : hasLink ? 'loginJoin' : 'loginStart');
    $('#loginCancel').hidden = !loggedIn();
    clearTimeout(memberLookupTimer);
    memberLookupTimer = setTimeout(renderLoginMembers, 250);
  }

  // With a secret link on the login page, the household's members are shown, so someone
  // joining on another device of their own picks their name and stays the same member.
  let memberLookupTimer = 0;
  let memberLookup = 0;

  async function renderLoginMembers() {
    const box = $('#loginMembers');
    const link = loginMode === 'name' ? null : linkIn($('#loginLink').value);
    const ticket = ++memberLookup;
    if (!link || link.legacy) {
      box.hidden = true;
      return;
    }
    try {
      const [members, household] = await Promise.all([
        rpc('get_members', {}, link.secret),
        rpc('get_household', {}, link.secret),
      ]);
      if (ticket !== memberLookup) return;
      const seen = new Set();
      const names = members.map((m) => m.name).filter((n) => {
        const key = String(n || '').toLowerCase();
        if (!key || n === '🔒' || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      box.hidden = !names.length;
      if (!names.length) return;
      const shownName = household && household[0] && household[0].name !== '🔒' ? household[0].name : null;
      $('#loginMembersTitle').textContent = t('loginMembersTitle', shownName);
      $('#loginMemberPicks').replaceChildren(...names.map((n) => el('button', {
        type: 'button', class: 'btn member-pick', text: n,
        onclick: () => {
          $('#loginName').value = n;
          $('#loginForm').requestSubmit();
        },
      })));
    } catch (err) {
      if (ticket === memberLookup) box.hidden = true;
      console.warn('members', err);
    }
  }

  function hideLogin() {
    const fromLanding = onLanding();
    document.body.classList.remove('logged-out');
    $('#loginView').hidden = true;
    $('#loginView').classList.remove('landing');
    if (fromLanding) window.scrollTo(0, 0); // the list starts from the top, not where the landing page was scrolled
  }

  // The phone on the landing page shows a list as the app draws it, in the page's language.
  const LANDING_LIST = [
    ['produce', [['🍌', 'Banaanit', 'Bananas', '6 kpl', '6 pcs'], ['🥒', 'Kurkku', 'Cucumber'], ['🍅', 'Tomaatit', 'Tomatoes', '500 g', '500 g']]],
    ['bread', [['🍞', 'Ruisleipä', 'Rye bread']]],
    ['dairy', [['🥛', 'Maito', 'Milk', '2', '2'], ['🧀', 'Juusto', 'Cheese']]],
    ['frozen', [['🫐', 'Mustikat', 'Blueberries', '250 g', '250 g']]],
  ];

  function renderLandingPhone() {
    const en = lang === 'en';
    const row = ([emoji, fi, english, qtyFi, qtyEn], done = false) => el('div', { class: `mock-item${done ? ' done' : ''}` },
      el('span', { class: 'mock-box' }),
      el('span', { text: emoji }),
      el('span', { class: 'mock-name', text: en ? english : fi }),
      qtyFi ? el('span', { class: 'mock-qty', text: en ? qtyEn : qtyFi }) : null);
    const group = (emoji, name, rows, kind = '') => el('div', { class: `mock-group ${kind}` },
      el('h4', {}, el('span', { text: `${emoji} ${name}` }), el('span', { text: String(rows.length) })),
      rows);
    $('#landingMock').replaceChildren(
      el('div', { class: 'mock-row' },
        el('span', { class: 'mock-chip soft', text: `🏠 ${t('firstHousehold')} ▾` }),
        el('span', { class: 'mock-chip', text: `${t('landMockStore')} ▾` })),
      el('div', { class: 'mock-row' },
        el('span', { text: '👥' }),
        el('span', { class: 'mock-member me', text: `Liisa (${t('you')})` }),
        el('span', { class: 'mock-member', text: 'Matti' }),
        el('span', { class: 'mock-member', text: 'Aino' })),
      el('div', { class: 'mock-pane' },
        el('div', { class: 'mock-add' }, el('span', { class: 'mock-input', text: `🛒 ${t('addPlaceholder')}` }), el('span', { class: 'mock-plus', text: '+' })),
        LANDING_LIST.map(([preset, items]) => group(Products.departmentEmoji({ preset }), t('dept')[preset], items.map((i) => row(i)))),
        group('✅', t('bought'), [row(['☕', 'Kahvi', 'Coffee'], true)], 'bought')));
  }

  function loginError(message) {
    $('#loginError').textContent = message;
    $('#loginError').hidden = false;
  }

  function loginBusy(on) {
    for (const node of document.querySelectorAll('#loginView button, #loginView input')) node.disabled = on;
  }

  // Leaves the login page into a household, loading it from scratch.
  async function enterApp(open) {
    hideLogin();
    code = '';
    await switchHousehold(open);
  }

  async function submitLogin(event) {
    event.preventDefault();
    const name = $('#loginName').value.trim();
    if (!name) {
      $('#loginName').reportValidity();
      return;
    }
    loginBusy(true);
    try {
      if (loginMode === 'name') {
        for (const c of [...householdCodes]) {
          await joinWithName(c, name).catch((err) => { if (err.notFound) forgetHousehold(c); else throw err; });
        }
        userName = name;
        if (!householdCodes.length) {
          saveHouseholds();
          showLogin('join');
          return;
        }
        await enterApp(householdCodes.includes(code) ? code : householdCodes[0]);
        renderHouseholds();
        return;
      }
      if (!$('#loginLink').value.trim()) {
        // No secret link: the first sign-in starts a household of one's own.
        const c = await newHousehold(t('firstHousehold'), name);
        userName = name;
        await enterApp(c);
        notice(t('createdFirst', householdName(c)), c);
        return;
      }
      const secret = await joinLink($('#loginLink').value, name);
      userName = name;
      await enterApp(secret);
      toast(t('joinedNamed', householdName(secret)));
    } catch (err) {
      if (!err.userMessage) console.error(err);
      loginError(err.userMessage || t('errorNetwork'));
    } finally {
      loginBusy(false);
    }
  }

  // Joins the household of a secret link under the given name and adds it to this device.
  // Returns its secret; errors carry a message for the user.
  async function joinLink(text, name) {
    const fail = (key) => Object.assign(new Error(key), { userMessage: t(key) });
    const link = linkIn(text);
    if (!link) throw fail('joinInvalid');
    let secret = link.secret;
    if (link.legacy) {
      // A link from before encryption: the household is encrypted now under a new secret.
      secret = await encryptLegacy(link.secret).catch(() => null);
      if (!secret) throw fail('joinOldLink');
    }
    try {
      await joinWithName(secret, name);
    } catch (err) {
      throw err.notFound ? fail('joinNotFound') : err;
    }
    if (!householdCodes.includes(secret)) householdCodes.push(secret);
    saveHouseholds();
    await loadHouseholdName(secret).catch(() => {});
    return secret;
  }

  // Signed in already: a new secret link only needs to be joined, no second login.
  // Returns what went wrong in words for the user, or nothing when the household is open.
  async function joinWhileSignedIn(text) {
    const link = linkIn(text);
    const wasIn = Boolean(link) && householdCodes.includes(link.secret);
    try {
      const secret = await joinLink(text, userName);
      $('#householdsDialog').close();
      if (secret !== code) await switchHousehold(secret);
      toast(t(wasIn ? 'alreadyIn' : 'joinedNamed', householdName(secret)));
      return '';
    } catch (err) {
      if (!err.userMessage) console.error(err);
      return err.userMessage || t('errorNetwork');
    }
  }

  // Joining from the household menu: a problem is told under the field, where the link can be fixed.
  async function joinFromMenu(event) {
    event.preventDefault();
    $('#joinError').hidden = true;
    $('#joinSubmit').disabled = true;
    const problem = await joinWhileSignedIn($('#joinCode').value);
    $('#joinSubmit').disabled = false;
    if (!problem) return;
    if (!$('#householdsDialog').open || $('#joinForm').hidden) { // closed while the link was being checked
      toast(problem);
      return;
    }
    $('#joinError').textContent = problem;
    $('#joinError').hidden = false;
    $('#joinCode').focus();
    $('#joinError').scrollIntoView({ block: 'nearest' });
  }

  // An address put where items are added is not an item. A household's link is meant for joining:
  // the household menu opens with the link in its join form, and the secret in it goes nowhere.
  // From other pages the ingredients are fetched. Returns whether the text was an address.
  function openAddress(text) {
    const link = linkInMessage(text);
    if (link) offerToJoin(link);
    else if (WEB_ADDRESS.test(text.trim())) importFromLink(text.trim());
    else return false;
    return true;
  }

  function offerToJoin(link) {
    if ($('#importDialog').open) $('#importDialog').close();
    openHouseholds();
    openHouseholdForm($('.add-household-btn[aria-controls="joinForm"]'));
    $('#joinCode').value = link;
    $('#joinSubmit').focus();
  }

  // A secret link opened on this device: open the household if it is already here,
  // otherwise join it on the login page.
  function openLink(hash) {
    const link = linkIn(hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (!link) return false;
    if (loggedIn() && householdCodes.includes(link.secret)) {
      if (link.secret !== code) switchHousehold(link.secret).then(() => toast(t('switched', householdName())));
      return true;
    }
    if (userName) {
      joinWhileSignedIn(`${location.origin}${location.pathname}${hash}`).then((problem) => { if (problem) toast(problem); });
      return true;
    }
    showLogin('join', `${location.origin}${location.pathname}${hash}`);
    return true;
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
    const nameInput = $('#addName');

    // A new item goes to the department chosen for new items, else to the one it was in last
    // time, or one guessed from its name; it can be moved in the item's edit dialog.
    nameInput.addEventListener('input', () => {
      const match = state.history.find((h) => h.name.toLowerCase() === nameInput.value.trim().toLowerCase());
      showAddEmoji();
      if (match && !$('#addQty').value) $('#addQty').placeholder = match.qty || t('qtyPlaceholder');
      else if (!match) $('#addQty').placeholder = t('qtyPlaceholder');
    });
    // Pasting more than one line opens them for adding all at once, and so does pasting the
    // address of a recipe page, whose ingredients are fetched. A household's link opens joining.
    nameInput.addEventListener('paste', (event) => {
      const text = event.clipboardData ? event.clipboardData.getData('text') : '';
      if (openAddress(text)) {
        event.preventDefault();
        return;
      }
      if (!/\n/.test(text.trim())) return;
      event.preventDefault();
      openImport(text);
    });
    $('#importText').addEventListener('paste', (event) => {
      const text = event.clipboardData ? event.clipboardData.getData('text') : '';
      if (!$('#importText').value.trim() && openAddress(text)) event.preventDefault();
    });
    $('#openImport').addEventListener('click', () => openImport());
    $('#openImportForm').addEventListener('click', () => openImport());
    $('#importText').addEventListener('input', readImport);
    $('#importForm').addEventListener('submit', addImported);

    $('#addForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = nameInput.value;
      if (openAddress(name)) { // a phone's keyboard can put in a copied address without a paste event
        nameInput.value = '';
        showAddEmoji();
        return;
      }
      const qty = $('#addQty').value.trim();
      const guess = guessDepartment(name);
      const chosen = addTargetDepartment();
      const isNew = !activeItem(name);
      const target = chosen === undefined ? guess : chosen;
      const added = await addItem(name, qty, target, true);
      // A department chosen for new items is chosen by hand, so it is remembered for the product.
      if (added && isNew && chosen !== undefined && chosen !== guess) await mutate(() => rememberDepartment(name, chosen));
      if (added) {
        nameInput.value = '';
        $('#addQty').value = '';
        $('#addQty').placeholder = t('qtyPlaceholder');
        showAddEmoji();
      }
      nameInput.focus({ preventScroll: true });
      if (added && isNew) showDepartment(target);
    });
    $('#clearAddTarget').addEventListener('click', () => chooseAddTarget(state.addTarget));

    let editDeptTouched = false;
    $('#editDialog').addEventListener('close', () => { editDeptTouched = false; });
    $('#editDept').addEventListener('change', async (event) => {
      const select = event.target;
      if (select.value === NEW_DEPT && !(await pickNewDepartment(select))) return;
      select.dataset.value = select.value;
      editDeptTouched = true;
    });
    $('#editName').addEventListener('input', () => {
      const guess = editDeptTouched ? null : guessDepartment($('#editName').value);
      if (guess) {
        $('#editDept').value = guess;
        $('#editDept').dataset.value = guess;
      }
    });

    $('#storeSelect').addEventListener('change', pickStore);
    $('#historySearch').addEventListener('input', renderHistory);
    bindFind();
    // While typing an item for a chosen department, the department is kept in view.
    nameInput.addEventListener('input', () => {
      if (nameInput.value && addTargetDepartment() !== undefined) showDepartment(addTargetDepartment());
    });
    // The add field sticks right below the header, whose height depends on the screen.
    const placeForm = () => document.documentElement.style.setProperty('--topbar-height', `${$('.topbar').offsetHeight}px`);
    placeForm();
    new ResizeObserver(placeForm).observe($('.topbar'));
    $('#finishTrip').addEventListener('click', finishTrip);
    $('#tripForm').addEventListener('submit', confirmTrip);
    $('#saveBought').addEventListener('click', saveBought);
    $('#tabList').addEventListener('click', () => setView('list'));
    $('#tabHistory').addEventListener('click', () => setView('history'));

    $('#openStores').addEventListener('click', () => {
      state.orderStoreId = state.storeId;
      storeEdit = null;
      renderStoresDialog();
      $('#storesDialog').showModal();
    });
    $('#orderStore').addEventListener('change', pickOrderStore);
    $('#addDeptForm').addEventListener('submit', addDepartment);
    $('#addStoreForm').addEventListener('submit', addStore);
    makeSortable($('#deptOrder'), saveOrder);
    // In the list, departments are put in walking order and items moved to another department by dragging.
    bindListDrag();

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

    // On phones the header's actions open from ⋯; choosing one, tapping elsewhere or Escape closes it.
    const menuButton = $('#openMenu');
    const menu = $('#topActions');
    const menuOpen = () => menuButton.getAttribute('aria-expanded') === 'true';
    const setMenu = (open) => {
      $('.topbar').classList.toggle('menu-open', open);
      menuButton.setAttribute('aria-expanded', String(open));
    };
    menuButton.addEventListener('click', () => setMenu(!menuOpen()));
    menu.addEventListener('click', (e) => { if (e.target.closest('.btn')) setMenu(false); });
    menu.addEventListener('focusout', (e) => {
      if (menuOpen() && !menu.contains(e.relatedTarget) && e.relatedTarget !== menuButton) setMenu(false);
    });
    document.addEventListener('click', (e) => {
      if (menuOpen() && !e.target.closest('#topActions, #openMenu')) setMenu(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menuOpen()) { setMenu(false); menuButton.focus(); }
    });

    $('#openHouseholds').addEventListener('click', openHouseholds);
    for (const row of document.querySelectorAll('.add-household-btn')) {
      row.addEventListener('click', () => openHouseholdForm(row.getAttribute('aria-expanded') === 'true' ? null : row));
    }
    $('#newHouseholdForm').addEventListener('submit', createHousehold);
    $('#joinForm').addEventListener('submit', joinFromMenu);
    $('#joinCode').addEventListener('input', () => { $('#joinError').hidden = true; });
    $('#logOut').addEventListener('click', logOut);
    $('#copyInviteLink').addEventListener('click', () => copyText(shareUrl()));
    $('#changeLink').addEventListener('click', () => changeSecretLink());
    $('#loginForm').addEventListener('submit', submitLogin);
    $('#loginLink').addEventListener('input', renderLogin);
    $('#loginCancel').addEventListener('click', hideLogin);
    $('#loginLang').addEventListener('click', () => $('#langToggle').click());
    $('#landingLang').addEventListener('click', () => $('#langToggle').click());
    $('#closeNotice').addEventListener('click', () => { $('#notice').hidden = true; });
    $('#noticeCopy').addEventListener('click', () => {
      // After the household's link changed or the person left it, the old link is no use.
      if (householdCodes.includes(noticeHousehold)) copyText(shareUrl(noticeHousehold));
      else $('#notice').hidden = true;
    });
    // The landing page's buttons move to the start card (and its name field) or to a section.
    $('#loginView').addEventListener('click', (event) => {
      const go = event.target.closest('[data-go]');
      if (!go) return;
      const behavior = reduceMotion() ? 'auto' : 'smooth';
      if (go.dataset.go !== 'start') {
        $(go.dataset.go).scrollIntoView({ behavior, block: 'start' });
        return;
      }
      $('#loginCard').scrollIntoView({ behavior, block: 'center' });
      $('#loginName').focus({ preventScroll: true });
    });

    window.addEventListener('hashchange', () => {
      if (/ruokakunta=|lista=|ruokakunnat=/.test(location.hash)) openLink(location.hash);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(true); });
    window.addEventListener('pageshow', (event) => { if (event.persisted) poll(true); });
    window.addEventListener('online', () => poll(true));
    setInterval(() => poll(), POLL_MS);
  }

  async function start() {
    applyStaticTexts();
    bindEvents();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('service worker', err));
    }

    // Households from before encryption are encrypted first.
    if (legacyCodes().length) {
      $('#list').replaceChildren(el('p', { class: 'muted empty', text: t('encrypting') }));
      const moved = await migrateLegacy();
      if (moved) toast(t('encrypted'));
    }
    const saved = localStorage.getItem(LS.open);
    if (!code) code = householdCodes.includes(saved) ? saved : householdCodes[0] || '';
    saveHouseholds();

    const hash = location.hash;
    if (!householdCodes.length) {
      code = '';
      if (/ruokakunta=|lista=|ruokakunnat=/.test(hash)) openLink(hash);
      else showLogin('join');
      return;
    }
    if (!userName) {
      history.replaceState(null, '', location.pathname + location.search);
      showLogin('name');
      return;
    }
    hideLogin();
    state.storeId = localStorage.getItem(storeKey()) || '';
    renderHouseholds();
    renderList();
    Promise.all([loadAll(), loadHouseholdNames(), loadMembers().catch(() => {})])
      .then(renderHouseholds)
      .catch((err) => { if (!err.stale) { console.error(err); toast(t('errorNetwork')); } });
    if (/ruokakunta=|lista=|ruokakunnat=/.test(hash)) openLink(hash);
  }

  start();
})();

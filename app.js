const app = {
  code: null,
  currentStoreId: null,
  lang: localStorage.getItem('kl.lang') || 'fi',
  state: {
    items: [],
    departments: [],
    stores: [],
    history: [],
  },
  pendingOps: 0,

  init() {
    this.config = window.KAUPPALISTA;
    if (!this.config) {
      console.error('KAUPPALISTA config not found');
      return;
    }
    this.updateTexts();
    this.setupEventListeners();
    document.getElementById('langSelect').value = this.lang;

    const savedCode = localStorage.getItem('kl.code');
    if (savedCode) {
      this.loadList(savedCode);
    }
  },

  updateTexts() {
    const t = window.KL.texts[this.lang];
    if (document.getElementById('newListBtn')) {
      document.getElementById('newListBtn').textContent = t.new_list;
      document.getElementById('codeInput').placeholder = t.enter_code;
      document.getElementById('loadListForm').querySelector('button').textContent = t.load_list;
    }
    if (document.getElementById('itemsTitle')) {
      document.getElementById('itemsTitle').textContent = t.current_items;
      document.getElementById('historyTitle').textContent = t.old_items;
      document.getElementById('storeSelect').querySelector('option').textContent = t.select_store;
      document.getElementById('itemInput').placeholder = t.add_item;
      document.getElementById('addItemBtn').textContent = '➕';
      document.getElementById('clearDoneBtn').textContent = t.clear_done;
      document.getElementById('finishTripBtn').textContent = t.finish_trip;
      document.getElementById('closeListBtn').textContent = t.close_list || t.delete;
    }
    this.updateDepartmentSelects();
  },

  updateDepartmentSelects() {
    const t = window.KL.texts[this.lang];
    const depts = [...window.KL.departments, ...this.state.departments];

    if (document.getElementById('deptSelect')) {
      const deptSelect = document.getElementById('deptSelect');
      const selected = deptSelect.value;
      deptSelect.innerHTML = '';
      depts.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = d[this.lang] || d.name || d.en;
        deptSelect.appendChild(opt);
      });
      if (selected && deptSelect.querySelector(`option[value="${selected}"]`)) {
        deptSelect.value = selected;
      }
    }
  },

  setupEventListeners() {
    document.getElementById('langSelect')?.addEventListener('change', (e) => {
      this.lang = e.target.value;
      localStorage.setItem('kl.lang', this.lang);
      this.updateTexts();
      if (this.code) this.renderList();
    });

    document.getElementById('newListBtn')?.addEventListener('click', () => this.createNewList());
    document.getElementById('loadListForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = document.getElementById('codeInput').value;
      if (code.length >= 16) {
        this.loadList(code);
      }
    });

    document.getElementById('copyBtn')?.addEventListener('click', () => this.copyCode());
    document.getElementById('addItemBtn')?.addEventListener('click', () => this.addItem());
    document.getElementById('itemInput')?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.addItem();
    });
    document.getElementById('clearDoneBtn')?.addEventListener('click', () => this.clearDone());
    document.getElementById('finishTripBtn')?.addEventListener('click', () => this.finishTrip());
    document.getElementById('closeListBtn')?.addEventListener('click', () => this.closeList());

    document.getElementById('storeSelect')?.addEventListener('change', (e) => {
      this.currentStoreId = e.target.value || null;
      localStorage.setItem(`kl.store.${this.code}`, this.currentStoreId || '');
      this.renderList();
    });

    document.getElementById('addStoreBtn')?.addEventListener('click', () => this.showNewStoreDialog());
    document.getElementById('editStoreBtn')?.addEventListener('click', () => this.showStoreDialog());

    // Tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('tab-btn-active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('tab-active'));
        e.target.classList.add('tab-btn-active');
        const tabName = e.target.dataset.tab;
        document.getElementById(tabName + 'Tab').classList.add('tab-active');
      });
    });

    // Dialog close buttons
    document.getElementById('closeStoreDialogBtn')?.addEventListener('click', () => {
      document.getElementById('storeDialog').close();
    });
    document.getElementById('closeNewStoreDialogBtn')?.addEventListener('click', () => {
      document.getElementById('newStoreDialog').close();
    });
    document.getElementById('closeNewDeptDialogBtn')?.addEventListener('click', () => {
      document.getElementById('newDeptDialog').close();
    });
    document.getElementById('closeHistoryDialogBtn')?.addEventListener('click', () => {
      document.getElementById('historyDialog').close();
    });
  },

  createNewList() {
    const code = this.generateCode();
    this.loadList(code);
  },

  generateCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let code = '';
    for (let i = 0; i < 20; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  },

  loadList(code) {
    this.code = code;
    localStorage.setItem('kl.code', code);
    document.getElementById('codeInput').value = '';
    document.getElementById('initialState').style.display = 'none';
    document.getElementById('listState').style.display = 'flex';
    document.getElementById('codeDisplay').textContent = code;

    this.currentStoreId = localStorage.getItem(`kl.store.${code}`) || '';
    this.refreshState();
  },

  closeList() {
    this.code = null;
    this.currentStoreId = null;
    localStorage.removeItem('kl.code');
    document.getElementById('initialState').style.display = 'flex';
    document.getElementById('listState').style.display = 'none';
  },

  copyCode() {
    navigator.clipboard.writeText(this.code).then(() => {
      const btn = document.getElementById('copyBtn');
      const original = btn.textContent;
      btn.textContent = '✓';
      setTimeout(() => { btn.textContent = original; }, 2000);
    });
  },

  async refreshState() {
    try {
      const result = await this.call('get_state', { p_code: this.code });
      if (result) {
        this.state = result;
        this.renderList();
      }
    } catch (e) {
      console.error('refreshState:', e);
    }
  },

  async addItem() {
    const input = document.getElementById('itemInput');
    const name = input.value.trim();
    if (!name) return;

    const deptSelect = document.getElementById('deptSelect');
    const dept = deptSelect.value;

    const tempId = `tmp-${Date.now()}`;
    this.state.items.unshift({ id: tempId, name, done: false, dept, created_at: new Date().toISOString() });
    this.renderList();
    input.value = '';

    try {
      const id = await this.call('add_item', { p_code: this.code, p_name: name, p_dept: dept });
      this.state.items = this.state.items.map(it => it.id === tempId ? { ...it, id } : it);
      this.renderList();
    } catch (e) {
      console.error('addItem:', e);
      this.state.items = this.state.items.filter(it => it.id !== tempId);
      this.renderList();
    }
  },

  async setDone(id, done) {
    const item = this.state.items.find(it => it.id === id);
    if (item) {
      const oldDone = item.done;
      item.done = done;
      this.renderList();

      try {
        await this.call('set_done', { p_code: this.code, p_id: id, p_done: done });
      } catch (e) {
        console.error('setDone:', e);
        item.done = oldDone;
        this.renderList();
      }
    }
  },

  async removeItem(id) {
    this.state.items = this.state.items.filter(it => it.id !== id);
    this.renderList();

    try {
      await this.call('remove_item', { p_code: this.code, p_id: id });
    } catch (e) {
      console.error('removeItem:', e);
      this.refreshState();
    }
  },

  async clearDone() {
    this.state.items = this.state.items.filter(it => !it.done);
    this.renderList();

    try {
      await this.call('clear_done', { p_code: this.code });
    } catch (e) {
      console.error('clearDone:', e);
      this.refreshState();
    }
  },

  async finishTrip() {
    const storeName = this.currentStoreId ?
      this.state.stores.find(s => s.id === this.currentStoreId)?.name || '' : '';

    try {
      await this.call('finish_trip', { p_code: this.code, p_store_name: storeName });
      this.refreshState();
    } catch (e) {
      console.error('finishTrip:', e);
    }
  },

  showNewStoreDialog() {
    document.getElementById('newStoreNameInput').value = '';
    document.getElementById('newStoreDialog').showModal();
    document.getElementById('createStoreBtn').onclick = () => this.createStore();
  },

  async createStore() {
    const name = document.getElementById('newStoreNameInput').value.trim();
    if (!name) return;

    try {
      const id = await this.call('save_store', { p_code: this.code, p_id: null, p_name: name, p_order: [] });
      this.state.stores.push({ id, name, dept_order: [] });
      this.renderList();
      document.getElementById('newStoreDialog').close();
    } catch (e) {
      console.error('createStore:', e);
    }
  },

  showStoreDialog() {
    if (!this.currentStoreId) return;
    const store = this.state.stores.find(s => s.id === this.currentStoreId);
    if (!store) return;

    document.getElementById('storeNameInput').value = store.name;

    const dialogDepts = document.getElementById('dialogDepts');
    dialogDepts.innerHTML = '';
    const allDepts = [...window.KL.departments, ...this.state.departments];

    allDepts.forEach(d => {
      const item = document.createElement('div');
      item.className = 'dialog-dept-item';
      const input = document.createElement('input');
      input.type = 'hidden';
      input.value = d.id;
      const span = document.createElement('span');
      span.textContent = d[this.lang] || d.name || d.en;
      const btn = document.createElement('button');
      btn.className = 'btn-icon';
      btn.textContent = store.dept_order.includes(d.id) ? '✓' : '○';
      btn.type = 'button';
      btn.onclick = () => {
        const idx = store.dept_order.indexOf(d.id);
        if (idx >= 0) {
          store.dept_order.splice(idx, 1);
        } else {
          store.dept_order.push(d.id);
        }
        this.showStoreDialog();
      };
      item.appendChild(input);
      item.appendChild(span);
      item.appendChild(btn);
      dialogDepts.appendChild(item);
    });

    document.getElementById('saveDeptOrderBtn').onclick = () => this.saveStore(store);
    document.getElementById('deleteDeptBtn').onclick = () => this.deleteStore(store.id);
    document.getElementById('storeDialog').showModal();
  },

  async saveStore(store) {
    const name = document.getElementById('storeNameInput').value.trim() || store.name;

    try {
      await this.call('save_store', {
        p_code: this.code,
        p_id: store.id,
        p_name: name,
        p_order: store.dept_order
      });
      store.name = name;
      this.renderList();
      document.getElementById('storeDialog').close();
    } catch (e) {
      console.error('saveStore:', e);
    }
  },

  async deleteStore(id) {
    try {
      await this.call('remove_store', { p_code: this.code, p_id: id });
      this.state.stores = this.state.stores.filter(s => s.id !== id);
      if (this.currentStoreId === id) {
        this.currentStoreId = null;
        localStorage.removeItem(`kl.store.${this.code}`);
      }
      this.renderList();
      document.getElementById('storeDialog').close();
    } catch (e) {
      console.error('deleteStore:', e);
    }
  },

  renderList() {
    const store = this.state.stores.find(s => s.id === this.currentStoreId);
    const deptOrder = store?.dept_order || [];
    const allDepts = [...window.KL.departments, ...this.state.departments];

    const deptMap = {};
    allDepts.forEach(d => {
      deptMap[d.id] = d;
    });

    const orderedDepts = [];
    deptOrder.forEach(id => {
      if (deptMap[id]) orderedDepts.push(id);
    });
    allDepts.forEach(d => {
      if (!orderedDepts.includes(d.id)) orderedDepts.push(d.id);
    });

    const itemsByDept = {};
    orderedDepts.forEach(d => {
      itemsByDept[d] = [];
    });

    this.state.items.filter(it => !it.done).forEach(it => {
      if (!itemsByDept[it.dept]) {
        itemsByDept[it.dept] = [];
      }
      itemsByDept[it.dept].push(it);
    });

    const list = document.getElementById('itemsList');
    list.innerHTML = '';

    orderedDepts.forEach(d => {
      if (!itemsByDept[d] || itemsByDept[d].length === 0) return;

      const deptHeader = document.createElement('div');
      deptHeader.style.fontWeight = 'bold';
      deptHeader.style.marginTop = '0.5rem';
      deptHeader.style.marginBottom = '0.25rem';
      deptHeader.textContent = deptMap[d]?.[this.lang] || deptMap[d]?.name || deptMap[d]?.en || d;
      list.appendChild(deptHeader);

      itemsByDept[d].forEach(item => {
        const div = document.createElement('div');
        div.className = `item ${item.done ? 'done' : ''}`;

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = item.done;
        cb.onchange = () => this.setDone(item.id, cb.checked);

        const name = document.createElement('span');
        name.className = 'item-name';
        name.textContent = item.name;

        const dept = document.createElement('span');
        dept.className = 'item-dept';
        dept.textContent = deptMap[item.dept]?.[this.lang] || deptMap[item.dept]?.name || deptMap[item.dept]?.en || item.dept;

        const btnDel = document.createElement('button');
        btnDel.className = 'btn-icon';
        btnDel.textContent = '✕';
        btnDel.onclick = () => this.removeItem(item.id);

        div.appendChild(cb);
        div.appendChild(name);
        div.appendChild(dept);
        div.appendChild(btnDel);
        list.appendChild(div);
      });
    });

    this.renderHistory();
    this.updateStoreSelect();
  },

  renderHistory() {
    const historyList = document.getElementById('historyList');
    if (!historyList) return;

    historyList.innerHTML = '';
    if (!this.state.history || this.state.history.length === 0) {
      historyList.innerHTML = '<p>' + (window.KL.texts[this.lang].no_history || 'No history') + '</p>';
      return;
    }

    this.state.history.slice(0, 50).forEach(item => {
      const div = document.createElement('div');
      div.className = 'history-item';

      const name = document.createElement('div');
      name.style.fontWeight = 'bold';
      name.textContent = item.name + (item.times > 1 ? ` (×${item.times})` : '');

      const details = document.createElement('div');
      details.style.fontSize = '0.85rem';
      details.style.color = '#666';
      const dept = window.KL.departments.find(d => d.id === item.dept) || this.state.departments.find(d => d.id === item.dept);
      details.textContent = (dept?.[this.lang] || dept?.name || dept?.en || item.dept) +
        ' • ' + new Date(item.last).toLocaleDateString(this.lang);

      div.appendChild(name);
      div.appendChild(details);
      historyList.appendChild(div);
    });
  },

  updateStoreSelect() {
    const select = document.getElementById('storeSelect');
    const selected = select.value;
    select.innerHTML = '<option value="">Valitse kauppa...</option>';

    this.state.stores.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name;
      select.appendChild(opt);
    });

    if (selected && select.querySelector(`option[value="${selected}"]`)) {
      select.value = selected;
    } else {
      select.value = '';
      this.currentStoreId = null;
    }
  },

  async call(name, params) {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      body.append(key, typeof value === 'string' ? value : JSON.stringify(value));
    }

    const response = await fetch(`${this.config.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        'apikey': this.config.key,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!response.ok) {
      throw new Error(`RPC error: ${response.status}`);
    }

    const text = await response.text();
    if (!text) return null;
    return JSON.parse(text);
  },
};

document.addEventListener('DOMContentLoaded', () => app.init());

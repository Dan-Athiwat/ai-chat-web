// ===== Config & State =====
const el = {
  messages: document.getElementById('messages'),
  input: document.getElementById('input'),
  sendBtn: document.getElementById('sendBtn'),
  composer: document.getElementById('composer'),
  themeToggle: document.getElementById('themeToggle'),
  clearBtn: document.getElementById('clearBtn'),
  sessionList: document.getElementById('sessionList'),
  newSessionBtn: document.getElementById('newSessionBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsModal: document.getElementById('settingsModal'),
  apiBase: document.getElementById('apiBase'),
  apiKey: document.getElementById('apiKey'),
  modelName: document.getElementById('modelName'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  msgTemplate: document.getElementById('msgTemplate'),
};

const ProviderConfig = {
  // แก้ให้ตรงกับผู้ให้บริการของคุณ (OpenAI-compatible)
  base: localStorage.getItem('apiBase') || '',
  key: localStorage.getItem('apiKey') || '',
  model: localStorage.getItem('modelName') || 'gpt-4o-mini',
  path: '/v1/chat/completions', // ปรับตามผู้ให้บริการ
  headers() {
    const h = { 'Content-Type': 'application/json' };
    if (this.key) h['Authorization'] = `Bearer ${this.key}`;
    return h;
  }
};

let sessions = loadJSON('sessions', []);
let activeSessionId = loadJSON('activeSessionId', null) || createSession();
renderSessionList();
renderMessages();

// ===== Utilities =====
function loadJSON(key, fallback){
  try{ return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch{ return fallback; }
}
function saveJSON(key, value){ localStorage.setItem(key, JSON.stringify(value)); }
function uid(){ return Math.random().toString(36).slice(2,10); }
function nowISO(){ return new Date().toISOString(); }

function getActiveSession(){
  return sessions.find(s => s.id === activeSessionId);
}
function createSession(){
  const id = uid();
  const session = { id, title: 'บทสนทนาใหม่', createdAt: nowISO(), messages: [] };
  sessions.unshift(session);
  activeSessionId = id;
  saveJSON('sessions', sessions);
  saveJSON('activeSessionId', activeSessionId);
  return id;
}

function updateSessionTitleFromFirstUserMessage(session){
  const firstUser = session.messages.find(m => m.role === 'user');
  if (firstUser){
    session.title = firstUser.content.slice(0, 40) + (firstUser.content.length > 40 ? '…' : '');
  }
}

function scrollToBottom(){
  el.messages?.lastElementChild?.scrollIntoView({ behavior:'smooth', block:'end' });
}

function bubble(role, text, error = false){
  const tpl = el.msgTemplate.content.cloneNode(true);
  const root = tpl.querySelector('.bubble');
  const meta = tpl.querySelector('.meta');
  const content = tpl.querySelector('.content');
  if(!root || !meta || !content) return document.createElement('div');

  root.classList.add(role);
  if(error) root.classList.add('error');
  meta.textContent = role === 'user' ? 'คุณ' : error ? 'ข้อผิดพลาด' : 'ผู้ช่วย AI';
  content.textContent = text;
  return root;
}

function renderMessages(){
  const s = getActiveSession();
  if(!s){ return; }
  el.messages.innerHTML = '';
  s.messages.forEach(m => {
    el.messages.appendChild(bubble(m.role, m.content, m.error || false));
  });
  scrollToBottom();
}

function renderSessionList(){
  el.sessionList.innerHTML = '';
  sessions.forEach(s => {
    const li = document.createElement('li');
    li.textContent = s.title;
    if(s.id === activeSessionId) li.classList.add('active');
    li.onclick = () => {
      activeSessionId = s.id;
      saveJSON('activeSessionId', activeSessionId);
      renderSessionList(); renderMessages();
    };
    el.sessionList.appendChild(li);
  });
}

// ===== Theme =====
(function initTheme(){
  const saved = localStorage.getItem('theme') || 'dark';
  if(saved === 'light') document.documentElement.classList.add('light');
})();
el.themeToggle.addEventListener('click', () => {
  const doc = document.documentElement;
  const isLight = doc.classList.toggle('light');
  localStorage.setItem('theme', isLight ? 'light' : 'dark');
});

// ===== Settings modal =====
function openSettings(){
  el.settingsModal.classList.remove('hidden');
  el.apiBase.value = ProviderConfig.base;
  el.apiKey.value = ProviderConfig.key;
  el.modelName.value = ProviderConfig.model;
}
function closeSettings(){
  el.settingsModal.classList.add('hidden');
}
el.settingsBtn.addEventListener('click', openSettings);
el.closeSettingsBtn.addEventListener('click', closeSettings);
el.saveSettingsBtn.addEventListener('click', () => {
  ProviderConfig.base = (el.apiBase.value || '').trim();
  ProviderConfig.key = (el.apiKey.value || '').trim();
  ProviderConfig.model = (el.modelName.value || '').trim() || 'gpt-4o-mini';
  localStorage.setItem('apiBase', ProviderConfig.base);
  localStorage.setItem('apiKey', ProviderConfig.key);
  localStorage.setItem('modelName', ProviderConfig.model);
  closeSettings();
});

// ===== Chat logic =====
el.composer.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = (el.input.value || '').trim();
  if(!text) return;
  el.sendBtn.disabled = true;

  // Append user message
  const s = getActiveSession();
  if(!s) return;
  s.messages.push({ id: uid(), role:'user', content:text, timestamp: nowISO() });
  updateSessionTitleFromFirstUserMessage(s);
  saveJSON('sessions', sessions);

  renderMessages();
  el.input.value = '';

  // Fetch assistant response
  try{
    const reply = await callChatAPI(s.messages);
    s.messages.push({ id: uid(), role:'assistant', content: reply, timestamp: nowISO() });
  }catch(err){
    const msg = (err && err.message) ? err.message : 'เกิดข้อผิดพลาดในการเรียก API';
    s.messages.push({ id: uid(), role:'assistant', content: msg, error:true, timestamp: nowISO() });
  }finally{
    saveJSON('sessions', sessions);
    renderMessages();
    el.sendBtn.disabled = false;
  }
});

el.clearBtn.addEventListener('click', () => {
  const s = getActiveSession();
  if(!s) return;
  s.messages = [];
  saveJSON('sessions', sessions);
  renderMessages();
});

el.newSessionBtn.addEventListener('click', () => {
  createSession();
  renderSessionList();
  renderMessages();
});

// ===== API adapter (OpenAI-compatible) =====
async function callChatAPI(history){
  if(!ProviderConfig.base) throw new Error('กรุณาตั้งค่า Base URL ในเมนูตั้งค่า');
  const url = ProviderConfig.base.replace(/\/+$/,'') + ProviderConfig.path;

  // Map conversation to OpenAI chat format
  const messages = history.map(m => ({
    role: m.role,
    content: m.content
  }));

  const body = {
    model: ProviderConfig.model,
    messages,
    temperature: 0.7
  };

  const res = await fetch(url, {
    method:'POST',
    headers: ProviderConfig.headers(),
    body: JSON.stringify(body)
  });

  if(!res.ok){
    const errText = await safeText(res);
    throw new Error(`API ${res.status}: ${errText || res.statusText}`);
  }

  const data = await res.json();
  // Try common response shapes
  const choice = (data && data.choices && data.choices[0]) ? data.choices[0] : null;
  const content = choice?.message?.content || choice?.delta?.content || data?.output || '';
  if(!content) throw new Error('ไม่พบข้อความตอบกลับจากโมเดล');
  return content;
}

async function safeText(res){
  try{ return await res.text(); } catch{ return ''; }
}
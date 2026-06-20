const chatList = document.getElementById('chatList');
const messagesEl = document.getElementById('messages');
const chatTitleEl = document.getElementById('chatTitle');
const statusText = document.getElementById('statusText');
const newChatBtn = document.getElementById('newChatBtn');
const composer = document.getElementById('composer');
const messageInput = document.getElementById('messageInput');
const themeBtn = document.getElementById('themeBtn');
const authBtn = document.getElementById('authBtn');
const emptyState = document.getElementById('emptyState');

const state = {
  chats: [],
  activeChatId: null,
  theme: localStorage.getItem('theme') || 'dark',
  user: JSON.parse(localStorage.getItem('ollama_user'))
};

marked.setOptions({
  breaks: true,
  gfm: true
});

if (!state.user) {
  window.location.href = '/login.html';
}

function applyTheme(theme) {
  document.body.classList.toggle('light', theme === 'light');
  document.body.classList.toggle('dark', theme === 'dark');
  localStorage.setItem('theme', theme);
  state.theme = theme;
}

function api(path, options = {}) {
  return fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  }).then(async res => {
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Request failed');
    }
    return res.json();
  });
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function renderMarkdown(text) {
  const html = marked.parse(text || '');
  return DOMPurify.sanitize(html);
}

function getActiveChat() {
  return state.chats.find(c => c._id === state.activeChatId);
}

function updateAuthUI() {
  if (state.user) {
    authBtn.textContent = 'Logout';
    statusText.textContent = `Signed in as ${state.user.email}`;
    composer.querySelector('textarea').disabled = false;
    composer.querySelector('button').disabled = false;
  } else {
    authBtn.textContent = 'Login';
    statusText.textContent = 'Please login to chat';
    composer.querySelector('textarea').disabled = true;
    composer.querySelector('button').disabled = true;
  }
}

function renderSidebar() {
  chatList.innerHTML = '';

  if (state.chats.length === 0) {
    chatList.innerHTML = `<div class="empty-state">No chats yet</div>`;
    return;
  }

  state.chats.forEach(chat => {
    const item = document.createElement('div');
    item.className = `chat-item ${chat._id === state.activeChatId ? 'active' : ''}`;

    item.innerHTML = `
      <button class="chat-title-btn" title="${escapeHtml(chat.title)}">${escapeHtml(chat.title)}</button>
      <div class="chat-actions">
        <button data-action="rename" data-id="${chat._id}">✎</button>
        <button data-action="delete" data-id="${chat._id}">🗑</button>
      </div>
    `;

    item.querySelector('.chat-title-btn').addEventListener('click', () => {
      state.activeChatId = chat._id;
      renderAll();
    });

    chatList.appendChild(item);
  });
}

function renderMessages() {
  const chat = getActiveChat();

  if (!chat) {
    chatTitleEl.textContent = 'New Chat';
    messagesEl.innerHTML = '';
    return;
  }

  chatTitleEl.textContent = chat.title || 'New Chat';

  if (!chat.messages || chat.messages.length === 0) {
    messagesEl.innerHTML = '';
    return;
  }

  messagesEl.innerHTML = chat.messages
    .map((m, index) => {
      const content =
        m.role === 'assistant'
          ? renderMarkdown(m.content)
          : `<div>${escapeHtml(m.content).replace(/\n/g, '<br>')}</div>`;

      return `
        <div class="message ${m.role}">
          <div class="msg-head">
            <span>${m.role === 'user' ? 'You' : 'Assistant'}</span>
            ${m.role === 'assistant'
              ? `<button class="copy-btn" data-copy="${index}">Copy</button>`
              : ''}
          </div>
          <div class="msg-content">${content}</div>
        </div>
      `;
    })
    .join('');

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderAll() {
  applyTheme(state.theme);
  updateAuthUI();
  renderSidebar();
  renderMessages();
}

async function loadChats() {
  const data = await api(`/api/chats?userId=${state.user.id}`);
  state.chats = data;
  if (!state.activeChatId && state.chats.length > 0) {
    state.activeChatId = state.chats[0]._id;
  }
  renderAll();
}

async function createChat() {
  const chat = await api('/api/chats', {
    method: 'POST',
    body: JSON.stringify({ userId: state.user.id })
  });

  state.chats = [chat, ...state.chats];
  state.activeChatId = chat._id;
  renderAll();
}

async function deleteChat(id) {
  if (!confirm('Delete this chat?')) return;

  await api(`/api/chats/${id}?userId=${state.user.id}`, {
    method: 'DELETE'
  });

  state.chats = state.chats.filter(c => c._id !== id);

  if (state.activeChatId === id) {
    state.activeChatId = state.chats[0]?._id || null;
  }

  renderAll();
}

async function renameChat(id) {
  const chat = state.chats.find(c => c._id === id);
  const title = prompt('Rename chat:', chat?.title || 'New Chat');
  if (!title || !title.trim()) return;

  const updated = await api(`/api/chats/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      title: title.trim(),
      userId: state.user.id
    })
  });

  state.chats = state.chats.map(c => (c._id === id ? updated : c));
  renderAll();
}

async function sendMessage(text) {
  let chat = getActiveChat();

  if (!chat) {
    await createChat();
    chat = getActiveChat();
  }

  const updated = await api(`/api/chats/${chat._id}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      userId: state.user.id,
      content: text
    })
  });

  state.chats = state.chats.map(c => (c._id === updated._id ? updated : c));
  state.activeChatId = updated._id;
  renderAll();
}

themeBtn.addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

authBtn.addEventListener('click', () => {
  localStorage.removeItem('ollama_user');
  state.user = null;
  window.location.href = '/login.html';
});

newChatBtn.addEventListener('click', async () => {
  await createChat();
  messageInput.focus();
});

composer.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;

  messageInput.value = '';

  try {
    await sendMessage(text);
  } catch (err) {
    alert(err.message);
  }
});

messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    composer.requestSubmit();
  }
});

messagesEl.addEventListener('click', async (e) => {
  const copyIndex = e.target.getAttribute('data-copy');
  if (copyIndex !== null) {
    const chat = getActiveChat();
    const msg = chat?.messages?.[Number(copyIndex)];
    if (msg) {
      await navigator.clipboard.writeText(msg.content);
    }
  }
});

chatList.addEventListener('click', async (e) => {
  const action = e.target.getAttribute('data-action');
  const id = e.target.getAttribute('data-id');

  if (!action || !id) return;

  if (action === 'rename') {
    await renameChat(id);
  }

  if (action === 'delete') {
    await deleteChat(id);
  }
});

loadChats().catch(err => {
  statusText.textContent = `Error: ${err.message}`;
});
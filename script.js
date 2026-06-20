/* ============================================================
   FlameChat — script.js
   Simulates a real-time multi-user chat experience
   ============================================================ */

'use strict';

/* ── STATE ── */
const STATE = {
  user: null,
  room: 'general',
  users: [],
  messages: {},          // keyed by room
  unread: {},            // unread count per room
  typingTimer: null,
  botTimer: null,
};

/* ── EMOJI LIST ── */
const EMOJIS = [
  '😀','😂','🥰','😎','🤔','😭','🔥','❤️','✨','🎉',
  '👍','👎','🙌','💪','🤝','👋','🫡','😤','🥳','😴',
  '🍕','🍔','☕','🍺','🎮','📱','💻','🎵','🎬','⚽',
  '🚀','💡','🔑','📌','🗓️','💯','🔔','🎁','🏆','⚡',
];

/* ── BOT PERSONAS ── */
const BOTS = [
  { name: 'AxelB',   initials: 'AB' },
  { name: 'Nora',    initials: 'NO' },
  { name: 'Cipher',  initials: 'CI' },
  { name: 'Zara',    initials: 'ZA' },
];

/* ── BOT MESSAGES ── */
const BOT_MSGS = {
  general: [
    "Hey everyone! 👋",
    "What's the plan for today?",
    "This UI is 🔥 love the theme!",
    "Anyone tried the new update?",
    "Good morning from the team!",
    "Quick reminder: stand-up in 10 min.",
    "Has anyone seen the latest drop? 👀",
    "Loving the red and yellow vibes 💛❤️",
  ],
  random: [
    "Just found this crazy meme 😂",
    "Anyone playing anything fun lately?",
    "Coffee or tea? ☕🍵",
    "It's Friday! 🎉🎉🎉",
    "Random thought: what if cats could talk?",
    "Best pizza topping go! 🍕",
  ],
  dev: [
    "Just pushed a hotfix to prod 🚀",
    "PR review needed: #1024",
    "The build is green ✅",
    "Found a nasty bug in the auth module",
    "Deployed v2.4.1 successfully",
    "Code review done, looks good to merge!",
    "Anyone free for a pairing session?",
  ],
};

/* ── DOM REFS ── */
const $ = id => document.getElementById(id);
const dom = {
  loginScreen:    $('login-screen'),
  chatScreen:     $('chat-screen'),
  usernameInput:  $('username-input'),
  roomInput:      $('room-input'),
  joinBtn:        $('join-btn'),
  selfAvatar:     $('self-avatar'),
  selfName:       $('self-name'),
  messagesArea:   $('messages-area'),
  msgInput:       $('msg-input'),
  sendBtn:        $('send-btn'),
  emojiBtn:       $('emoji-btn'),
  emojiPickerWrap:$('emoji-picker-wrap'),
  emojiGrid:      $('emoji-grid'),
  userList:       $('user-list'),
  onlineCount:    $('online-count'),
  roomList:       $('room-list'),
  chatRoomName:   $('chat-room-name'),
  chatRoomDesc:   $('chat-room-desc'),
  typingIndicator:$('typing-indicator'),
  typingText:     $('typing-text'),
  notifPopup:     $('notif-popup'),
  notifBtn:       $('notif-btn'),
  leaveBtn:       $('leave-btn'),
  sidebarToggleBtn:$('sidebar-toggle-btn'),
  mobileMenuBtn:  $('mobile-menu-btn'),
  userSearch:     $('user-search'),
};

/* ── HELPERS ── */
function initials(name) {
  return name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

function timeNow() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randItem(arr) {
  return arr[randInt(0, arr.length - 1)];
}

function escapeHTML(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

/* ── EMOJI PICKER ── */
function buildEmojiPicker() {
  dom.emojiGrid.innerHTML = EMOJIS.map(e =>
    `<span class="emoji-item" data-emoji="${e}" role="button" tabindex="0" title="${e}">${e}</span>`
  ).join('');

  dom.emojiGrid.querySelectorAll('.emoji-item').forEach(el => {
    el.addEventListener('click', () => {
      const pos = dom.msgInput.selectionStart;
      const val = dom.msgInput.value;
      dom.msgInput.value = val.slice(0, pos) + el.dataset.emoji + val.slice(pos);
      dom.msgInput.focus();
      dom.msgInput.selectionStart = dom.msgInput.selectionEnd = pos + 2;
      toggleEmojiPicker(false);
    });
  });
}

function toggleEmojiPicker(force) {
  const isOpen = dom.emojiPickerWrap.classList.toggle('open', force);
  dom.emojiBtn.style.color = isOpen ? 'var(--yellow)' : '';
}

/* ── ROOMS ── */
function initRooms() {
  BOTS.forEach(b => {
    ['general','random','dev'].forEach(r => {
      if (!STATE.messages[r]) STATE.messages[r] = [];
    });
  });

  dom.roomList.querySelectorAll('.room-item').forEach(item => {
    item.addEventListener('click', () => switchRoom(item.dataset.room));
  });
}

function switchRoom(room) {
  STATE.room = room;

  // Update active style
  dom.roomList.querySelectorAll('.room-item').forEach(i => {
    i.classList.toggle('active', i.dataset.room === room);
  });

  // Update header
  dom.chatRoomName.textContent = `# ${room}`;
  dom.chatRoomDesc.textContent = {
    general: 'General discussion for everyone',
    random: 'Off-topic banter and random stuff',
    dev: 'Engineering & development talk',
  }[room] || 'Chat room';

  dom.msgInput.placeholder = `Message #${room}...`;

  // Clear unread badge
  const badge = $(`badge-${room}`);
  if (badge) { badge.style.display = 'none'; badge.textContent = '0'; }
  STATE.unread[room] = 0;

  // Render messages for this room
  renderRoomMessages();
}

function renderRoomMessages() {
  // Keep day divider
  const divider = dom.messagesArea.querySelector('.day-divider');
  dom.messagesArea.innerHTML = '';
  if (divider) dom.messagesArea.appendChild(divider);

  const msgs = STATE.messages[STATE.room] || [];
  msgs.forEach(m => {
    if (m.system) {
      appendSystemMsg(m.text, false);
    } else {
      appendBubble(m, false);
    }
  });
  scrollToBottom();
}

/* ── USERS ── */
function buildUserList(query = '') {
  const filtered = STATE.users.filter(u =>
    u.name.toLowerCase().includes(query.toLowerCase())
  );
  dom.userList.innerHTML = filtered.map(u => `
    <li class="user-item" data-name="${escapeHTML(u.name)}">
      <div class="avatar ${u.self ? 'avatar-self' : 'avatar-other'}">${escapeHTML(u.initials)}</div>
      <span>${escapeHTML(u.name)}${u.self ? ' (you)' : ''}</span>
      <span class="user-dot"></span>
    </li>
  `).join('');
  dom.onlineCount.textContent = STATE.users.length;
}

/* ── MESSAGES ── */
/**
 * @param {Object} msg - { id, sender, initials, text, time, self, status }
 * @param {boolean} save - whether to push to STATE
 */
function appendBubble(msg, save = true) {
  if (save) {
    if (!STATE.messages[STATE.room]) STATE.messages[STATE.room] = [];
    STATE.messages[STATE.room].push(msg);
  }

  const row = document.createElement('div');
  row.classList.add('msg-row', msg.self ? 'sent' : 'recv');
  row.dataset.msgId = msg.id;

  const statusIcon = msg.self ? statusHTML(msg.status) : '';

  row.innerHTML = `
    <div class="msg-avatar">${escapeHTML(msg.initials)}</div>
    <div class="msg-content">
      ${!msg.self ? `<span class="msg-sender">${escapeHTML(msg.sender)}</span>` : ''}
      <div class="msg-bubble">${escapeHTML(msg.text)}</div>
      <div class="msg-meta">
        <span class="msg-time">${msg.time}</span>
        ${statusIcon}
      </div>
    </div>
  `;
  dom.messagesArea.appendChild(row);
  scrollToBottom();
}

function statusHTML(status) {
  const icons = { 'sent': '✓', 'delivered': '✓✓', 'read': '✓✓' };
  return `<span class="msg-status ${status}">${icons[status] || ''}</span>`;
}

function appendSystemMsg(text, save = true) {
  const msg = { system: true, text };
  if (save) {
    if (!STATE.messages[STATE.room]) STATE.messages[STATE.room] = [];
    STATE.messages[STATE.room].push(msg);
  }
  const el = document.createElement('div');
  el.className = 'msg-system';
  el.textContent = text;
  dom.messagesArea.appendChild(el);
  scrollToBottom();
}

function scrollToBottom() {
  dom.messagesArea.scrollTop = dom.messagesArea.scrollHeight;
}

/* ── SEND MESSAGE ── */
function sendMessage() {
  const text = dom.msgInput.value.trim();
  if (!text) return;

  const msg = {
    id: Date.now(),
    sender: STATE.user.name,
    initials: STATE.user.initials,
    text,
    time: timeNow(),
    self: true,
    status: 'sent',
  };

  appendBubble(msg);
  dom.msgInput.value = '';

  // Animate send button
  dom.sendBtn.classList.remove('pop');
  void dom.sendBtn.offsetWidth; // reflow
  dom.sendBtn.classList.add('pop');

  // Simulate delivery + read
  setTimeout(() => updateMsgStatus(msg.id, 'delivered'), 900);
  setTimeout(() => updateMsgStatus(msg.id, 'read'), 2200);

  // Trigger a bot reply after a random delay
  const delay = randInt(1800, 5000);
  const respondingBot = randItem(BOTS.filter(b => b.name !== STATE.user.name));
  setTimeout(() => triggerBotReply(respondingBot, STATE.room), delay);
}

function updateMsgStatus(id, status) {
  // Update state
  const msgs = STATE.messages[STATE.room] || [];
  const m = msgs.find(m => m.id === id);
  if (m) m.status = status;

  // Update DOM
  const row = dom.messagesArea.querySelector(`[data-msg-id="${id}"]`);
  if (!row) return;
  const statusEl = row.querySelector('.msg-status');
  if (statusEl) {
    statusEl.className = `msg-status ${status}`;
    statusEl.textContent = status === 'sent' ? '✓' : '✓✓';
  }
}

/* ── TYPING INDICATOR ── */
function showTyping(name) {
  dom.typingText.textContent = `${name} is typing...`;
  dom.typingIndicator.classList.add('active');
}
function hideTyping() {
  dom.typingIndicator.classList.remove('active');
}

/* ── BOT LOGIC ── */
function triggerBotReply(bot, room) {
  if (room !== STATE.room) {
    // Bot posts to a non-active room → increment badge
    addUnread(room, bot);
    return;
  }
  // Show typing
  showTyping(bot.name);
  const typingDuration = randInt(800, 1800);
  setTimeout(() => {
    hideTyping();
    const pool = BOT_MSGS[room] || BOT_MSGS.general;
    const text = randItem(pool);
    const msg = {
      id: Date.now(),
      sender: bot.name,
      initials: bot.initials,
      text,
      time: timeNow(),
      self: false,
    };
    appendBubble(msg);
  }, typingDuration);
}

function addUnread(room, bot) {
  if (!STATE.unread[room]) STATE.unread[room] = 0;
  STATE.unread[room]++;

  const badge = $(`badge-${room}`);
  if (badge) {
    badge.style.display = 'inline-block';
    badge.textContent = STATE.unread[room];
    // Trigger re-animation
    badge.classList.remove('pulse-badge');
    void badge.offsetWidth;
    badge.classList.add('pulse-badge');
  }

  // Show notif popup
  showNotif(`💬 ${bot.name} in #${room}: new message`);
}

/* ── NOTIFICATION POPUP ── */
let notifHideTimer = null;
function showNotif(text) {
  dom.notifPopup.textContent = text;
  dom.notifPopup.classList.add('show');
  clearTimeout(notifHideTimer);
  notifHideTimer = setTimeout(() => dom.notifPopup.classList.remove('show'), 3500);
}

/* ── AMBIENT BOT ACTIVITY ── */
function startAmbientBots() {
  const loop = () => {
    const delay = randInt(8000, 18000);
    STATE.botTimer = setTimeout(() => {
      const bot = randItem(BOTS);
      const rooms = ['general', 'random', 'dev'];
      const room = randItem(rooms);
      triggerBotReply(bot, room);
      loop();
    }, delay);
  };
  loop();
}

/* ── SIDEBAR ── */
function toggleSidebar() {
  const screen = dom.chatScreen;
  const sidebar = screen.querySelector('.sidebar');
  const isMobile = window.innerWidth <= 640;

  if (isMobile) {
    sidebar.classList.toggle('open');
    ensureOverlay(sidebar.classList.contains('open'));
  } else {
    screen.classList.toggle('sidebar-collapsed');
  }
}

function ensureOverlay(show) {
  let overlay = document.querySelector('.sidebar-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', () => {
      const sidebar = document.querySelector('.sidebar');
      sidebar.classList.remove('open');
      overlay.classList.remove('active');
    });
  }
  overlay.classList.toggle('active', show);
}

/* ── JOIN / LEAVE ── */
function joinChat() {
  const name = dom.usernameInput.value.trim() || 'Guest';
  const roomPref = dom.roomInput.value.trim().toLowerCase().replace(/\s+/g,'') || 'general';

  STATE.user = { name, initials: initials(name) };

  // Set profile
  dom.selfAvatar.textContent = STATE.user.initials;
  dom.selfName.textContent = name;

  // Build users
  STATE.users = [
    { name, initials: STATE.user.initials, self: true },
    ...BOTS.map(b => ({ name: b.name, initials: b.initials, self: false })),
  ];
  buildUserList();

  // Switch to requested room if valid
  const validRoom = ['general','random','dev'].includes(roomPref) ? roomPref : 'general';
  STATE.room = validRoom;
  initRooms();
  switchRoom(validRoom);

  // Welcome message
  appendSystemMsg(`👋 ${name} joined the chat`);

  // Transition screens
  dom.loginScreen.classList.remove('active');
  setTimeout(() => dom.chatScreen.classList.add('active'), 100);

  // Initial bot messages
  setTimeout(() => {
    const bot = randItem(BOTS);
    triggerBotReply(bot, STATE.room);
  }, 2500);

  // Ambient activity
  startAmbientBots();

  dom.msgInput.focus();
}

function leaveChat() {
  clearTimeout(STATE.botTimer);
  STATE.messages = {};
  STATE.unread = {};

  dom.chatScreen.classList.remove('active');
  setTimeout(() => dom.loginScreen.classList.add('active'), 100);

  dom.usernameInput.value = '';
  dom.roomInput.value = '';
  dom.messagesArea.innerHTML = '<div class="day-divider"><span>Today</span></div>';
}

/* ── INPUT EVENTS ── */
let userTypingTimer = null;
function handleInputKeyup(e) {
  if (e.key === 'Enter') { sendMessage(); return; }
}

/* ── EVENT LISTENERS ── */
function bindEvents() {
  // Login
  dom.joinBtn.addEventListener('click', joinChat);
  dom.usernameInput.addEventListener('keydown', e => { if (e.key === 'Enter') dom.roomInput.focus(); });
  dom.roomInput.addEventListener('keydown', e => { if (e.key === 'Enter') joinChat(); });

  // Send
  dom.sendBtn.addEventListener('click', sendMessage);
  dom.msgInput.addEventListener('keyup', handleInputKeyup);

  // Emoji
  dom.emojiBtn.addEventListener('click', e => {
    e.stopPropagation();
    toggleEmojiPicker();
  });
  document.addEventListener('click', e => {
    if (!dom.emojiPickerWrap.contains(e.target) && e.target !== dom.emojiBtn) {
      toggleEmojiPicker(false);
    }
  });

  // Sidebar toggles
  dom.sidebarToggleBtn.addEventListener('click', toggleSidebar);
  dom.mobileMenuBtn.addEventListener('click', toggleSidebar);

  // Leave
  dom.leaveBtn.addEventListener('click', leaveChat);

  // Notification btn
  dom.notifBtn.addEventListener('click', () => {
    showNotif('🔥 No new notifications');
  });

  // User search
  dom.userSearch.addEventListener('input', () => buildUserList(dom.userSearch.value));
}

/* ── INIT ── */
(function init() {
  buildEmojiPicker();
  bindEvents();

  // Pre-seed some messages in other rooms for discovery
  ['random','dev'].forEach(room => {
    STATE.messages[room] = STATE.messages[room] || [];
  });
})();

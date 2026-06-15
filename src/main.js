import { open } from "@tauri-apps/plugin-dialog";
import { Command } from "@tauri-apps/plugin-shell";

/* ============================================================
   Store — localStorage
   ============================================================ */
const STORAGE_KEY = "mistral-vibe-v3";

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.conversations && parsed.folders) {
        return parsed;
      }
    }
  } catch (_) {}
  return { conversations: [], folders: [], activeChatId: null };
}

function saveStore() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

let store = loadStore();

/* ---------- migration from v2 ---------- */

function migrateFromV2() {
  const raw = localStorage.getItem("mistral-vibe-v2");
  if (!raw) return;
  try {
    const old = JSON.parse(raw);
    if (old.folders) {
      store.folders = old.folders.map((f) => ({
        id: f.id || generateId(),
        name: f.name || "Projet",
        path: f.path || "",
        chats: (f.chats || []).map((c) => ({
          id: c.id || generateId(),
          name: c.name || "Chat",
          projectPath: c.projectPath || f.path || "",
          messages: c.messages || [],
          createdAt: c.createdAt || Date.now(),
        })),
      }));
      store.conversations = (old.ephemeralChats || []).map((c) => ({
        id: c.id || generateId(),
        name: c.name || "Chat",
        messages: c.messages || [],
        createdAt: c.createdAt || Date.now(),
      }));
      store.activeChatId = old.activeChatId || null;
      localStorage.removeItem("mistral-vibe-v2");
    }
  } catch (_) {}
}

migrateFromV2();

/* ---------- helpers ---------- */

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function generateChatName() {
  return "Chat " + (countChats() + 1);
}

function getActiveChat() {
  const c = store.conversations.find((c) => c.id === store.activeChatId);
  if (c) return c;
  for (const f of store.folders) {
    const c = f.chats.find((c) => c.id === store.activeChatId);
    if (c) return c;
  }
  return null;
}

function getChatFolder(chatId) {
  return store.folders.find((f) => f.chats.some((c) => c.id === chatId)) || null;
}

function isConversation(chatId) {
  return store.conversations.some((c) => c.id === chatId);
}

function countChats() {
  return store.conversations.length + store.folders.reduce((n, f) => n + f.chats.length, 0);
}

/* ---------- update UI ---------- */

function updateUI() {
  renderTree();
  renderMain();
  saveStore();
}

/* ============================================================
   Folder CRUD
   ============================================================ */
function createFolder(name, path) {
  const folder = { id: generateId(), name, path: path || "", chats: [] };
  store.folders.push(folder);
  updateUI();
  return folder;
}

function deleteFolder(id) {
  const idx = store.folders.findIndex((f) => f.id === id);
  if (idx === -1) return;
  const deleted = store.folders[idx];
  store.folders.splice(idx, 1);
  if (deleted.chats.some((c) => c.id === store.activeChatId)) {
    store.activeChatId = null;
  }
  updateUI();
}

/* ============================================================
   Chat CRUD — conversation or folder chat
   ============================================================ */
function createConversation(name) {
  const chat = { id: generateId(), name: name || generateChatName(), messages: [], createdAt: Date.now() };
  store.conversations.push(chat);
  store.activeChatId = chat.id;
  updateUI();
  return chat;
}

function moveConversationToFolder(chatId, folderId) {
  const convIdx = store.conversations.findIndex((c) => c.id === chatId);
  if (convIdx === -1) return;
  const chat = store.conversations[convIdx];
  const folder = store.folders.find((f) => f.id === folderId);
  if (!folder) return;
  store.conversations.splice(convIdx, 1);
  chat.projectPath = folder.path || "";
  folder.chats.push(chat);
  updateUI();
}

function deleteChat(id) {
  const convIdx = store.conversations.findIndex((c) => c.id === id);
  if (convIdx !== -1) {
    store.conversations.splice(convIdx, 1);
    if (store.activeChatId === id) store.activeChatId = null;
    updateUI();
    return;
  }
  for (const f of store.folders) {
    const idx = f.chats.findIndex((c) => c.id === id);
    if (idx !== -1) {
      f.chats.splice(idx, 1);
      if (store.activeChatId === id) store.activeChatId = null;
      updateUI();
      return;
    }
  }
}

function switchChat(id) {
  if (id === store.activeChatId) return;
  store.activeChatId = id;
  updateUI();
}

function addMessage(chatId, role, text) {
  const conv = store.conversations.find((c) => c.id === chatId);
  if (conv) {
    conv.messages.push({ role, text, timestamp: Date.now() });
    updateUI();
    return;
  }
  for (const f of store.folders) {
    const c = f.chats.find((c) => c.id === chatId);
    if (c) {
      c.messages.push({ role, text, timestamp: Date.now() });
      updateUI();
      return;
    }
  }
}

function addCommandMessage(chatId, command, stdout, stderr, code) {
  const msg = {
    role: "user",
    text: command,
    command: { stdout, stderr, code },
    timestamp: Date.now(),
  };
  const conv = store.conversations.find((c) => c.id === chatId);
  if (conv) {
    conv.messages.push(msg);
    updateUI();
    return;
  }
  for (const f of store.folders) {
    const c = f.chats.find((c) => c.id === chatId);
    if (c) {
      c.messages.push(msg);
      updateUI();
      return;
    }
  }
}

/* ============================================================
   Render — tree (sidebar)
   ============================================================ */
function renderTree() {
  const tree = document.getElementById("tree");
  tree.innerHTML = "";

  /* ---- Conversations section ---- */
  if (store.conversations.length > 0 || store.folders.length === 0) {
    const sec = document.createElement("div");
    sec.className = "sidebar-section";
    sec.innerHTML =
      '<div class="sidebar-section-header first">CONVERSATIONS <span class="sidebar-section-badge">' +
      store.conversations.length +
      "</span></div>";

    const children = document.createElement("div");
    children.className = "folder-children";

    if (store.conversations.length === 0) {
      const empty = document.createElement("div");
      empty.style.cssText =
        "padding:6px 8px;font-size:11.5px;color:var(--text-muted);font-style:italic;";
      empty.textContent = "Aucune conversation";
      children.appendChild(empty);
    } else {
      for (const chat of store.conversations) {
        children.appendChild(chatRowEl(chat));
      }
    }

    sec.appendChild(children);
    tree.appendChild(sec);
  }

  /* ---- Projects section ---- */
  if (store.folders.length > 0) {
    const sec = document.createElement("div");
    sec.className = "sidebar-section";
    sec.innerHTML =
      '<div class="sidebar-section-header">PROJETS <span class="sidebar-section-badge">' +
      store.folders.length +
      "</span></div>";

    for (const folder of store.folders) {
      const folderRow = document.createElement("div");
      folderRow.className = "folder-row";

      const icon = document.createElement("span");
      icon.className = "folder-icon";
      icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>';

      const nameEl = document.createElement("span");
      nameEl.className = "folder-name";
      nameEl.textContent = folder.name;

      const del = document.createElement("button");
      del.className = "folder-delete";
      del.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
      del.title = "Supprimer le projet";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteFolder(folder.id);
      });

      folderRow.appendChild(icon);
      folderRow.appendChild(nameEl);
      folderRow.appendChild(del);

      sec.appendChild(folderRow);

      const children = document.createElement("div");
      children.className = "folder-children";

      if (folder.chats.length === 0) {
        const empty = document.createElement("div");
        empty.style.cssText =
          "padding:6px 8px;font-size:11.5px;color:var(--text-muted);font-style:italic;";
        empty.textContent = "Aucun chat";
        children.appendChild(empty);
      } else {
        for (const chat of folder.chats) {
          children.appendChild(chatRowEl(chat));
        }
      }

      sec.appendChild(children);
    }

    tree.appendChild(sec);
  }

  /* stats */
  const nConv = store.conversations.length;
  const nFolders = store.folders.length;
  const nChats = countChats();
  const parts = [];
  if (nConv) parts.push(nConv + " conversation" + (nConv > 1 ? "s" : ""));
  if (nFolders) parts.push(nFolders + " projet" + (nFolders > 1 ? "s" : ""));
  parts.push(nChats + " chat" + (nChats > 1 ? "s" : ""));
  document.getElementById("sidebar-stats").textContent = parts.join(" \u00B7 ");
}

/* ---------- chat row element (shared) ---------- */

function chatRowEl(chat) {
  const row = document.createElement("div");
  row.className = "chat-item" + (chat.id === store.activeChatId ? " active" : "");

  const chatIcon = document.createElement("span");
  chatIcon.className = "chat-icon";
  chatIcon.textContent = "\u{1F4AC}";

  const chatName = document.createElement("span");
  chatName.className = "chat-item-name";
  chatName.textContent = chat.name;

  const chatDel = document.createElement("button");
  chatDel.className = "chat-delete";
  chatDel.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
  chatDel.title = "Supprimer le chat";
  chatDel.addEventListener("click", (e) => {
    e.stopPropagation();
    deleteChat(chat.id);
  });

  row.appendChild(chatIcon);
  row.appendChild(chatName);
  row.appendChild(chatDel);
  row.addEventListener("click", () => switchChat(chat.id));

  /* double-click to rename */
  row.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    const oldName = chat.name;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "chat-rename-input";
    input.value = oldName;
    chatName.replaceWith(input);
    input.focus();
    input.select();

    function done() {
      const val = input.value.trim();
      if (val && val !== oldName) {
        chat.name = val;
        saveStore();
        renderTree();
        renderMain();
      } else {
        const nameEl = document.createElement("span");
        nameEl.className = "chat-item-name";
        nameEl.textContent = oldName;
        input.replaceWith(nameEl);
      }
    }

    input.addEventListener("blur", done);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); input.blur(); }
      if (ev.key === "Escape") { ev.preventDefault(); input.value = oldName; input.blur(); }
    });
  });

  return row;
}

/* ============================================================
   Render — main area
   ============================================================ */
function renderMain() {
  const emptyState = document.getElementById("empty-state");
  const chatView = document.getElementById("chat-view");
  const chat = getActiveChat();

  if (!chat) {
    emptyState.classList.remove("hidden");
    chatView.classList.add("hidden");
    return;
  }

  emptyState.classList.add("hidden");
  chatView.classList.remove("hidden");

  document.getElementById("chat-header-title").textContent = chat.name;

  const isConv = isConversation(chat.id);
  const folder = getChatFolder(chat.id);
  const pathEl = document.getElementById("project-path");

  if (isConv) {
    pathEl.textContent = "Conversation libre";
  } else if (folder && folder.path) {
    pathEl.textContent = folder.path;
  } else {
    pathEl.textContent = folder ? folder.name : "Aucun dossier";
  }

  /* Work in Project button visibility */
  const workBtn = document.getElementById("work-in-project-btn");
  if (isConv) {
    workBtn.classList.remove("hidden");
  } else {
    workBtn.classList.add("hidden");
  }

  const messagesEl = document.getElementById("messages");
  messagesEl.innerHTML = "";

  if (chat.messages.length === 0) {
    let msg;
    if (isConv) {
      msg =
        "<p>\u{1F44B} <strong>" +
        chat.name +
        '</strong> est une conversation libre.</p><p>Cliquez sur <strong>"Work in Project"</strong> pour la lier \u00E0 un projet.</p>';
    } else {
      const folderName = folder ? folder.name : "inconnu";
      msg =
        "<p>\u{1F44B} Chat <strong>" +
        chat.name +
        "</strong> dans le projet <strong>" +
        folderName +
        "</strong>.</p><p>Projet li\u00E9 : <code>" +
        (folder ? folder.name : "aucun") +
        "</code></p>";
    }
    messagesEl.innerHTML = '<div class="message assistant"><div class="bubble">' + msg + "</div></div>";
  } else {
    for (const msg of chat.messages) {
      const div = document.createElement("div");
      if (msg.command) {
        div.className = "message command";
        const out = msg.command.stdout || "";
        const err = msg.command.stderr || "";
        const cmd = msg.text;
        let html = '<div class="bubble">';
        html += '<span class="cmd-prompt">$ ' + escapeHtml(cmd) + "</span>";
        if (out) html += '<span class="cmd-stdout">' + escapeHtml(out) + "</span>";
        if (err) html += '<span class="cmd-stderr">' + escapeHtml(err) + "</span>";
        const exitClass = msg.command.code === 0 ? "" : " fail";
        html +=
          '<span class="cmd-exit' +
          exitClass +
          '">\u2192 exit code ' +
          msg.command.code +
          "</span>";
        html += "</div>";
        div.innerHTML = html;
      } else {
        div.className = "message " + msg.role;
        div.innerHTML =
          '<div class="bubble"><p>' +
          msg.text.replace(/\n/g, "<br>") +
          "</p></div>";
      }
      messagesEl.appendChild(div);
    }
  }

  if (autoScroll) chatScroll.scrollTop = chatScroll.scrollHeight;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/* ============================================================
   New project — native dialog
   ============================================================ */
document.getElementById("add-folder-btn").addEventListener("click", async () => {
  try {
    const folderPath = await open({
      directory: true,
      multiple: false,
      title: "Choisir un dossier projet",
    });
    if (folderPath) {
      const name = folderPath.split("/").pop().split("\\").pop();
      createFolder(name, folderPath);
    }
  } catch (_) {}
});

/* ============================================================
   New chat — always conversation
   ============================================================ */
function handleNewChat() {
  createConversation(generateChatName());
}

document.getElementById("new-chat-btn").addEventListener("click", handleNewChat);
document.getElementById("empty-new-btn").addEventListener("click", handleNewChat);

/* ============================================================
   Work in Project
   ============================================================ */
document.getElementById("work-in-project-btn").addEventListener("click", async () => {
  const chat = getActiveChat();
  if (!chat || !isConversation(chat.id)) return;

  try {
    const folderPath = await open({
      directory: true,
      multiple: false,
      title: "Choisir un dossier pour ce projet",
    });
    if (!folderPath) return;

    const name = folderPath.split("/").pop().split("\\").pop();

    let folder = store.folders.find((f) => f.path === folderPath);
    if (!folder) {
      folder = createFolder(name, folderPath);
    }

    moveConversationToFolder(chat.id, folder.id);
  } catch (_) {}
});

/* ============================================================
   Send message
   ============================================================ */
const input = document.getElementById("prompt-input");
const sendBtn = document.getElementById("send-btn");
const chatScroll = document.getElementById("chat");
const inputBar = document.getElementById("input-bar");
const inputHistory = [];
let historyIndex = -1;
let draftText = "";
let autoScroll = true;

/* ---------- mention autocomplete ---------- */
const mentionDropdown = document.getElementById("mention-dropdown");
let mentionResults = [];
let mentionSelectedIdx = -1;
let mentionQuery = "";
let mentionStart = -1;
let allFilesCache = [];
let fileCachePromise = null;

chatScroll.addEventListener("scroll", () => {
  const atBottom = chatScroll.scrollHeight - chatScroll.scrollTop - chatScroll.clientHeight < 50;
  autoScroll = atBottom;
});

function autoResize() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 200) + "px";
}

function isCommand(text) {
  return text.startsWith("!");
}

function getCommandCwd(chat) {
  const folder = getChatFolder(chat.id);
  return (folder && folder.path) || undefined;
}

async function send() {
  const raw = input.value;
  const text = raw.trim();
  if (!text) return;
  const chat = getActiveChat();
  if (!chat) return;

  inputHistory.unshift(text);
  historyIndex = -1;

  /* slash commands */
  if (text.startsWith("/")) {
    const parts = text.split(" ");
    const cmd = parts[0].toLowerCase();

    if (cmd === "/clear") {
      chat.messages = [];
      input.value = "";
      autoResize();
      updateCommandMode();
      updateUI();
      input.focus();
      return;
    }

    if (cmd === "/help") {
      addMessage(
        chat.id,
        "assistant",
        "**Commandes disponibles**\n\n" +
        "- `/clear` — effacer la conversation\n" +
        "- `/help` — afficher cette aide\n" +
        "- `!<commande>` — ex\u00E9cuter une commande bash\n" +
        "- `@<fichier>` — r\u00E9f\u00E9rencer un fichier (son contenu s'affiche)"
      );
      input.value = "";
      autoResize();
      updateCommandMode();
      input.focus();
      return;
    }

    addMessage(chat.id, "user", text);
    addMessage(chat.id, "assistant", "Commande inconnue : " + cmd + ". Tapez /help.");
    input.value = "";
    autoResize();
    updateCommandMode();
    input.focus();
    return;
  }

  /* ! bash commands */
  if (isCommand(text)) {
    const cmd = text.slice(1).trimStart();
    addMessage(chat.id, "user", text);
    input.value = "";
    autoResize();
    sendBtn.disabled = true;
    updateCommandMode();

    try {
      const result = await Command.create("bash", ["-c", cmd], { cwd: getCommandCwd(chat) }).execute();
      addCommandMessage(chat.id, cmd, result.stdout, result.stderr, result.code);
    } catch (e) {
      addCommandMessage(chat.id, cmd, "", String(e), -1);
    }

    sendBtn.disabled = false;
    input.focus();
    return;
  }

  /* @ mentions — resolve file contents */
  if (text.includes("@")) {
    const mentions = [];
    const mentionRegex = /@(\S+)/g;
    let m;
    while ((m = mentionRegex.exec(text)) !== null) {
      mentions.push(m[1]);
    }

    let extraContent = "";
    for (const filePath of mentions) {
      try {
        const result = await Command.create("cat", [filePath]).execute();
        if (result.code === 0 && result.stdout) {
          extraContent +=
            "\n\n--- Contenu de " + filePath + " ---\n" + result.stdout;
        } else if (result.stderr) {
          extraContent += "\n\n--- " + filePath + " : " + result.stderr.trim() + " ---";
        }
      } catch (_) {
        extraContent += "\n\n--- " + filePath + " : fichier introuvable ---";
      }
    }

    addMessage(chat.id, "user", raw);
    input.value = "";
    autoResize();
    sendBtn.disabled = true;

    setTimeout(() => {
      addMessage(
        chat.id,
        "assistant",
        "Message re\u00E7u avec r\u00E9f\u00E9rences fichiers." +
          (extraContent ? "\n" + extraContent : "")
      );
      sendBtn.disabled = false;
      input.focus();
    }, 400);
    return;
  }

  /* normal message */
  addMessage(chat.id, "user", text);
  input.value = "";
  autoResize();
  sendBtn.disabled = true;

  setTimeout(() => {
    addMessage(
      chat.id,
      "assistant",
      "Fonctionnalit\u00E9 \u00E0 venir : connexion \u00E0 Mistral Vibe CLI."
    );
    sendBtn.disabled = false;
    input.focus();
  }, 400);
  return;
}

function updateCommandMode() {
  const text = input.value;
  if (isCommand(text)) {
    inputBar.classList.add("command-mode");
  } else {
    inputBar.classList.remove("command-mode");
  }
}

/* ---------- mention autocomplete ---------- */

async function getFileCache() {
  if (fileCachePromise) return fileCachePromise;
  const chat = getActiveChat();
  const projectRoot = getCommandCwd(chat);
  fileCachePromise = (async () => {
    try {
      let result;
      if (projectRoot) {
        result = await Command.create("bash", [
          "-c", 'find "' + projectRoot + '" -maxdepth 3 -type f 2>/dev/null | head -300',
        ]).execute();
      } else {
        result = await Command.create("bash", [
          "-c", "find $HOME -maxdepth 2 -type f 2>/dev/null | head -200",
        ]).execute();
      }
      if (result.code === 0 && result.stdout) {
        allFilesCache = result.stdout
          .split("\n")
          .filter(Boolean)
          .map((f) => {
            const parts = f.split("/");
            const display = parts.length > 3
              ? parts.slice(-3).join("/")
              : f;
            return { full: f, display };
          });
      }
    } catch (_) {}
  })();
  await fileCachePromise;
  return allFilesCache;
}

function getMentionMatch(text, cursorPos) {
  const before = text.slice(0, cursorPos);
  const atIdx = before.lastIndexOf("@");
  if (atIdx === -1) return null;
  const afterAt = before.slice(atIdx + 1);
  if (afterAt.includes(" ")) return null;
  const fullWord = afterAt;
  return { start: atIdx, query: fullWord };
}

function showMentionDropdown(match) {
  mentionStart = match.start;
  mentionQuery = match.query;
  const filtered = allFilesCache.filter(
    (f) => f.display.toLowerCase().includes(mentionQuery.toLowerCase())
  ).slice(0, 15);
  mentionResults = filtered;
  mentionSelectedIdx = -1;

  mentionDropdown.innerHTML = "";
  if (filtered.length === 0) {
    mentionDropdown.innerHTML = '<div class="mention-empty">Aucun fichier trouv\u00E9</div>';
  } else {
    for (let i = 0; i < filtered.length; i++) {
      const item = document.createElement("div");
      item.className = "mention-item";
      item.innerHTML =
        '<span class="mention-icon">\u{1F4C4}</span><span class="mention-path">' +
        escapeHtml(filtered[i].display) +
        "</span>";
      item.addEventListener("click", () => selectMention(i));
      item.addEventListener("mouseenter", () => {
        mentionSelectedIdx = i;
        updateMentionSelection();
      });
      mentionDropdown.appendChild(item);
    }
  }
  mentionDropdown.classList.remove("hidden");
}

function hideMentionDropdown() {
  mentionDropdown.classList.add("hidden");
  mentionResults = [];
  mentionSelectedIdx = -1;
  mentionStart = -1;
}

function updateMentionSelection() {
  const items = mentionDropdown.querySelectorAll(".mention-item");
  items.forEach((el, i) => {
    el.classList.toggle("selected", i === mentionSelectedIdx);
  });
  if (mentionSelectedIdx >= 0 && items[mentionSelectedIdx]) {
    items[mentionSelectedIdx].scrollIntoView({ block: "nearest" });
  }
}

function selectMention(idx) {
  if (idx < 0 || idx >= mentionResults.length) return;
  const selected = mentionResults[idx];
  const before = input.value.slice(0, mentionStart);
  const after = input.value.slice(input.selectionStart);
  input.value = before + "@" + selected.display + " " + after;
  const newPos = mentionStart + 1 + selected.display.length + 1;
  input.selectionStart = input.selectionEnd = newPos;
  autoResize();
  hideMentionDropdown();
  input.focus();
}

async function checkMention() {
  const text = input.value;
  const cursorPos = input.selectionStart;
  const match = getMentionMatch(text, cursorPos);

  if (match) {
    await getFileCache();
    showMentionDropdown(match);
    updateMentionSelection();
  } else {
    hideMentionDropdown();
  }
}

input.addEventListener("input", () => {
  const text = input.value;

  /* auto-space after ! */
  if (text.startsWith("!") && text.length > 1 && text[1] !== " ") {
    const pos = input.selectionStart;
    input.value = "! " + text.slice(1);
    if (pos > 1) input.selectionStart = input.selectionEnd = pos + 1;
    else input.selectionStart = input.selectionEnd = 2;
  }

  autoResize();
  updateCommandMode();
  sendBtn.disabled = !input.value.trim() || !getActiveChat();
  checkMention();
});

function isCursorOnFirstLine() {
  return !input.value.substring(0, input.selectionStart).includes("\n");
}

input.addEventListener("keydown", (e) => {
  /* mention dropdown active */
  if (!mentionDropdown.classList.contains("hidden")) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (mentionSelectedIdx < mentionResults.length - 1) mentionSelectedIdx++;
      else mentionSelectedIdx = 0;
      updateMentionSelection();
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (mentionSelectedIdx > 0) mentionSelectedIdx--;
      else mentionSelectedIdx = mentionResults.length - 1;
      updateMentionSelection();
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      if (mentionSelectedIdx >= 0) {
        selectMention(mentionSelectedIdx);
      } else if (mentionResults.length > 0) {
        selectMention(0);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      hideMentionDropdown();
      input.focus();
      return;
    }
  }

  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    send();
    return;
  }

  if (e.key === "ArrowUp" && isCursorOnFirstLine() && inputHistory.length > 0) {
    e.preventDefault();
    if (historyIndex === -1) {
      draftText = input.value;
      historyIndex = 0;
    } else if (historyIndex < inputHistory.length - 1) {
      historyIndex++;
    } else {
      return;
    }
    input.value = inputHistory[historyIndex];
    autoResize();
    updateCommandMode();
    return;
  }

  if (e.key === "ArrowDown" && historyIndex !== -1) {
    e.preventDefault();
    if (historyIndex === 0) {
      historyIndex = -1;
      input.value = draftText;
    } else {
      historyIndex--;
      input.value = inputHistory[historyIndex];
    }
    autoResize();
    updateCommandMode();
    return;
  }

  if (e.key === "Escape") input.blur();
});

sendBtn.addEventListener("click", send);

/* ============================================================
   Init
   ============================================================ */
updateUI();

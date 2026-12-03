import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  addDoc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

/* ============ Helpers ============ */
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ICONS = {
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v15H6.5A2.5 2.5 0 0 0 4 19.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  feed: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M10 8.5v7l5.5-3.5z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 1 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4c3 0 5.6-2.5 5.6-5.5C22.5 6 18 2 12 2z"/>',
  reorder: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  more: '<circle cx="5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
$$("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

const LABEL = { post: "Post", reel: "Reel", tv: "IGTV", video: "Video", drive: "Drive Video" };
const MAX_NOTE_BYTES = 900_000; // Firestore documents are capped at 1 MiB

const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : new Date());
const fmtDate = (d) => d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const wordCount = (t = "") => (t.trim() ? t.trim().split(/\s+/).length : 0);
const captionFrom = (t) => t.replace(/https?:\/\/\S+/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, 400);
const bytesOf = (t) => new TextEncoder().encode(t).length;

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

/* ============ Instagram Link Parsing ============ */
const IG_RE = /https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:[\w.]+\/)?(p|reels?|tv)\/([\w-]+)/i;
function parseInstagram(text) {
  const m = text?.match(IG_RE);
  if (!m) return null;
  const seg = m[1].toLowerCase();
  const kind = seg === "p" ? "post" : seg === "tv" ? "tv" : "reel";
  const path = kind === "post" ? "p" : kind === "tv" ? "tv" : "reel";
  const code = m[2];
  return {
    id: `${path}_${code}`,
    kind,
    url: `https://www.instagram.com/${path}/${code}/`,
    embed: `https://www.instagram.com/${path}/${code}/embed/`,
  };
}

/* ============ Google Drive Link Parsing ============ */
// Accepts drive.google.com/file/d/ID/..., ...open?id=ID and ...uc?id=ID; plays the file in Google's own player
function parseDrive(text) {
  const m = text?.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([\w-]+)/i);
  if (!m) return null;
  const id = m[1];
  return {
    id: `drive_${id}`,
    kind: "drive",
    url: `https://drive.google.com/file/d/${id}/view`,
    embed: `https://drive.google.com/file/d/${id}/preview`,
  };
}

/* ============ Screens ============ */
function showScreen(name) {
  $("#loader").classList.toggle("hidden", name !== "loading");
  $("#signin-screen").classList.toggle("hidden", name !== "signin");
  $("#setup-screen").classList.toggle("hidden", name !== "setup");
  $("#app").classList.toggle("hidden", name !== "app");
}
function showAuthError(err) {
  const el = $("#auth-error");
  el.textContent = `Sign-In Failed: ${err?.message || err}`;
  el.classList.remove("hidden");
}

/* ============ Service Worker ============ */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(console.error));
}

/* ============ Firebase ============ */
const isConfigured = Object.values(firebaseConfig).every((v) => typeof v === "string" && v && !v.startsWith("PASTE"));

let auth;
let db;
let storage;
let user = null;
let notes = [];
let feed = [];
let unsubNotes = null;
let unsubFeed = null;
let editingNoteId = null;
let currentNote = null;
let readerSize = Number(localStorage.getItem("mm-reader-size")) || 17;

if (!isConfigured) {
  showScreen("setup");
} else {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  // Offline-first Firestore: data is cached on the device and syncs when online
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  storage = getStorage(app);

  getRedirectResult(auth).catch(showAuthError);
  onAuthStateChanged(auth, (u) => {
    user = u;
    if (u) enterApp(u);
    else leaveApp();
  });
  showScreen("loading");
}

async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    if (
      ["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/web-storage-unsupported"].includes(
        e.code,
      )
    ) {
      return signInWithRedirect(auth, provider);
    }
    showAuthError(e);
  }
}
$("#google-btn")?.addEventListener("click", signIn);

/* ============ Account menu: profile, Deleted Notes, Sign Out ============ */
const accountDialog = $("#account-dialog");
const accountBody = $("#account-body");

$("#account-btn").addEventListener("click", () => {
  renderAccount();
  accountDialog.showModal();
});
$("#account-close").addEventListener("click", () => accountDialog.close());

function renderAccount() {
  if (!user) return;
  const deleted = notes.filter((n) => n.deletedAt).sort((a, b) => toDate(b.deletedAt) - toDate(a.deletedAt));
  const avatar = user.photoURL
    ? `<img class="account-avatar" src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer" />`
    : `<span class="account-avatar account-initial">${esc((user.displayName || user.email || "M")[0].toUpperCase())}</span>`;
  accountBody.innerHTML = `
    <div class="account-profile">
      ${avatar}
      <div>
        <strong>${esc(user.displayName || "Signed In")}</strong>
        <div class="muted">${esc(user.email || "")}</div>
      </div>
    </div>
    <p class="section-label">Deleted Notes (${deleted.length})</p>
    <div class="deleted-list">
      ${
        deleted.length
          ? deleted
              .map(
                (n) => `
        <div class="deleted-row">
          <div class="deleted-info">
            <strong>${esc(n.title)}</strong>
            <span class="muted">Deleted ${fmtDate(toDate(n.deletedAt))}</span>
          </div>
          <div class="deleted-actions">
            <button class="btn ghost" type="button" data-restore="${esc(n.id)}">Restore</button>
            <button class="btn danger" type="button" data-forever="${esc(n.id)}">Delete Forever</button>
          </div>
        </div>`,
              )
              .join("")
          : '<p class="muted">Nothing Here. Deleted Notes Stay Here Until You Restore Them.</p>'
      }
    </div>
    <div class="compose-actions">
      <button class="btn ghost" type="button" id="account-signout">Sign Out</button>
    </div>`;
}

accountBody.addEventListener("click", async (e) => {
  const restore = e.target.closest("[data-restore]");
  const forever = e.target.closest("[data-forever]");
  if (restore) {
    await setDoc(doc(db, "users", user.uid, "notes", restore.dataset.restore), { deletedAt: null }, { merge: true });
    toast("Note Restored");
  } else if (forever) {
    const note = notes.find((n) => n.id === forever.dataset.forever);
    if (!note || !confirm(`Delete "${note.title}" Forever? This Can't Be Undone.`)) return;
    await deleteDoc(doc(db, "users", user.uid, "notes", note.id));
    toast("Deleted Forever");
  } else if (e.target.closest("#account-signout")) {
    if (confirm("Sign Out of My Mentors on This Device?")) await signOut(auth);
  }
});

function enterApp(u) {
  showScreen("app");
  const img = $("#avatar");
  const initial = $("#avatar-initial");
  if (u.photoURL) {
    img.src = u.photoURL;
    img.classList.remove("hidden");
    initial.classList.add("hidden");
  } else {
    img.classList.add("hidden");
    initial.textContent = (u.displayName || u.email || "M")[0].toUpperCase();
    initial.classList.remove("hidden");
  }
  startListeners(u.uid);
  processShareInbox();
}

function leaveApp() {
  stopListeners();
  notes = [];
  feed = [];
  showScreen("signin");
}

/* ============ Realtime Sync ============ */
function stopListeners() {
  unsubNotes?.();
  unsubFeed?.();
  unsubNotes = unsubFeed = null;
}

function startListeners(uid) {
  stopListeners();
  const opts = { serverTimestamps: "estimate" };
  unsubNotes = onSnapshot(
    collection(db, "users", uid, "notes"),
    (snap) => {
      notes = snap.docs.map((d) => ({ id: d.id, ...d.data(opts) }));
      $("#notes-count").textContent = sortedNotes().length; // updates even in reorder mode
      if (!editMode) renderNotes();
      if (accountDialog.open) renderAccount();
    },
    (err) => toast(`Notes Sync: ${err.message}`),
  );
  unsubFeed = onSnapshot(
    query(collection(db, "users", uid, "feed"), orderBy("createdAt", "desc")),
    (snap) => {
      feed = snap.docs.map((d) => ({ id: d.id, ...d.data(opts) }));
      renderFeed();
    },
    (err) => toast(`Feed Sync: ${err.message}`),
  );
}

/* ============ Notes ============ */
// Saved order: notes sort by their `order` number; notes without one fall to the bottom, newest first.
// Notes in Deleted Notes (deletedAt set) are kept, but hidden from the library
function sortedNotes() {
  return notes.filter((n) => !n.deletedAt).sort(
    (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || toDate(b.createdAt) - toDate(a.createdAt),
  );
}

/* ============ Search ============
   Case, punctuation and symbols are ignored ("don't" = "dont"). Words match whole words only.
   Text in "double quotes" must appear as that exact phrase. Several words or phrases must all be present. */
const normText = (s) =>
  ` ${String(s).toLowerCase().replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

function parseSearch(raw) {
  const phrases = [];
  const rest = raw.replace(/"([^"]*)"/g, (_, p) => {
    const words = normText(p).trim();
    if (words) phrases.push(words);
    return " ";
  });
  const terms = normText(rest).trim().split(/\s+/).filter(Boolean);
  return { phrases, terms };
}

// Words with their positions in the text ("don't" is one word, as in search)
function tokenize(text) {
  const out = [];
  const re = /[\p{L}\p{N}]+(?:['’`][\p{L}\p{N}]+)*/gu;
  let m;
  while ((m = re.exec(String(text)))) {
    out.push({ w: m[0].replace(/['’`]/g, "").toLowerCase(), s: m.index, e: m.index + m[0].length });
  }
  return out;
}

const hasPhrase = (tokens, words) => {
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (words.every((w, j) => tokens[i + j].w === w)) return true;
  }
  return false;
};

// Every place the search matches, as character ranges (overlaps merged), in reading order
function hitRanges(tokens, { phrases, terms }) {
  const raw = [];
  for (const t of terms) for (const tk of tokens) if (tk.w === t) raw.push([tk.s, tk.e]);
  for (const p of phrases) {
    const words = p.split(" ");
    for (let i = 0; i + words.length <= tokens.length; i++) {
      if (words.every((w, j) => tokens[i + j].w === w)) raw.push([tokens[i].s, tokens[i + words.length - 1].e]);
    }
  }
  raw.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const [s, e] of raw) {
    const last = merged[merged.length - 1];
    if (last && s < last.e) last.e = Math.max(last.e, e);
    else merged.push({ s, e });
  }
  return merged;
}

// A note matches when every word and every phrase appears somewhere in its title or text
function noteMatches(note, parsed) {
  if (!parsed.phrases.length && !parsed.terms.length) return true;
  const tokens = tokenize(`${note.title || ""}\n${note.content || ""}`);
  return parsed.terms.every((t) => tokens.some((tk) => tk.w === t)) && parsed.phrases.every((p) => hasPhrase(tokens, p.split(" ")));
}

// Pinned notes are "Reading Now"; everything else is "All Notes". New notes are pinned.
const isPinned = (n) => n.pinned === true;

// Soft pastel colours, picked at random but fixed per note (same colour every time it's opened)
const PASTELS = ["#f6b6c8", "#a8d8ff", "#b7e4c7", "#ffd9a0", "#d4bfff", "#fff0a0", "#9ff0e4"];
function pastelFor(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PASTELS[h % PASTELS.length];
}

function noteCard(n, i) {
  return `
      <article class="card note-card" tabindex="0" role="button" data-id="${esc(n.id)}" style="--tint:${pastelFor(n.id)};animation-delay:${Math.min(i, 12) * 30}ms">
        <h3>${esc(n.title)}</h3>
      </article>`;
}

function noteSection(heading, key, items) {
  return `<section class="note-section"><h3 class="section-label">${heading}</h3><div class="notes-grid" data-section="${key}">${items.map(noteCard).join("")}</div></section>`;
}

// Text with each matched range wrapped in a highlight
function markRanges(text, ranges) {
  let html = "";
  let pos = 0;
  for (const h of ranges) {
    html += esc(text.slice(pos, h.s)) + `<mark class="hit">${esc(text.slice(h.s, h.e))}</mark>`;
    pos = h.e;
  }
  return html + esc(text.slice(pos));
}

// One matching passage from a note: about 70 characters either side, with every match in it highlighted
function snippetHtml(id, text, ranges, r, k) {
  const PAD = 70;
  let from = Math.max(0, r.s - PAD);
  let to = Math.min(text.length, r.e + PAD);
  if (from > 0) {
    const sp = text.indexOf(" ", from);
    if (sp !== -1 && sp < r.s) from = sp + 1;
  }
  if (to < text.length) {
    const sp = text.lastIndexOf(" ", to);
    if (sp > r.e) to = sp;
  }
  let html = "";
  let pos = from;
  for (const h of ranges) {
    if (h.e <= from || h.s >= to) continue;
    const s = Math.max(h.s, from);
    const e = Math.min(h.e, to);
    html += esc(text.slice(pos, s)) + `<mark class="hit${h === r ? " current" : ""}">${esc(text.slice(s, e))}</mark>`;
    pos = e;
  }
  html += esc(text.slice(pos, to));
  return `<button type="button" class="snippet" data-id="${esc(id)}" data-hit="${k}">${from > 0 ? "…" : ""}${html.replace(/\s+/g, " ")}${to < text.length ? "…" : ""}</button>`;
}

function renderResults(parsed) {
  let hits = 0;
  const cards = [];
  for (const n of sortedNotes()) {
    if (!noteMatches(n, parsed)) continue;
    const text = n.content || "";
    const titleRanges = hitRanges(tokenize(n.title || ""), parsed);
    const contentRanges = hitRanges(tokenize(text), parsed);
    hits += titleRanges.length + contentRanges.length;
    const snippets = contentRanges.map((r, k) => snippetHtml(n.id, text, contentRanges, r, k)).join("");
    cards.push(`
      <article class="card note-card result-card" tabindex="0" role="button" data-id="${esc(n.id)}" style="--tint:${pastelFor(n.id)}">
        <h3>${markRanges(n.title || "", titleRanges)}</h3>
        ${snippets ? `<div class="snippets">${snippets}</div>` : ""}
      </article>`);
  }
  const noteCount = cards.length;
  $("#notes-list").innerHTML = noteCount
    ? `<p class="result-count">${hits} ${hits === 1 ? "match" : "matches"} in ${noteCount} ${noteCount === 1 ? "note" : "notes"}</p>${cards.join("")}`
    : "";
  bindSortables();
  const empty = $("#notes-empty");
  empty.classList.toggle("hidden", noteCount > 0);
  empty.textContent = "No Notes Match Your Search.";
}

function renderNotes() {
  const parsed = parseSearch($("#note-search").value);
  $("#notes-count").textContent = sortedNotes().length;
  if (!editMode && (parsed.phrases.length || parsed.terms.length)) return renderResults(parsed);

  const list = editMode ? workingNotes : sortedNotes();
  if (editMode) {
    // Reorder mode: one flat list, so a note can be dragged anywhere
    $("#notes-list").innerHTML = `<div class="notes-grid reorder-grid">${list.map(noteCard).join("")}</div>`;
  } else {
    const reading = list.filter(isPinned);
    const others = list.filter((n) => !isPinned(n));
    $("#notes-list").innerHTML =
      (reading.length ? noteSection("Reading Now", "reading", reading) : "") +
      (others.length ? noteSection("All Notes", "all", others) : "");
  }
  bindSortables();

  const empty = $("#notes-empty");
  empty.classList.toggle("hidden", list.length > 0);
  if (!sortedNotes().length) {
    empty.innerHTML = `<p>No Notes Yet.</p><p>Upload a <strong>.txt</strong> File From Your Phone, or Tap <strong>New Note</strong>.</p>`;
  } else {
    empty.textContent = "No Notes Match Your Search.";
  }
}

// First letter of each word in capitals ("my first note" -> "My First Note")
const titleCase = (s) => String(s).replace(/(^|\s)(\p{Ll})/gu, (_, space, ch) => space + ch.toUpperCase());

async function saveNote({ id = null, title, content, html }) {
  const payload = {
    title: titleCase((title || "").trim()) || "Untitled Note",
    content,
    updatedAt: serverTimestamp(),
  };
  if (html !== undefined) payload.html = html; // rich note body (pictures), null when there are none
  const col = collection(db, "users", user.uid, "notes");
  if (id) await setDoc(doc(col, id), payload, { merge: true });
  else await addDoc(col, { ...payload, pinned: true, order: -Date.now(), createdAt: serverTimestamp() }); // new notes start in Reading Now
}

/* ============ Pictures & Word Files ============ */
const SAFE_IMG_SRC = /^data:image\/(jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+$/;

// Keep only paragraphs, line breaks, text and safe embedded pictures. Each paragraph is its own block.
const BLOCK_CONTAINERS = new Set(["DIV", "UL", "OL", "TABLE", "TBODY", "THEAD", "TR", "TD", "TH", "BLOCKQUOTE", "SECTION", "ARTICLE"]);
const PARAGRAPHS = new Set(["P", "LI", "H1", "H2", "H3", "H4", "H5", "H6"]);

function safeImg(n) {
  const src = n.getAttribute("src") || "";
  return SAFE_IMG_SRC.test(src) ? `<img src="${src}" alt="">` : "";
}

/* Links: web addresses in text become tappable; links added with "Add Link" are kept. Only http/https are allowed. */
const URL_RE = /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)/gi;
const hrefOf = (url) => (/^www\./i.test(url) ? `https://${url}` : url);

const LINK_ICON = '<svg class="link-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
const siteName = (url) => {
  try {
    return new URL(hrefOf(url)).hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
};
// A detected address shows as its site name; the full address is kept in data-url and the tooltip
const autoLink = (url) =>
  `<a class="link" href="${esc(hrefOf(url))}" target="_blank" rel="noopener noreferrer" title="${esc(url)}" data-url="${esc(url)}">${esc(siteName(url))}${LINK_ICON}</a>`;

function linkifyText(raw) {
  return String(raw)
    .split(URL_RE)
    .map((part, i) => {
      if (i % 2 === 0) return esc(part); // plain text
      const tail = part.match(/[.,;:!?)\]]+$/)?.[0] || "";
      const url = part.slice(0, part.length - tail.length);
      return autoLink(url) + esc(tail);
    })
    .join("");
}

function linkNode(n) {
  if (n.hasAttribute("data-url")) {
    const url = n.getAttribute("data-url") || "";
    return /^(https?:\/\/|www\.)\S+$/i.test(url) ? autoLink(url) : inlineHtml(n, true);
  }
  const href = (n.getAttribute("href") || "").trim();
  if (!/^https?:\/\//i.test(href)) return inlineHtml(n, true); // unsafe link: keep the text only
  return `<a class="link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inlineHtml(n, true)}${LINK_ICON}</a>`;
}

function inlineHtml(node, inLink = false) {
  let s = "";
  for (const n of node.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) s += inLink ? esc(n.textContent) : linkifyText(n.textContent);
    else if (n.nodeName === "BR") s += "<br>";
    else if (n.nodeName === "IMG") s += safeImg(n);
    else if (n.nodeName === "A") s += linkNode(n);
    else s += inlineHtml(n, inLink);
  }
  return s;
}

function sanitizeNoteHtml(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const out = [];
  let buf = "";
  const flush = () => {
    if (buf.trim()) out.push(`<p>${buf}</p>`);
    buf = "";
  };
  const walk = (node) => {
    for (const n of node.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) buf += linkifyText(n.textContent);
      else if (n.nodeName === "BR") buf += "<br>";
      else if (n.nodeName === "IMG") buf += safeImg(n);
      else if (n.nodeName === "A") buf += linkNode(n);
      else if (PARAGRAPHS.has(n.nodeName)) {
        flush();
        out.push(`<p>${inlineHtml(n) || "<br>"}</p>`);
      } else if (BLOCK_CONTAINERS.has(n.nodeName)) {
        flush();
        walk(n);
        flush();
      } else walk(n);
    }
  };
  walk(tpl.content);
  flush();
  return out.join("");
}

// Plain text (blank line = new paragraph, single line break = <br>) to paragraph HTML
function textToParagraphs(text) {
  return text
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p>${linkifyText(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

// Plain text version of a stored note body (paragraphs separated by a blank line)
function htmlToText(html) {
  const text = html.replace(/<\/p>/gi, "\n\n").replace(/<br>/gi, "\n");
  return new DOMParser().parseFromString(text, "text/html").body.textContent.replace(/\n{3,}/g, "\n\n").trim();
}

// Shrink a picture to fit comfortably inside one note (about 900 px, JPEG)
async function compressImage(source) {
  const bmp = await createImageBitmap(source);
  const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas.toDataURL("image/jpeg", 0.65);
}

async function importDocx(blob, name) {
  if (!window.mammoth) return toast("Word Reader Didn't Load. Check Your Connection.");
  const title = name.replace(/\.docx$/i, "");
  const { value: rawHtml } = await mammoth.convertToHtml(
    { arrayBuffer: await blob.arrayBuffer() },
    {
      convertImage: mammoth.images.imgElement(async (image) => {
        const b64 = await image.read("base64");
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        return { src: await compressImage(new Blob([bytes], { type: image.contentType })) };
      }),
    },
  );
  const html = sanitizeNoteHtml(rawHtml);
  const content = htmlToText(html);
  if (bytesOf(content) + bytesOf(html) > MAX_NOTE_BYTES) {
    return toast(`"${title}" Is Too Large To Store. Try Fewer Pictures.`);
  }
  await saveNote({ title, content, html });
  toast(`Saved "${title}"`);
}

$("#picture-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    await insertPictureAtCaret(file);
    toast("Picture Added. Tap Save When Done.");
  } catch (err) {
    toast(`Couldn't Add Picture: ${err.message}`);
  }
});

async function insertPictureAtCaret(file) {
  const img = document.createElement("img");
  img.src = await compressImage(file);
  img.alt = "";
  const sel = window.getSelection();
  if (sel.rangeCount && readerBody.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(img);
    range.setStartAfter(img);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  } else {
    readerBody.appendChild(img);
  }
}

async function importTxt(filename, text) {
  const title = filename.replace(/\.txt$/i, "");
  if (bytesOf(text) > MAX_NOTE_BYTES) return toast(`"${title}" Is Too Large To Store (Max ~900 KB)`);
  await saveNote({ title, content: text });
  toast(`Saved "${title}"`);
}

$("#file-input").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  for (const f of files) {
    if (/\.docx$/i.test(f.name)) await importDocx(f, f.name);
    else await importTxt(f.name, await f.text());
  }
});

$("#note-search").addEventListener("input", renderNotes);

/* Reorder mode: one flat list. Drag a note anywhere; each drop saves the new order straight away. */
let editMode = false;
let workingNotes = [];
let sortables = [];
let menuNoteId = null;
const notesList = $("#notes-list");
const noteMenu = $("#note-menu");

function bindSortables() {
  sortables.forEach((s) => s.destroy());
  sortables = [];
  if (!editMode || !window.Sortable) return;
  const grid = notesList.querySelector(".reorder-grid");
  if (!grid) return;
  sortables.push(
    new Sortable(grid, {
      animation: 150,
      delay: 120,
      delayOnTouchOnly: true,
      touchStartThreshold: 4,
      ghostClass: "sortable-ghost",
      chosenClass: "sortable-chosen",
      onEnd: onNotesDropped,
    }),
  );
}

async function onNotesDropped(evt) {
  if (evt.oldIndex === evt.newIndex) return;
  const ids = [...notesList.querySelectorAll(".note-card")].map((el) => el.dataset.id);
  workingNotes = ids.map((id) => workingNotes.find((n) => n.id === id)).filter(Boolean);
  const base = collection(db, "users", user.uid, "notes");
  const batch = writeBatch(db);
  workingNotes.forEach((n, i) => {
    if (n.order !== i) {
      batch.update(doc(base, n.id), { order: i });
      n.order = i;
    }
  });
  try {
    await batch.commit();
  } catch (err) {
    toast(`Couldn't Save Order: ${err.message}`);
  }
}

function setReorderIcon(on) {
  const btn = $("#edit-notes-btn");
  btn.setAttribute("aria-label", on ? "Finish Reordering" : "Reorder Notes");
  btn.title = on ? "Finish Reordering" : "Reorder Notes";
  btn.classList.toggle("is-on", on);
}

function toggleReorder() {
  editMode = !editMode;
  if (editMode) {
    workingNotes = sortedNotes().map((n) => ({ ...n })); // copies, so the live list isn't touched
    $("#note-search").value = "";
  }
  $("#note-search").disabled = editMode;
  setReorderIcon(editMode);
  renderNotes();
}
$("#edit-notes-btn").addEventListener("click", toggleReorder);

/* Long press a note to open its menu: Pin / Unpin, or Delete */
let pressTimer = null;
let pressFired = false;

// Dropdown beside the pressed note; flips above it when there isn't room below
function openNoteMenu(id, card) {
  const note = notes.find((n) => n.id === id);
  if (!note) return;
  menuNoteId = id;
  $("#note-menu-pin").textContent = isPinned(note) ? "Unpin" : "Pin";
  noteMenu.classList.remove("hidden");
  const rect = card.getBoundingClientRect();
  const menuW = noteMenu.offsetWidth;
  const menuH = noteMenu.offsetHeight;
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - menuW / 2), window.innerWidth - menuW - 8);
  const below = rect.bottom + 8;
  const top = below + menuH > window.innerHeight - 8 ? Math.max(8, rect.top - menuH - 8) : below;
  noteMenu.style.left = `${left}px`;
  noteMenu.style.top = `${top}px`;
}

function closeNoteMenu() {
  noteMenu.classList.add("hidden");
}
document.addEventListener("pointerdown", (e) => {
  if (!noteMenu.classList.contains("hidden") && !noteMenu.contains(e.target)) closeNoteMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeNoteMenu();
});
window.addEventListener("scroll", closeNoteMenu, { passive: true });

$("#note-menu-pin").addEventListener("click", async () => {
  const note = notes.find((n) => n.id === menuNoteId);
  closeNoteMenu();
  if (!note) return;
  const pinned = !isPinned(note);
  try {
    await setDoc(doc(db, "users", user.uid, "notes", note.id), { pinned }, { merge: true });
    toast(pinned ? "Pinned To Reading Now" : "Moved To All Notes");
  } catch (err) {
    toast(`Couldn't Update: ${err.message}`);
  }
});

$("#note-menu-delete").addEventListener("click", async () => {
  const note = notes.find((n) => n.id === menuNoteId);
  closeNoteMenu();
  if (!note || !confirm(`Move "${note.title}" to Deleted Notes? You Can Restore It From the Account Menu.`)) return;
  try {
    await setDoc(doc(db, "users", user.uid, "notes", note.id), { deletedAt: serverTimestamp() }, { merge: true });
    toast("Moved To Deleted Notes");
  } catch (err) {
    toast(`Couldn't Delete: ${err.message}`);
  }
});

notesList.addEventListener("pointerdown", (e) => {
  const card = e.target.closest(".note-card");
  if (!card || editMode) return;
  pressFired = false;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    pressFired = true;
    navigator.vibrate?.(25);
    openNoteMenu(card.dataset.id, card);
  }, 550);
});
["pointerup", "pointerleave", "pointercancel", "pointermove"].forEach((type) =>
  notesList.addEventListener(type, () => clearTimeout(pressTimer)),
);
notesList.addEventListener("contextmenu", (e) => {
  if (e.target.closest(".note-card")) e.preventDefault();
});

notesList.addEventListener("click", (e) => {
  if (pressFired) {
    pressFired = false;
    return;
  }
  if (editMode) return;
  const snip = e.target.closest(".snippet");
  const card = e.target.closest(".note-card");
  if (!snip && !card) return;
  const parsed = parseSearch($("#note-search").value);
  const searching = parsed.phrases.length > 0 || parsed.terms.length > 0;
  if (snip) return openReader(snip.dataset.id, { parsed, hit: Number(snip.dataset.hit) });
  openReader(card.dataset.id, { parsed: searching ? parsed : null, hit: 0 });
});
notesList.addEventListener("keydown", (e) => {
  if (!editMode && e.key === "Enter" && e.target.classList?.contains("note-card")) openReader(e.target.dataset.id);
});

/* Search matches inside the open note: every match is highlighted, and the counter moves between them */
let hitCount = 0;
let hitIndex = 0;

// The note's text as the search sees it, with the position of each piece on the page
function searchableText(root) {
  let text = "";
  const segs = [];
  const gap = () => {
    if (text && !/\s$/.test(text)) text += " ";
  };
  const walk = (node) => {
    for (const n of node.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) {
        if (!n.textContent) continue;
        segs.push({ start: text.length, end: text.length + n.textContent.length, node: n });
        text += n.textContent;
      } else if (n.nodeName === "BR") {
        gap();
      } else if (n.nodeName === "IMG") {
        continue;
      } else if (n.nodeName === "A" && n.dataset.url) {
        // A link's address is searchable, but it's shown as a short label, so it isn't highlighted
        segs.push({ start: text.length, end: text.length + n.dataset.url.length, node: null, el: n });
        text += n.dataset.url;
      } else if (PARAGRAPHS.has(n.nodeName)) {
        gap();
        walk(n);
        gap();
      } else {
        walk(n);
      }
    }
  };
  walk(root);
  return { text, segs };
}

function setHit(k) {
  hitIndex = k;
  $$("#reader-body mark.hit, #reader-body .hit-link").forEach((m) => m.classList.toggle("current", Number(m.dataset.hit) === k));
  $("#hit-count").textContent = `${k + 1} of ${hitCount}`;
  $("#reader-body mark.hit.current")?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function highlightMatches(parsed, startAt = 0) {
  const body = $("#reader-body");
  const bar = $("#hit-bar");
  const { text, segs } = searchableText(body);
  const ranges = hitRanges(tokenize(text), parsed);
  hitCount = ranges.length;
  if (!ranges.length) {
    bar.classList.add("hidden");
    return;
  }
  for (const seg of segs) {
    if (!seg.node) {
      // A match inside a link's address: outline the link pill instead of marking text
      const hit = ranges.findIndex((r) => r.e > seg.start && r.s < seg.end);
      if (hit !== -1 && seg.el) {
        seg.el.classList.add("hit-link");
        seg.el.dataset.hit = String(hit);
      }
      continue;
    }
    const str = seg.node.textContent;
    const pieces = [];
    let pos = seg.start;
    ranges.forEach((r, k) => {
      if (r.e <= seg.start || r.s >= seg.end) return;
      const s = Math.max(r.s, seg.start);
      const e = Math.min(r.e, seg.end);
      if (s > pos) pieces.push(document.createTextNode(str.slice(pos - seg.start, s - seg.start)));
      const mark = document.createElement("mark");
      mark.className = "hit";
      mark.dataset.hit = String(k);
      mark.textContent = str.slice(s - seg.start, e - seg.start);
      pieces.push(mark);
      pos = e;
    });
    if (!pieces.length) continue;
    if (pos < seg.end) pieces.push(document.createTextNode(str.slice(pos - seg.start)));
    seg.node.replaceWith(...pieces);
  }
  bar.classList.remove("hidden");
  setHit(Math.min(startAt, hitCount - 1));
}

$("#hit-prev").addEventListener("click", () => hitCount && setHit((hitIndex - 1 + hitCount) % hitCount));
$("#hit-next").addEventListener("click", () => hitCount && setHit((hitIndex + 1) % hitCount));

/* Reader */
function openReader(id, opts = {}) {
  currentNote = notes.find((n) => n.id === id);
  if (!currentNote) return;
  $("#reader-pin").textContent = isPinned(currentNote) ? "Unpin From Reading Now" : "Pin To Reading Now";
  $("#reader-title").textContent = currentNote.title;
  const body = $("#reader-body");
  if (currentNote.html) body.innerHTML = sanitizeNoteHtml(currentNote.html);
  else body.innerHTML = textToParagraphs(currentNote.content || ""); // older notes: rebuild paragraphs from text
  body.scrollTop = 0;
  readerEditing = false;
  body.contentEditable = "false";
  body.classList.remove("is-editing");
  readerTitle.contentEditable = "false";
  readerTitle.classList.remove("is-editing");
  setReaderEditLabel("Edit");
  applyReaderSize();
  applyReadingTheme(readingTheme);
  setReaderMenu(false);
  $("#reader").showModal();
  if (opts.parsed) highlightMatches(opts.parsed, opts.hit ?? 0);
  else $("#hit-bar").classList.add("hidden");
}
function applyReaderSize() {
  document.documentElement.style.setProperty("--reader-size", `${readerSize}px`);
  localStorage.setItem("mm-reader-size", String(readerSize));
}
/* Reading menu: font size, edit, delete and reading theme in one popover */
const READING_THEMES = ["night", "midnight", "espresso", "forest", "dusk", "navy", "ink", "sage", "plum", "ocean", "cocoa", "indigo"];
let readingTheme = READING_THEMES.includes(localStorage.getItem("mm-reading-theme"))
  ? localStorage.getItem("mm-reading-theme")
  : "night";

function applyReadingTheme(name) {
  readingTheme = name;
  $("#reader .sheet").dataset.reading = name;
  localStorage.setItem("mm-reading-theme", name);
  $$("[data-reading-theme]").forEach((b) => b.classList.toggle("is-active", b.dataset.readingTheme === name));
}

const readerMenu = $("#reader-menu");
const readerMenuBtn = $("#reader-menu-btn");
function setReaderMenu(open) {
  readerMenu.classList.toggle("hidden", !open);
  readerMenuBtn.setAttribute("aria-expanded", String(open));
}
readerMenuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  setReaderMenu(readerMenu.classList.contains("hidden"));
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".menu-wrap")) setReaderMenu(false);
});
$("#reader").addEventListener("close", () => setReaderMenu(false));

/* Inline editing inside the reader: tap the text to place the cursor and type */
const readerBody = $("#reader-body");
let readerEditing = false;

function setReaderEditLabel(text) {
  const btn = readerMenu.querySelector('[data-act="edit"]');
  if (btn) btn.textContent = text;
}

const readerTitle = $("#reader-title");

function startReaderEdit() {
  readerEditing = true;
  readerBody.contentEditable = "true";
  readerBody.classList.add("is-editing");
  readerTitle.contentEditable = "true";
  readerTitle.classList.add("is-editing");
  setReaderEditLabel("Save");
  readerBody.focus();
}

async function finishReaderEdit() {
  if (!readerEditing) return;
  readerEditing = false;
  const title = titleCase(readerTitle.innerText.replace(/\s+/g, " ").trim()) || "Untitled Note";
  readerBody.contentEditable = "false";
  readerBody.classList.remove("is-editing");
  readerTitle.contentEditable = "false";
  readerTitle.classList.remove("is-editing");
  readerTitle.textContent = title;
  setReaderEditLabel("Edit");
  if (!currentNote) return;
  // Read the full addresses back out of the short link labels, so the saved text keeps them
  readerBody.querySelectorAll("a[data-url]").forEach((a) => a.replaceWith(document.createTextNode(a.dataset.url)));
  const text = readerBody.innerText.replace(/\n$/, "");
  const html = sanitizeNoteHtml(readerBody.innerHTML);
  readerBody.innerHTML = html; // show the saved version (short link labels again)
  const sameText = text === (currentNote.content || "");
  const sameHtml = currentNote.html ? html === sanitizeNoteHtml(currentNote.html) : !readerBody.querySelector("img, a");
  if (sameText && title === currentNote.title && sameHtml) return;
  if (bytesOf(text) + bytesOf(html || "") > MAX_NOTE_BYTES) return toast("Too Large. Use Fewer or Smaller Pictures.");
  try {
    await saveNote({ id: currentNote.id, title, content: text, html });
    toast("Note Saved");
  } catch (err) {
    toast(`Couldn't Save Note: ${err.message}`);
  }
}

// Tapping the title also starts editing
readerTitle.addEventListener("click", () => {
  if (!readerEditing) startReaderEdit();
});

// Tapping or clicking the text starts editing, with the cursor where you tapped
readerBody.addEventListener("click", (e) => {
  if (readerEditing) return;
  if (e.target.closest("a")) return; // a tapped link opens; it doesn't start editing
  startReaderEdit();
  const range = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (range) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
});

async function closeReader() {
  await finishReaderEdit();
  $("#reader").close();
}
$("#reader").addEventListener("cancel", (e) => {
  if (readerEditing) {
    e.preventDefault();
    closeReader();
  }
});

readerMenu.addEventListener("click", async (e) => {
  const theme = e.target.closest("[data-reading-theme]");
  if (theme) return applyReadingTheme(theme.dataset.readingTheme);

  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  switch (btn.dataset.act) {
    case "size-up":
      readerSize = Math.min(28, readerSize + 1);
      applyReaderSize();
      break;
    case "size-down":
      readerSize = Math.max(14, readerSize - 1);
      applyReaderSize();
      break;
    case "pin": {
      setReaderMenu(false);
      if (!currentNote) break;
      const pinned = !isPinned(currentNote);
      try {
        await setDoc(doc(db, "users", user.uid, "notes", currentNote.id), { pinned }, { merge: true });
      } catch (err) {
        toast(`Couldn't Update: ${err.message}`);
        break;
      }
      $("#reader-pin").textContent = pinned ? "Unpin From Reading Now" : "Pin To Reading Now";
      toast(pinned ? "Pinned To Reading Now" : "Moved To All Notes");
      break;
    }
    case "link": {
      setReaderMenu(false);
      if (!currentNote) break;
      if (!readerEditing) startReaderEdit();
      // Remember where the cursor was, since the prompts take focus away from the text
      const sel = window.getSelection();
      const caret = sel.rangeCount && readerBody.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
      const address = prompt("Web address (for example https://example.com):", "https://");
      if (address === null) break;
      const url = address.trim();
      if (!/^(https?:\/\/|www\.)\S+$/i.test(url)) {
        toast("Please Enter a Web Address Starting With https://");
        break;
      }
      const label = (prompt("Text to show (leave blank to show the address):", "") ?? "").trim();
      const a = document.createElement("a");
      a.href = hrefOf(url);
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = label || url;
      if (caret) {
        caret.deleteContents();
        caret.insertNode(a);
        caret.setStartAfter(a);
        caret.collapse(true);
        sel.removeAllRanges();
        sel.addRange(caret);
      } else {
        readerBody.appendChild(a);
      }
      toast("Link Added. Tap Save When Done.");
      break;
    }
    case "picture":
      setReaderMenu(false);
      if (!readerEditing) startReaderEdit();
      $("#picture-input").click();
      break;
    case "edit":
      setReaderMenu(false);
      return readerEditing ? finishReaderEdit() : startReaderEdit();
    case "delete":
      if (!currentNote || !confirm(`Move "${currentNote.title}" to Deleted Notes? You Can Restore It From the Account Menu.`)) return;
      await setDoc(doc(db, "users", user.uid, "notes", currentNote.id), { deletedAt: serverTimestamp() }, { merge: true });
      $("#reader").close();
      toast("Note Deleted");
      break;
  }
});

$("#reader-close").addEventListener("click", closeReader);

/* Composer (new / edit) */
function openComposer(note = null) {
  editingNoteId = note?.id ?? null;
  $("#composer-heading").textContent = note ? "Edit Note" : "New Note";
  $("#compose-title").value = note?.title ?? "";
  $("#compose-content").value = note?.content ?? "";
  $("#composer").showModal();
}
$("#new-note-btn").addEventListener("click", () => openComposer());
$("#compose-cancel").addEventListener("click", () => $("#composer").close());
$("#compose-cancel-2").addEventListener("click", () => $("#composer").close());
$("#compose-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const content = $("#compose-content").value;
  if (!content.trim()) return toast("Write Something First");
  if (bytesOf(content) > MAX_NOTE_BYTES) return toast("That Note Is Too Large To Store");
  await saveNote({ id: editingNoteId, title: $("#compose-title").value, content });
  $("#composer").close();
  toast("Note Saved");
});

/* ============ Feed ============ */
function renderFeed() {
  $("#feed-list").innerHTML = feed
    .map((f, i) => {
      // Instagram embeds are cropped to the video itself (see .embed iframe in styles.css)
      const media =
        f.kind === "drive"
          ? `<div class="embed drive"><iframe src="${esc(f.embed)}" title="Google Drive Video" loading="${i < 4 ? "eager" : "lazy"}" allow="autoplay; fullscreen" allowfullscreen></iframe></div>`
          : f.kind === "video"
          ? `<div class="embed video"><video src="${esc(f.src)}" controls playsinline preload="metadata"></video></div>`
          : `<div class="embed ${f.kind === "post" ? "post" : "reel"}">
              <iframe src="${esc(f.embed)}" title="Instagram ${esc(LABEL[f.kind] || "Post")}" loading="${i < 4 ? "eager" : "lazy"}"
                allow="encrypted-media; fullscreen; clipboard-write; autoplay" allowfullscreen scrolling="no"></iframe>
            </div>`;
      return `
      <article class="feed-card" style="animation-delay:${Math.min(i, 10) * 60}ms">
        ${media}
      </article>`;
    })
    .join("");

  const empty = $("#feed-empty");
  empty.classList.toggle("hidden", feed.length > 0);
  empty.innerHTML = feed.length
    ? ""
    : `<p>Your Feed Is Empty.</p><p>Share An Instagram Post Or Reel To <strong>My Mentors</strong>, Or Paste Its Link Above.</p>`;
}

async function saveFeedItem(item, caption = "") {
  const data = { kind: item.kind, url: item.url, embed: item.embed, createdAt: serverTimestamp() };
  if (caption) data.caption = caption;
  // Deterministic id: sharing the same post twice just moves it to the top
  await setDoc(doc(db, "users", user.uid, "feed", item.id), data, { merge: true });
  toast(`Saved To Your Feed (${LABEL[item.kind]})`);
}

/* Uploaded videos: file goes to Firebase Storage, feed entry keeps its URL */
async function uploadVideo(blob, name) {
  const id = crypto.randomUUID();
  const ext = (name.match(/\.[a-z0-9]+$/i) || [".mp4"])[0].toLowerCase();
  const path = `users/${user.uid}/videos/${id}${ext}`;
  const task = uploadBytesResumable(ref(storage, path), blob, { contentType: blob.type || "video/mp4" });

  let lastToast = 0;
  await new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (s) => {
        if (Date.now() - lastToast > 800) {
          lastToast = Date.now();
          toast(`Uploading Video… ${Math.round((s.bytesTransferred / s.totalBytes) * 100)}%`);
        }
      },
      reject,
      resolve,
    );
  });

  const src = await getDownloadURL(task.snapshot.ref);
  await setDoc(doc(db, "users", user.uid, "feed", `video_${id}`), {
    kind: "video",
    name,
    caption: name.replace(/\.[^.]+$/, ""),
    src,
    storagePath: path,
    createdAt: serverTimestamp(),
  });
  toast("Video Saved To Your Feed");
}

$("#video-input").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  for (const f of files) {
    try {
      await uploadVideo(f, f.name);
    } catch (err) {
      toast(`Upload Failed: ${err.message}`);
    }
  }
});

$("#add-link-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("#link-input");
  const item = parseInstagram(input.value) || parseDrive(input.value);
  if (!item) return toast("That Doesn't Look Like An Instagram or Google Drive Link");
  await saveFeedItem(item);
  input.value = "";
});

/* QR scanning: read the link inside a QR photo and save it if it's an Instagram post */
async function decodeQr(file) {
  if (!window.jsQR) throw new Error("QR Reader Didn't Load. Check Your Connection.");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return window.jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

$("#qr-input").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  for (const f of files) {
    try {
      const text = await decodeQr(f);
      if (!text) {
        toast(`No QR Code Found In ${f.name}`);
        continue;
      }
      const item = parseInstagram(text) || parseDrive(text);
      if (!item) {
        toast(`${f.name} Isn't An Instagram Post Link`);
        continue;
      }
      await saveFeedItem(item);
    } catch (err) {
      toast(`Couldn't Read ${f.name}: ${err.message}`);
    }
  }
});

/* Bulk add: paste many links, one per line */
$("#bulk-open").addEventListener("click", () => $("#bulk-dialog").showModal());
$("#bulk-close").addEventListener("click", () => $("#bulk-dialog").close());
$("#bulk-cancel").addEventListener("click", () => $("#bulk-dialog").close());

$("#bulk-add").addEventListener("click", async () => {
  const input = $("#bulk-input");
  const items = new Map();
  for (const line of input.value.split(/\s+/)) {
    const item = parseInstagram(line) || parseDrive(line);
    if (item) items.set(item.id, item);
  }
  if (!items.size) return toast("No Instagram or Drive Links Found");

  const col = collection(db, "users", user.uid, "feed");
  const all = [...items.values()];
  try {
    for (let i = 0; i < all.length; i += 400) {
      const batch = writeBatch(db);
      all.slice(i, i + 400).forEach((item) =>
        batch.set(
          doc(col, item.id),
          { kind: item.kind, url: item.url, embed: item.embed, createdAt: serverTimestamp() },
          { merge: true },
        ),
      );
      await batch.commit();
    }
  } catch (err) {
    return toast(`Couldn't Add Links: ${err.message}`);
  }
  input.value = "";
  $("#bulk-dialog").close();
  toast(`Added ${all.length} Link(s) To Your Feed`);
});

/* Localhost-only: remove all Drive and uploaded videos from the feed, so they can be re-added cleanly */
const clearVideosBtn = $("#clear-videos-btn");
if (["localhost", "127.0.0.1"].includes(location.hostname)) clearVideosBtn.style.display = "";
clearVideosBtn.addEventListener("click", async () => {
  const videos = feed.filter((f) => f.kind === "drive" || f.kind === "video");
  if (!videos.length) return toast("No Videos To Clear");
  if (!confirm(`Delete ${videos.length} Video(s) From Your Feed? This Cannot Be Undone.`)) return;
  clearVideosBtn.disabled = true;
  try {
    for (let i = 0; i < videos.length; i += 400) {
      const batch = writeBatch(db);
      videos.slice(i, i + 400).forEach((v) => batch.delete(doc(db, "users", user.uid, "feed", v.id)));
      await batch.commit();
    }
    for (const v of videos) {
      if (v.storagePath) await deleteObject(ref(storage, v.storagePath)).catch(() => {});
    }
    toast(`Deleted ${videos.length} Video(s)`);
  } catch (err) {
    toast(`Couldn't Clear Videos: ${err.message}`);
  } finally {
    clearVideosBtn.disabled = false;
  }
});

/* ============ Navigation (Dock) ============ */
function setView(name) {
  $$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${name}`));
  $$(".dock-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.view === name));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$$(".dock-btn").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
setView("notes"); // always open on Mentor Notes

/* ============ Shared-To-App Inbox (Android Share Sheet) ============ */
// The service worker stores anything shared to the app in this cache.
const SHARE_CACHE = "mymentors-share-inbox";
let processingShare = false;

async function processShareInbox() {
  if (!user || processingShare || !("caches" in window)) return;
  processingShare = true;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const payloadRes = await cache.match("/__share/payload");
    if (!payloadRes) return;

    const payload = await payloadRes.json();
    const texts = [];
    const videos = [];
    const docs = [];
    for (const f of payload.files || []) {
      const r = await cache.match(`/__share/file/${f.index}`);
      if (!r) continue;
      if ((f.type || "").startsWith("video/")) videos.push({ name: f.name, blob: await r.blob() });
      else if (/\.docx$/i.test(f.name)) docs.push({ name: f.name, blob: await r.blob() });
      else texts.push({ name: f.name, text: await r.text() });
    }

    for (const f of texts) await importTxt(f.name, f.text);
    for (const d of docs) await importDocx(d.blob, d.name);
    for (const v of videos) await uploadVideo(v.blob, v.name);

    const raw = [payload.title, payload.text, payload.url].filter(Boolean).join("\n").trim();
    if (raw) {
      const ig = parseInstagram(raw) || parseDrive(raw);
      if (ig) {
        await saveFeedItem(ig, captionFrom(raw));
        setView("feed");
      } else if (!texts.length && !videos.length && !docs.length) {
        const firstLine = raw.split("\n")[0].slice(0, 80);
        await saveNote({ title: firstLine || "Shared Note", content: raw });
        toast("Saved Shared Text As A Note");
        setView("notes");
      }
    }

    for (const key of await cache.keys()) await cache.delete(key);
  } catch (err) {
    toast(`Couldn't Save The Shared Item: ${err.message}`);
  } finally {
    processingShare = false;
    if (location.search.includes("share=1")) history.replaceState(null, "", "/");
  }
}

/* ============ One Video at a Time ============ */
// Uploaded videos: pause every other <video> when one starts playing
document.addEventListener(
  "play",
  (e) => {
    if (e.target.tagName !== "VIDEO") return;
    $$("video").forEach((v) => v !== e.target && v.pause());
  },
  true,
);

// Drive and Instagram players run in separate frames that can't be paused from outside,
// so they are left alone: every card stays playable. Uploaded videos are paused above.

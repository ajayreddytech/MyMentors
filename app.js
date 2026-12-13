import { firebaseConfig } from "./firebase-config.js";
import { merge3 } from "./merge.js";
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
  runTransaction,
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
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  reorder: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  external: '<path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  more: '<circle cx="5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M18 20h3v1M20 18h1"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  bicep: '<path d="M12.409 13.017A5 5 0 0 1 22 15c0 3.866-4 7-9 7-4.077 0-8.153-.82-10.371-2.462-.426-.316-.631-.832-.62-1.362C2.118 12.723 2.627 2 10 2a3 3 0 0 1 3 3 2 2 0 0 1-2 2c-1.105 0-1.64-.444-2-1"/><path d="M15 14a5 5 0 0 0-7.584 2"/><path d="M9.964 6.825C8.019 7.977 9.5 13 8 15"/>',
  creator: '<rect x="3" y="3" width="18" height="14" rx="3"/><circle cx="12" cy="8" r="2.6"/><path d="M7.5 14.5c.7-1.6 2.4-2.5 4.5-2.5s3.8.9 4.5 2.5"/><path d="M9 21h6M12 17v4"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
$$("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

const LABEL = { post: "Post", reel: "Reel", tv: "IGTV", video: "Video", drive: "Drive Video", profile: "Profile" };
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
let wisdom = [];
let bulkTarget = "feed"; // which collection the Paste Many Links box writes to
let unsubNotes = null;
let unsubFeed = null;
let unsubWisdom = null;
let unsubRecall = null;
let unsubCreators = null;
let recallItems = []; // the checklist: one entry per note to recall
let creators = []; // Instagram profiles saved from the share sheet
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
  retryPendingEdits();
}

function leaveApp() {
  stopListeners();
  notes = [];
  feed = [];
  wisdom = [];
  showScreen("signin");
}

/* ============ Realtime Sync ============ */
function stopListeners() {
  unsubNotes?.();
  unsubFeed?.();
  unsubWisdom?.();
  unsubRecall?.();
  unsubCreators?.();
  unsubNotes = unsubFeed = unsubWisdom = unsubRecall = unsubCreators = null;
}

function startListeners(uid) {
  stopListeners();
  const opts = { serverTimestamps: "estimate" };
  unsubNotes = onSnapshot(
    collection(db, "users", uid, "notes"),
    (snap) => {
      notes = snap.docs.map((d) => ({ id: d.id, ...d.data(opts) }));
      $("#notes-count").textContent = sortedNotes().length;
      renderNotes();
      if (accountDialog.open) renderAccount();
      tidyOlderNotes();
      applyRemoteToReader();
      renderRecall();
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
  unsubWisdom = onSnapshot(
    query(collection(db, "users", uid, "wisdom"), orderBy("createdAt", "desc")),
    (snap) => {
      wisdom = snap.docs.map((d) => ({ id: d.id, ...d.data(opts) }));
      renderWisdom();
    },
    (err) => toast(`Mentor Wisdom Sync: ${err.message}`),
  );
  unsubRecall = onSnapshot(
    collection(db, "users", uid, "recall"),
    (snap) => {
      recallItems = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderRecall();
    },
    (err) => toast(`Recall Sync: ${err.message}`),
  );
  unsubCreators = onSnapshot(
    query(collection(db, "users", uid, "creators"), orderBy("createdAt", "desc")),
    (snap) => {
      creators = snap.docs.map((d) => ({ id: d.id, ...d.data(opts) }));
      renderCreators();
    },
    (err) => toast(`Creators Sync: ${err.message}`),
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

// Soft pastel colours. Each note's colour is set by its place in the list as it's shown, so the same
// colour never sits next to another. Stepping by 3 through 7 colours never lands on the same colour twice in a row.
const PASTELS = ["#f6b6c8", "#a8d8ff", "#b7e4c7", "#ffd9a0", "#d4bfff", "#fff0a0", "#9ff0e4"];
const tintOf = new Map();
function assignTints(shownNotes) {
  tintOf.clear();
  shownNotes.forEach((n, i) => tintOf.set(n.id, PASTELS[(i * 3) % PASTELS.length]));
}
function pastelFor(id) {
  return tintOf.get(id) ?? PASTELS[0];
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

// Matching titles come first, then notes that match only inside their text
function renderResults(parsed) {
  let hits = 0;
  const titled = [];
  const inText = [];
  // Colours follow the order shown: title matches first, then the rest
  const matched = sortedNotes().filter((n) => noteMatches(n, parsed));
  const isTitled = (n) => hitRanges(tokenize(n.title || ""), parsed).length > 0;
  assignTints([...matched.filter(isTitled), ...matched.filter((n) => !isTitled(n))]);
  for (const n of sortedNotes()) {
    if (!noteMatches(n, parsed)) continue;
    const text = n.content || "";
    const titleRanges = hitRanges(tokenize(n.title || ""), parsed);
    const contentRanges = hitRanges(tokenize(text), parsed);
    hits += titleRanges.length + contentRanges.length;
    const snippets = contentRanges.map((r, k) => snippetHtml(n.id, text, contentRanges, r, k)).join("");
    const card = `
      <article class="card note-card result-card" tabindex="0" role="button" data-id="${esc(n.id)}" style="--tint:${pastelFor(n.id)}">
        <h3>${markRanges(n.title || "", titleRanges)}</h3>
        ${snippets ? `<div class="snippets">${snippets}</div>` : ""}
      </article>`;
    (titleRanges.length ? titled : inText).push(card);
  }
  const noteCount = titled.length + inText.length;
  const group = (heading, cards) =>
    cards.length
      ? `<section class="note-section"><h3 class="section-label">${heading}</h3><div class="notes-grid">${cards.join("")}</div></section>`
      : "";
  $("#notes-list").innerHTML = noteCount
    ? `<p class="result-count">${hits} ${hits === 1 ? "match" : "matches"} in ${noteCount} ${noteCount === 1 ? "note" : "notes"}</p>${group("Matching Titles", titled)}${group("Inside Notes", inText)}`
    : "";
  const empty = $("#notes-empty");
  empty.classList.toggle("hidden", noteCount > 0);
  empty.textContent = "No Notes Match Your Search.";
}

function renderNotes() {
  if (drag) return; // a note is being dragged; the list is redrawn when it's dropped
  $("#notes-count").textContent = sortedNotes().length;
  if (reordering) return renderReorder();
  const parsed = parseSearch($("#note-search").value);
  if (parsed.phrases.length || parsed.terms.length) return renderResults(parsed);

  const list = sortedNotes();
  const reading = list.filter(isPinned);
  const others = list.filter((n) => !isPinned(n));
  assignTints([...reading, ...others]);
  $("#notes-list").innerHTML =
    (reading.length ? noteSection("Reading Now", "reading", reading) : "") +
    (others.length ? noteSection("All Notes", "all", others) : "");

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

/* ============ Tidy Note Text ============
   Tidies the text of every note: a capital letter at the start of each sentence, a lone "i" as "I",
   a space after each comma, no space before punctuation, and a full stop at the end of a sentence-like line
   (six or more words). Question and exclamation marks are never added. Links and addresses are left alone.
   Runs on every save, and once over older notes in the background. */
const isUrlToken = (t) => /:\/\/|^www\.|@/i.test(t);
const TIDY_VERSION = 2; // bump when the rules change, so notes are tidied again

// Contractions typed without an apostrophe ("dont" -> "don't"), kept to forms that are never anything else
const CONTRACTIONS = {
  dont: "don't", doesnt: "doesn't", didnt: "didn't", cant: "can't", wont: "won't", isnt: "isn't", arent: "aren't",
  wasnt: "wasn't", werent: "weren't", havent: "haven't", hasnt: "hasn't", hadnt: "hadn't", couldnt: "couldn't",
  shouldnt: "shouldn't", wouldnt: "wouldn't", im: "I'm", ive: "I've", youre: "you're", theyre: "they're", weve: "we've",
  youve: "you've", theyve: "they've", youll: "you'll", theyll: "they'll", thats: "that's", whats: "what's",
  lets: "let's", theres: "there's", heres: "here's", shes: "she's", hes: "he's",
};
const CONTRACTION_RE = new RegExp(`\\b(${Object.keys(CONTRACTIONS).join("|")})\\b`, "gi");

// Common pairs that take a hyphen when used together
const HYPHENATED = [
  ["well known", "well-known"], ["well being", "well-being"], ["self esteem", "self-esteem"],
  ["self confidence", "self-confidence"], ["self discipline", "self-discipline"], ["self worth", "self-worth"],
  ["long term", "long-term"], ["short term", "short-term"], ["full time", "full-time"], ["part time", "part-time"],
  ["day to day", "day-to-day"], ["step by step", "step-by-step"], ["face to face", "face-to-face"],
  ["up to date", "up-to-date"], ["state of the art", "state-of-the-art"], ["so called", "so-called"],
  ["high quality", "high-quality"], ["low cost", "low-cost"], ["time consuming", "time-consuming"],
  ["cost effective", "cost-effective"], ["co founder", "co-founder"], ["first class", "first-class"],
].map(([from, to]) => [new RegExp(`\\b${from.replace(/ /g, "\\s+")}\\b`, "gi"), to]);

// Keeps the capital of the word it replaces ("Dont" -> "Don't")
const matchCase = (src, repl) => (src[0] !== src[0].toLowerCase() ? repl[0].toUpperCase() + repl.slice(1) : repl);

// Word-level fixes: apostrophes, hyphens, and a question mark for a question that already ends in a full stop.
// Addresses are left exactly as they are.
function fixWords(text) {
  return text
    .split(/(\S*(?::\/\/|www\.)\S*)/i)
    .map((part, i) => {
      if (i % 2) return part;
      let t = part.replace(CONTRACTION_RE, (m) => matchCase(m, CONTRACTIONS[m.toLowerCase()]));
      for (const [re, to] of HYPHENATED) t = t.replace(re, (m) => matchCase(m, to));
      // "What is it." or "Are you ready." at the start of a sentence become questions
      t = t.replace(
        /(^|[.!?\n]\s+)((?:what|where|when|why|how|who|which)\s+(?:is|are|was|were|do|does|did|can|could|will|would|should|have|has|had|am)\b[^.!?\n]*)\./gi,
        "$1$2?",
      );
      t = t.replace(
        /(^|[.!?\n]\s+)((?:is|are|was|were|do|does|did|can|could|will|would|should|have|has|had|am)\s+(?:i|you|we|they|he|she|it|this|that|there)\b[^.!?\n]*)\./gi,
        "$1$2?",
      );
      return t;
    })
    .join("");
}

// Tidies one piece of text. `st` carries the state across pieces of the same note (and the same paragraph).
function tidyRun(text, st) {
  const s = text.replace(/[ \t]+/g, " ").replace(/ ([,.;:!?])/g, "$1");
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const wordStart = i === 0 ? st.afterSpace : /\s/.test(s[i - 1]);
    if (wordStart && /\S/.test(c) && !st.skip) {
      const token = s.slice(i).match(/^\S+/)[0];
      if (isUrlToken(token)) st.skip = token.length; // addresses are copied exactly
    }
    if (st.skip) {
      out += c;
      st.skip--;
      continue;
    }
    if (c === "\n") {
      st.capNext = true;
      out += c;
      continue;
    }
    if (c === "." || c === "!" || c === "?") {
      out += c;
      st.capNext = i + 1 >= s.length || /\s/.test(s[i + 1]);
      continue;
    }
    if (c === "," && /\p{L}/u.test(s[i + 1] ?? "")) {
      out += ", ";
      continue;
    }
    if (st.capNext && /\p{Ll}/u.test(c)) {
      out += c.toUpperCase();
      st.capNext = false;
      continue;
    }
    if (/\S/.test(c)) st.capNext = false;
    out += c;
  }
  if (s.length) st.afterSpace = /\s/.test(s[s.length - 1]);
  return out.replace(/(^|\s)i(?=\s|$|[.,;:!?'])/g, "$1I");
}

// Adds a full stop to a sentence-like line (six or more words, not ending in a link or punctuation)
function fullStopLine(line) {
  const t = line.trimEnd();
  const words = t.trim().split(/\s+/);
  const endsOk = /[\p{L}\p{N})]$/u.test(t) && !isUrlToken(words[words.length - 1]);
  return words.length >= 6 && endsOk ? `${t}.` : line;
}

function tidyPlain(text) {
  const st = { capNext: true, afterSpace: true, skip: 0 };
  return tidyRun(fixWords(text), st).split("\n").map((line) => fullStopLine(line.replace(/^[ \t]+/, ""))).join("\n");
}

// Each paragraph is tidied on its own, with its own sentence start
function tidyHtml(html) {
  const body = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
  for (const p of body.querySelectorAll("p")) {
    const st = { capNext: true, afterSpace: true, skip: 0 };
    const texts = [];
    const collect = (node) => {
      for (const ch of node.childNodes) {
        if (ch.nodeType === Node.TEXT_NODE) texts.push(ch);
        else if (ch.nodeName !== "IMG") collect(ch);
      }
    };
    collect(p);
    for (const t of texts) t.data = tidyRun(fixWords(t.data), st);
    const line = texts.map((t) => t.data).join("");
    const stopped = fullStopLine(line);
    if (stopped !== line) {
      const last = texts.filter((t) => t.data.trim()).pop();
      if (last) last.data = last.data.trimEnd() + ".";
    }
  }
  return body.innerHTML;
}

// The tidied version of a note's text (and its rich body, when it has one)
function tidyNote({ content = "", html }) {
  if (html) {
    const tidied = tidyHtml(html);
    return { html: tidied, content: htmlToText(tidied) };
  }
  return { content: tidyPlain(content), html };
}

async function saveNote({ id = null, title, content, html }) {
  const tidy = tidyNote({ content, html });
  const payload = {
    title: titleCase((title || "").trim()) || "Untitled Note",
    content: tidy.content,
    updatedAt: serverTimestamp(),
    tidyVersion: TIDY_VERSION,
  };
  if (html !== undefined) payload.html = html ? tidy.html : null; // rich note body (pictures), null when there are none
  const col = collection(db, "users", user.uid, "notes");
  if (id) await setDoc(doc(col, id), payload, { merge: true });
  else await addDoc(col, { ...payload, pinned: true, order: -Date.now(), createdAt: serverTimestamp() }); // new notes start in Reading Now
}

// Older notes are tidied once, in the background, and marked so they aren't checked again
let tidying = false;
async function tidyOlderNotes() {
  if (tidying || !user) return;
  const todo = notes.filter((n) => (n.tidyVersion ?? 0) < TIDY_VERSION && n.id !== live?.id); // never the note being edited
  if (!todo.length) return;
  tidying = true;
  try {
    for (let i = 0; i < todo.length; i += 400) {
      const batch = writeBatch(db);
      for (const n of todo.slice(i, i + 400)) {
        const tidy = tidyNote({ content: n.content || "", html: n.html || undefined });
        const update = { tidyVersion: TIDY_VERSION };
        if (tidy.content !== (n.content || "")) update.content = tidy.content;
        if (n.html && tidy.html !== n.html) update.html = tidy.html;
        batch.set(doc(db, "users", user.uid, "notes", n.id), update, { merge: true });
      }
      await batch.commit();
    }
  } catch (err) {
    toast(`Couldn't Tidy Notes: ${err.message}`);
  } finally {
    tidying = false;
  }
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

let menuNoteId = null;
const notesList = $("#notes-list");
const noteMenu = $("#note-menu");

/* Mentor Notes. Press and hold a note for its Pin / Delete menu. Reorder mode (the reorder button) is for moving notes:
   drag each note by its grip, then tap Done to save the new order. */
const MENU_MS = 550;
const SLOP = 10; // px a finger may wander before a press counts as scrolling
let press = null; // a note held for the menu: { card, id, x, y, timer }
let drag = null; // a note being dragged in reorder mode: { card, grid, offX, offY, lastX, lastY, raf }
let pressFired = false; // swallows the click that follows a menu
let reordering = false;

const noteIdsIn = (grid) => [...grid.querySelectorAll(".note-card")].map((c) => c.dataset.id);

function cancelPress() {
  if (!press) return;
  clearTimeout(press.timer);
  press = null;
}

function menuFromHold() {
  if (!press) return;
  const { card, id } = press;
  press = null;
  pressFired = true;
  navigator.vibrate?.(25);
  openNoteMenu(id, card);
}

function startDrag(e, card) {
  const r = card.getBoundingClientRect();
  drag = {
    card,
    grid: card.parentElement,
    offX: e.clientX - r.left,
    offY: e.clientY - r.top,
    lastX: e.clientX,
    lastY: e.clientY,
    raf: 0,
  };
  card.classList.add("is-dragging");
  navigator.vibrate?.(12);
  autoScroll();
}

// Near the top or bottom of the screen, the page scrolls while a note is held there
function autoScroll() {
  if (!drag) return;
  const EDGE = 96;
  const { lastY } = drag;
  let dy = 0;
  if (lastY < EDGE) dy = -Math.ceil((EDGE - lastY) / 5);
  else if (lastY > innerHeight - EDGE) dy = Math.ceil((lastY - (innerHeight - EDGE)) / 5);
  if (dy) {
    window.scrollBy(0, dy);
    dragTo(drag.lastX, drag.lastY);
  }
  drag.raf = requestAnimationFrame(autoScroll);
}

// The held note follows the finger. Its slot is the place its centre has reached among the other notes.
function dragTo(x, y) {
  const { card, grid } = drag;
  drag.lastX = x;
  drag.lastY = y;
  card.style.display = "none"; // measure the other notes as if this one weren't there, so the slot can't flicker
  const others = [...grid.querySelectorAll(".note-card")].filter((c) => c !== card);
  let k = others.findIndex((c) => {
    const r = c.getBoundingClientRect();
    return r.top + r.height / 2 > y;
  });
  card.style.display = "";
  if (k === -1) k = others.length;
  const want = others[k] ?? null;
  if (want !== card.nextElementSibling) grid.insertBefore(card, want);

  card.style.transform = "";
  const r = card.getBoundingClientRect();
  card.style.transform = `translate(${x - drag.offX - r.left}px, ${y - drag.offY - r.top}px)`;
}

function endDrag() {
  if (!drag) return;
  cancelAnimationFrame(drag.raf);
  drag.card.classList.remove("is-dragging");
  drag.card.style.transform = "";
  drag = null;
}

// Reorder mode: one flat list of every note, in its current order
const reorderCard = (n) => `
      <article class="card note-card reorder-card" data-id="${esc(n.id)}" style="--tint:${pastelFor(n.id)}">
        <span class="grip" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg></span>
        <h3>${esc(n.title)}</h3>
      </article>`;

function renderReorder() {
  const list = sortedNotes();
  assignTints(list);
  $("#notes-list").innerHTML = `<p class="result-count">Drag Each Note by Its Grip. Tap Reorder When You're Done.</p><div class="notes-grid reorder-grid">${list.map(reorderCard).join("")}</div>`;
  $("#notes-empty").classList.add("hidden");
}

// Saves the order from reorder mode. Each note's `order` is its position in the list.
function saveOrder(ids) {
  const byId = new Map(sortedNotes().map((n) => [n.id, n]));
  const batch = writeBatch(db);
  let changed = 0;
  ids.forEach((id, i) => {
    const note = byId.get(id);
    if (!note || note.order === i) return;
    note.order = i; // show the new order at once, before the server confirms it
    batch.set(doc(db, "users", user.uid, "notes", id), { order: i }, { merge: true });
    changed++;
  });
  if (changed) batch.commit().catch((err) => toast(`Couldn't Save Order: ${err.message}`));
}

const reorderBtn = $("#reorder-notes-btn");
function setReordering(on) {
  reordering = on;
  $("#note-search").disabled = on;
  if (on) $("#note-search").value = "";
  reorderBtn.classList.toggle("is-on", on);
  reorderBtn.title = on ? "Done Reordering" : "Reorder Notes";
  reorderBtn.setAttribute("aria-label", reorderBtn.title);
  reorderBtn.setAttribute("aria-pressed", String(on));
}
reorderBtn.addEventListener("click", () => {
  if (!reordering) {
    setReordering(true);
    renderNotes();
    return;
  }
  endDrag();
  setReordering(false);
  saveOrder(noteIdsIn($("#notes-list .reorder-grid")));
  renderNotes();
});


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
  if (reordering) {
    const card = e.target.closest(".grip")?.closest(".note-card");
    if (!card) return;
    e.preventDefault();
    startDrag(e, card);
    return;
  }
  const card = e.target.closest(".note-card");
  if (!card || (e.pointerType === "mouse" && e.button !== 0)) return;
  cancelPress();
  pressFired = false;
  press = { card, id: card.dataset.id, x: e.clientX, y: e.clientY, timer: setTimeout(menuFromHold, MENU_MS) };
});
document.addEventListener("pointermove", (e) => {
  if (drag) {
    drag.moved = true;
    dragTo(e.clientX, e.clientY);
  } else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) {
    cancelPress(); // moving early is scrolling, not a hold
  }
});
const finishPointer = () => {
  cancelPress();
  endDrag();
};
document.addEventListener("pointerup", finishPointer);
document.addEventListener("pointercancel", finishPointer);
// While a note is being dragged, the page must not scroll under the finger
document.addEventListener(
  "touchmove",
  (e) => {
    if (drag) e.preventDefault();
  },
  { passive: false },
);
notesList.addEventListener("contextmenu", (e) => {
  if (e.target.closest(".note-card")) e.preventDefault();
});

notesList.addEventListener("click", (e) => {
  if (pressFired) {
    pressFired = false;
    return;
  }
  if (reordering) return; // in reorder mode a tap doesn't open the note
  const snip = e.target.closest(".snippet");
  const card = e.target.closest(".note-card");
  if (!snip && !card) return;
  const parsed = parseSearch($("#note-search").value);
  const searching = parsed.phrases.length > 0 || parsed.terms.length > 0;
  if (snip) return openReader(snip.dataset.id, { parsed, hit: Number(snip.dataset.hit) });
  openReader(card.dataset.id, { parsed: searching ? parsed : null, hit: 0 });
});
notesList.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.classList?.contains("note-card")) openReader(e.target.dataset.id);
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
  const body = $("#reader-body");
  // Edits from an earlier visit that never reached the server are shown again, not lost
  const unsent = pendingEdits()[id];
  $("#reader-title").textContent = unsent ? unsent.local.title : currentNote.title;
  body.innerHTML = unsent ? unsent.local.html : bodyHtmlOf(currentNote);
  body.scrollTop = 0;
  // Plain text on open: no box and no cursor. A tap on the note makes it editable (see enterReaderEdit)
  readerEditing = false;
  body.contentEditable = "false";
  body.classList.remove("is-editing");
  readerTitle.contentEditable = "false";
  readerTitle.classList.remove("is-editing");
  applyReaderSize();
  applyReadingTheme(readingTheme);
  $("#reader").showModal();
  // Open as plain text: no cursor or box until the note is tapped
  document.activeElement?.blur();
  startLiveSession(id, unsent);
  if (opts.parsed) highlightMatches(opts.parsed, opts.hit ?? 0);
  else $("#hit-bar").classList.add("hidden");
}
function applyReaderSize() {
  document.documentElement.style.setProperty("--reader-size", `${readerSize}px`);
  localStorage.setItem("mm-reader-size", String(readerSize));
}
/* Reading theme: one icon button cycles through the themes on each tap */
const READING_THEMES = ["night", "midnight", "espresso", "forest", "dusk", "navy", "ink", "sage", "plum", "ocean", "cocoa", "indigo"];
let readingTheme = READING_THEMES.includes(localStorage.getItem("mm-reading-theme"))
  ? localStorage.getItem("mm-reading-theme")
  : "night";

function applyReadingTheme(name) {
  readingTheme = name;
  $("#reader .sheet").dataset.reading = name;
  localStorage.setItem("mm-reading-theme", name);
}
$("#reader-theme-btn").addEventListener("click", () => {
  const next = READING_THEMES[(READING_THEMES.indexOf(readingTheme) + 1) % READING_THEMES.length];
  applyReadingTheme(next);
});

/* Inline editing inside the reader: tap the text to place the cursor and type */
const readerBody = $("#reader-body");
let readerEditing = false;

const readerTitle = $("#reader-title");

// A tap on the open note makes the title and text editable, and puts the cursor where it was tapped.
function enterReaderEdit(e) {
  if (readerEditing || !currentNote) return;
  // Caret position is read before the text becomes editable, at the tapped point
  let range = null;
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
    if (pos) {
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
      range.collapse(true);
    }
  } else if (document.caretRangeFromPoint) {
    range = document.caretRangeFromPoint(e.clientX, e.clientY);
  }
  readerEditing = true;
  readerBody.contentEditable = "true";
  readerBody.classList.add("is-editing");
  readerTitle.contentEditable = "true";
  readerTitle.classList.add("is-editing");
  const tapped = e.currentTarget;
  tapped.focus();
  if (range && tapped.contains(range.startContainer)) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

function finishReaderEdit() {
  readerEditing = false;
  readerBody.contentEditable = "false";
  readerBody.classList.remove("is-editing");
  readerTitle.contentEditable = "false";
  readerTitle.classList.remove("is-editing");
  readerTitle.textContent = normTitle(readerTitle.textContent);
  // Whatever is still unsent goes to the server in the background; the reader closes straight away
  const session = live;
  const local = session ? readLive() : null;
  live = null;
  clearTimeout(syncTimer);
  if (session) closeLive(session, local);
}

// Links don't open by themselves in the note, so a tapped link pill opens here and does not start editing
readerBody.addEventListener("click", (e) => {
  const link = e.target.closest("a[href]");
  if (link) {
    window.open(link.href, "_blank", "noopener,noreferrer");
    return;
  }
  enterReaderEdit(e);
});
readerTitle.addEventListener("click", enterReaderEdit);

async function closeReader() {
  await finishReaderEdit();
  $("#reader").close();
}
$("#reader").addEventListener("cancel", (e) => {
  e.preventDefault();
  closeReader();
});

$("#reader-close").addEventListener("click", closeReader);

/* ============ Live Sync (the note open in the reader) ============
   While a note is open, each change is sent to the cloud a moment after typing pauses, and changes made on
   other devices appear on screen straight away. Every save starts from the latest copy on the server and merges
   the two sets of edits letter by letter, so edits from two devices are combined, never overwritten.
   Only when the very same letters were changed on two devices at once is your version kept as a "(Copy)" note. */
const SYNC_DELAY = 0; // send right away: no waiting for typing to pause
const RETRY_DELAY = 5000; // ms before trying again after a failed save
const PENDING_KEY = "mm-pending-notes"; // edits that couldn't be saved yet, kept on this device
let live = null; // { id, base: { title, html }, needsTidy } for the note open in the reader
let syncTimer = null;
let retryTimer = null;
let syncBusy = false;
let composing = false; // a keyboard is building a word (phones), so don't redraw the text yet
let remoteWaiting = false;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const normTitle = (t) => titleCase(String(t ?? "").replace(/\s+/g, " ").trim()) || "Untitled Note";
const bodyHtmlOf = (n) => (n.html ? sanitizeNoteHtml(n.html) : textToParagraphs(n.content || "")); // older notes: paragraphs from text

// The body as it is read back from the page: links shown short are read back as their full address
function readBody(root) {
  const copy = root.cloneNode(true);
  copy.querySelectorAll("a[data-url]").forEach((a) => a.replaceWith(document.createTextNode(a.dataset.url)));
  return sanitizeNoteHtml(copy.innerHTML);
}
const bodyRepr = (html) => {
  const tmp = document.createElement("div");
  tmp.innerHTML = html;
  return readBody(tmp);
};
const readTitle = () => normTitle(readerTitle.textContent);
const readLive = () => ({ title: readTitle(), html: readBody(readerBody) });
const sameDoc = (a, b) => a.title === b.title && a.html === b.html;

// Combines two sets of changes made to the same note. Returns the merged note, or null if they clash.
function mergeDocs(base, theirs, mine) {
  let title;
  if (theirs.title === base.title) title = mine.title;
  else if (mine.title === base.title || mine.title === theirs.title) title = theirs.title;
  else return null;
  const html = merge3(base.html, theirs.html, mine.html);
  return html === null ? null : { title, html };
}

// Keeps the caret where it is while the text is redrawn
function keepCaret(el, change) {
  const sel = window.getSelection();
  let offset = null;
  if (sel.rangeCount && el.contains(sel.anchorNode)) {
    const r = document.createRange();
    r.setStart(el, 0);
    r.setEnd(sel.anchorNode, sel.anchorOffset);
    offset = r.toString().length;
  }
  change();
  if (offset === null) return;
  let left = offset;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (left <= node.data.length) {
      const r = document.createRange();
      r.setStart(node, left);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      return;
    }
    left -= node.data.length;
  }
}

// Shows a note's title and body on screen (only what changed is redrawn)
function showRepr(target) {
  if (readTitle() !== target.title) keepCaret(readerTitle, () => (readerTitle.textContent = target.title));
  const html = sanitizeNoteHtml(target.html);
  if (readBody(readerBody) !== html) keepCaret(readerBody, () => (readerBody.innerHTML = html));
}

// Edits that didn't reach the server are kept on this device until they do
const pendingEdits = () => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY)) || {};
  } catch {
    return {};
  }
};
function setPendingEdits(all) {
  if (Object.keys(all).length) localStorage.setItem(PENDING_KEY, JSON.stringify(all));
  else localStorage.removeItem(PENDING_KEY);
}
function savePendingEdit(id, base, local) {
  setPendingEdits({ ...pendingEdits(), [id]: { base, local } });
}
function clearPendingEdit(id) {
  const all = pendingEdits();
  delete all[id];
  setPendingEdits(all);
}

// Writes a note's text to the server. It runs as a transaction, so it always starts from the latest server copy.
// Returns { status, doc } where doc is the note as it now stands on the server ("saved", "same", "gone")
// or the server's version when a copy had to be made ("copy").
async function pushNote(id, base, local, { tidy }) {
  const ref = doc(db, "users", user.uid, "notes", id);
  let outcome;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      outcome = { status: "gone" };
      return;
    }
    const data = snap.data();
    const server = { title: normTitle(data.title), html: bodyRepr(bodyHtmlOf(data)) };
    const merged = mergeDocs(base, server, local);
    if (!merged) {
      outcome = { status: "copy", doc: server };
      return;
    }
    const html = tidy && merged.html ? tidyNote({ html: merged.html }).html : merged.html;
    const candidate = { title: merged.title, html: bodyRepr(html) };
    if (sameDoc(candidate, server)) {
      outcome = { status: "same", doc: server };
      return;
    }
    const payload = {
      title: merged.title,
      content: htmlToText(html),
      html: html || null,
      updatedAt: serverTimestamp(),
    };
    if (tidy) payload.tidyVersion = TIDY_VERSION;
    tx.set(ref, payload, { merge: true });
    outcome = { status: "saved", doc: candidate };
  });
  return outcome;
}

// Shows the sync state under the note's title, so it's clear whether changes are going through
function syncStatus(text, bad = false) {
  const el = $("#sync-status");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("bad", bad);
}

// Sends the note's current text. Returns true once it's safely on the server (or there was nothing to send).
async function syncNow(session, local, { final = false } = {}) {
  if (!user) return false;
  if (sameDoc(local, session.base) && !(final && session.needsTidy)) return true;
  if (live === session) syncStatus("Saving…");
  if (bytesOf(local.html) > MAX_NOTE_BYTES) {
    toast("Too Large. Use Fewer or Smaller Pictures.");
    return false;
  }
  if (syncBusy) {
    scheduleSync();
    return false;
  }
  syncBusy = true;
  try {
    const out = await pushNote(session.id, session.base, local, { tidy: final });
    if (out.status === "gone") {
      session.base = local;
      toast("This Note Was Deleted Forever");
      return true;
    }
    if (out.status === "copy") {
      // The same words were changed on two devices at once: keep this version as a copy, show the server's
      await saveNote({ title: `${local.title} (Copy)`, html: local.html });
      session.base = out.doc;
      if (live === session) showRepr(out.doc);
      toast("Changed On Another Device At The Same Time. Your Version Is Saved As a Copy.");
      return true;
    }
    session.base = out.doc;
    if (out.status === "saved") session.needsTidy = !final;
    if (final && out.status !== "copy") session.needsTidy = false;
    if (live === session && sameDoc(readLive(), local) && !sameDoc(readLive(), out.doc)) showRepr(out.doc);
    if (live === session) syncStatus("Live: saved");
    console.info("[sync] pushed", out.status, session.id);
    return true;
  } catch (err) {
    console.error("[sync] push failed", err);
    if (live === session) syncStatus(`Not synced yet: ${err.code || err.message}. Your text is kept.`, true);
    clearTimeout(retryTimer);
    if (!final) retryTimer = setTimeout(scheduleSync, RETRY_DELAY);
    return false;
  } finally {
    syncBusy = false;
  }
}

function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    if (!live) return;
    const session = live;
    const saved = await syncNow(session, readLive());
    if (saved && live === session && !sameDoc(readLive(), session.base)) scheduleSync(); // typed more while saving
  }, SYNC_DELAY);
}

// Runs when the reader closes: sends the final, tidied text
async function closeLive(session, local) {
  while (syncBusy) await wait(100);
  const hadChanges = !sameDoc(local, session.base) || session.needsTidy;
  const sent = await syncNow(session, local, { final: true }).catch(() => false);
  if (sent) clearPendingEdit(session.id);
  else savePendingEdit(session.id, session.base, local);
  if (sent && hadChanges) toast("Note Saved");
}

function startLiveSession(id, unsent) {
  if (unsent) {
    // Resume edits that didn't reach the server last time, against the base they were made from
    live = { id, base: unsent.base, needsTidy: true };
    clearPendingEdit(id);
    scheduleSync();
  } else {
    live = { id, base: readLive(), needsTidy: false };
  }
}

// Changes made on another device arrive here and are merged into the note that is open
function applyRemoteToReader() {
  if (!live) return;
  const n = notes.find((x) => x.id === live.id);
  if (!n) return;
  const server = { title: normTitle(n.title), html: bodyRepr(bodyHtmlOf(n)) };
  if (sameDoc(server, live.base)) return; // nothing new (this includes our own saves coming back)
  console.info("[sync] change arrived from the server", live.id);
  if (composing) {
    remoteWaiting = true;
    return;
  }
  const local = readLive();
  if (sameDoc(local, live.base)) {
    live.base = server;
    showRepr(server);
    syncStatus("Updated from another device");
    return;
  }
  const merged = mergeDocs(live.base, server, local);
  live.base = server;
  if (merged) {
    showRepr(merged);
    scheduleSync();
  } else {
    // Same words changed on both devices: show the other device's version, keep yours as a copy
    showRepr(server);
    saveNote({ title: `${local.title} (Copy)`, html: local.html });
    toast("Changed On Another Device At The Same Time. Your Version Is Saved As a Copy.");
  }
}

// Edits made on this device go to the server a moment after typing pauses
// "Composing" is the keyboard building a word. It only holds back changes arriving from other devices,
// and clears itself when the composition ends, when typing continues normally, or after a short pause.
let compositionTimer = null;
function setComposing(on) {
  composing = on;
  clearTimeout(compositionTimer);
  if (on) compositionTimer = setTimeout(() => setComposing(false), 2000);
  else if (remoteWaiting) {
    remoteWaiting = false;
    applyRemoteToReader();
  }
}
document.addEventListener("input", (e) => {
  if (!live || !e.target.matches?.("#reader-title, #reader-body")) return;
  if (!e.isComposing && composing) setComposing(false);
  scheduleSync();
});
for (const el of [readerTitle, readerBody]) {
  el.addEventListener("compositionstart", () => setComposing(true));
  el.addEventListener("compositionend", () => {
    setComposing(false);
    scheduleSync();
  });
}

// Edits that failed to save earlier are sent again, whenever the app is online
async function retryPendingEdits() {
  if (!user) return;
  const all = pendingEdits();
  for (const id of Object.keys(all)) {
    if (live?.id === id) continue;
    const { base, local } = all[id];
    try {
      const out = await pushNote(id, base, local, { tidy: true });
      if (out.status === "copy") await saveNote({ title: `${local.title} (Copy)`, html: local.html });
      clearPendingEdit(id);
    } catch {
      // still offline: kept, and tried again later
    }
  }
}
window.addEventListener("online", retryPendingEdits);
setInterval(retryPendingEdits, 30000);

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

/* ============ Dictation: spoken punctuation ============
   Dictating into a note with the keyboard's microphone: the words for punctuation become the symbols.
   "comma" gives ",", and "double quotes" gives a quotation mark. Works in note titles and note text. */
const SPOKEN_RE =
  /(\s*)\b(full stop|period|comma|semi ?colon|colon|exclamation (?:mark|point)|question mark|hyphen|apostrophe|double quotes?|single quotes?)(\s*)$/i;
const SPOKEN_SYMBOLS = [
  [/^(?:full stop|period)$/i, "."],
  [/^comma$/i, ","],
  [/^semi ?colon$/i, ";"],
  [/^colon$/i, ":"],
  [/^exclamation/i, "!"],
  [/^question mark$/i, "?"],
  [/^hyphen$/i, "-"],
  [/^apostrophe$/i, "'"],
];

// For a spoken phrase at the end of `before` (the text up to the cursor): where it starts, and what to put in its place
function spokenReplacement(before) {
  const m = before.match(SPOKEN_RE);
  if (!m) return null;
  const [all, lead, word, trail] = m;
  const start = before.length - all.length;
  const head = before.slice(0, start);
  let symbol;
  let opening = false;
  if (/^double quotes?$/i.test(word)) {
    symbol = '"';
    opening = (head.match(/"/g) || []).length % 2 === 0; // an odd count means a quote is already open
  } else if (/^single quotes?$/i.test(word)) {
    symbol = "'";
    opening = (head.match(/(?:^|\s)'/g) || []).length % 2 === 0;
  } else {
    symbol = SPOKEN_SYMBOLS.find(([re]) => re.test(word))[1];
  }
  // An opening quote keeps the space before it; other symbols and closing quotes sit right against the word before them
  return { start, text: (opening ? lead : "") + symbol + trail };
}

// Swaps a spoken phrase just typed at the cursor for its symbol (inputs, text areas and editable text)
function convertSpokenIn(el) {
  if (el.matches("input, textarea")) {
    const pos = el.selectionEnd;
    const hit = spokenReplacement(el.value.slice(0, pos));
    if (hit) el.setRangeText(hit.text, hit.start, pos, "end");
    return;
  }
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return;
  const node = sel.anchorNode;
  if (node?.nodeType !== Node.TEXT_NODE || !el.contains(node)) return;
  const pos = sel.anchorOffset;
  const hit = spokenReplacement(node.data.slice(0, pos));
  if (!hit) return;
  node.replaceData(hit.start, pos - hit.start, hit.text);
  const caret = document.createRange();
  caret.setStart(node, hit.start + hit.text.length);
  caret.collapse(true);
  sel.removeAllRanges();
  sel.addRange(caret);
}

document.addEventListener("input", (e) => {
  if (e.isComposing) return; // leave the keyboard's word in progress alone
  if (e.target.matches?.("#compose-title, #compose-content, #reader-title, #reader-body")) convertSpokenIn(e.target);
});

/* ============ Feed ============ */
const FEED_EMPTY = `<p>Your Feed Is Empty.</p><p>Share An Instagram Post Or Reel To <strong>My Mentors</strong>, Or Paste Its Link Above.</p>`;
const WISDOM_EMPTY = `<p>No Saved Posts Yet.</p><p>Add From A QR Code Photo, Or Use <strong>Paste Many Links</strong>.</p>`;

// Edit mode is on per section: each card then gets a button to move it to the other section
const editMode = { feed: false, wisdom: false };
const OTHER = { feed: "wisdom", wisdom: "feed" };
const MOVE_LABEL = { feed: "Move To Mentor Wisdom", wisdom: "Move To Mentor Feed" };

function renderFeed() {
  renderList(feed, "#feed-list", "#feed-empty", FEED_EMPTY, "feed");
}

function renderWisdom() {
  renderList(wisdom, "#wisdom-list", "#wisdom-empty", WISDOM_EMPTY, "wisdom");
}

function renderList(items, listSel, emptySel, emptyHtml, name) {
  $(listSel).innerHTML = items
    .map((f, i) => {
      // Instagram embeds are cropped to the video itself (see .embed iframe in styles.css)
      const media =
        f.kind === "profile"
          ? `<div class="embed profile"><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer"><strong>@${esc(f.url.split("/").filter(Boolean).pop())}</strong><span>Open Instagram Profile</span></a></div>`
        : f.kind === "drive"
          ? `<div class="embed drive"><iframe src="${esc(f.embed)}" title="Google Drive Video" loading="${i < 4 ? "eager" : "lazy"}" allow="autoplay; fullscreen" allowfullscreen></iframe></div>`
          : f.kind === "video"
          ? `<div class="embed video"><video src="${esc(f.src)}" controls playsinline preload="metadata"></video></div>`
          : `<div class="embed ${f.kind === "post" ? "post" : "reel"}">
              <iframe src="${esc(f.embed)}" title="Instagram ${esc(LABEL[f.kind] || "Post")}" loading="${i < 4 ? "eager" : "lazy"}"
                allow="encrypted-media; fullscreen; clipboard-write; autoplay" allowfullscreen scrolling="no"></iframe>
            </div>`;
      const moveBar = editMode[name]
        ? `<div class="feed-foot"><button class="btn ghost" type="button" data-move="${esc(f.id)}">${MOVE_LABEL[name]}</button></div>`
        : "";
      return `
      <article class="feed-card" style="animation-delay:${Math.min(i, 10) * 60}ms">
        ${media}
        ${moveBar}
      </article>`;
    })
    .join("");

  const empty = $(emptySel);
  empty.classList.toggle("hidden", items.length > 0);
  empty.innerHTML = items.length ? "" : emptyHtml;
}

async function saveFeedItem(item, caption = "") {
  const data = { kind: item.kind, url: item.url, embed: item.embed, createdAt: serverTimestamp() };
  if (caption) data.caption = caption;
  // Deterministic id: sharing the same post twice just moves it to the top
  await setDoc(doc(db, "users", user.uid, "feed", item.id), data, { merge: true });
  toast(`Saved To Your Feed (${LABEL[item.kind]})`);
}

/* Mentor Wisdom: saved posts from QR photos and bulk paste, kept out of the Feed */
async function saveWisdomItem(item, caption = "") {
  const data = { kind: item.kind, url: item.url, embed: item.embed, createdAt: serverTimestamp() };
  if (caption) data.caption = caption;
  await setDoc(doc(db, "users", user.uid, "wisdom", item.id), data, { merge: true });
  toast(`Saved To Mentor Wisdom (${LABEL[item.kind]})`);
}

/* Edit mode: move a saved item between Mentor Feed and Mentor Wisdom. Both writes go in one batch,
   so the item is never in both places or in neither. Its date and any caption move with it. */
async function moveItem(id, from) {
  const to = OTHER[from];
  const item = (from === "feed" ? feed : wisdom).find((f) => f.id === id);
  if (!item) return;
  const { id: _id, ...data } = item;
  const batch = writeBatch(db);
  batch.set(doc(db, "users", user.uid, to, id), data);
  batch.delete(doc(db, "users", user.uid, from, id));
  try {
    await batch.commit();
    toast(to === "wisdom" ? "Moved To Mentor Wisdom" : "Moved To Your Feed");
  } catch (err) {
    toast(`Couldn't Move: ${err.message}`);
  }
}

["feed", "wisdom"].forEach((name) => {
  $(`#${name}-list`).addEventListener("click", (e) => {
    const btn = e.target.closest("[data-move]");
    if (btn) moveItem(btn.dataset.move, name);
  });
  $(`#${name}-edit`).addEventListener("click", () => {
    editMode[name] = !editMode[name];
    $(`#view-${name}`).classList.toggle("is-editing", editMode[name]);
    const btn = $(`#${name}-edit`);
    btn.classList.toggle("is-on", editMode[name]);
    btn.title = editMode[name] ? "Done Editing" : "Edit";
    btn.setAttribute("aria-label", btn.title);
    btn.setAttribute("aria-pressed", String(editMode[name]));
    if (name === "feed") renderFeed();
    else renderWisdom();
  });
});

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
      await saveWisdomItem(item);
    } catch (err) {
      toast(`Couldn't Read ${f.name}: ${err.message}`);
    }
  }
});

/* Bulk add: paste many links, one per line */
function openBulk(target) {
  bulkTarget = target;
  $("#bulk-hint").textContent =
    target === "wisdom"
      ? "One Instagram or Google Drive Link per Line. Each Link Is Added to Mentor Wisdom."
      : "One Instagram or Google Drive Link per Line. Each Link Is Added as Its Own Feed Item.";
  $("#bulk-dialog").showModal();
}
$("#bulk-open").addEventListener("click", () => openBulk("feed"));
$("#wisdom-bulk-open").addEventListener("click", () => openBulk("wisdom"));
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

  const col = collection(db, "users", user.uid, bulkTarget);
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
  toast(`Added ${all.length} Link(s) To ${bulkTarget === "wisdom" ? "Mentor Wisdom" : "Your Feed"}`);
});

/* ============ Navigation (Dock) ============ */
function setView(name) {
  $$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${name}`));
  $$(".dock-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.view === name));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$$(".dock-btn").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
setView("notes"); // always open on Mentor Notes

/* Shared Instagram or Drive link: ask whether it goes to Mentor Feed or Mentor Wisdom. Resolves to "feed", "wisdom" or null (cancelled). */
let shareResolve = null;
function askDestination(kind) {
  $("#share-hint").textContent = `Where Should This ${LABEL[kind]} Go?`;
  $("#share-creators-btn").classList.toggle("hidden", kind !== "profile"); // Creators is only offered for profiles
  $("#share-dialog").showModal();
  return new Promise((resolve) => (shareResolve = resolve));
}
function closeShare(choice) {
  const resolve = shareResolve;
  shareResolve = null;
  if ($("#share-dialog").open) $("#share-dialog").close();
  resolve?.(choice);
}
$("#share-dialog").addEventListener("click", (e) => {
  const pick = e.target.closest("[data-share-to]");
  if (pick) closeShare(pick.dataset.shareTo);
  else if (e.target.closest("#share-cancel, #share-close")) closeShare(null);
});
$("#share-dialog").addEventListener("close", () => closeShare(null));

/* ============ Recall and Strengthen ============
   A checklist of your mentor notes to go over again. Each item is a live link to its note: reading or editing it
   changes the note itself. Ticking an item off removes it from this list only; the note stays where it is. */
$("#recall-start-btn").addEventListener("click", recallAllNotes);

async function recallAllNotes() {
  const ids = notes.filter((n) => !n.deletedAt).map((n) => n.id);
  if (!ids.length) return toast("No Notes To Recall Yet");
  // Writes in batches of 400, well under Firestore's limit of 500 per batch
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of ids.slice(i, i + 400)) {
      batch.set(doc(db, "users", user.uid, "recall", id), { noteId: id, addedAt: serverTimestamp() }, { merge: true });
    }
    await batch.commit();
  }
  toast(`${ids.length} Notes Added To Recall and Strengthen`);
}

// Empties the checklist. The notes themselves are not touched; Recall and Strengthen brings the list back.
$("#recall-clear-btn").addEventListener("click", async () => {
  const items = [...recallItems];
  if (!items.length) return toast("Recall List Is Already Empty");
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);
    for (const r of items.slice(i, i + 400)) batch.delete(doc(db, "users", user.uid, "recall", r.id));
    await batch.commit();
  }
  toast("Recall List Cleared");
});

function renderRecall() {
  const order = new Map(sortedNotes().map((n, i) => [n.id, i]));
  const items = recallItems
    .map((r) => notes.find((n) => n.id === r.noteId))
    .filter((n) => n && !n.deletedAt)
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  $("#recall-list").innerHTML = items
    .map(
      (n) => `
      <div class="recall-item">
        <button class="recall-check" type="button" data-recall-done="${esc(n.id)}" title="Done" aria-label="Done: ${esc(n.title)}">${icon("check")}</button>
        <button class="recall-open" type="button" data-recall-open="${esc(n.id)}">
          <strong>${esc(n.title)}</strong>
        </button>
      </div>`,
    )
    .join("");
}

$("#recall-list").addEventListener("click", async (e) => {
  const done = e.target.closest("[data-recall-done]");
  const open = e.target.closest("[data-recall-open]");
  if (done) {
    await deleteDoc(doc(db, "users", user.uid, "recall", done.dataset.recallDone));
  } else if (open) {
    openReader(open.dataset.recallOpen);
  }
});

/* ============ Creators ============
   Instagram profiles shared from the phone. Each one is saved with what it's for. */
const NOT_CREATORS = new Set(["p", "reel", "reels", "tv", "explore", "stories", "accounts", "direct", "about", "developer", "legal", "privacy", "terms"]);

// Accepts instagram.com/<username>, with or without www., a trailing slash or a query string
function parseCreator(text) {
  const m = text?.match(/https?:\/\/(?:www\.|m\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#]\S*)?(?=\s|$)/i);
  if (!m || NOT_CREATORS.has(m[1].toLowerCase())) return null;
  return { username: m[1], url: `https://www.instagram.com/${m[1]}/` };
}

let creatorResolve = null;
function askCreatorPurpose(creator) {
  $("#creator-hint").textContent = `@${creator.username}: What Is This For?`;
  $("#creator-purpose").value = "";
  $("#creator-dialog").showModal();
  $("#creator-purpose").focus();
  return new Promise((resolve) => (creatorResolve = resolve));
}
function closeCreatorDialog(purpose) {
  const resolve = creatorResolve;
  creatorResolve = null;
  if ($("#creator-dialog").open) $("#creator-dialog").close();
  resolve?.(purpose);
}
$("#creator-form").addEventListener("submit", (e) => {
  e.preventDefault();
  closeCreatorDialog($("#creator-purpose").value.trim() || "Saved");
});
$("#creator-cancel").addEventListener("click", () => closeCreatorDialog(null));
$("#creator-close").addEventListener("click", () => closeCreatorDialog(null));
$("#creator-dialog").addEventListener("close", () => closeCreatorDialog(null));

async function saveSharedCreator(creator) {
  const purpose = await askCreatorPurpose(creator);
  if (purpose === null) return toast("Not Saved. Share It Again to Save It.");
  await setDoc(
    doc(db, "users", user.uid, "creators", creator.username.toLowerCase()),
    { username: creator.username, url: creator.url, purpose, createdAt: serverTimestamp() },
    { merge: true },
  );
  setView("creators");
  toast(`Saved @${creator.username}`);
}

// Manual add: paste a profile link or type a username
$("#creator-add-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("#creator-input");
  const text = input.value.trim();
  let creator = parseCreator(text);
  if (!creator) {
    const m = text.match(/^@?([A-Za-z0-9._]{1,30})$/);
    if (m && !NOT_CREATORS.has(m[1].toLowerCase())) creator = { username: m[1], url: `https://www.instagram.com/${m[1]}/` };
  }
  if (!creator) return toast("That Doesn't Look Like an Instagram Profile");
  await saveSharedCreator(creator);
  input.value = "";
});

// A profile saved to Mentor Feed or Mentor Wisdom: a card with a link to the profile
async function saveProfileItem(creator, where) {
  const data = {
    kind: "profile",
    url: creator.url,
    embed: creator.url, // stored as the link (Firestore doesn't accept empty fields)
    createdAt: serverTimestamp(),
  };
  const id = `profile_${creator.username.toLowerCase()}`;
  await setDoc(doc(db, "users", user.uid, where, id), data, { merge: true });
  toast(`Saved To ${where === "feed" ? "Your Feed" : "Mentor Wisdom"} (Profile)`);
  setView(where);
}

function renderCreators() {
  $("#creators-list").innerHTML = creators
    .map(
      (c) => `
      <div class="creator-card" data-url="${esc(c.url)}" title="Open @${esc(c.username)}">
        <div class="creator-main">
        <div class="creator-info">
          <strong>@${esc(c.username)}</strong>
          <span class="muted">${esc(c.purpose || "")}</span>
        </div>
        </div>
        <div class="creator-actions">
          <a class="creator-icon" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" title="Open profile" aria-label="Open @${esc(c.username)}">${icon("external")}</a>
          <button class="creator-icon danger" type="button" data-creator-remove="${esc(c.id)}" title="Remove" aria-label="Remove @${esc(c.username)}">${icon("trash")}</button>
        </div>
      </div>`,
    )
    .join("");
  const empty = $("#creators-empty");
  empty.classList.toggle("hidden", creators.length > 0);
  empty.innerHTML = creators.length ? "" : "<p>No Creators Yet.</p><p>Share an Instagram Profile to <strong>My Mentors</strong> and Say What It's For.</p>";
}

// Tapping anywhere on a card opens the profile, except the Remove button (and the open arrow, which does the same)
$("#creators-list").addEventListener("click", async (e) => {
  const remove = e.target.closest("[data-creator-remove]");
  if (remove) return deleteDoc(doc(db, "users", user.uid, "creators", remove.dataset.creatorRemove));
  if (e.target.closest("a.creator-icon")) return;
  const card = e.target.closest(".creator-card");
  if (card) window.open(card.dataset.url, "_blank", "noopener,noreferrer");
});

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
      const creator = ig ? null : parseCreator(raw);
      if (creator) {
        const where = await askDestination("profile");
        if (where === "creators") await saveSharedCreator(creator);
        else if (where === "feed") await saveProfileItem(creator, "feed");
        else if (where === "wisdom") await saveProfileItem(creator, "wisdom");
        else toast("Not Saved. Share It Again to Save It.");
      } else if (ig) {
        const where = await askDestination(ig.kind);
        if (where === "wisdom") {
          await saveWisdomItem(ig, captionFrom(raw));
          setView("wisdom");
        } else if (where === "feed") {
          await saveFeedItem(ig, captionFrom(raw));
          setView("feed");
        } else toast("Not Saved. Share It Again to Save It.");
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

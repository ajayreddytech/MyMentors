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
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  reorder: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  more: '<circle cx="5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M18 20h3v1M20 18h1"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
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
let wisdom = [];
let bulkTarget = "feed"; // which collection the Paste Many Links box writes to
let unsubNotes = null;
let unsubFeed = null;
let unsubWisdom = null;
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
  wisdom = [];
  showScreen("signin");
}

/* ============ Realtime Sync ============ */
function stopListeners() {
  unsubNotes?.();
  unsubFeed?.();
  unsubWisdom?.();
  unsubNotes = unsubFeed = unsubWisdom = null;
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
  const todo = notes.filter((n) => (n.tidyVersion ?? 0) < TIDY_VERSION);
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
  $("#reader-title").textContent = currentNote.title;
  const body = $("#reader-body");
  if (currentNote.html) body.innerHTML = sanitizeNoteHtml(currentNote.html);
  else body.innerHTML = textToParagraphs(currentNote.content || ""); // older notes: rebuild paragraphs from text
  body.scrollTop = 0;
  // The note is editable while it's open: a tap puts the cursor exactly where it was tapped, and the keyboard opens there
  readerEditing = true;
  body.contentEditable = "true";
  body.classList.add("is-editing");
  readerTitle.contentEditable = "true";
  readerTitle.classList.add("is-editing");
  applyReaderSize();
  applyReadingTheme(readingTheme);
  $("#reader").showModal();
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

async function finishReaderEdit() {
  if (!readerEditing) return;
  readerEditing = false;
  const title = titleCase(readerTitle.innerText.replace(/\s+/g, " ").trim()) || "Untitled Note";
  readerBody.contentEditable = "false";
  readerBody.classList.remove("is-editing");
  readerTitle.contentEditable = "false";
  readerTitle.classList.remove("is-editing");
  readerTitle.textContent = title;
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

// Links in an editable note don't open by themselves, so a tapped link pill opens here
readerBody.addEventListener("click", (e) => {
  const link = e.target.closest("a[href]");
  if (link) window.open(link.href, "_blank", "noopener,noreferrer");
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
        f.kind === "drive"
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

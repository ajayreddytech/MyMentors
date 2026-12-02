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
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  more: '<circle cx="5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
$$("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

const LABEL = { post: "Post", reel: "Reel", tv: "IGTV", video: "Video" };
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

$("#signout-btn").addEventListener("click", async () => {
  if (confirm("Sign Out of My Mentors on This Device?")) await signOut(auth);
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
    query(collection(db, "users", uid, "notes"), orderBy("updatedAt", "desc")),
    (snap) => {
      notes = snap.docs.map((d) => ({ id: d.id, ...d.data(opts) }));
      renderNotes();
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
function renderNotes() {
  const q = $("#note-search").value.trim().toLowerCase();
  const list = q
    ? notes.filter((n) => `${n.title} ${n.content}`.toLowerCase().includes(q))
    : notes;

  $("#notes-list").innerHTML = list
    .map(
      (n, i) => `
      <article class="card note-card" tabindex="0" role="button" data-id="${esc(n.id)}" style="animation-delay:${Math.min(i, 12) * 30}ms">
        <h3>${esc(n.title)}</h3>
      </article>`,
    )
    .join("");

  const empty = $("#notes-empty");
  empty.classList.toggle("hidden", list.length > 0);
  if (!notes.length) {
    empty.innerHTML = `<p>No Notes Yet.</p><p>Upload a <strong>.txt</strong> File From Your Phone, or Tap <strong>New Note</strong>.</p>`;
  } else {
    empty.textContent = "No Notes Match Your Search.";
  }
}

async function saveNote({ id = null, title, content }) {
  const payload = {
    title: (title || "").trim() || "Untitled Note",
    content,
    updatedAt: serverTimestamp(),
  };
  const col = collection(db, "users", user.uid, "notes");
  if (id) await setDoc(doc(col, id), payload, { merge: true });
  else await addDoc(col, { ...payload, createdAt: serverTimestamp() });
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
  for (const f of files) await importTxt(f.name, await f.text());
});

$("#note-search").addEventListener("input", renderNotes);

$("#notes-list").addEventListener("click", (e) => {
  const card = e.target.closest(".note-card");
  if (card) openReader(card.dataset.id);
});
$("#notes-list").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.classList?.contains("note-card")) openReader(e.target.dataset.id);
});

/* Reader */
function openReader(id) {
  currentNote = notes.find((n) => n.id === id);
  if (!currentNote) return;
  $("#reader-title").textContent = currentNote.title;
  const body = $("#reader-body");
  body.textContent = currentNote.content || "";
  body.scrollTop = 0;
  applyReaderSize();
  applyReadingTheme(readingTheme);
  setReaderMenu(false);
  $("#reader").showModal();
}
function applyReaderSize() {
  document.documentElement.style.setProperty("--reader-size", `${readerSize}px`);
  localStorage.setItem("mm-reader-size", String(readerSize));
}
/* Reading menu: font size, edit, delete and reading theme in one popover */
const READING_THEMES = ["paper", "sepia", "forest", "night", "midnight"];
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
    case "edit": {
      const note = currentNote;
      $("#reader").close();
      openComposer(note);
      break;
    }
    case "delete":
      if (!currentNote || !confirm(`Delete "${currentNote.title}"? This Can't Be Undone.`)) return;
      await deleteDoc(doc(db, "users", user.uid, "notes", currentNote.id));
      $("#reader").close();
      toast("Note Deleted");
      break;
  }
});

$("#reader-close").addEventListener("click", () => $("#reader").close());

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
        f.kind === "video"
          ? `<div class="embed video"><video src="${esc(f.src)}" controls playsinline preload="metadata"></video></div>`
          : `<div class="embed ${f.kind === "post" ? "post" : "reel"}">
              <iframe src="${esc(f.embed)}" title="Instagram ${esc(LABEL[f.kind] || "Post")}" loading="lazy"
                allow="encrypted-media; fullscreen; clipboard-write; autoplay" allowfullscreen scrolling="no"></iframe>
            </div>`;
      return `
      <article class="feed-card" style="animation-delay:${Math.min(i, 10) * 60}ms">
        <button class="remove-btn" type="button" data-del-feed="${esc(f.id)}" aria-label="Remove From Feed">${icon("trash")}</button>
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
  const item = parseInstagram(input.value);
  if (!item) return toast("That Doesn't Look Like An Instagram Post, Reel Or TV Link");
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
      const item = parseInstagram(text);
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

$("#feed-list").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-del-feed]");
  if (!btn || !confirm("Remove This From Your Feed?")) return;
  const item = feed.find((f) => f.id === btn.dataset.delFeed);
  await deleteDoc(doc(db, "users", user.uid, "feed", btn.dataset.delFeed));
  if (item?.storagePath) await deleteObject(ref(storage, item.storagePath)).catch(() => {});
  toast("Removed From Feed");
});

/* ============ Navigation (Dock) ============ */
function setView(name) {
  $$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${name}`));
  $$(".dock-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.view === name));
  localStorage.setItem("mm-view", name);
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$$(".dock-btn").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
setView(localStorage.getItem("mm-view") === "feed" ? "feed" : "notes");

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
    for (const f of payload.files || []) {
      const r = await cache.match(`/__share/file/${f.index}`);
      if (!r) continue;
      if ((f.type || "").startsWith("video/")) videos.push({ name: f.name, blob: await r.blob() });
      else texts.push({ name: f.name, text: await r.text() });
    }

    for (const f of texts) await importTxt(f.name, f.text);
    for (const v of videos) await uploadVideo(v.blob, v.name);

    const raw = [payload.title, payload.text, payload.url].filter(Boolean).join("\n").trim();
    if (raw) {
      const ig = parseInstagram(raw);
      if (ig) {
        await saveFeedItem(ig, captionFrom(raw));
        setView("feed");
      } else if (!texts.length && !videos.length) {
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

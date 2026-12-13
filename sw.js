const VERSION = "mymentors-v84";
const SHARE_CACHE = "mymentors-share-inbox";
const SHELL = [
  "/",
  "/index.html",
  "/styles.css",
  "/app.js",
  "/merge.js",
  "/firebase-config.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/logo.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== VERSION && key !== SHARE_CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Android share sheet → My Mentors (see manifest "share_target")
  if (request.method === "POST" && url.pathname === "/share") {
    event.respondWith(handleShare(request));
    return;
  }

  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }
  // App code: always try the network first so a reload shows the newest version
  if (["script", "style", "document", "manifest"].includes(request.destination) || url.pathname.endsWith(".webmanifest")) {
    event.respondWith(networkFirstAsset(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});

async function networkFirstAsset(request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request, { ignoreSearch: true })) || Response.error();
  }
}

async function handleShare(request) {
  const form = await request.formData();
  const cache = await caches.open(SHARE_CACHE);
  for (const key of await cache.keys()) await cache.delete(key);

  const payload = {
    title: form.get("title") || "",
    text: form.get("text") || "",
    url: form.get("url") || "",
    files: [],
  };

  const files = form.getAll("files");
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!file || typeof file === "string") continue;
    await cache.put(
      `/__share/file/${i}`,
      new Response(file, { headers: { "Content-Type": file.type || "application/octet-stream" } }),
    );
    payload.files.push({ index: i, name: file.name || `shared-${i}`, type: file.type || "" });
  }

  await cache.put(
    "/__share/payload",
    new Response(JSON.stringify(payload), { headers: { "Content-Type": "application/json" } }),
  );

  return Response.redirect("/?share=1", 303);
}

async function networkFirstPage(request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put("/", response.clone());
    return response;
  } catch {
    return (await cache.match("/")) || (await cache.match("/index.html")) || Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

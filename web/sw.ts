// SPDX-License-Identifier: AGPL-3.0-or-later
export {};
declare const __BETTERDOKU_ID__: string;
declare const __BETTERDOKU_FILES__: Record<string, string>;

const sw = self as unknown as ServiceWorkerGlobalScope;
const root = new URL("/betterdoku/", sw.location.origin).href;
const id = __BETTERDOKU_ID__;
const files = __BETTERDOKU_FILES__;
const prefix = "betterdoku:assets:";
const cacheName = prefix + id;

async function verified(path: string) {
  const response = await fetch(root + path, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (response.status !== 200 || response.redirected)
    throw new Error("Missing file " + path);
  const bytes = await response.clone().arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (hex !== files[path]) throw new Error("Integrity failure for " + path);
  return response;
}

async function install() {
  if (sw.registration.scope !== root)
    throw new Error("Unexpected service worker scope");
  const paths = Object.keys(files);
  const cache = await caches.open(cacheName);
  try {
    const responses = await Promise.all(paths.map(verified));
    for (const [index, response] of responses.entries())
      await cache.put(root + paths[index], response);
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}
sw.addEventListener("install", (event) => event.waitUntil(install()));

sw.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(root)) return;
  const path = new URL(request.url).pathname.slice("/betterdoku/".length);
  const key = path === "index.html" ? "" : path;
  if (Object.hasOwn(files, key)) {
    event.respondWith(
      caches
        .match(root + key, { cacheName })
        .then((hit) => hit ?? verified(key)),
    );
    return;
  }
  // A just-activated worker can still receive requests from the previous page.
  const older = /^v\/([a-f0-9]{64})\//.exec(key)?.[1];
  if (older && older !== id) {
    event.respondWith(
      caches
        .match(root + key, { cacheName: prefix + older })
        .then((hit) => hit ?? fetch(request)),
    );
  }
});

function gameWindow(client: Client) {
  const url = new URL(client.url);
  return (
    client.type === "window" &&
    url.origin === sw.location.origin &&
    (url.pathname === "/betterdoku/" ||
      url.pathname === "/betterdoku/index.html")
  );
}

async function windows() {
  const clients = await sw.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  return clients.filter(gameWindow);
}

const current = new Set<string>();
async function ensureComplete() {
  const cache = await caches.open(cacheName);
  const known = new Set((await cache.keys()).map((request) => request.url));
  for (const path of Object.keys(files)) {
    if (!known.has(root + path))
      await cache.put(root + path, await verified(path));
  }
}

async function status(client: Client, build: string, claim: boolean) {
  await ensureComplete();
  if (build !== id) return id;
  if (claim) await sw.clients.claim();
  current.add(client.id);

  // The cache list comes first so a concurrent install cannot be deleted.
  const names = await caches.keys();
  if (sw.registration.installing || sw.registration.waiting) return id;
  const tabs = await windows();
  if (tabs.every((tab) => current.has(tab.id))) {
    for (const name of names) {
      if (/^betterdoku:assets:[a-f0-9]{64}$/.test(name) && name !== cacheName)
        await caches.delete(name);
    }
  }
  return id;
}

function saved(client: Client) {
  return new Promise<boolean>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => finish(false), 5000);
    function finish(ok: boolean) {
      clearTimeout(timeout);
      port1.close();
      resolve(ok);
    }
    port1.onmessage = (event) => finish(event.data === true);
    client.postMessage({ kind: "betterdoku:prepare", id }, [port2]);
  });
}

async function activateWhenSaved() {
  await ensureComplete();
  const tabs = await windows();
  const ready = await Promise.all(tabs.map(saved));
  if (!ready.every(Boolean)) return false;
  const verifiedTabs = new Set(tabs.map((tab) => tab.id));
  if ((await windows()).some((tab) => !verifiedTabs.has(tab.id))) return false;
  await sw.skipWaiting();
  return true;
}

let attempt: Promise<boolean> | undefined;
sw.addEventListener("message", (event) => {
  const { source, data, ports } = event;
  const reply = ports[0];
  if (!source || !("url" in source) || !gameWindow(source) || !reply) return;
  let task: Promise<string | boolean>;
  if (data?.kind === "betterdoku:status") {
    task = status(source, data.id, data.claim === true);
  } else if (data?.kind === "betterdoku:update") {
    attempt ??= activateWhenSaved().finally(() => {
      attempt = undefined;
    });
    task = attempt;
  } else return;
  event.waitUntil(
    task.then(
      (result) => reply.postMessage(result),
      () => reply.postMessage(false),
    ),
  );
});

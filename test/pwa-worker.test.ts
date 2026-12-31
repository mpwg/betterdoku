// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";

const scope = "https://games.test/betterdoku/";
const a = "a".repeat(64),
  b = "b".repeat(64);

// Bun supplies fetch primitives but no CacheStorage or service worker lifecycle.
function browser() {
  const storage = new Map<string, Map<string, Response>>();
  const windows: {
    id: string;
    type: "window";
    url: string;
    postMessage: (data: unknown, ports: MessagePort[]) => void;
  }[] = [];
  let claims = 0,
    activations = 0;
  let connected = true;
  const server = new Map<string, string>();
  async function load(id: string) {
    server.set(scope, "html " + id);
    server.set(scope + "v/" + id + "/main.js", "app " + id);
    server.set(scope + "v/" + id + "/core.wasm", "wasm " + id);
    const files = Object.fromEntries(
      [...server]
        .filter(([url]) => url === scope || url.startsWith(scope + "v/" + id))
        .map(([url, contents]) => [
          url.slice(scope.length),
          new Bun.CryptoHasher("sha256").update(contents).digest("hex"),
        ]),
    );
    const result = await Bun.build({
      entrypoints: ["web/sw.ts"],
      target: "browser",
      format: "iife",
      minify: true,
      define: {
        __BETTERDOKU_ID__: JSON.stringify(id),
        __BETTERDOKU_FILES__: JSON.stringify(files),
      },
    });
    const callbacks: Record<string, (event: unknown) => void> = {};
    const caches = {
      keys: async () => [...storage.keys()],
      delete: async (name: string) => storage.delete(name),
      async open(name: string) {
        if (!storage.has(name)) storage.set(name, new Map());
        const cache = storage.get(name)!;
        return {
          put: async (key: string, value: Response) => cache.set(key, value),
          match: async (key: string) => cache.get(key)?.clone(),
          keys: async () => [...cache.keys()].map((url) => new Request(url)),
        };
      },
      match: async (key: string, { cacheName }: { cacheName: string }) =>
        storage.get(cacheName)?.get(key)?.clone(),
    };
    const self = {
      location: new URL(scope + "sw.js"),
      addEventListener(type: string, callback: (event: unknown) => void) {
        callbacks[type] = callback;
      },
      clients: {
        matchAll: async () => windows,
        claim: async () => {
          claims++;
        },
      },
      registration: { scope, installing: null, waiting: null },
      skipWaiting: async () => {
        activations++;
      },
      caches,
    };
    runInNewContext(await result.outputs[0].text(), {
      self,
      caches,
      URL,
      crypto,
      Response,
      MessageChannel,
      setTimeout,
      clearTimeout,
      AbortSignal,
      fetch: async (url: string) => {
        if (!connected) throw new Error("offline");
        return server.has(url)
          ? new Response(server.get(url))
          : new Response(null, { status: 404 });
      },
    });
    let pending: Promise<unknown> | undefined;
    function waitUntil(task: Promise<unknown>) {
      pending = task;
    }
    return {
      async ask(
        source: (typeof windows)[number],
        data: Record<string, unknown>,
      ) {
        let result: unknown;
        callbacks.message({
          source,
          data,
          ports: [
            {
              postMessage(value: unknown) {
                result = value;
              },
            },
          ],
          waitUntil,
        });
        await pending;
        return result;
      },
      async install() {
        callbacks.install({ waitUntil });
        await pending;
      },
      async get(url: string, method = "GET") {
        let response: Promise<Response> | undefined;
        callbacks.fetch({
          request: new Request(url, { method }),
          respondWith(task: Promise<Response>) {
            response = task;
          },
        });
        return (await response)?.text();
      },
    };
  }
  return {
    load,
    server,
    storage,
    offline() {
      connected = false;
    },
    windows,
    get activations() {
      return activations;
    },
    get claims() {
      return claims;
    },
  };
}

test("a cold offline launch serves only this game's shell and known assets", async () => {
  const browserState = browser();
  const worker = await browserState.load(a);
  await worker.install();
  browserState.offline();
  expect(await worker.get(scope + "?lang=de")).toBe("html " + a);
  expect(await worker.get(scope + "index.html")).toBe("html " + a);
  expect(await worker.get(scope + "v/" + a + "/core.wasm")).toBe("wasm " + a);
  for (const path of [
    "../",
    "../betterdoku2/",
    "other",
    "sw.js",
    "https://else.test/betterdoku/",
  ])
    expect(await worker.get(new URL(path, scope).href)).toBeUndefined();
  expect(await worker.get(scope, "POST")).toBeUndefined();
  expect(browserState.activations).toBe(0);
});

for (const damage of ["missing", "corrupted"])
  test(`a ${damage} file discards only the new candidate`, async () => {
    const state = browser();
    const active = await state.load(a);
    await active.install();
    const initial = [...state.storage.keys()];
    const candidate = await state.load(b);
    const path = scope + "v/" + b + "/core.wasm";
    if (damage === "missing") state.server.delete(path);
    else state.server.set(path, "bad");
    await expect(candidate.install()).rejects.toThrow();
    expect([...state.storage.keys()]).toEqual(initial);
    state.offline();
    expect(await active.get(scope)).toBe("html " + a);
  });

function tab(name: string, safe: () => boolean, url = scope) {
  return {
    id: name,
    type: "window" as const,
    url,
    postMessage(data: unknown, ports: MessagePort[]) {
      const request = data as { kind: string };
      if (request.kind === "betterdoku:prepare") ports[0].postMessage(safe());
    },
  };
}

test("all windows must save before switching and acknowledge the new build before pruning", async () => {
  const state = browser();
  let saved = false;
  const first = tab("one", () => true);
  const second = tab("two", () => saved, scope + "?lang=de");
  const other = tab("three", () => false, scope + "../other/");
  state.windows.push(first, second, other);
  state.storage.set("another-game:assets:" + a, new Map());
  state.storage.set("betterdoku:assets:other", new Map());
  const active = await state.load(a);
  await active.install();
  const candidate = await state.load(b);
  await candidate.install();

  expect(await candidate.ask(first, { kind: "betterdoku:update" })).toBeFalse();
  expect(state.activations).toBe(0);
  saved = true;
  await candidate.ask(other, { kind: "betterdoku:update" });
  expect(state.activations).toBe(0);
  expect(await candidate.ask(first, { kind: "betterdoku:update" })).toBeTrue();
  expect(state.activations).toBe(1);

  state.offline();
  const ready = { kind: "betterdoku:status", id: b };
  expect(await candidate.ask(first, { ...ready, claim: true })).toBe(b);
  expect(state.claims).toBe(1);
  expect(await candidate.get(scope + "v/" + a + "/main.js")).toBe("app " + a);
  expect(await candidate.ask(second, ready)).toBe(b);
  expect(await candidate.get(scope)).toBe("html " + b);
  expect([...state.storage.keys()]).toEqual([
    "another-game:assets:" + a,
    "betterdoku:assets:other",
    "betterdoku:assets:" + b,
  ]);
});

test("offline readiness is withheld until a missing cached file is verified and repaired", async () => {
  const state = browser();
  const active = await state.load(a);
  const first = tab("one", () => true);
  state.windows.push(first);
  await active.install();
  const cache = state.storage.get("betterdoku:assets:" + a)!;
  const path = scope + "v/" + a + "/core.wasm";
  cache.delete(path);
  state.server.set(path, "bad");
  const status = { kind: "betterdoku:status", id: a };
  expect(await active.ask(first, status)).toBeFalse();
  expect(cache.has(path)).toBeFalse();
  state.server.set(path, "wasm " + a);
  expect(await active.ask(first, status)).toBe(a);
  expect(cache.has(path)).toBeTrue();
});

test("an evicted waiting build cannot replace a playable offline version", async () => {
  const state = browser();
  const first = tab("one", () => true);
  state.windows.push(first);
  const old = await state.load(a);
  await old.install();
  const candidate = await state.load(b);
  await candidate.install();
  state.storage.delete("betterdoku:assets:" + b);
  state.offline();
  expect(await candidate.ask(first, { kind: "betterdoku:update" })).toBeFalse();
  expect(state.activations).toBe(0);
  expect(await old.get(scope)).toBe("html " + a);
});

// SPDX-License-Identifier: AGPL-3.0-or-later
declare const __BETTERDOKU_VERSION__: string;
declare const __BETTERDOKU_REVISION__: string;
export const version = __BETTERDOKU_VERSION__;
export const revision = __BETTERDOKU_REVISION__;

function request(worker: ServiceWorker, message: object) {
  return new Promise<unknown>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = window.setTimeout(() => finish(false), 12000);
    function finish(value: unknown) {
      clearTimeout(timeout);
      port1.close();
      resolve(value);
    }
    port1.onmessage = (event) => finish(event.data);
    worker.postMessage(message, [port2]);
  });
}

export function registerPwa(
  safe: () => Promise<boolean>,
  report: (state: "ready" | "updating" | "error") => void,
): void {
  const service = navigator.serviceWorker;
  const scope = new URL("/betterdoku/", location.origin).href;
  const script = scope + "sw.js";
  const id = /\/v\/([a-f0-9]{64})\//.exec(import.meta.url)?.[1];
  if (!service || !id || !location.href.startsWith(scope))
    return report("error");

  const marker = "betterdoku:reload";
  const watched = new WeakSet<ServiceWorker>();
  let registration: ServiceWorkerRegistration | undefined;
  let busy = false,
    again = false,
    refresh = false,
    reloading = false;
  let retry: number | undefined;

  function failed() {
    report("error");
    clearTimeout(retry);
    retry = window.setTimeout(() => check(true), 10000);
  }

  service.addEventListener("message", async (event) => {
    const { source, ports, data } = event;
    if (
      data?.kind !== "betterdoku:prepare" ||
      !ports[0] ||
      !source ||
      !("scriptURL" in source) ||
      source.scriptURL !== script
    )
      return;
    try {
      ports[0].postMessage(await safe());
    } catch {
      ports[0].postMessage(false);
    }
  });

  function watch(worker: ServiceWorker | null) {
    if (!worker || watched.has(worker) || worker.state === "activated") return;
    watched.add(worker);
    worker.addEventListener("statechange", function changed() {
      if (worker.state === "redundant" || worker.state === "activated")
        worker.removeEventListener("statechange", changed);
      if (worker.state === "redundant") {
        // A failed first install leaves a registration with no active worker.
        if (!registration?.active) registration = undefined;
        failed();
      }
      if (worker.state === "installed" || worker.state === "activated")
        void check();
    });
  }

  async function connect() {
    const existing = await service.getRegistration(scope);
    const worker =
      existing?.active ?? existing?.waiting ?? existing?.installing;
    const reg =
      existing?.scope === scope && worker?.scriptURL === script
        ? existing
        : await service.register(script, { scope, updateViaCache: "none" });
    reg.addEventListener("updatefound", () => {
      watch(reg.installing);
      if (reg.active) report("updating");
    });
    return reg;
  }

  async function inspect(reg: ServiceWorkerRegistration, network: boolean) {
    if (
      network &&
      navigator.onLine &&
      !reg.waiting &&
      !reg.installing &&
      reg.active?.state === "activated"
    )
      await reg.update();
    watch(reg.installing);
    watch(reg.waiting);
    watch(reg.active);
    if (reg.installing || reg.active?.state === "activating") return;
    if (reg.waiting) {
      if (!reg.active) return;
      report("updating");
      if ((await request(reg.waiting, { kind: "betterdoku:update" })) !== true)
        failed();
      return;
    }
    if (!reg.active) {
      registration = undefined;
      return failed();
    }

    const target = await request(reg.active, {
      kind: "betterdoku:status",
      id,
      claim: service.controller?.scriptURL !== script,
    });
    if (typeof target !== "string" || !/^[a-f0-9]{64}$/.test(target))
      return failed();
    if (target === id) {
      sessionStorage.removeItem(marker);
      clearTimeout(retry);
      report("ready");
      return;
    }

    // A move may have arrived after the cross-tab save and before activation.
    report("updating");
    if (sessionStorage.getItem(marker) === target || !(await safe()))
      return failed();
    sessionStorage.setItem(marker, target);
    reloading = true;
    location.reload();
  }

  async function check(network = false) {
    if (reloading) return;
    refresh ||= network;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      registration ??= await connect();
      const fetchUpdate = refresh;
      refresh = false;
      await inspect(registration, fetchUpdate);
    } catch {
      failed();
    } finally {
      busy = false;
      if (again) {
        again = false;
        void check();
      }
    }
  }

  service.addEventListener("controllerchange", () => check());
  window.addEventListener("online", () => check(true));
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void check(true);
  });
  const visible = () => {
    if (!document.hidden) void check(true);
  };
  document.addEventListener("visibilitychange", visible);
  window.setInterval(visible, 15 * 60 * 1000);
  void check(true);
}

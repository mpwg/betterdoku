// SPDX-License-Identifier: AGPL-3.0-or-later
import { join } from "node:path";

const root = "/betterdoku/";
export function serve(
  port = Number(process.env.PORT ?? 4173),
  directory = "dist/betterdoku",
) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method !== "GET" && request.method !== "HEAD")
        return new Response(null, {
          status: 405,
          headers: { Allow: "GET, HEAD" },
        });
      if (url.pathname === "/betterdoku")
        return new Response(null, {
          status: 308,
          headers: { Location: root + url.search },
        });

      const key = url.pathname.slice(root.length) || "index.html";
      const asset = /^v\/[a-f0-9]{64}\/[\w./-]+$/.test(key);
      if (
        !url.pathname.startsWith(root) ||
        (!asset && key !== "sw.js" && key !== "index.html")
      )
        return new Response(null, { status: 404 });

      const file = Bun.file(join(directory, key));
      if (!(await file.exists())) return new Response(null, { status: 404 });
      return new Response(file, {
        headers: {
          "Content-Type": key.endsWith(".webmanifest")
            ? "application/manifest+json"
            : file.type || "text/plain",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": asset
            ? "public, max-age=31536000, immutable, no-transform"
            : "no-cache, no-transform",
        },
      });
    },
  });
}

if (import.meta.main) {
  console.log(`BetterDoku at ${new URL(root, serve().url)}`);
}

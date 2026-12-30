import { convertV4MiniflareOptions, Miniflare } from "miniflare";

/** The real relay in Cloudflare's own program, on this computer. */
export async function startRelay(site: string) {
  const relay = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: new URL("../helper/together/relay.js", import.meta.url)
        .pathname,
      compatibilityDate: "2026-12-01",
      // Without a region, which this program doesn't know.
      bindings: { SITES: site },
      durableObjects: {
        ROOMS: { className: "Room", useSQLite: true },
      },
      host: "127.0.0.1",
      port: 0,
      // It would ask Cloudflare about the computer.
      cf: false,
      logRequests: false,
    }),
  );
  const { host } = await relay.ready;
  return { address: `ws://${host}`, stop: () => relay.dispose() };
}

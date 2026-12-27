import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

/**
 * Serves the files of Clover Notebook to the windows of this editor, and nothing
 * else. A webview can't start the workers that compile and run programs from
 * files of an extension, but a page with an address can. Only this computer
 * reaches it, and only with the random part of the address.
 */
export async function startServer(folder: string) {
  const secret = randomBytes(16).toString("hex");
  let host = "";
  const server = createServer(async (request, response) => {
    const refuse = () => response.writeHead(404).end();
    try {
      // Another website could point its own name to this computer.
      if (request.headers.host !== host || request.method !== "GET")
        return refuse();
      const { pathname } = new URL(request.url ?? "", "http://" + host);
      if (!pathname.startsWith(`/${secret}/`)) return refuse();
      const path = decodeURIComponent(pathname.slice(secret.length + 2));
      const file = normalize(join(folder, path || "index.html"));
      if (!file.startsWith(folder + sep)) return refuse();
      const { size } = await stat(file);
      response.writeHead(200, {
        "content-type": types[extname(file)] ?? "application/octet-stream",
        "content-length": size,
        // Names of these files have a hash of their contents.
        "cache-control": path.startsWith("assets/")
          ? "max-age=31536000, immutable"
          : "no-cache",
        "x-content-type-options": "nosniff",
      });
      createReadStream(file).pipe(response);
    } catch {
      if (!response.headersSent) refuse();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    origin: "http://" + host,
    page: `http://${host}/${secret}/index.html`,
    dispose: () => server.close(),
  };
}
export type Server = Awaited<ReturnType<typeof startServer>>;

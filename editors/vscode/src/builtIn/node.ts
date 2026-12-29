// What the workers of the website expect of a browser, for a worker of Node.
// Import it before them.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parentPort } from "node:worker_threads";
import { site } from "./site";

const port = parentPort!;
const scope = globalThis as unknown as {
  self: unknown;
  location: unknown;
  onmessage?: (event: { data: unknown }) => void;
  postMessage: (message: unknown) => void;
};
scope.self = globalThis;
scope.location = new URL(site);
scope.postMessage = (message) => port.postMessage(message);
port.on("message", (data) => scope.onmessage?.({ data }));

// The compiler wants a web address, but its files are part of the extension.
// Nothing is ever downloaded.
globalThis.fetch = async (input) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== new URL(site).origin)
    throw Error(`Not available here: ${url}`);
  try {
    return new Response(
      await readFile(join(__dirname, decodeURIComponent(url.pathname))),
    );
  } catch {
    return new Response(null, { status: 404 });
  }
};

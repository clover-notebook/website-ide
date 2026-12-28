// What the workers of the website expect of a browser, for a worker of Node.
// Import it before them.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parentPort } from "node:worker_threads";

const port = parentPort!;
const scope = globalThis as unknown as {
  self: unknown;
  location: unknown;
  onmessage?: (event: { data: unknown }) => void;
  postMessage: (message: unknown) => void;
};
scope.self = globalThis;
scope.location = new URL("file:///");
scope.postMessage = (message) => port.postMessage(message);
port.on("message", (data) => scope.onmessage?.({ data }));

// The compiler is in files of the extension, never downloaded.
globalThis.fetch = async (input) => {
  const url = new URL(input instanceof Request ? input.url : input);
  url.search = "";
  if (url.protocol !== "file:") throw Error(`Not available here: ${url}`);
  try {
    return new Response(await readFile(fileURLToPath(url)));
  } catch {
    return new Response(null, { status: 404 });
  }
};

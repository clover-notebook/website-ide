import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startServer } from "../editors/vscode/src/server.ts";

const get = (address: string, headers = {}, path?: string) =>
  new Promise<{ status?: number; text: string }>((resolve, reject) => {
    const { hostname, port, pathname } = new URL(address);
    request(
      { hostname, port, path: path ?? pathname, headers },
      async (response) => {
        let text = "";
        for await (const part of response) text += part;
        resolve({ status: response.statusCode, text });
      },
    )
      .on("error", reject)
      .end();
  });

test("the VS Code extension only serves its own page, to its own windows", async () => {
  const folder = mkdtempSync(join(tmpdir(), "clover-"));
  const page = join(folder, "page");
  mkdirSync(page);
  writeFileSync(join(page, "index.html"), "the page");
  writeFileSync(join(folder, "secret.txt"), "secret");
  const server = await startServer(page);
  try {
    assert.deepEqual(await get(server.page), { status: 200, text: "the page" });
    const { pathname, origin } = new URL(server.page);
    const start = pathname.replace("index.html", "");
    for (const path of [
      "/",
      "/index.html",
      start + "missing.js",
      start + "../secret.txt",
      start + "..%2fsecret.txt",
      start + "%00",
      start + "%",
    ])
      assert.equal((await get(origin, {}, path)).status, 404, path);
    // A website whose name leads to this computer.
    const elsewhere = await get(server.page, { host: "example.com" });
    assert.equal(elsewhere.status, 404);
  } finally {
    server.dispose();
  }
});

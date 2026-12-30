import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

const file = new URL("../helper/status/status.js", import.meta.url).href;
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const env = {
  IDE: "https://ide.test/",
  RELAY: "https://relay.test",
  SIGN_IN: "https://sign-in.test",
  ACCOUNT: "account-number",
  ANALYTICS_KEY: "very-secret",
};
const use = {
  calls: [
    { dimensions: { type: "http" }, sum: { requests: 1000 } },
    { dimensions: { type: "hibernation" }, sum: { requests: 40_000 } },
  ],
  periods: [{ sum: { duration: 1300, inboundWebsocketMsgCount: 20_000 } }],
  programs: [{ sum: { requests: 300 } }, { sum: { requests: 200 } }],
};

let copies = 0;
/** A new copy of the program, with an internet that answers as told. */
async function ask(answers: Record<string, () => unknown>, settings = env) {
  const asked: { address: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (address: string, init: RequestInit) => {
    asked.push({ address, init });
    return answers[new URL(address).host]();
  }) as typeof fetch;
  const program = (await import(`${file}?copy=${copies++}`)).default;
  const get = async (path = "/", method = "GET") =>
    program.fetch(
      new Request("https://status.test" + path, { method }),
      settings,
    ) as Promise<Response>;
  return { get, asked };
}
const allWell = {
  "ide.test": () => new Response("page"),
  "relay.test": () => ({ status: 101 }),
  "sign-in.test": () => Response.json({ error: "wrong_site" }, { status: 403 }),
  "api.cloudflare.com": () =>
    Response.json({ data: { viewer: { accounts: [use] } } }),
};

test("the status says what works and the share of each limit", async () => {
  const { get, asked } = await ask(allWell);
  const response = await get();
  const answer = await response.json();
  assert.deepEqual(answer.works, { ide: true, signIn: true, together: true });
  // 1,000 requests, and 60,000 messages that count as 3,000.
  assert.deepEqual(answer.used, { messages: 4, time: 10, requests: 0.5 });
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    "https://clover-notebook.net",
  );
  const room = asked.find(({ address }) => address.includes("relay.test"))!;
  assert.match(room.address, /\/room\/[\w-]{22}$/);
});

test("the status never tells the key, the account or an error", async () => {
  const { get } = await ask({
    ...allWell,
    "relay.test": () => {
      throw new Error("secret detail");
    },
    "api.cloudflare.com": () =>
      Response.json({ data: null, errors: [{ message: "secret detail" }] }),
  });
  const text = await (await get()).text();
  assert.deepEqual(Object.keys(JSON.parse(text)), ["checked", "works", "used"]);
  assert.equal(JSON.parse(text).used, null);
  assert.equal(JSON.parse(text).works.together, false);
  assert.doesNotMatch(text, /secret|account-number/);
});

test("a part that answers wrongly doesn't work", async () => {
  const { get } = await ask({
    ...allWell,
    "ide.test": () => new Response("", { status: 500 }),
    "relay.test": () => ({ status: 503 }),
    "sign-in.test": () => new Response("error code: 1027", { status: 429 }),
  });
  assert.deepEqual((await (await get()).json()).works, {
    ide: false,
    signIn: false,
    together: false,
  });
});

test("only Cloudflare gets the key, and only when there is one", async () => {
  const { get, asked } = await ask(allWell);
  await get();
  const withKey = asked.filter(({ init }) =>
    JSON.stringify(init).includes("very-secret"),
  );
  assert.deepEqual(
    withKey.map(({ address }) => new URL(address).host),
    ["api.cloudflare.com"],
  );
  const without = await ask(allWell, { ...env, ANALYTICS_KEY: "" });
  assert.equal((await (await without.get()).json()).used, null);
  assert.equal(without.asked.length, 3);
});

test("many visitors cause one look", async () => {
  const { get, asked } = await ask(allWell);
  await get();
  const before = asked.length;
  for (let i = 0; i < 5; i++) await get();
  assert.equal(asked.length, before);
  assert.equal((await get("/other")).status, 404);
  assert.equal((await get("/", "POST")).status, 404);
  assert.equal(asked.length, before);
});

// What the status page shows, https://clover-notebook.net/status/: whether each
// part works, and how much of Cloudflare's free plan is used today.
//
// Anyone can read the answer, so it has shares of the limits only: no numbers,
// names, addresses or errors. The key that reads the use at Cloudflare is a
// secret of this program and can't change anything. See docs/status.md.

const site = "https://clover-notebook.net";
// Everyone gets the same answer for this long, so that visitors can't use up
// the limits that this is about.
const keep = 5 * 60_000;
const patience = 8000;

// The free plan for one day, until midnight UTC.
// https://developers.cloudflare.com/durable-objects/platform/pricing/
// https://developers.cloudflare.com/workers/platform/pricing/
const limits = { messages: 100_000, time: 13_000, requests: 100_000 };
// So many messages through a WebSocket count as one request.
const messagesInOne = 20;

const waiting = () => ({
  signal: AbortSignal.timeout(patience),
  cache: "no-store",
});

async function works(check) {
  try {
    return await check();
  } catch {
    return false;
  }
}

const checks = {
  ide: async (env) => (await fetch(env.IDE, waiting())).ok,
  // It answers a page that isn't the web IDE with a "no" of its own, before it
  // looks at anything else.
  signIn: async (env) => {
    const response = await fetch(env.SIGN_IN, waiting());
    return (await response.json()).error === "wrong_site";
  },
  // Asks for a room that nobody has. The relay only gets this far while its
  // daily limit isn't used up.
  together: async (env) => {
    const room = btoa(
      String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
    )
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
    const { status, webSocket } = await fetch(`${env.RELAY}/room/${room}`, {
      ...waiting(),
      headers: {
        Upgrade: "websocket",
        Origin: new URL(env.IDE).origin,
        "Sec-WebSocket-Protocol": "clover-together-1",
      },
    });
    webSocket?.accept();
    webSocket?.close();
    return status === 101;
  },
};

const question = `query ($account: string!, $day: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      calls: durableObjectsInvocationsAdaptiveGroups(limit: 100, filter: { date_geq: $day }) {
        dimensions { type }
        sum { requests }
      }
      periods: durableObjectsPeriodicGroups(limit: 100, filter: { date_geq: $day }) {
        sum { duration inboundWebsocketMsgCount }
      }
      programs: workersInvocationsAdaptive(limit: 100, filter: { date_geq: $day }) {
        sum { requests }
      }
    }
  }
}`;

const total = (groups, amount) =>
  groups.reduce((sum, group) => sum + amount(group), 0);
// One digit is enough to see a change, and says little about the visitors.
const share = (used, limit) => Math.round((used / limit) * 1000) / 10;

/** How much of each limit is used, in percent. */
export function shares({ calls, periods, programs }) {
  const messages = total(calls, ({ dimensions, sum }) =>
    // Messages of a relay that sleeps in between are of this type.
    dimensions.type === "hibernation"
      ? sum.requests / messagesInOne
      : sum.requests,
  );
  const others = total(
    periods,
    ({ sum }) => sum.inboundWebsocketMsgCount / messagesInOne,
  );
  return {
    messages: share(messages + others, limits.messages),
    time: share(
      total(periods, ({ sum }) => sum.duration),
      limits.time,
    ),
    requests: share(
      total(programs, ({ sum }) => sum.requests),
      limits.requests,
    ),
  };
}

/** Null when Cloudflare doesn't say, or before the key is there. */
async function usedToday(env, now) {
  if (!env.ACCOUNT || !env.ANALYTICS_KEY) return null;
  try {
    const response = await fetch(
      "https://api.cloudflare.com/client/v4/graphql",
      {
        ...waiting(),
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.ANALYTICS_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: question,
          variables: {
            account: env.ACCOUNT,
            day: now.toISOString().slice(0, 10),
          },
        }),
      },
    );
    return shares((await response.json()).data.viewer.accounts[0]);
  } catch {
    return null;
  }
}

async function look(env) {
  const now = new Date();
  const [used, ...working] = await Promise.all([
    usedToday(env, now),
    ...Object.values(checks).map((check) => works(() => check(env))),
  ]);
  return {
    checked: now.toISOString(),
    works: Object.fromEntries(
      Object.keys(checks).map((name, i) => [name, working[i]]),
    ),
    used,
  };
}

let last;

export default {
  async fetch(request, env) {
    const headers = {
      "Access-Control-Allow-Origin": site,
      "Cache-Control": "public, max-age=60",
      "X-Content-Type-Options": "nosniff",
    };
    if (request.method !== "GET" || new URL(request.url).pathname !== "/")
      return new Response("Not found\n", { status: 404, headers });
    if (!last || Date.now() - Date.parse(last.checked) > keep)
      last = await look(env);
    return Response.json(last, { headers });
  },
};

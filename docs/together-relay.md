# The relay for coding together

[Coding together](together.md) needs a meeting point on the internet, because two browsers can't find each other alone. It is a small program at Cloudflare, [helper/together/relay.js](../helper/together/relay.js), that passes on encrypted messages. It can't read them and stores nothing. It is separate from the helper for “Sign in with GitHub”.

It is online as `clover-together` in Celeste's Cloudflare account since 2026-12-30, at [clover-together.slaker.workers.dev](https://clover-together.slaker.workers.dev). That page shows “The relay of Clover Notebook. It only passes on encrypted messages.” `published` in `src/together/setup.ts` has its address.

## Put a change online

A change to `helper/together/` does **not** go online with a merge. Afterwards, someone with access to the Cloudflare account has to do it, in one of three ways:

- **Claude**, with the Cloudflare connector and Celeste's yes: it uploads `relay.js` with the settings of [wrangler.jsonc](../helper/together/wrangler.jsonc).
- **In a terminal**, in `helper/together/`: `npx wrangler deploy`.
- **By itself from then on:** open the project at [dash.cloudflare.com](https://dash.cloudflare.com), under **Workers & Pages**, and connect `clover-notebook/website-ide` in its settings for builds. The build command stays empty, the deploy command is `npx wrangler deploy`, the root directory `helper/together` and the branch `main`.

> **Secrets:** nothing here asks for one. If Cloudflare or GitHub shows a key, token or password anyway, never put it in a chat or this repository, and leave it out of screenshots.

People who are coding together lose their connection for a moment, so choose a quiet time. Then try it on the live site with two browsers.

## Good to know

- **Costs:** none on the free plan. It has [a daily allowance](https://developers.cloudflare.com/durable-objects/platform/pricing/) of 100,000 requests, where 20 messages from a browser count as one. When it is used up, coding together pauses until midnight UTC. There is no bill. It is shared with everything else in the same Cloudflare account, also the sign-in helper.
- **Who may use it:** only the website and the [desktop app](https://github.com/clover-notebook/desktop-ide), as `SITES` in [wrangler.jsonc](../helper/together/wrangler.jsonc) says. The app calls itself `clover-notebook://desktop`. Browsers respect that. Other programs can pretend, so the relay also limits how many connections and messages it takes from each.
- **Where it runs:** `REGION` keeps every room in the European Union.
- **Turning it off:** empty `published`. Nothing of it shows then.
- **Tests:** `tests/together-relay.test.ts` runs the real relay in Cloudflare's own program on your computer.

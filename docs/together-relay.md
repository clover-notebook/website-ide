# Put the relay for coding together online

[Coding together](together.md) needs a meeting point on the internet, because two browsers can't find each other alone. It is a small program at Cloudflare, [helper/together/relay.js](../helper/together/relay.js), that passes on encrypted messages. It can't read them and stores nothing. It is separate from the helper for “Sign in with GitHub”.

It takes about five minutes in a browser, once, and is free. No terminal is needed.

> **Secrets:** nothing here asks for one. If Cloudflare or GitHub shows a key, token or password anyway, never put it in a chat or this repository, and leave it out of screenshots.

## 1. Add it at Cloudflare

1. Open [dash.cloudflare.com](https://dash.cloudflare.com) and go to **Workers & Pages**, then **Create**.
2. Choose to **import a repository**, connect GitHub if asked, and allow only `clover-notebook/website-ide`.
3. Fill in:
   - **Project name:** `clover-together`
   - **Build command:** empty
   - **Deploy command:** `npx wrangler deploy`
   - **Root directory** or **Path:** `helper/together`, under the advanced settings
   - **Branch:** `main`. Turn builds of other branches off.
4. Choose **Deploy** and wait until it is done.

Opening its address, such as `https://clover-together.….workers.dev`, shows “The relay of Clover Notebook. It only passes on encrypted messages.”

## 2. Switch it on

Send Claude the address, which is not secret. It goes into `published` in `src/together/setup.ts`, beginning with `wss://` instead of `https://`. The same pull request:

- removes the note at the top of [Code together](together.md)
- corrects the sentences that say when code leaves the browser: here in [README.md](../README.md) and [docs/README.md](README.md), and on the home page
- adds an update to “What’s new”

Then try it on the live site with two devices in two different networks.

## Good to know

- **Costs:** none on the free plan. It has [a daily allowance](https://developers.cloudflare.com/durable-objects/platform/pricing/) of 100,000 requests, where 20 messages from a browser count as one. When it is used up, coding together pauses until midnight UTC. There is no bill. It is shared with everything else in the same Cloudflare account, also the sign-in helper.
- **Changes:** Cloudflare puts a merged change to `helper/together/` online by itself.
- **Who may use it:** only the websites in `SITES` in [wrangler.jsonc](../helper/together/wrangler.jsonc). Browsers respect that. Other programs can pretend, so the relay also limits how many connections and messages it takes from each.
- **Where it runs:** `REGION` keeps every room in the European Union.
- **Turning it off:** empty `published`. Nothing of it shows then.
- **Tests:** `tests/together-relay.test.ts` runs the real relay in Cloudflare's own program on your computer.

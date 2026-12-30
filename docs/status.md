# The status page

[clover-notebook.net/status](https://clover-notebook.net/status/) says whether the web IDE, coding together and “Sign in with GitHub” work, and how much of Cloudflare's free limits is used today. It is a technical view for Celeste. Nothing links to it and search engines leave it out, but anyone with the address can open it.

The page is in [website-homepage](https://github.com/clover-notebook/website-homepage), `site/status/`. A small program at Cloudflare, [helper/status/status.js](../helper/status/status.js), answers it. It is online as `clover-status`, at [clover-status.slaker.workers.dev](https://clover-status.slaker.workers.dev).

## What it tells

- **Works or not**, for each part, and never why. For coding together it asks the relay for a room that nobody has, because the relay only gets that far while its daily limit isn't used up.
- **Shares of the limits** in percent: the messages and the working time of coding together, and all connections and sign-ins. Never numbers, names, addresses or anything about a person.

It looks at most every 5 minutes, whoever asks. Cloudflare's own numbers can be some minutes behind.

## The key for the use

Without it, the page shows “not known” for the limits. It is a key that can only read statistics, and only the program at Cloudflare has it. To make one, or a new one:

1. Open [API Tokens](https://dash.cloudflare.com/profile/api-tokens), then **Create Token** and **Create Custom Token**.
2. Name it `clover-status`. As its only permission, choose **Account**, **Account Analytics**, **Read**.
3. **Continue to summary**, **Create Token**, and copy it. Cloudflare shows it once.
4. In another tab, open **Workers & Pages**, `clover-status`, **Settings**, **Variables and Secrets**, **Add**.
5. Type **Secret**, name `ANALYTICS_KEY`, paste the key as its value and press **Deploy**.

> **Secrets:** never put the key in a chat or this repository, never give it to an AI or anyone else, and leave it out of screenshots. If that happens anyway, delete it under API Tokens and make another.

## Put a change online

A change to `helper/status/` does not go online with a merge. As for [the relay](together-relay.md#put-a-change-online), Claude uploads it with the Cloudflare connector and the settings of [wrangler.jsonc](../helper/status/wrangler.jsonc), or someone runs `npx wrangler deploy` in `helper/status/`. Keep `ACCOUNT` and `ANALYTICS_KEY`, which only Cloudflare has.

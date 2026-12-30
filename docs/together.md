# Code together

Several people write in the same workspace at the same time, each in their own browser. They need a link and nothing else: no account, nothing to install.

> **Not switched on yet.** Everything below is built and tested, but nothing of it shows until its [relay](together-relay.md) is online.

## Start

1. Choose the symbol with two people at the end of the top bar, or **File → Code together…**.
2. Type the name that the others should see, then **Start and get the link**.
3. Copy the link and send it privately, for example in a chat.

When someone opens it, a line above your code says who wants to join, with a code of four digits. The other person sees the same code while they wait. If in doubt, ask them to read it out: a name is only what someone typed. Then choose:

- **Let in to edit:** they can write, and add, rename and delete files.
- **Let in to look:** they see everything and change nothing. You can change this at any time.
- **Refuse:** they get nothing.

The symbol in the top bar now shows who is here. A click opens the list of people. Go to where someone is, change what they can do, remove them, let nobody else ask, or stop for everyone.

## While you write

Everyone's cursor and selection has a color, and the name shows when it moves. If two people write in the same line at the same moment, both texts stay.

| Shared with everyone            | Stays with each person                     |
| ------------------------------- | ------------------------------------------ |
| Files, folders, notebook cells  | Outputs, the terminal, what you type there |
| Names and cursors               | Breakpoints, themes and all other settings |
| Which program of a project runs | Your own workspaces, GitHub and History    |

Everyone compiles and runs in their own browser. **Undo** only takes back what you wrote yourself.

Libraries that you added under **Your libraries** are not sent. A guest needs them too to run a program that uses them.

## As a guest

The files open beside your own work, which stays as it is and is not sent. They are not saved in your browser. When it ends, choose **Keep a copy** to make them a workspace of your own, or **Back to my work**.

The code is someone else's, so Clover Notebook asks before you run it for the first time. If you share, the same care is yours: people who can edit can also change what you run.

After a lost connection, you can go on writing. It is sent once the connection is back, within three minutes.

## How safe it is

- **Nobody gets in with the link alone.** Each person needs your yes, and you can take it back.
- **Only the browsers can read it.** Everything is encrypted from browser to browser with a new key for each connection. A small relay passes the messages on. It can't read them, stores nothing and logs nothing, and it runs in the European Union.
- **The key is in the part of the link after the `#`**, which browsers never send to a server.
- **It ends with your page.** The link is worth nothing afterwards, and a link that leaks later doesn't open what was said before.

What it can't do:

- Whoever you let in can read every file of the workspace and keep a copy. Removing someone doesn't take that back. Don't share a workspace that contains passwords.
- The relay sees internet addresses, when someone is connected and how much they send, as every server does.

## Limits

Up to 15 guests at once, 20 MB and 3,000 files in a workspace. Close other work first: while you code together, you can't switch to another workspace. Closing the page of the person who shares ends it for everyone.

## For other programs

The [desktop app](https://github.com/clover-notebook/desktop-ide) doesn't have this yet. To join the same sessions, a program needs:

- the link (`src/together/link.ts`) and the relay's messages (`helper/together/relay.js`)
- the encryption (`src/together/lock.ts`): ECDH with P-256, HKDF with SHA-256, AES-256-GCM
- the messages inside (`src/together/messages.ts`)
- the files as a [Yjs](https://github.com/yjs/yjs) document (`src/together/document.ts`), which [Yrs](https://github.com/y-crdt/y-crdt) reads in Rust

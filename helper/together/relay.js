// The relay for coding together: a Cloudflare Worker that passes messages
// between the browser that shares a workspace and those that joined it.
//
// It can't read them. Every browser agrees on a key with the one that shares,
// with help of the invitation, which is only in the part of a link after the
// "#" and never gets here (src/together/lock.ts). The relay stores nothing and
// logs nothing. How to set it up: docs/together-relay.md.
//
// One room is one Durable Object. Its name is the hash of a token that only the
// browser that made the room knows, so nobody else can take the host's place:
//
//   Sec-WebSocket-Protocol: clover-together-1, host.<token>     the host
//   Sec-WebSocket-Protocol: clover-together-1                   everyone else
//
// Between the relay and the host, each message starts with a guest's number.
// Text messages are for the relay itself, all others are passed on.

const protocol = "clover-together-1";
const names = /^[\w-]{22}$/;
// People who wait to be let in count too. The host lets in at most 15.
const maxGuests = 24;
// A browser sends larger contents in pieces.
const maxFromGuest = 256 * 1024;
const maxFromHost = 8 * 1024 * 1024;
// How much one guest may send: a full second of it, then this much a second.
const burst = { messages: 200, bytes: 24 * 1024 * 1024 };
const perSecond = { messages: 40, bytes: 1024 * 1024 };

// The browser tells people what each of these means (src/together/relay.ts).
const closing = {
  noHost: 4404,
  removed: 4403,
  full: 4429,
  misuse: 4400,
  replaced: 4409,
};

async function roomOf(token) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("clover-together room " + token),
  );
  return btoa(String.fromCharCode(...new Uint8Array(hash).subarray(0, 16)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const room = pathname.match(/^\/room\/([^/]+)$/)?.[1];
    if (!room || !names.test(room))
      return new Response(
        "The relay of Clover Notebook. It only passes on encrypted messages.\n",
        {
          status: pathname === "/" ? 200 : 404,
        },
      );
    if (!env.SITES.split(" ").includes(request.headers.get("Origin")))
      return new Response("wrong site", { status: 403 });
    if (request.headers.get("Upgrade") !== "websocket")
      return new Response("expected a WebSocket", { status: 426 });
    const [spoken, role, ...rest] = (
      request.headers.get("Sec-WebSocket-Protocol") ?? ""
    ).split(/, ?/);
    if (spoken !== protocol || rest.length)
      return new Response("unknown protocol", { status: 400 });
    if (role !== undefined) {
      const token = role.match(/^host\.([\w-]{43})$/)?.[1];
      if (!token || (await roomOf(token)) !== room)
        return new Response("not the host", { status: 403 });
    }
    // Only for this decision, and Cloudflare keeps it for a minute.
    const address = request.headers.get("CF-Connecting-IP") ?? "";
    if (
      env.CONNECTIONS &&
      !(await env.CONNECTIONS.limit({ key: address })).success
    )
      return new Response("too many connections", { status: 429 });

    // Keeps the room in the EU. Cloudflare's test program doesn't know regions.
    const rooms = env.REGION ? env.ROOMS.jurisdiction(env.REGION) : env.ROOMS;
    const inside = new Request("https://room/" + (role ? "host" : "guest"), {
      headers: { Upgrade: "websocket" },
    });
    return rooms.get(rooms.idFromName(room)).fetch(inside);
  },
};

export class Room {
  // What each guest may still send. Lost when the room sleeps, which only
  // happens after a quiet time.
  allowance = new WeakMap();

  constructor(state) {
    this.state = state;
    // Shows both sides that the connection is alive, without waking the room.
    state.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }

  host() {
    return this.state
      .getWebSockets("host")
      .find((socket) => socket.readyState === WebSocket.OPEN);
  }
  guests() {
    return this.state
      .getWebSockets("guest")
      .filter((socket) => socket.readyState === WebSocket.OPEN);
  }

  fetch(request) {
    const [theirs, ours] = Object.values(new WebSocketPair());
    const isHost = new URL(request.url).pathname === "/host";
    if (isHost) {
      // The same browser again, whose connection was lost without a word.
      // Keys belong to a connection, so everyone starts over.
      const before = this.state.getWebSockets("host");
      const guests = this.guests();
      this.state.acceptWebSocket(ours, ["host"]);
      for (const socket of before) socket.close(closing.replaced, "replaced");
      for (const socket of guests) socket.close(closing.noHost, "no host");
    } else {
      const host = this.host();
      const taken = this.guests().map(number);
      const refused = !host
        ? closing.noHost
        : taken.length >= maxGuests
          ? closing.full
          : undefined;
      if (refused) {
        // A browser only learns the reason from an open connection.
        ours.accept();
        ours.close(refused, "refused");
      } else {
        const id = crypto.getRandomValues(new Uint32Array(1))[0];
        this.state.acceptWebSocket(ours, ["guest"]);
        ours.serializeAttachment(id);
        host.send(JSON.stringify({ joined: id }));
      }
    }
    return new Response(null, {
      status: 101,
      webSocket: theirs,
      headers: { "Sec-WebSocket-Protocol": protocol },
    });
  }

  webSocketMessage(socket, message) {
    if (this.state.getTags(socket)[0] === "host")
      this.fromHost(socket, message);
    else this.fromGuest(socket, message);
  }

  fromGuest(socket, message) {
    if (
      typeof message === "string" ||
      message.byteLength > maxFromGuest ||
      !this.mayStillSend(socket, message.byteLength)
    )
      return socket.close(closing.misuse, "misuse");
    const labeled = new Uint8Array(4 + message.byteLength);
    new DataView(labeled.buffer).setUint32(0, number(socket));
    labeled.set(new Uint8Array(message), 4);
    this.host()?.send(labeled);
  }

  // Several messages at once, each as: guest, length, contents. So a change
  // that goes to ten people is one message for the relay.
  fromHost(socket, message) {
    const guests = new Map(
      this.guests().map((guest) => [number(guest), guest]),
    );
    if (typeof message === "string") {
      let id;
      try {
        id = JSON.parse(message).close;
      } catch {
        return socket.close(closing.misuse, "misuse");
      }
      guests.get(id)?.close(closing.removed, "removed");
      return;
    }
    if (message.byteLength > maxFromHost)
      return socket.close(closing.misuse, "misuse");
    const view = new DataView(message);
    for (let at = 0; at + 8 <= message.byteLength;) {
      const length = view.getUint32(at + 4);
      const guest = guests.get(view.getUint32(at));
      guest?.send(message.slice(at + 8, at + 8 + length));
      at += 8 + length;
    }
  }

  mayStillSend(socket, bytes) {
    const now = Date.now();
    const left = this.allowance.get(socket) ?? { ...burst, at: now };
    const seconds = (now - left.at) / 1000;
    for (const kind of ["messages", "bytes"])
      left[kind] = Math.min(
        burst[kind],
        left[kind] + seconds * perSecond[kind],
      );
    left.at = now;
    left.messages--;
    left.bytes -= bytes;
    this.allowance.set(socket, left);
    return left.messages >= 0 && left.bytes >= 0;
  }

  webSocketClose(socket) {
    // Answers a browser that says goodbye, where Cloudflare doesn't by itself.
    socket.close();
    if (this.state.getTags(socket)[0] === "guest")
      this.host()?.send(JSON.stringify({ left: number(socket) }));
    else if (!this.host())
      for (const guest of this.guests()) guest.close(closing.noHost, "no host");
  }
  webSocketError(socket) {
    this.webSocketClose(socket);
  }
}

const number = (socket) => socket.deserializeAttachment();

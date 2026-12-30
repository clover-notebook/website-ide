import { toBase64 } from "./base64.ts";
import type { Invitation } from "./link.ts";

// The encryption between the host and one guest. The relay, and whoever runs or
// watches it, only sees what this makes.
//
// The host has a key pair for one session and each guest one for one connection
// (ECDH, P-256). What both work out from them, together with the secret of the
// invitation, gives a key for each direction (HKDF, SHA-256):
//
// - The link holds a hash of the host's public key, so the relay can't pose as
//   the host.
// - Without the secret, nobody gets a key that the host can use.
// - Private keys never leave the browser's own cryptography and are gone with
//   the page, so a link that leaks later opens no recorded session.
//
// Messages are encrypted with AES-GCM and numbered in order. One that is
// changed, repeated, left out or moved ends the connection.
//
// The desktop app has to do exactly the same to join.

type Bytes = Uint8Array<ArrayBuffer>;
const version = 1;
export const keyLength = 65;
export const helloLength = 1 + keyLength;
const curve = { name: "ECDH", namedCurve: "P-256" } as const;
const { subtle } = crypto;
const encoder = new TextEncoder();
const label = "clover-together 1 ";

export type HostKeys = {
  pair: CryptoKeyPair;
  publicKey: Bytes;
  // Proves to the relay that the room is ours.
  token: string;
  invitation: Invitation;
};

const newPair = () => subtle.generateKey(curve, false, ["deriveBits"]);
const exportKey = async ({ publicKey }: CryptoKeyPair) =>
  new Uint8Array(await subtle.exportKey("raw", publicKey));
const hash = async (bytes: Bytes) =>
  new Uint8Array(await subtle.digest("SHA-256", bytes));
const random = (length: number) =>
  crypto.getRandomValues(new Uint8Array(length));

export async function newHostKeys(): Promise<HostKeys> {
  const pair = await newPair();
  const publicKey = await exportKey(pair);
  const token = toBase64(random(32));
  // The relay works it out in the same way, so it need not remember tokens.
  const room = await hash(encoder.encode("clover-together room " + token));
  return {
    pair,
    publicKey,
    token,
    invitation: {
      room: toBase64(room.subarray(0, 16)),
      host: (await hash(publicKey)).slice(0, 16),
      secret: random(16),
    },
  };
}

/** The first message of both sides: a public key, which is no secret. */
export function hello(publicKey: Bytes): Bytes {
  const bytes = new Uint8Array(helloLength);
  bytes[0] = version;
  bytes.set(publicKey, 1);
  return bytes;
}
function readHello(bytes: Uint8Array): Bytes {
  if (bytes.length !== helloLength || bytes[0] !== version)
    throw Error("unknown greeting");
  return bytes.slice(1);
}

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

/** The host's side of a new connection, from the guest's first message. */
export async function acceptGuest(keys: HostKeys, greeting: Uint8Array) {
  const guest = readHello(greeting);
  const all = await derive(
    keys.pair.privateKey,
    guest,
    keys.invitation,
    keys.publicKey,
    guest,
  );
  return new Lock(all.toGuest, all.toHost, all.code);
}

/** The guest's side. `finish` takes the host's first message. */
export async function greetHost(invitation: Invitation) {
  const pair = await newPair();
  const publicKey = await exportKey(pair);
  return {
    greeting: hello(publicKey),
    async finish(answer: Uint8Array) {
      const host = readHello(answer);
      if (!sameBytes((await hash(host)).subarray(0, 16), invitation.host))
        throw Error("someone else answered for the host");
      const all = await derive(
        pair.privateKey,
        host,
        invitation,
        host,
        publicKey,
      );
      return new Lock(all.toHost, all.toGuest, all.code);
    },
  };
}

async function derive(
  own: CryptoKey,
  other: Bytes,
  { room, secret }: Invitation,
  host: Bytes,
  guest: Bytes,
) {
  // Refuses a point that is not on the curve.
  const otherKey = await subtle.importKey("raw", other, curve, false, []);
  const shared = new Uint8Array(
    await subtle.deriveBits({ name: "ECDH", public: otherKey }, own, 256),
  );
  const input = new Uint8Array(shared.length + secret.length);
  input.set(shared);
  input.set(secret, shared.length);
  const base = await subtle.importKey("raw", input, "HKDF", false, [
    "deriveKey",
    "deriveBits",
  ]);
  // Ties the keys to this room and to these two public keys.
  const place = encoder.encode(label + room);
  const transcript = new Uint8Array(place.length + host.length + guest.length);
  transcript.set(place);
  transcript.set(host, place.length);
  transcript.set(guest, place.length + host.length);
  const salt = await hash(transcript);
  const from = (purpose: string) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt,
    info: encoder.encode(label + purpose),
  });
  const key = (purpose: string, use: "encrypt" | "decrypt") =>
    subtle.deriveKey(
      from(purpose),
      base,
      { name: "AES-GCM", length: 256 },
      false,
      [use],
    );
  const isHost = other === guest;
  const [toGuest, toHost, bits] = await Promise.all([
    key("to guest", isHost ? "encrypt" : "decrypt"),
    key("to host", isHost ? "decrypt" : "encrypt"),
    subtle.deriveBits(from("code"), base, 32),
  ]);
  const code = String(new DataView(bits).getUint32(0) % 10_000);
  return { toGuest, toHost, code: code.padStart(4, "0") };
}

/** Encrypts and decrypts the messages of one connection, in their order. */
export class Lock {
  private sent = 0;
  private received = 0;
  private outgoing: CryptoKey;
  private incoming: CryptoKey;
  // The same four digits on both sides, for people to compare.
  readonly code: string;

  constructor(outgoing: CryptoKey, incoming: CryptoKey, code: string) {
    this.outgoing = outgoing;
    this.incoming = incoming;
    this.code = code;
  }

  // Each key encrypts in one direction only, so a number is never used twice.
  async seal(bytes: Bytes): Promise<Bytes> {
    const iv = numbered(this.sent++);
    return new Uint8Array(
      await subtle.encrypt({ name: "AES-GCM", iv }, this.outgoing, bytes),
    );
  }
  /** Throws if this is not exactly the next message of the other side. */
  async open(bytes: Bytes): Promise<Bytes> {
    const iv = numbered(this.received++);
    return new Uint8Array(
      await subtle.decrypt({ name: "AES-GCM", iv }, this.incoming, bytes),
    );
  }
}

function numbered(count: number) {
  const iv = new Uint8Array(12);
  const view = new DataView(iv.buffer);
  view.setUint32(4, Math.floor(count / 2 ** 32));
  view.setUint32(8, count >>> 0);
  return iv;
}

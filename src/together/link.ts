import { fromBase64, toBase64 } from "./base64.ts";

// An invitation to code together. It is only in the part of the link after the
// "#", which browsers never send to a server:
//
//   #together=<room><host><secret>   16 bytes each, as base64url
//
// `room` is where to meet at the relay. `host` is the start of the hash of the
// host's public key, so that nobody else can answer in the host's place.
// `secret` proves to the host that someone has the link, which the relay hasn't.
export type Invitation = {
  room: string;
  host: Uint8Array;
  secret: Uint8Array;
};

const part = 16;

/** Undefined if the address is no invitation at all. */
export function readInvitation(
  hash: string,
): Invitation | "damaged" | undefined {
  const text = new URLSearchParams(hash.replace(/^#/, "")).get("together");
  if (text === null) return;
  const bytes = fromBase64(text);
  if (bytes?.length !== 3 * part) return "damaged";
  return {
    room: toBase64(bytes.subarray(0, part)),
    host: bytes.slice(part, 2 * part),
    secret: bytes.slice(2 * part),
  };
}

/** The part of the link after the "#". */
export function invitationHash({ room, host, secret }: Invitation) {
  const bytes = new Uint8Array(3 * part);
  bytes.set(fromBase64(room)!);
  bytes.set(host, part);
  bytes.set(secret, 2 * part);
  return "together=" + toBase64(bytes);
}

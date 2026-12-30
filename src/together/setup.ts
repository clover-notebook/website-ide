// Where the relay for coding together is. With an empty address, nothing of it
// shows. docs/together-relay.md says how the relay is put online.
const published = "wss://clover-together.slaker.workers.dev";

// The browser tests bring their own.
const testing = (globalThis as { cloverRelay?: string }).cloverRelay;
/** Such as "wss://…", or undefined while there is none. */
export const relayAddress = (testing ?? published) || undefined;

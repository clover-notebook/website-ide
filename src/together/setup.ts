// Where the relay for coding together is. While the address is empty, nothing
// of it shows. docs/together-relay.md says how to put one online.
const published = "";

// The browser tests bring their own.
const testing = (globalThis as { cloverRelay?: string }).cloverRelay;
/** Such as "wss://…", or undefined while there is none. */
export const relayAddress = (testing ?? published) || undefined;

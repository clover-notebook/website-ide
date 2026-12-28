// Where the Clover Notebook account is, and what Clover is called there. While
// the address is empty, nothing of the account shows and nothing asks for it.
// AGENTS.md says more.
export type AccountSetup = { account: string; tool: string };
const published: AccountSetup = { account: "", tool: "ide" };

// The browser tests bring their own, so that they never depend on the real one.
const testing = (globalThis as { cloverAccount?: AccountSetup }).cloverAccount;
const setup = testing ?? published;
export const accountSetup = setup.account ? setup : undefined;

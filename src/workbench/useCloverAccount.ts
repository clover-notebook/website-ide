import { useEffect, useState } from "react";
// The same file as clients/account.js of the account's own repository.
import { openAccount } from "../account/account.js";
import { accountSetup } from "../account/setup";

export type Person = { id: string; name: string };
// How a sign-in ended: with a person, or without one when it didn't work.
export type AccountArrival = { person?: Person };

const personName = "clover-account-person";
// Written by public/signed-in/index.html.
const answerName = "clover-account-answer";

// Only to show who is signed in. It opens nothing, so it can be out of date.
function readPerson(): Person | undefined {
  try {
    return JSON.parse(localStorage.getItem(personName) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}
function writePerson(person?: Person) {
  try {
    if (person) localStorage.setItem(personName, JSON.stringify(person));
    else localStorage.removeItem(personName);
  } catch {
    // Without storage, the name shows until the page closes.
  }
}
function takeAnswer() {
  try {
    const answer = sessionStorage.getItem(answerName);
    sessionStorage.removeItem(answerName);
    return answer;
  } catch {
    return null;
  }
}

const client =
  accountSetup &&
  openAccount({
    ...accountSetup,
    returnsTo: new URL("signed-in/", location.href).href,
    scope: "openid profile",
  });

/**
 * The optional Clover Notebook account, which has nothing to do with GitHub.
 * Undefined while it isn't online. Clover asks for it only after a sign-in.
 */
export function useCloverAccount() {
  const [person, setPerson] = useState(client && readPerson);
  const [arrival, setArrival] = useState<AccountArrival>();
  useEffect(() => {
    if (!client) return;
    const change = (next?: Person) => {
      writePerson(next);
      setPerson(next);
    };
    // The person may have a new name, or have signed out this browser from the
    // account's page.
    async function refresh() {
      const before = readPerson();
      if (!before || document.visibilityState !== "visible") return;
      try {
        const now: Person | undefined = (await client!.key())?.person;
        // Signed out here in the meantime.
        if (readPerson()?.id !== before.id) return;
        if (now?.id === before.id) {
          if (now.name !== before.name) change(now);
        } else {
          change();
          await client!.forget();
        }
      } catch {
        // The account can't be reached. Nothing here depends on it.
      }
    }
    const answer = takeAnswer();
    if (answer === null) void refresh();
    else
      client.finish(answer).then(
        ({ person }: AccountArrival) => {
          if (person) change(person);
          setArrival({ person });
        },
        () => setArrival({}),
      );
    // Another tab signed in or out.
    const follow = ({ key }: StorageEvent) => {
      if (key === null || key === personName) setPerson(readPerson());
    };
    document.addEventListener("visibilitychange", refresh);
    addEventListener("storage", follow);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      removeEventListener("storage", follow);
    };
  }, []);

  if (!client || !accountSetup) return;
  return {
    address: accountSetup.account,
    person,
    // Set once after coming back from the sign-in page.
    arrival,
    clearArrival: () => setArrival(undefined),
    signIn: () => client.signIn(),
    async signOut() {
      writePerson();
      setPerson(undefined);
      await client.forget();
    },
  };
}
export type CloverAccount = NonNullable<ReturnType<typeof useCloverAccount>>;

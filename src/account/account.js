// Signs people in to a website with their Clover Notebook account. Each website
// that needs it gets a copy of this file and of signed-in/index.html.
//
// The website gets a key for a few minutes. It asks for the next one in a
// hidden frame, so the person doesn't notice. For that, the website and the
// account must be parts of the same domain, such as clover-notebook.net.

const waitingKey = "clover-account-waiting";
const keyKey = "clover-account-key";

const base64 = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const random = () => base64(crypto.getRandomValues(new Uint8Array(32)));

/** Reads who a key belongs to. It came straight from the account, so it is right. */
function personIn(idToken) {
  const part = idToken.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
  const bytes = Uint8Array.from(atob(part), (letter) => letter.charCodeAt(0));
  const claims = JSON.parse(new TextDecoder().decode(bytes));
  return { id: claims.sub, name: claims.preferred_username };
}

/**
 * `account` is the address of the account, `tool` the id of this website there
 * and `returnsTo` the address of its signed-in page.
 */
export function openAccount({ account, tool, returnsTo, scope }) {
  /** A question to the account, and what is needed to read its answer. */
  async function question(more = {}) {
    const [verifier, state] = [random(), random()];
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(verifier),
    );
    const query = new URLSearchParams({
      response_type: "code",
      client_id: tool,
      redirect_uri: returnsTo,
      scope,
      state,
      code_challenge: base64(new Uint8Array(hash)),
      code_challenge_method: "S256",
      ...more,
    });
    return {
      address: `${account}/auth/oauth2/authorize?${query}`,
      waiting: { verifier, state },
    };
  }

  /** Changes the answer for a key. Without one, the person isn't signed in. */
  async function keyFrom(search, waiting) {
    const answer = new URLSearchParams(search);
    if (!waiting || answer.get("state") !== waiting.state) return;
    if (!answer.has("code")) return;
    const response = await fetch(`${account}/auth/oauth2/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: tool,
        code: answer.get("code"),
        redirect_uri: returnsTo,
        code_verifier: waiting.verifier,
      }),
    });
    if (!response.ok) throw new Error(`No key: ${response.status}`);
    const { access_token, id_token, expires_in } = await response.json();
    const key = {
      token: access_token,
      person: personIn(id_token),
      // A little early, so that it doesn't end on its way.
      until: Date.now() + (expires_in - 30) * 1000,
    };
    sessionStorage.setItem(keyKey, JSON.stringify(key));
    return key;
  }

  async function askInFrame() {
    const { address, waiting } = await question({ prompt: "none" });
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.title = "Clover Notebook account";
    let stop;
    try {
      const search = await new Promise((resolve, reject) => {
        const read = ({ source, origin, data }) => {
          if (source === frame.contentWindow && origin === location.origin)
            resolve(String(data));
        };
        addEventListener("message", read);
        const timer = setTimeout(() => reject(new Error("No answer")), 15000);
        stop = () => {
          removeEventListener("message", read);
          clearTimeout(timer);
        };
        frame.src = address;
        document.body.append(frame);
      });
      return await keyFrom(search, waiting);
    } finally {
      stop?.();
      frame.remove();
    }
  }

  let asking;
  return {
    /** Leaves for the sign-in page. The person comes back to where they were. */
    async signIn() {
      const { address, waiting } = await question();
      const back = location.href;
      sessionStorage.setItem(waitingKey, JSON.stringify({ ...waiting, back }));
      location.assign(address);
    },

    /**
     * For the signed-in page, or for the page that it passed the answer on to.
     * Answers with the address to go back to.
     */
    async finish(search = location.search) {
      const waiting = JSON.parse(sessionStorage.getItem(waitingKey) ?? "null");
      sessionStorage.removeItem(waitingKey);
      const key = await keyFrom(search, waiting);
      return { person: key?.person, back: waiting?.back };
    },

    /**
     * A key that works now, with its person. Undefined when nobody is signed in
     * at the account any more, and an error when it can't be reached.
     */
    async key() {
      const key = JSON.parse(sessionStorage.getItem(keyKey) ?? "null");
      if (key?.until > Date.now()) return key;
      if (!navigator.onLine) throw new Error("No connection");
      // Several parts of a page can ask at once.
      asking ??= askInFrame().finally(() => (asking = undefined));
      return asking;
    },

    /** Forgets the key, also at the account. */
    async forget() {
      const key = JSON.parse(sessionStorage.getItem(keyKey) ?? "null");
      sessionStorage.removeItem(keyKey);
      if (!key) return;
      await fetch(`${account}/auth/oauth2/revoke`, {
        method: "POST",
        body: new URLSearchParams({ client_id: tool, token: key.token }),
      }).catch(() => {});
    },
  };
}

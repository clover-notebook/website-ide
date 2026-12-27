import type { Host } from "./host";

const onlyModifiers = ["Control", "Shift", "Alt", "Meta", "AltGraph"];

/** Gives one key to the editor around this page. */
export function sendKey(host: Host, event: KeyboardEvent) {
  const { key, code, keyCode, ctrlKey, shiftKey, altKey, metaKey } = event;
  host.send({
    type: "key",
    key,
    code,
    keyCode,
    ctrlKey,
    shiftKey,
    altKey,
    metaKey,
  });
}

/** Gives shortcuts that nothing here used to the editor around this page, which
 * can't see them while the notebook has the focus. */
export function forwardKeys(host: Host) {
  const send = (event: KeyboardEvent) => {
    const { key, ctrlKey, altKey, metaKey } = event;
    if (event.defaultPrevented || event.isComposing) return;
    if (onlyModifiers.includes(key)) return;
    if (!ctrlKey && !metaKey && !altKey && !/^F\d+$/.test(key)) return;
    // Characters such as @ on many keyboards.
    if (event.getModifierState("AltGraph") && key.length === 1) return;
    sendKey(host, event);
  };
  // Added again for each key, so that it runs after all that Clover adds. Adding
  // it twice does nothing.
  const last = () => {
    window.removeEventListener("keydown", send);
    window.addEventListener("keydown", send);
  };
  window.addEventListener("keydown", last, true);
}

/** Opens web pages in the user's browser. */
export function forwardLinks(host: Host) {
  const browse = (address: string) => {
    const url = new URL(address, location.href);
    if (/^https?:$/.test(url.protocol) && url.origin !== location.origin)
      host.send({ type: "browse", url: url.href });
  };
  document.addEventListener("click", (event) => {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    if (!link || link.hasAttribute("download")) return;
    const address = link.getAttribute("href")!;
    if (address.startsWith("#") || event.defaultPrevented) return;
    event.preventDefault();
    browse(address);
  });
  window.open = (address) => {
    if (address) browse(String(address));
    return null;
  };
}

import type { Settings } from "../model";
import {
  firstSettings,
  keepLibrariesIn,
  restoreSettings,
  type Saved,
} from "../storage";
import type { UserLibrary } from "../userLibraries/library";
import type { Host } from "./host";
import { forwardKeys, forwardLinks } from "./forward";
import { hostWorkspace } from "./project";
import type { FromHost } from "./protocol";

/** Waits for the notebook that the other editor opened. */
export async function openFromHost(host: Host): Promise<Saved> {
  forwardKeys(host);
  forwardLinks(host);
  const message = await new Promise<Extract<FromHost, { type: "open" }>>(
    (resolve) => {
      const stop = host.listen((message) => {
        if (message.type !== "open") return;
        stop();
        resolve(message);
      });
      host.send({ type: "ready" });
    },
  );
  keepLibrariesIn({
    list: (message.libraries as UserLibrary[] | undefined) ?? [],
    save: (libraries) => host.send({ type: "libraries", libraries }),
  });
  const workspace = hostWorkspace(message.path, message.text, message.files);
  return {
    workspace: {
      ...workspace,
      ...(message.untrusted && { untrusted: {} }),
    },
    settings: {
      ...(message.settings
        ? restoreSettings(message.settings as Settings, message.scheme)
        : firstSettings(message.scheme)),
      // Both windows are about Clover as an editor of its own.
      setUp: true,
      welcomed: true,
    },
    versions: [],
  };
}

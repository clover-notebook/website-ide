type NameMemory = {
  write: (at: number, content: string | Uint8Array | ArrayBufferLike) => number;
};
type Runtime = {
  memfs: {
    mem: NameMemory;
    exports: Record<string, unknown>;
  };
  runWithOptions: (
    module: WebAssembly.Module,
    out: boolean,
    args: string[],
    ...rest: never[]
  ) => Promise<unknown>;
};

const encoder = new TextEncoder();
// The package writes one byte for each character of a string.
const asBytes = (text: string) =>
  Array.from(encoder.encode(text), (byte) => String.fromCharCode(byte)).join(
    "",
  );

// The compiler package only keeps names of files right that are in ASCII, while
// Clang reads `#include "wavé.h"` as UTF-8. So all names inside WebAssembly are
// UTF-8 here: those of files and the arguments of the tools. parentPaths.ts reads
// those that the tools ask for.
export function supportAllNames(runtime: Runtime) {
  const files = runtime.memfs;
  // The file system is told a name, then how many characters it has.
  let length = 0;
  const write = files.mem.write.bind(files.mem);
  files.mem.write = (at, content) => {
    if (typeof content !== "string") return write(at, content);
    const bytes = encoder.encode(content);
    length = bytes.length;
    return write(at, bytes);
  };
  const { AddFileNode, AddDirectoryNode, FindNode } = files.exports as Record<
    string,
    (length: number, ...rest: number[]) => number
  >;
  files.exports = {
    ...files.exports,
    AddFileNode: (_: number, size: number) => AddFileNode(length, size),
    AddDirectoryNode: () => AddDirectoryNode(length),
    FindNode: () => FindNode(length),
  };
  const run = runtime.runWithOptions.bind(runtime);
  runtime.runWithOptions = (module, out, args, ...rest) =>
    run(module, out, args.map(asBytes), ...rest);
}

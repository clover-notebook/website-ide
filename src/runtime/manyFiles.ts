type CompilerFiles = {
  addFile: (path: string, contents: string | Uint8Array | ArrayBuffer) => void;
  setFile: (path: string, contents: Uint8Array) => void;
};

const encoder = new TextEncoder();

// The compiler package keeps files inside WebAssembly, which has room for 4,092
// names and never gives one back. The headers of C and C++ need most of them, so
// a few large libraries or projects later every build failed. It can also keep a
// file outside, where there is no limit, and its tools read both the same way.
export function supportManyFiles(files: CompilerFiles) {
  files.addFile = (path, contents) =>
    files.setFile(
      path,
      typeof contents === "string"
        ? encoder.encode(contents)
        : new Uint8Array(contents),
    );
}

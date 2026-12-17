import Module from "node:module";

// Allow Node.js test runner to import modules guarded by Next.js `import "server-only"`
// without enabling `--conditions=react-server` (which strips React.createContext needed by next-auth).
const originalLoad = (Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
})._load;

(Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
})._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") {
    return {};
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

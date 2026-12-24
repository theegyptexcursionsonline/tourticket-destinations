/**
 * The database driver (7.9+) loads Node's `os` module with a dynamic `import()` while it
 * prepares its connection handshake. Jest's sandbox cannot run a dynamic import, so the
 * handshake went out empty and the test database refused every connection ("Missing
 * required sub-document 'driver' in the client metadata document", 15 Dec 2026).
 *
 * In tests only, the driver is given the same `os` module through `require`. An adapter a
 * test passes itself (`runtimeAdapters.os`) still wins, exactly as in the driver. Nothing
 * here runs in production, where Node performs the import natively.
 * __tests__/driver-runtime-adapter.test.ts covers it.
 */
jest.mock("mongodb/lib/runtime_adapters", () => {
  const actual = jest.requireActual("mongodb/lib/runtime_adapters");
  return {
    ...actual,
    resolveRuntimeAdapters: async (options) => ({
      os: (options && options.runtimeAdapters && options.runtimeAdapters.os) || require("os"),
    }),
  };
});

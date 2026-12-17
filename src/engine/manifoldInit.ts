import Module, { type ManifoldToplevel } from 'manifold-3d';

let manifoldPromise: Promise<ManifoldToplevel> | null = null;

export function getManifold(): Promise<ManifoldToplevel> {
  if (!manifoldPromise) {
    const wasmUrl = `${import.meta.env.BASE_URL}manifold.wasm`;
    manifoldPromise = Module({
      locateFile: () => wasmUrl,
    })
      .then((wasm) => {
        wasm.setup();
        return wasm;
      })
      .catch((err) => {
        manifoldPromise = null;
        throw err;
      });
  }
  return manifoldPromise;
}

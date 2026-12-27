import * as ort from 'onnxruntime-web/wasm';

export type Policy = (observation: Float32Array) => Promise<Float32Array>;

/** Charge la politique ONNX. Une observation est faite de 23 nombres, une action de 6 dans [-1, 1] (voir hover_env.py). */
export async function loadPolicy(model: Uint8Array, wasm: ort.Env.WasmFilePaths | undefined): Promise<Policy> {
  ort.env.wasm.numThreads = 1; // un réseau si petit n'y gagne rien, et les threads exigent des en-têtes serveur
  if (wasm) ort.env.wasm.wasmPaths = wasm;
  const session = await ort.InferenceSession.create(model);
  return async (observation) => {
    const { action } = await session.run({ observation: new ort.Tensor('float32', observation, [1, observation.length]) });
    return action.data as Float32Array;
  };
}

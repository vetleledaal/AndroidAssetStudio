let wasmExports = null;
let wasmMemory = null;

self.addEventListener('message', async event => {
  if (event.data.type === 'init') {
    try {
      const instance = new WebAssembly.Instance(event.data.wasmModule, {});
      wasmExports = instance.exports;
      wasmMemory = wasmExports.memory;
      self.postMessage({type: 'loaded'});
    } catch (error) {
      self.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }

  if (event.data.type !== 'optimize') {
    return;
  }

  try {
    if (!wasmExports) {
      throw new Error('oxipng WASM is not initialized');
    }
    const inputBytes = new Uint8Array(event.data.bytes);
    const inputPointer = wasmExports.oxipng_alloc(inputBytes.byteLength);
    const wasmInput = new Uint8Array(
        wasmMemory.buffer, inputPointer, inputBytes.byteLength);
    wasmInput.set(inputBytes);

    const outputLength = wasmExports.oxipng_optimize(
        inputPointer, inputBytes.byteLength);
    wasmExports.oxipng_free(inputPointer, inputBytes.byteLength);

    if (outputLength < 0) {
      wasmExports.oxipng_free_result();
      throw new Error('oxipng rejected the PNG');
    }

    const outputPointer = wasmExports.oxipng_result_ptr();
    const outputBytes = new Uint8Array(
        wasmMemory.buffer, outputPointer, outputLength).slice();
    wasmExports.oxipng_free_result();
    self.postMessage(
        {type: 'result', bytes: outputBytes.buffer},
        [outputBytes.buffer]);
  } catch (error) {
    self.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

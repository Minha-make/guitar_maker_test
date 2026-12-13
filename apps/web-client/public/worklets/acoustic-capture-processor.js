const HEADER_WRITE_IDX = 0;
const HEADER_READ_IDX = 1;
const HEADER_OVERFLOW_IDX = 2;
const HEADER_BYTES = 16;
const CHUNK_SIZE = 512;

class AcousticCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.mode = 'none';
    this.control = null;
    this.ringData = null;
    this.ringMask = 0;
    this.workerPort = null;
    this.disposed = false;

    // Pre-allocated chunk buffer for MessagePort fallback mode
    this.portBuffer = new Float32Array(CHUNK_SIZE);
    this.portFill = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'init') {
        if (msg.transportMode === 'shared-array-buffer' && msg.sharedBuffer) {
          const capacity =
            (msg.sharedBuffer.byteLength - HEADER_BYTES) / Float32Array.BYTES_PER_ELEMENT;
          this.control = new Int32Array(msg.sharedBuffer, 0, 4);
          this.ringData = new Float32Array(msg.sharedBuffer, HEADER_BYTES, capacity);
          this.ringMask = capacity - 1;
          this.mode = 'shared-array-buffer';
        } else if (msg.transportMode === 'message-port' && msg.workerPort) {
          this.workerPort = msg.workerPort;
          this.mode = 'message-port';
        }
      } else if (msg.type === 'dispose') {
        this.disposed = true;
        if (this.workerPort) {
          this.workerPort.close();
          this.workerPort = null;
        }
        this.control = null;
        this.ringData = null;
      }
    };
  }

  process(inputs) {
    if (this.disposed) return false;
    const input = inputs[0];
    const channel = input && input[0];
    if (!channel || channel.length === 0) return true;

    if (this.mode === 'shared-array-buffer' && this.control && this.ringData) {
      const w = Atomics.load(this.control, HEADER_WRITE_IDX);
      const r = Atomics.load(this.control, HEADER_READ_IDX);
      const used = (w - r) >>> 0;
      const free = this.ringData.length - used;

      if (channel.length <= free) {
        for (let i = 0; i < channel.length; i++) {
          this.ringData[(w + i) & this.ringMask] = channel[i];
        }
        Atomics.store(this.control, HEADER_WRITE_IDX, (w + channel.length) | 0);
      } else {
        Atomics.add(this.control, HEADER_OVERFLOW_IDX, 1);
      }
    } else if (this.mode === 'message-port' && this.workerPort) {
      for (let i = 0; i < channel.length; i++) {
        this.portBuffer[this.portFill++] = channel[i];
        if (this.portFill >= CHUNK_SIZE) {
          // Structured-clone 512 samples directly to Worker (bypasses Main Thread)
          this.workerPort.postMessage({
            samples: this.portBuffer,
            clockEndTimeSec: currentTime + (i + 1) / sampleRate,
          });
          this.portFill = 0;
        }
      }
    }

    return true;
  }
}

registerProcessor('acoustic-capture-processor', AcousticCaptureProcessor);

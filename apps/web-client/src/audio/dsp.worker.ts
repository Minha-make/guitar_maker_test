import { attachDspWorker } from '@guitar/audio-dsp';

attachDspWorker(self as unknown as Parameters<typeof attachDspWorker>[0]);

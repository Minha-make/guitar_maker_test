import { useState } from 'react';
import type { MicEngineHandle } from '../audio/useMicEngine.js';

interface CalibrationWizardProps {
  mic: MicEngineHandle;
  audioLatencyMs: number;
  noiseFloorDb: number;
  isBluetoothSuspected: boolean;
  onUpdateCalibration: (patch: {
    audioLatencyMs?: number;
    noiseFloorDb?: number;
    isBluetoothSuspected?: boolean;
  }) => void;
}

export function CalibrationWizard({
  mic,
  audioLatencyMs,
  noiseFloorDb,
  isBluetoothSuspected,
  onUpdateCalibration,
}: CalibrationWizardProps) {
  const [calibratingStep, setCalibratingStep] = useState<'idle' | 'noise' | 'latency'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Khuyên dùng tai nghe có dây khi tập Play-Along để tránh tiếng loa lọt ngược vào micro.',
  );

  const handleMeasureNoise = async () => {
    setCalibratingStep('noise');
    setStatusMessage('Giữ yên lặng trong 1.5 giây để đo ngưỡng ồn nền phòng...');
    try {
      const measuredDb = await mic.startNoiseCalibration();
      onUpdateCalibration({ noiseFloorDb: Math.round(measuredDb * 10) / 10 });
      setStatusMessage(`Đã đo ngưỡng ồn nền: ${measuredDb.toFixed(1)} dBFS.`);
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setCalibratingStep('idle');
    }
  };

  const handleMeasureLatency = async () => {
    setCalibratingStep('latency');
    setStatusMessage('Đang phát xung click hiệu chuẩn — đặt micro gần loa hoặc tai nghe...');
    try {
      const result = await mic.runLatencyLoopbackCalibration();
      onUpdateCalibration({
        audioLatencyMs: result.audioLatencyMs,
        isBluetoothSuspected: result.isBluetoothSuspected,
      });
      setStatusMessage(
        result.detected
          ? `Đã đo độ trễ vòng lặp: ${result.audioLatencyMs} ms.`
          : `Không bắt được tiếng vọng loa (giữ mức mặc định an toàn ${result.audioLatencyMs} ms). Bạn có thể kéo thanh chỉnh tay bên dưới.`,
      );
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setCalibratingStep('idle');
    }
  };

  return (
    <section className="panel" aria-labelledby="calibration-heading">
      <div className="panel-header">
        <h2 id="calibration-heading">Audio Latency Calibration Wizard &amp; Acoustic Bleed Guard</h2>
        <span className="status-pill" data-status={isBluetoothSuspected ? 'error' : 'ready'}>
          {audioLatencyMs} ms &bull; {noiseFloorDb} dBFS
        </span>
      </div>

      {isBluetoothSuspected && (
        <p role="alert" className="error-banner">
          Cảnh báo độ trễ cao ({audioLatencyMs} ms &gt; 120 ms): Có thể bạn đang dùng tai nghe Bluetooth. Hãy chuyển sang tai nghe có dây hoặc loa ngoài + Metronome Blanking để chấm điểm theo nhịp chính xác.
        </p>
      )}

      <p className="muted-text">{statusMessage}</p>

      <div className="controls-row" style={{ marginTop: '0.9rem' }}>
        <button
          type="button"
          className="primary-btn"
          disabled={calibratingStep !== 'idle'}
          onClick={() => void handleMeasureNoise()}
        >
          {calibratingStep === 'noise' ? 'Đang đo ồn nền...' : 'Bước 1: Đo ngưỡng ồn nền (1.5s)'}
        </button>

        <button
          type="button"
          className="primary-btn"
          disabled={calibratingStep !== 'idle'}
          onClick={() => void handleMeasureLatency()}
        >
          {calibratingStep === 'latency'
            ? 'Đang đo xung loopback...'
            : 'Bước 2: Đo độ trễ micro (Click Loopback)'}
        </button>
      </div>

      <div className="controls-row" style={{ marginTop: '1rem' }}>
        <div className="field field-wide">
          <label htmlFor="manual-latency-range">
            Tinh chỉnh bù trễ phần cứng: {audioLatencyMs} ms
          </label>
          <input
            id="manual-latency-range"
            type="range"
            min={0}
            max={250}
            step={2}
            value={audioLatencyMs}
            onChange={(e) => {
              const ms = Number(e.target.value);
              onUpdateCalibration({
                audioLatencyMs: ms,
                isBluetoothSuspected: ms > 120,
              });
            }}
          />
        </div>

        <div className="field field-wide">
          <label htmlFor="manual-noise-floor-range">
            Ngưỡng ồn nền (Noise Floor): {noiseFloorDb} dBFS
          </label>
          <input
            id="manual-noise-floor-range"
            type="range"
            min={-80}
            max={-25}
            step={1}
            value={noiseFloorDb}
            onChange={(e) =>
              onUpdateCalibration({ noiseFloorDb: Number(e.target.value) })
            }
          />
        </div>
      </div>
    </section>
  );
}

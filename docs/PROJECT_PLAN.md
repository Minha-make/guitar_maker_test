# Kế hoạch Tổng thể Dự án: Acoustic Guitar Learning App (Project Plan)

> **Tài liệu mỏ neo trung tâm (Master Project Plan)** cho toàn bộ vòng đời phát triển dự án tại `e:\Project_anti\guitar_nopro`. Mọi thiết kế module, tiêu chí nghiệm thu và quy tắc cho AI Agent đều phải bám sát tài liệu này.

---

## 1. Tổng quan & Định vị sản phẩm

* **Mục tiêu:** Xây dựng ứng dụng tự học **Guitar Acoustic** (dây sắt/nylon thu qua micro tích hợp hoặc micro rời) với trải nghiệm tương tác thời gian thực: đọc Tab/Sheet, hiển thị cần đàn đồng bộ, đếm nhịp chính xác tuyệt đối và chấm điểm từng nốt / hợp âm ngay trên thiết bị người dùng.
* **Chiến lược nền tảng (Web-first → Mobile-ready):**
  * **Giai đoạn 1 (v1.0 & v1.1):** Triển khai ưu tiên trên **Web** (`apps/web-client` chạy React + TypeScript + Vite) để tối ưu tốc độ lặp tính năng, kiểm thử âm thanh và debug trên trình duyệt.
  * **Giai đoạn 2 (Phase 5 — v1.2+):** Đóng gói **Mobile (Android/iOS)** bằng **Capacitor** (`apps/mobile-cap`) thông qua lớp trừu tượng `PlatformAdapter` đã thiết kế sẵn từ Phase 0, không phải viết lại code lõi. (Có thể mở rộng thêm vỏ Desktop Tauri sau nếu cần).
* **Triết lý kỹ thuật cốt lõi:** **100% Local-first / Offline** cho mọi tính năng luyện tập và phân tích âm thanh thời gian thực — không truyền luồng audio lên server.

---

## 2. Phạm vi tính năng (MoSCoW) & Phân bổ phiên bản

### A. Phiên bản v1.0 (Must-have — Web Core & Monophonic Acoustic)

1. **Interactive Fretboard & Chord Library:**
   * Cần đàn tương tác (SVG/Canvas) hiển thị nốt, thế bấm hợp âm cơ bản/nâng cao (`chords-db`).
   * **Live Fretboard Sync:** Cần đàn tự động phát sáng dây/ngăn tương ứng theo thời gian thực khi bản nhạc đang chạy.
   * **Left-handed Mode:** Chế độ đảo chiều cần đàn cho người thuận tay trái.
2. **Unified SoundFont & Metronome không trôi nhịp:**
   * Dùng **duy nhất 1 file SoundFont (`.sf2`) đã cắt gọn** ($\le 8\text{ MB}$, mục tiêu $3\text{–}5\text{ MB}$) gồm Acoustic Nylon, Acoustic Steel, Clean Electric và Percussion/Metronome.
   * **Metronome Lookahead Scheduling** dựa trên đồng hồ phần cứng `AudioContext.currentTime`.
   * **Count-in (1–2 ô nhịp)** trước khi vào bài và **Visual Metronome** (nháy phách trực quan, nhấn mạnh phách 1).
3. **Trình đọc bản nhạc (`alphaTab`) & Luyện tập thông minh:**
   * Nạp file `.gp`, `.musicxml`, `.mid` từ máy người dùng; render Tab/Sheet; chạy con trỏ theo nhịp.
   * **A–B Loop** và chỉnh tốc độ phát từ **$50\%$ đến $125\%$** không méo cao độ.
   * **Speed Trainer:** Tự động tăng tốc độ theo bước (ví dụ $+5\%$ từ $60\% \rightarrow 100\%$) mỗi khi người chơi hoàn thành vòng lặp A–B đạt ngưỡng chính xác mục tiêu (mặc định $\ge 85\%$).
   * **Built-in Starter Pack:** Đóng gói sẵn $6\text{–}10$ bài tập mẫu nhẹ (MusicXML/MIDI): Spider Walk `1-2-3-4`, âm giai Pentatonic, vòng hợp âm mở kinh điển, $1\text{–}2$ bài tỉa đơn âm cơ bản để dùng ngay khi mở app.
4. **Chromatic Tuner, Quick Tune Check & Tunings linh hoạt:**
   * Bộ chỉnh dây Chromatic hiển thị tên nốt, tần số $f_0$, kim lệch `cents` mượt $60\text{ fps}$.
   * **Quick Pre-Play Tune Check:** Nhắc/kiểm tra nhanh độ chuẩn $6$ dây trước khi vào phiên chấm điểm.
   * Hỗ trợ **Alternate Tunings** (Standard, Drop D, Eb Standard, Open G...) và **Capo ($1\text{–}12$)** xuyên suốt từ nhạc lý, cần đàn đến bộ chấm điểm.
5. **Chấm điểm đơn âm Acoustic qua Micro & 2 chế độ học:**
   * **Wait Mode:** Khóa con trỏ tại nốt/sự kiện hiện tại, chỉ mở khóa đi tiếp khi nhận diện đúng cao độ mục tiêu trong $3\text{–}5$ khung phân tích liên tiếp.
   * **Play-Along Mode:** Chấm điểm liên tục theo nhịp (`Perfect / Good / Early / Late / Miss`).
   * **3 mức độ khó chấm điểm:** *Dễ / Chuẩn / Khắt khe* (tùy chỉnh dung sai thời gian và cao độ cho người mới).
6. **Audio Latency Calibration Wizard & Bảo vệ tạp âm loa (Acoustic Bleed):**
   * Trình hiệu chuẩn độ trễ micro (`audio_latency_ms`) và đo ngưỡng ồn nền (`noise_floor_db`).
   * Hướng dẫn dùng **tai nghe có dây** khi Play-Along và cảnh báo tự động nếu phát hiện **tai nghe Bluetooth** (độ trễ ước tính $> 120\text{ ms}$).

### B. Phiên bản v1.1 (Should-have — Polyphonic Strumming, Drills & Local Progress)

7. **Chấm điểm hợp âm đa âm thời gian thực:** Dùng **CQT / Chromagram + Bass-weighted Chord Template Matching** chạy trên Web Worker để nhận diện hợp âm quạt chả với độ trễ thấp.
8. **Strumming Pattern Trainer:** Hiển thị chuỗi mũi tên lên/xuống/chặn dây (Down / Up / Mute) đồng bộ Metronome, kết hợp Onset Detection + Chromagram để chấm đồng thời *đúng hợp âm* và *đúng nhịp tay phải*.
9. **Chord Transition Drill:** Bài tập đo tốc độ và độ sạch khi chuyển qua lại giữa $2$ hợp âm mục tiêu trong $60\text{ giây}$.
10. **Scale & CAGED Explorer:** Tra cứu âm giai (Major, Minor, Pentatonic, Blues) và các thế bấm CAGED trên cần đàn tương tác, đánh dấu nổi bật nốt gốc (Root).
11. **Self-Review Recording:** Ghi âm lại phần trình diễn của người dùng trong lúc Play-Along để nghe lại đối chiếu lỗi rè dây hoặc vấp nhịp.
12. **Dashboard tiến độ cục bộ & JSON Backup Export/Import:** Lưu lịch sử phiên tập, thống kê ô nhịp hay sai, biểu đồ tiến độ trên IndexedDB (`Dexie.js`), kèm tính năng xuất/nhập file sao lưu JSON có phiên bản schema.

### C. Phiên bản v1.2+ (Could-have — Mở rộng sau)

* **Mobile Packaging (Phase 5):** Đóng gói Android/iOS qua Capacitor (`apps/mobile-cap`).
* **Desktop Packaging (tùy chọn):** Đóng gói Tauri v2 nếu cần phân phối bản cài đặt desktop riêng.
* **Post-take Offline Analysis bằng Basic Pitch (ONNX):** Phân tích chi tiết bản thu sau khi đánh xong (không dùng cho real-time streaming nhằm giữ SLA 60 fps và RAM).
* Cloud Sync tài khoản, tách nhạc nền MP3, nhận diện kỹ thuật nâng cao (bend, vibrato, palm mute).

---

## 3. Thông số kỹ thuật bắt buộc (SLAs / Non-Functional Requirements)

| Chỉ số | Mục tiêu kỹ thuật | Ghi chú kiến trúc & Lý do |
| --- | --- | --- |
| **Hardware I/O Latency** | $\le 25\text{ ms}$ (Desktop Web)<br>$\le 50\text{ ms}$ (Mobile sau hiệu chuẩn) | Vượt $30\text{ ms}$ người chơi cảm thấy trễ nhịp rõ rệt khi đánh theo Metronome. |
| **Algorithmic Onset Latency** | $\sim 10\text{–}12\text{ ms}$ (cửa sổ $512\text{ samples}$) | Dùng dual-window: chốt mốc thời gian gảy trên cửa sổ ngắn trước khi gán cao độ. |
| **Pitch Analysis Window** | $2048\text{ samples}$, hop $256\text{–}512\text{ samples}$ | Đảm bảo chứa đủ $\ge 2$ chu kỳ dây trầm E2 ($82.41\text{ Hz}$); gán timestamp theo mốc Onset. |
| **Sample Rate** | Đọc động từ `AudioContext.sampleRate` | Hỗ trợ mọi mức phần cứng ($44.1\text{ kHz}$, $48\text{ kHz}$, $96\text{ kHz}$), tuyệt đối không hardcode `44100`. |
| **Tốc độ khung hình (UI FPS)** | Ổn định $60\text{ fps}$ | Con trỏ Tab, kim Tuner và Fretboard cập nhật qua `requestAnimationFrame`/Canvas, không đẩy frame 60 Hz vào React state. |
| **Chế độ Offline** | $100\%$ tính năng lõi chạy cục bộ | Không phụ thuộc mạng hay backend xử lý audio. |
| **Dung lượng Bundle** | Toàn bộ app $\le 60\text{ MB}$<br>SoundFont `.sf2` $\le 8\text{ MB}$ | Cắt gọn SoundFont còn $3\text{–}5\text{ MB}$, tránh nhồi nhét mô hình AI nặng vào bản v1.0/v1.1. |
| **Độ chính xác nhận diện** | Đơn âm $\ge 90\%$ F1-score<br>Hợp âm mở $\ge 80\%$ | Kiểm chứng tự động trên bộ `test-fixtures/` (`.wav` + `.json`). |

### Bảng 3 mức dung sai chấm điểm (Scoring Difficulty Tiers)

| Mức độ | Dung sai thời gian (`Perfect`) | Dung sai thời gian (`Good`) | Dung sai cao độ | Đối tượng áp dụng |
| --- | --- | --- | --- | --- |
| **Dễ (Easy)** | $\pm 80\text{ ms}$ | $\pm 150\text{ ms}$ | $\pm 50\text{ cents}$ | Người mới làm quen, đàn dễ rè dây hoặc mới tập giữ nhịp. |
| **Chuẩn (Standard)** | $\pm 50\text{ ms}$ | $\pm 100\text{ ms}$ | $\pm 35\text{–}45\text{ cents}$ | Luyện tập hằng ngày (mặc định). |
| **Khắt khe (Strict)** | $\pm 30\text{ ms}$ | $\pm 65\text{ ms}$ | $\pm 20\text{–}25\text{ cents}$ | Kiểm tra độ sạch kỹ thuật, chuẩn bị biểu diễn/thu âm. |

---

## 4. Kiến trúc Hệ thống & Cấu trúc Monorepo

### Cấu trúc thư mục chuẩn

```text
guitar_nopro/
├── packages/
│   ├── music-core/         # Pure TS: nhạc lý (tonal), Fretboard Solver (tuning/capo/left-handed),
│   │                       # Scale & CAGED, Scoring Engine (3 tiers), Wait-Mode FSM, Speed Trainer FSM
│   ├── audio-dsp/          # AudioWorklet, AudioRingTransport (SAB + MessagePort fallback),
│   │                       # HPF ~70 Hz, Noise Gate, Onset (512), YIN/MPM (2048) + Octave Guard,
│   │                       # Metronome Blanking, CQT/Chromagram + Bass-weighted Matcher
│   ├── tab-engine/         # Wrapper alphaTab, Unified SoundFont (AlphaSynth), Single Master Clock,
│   │                       # Count-in, A-B Loop, Speed Trainer hook, Mute Guitar Track, Live Fretboard Sync
│   └── platform-adapter/   # Interface trừu tượng: File I/O, Mic Permissions, Audio Session,
│                           # Backup Export/Import, Self-Review Recording (WebPlatformAdapter v1.0)
├── apps/
│   ├── web-client/         # React + TypeScript + Vite + Zustand (UI state), Canvas Fretboard,
│   │                       # Tuner, Calibration Wizard, Starter Pack assets (.musicxml/.mid)
│   └── mobile-cap/         # (Phase 5) Vỏ Capacitor Android/iOS bọc web-client + CapacitorPlatformAdapter
├── test-fixtures/          # Kho .wav mẫu (GuitarSet + tự thu Acoustic) & nhãn .json ground truth
├── docs/                   # PROJECT_PLAN.md và các tài liệu thiết kế chi tiết bổ sung
├── .agents/
│   ├── rules/              # Quy tắc chuyên sâu cho Antigravity Agent
│   └── skills/             # Quy trình & checklist theo chuyên môn
└── AGENTS.md               # Hướng dẫn gốc luôn kích hoạt tại root dự án
```

### Quy tắc phụ thuộc (Dependency DAG)

* `apps/web-client` $\rightarrow$ `tab-engine`, `audio-dsp`, `music-core`, `platform-adapter`.
* `tab-engine` $\rightarrow$ `music-core` (nhận `AudioContext` từ Master Clock dùng chung, không tạo đồng hồ song song).
* `audio-dsp` $\rightarrow$ `music-core` (chỉ dùng hằng số/kiểu dữ liệu nhạc lý nếu cần) — **cấm tuyệt đối import React hoặc DOM**.
* `music-core` $\rightarrow$ **zero dependencies** với DOM, Web Audio API, React hoặc Capacitor.

---

## 5. Pipeline Xử lý Âm thanh Acoustic & Chấm điểm (Core Engine)

**Nguyên tắc bất biến:** Tuyệt đối không chạy DSP hoặc nhận diện trên Main Thread UI.

```text
[Mic Input (Acoustic)]
   │ (echoCancellation: false, noiseSuppression: false, autoGainControl: false)
   ▼
[AudioWorklet Thread] ──► High-Pass Filter (~70 Hz) ──► Adaptive Noise Gate
   │ (khối 128 samples; đọc động AudioContext.sampleRate)
   ▼
[AudioRingTransport]  ──► Ưu tiên SharedArrayBuffer (nếu crossOriginIsolated)
   │                      Fallback tự động: MessagePort trực tiếp Worklet ↔ Worker (pre-allocated pool)
   ▼
[DSP Web Worker Thread]
   ├──► Luồng Onset (cửa sổ 512 samples, Hann Window, 75% overlap):
   │       Spectral Flux ──► phát hiện t_detected & lọc Metronome Blanking
   ├──► Nhánh Đơn âm (cửa sổ 2048 samples, hop 256–512):
   │       YIN / MPM + Octave-Error Guard (chống nhầm E2 → E3 trên dây bass) ──► (f0, clarity, cents)
   └──► Nhánh Đa âm (v1.1, cửa sổ 4096 samples hoặc multi-resolution CQT):
           CQT / Chromagram 12-bin + Bass-weighted Chord Template Matching ──► Top Chord + Confidence
   │
   ▼ (Áp dụng bù trễ: t_actual = t_detected - Δt_calibrated)
[Scoring & Wait-Mode FSM (music-core)] ──► Cập nhật UI (rAF/Canvas) & Wait-Mode Cursor Lock
```

### Xử lý các đặc thù vật lý của Guitar Acoustic

1. **Chống lọt âm loa vào micro (Acoustic Bleed):**
   * Mặc định **Mute track Guitar mẫu** trong `alphaTab` khi bật chế độ chấm điểm Play-Along (chỉ giữ Metronome click ngắn $< 15\text{ ms}$ hoặc track trống nền).
   * Tích hợp **Metronome Blanking Window**: bỏ qua/giảm trọng số các đỉnh onset trùng khớp hoàn toàn với xung nhịp Metronome khi người dùng dùng loa ngoài.
   * Phát hiện và cảnh báo **tai nghe Bluetooth** (đo hoặc nhận diện độ trễ hiệu chuẩn $> 120\text{ ms}$) để tránh vỡ nhịp Play-Along.
2. **Chuyển đổi Tần số sang Nốt MIDI & Cents:**
   $$m = 69 + 12 \log_2\left(\frac{f}{440}\right)$$
   * Phần nguyên `Math.round(m)` xác định tên nốt MIDI; `(m - Math.round(m)) * 100` xác định độ lệch **cents** vẽ kim Tuner và chấm cao độ.
3. **Single Master Clock & Unified SoundFont:**
   * Dùng chung một `AudioContext` và bộ tổng hợp `AlphaSynth` của `alphaTab` làm **Single Master Clock** cho cả phát Tab, Metronome Lookahead (`~100 ms` lookahead, tick `25 ms`) và đóng dấu thời gian chấm điểm.

---

## 6. Thiết kế Dữ liệu Cục bộ (IndexedDB / Dexie.js)

Tất cả dữ liệu lưu trữ thông qua `PlatformAdapter` $\rightarrow$ `Dexie.js` (IndexedDB) trên Web:

| Bảng (`Store`) | Các trường cốt lõi | Mục đích |
| --- | --- | --- |
| `songs` | `id`, `title`, `artist`, `tempoBpm`, `difficulty`, `format` (`gp`/`musicxml`/`mid`), `tuning` (`number[]`), `capo` (`number`), `isBuiltIn` (`boolean`), `binaryBlob`, `createdAt` | Lưu bài tập tích hợp (Starter Pack) và file người dùng nạp vào. |
| `practice_sessions` | `id`, `songId`, `mode` (`wait`/`play_along`/`strum`), `difficultyTier` (`easy`/`standard`/`strict`), `speedPct`, `accuracyPct`, `perfectCount`, `goodCount`, `missCount`, `problemMeasures` (`number[]`), `durationSec`, `playedAt` | Lưu kết quả từng phiên tập và danh sách các ô nhịp sai nhiều để gợi ý ôn tập. |
| `chord_mastery` | `chordName`, `correctCount`, `attemptCount`, `avgTransitionMs`, `lastPracticedAt` | Theo dõi tốc độ chuyển và độ thuần thục từng hợp âm. |
| `device_profiles` | `id`, `deviceLabel`, `sampleRate`, `audioLatencyMs`, `noiseFloorDb`, `defaultDifficulty`, `isBluetoothSuspected`, `updatedAt` | Lưu kết quả Calibration Wizard theo từng micro/thiết bị. |
| `recordings` | `id`, `sessionId`, `songId`, `mimeType`, `audioBlob`, `durationSec`, `createdAt` | *(v1.1)* Lưu bản thu Self-Review (kèm cơ chế giới hạn dung lượng/tự dọn bản cũ). |

* **JSON Backup Export/Import (v1.1):** Đóng gói metadata, lịch sử luyện tập, `chord_mastery` và `device_profiles` thành file `.json` kèm trường `schemaVersion: 1` (tùy chọn bỏ qua `binaryBlob` lớn hoặc chỉ export danh sách bài tự nạp dưới ngưỡng dung lượng an toàn).

---

## 7. Lộ trình 6 Phase & Cổng kiểm duyệt (Verification Gates)

| Phase | Mục tiêu & Phạm vi | Sản phẩm đầu ra (Deliverables) | Cổng kiểm duyệt (Verification Gate) |
| --- | --- | --- | --- |
| **Phase 0** | Dựng Monorepo Web-first & Môi trường test | Cấu trúc pnpm/npm workspaces (`music-core`, `audio-dsp`, `tab-engine`, `platform-adapter`, `web-client`), `WebPlatformAdapter` skeleton, Vitest + script đọc `.wav`/`.json` trong `test-fixtures/`. | Build `web-client` thành công; test runner đọc chính xác file `.wav` mẫu ra mảng `Float32Array` PCM kèm metadata `.json`. |
| **Phase 1** | Nhạc lý, Cần đàn & Audio Core *(Chưa dùng Mic)* | `music-core` (`tonal`, Fretboard Solver hỗ trợ `tuning`/`capo`/`leftHanded`, Chord DB), Fretboard Canvas/SVG, Unified SoundFont ($\le 8\text{ MB}$), Metronome Lookahead + Count-in + Visual Metronome. | Metronome chạy liên tục $5\text{ phút}$ không trôi nhịp (sai số lịch phát $\le 5\text{ ms}$); bấm mọi hợp âm/thế capo/left-handed hiển thị đúng và phát tiếng rõ. |
| **Phase 2** | Trình đọc bản nhạc, Starter Pack & Chế độ tập (Virtual Input) | Tích hợp `alphaTab` + Single Master Clock, Built-in Starter Pack ($6\text{–}10$ bài), A–B Loop + Speed Trainer, Live Fretboard Sync, Wait Mode & Play-Along kiểm thử trước qua bàn phím/MIDI ảo. | Nạp $5$ file `.gp`/`.musicxml`/`.mid` + toàn bộ Starter Pack không lỗi layout; A–B Loop + Speed Trainer chạy mượt $60\text{ fps}$ không lệch tiếng; Wait Mode mở khóa đúng sau input ảo. |
| **Phase 3** | Thu âm Acoustic, Tuner & Chấm điểm đơn âm *(v1.0 Release)* | `AudioWorklet` + `AudioRingTransport` (SAB + `MessagePort`), HPF/Noise Gate, Onset (`512`) + YIN/MPM (`2048`) + Octave Guard, Chromatic Tuner + Quick Tune Check, Calibration Wizard + Bleed Mitigation, Scoring 3 mức khó. | Tự động hóa trên bộ `.wav` đơn âm (clean + dây trầm E2/A2 + fret buzz) đạt **F1-score $\ge 90\%$**; test thực tế trên Web Desktop với đàn Acoustic cho Wait Mode & Play-Along ổn định ở $60\text{ fps}$. |
| **Phase 4** | Đa âm, Drills & Tiến độ cục bộ *(v1.1 Release)* | CQT/Chromagram + Bass-weighted Matching, Strumming Pattern Trainer, Chord Transition Drill (60s), Scale & CAGED Explorer, Self-Review Recording, Dexie Dashboard + JSON Export/Import. | Nhận diện đúng **$\ge 80\%$** $8$ hợp âm mở cơ bản (`C, G, D, A, E, Am, Em, Dm`) trong phòng thường; **Soak Test $15\text{ phút}$** liên tục không tăng RAM tuyến tính, không crash/glitch. |
| **Phase 5** | Đóng gói Mobile *(v1.2)* | Vỏ `apps/mobile-cap` (Capacitor Android/iOS), `CapacitorPlatformAdapter` (Audio Session routing ra loa ngoài iOS, quyền micro, lưu trữ), kiểm thử hiệu chuẩn trên máy thật. | App chạy ổn định trên thiết bị Android thật sau Calibration ($\le 50\text{ ms}$ latency) và qua checklist build iOS. |

---

## 8. Quản trị Rủi ro & Hệ thống Rules / Skills Antigravity

### Ma trận rủi ro kỹ thuật

| Rủi ro | Nguyên nhân gốc | Biện pháp kiểm soát bắt buộc |
| --- | --- | --- |
| **Trôi nhịp Metronome** | Dùng `setInterval`/`setTimeout` chịu ảnh hưởng JS Event Loop. | Cấm tuyệt đối timer JS thuần cho nhịp; bắt buộc Lookahead Scheduling theo `AudioContext.currentTime`. |
| **Acoustic Bleed & Bluetooth** | Tắt AEC khiến loa lọt vào mic; Bluetooth trễ $150\text{–}300\text{ ms}$. | Mặc định Mute Guitar Track khi Play-Along, Metronome click ngắn + Blanking, khuyến nghị tai nghe dây & cảnh báo Bluetooth $> 120\text{ ms}$. |
| **Lỗi `SharedArrayBuffer`** | Thiếu `COOP/COEP` trên một số host hoặc WebView. | Thiết kế `AudioRingTransport` tự fallback sang `MessagePort` Worklet $\leftrightarrow$ Worker với buffer pool không cấp phát rác. |
| **Octave Error & Fret Buzz** | Dây bass E2/A2 có họa âm bậc 2 mạnh; người mới bấm rè dây. | Octave-Error Guard trong YIN/MPM, bộ fixture test bẫy quãng tám, Quick Tune Check và 3 mức khó chấm điểm. |
| **Memory Leak khi chạy lâu** | Tạo mới Float32Array/Canvas/AudioNode liên tục trong vòng lặp 60 Hz. | Tái sử dụng TypedArray pool, hàm `dispose()` bắt buộc khi chuyển màn hình, chạy Soak Test $15\text{ phút}$ ở Phase 4. |

### Bộ Rules & Skills đã cài đặt trong Workspace

* **Rules (tự động áp dụng):**
  * [AGENTS.md](file:///e:/Project_anti/guitar_nopro/AGENTS.md): Quy tắc gốc toàn dự án và ranh giới Monorepo.
  * [.agents/rules/audio-dsp-invariants.md](file:///e:/Project_anti/guitar_nopro/.agents/rules/audio-dsp-invariants.md): Bất biến xử lý âm thanh, Two Clocks, Dual-Window, Bleed Mitigation và Fixture Testing.
  * [.agents/rules/architecture-and-boundaries.md](file:///e:/Project_anti/guitar_nopro/.agents/rules/architecture-and-boundaries.md): Ranh giới package, Single Master Clock, `PlatformAdapter`, tham số `tuning`/`capo`/`leftHanded` và hiệu năng $60\text{ fps}$.
* **Skills (kích hoạt theo ngữ cảnh công việc):**
  * `acoustic-dsp-pipeline`: Hướng dẫn cài đặt và gỡ lỗi `packages/audio-dsp`.
  * `audio-fixture-testing`: Quy trình tạo và chạy benchmark `.wav` + `.json`.
  * `alphatab-sync-engine`: Quy trình tích hợp `alphaTab`, Single Master Clock, A–B Loop/Speed Trainer và Wait-Mode FSM.
  * `phase-gate-verification`: Checklist nghiệm thu định lượng cho từng Phase $0\text{–}5$.

# Phase 5: Mobile Build & Real-Device Verification Checklist (Capacitor Android & iOS)

Tài liệu này mô tả các bước đóng gói ứng dụng di động từ `apps/mobile-cap` (Capacitor 9) và quy trình kiểm thử trên thiết bị thật theo **Verification Gate Phase 5** trong [PROJECT_PLAN.md](./PROJECT_PLAN.md).

---

## 1. Android Build (Windows / macOS / Linux / CI)

### Yêu cầu môi trường
* **Node.js `>= 24`**
* **JDK 21** (Android Gradle Plugin của Capacitor 9 yêu cầu JDK 21; máy phát triển hiện tại chỉ có JRE 1.8 nên APK build được chạy qua GitHub Actions `mobile-build.yml` hoặc Android Studio có JDK 21 + Android SDK).

### Lệnh đồng bộ & đóng gói
```bash
npm run build
npm run sync:android -w @guitar/mobile-cap
cd apps/mobile-cap/android
./gradlew assembleDebug
```

---

## 2. iOS Build (macOS / Xcode / CI)

### Yêu cầu môi trường
* **macOS + Xcode 16+** (không thể ký/compile iOS trực tiếp trên Windows).

### Lệnh đồng bộ & mở Xcode
```bash
npm run build
npm run sync:ios -w @guitar/mobile-cap
npx cap open ios
```

> Lưu ý trên Windows: `npx cap sync ios` có bước tạo symlink Swift Package Manager (`CapApp-SPM/symlinks`) yêu cầu POSIX symlink / Developer Mode, nên `npm run sync` mặc định chạy `android` trên Windows và chạy `sync:ios` trên macOS / CI (`verify-ios`).

---

## 3. Checklist kiểm thử thiết bị thật (Real-Device Gate)

1. **Quyền Micro & Tắt Voice DSP:**
   * Chấp nhận quyền `RECORD_AUDIO` (Android) / `NSMicrophoneUsageDescription` (iOS).
   * Kiểm tra Chromatic Tuner nhận tần số dây trầm `E2 (82.41 Hz)` không bị cắt bởi bộ lọc giọng nói hệ thống.
2. **Định tuyến âm thanh (Audio Session Routing):**
   * iOS: Chạy `AcousticAudioSessionPlugin.prepareAcousticPlayAlong()` (`.playAndRecord`, `.measurement`, `.defaultToSpeaker`) — xác nhận tiếng đàn mẫu / Metronome phát qua **loa ngoài (speaker)** hoặc **tai nghe dây**, **không bị chuyển sang loa thoại (earpiece)**.
   * Android: Xác nhận `AudioManager.MODE_NORMAL` giữ chất lượng âm thanh bình thường khi bật micro.
3. **Hiệu chuẩn độ trễ Android ($\le 50\text{ ms}$ Gate):**
   * Mở tab **Tuner & Hiệu chuẩn** $\rightarrow$ chạy Bước 1 (Noise Floor) + Bước 2 (Click Loopback) trên máy Android thật.
   * Xác nhận `audioLatencyMs <= 50 ms` với loa/tai nghe có dây (và hiển thị cảnh báo nếu đeo tai nghe Bluetooth `> 120 ms`).
4. **Hiệu năng & Dọn tài nguyên:**
   * Chạy Tab Studio + Live Fretboard Sync + Wait Mode ở $60\text{ fps}$, xoay màn hình hoặc thoát màn hình xác nhận dừng `MediaStream` và tắt Audio Session sạch sẽ.

type TipsContext = 'studio' | 'strum' | 'tuner' | 'lab' | 'progress';

interface TipsEntry {
  title: string;
  items: readonly string[];
}

const TIPS_BY_CONTEXT: Record<TipsContext, TipsEntry> = {
  lab: {
    title: 'Lưu ý cho người mới khi bấm hợp âm & luyện ngón',
    items: [
      'Đặt đầu ngón tay sát ngay phía trái thanh sắt (fret wire) — không đặt giữa ngăn hay đè lên thanh sắt để tránh tiếng rè (fret buzz).',
      'Ký hiệu × ở đầu dây là dây tắt (không quạt vào); ký hiệu ○ là dây buông cần để rung vang tự nhiên.',
      'Hãy tập bấm từng hợp âm ở tốc độ chậm và rải từng dây (Arpeggio) kiểm tra từng nốt kêu tròn tiếng trước khi quạt nhanh.',
    ],
  },
  tuner: {
    title: 'Lưu ý quan trọng khi lên dây & hiệu chuẩn Micro',
    items: [
      'Luôn vặn dây từ thấp lên cao (căng nhẹ lên đúng cao độ) để khóa đàn giữ dây ổn định, không bị tụt dây khi quạt mạnh.',
      'Đặt micro cách lỗ thoát âm đàn khoảng 25–40 cm, tránh quạt gió thổi thẳng vào mic.',
      'Khi dùng Play-Along hãy đeo tai nghe có dây (tránh tai nghe Bluetooth vì độ trễ 150–300 ms dễ làm chấm lệch nhịp).',
    ],
  },
  studio: {
    title: 'Mẹo luyện Tab hiệu quả (Wait Mode & Speed Trainer)',
    items: [
      'Mới tập bài mới? Bật Wait Mode + tốc độ 60–75% để cần đàn chờ bạn đặt đúng từng nốt mà không bị cuống nhịp.',
      'Khi vào Play-Along chấm điểm theo nhịp, app mặc định tắt tiếng Guitar mẫu (Mute Guitar) để micro không thu nhầm tiếng loa.',
      'Dùng A–B Loop khoanh riêng 1–2 ô nhịp khó và bật Speed Trainer để tự tăng +5% tốc độ mỗi khi đánh đạt ngưỡng.',
    ],
  },
  strum: {
    title: 'Mẹo quạt chả (Strumming) & chuyển hợp âm nhanh',
    items: [
      'Giữ cổ tay phải lắc đều đặn lên-xuống theo nhịp (kể cả ở phách nghỉ · chỉ lướt hờ qua không chạm dây).',
      'Khi tập chuyển hợp âm 60 giây, tìm "ngón trụ" (anchor finger) giữ nguyên vị trí nếu 2 hợp âm có chung nốt (ví dụ Am → C giữ nguyên ngón 1 & 2).',
      'Quạt nhẹ nhàng bằng cạnh phím gảy hoặc đầu ngón tay để âm sắc ấm và bộ nhận diện hợp âm bắt chuẩn xác hơn.',
    ],
  },
  progress: {
    title: 'Theo dõi tiến độ & Sao lưu an toàn 100% Offline',
    items: [
      'Mọi lịch sử phiên tập, độ thuần thục hợp âm và bản thu Self-Review được lưu cục bộ ngay trong trình duyệt (IndexedDB).',
      'Nên bấm "Xuất JSON Backup" định kỳ nếu bạn sắp xóa cache trình duyệt hoặc đổi máy.',
    ],
  },
};

interface PracticeTipsBannerProps {
  context: TipsContext;
}

export function PracticeTipsBanner({ context }: PracticeTipsBannerProps) {
  const entry = TIPS_BY_CONTEXT[context];

  return (
    <aside className="tips-banner" aria-label={entry.title}>
      <details open>
        <summary className="tips-summary">
          <span aria-hidden="true">💡</span>
          <strong>{entry.title}</strong>
        </summary>
        <ul className="tips-list">
          {entry.items.map((tip, idx) => (
            <li key={idx}>{tip}</li>
          ))}
        </ul>
      </details>
    </aside>
  );
}

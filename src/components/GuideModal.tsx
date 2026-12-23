import React from 'react';
import { Check, X, AlertTriangle } from 'lucide-react';
import type { ServerCapabilities } from '../shared/types.ts';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
  capabilities: ServerCapabilities | null;
}

const STEPS = [
  'Bước 1: Tải bài hát MP3, WAV hoặc M4A lên (tùy chọn thêm file Beat Karaoke và lời TXT/LRC).',
  'Bước 2: Chọn một trong 10 phong cách MV hoặc để AI tự chọn theo giai điệu bài hát.',
  'Bước 3: Nhấn “TỰ ĐỘNG TẠO MV” để AI phân tích cấu trúc Intro/Verse/Chorus/Bridge/Outro, cảm xúc và dựng kịch bản.',
  'Bước 4: AI tự sắp xếp cảnh quay, chọn chuyển động camera, màu điện ảnh, chuyển cảnh và căn thời gian lời.',
  'Bước 5: Vào mục “Cảnh quay” để thay ảnh riêng, tạo lại từng cảnh bằng AI, thêm/xóa cảnh hoặc chỉnh logo PITA CHILL.',
  'Bước 6: Vào mục “Lời & Karaoke” để bật tô màu Karaoke theo thời gian hát và bấm lấy mốc thời gian chuẩn.',
  'Bước 7: Vào mục “Xuất MP4”, chọn 720p / 1080p / 4K và tỷ lệ 16:9 / 9:16 / 1:1 rồi nhấn XUẤT VIDEO MP4.',
  'Bước 8: Xem lại file MP4 thật ngay trên trình phát và nhấn “TẢI VIDEO VỀ MÁY”.',
];

export const GuideModal: React.FC<GuideModalProps> = ({ open, onClose, capabilities }) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#12101A] p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="guide-modal-title" className="font-display text-lg font-bold text-[#F4F2F8]">
              Hướng dẫn & cấu hình PITA MV STUDIO
            </h2>
            <p className="mt-0.5 text-xs text-[#A9A3BA]">
              Quy trình 8 bước dựng MV hoàn chỉnh và kiểm tra khả năng xử lý thực tế trên máy chủ.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/[0.1] text-[#A9A3BA] hover:text-white"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* 8-Step Workflow */}
        <ol className="space-y-2 text-sm text-[#D6D3E0]">
          {STEPS.map((step, idx) => (
            <li
              key={idx}
              className="rounded-lg border border-white/[0.06] bg-[#0B0A10] px-3.5 py-2.5 leading-relaxed"
            >
              {step}
            </li>
          ))}
        </ol>

        {/* Server Capabilities Checklist */}
        <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
          <h3 className="text-sm font-semibold text-[#F4F2F8]">
            Cấu hình dịch vụ trên máy chủ
          </h3>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
            <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0B0A10] p-3">
              {capabilities?.ffmpegAvailable ? (
                <Check className="h-4 w-4 shrink-0 text-[#E5C07B]" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              <div>
                <p className="font-medium text-[#F4F2F8]">Xuất video FFmpeg H.264</p>
                <p className="text-[#9B95AC]">
                  {capabilities?.ffmpegAvailable ? 'Sẵn sàng (720p / 1080p / 4K)' : 'Chưa phát hiện FFmpeg'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0B0A10] p-3">
              {capabilities?.hasGeminiKey ? (
                <Check className="h-4 w-4 shrink-0 text-[#E5C07B]" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              <div>
                <p className="font-medium text-[#F4F2F8]">Dịch vụ AI phân tích & kịch bản</p>
                <p className="text-[#9B95AC]">
                  {capabilities?.hasGeminiKey
                    ? 'Đã kết nối khóa API phía máy chủ'
                    : 'Cần cấu hình trong Settings > Secrets'}
                </p>
              </div>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-[#9B95AC]">
            Lưu ý bảo mật: Khóa API luôn được giữ ở phía máy chủ thông qua biến môi trường, tuyệt đối không gửi xuống trình duyệt. Để tạo ảnh mới cho từng cảnh bằng AI, tài khoản Gemini API cần bật gói trả phí; nếu không, bạn vẫn có thể dùng kho bối cảnh điện ảnh có sẵn hoặc tải ảnh cá nhân lên từng cảnh để xuất MP4 bình thường.
          </p>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-lg bg-[#E5C07B] px-5 text-sm font-semibold text-[#0B0A10] hover:bg-[#EDD096]"
          >
            Đã hiểu, bắt đầu dựng MV
          </button>
        </div>
      </div>
    </div>
  );
};

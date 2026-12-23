import React from 'react';
import { Download, Loader2, SlidersHorizontal } from 'lucide-react';
import { AUDIO_EFFECT_OPTIONS } from '../shared/constants.ts';
import type { AudioEffectId } from '../shared/types.ts';

interface AudioEffectsPanelProps {
  activeTargetLabel: string;
  activeEffect: AudioEffectId;
  applying: boolean;
  effectError: string | null;
  downloadUrl?: string;
  downloadFilename?: string;
  disabled?: boolean;
  onApplyEffect: (effectId: AudioEffectId) => void;
}

export const AudioEffectsPanel: React.FC<AudioEffectsPanelProps> = ({
  activeTargetLabel,
  activeEffect,
  applying,
  effectError,
  downloadUrl,
  downloadFilename,
  disabled = false,
  onApplyEffect,
}) => {
  return (
    <div className="space-y-3 rounded-xl border border-white/[0.09] bg-[#0F0C18] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E5C07B]/15 text-[#E5C07B]">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#F4F2F8]">
              Hiệu ứng âm thanh chuyên nghiệp (FFmpeg DSP)
            </h3>
            <p className="mt-0.5 text-xs text-[#A9A3BA]">
              Đang áp dụng cho: <strong className="text-[#E5C07B]">{activeTargetLabel}</strong>. Có thể kết hợp cùng bản Karaoke đã xóa giọng.
            </p>
          </div>
        </div>
        {downloadUrl && activeEffect !== 'none' && (
          <a
            href={downloadUrl}
            download={downloadFilename || 'pita-effect.mp3'}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5C07B]/45 bg-[#E5C07B]/10 px-3 text-xs font-semibold text-[#E5C07B] hover:bg-[#E5C07B]/20"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tải nhạc MP3</span>
          </a>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {AUDIO_EFFECT_OPTIONS.map((fx) => {
          const isActive = activeEffect === fx.id;
          return (
            <button
              key={fx.id}
              type="button"
              disabled={disabled || applying}
              onClick={() => onApplyEffect(fx.id)}
              className={`flex min-h-[58px] flex-col items-start justify-center rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-50 ${
                isActive
                  ? 'border-[#E5C07B] bg-[#E5C07B]/[0.12]'
                  : 'border-white/[0.08] bg-[#0B0A10] hover:border-[#7C3AED]/60'
              }`}
            >
              <span
                className={`text-xs font-semibold leading-tight ${
                  isActive ? 'text-[#E5C07B]' : 'text-[#F4F2F8]'
                }`}
              >
                {fx.label}
              </span>
              <span className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#8F89A0]">
                {fx.desc}
              </span>
            </button>
          );
        })}
      </div>

      {applying && (
        <div className="flex items-center gap-2 text-xs text-[#E5C07B]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>Đang xử lý hiệu ứng âm thanh chất lượng cao trên máy chủ...</span>
        </div>
      )}

      {effectError && <p className="text-xs text-red-300">{effectError}</p>}
    </div>
  );
};

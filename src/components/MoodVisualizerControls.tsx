import React from 'react';
import { AudioLines } from 'lucide-react';
import { WAVEFORM_MOOD_OPTIONS, WAVEFORM_STYLE_OPTIONS } from '../shared/constants.ts';
import type { OverlaySettings, WaveformPosition } from '../shared/types.ts';

interface MoodVisualizerControlsProps {
  overlaySettings: OverlaySettings;
  onOverlayChange: (patch: Partial<OverlaySettings>) => void;
  compact?: boolean;
}

export const MoodVisualizerControls: React.FC<MoodVisualizerControlsProps> = ({
  overlaySettings,
  onOverlayChange,
  compact = false,
}) => {
  return (
    <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AudioLines className="h-4 w-4 text-[#E5C07B]" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-[#F4F2F8]">
            Sóng nhạc & ánh sáng MV theo tâm trạng
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-[11px] text-[#D6D3E0]">
            <input
              type="checkbox"
              checked={overlaySettings.showWaveformBar}
              onChange={(e) => onOverlayChange({ showWaveformBar: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#E5C07B]"
            />
            <span>Sóng nhạc</span>
          </label>
          <label className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-[11px] text-[#D6D3E0]">
            <input
              type="checkbox"
              checked={overlaySettings.beatLightGlow}
              onChange={(e) => onOverlayChange({ beatLightGlow: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#7C3AED]"
            />
            <span>Ánh sáng nhịp</span>
          </label>
          <label className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-[11px] text-[#E5C07B]">
            <input
              type="checkbox"
              checked={overlaySettings.showMusicNotes}
              onChange={(e) => onOverlayChange({ showMusicNotes: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#E5C07B]"
            />
            <span>Nốt nhạc ♪♫</span>
          </label>
          <label className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-[11px] text-[#C4B5FD]">
            <input
              type="checkbox"
              checked={Boolean(overlaySettings.showMusicParticles)}
              onChange={(e) => onOverlayChange({ showMusicParticles: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#A78BFA]"
            />
            <span>Hạt bokeh sáng ✦</span>
          </label>
          <label className="flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-[11px] text-[#FDE68A]">
            <input
              type="checkbox"
              checked={Boolean(overlaySettings.showBeatFlash)}
              onChange={(e) => onOverlayChange({ showBeatFlash: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#E5C07B]"
            />
            <span>Chớp nhịp trống</span>
          </label>
        </div>
      </div>

      {/* Style cards */}
      <div className={`grid gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
        {WAVEFORM_STYLE_OPTIONS.map((item) => {
          const active = overlaySettings.waveformStyle === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() =>
                onOverlayChange({
                  showWaveformBar: true,
                  waveformStyle: item.id,
                })
              }
              className={`min-h-[48px] rounded-lg border px-3 py-2 text-left transition-colors ${
                active
                  ? 'border-[#E5C07B] bg-[#E5C07B]/[0.1]'
                  : 'border-white/[0.08] bg-[#0B0A10] hover:border-white/[0.22]'
              }`}
            >
              <p className={`text-xs font-semibold ${active ? 'text-[#E5C07B]' : 'text-[#F4F2F8]'}`}>
                {item.label}
              </p>
              {!compact && (
                <p className="mt-0.5 text-[11px] leading-snug text-[#9B95AC] line-clamp-1">
                  {item.desc}
                </p>
              )}
            </button>
          );
        })}
      </div>

      {/* Color Mood Picker */}
      <div className="space-y-2">
        <p className="text-[11px] font-medium text-[#A9A3BA]">Tông màu cảm xúc</p>
        <div className="flex flex-wrap gap-2">
          {WAVEFORM_MOOD_OPTIONS.map((m) => {
            const active = overlaySettings.waveformMood === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onOverlayChange({ waveformMood: m.id })}
                className={`flex min-h-[34px] items-center gap-2 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-[#E5C07B] bg-[#1E1A2E] text-[#F4F2F8]'
                    : 'border-white/[0.08] bg-[#0B0A10] text-[#A9A3BA] hover:text-[#F4F2F8]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                  style={{ background: m.swatch }}
                />
                <span className="whitespace-nowrap">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Position & Opacity */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] text-[#9B95AC]">Vị trí sóng nhạc</label>
          <select
            value={overlaySettings.waveformPosition}
            onChange={(e) =>
              onOverlayChange({ waveformPosition: e.target.value as WaveformPosition })
            }
            className="min-h-[38px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
          >
            <option value="bottom">Phía dưới khung hình (tránh phụ đề)</option>
            <option value="center">Chính giữa MV</option>
            <option value="top">Phía trên khung hình</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-[#9B95AC] tabular-nums">
            Độ rõ sóng nhạc ({Math.round(overlaySettings.waveformOpacity * 100)}%)
          </label>
          <div className="flex min-h-[38px] items-center rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3">
            <input
              type="range"
              min={0.35}
              max={1}
              step={0.05}
              value={overlaySettings.waveformOpacity}
              onChange={(e) => onOverlayChange({ waveformOpacity: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

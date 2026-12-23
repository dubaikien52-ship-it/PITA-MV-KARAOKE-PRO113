import React, { useRef } from 'react';
import {
  Clock,
  Download,
  FileText,
  Loader2,
  Mic2,
  MicOff,
  Plus,
  Trash2,
  Wand2,
} from 'lucide-react';
import { FONT_OPTIONS } from '../shared/constants.ts';
import type {
  AudioTrackInfo,
  LyricLine,
  SubtitleEffect,
  SubtitleFont,
  SubtitlePosition,
  SubtitleSettings,
  VocalRemovalMode,
} from '../shared/types.ts';
import { formatTimePrecise } from '../utils/time.ts';

interface LyricsKaraokeEditorProps {
  rawLyrics: string;
  lyrics: LyricLine[];
  subtitleSettings: SubtitleSettings;
  currentTime: number;
  duration: number;
  hasSong: boolean;
  beat: AudioTrackInfo | null;
  audioSource: 'original' | 'beat';
  removingVocals: boolean;
  vocalMode: VocalRemovalMode;
  vocalError: string | null;
  onVocalModeChange: (mode: VocalRemovalMode) => void;
  onRemoveVocals: (mode: VocalRemovalMode) => void;
  onAudioSourceChange: (src: 'original' | 'beat') => void;
  syncing: boolean;
  syncError: string | null;
  onRawLyricsChange: (val: string) => void;
  onUploadLyricsFile: (file: File) => void;
  onSplitEvenly: () => void;
  onAiSyncLyrics: () => void;
  onUpdateLine: (id: string, patch: Partial<LyricLine>) => void;
  onAddLine: () => void;
  onDeleteLine: (id: string) => void;
  onSeek: (time: number) => void;
  onSubtitleSettingsChange: (patch: Partial<SubtitleSettings>) => void;
}

export const LyricsKaraokeEditor: React.FC<LyricsKaraokeEditorProps> = ({
  rawLyrics,
  lyrics,
  subtitleSettings,
  currentTime,
  duration,
  hasSong,
  beat,
  audioSource,
  removingVocals,
  vocalMode,
  vocalError,
  onVocalModeChange,
  onRemoveVocals,
  onAudioSourceChange,
  syncing,
  syncError,
  onRawLyricsChange,
  onUploadLyricsFile,
  onSplitEvenly,
  onAiSyncLyrics,
  onUpdateLine,
  onAddLine,
  onDeleteLine,
  onSeek,
  onSubtitleSettingsChange,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-5">
      <input
        ref={fileRef}
        type="file"
        accept=".txt,.lrc,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadLyricsFile(f);
          e.target.value = '';
        }}
      />

      {/* Mode & Appearance Controls */}
      <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F4F2F8]">
              Phụ đề lời bài hát & chế độ Karaoke
            </h2>
            <p className="mt-0.5 text-xs text-[#9B95AC]">
              Tùy chỉnh font, màu chữ, vị trí và bật Karaoke tô màu theo thời gian hát thực tế khi xuất MP4.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-xs text-[#F4F2F8]">
              <input
                type="checkbox"
                checked={subtitleSettings.enabled}
                onChange={(e) => onSubtitleSettingsChange({ enabled: e.target.checked })}
                className="h-4 w-4 accent-[#E5C07B]"
              />
              <span>Hiển thị phụ đề</span>
            </label>
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-[#E5C07B]/40 bg-[#E5C07B]/10 px-3 text-xs font-medium text-[#E5C07B]">
              <input
                type="checkbox"
                checked={subtitleSettings.karaokeMode}
                onChange={(e) =>
                  onSubtitleSettingsChange({
                    karaokeMode: e.target.checked,
                    effect: e.target.checked ? 'karaoke' : subtitleSettings.effect,
                  })
                }
                className="h-4 w-4 accent-[#E5C07B]"
              />
              <Mic2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chế độ Karaoke</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="col-span-2 sm:col-span-1">
            <label className="mb-1 block text-[11px] text-[#9B95AC]">Font chữ (hỗ trợ tiếng Việt)</label>
            <select
              value={subtitleSettings.font}
              onChange={(e) => onSubtitleSettingsChange({ font: e.target.value as SubtitleFont })}
              className="min-h-[40px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9B95AC]">Vị trí hiển thị</label>
            <select
              value={subtitleSettings.position}
              onChange={(e) =>
                onSubtitleSettingsChange({ position: e.target.value as SubtitlePosition })
              }
              className="min-h-[40px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
            >
              <option value="bottom">Dưới cùng</option>
              <option value="center">Chính giữa</option>
              <option value="top">Trên cùng</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9B95AC]">Hiệu ứng xuất hiện</label>
            <select
              value={subtitleSettings.effect}
              onChange={(e) =>
                onSubtitleSettingsChange({ effect: e.target.value as SubtitleEffect })
              }
              className="min-h-[40px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
            >
              <option value="fade">Fade mượt</option>
              <option value="karaoke">Karaoke quét màu</option>
              <option value="pop">Nhấn nhẹ từng câu</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9B95AC]">
              Cỡ chữ ({subtitleSettings.fontSize}px)
            </label>
            <div className="flex min-h-[40px] items-center rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5">
              <input
                type="range"
                min={32}
                max={76}
                step={2}
                value={subtitleSettings.fontSize}
                onChange={(e) => onSubtitleSettingsChange({ fontSize: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9B95AC]">Màu chữ chính</label>
            <div className="flex min-h-[40px] items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5">
              <input
                type="color"
                value={subtitleSettings.primaryColor}
                onChange={(e) => onSubtitleSettingsChange({ primaryColor: e.target.value })}
                className="h-6 w-7 cursor-pointer rounded bg-transparent"
              />
              <span className="font-mono text-[11px] text-[#D6D3E0]">{subtitleSettings.primaryColor}</span>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9B95AC]">Màu tô Karaoke</label>
            <div className="flex min-h-[40px] items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5">
              <input
                type="color"
                value={subtitleSettings.karaokeColor}
                onChange={(e) => onSubtitleSettingsChange({ karaokeColor: e.target.value })}
                className="h-6 w-7 cursor-pointer rounded bg-transparent"
              />
              <span className="font-mono text-[11px] text-[#E5C07B]">{subtitleSettings.karaokeColor}</span>
            </div>
          </div>
        </div>

        {subtitleSettings.karaokeMode && (
          <label className="flex items-center gap-2 text-xs text-[#A9A3BA] cursor-pointer">
            <input
              type="checkbox"
              checked={subtitleSettings.showUpcomingLine}
              onChange={(e) => onSubtitleSettingsChange({ showUpcomingLine: e.target.checked })}
              className="h-4 w-4 accent-[#E5C07B]"
            />
            <span>Hiển thị trước câu hát kế tiếp (chuẩn màn hình Karaoke)</span>
          </label>
        )}

        {/* Quick Karaoke Vocal-Off / Beat-Only Strip */}
        <div className="space-y-2.5 rounded-lg border border-[#7C3AED]/30 bg-[#0F0C18] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F2F8]">
              <MicOff className="h-4 w-4 text-[#C4B5FD]" aria-hidden="true" />
              <span>Âm thanh Karaoke — Tắt vocal chỉ giữ beat</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={vocalMode}
                disabled={removingVocals}
                onChange={(e) => onVocalModeChange(e.target.value as VocalRemovalMode)}
                aria-label="Mức cắt giọng hát"
                className="min-h-[36px] rounded-md border border-white/[0.1] bg-[#0B0A10] px-2 text-xs text-[#D6D3E0]"
              >
                <option value="ultra_clean">Xóa sạch STFT (Khuyên dùng)</option>
                <option value="standard">Cân bằng</option>
                <option value="strong">Cắt giọng mạnh</option>
                <option value="keep_bass">Giữ bass dày</option>
              </select>
              <button
                type="button"
                disabled={!hasSong || removingVocals}
                onClick={() => onRemoveVocals(vocalMode)}
                className="flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#7C3AED] px-3 text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-45"
              >
                {removingVocals ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang tách...</span>
                  </>
                ) : (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    <span>{beat?.vocalMode ? 'Tách lại beat' : 'Tắt vocal ngay'}</span>
                  </>
                )}
              </button>
              {beat?.downloadUrl && (
                <a
                  href={beat.downloadUrl}
                  download={beat.originalName}
                  className="flex min-h-[36px] items-center gap-1 rounded-md border border-[#E5C07B]/45 bg-[#E5C07B]/10 px-2.5 text-xs font-medium text-[#E5C07B]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Tải MP3</span>
                </a>
              )}
            </div>
          </div>

          {beat && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A9A3BA]">
              <span>
                Đang dùng khi phát & xuất:{' '}
                <strong className={audioSource === 'beat' ? 'text-[#E5C07B]' : 'text-[#F4F2F8]'}>
                  {audioSource === 'beat' ? 'Beat tách vocal (Karaoke)' : 'Bản nhạc gốc'}
                </strong>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onAudioSourceChange('original')}
                  className={`min-h-[28px] rounded px-2 text-[11px] ${
                    audioSource === 'original' ? 'bg-[#262138] text-white' : 'text-[#9B95AC]'
                  }`}
                >
                  Bản gốc
                </button>
                <button
                  type="button"
                  onClick={() => onAudioSourceChange('beat')}
                  className={`min-h-[28px] rounded px-2 text-[11px] font-semibold ${
                    audioSource === 'beat' ? 'bg-[#E5C07B] text-[#0B0A10]' : 'text-[#9B95AC]'
                  }`}
                >
                  Chỉ beat
                </button>
              </div>
            </div>
          )}

          {vocalError && <p className="text-xs text-red-300">{vocalError}</p>}
          {beat?.isMonoWarning && beat.methodNote && (
            <p className="text-[11px] text-amber-300">{beat.methodNote}</p>
          )}
        </div>
      </div>

      {/* Paste / Split / AI Sync */}
      <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#F4F2F8]">
            Nhập hoặc tải lời bài hát (TXT / LRC)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1A1726] px-3 text-xs text-[#D6D3E0] hover:border-[#E5C07B]/50"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Tải file TXT / LRC</span>
            </button>
            <button
              type="button"
              disabled={!rawLyrics.trim()}
              onClick={onSplitEvenly}
              className="min-h-[38px] rounded-lg border border-white/[0.12] bg-[#1A1726] px-3 text-xs text-[#D6D3E0] hover:border-white/[0.25] disabled:opacity-40"
            >
              Chia câu đều
            </button>
            <button
              type="button"
              disabled={!hasSong || !rawLyrics.trim() || syncing}
              onClick={onAiSyncLyrics}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3.5 text-xs font-semibold text-white hover:bg-[#6D28D9] disabled:opacity-45"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>{syncing ? 'AI đang đồng bộ...' : 'AI đồng bộ theo giọng hát'}</span>
            </button>
          </div>
        </div>
        <textarea
          rows={4}
          value={rawLyrics}
          onChange={(e) => onRawLyricsChange(e.target.value)}
          placeholder="Mỗi câu hát một dòng..."
          className="w-full resize-y rounded-lg border border-white/[0.09] bg-[#0B0A10] p-3 text-sm leading-relaxed text-[#F4F2F8] placeholder-[#6B657B] focus:border-[#E5C07B] focus:outline-none"
        />
        {syncError && <p className="text-xs text-red-300">{syncError}</p>}
      </div>

      {/* Per-Line Precision Timing Editor (Tap-to-Sync) */}
      <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F4F2F8]">
              Bảng căn thời gian từng câu ({lyrics.length} câu)
            </h3>
            <p className="mt-0.5 text-xs text-[#9B95AC]">
              Phát nhạc ở màn hình xem trước, rồi nhấn nút đồng hồ cạnh mỗi câu để chốt mốc Bắt đầu / Kết thúc chuẩn xác.
            </p>
          </div>
          <button
            type="button"
            onClick={onAddLine}
            className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/[0.12] bg-[#1A1726] px-3 text-xs font-medium text-[#E5C07B] hover:border-[#E5C07B]/50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm câu</span>
          </button>
        </div>

        {lyrics.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.1] py-8 text-center text-xs text-[#9B95AC]">
            Chưa có dòng phụ đề nào. Hãy nhập lời bài hát ở trên rồi nhấn “Chia câu đều” hoặc “AI đồng bộ theo giọng hát”.
          </div>
        ) : (
          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {lyrics.map((line, idx) => {
              const isActive = currentTime >= line.startTime && currentTime <= line.endTime;
              return (
                <div
                  key={line.id}
                  className={`flex flex-col gap-2 rounded-lg border p-2.5 sm:flex-row sm:items-center ${
                    isActive
                      ? 'border-[#E5C07B]/70 bg-[#E5C07B]/[0.07]'
                      : 'border-white/[0.07] bg-[#0B0A10]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSeek(line.startTime)}
                    className="w-8 shrink-0 text-left font-mono text-xs text-[#9B95AC] tabular-nums hover:text-[#E5C07B]"
                  >
                    {idx + 1}
                  </button>

                  <input
                    type="text"
                    value={line.text}
                    onChange={(e) => onUpdateLine(line.id, { text: e.target.value })}
                    className="min-h-[38px] flex-1 rounded-md border border-white/[0.08] bg-[#12101A] px-2.5 text-sm text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={duration || 600}
                        value={line.startTime}
                        onChange={(e) =>
                          onUpdateLine(line.id, { startTime: Math.max(0, Number(e.target.value) || 0) })
                        }
                        aria-label={`Giây bắt đầu câu ${idx + 1}`}
                        className="min-h-[36px] w-16 rounded-md border border-white/[0.1] bg-[#12101A] px-1.5 font-mono text-xs text-[#F4F2F8] tabular-nums"
                      />
                      <button
                        type="button"
                        title={`Lấy mốc hiện tại (${formatTimePrecise(currentTime)}) làm điểm bắt đầu`}
                        onClick={() => onUpdateLine(line.id, { startTime: Math.round(currentTime * 100) / 100 })}
                        className="flex min-h-[36px] items-center gap-1 rounded-md border border-[#7C3AED]/40 bg-[#7C3AED]/15 px-2 text-[11px] text-[#D8C8FF] hover:bg-[#7C3AED]/30"
                      >
                        <Clock className="h-3 w-3" />
                        <span>Đầu</span>
                      </button>
                    </div>

                    <span className="text-xs text-[#6B657B]">→</span>

                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={duration || 600}
                        value={line.endTime}
                        onChange={(e) =>
                          onUpdateLine(line.id, { endTime: Math.max(0, Number(e.target.value) || 0) })
                        }
                        aria-label={`Giây kết thúc câu ${idx + 1}`}
                        className="min-h-[36px] w-16 rounded-md border border-white/[0.1] bg-[#12101A] px-1.5 font-mono text-xs text-[#F4F2F8] tabular-nums"
                      />
                      <button
                        type="button"
                        title={`Lấy mốc hiện tại (${formatTimePrecise(currentTime)}) làm điểm kết thúc`}
                        onClick={() =>
                          onUpdateLine(line.id, {
                            endTime: Math.max(line.startTime + 0.4, Math.round(currentTime * 100) / 100),
                          })
                        }
                        className="flex min-h-[36px] items-center gap-1 rounded-md border border-[#E5C07B]/40 bg-[#E5C07B]/10 px-2 text-[11px] text-[#E5C07B] hover:bg-[#E5C07B]/20"
                      >
                        <Clock className="h-3 w-3" />
                        <span>Cuối</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteLine(line.id)}
                      aria-label={`Xóa câu ${idx + 1}`}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-[#9B95AC] hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

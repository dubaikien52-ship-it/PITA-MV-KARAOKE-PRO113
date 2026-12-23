import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileAudio,
  FileText,
  Loader2,
  MicOff,
  Music2,
  Pause,
  Play,
  Upload,
  X,
} from 'lucide-react';
import type {
  AudioEffectId,
  AudioTrackInfo,
  SongSection,
  VocalRemovalMode,
} from '../shared/types.ts';
import { formatFileSize, formatTime } from '../utils/time.ts';
import { AudioEffectsPanel } from './AudioEffectsPanel.tsx';
import { AudioWaveform } from './AudioWaveform.tsx';

const VOCAL_MODE_OPTIONS: Array<{ id: VocalRemovalMode; label: string; hint: string }> = [
  { id: 'ultra_clean', label: 'Xóa sạch STFT (Khuyên dùng)', hint: 'Lọc cả giọng + reverb giữa' },
  { id: 'standard', label: 'Cân bằng', hint: 'Nhanh, giữ bass >165Hz' },
  { id: 'strong', label: 'Cắt giọng mạnh', hint: 'Lọc sâu (>115Hz)' },
  { id: 'keep_bass', label: 'Giữ bass dày', hint: 'Hợp Remix / EDM (>230Hz)' },
];

interface AudioUploaderProps {
  song: AudioTrackInfo | null;
  beat: AudioTrackInfo | null;
  audioSource: 'original' | 'beat';
  songTitle: string;
  artistName: string;
  rawLyrics: string;
  isPlaying: boolean;
  currentTime: number;
  sections: SongSection[];
  uploading: boolean;
  uploadingBeat: boolean;
  removingVocals: boolean;
  vocalMode: VocalRemovalMode;
  vocalError: string | null;
  applyingEffect: boolean;
  activeEffect: AudioEffectId;
  effectError: string | null;
  onApplyEffect: (effectId: AudioEffectId) => void;
  onVocalModeChange: (mode: VocalRemovalMode) => void;
  onRemoveVocals: (mode: VocalRemovalMode) => void;
  onAudioSourceChange: (src: 'original' | 'beat') => void;
  onUploadSong: (file: File) => void;
  onUploadBeat: (file: File) => void;
  onRemoveBeat: () => void;
  onSongTitleChange: (val: string) => void;
  onArtistNameChange: (val: string) => void;
  onRawLyricsChange: (val: string) => void;
  onUploadLyricsFile: (file: File) => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
}

export const AudioUploader: React.FC<AudioUploaderProps> = ({
  song,
  beat,
  audioSource,
  songTitle,
  artistName,
  rawLyrics,
  isPlaying,
  currentTime,
  sections,
  uploading,
  uploadingBeat,
  removingVocals,
  vocalMode,
  vocalError,
  applyingEffect,
  activeEffect,
  effectError,
  onApplyEffect,
  onVocalModeChange,
  onRemoveVocals,
  onAudioSourceChange,
  onUploadSong,
  onUploadBeat,
  onRemoveBeat,
  onSongTitleChange,
  onArtistNameChange,
  onRawLyricsChange,
  onUploadLyricsFile,
  onTogglePlay,
  onSeek,
}) => {
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const lyricFileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadSong(file);
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,.mp4,.3gp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadSong(f);
          e.target.value = '';
        }}
      />
      <input
        ref={beatInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,.mp4,.3gp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadBeat(f);
          e.target.value = '';
        }}
      />
      <input
        ref={lyricFileInputRef}
        type="file"
        accept=".txt,.lrc,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadLyricsFile(f);
          e.target.value = '';
        }}
      />

      {/* Upload Dropzone / Active Track */}
      {!song ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? 'border-[#E5C07B] bg-[#E5C07B]/[0.06]'
              : 'border-white/[0.16] bg-[#12101A] hover:border-[#7C3AED]/60'
          }`}
        >
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-[#1E1A2E] text-[#E5C07B]">
            <Upload className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="font-display text-lg font-semibold text-[#F4F2F8]">
            Tải bài hát của bạn lên
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-[#A9A3BA]">
            Hỗ trợ MP3, WAV, M4A, AAC, FLAC, OGG và MP4 có nhạc (tối đa 50MB). Kéo thả vào đây hoặc nhấn nút chọn nhạc từ điện thoại / máy tính.
          </p>
          <button
            type="button"
            disabled={uploading}
            onClick={() => audioInputRef.current?.click()}
            className="mt-5 flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#E5C07B] px-6 py-3 text-sm font-semibold text-[#0B0A10] transition-colors hover:bg-[#EDD096] disabled:opacity-60"
          >
            <FileAudio className="h-4.5 w-4.5" aria-hidden="true" />
            <span>{uploading ? 'Đang tải và đọc thời lượng...' : 'Chọn file nhạc MP3 / WAV / M4A'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#E5C07B] text-[#0B0A10] transition-transform hover:scale-[1.03] active:scale-[0.97]"
              >
                {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-0.5" />}
              </button>
              <div className="min-w-0">
                <p className="truncate font-display text-base font-semibold text-[#F4F2F8]">
                  {songTitle || song.originalName}
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-[#9B95AC] tabular-nums">
                  <span>{formatTime(song.duration)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatFileSize(song.sizeBytes)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[180px]">{song.originalName}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={uploading}
              onClick={() => audioInputRef.current?.click()}
              className="min-h-[40px] whitespace-nowrap rounded-lg border border-white/[0.12] px-3.5 py-2 text-xs font-medium text-[#D6D3E0] transition-colors hover:border-[#E5C07B]/50 hover:text-[#E5C07B]"
            >
              {uploading ? 'Đang thay...' : 'Đổi bài hát'}
            </button>
          </div>

          <AudioWaveform
            audioUrl={audioSource === 'beat' && beat ? beat.url : song.url}
            duration={audioSource === 'beat' && beat ? beat.duration : song.duration}
            currentTime={currentTime}
            onSeek={onSeek}
            sections={sections}
          />

          {/* Metadata inputs */}
          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <div>
              <label htmlFor="song-title-input" className="mb-1.5 block text-xs font-medium text-[#A9A3BA]">
                Tên bài hát (hiển thị mở đầu MV)
              </label>
              <input
                id="song-title-input"
                type="text"
                value={songTitle}
                onChange={(e) => onSongTitleChange(e.target.value)}
                placeholder="Ví dụ: Đêm mưa Sài Gòn"
                className="min-h-[44px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3.5 text-sm text-[#F4F2F8] placeholder-[#6B657B] focus:border-[#E5C07B] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="artist-name-input" className="mb-1.5 block text-xs font-medium text-[#A9A3BA]">
                Tên nghệ sĩ / Kênh
              </label>
              <input
                id="artist-name-input"
                type="text"
                value={artistName}
                onChange={(e) => onArtistNameChange(e.target.value)}
                placeholder="Ví dụ: PITA CHILL"
                className="min-h-[44px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3.5 text-sm text-[#F4F2F8] placeholder-[#6B657B] focus:border-[#E5C07B] focus:outline-none"
              />
            </div>
          </div>

          {/* Karaoke Beat-Only Extraction Panel (Real FFmpeg Stereo Vocal Cancellation) */}
          <div className="space-y-3 rounded-xl border border-[#7C3AED]/30 bg-[#0F0C18] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#7C3AED]/20 text-[#C4B5FD]">
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#F4F2F8]">
                    Bản Karaoke — Tắt vocal chỉ giữ beat
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#A9A3BA]">
                    Chế độ <strong>Xóa sạch STFT</strong> phân tích phổ tần Mid-Side để lọc sạch cả giọng chính lẫn tiếng vang (reverb) đặt giữa, giữ lại bass/kick và nhạc nền stereo.
                  </p>
                </div>
              </div>
            </div>

            {/* Strength selector */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {VOCAL_MODE_OPTIONS.map((opt) => {
                const active = vocalMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={removingVocals}
                    onClick={() => onVocalModeChange(opt.id)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-50 ${
                      active
                        ? 'border-[#E5C07B]/70 bg-[#E5C07B]/12 text-[#F4F2F8]'
                        : 'border-white/[0.08] bg-[#0B0A10] text-[#A9A3BA] hover:border-white/[0.2]'
                    }`}
                  >
                    <p className={`text-xs font-semibold leading-tight ${active ? 'text-[#E5C07B]' : 'text-[#D6D3E0]'}`}>
                      {opt.label}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-tight text-[#8F89A0]">{opt.hint}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={removingVocals}
                onClick={() => onRemoveVocals(vocalMode)}
                className="flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] disabled:opacity-60"
              >
                {removingVocals ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Đang tắt vocal & xuất beat...</span>
                  </>
                ) : (
                  <>
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                    <span>{beat?.vocalMode ? 'Tách lại vocal (giữ beat)' : 'Tắt vocal — Chỉ giữ beat'}</span>
                  </>
                )}
              </button>

              {beat?.downloadUrl && (
                <a
                  href={beat.downloadUrl}
                  download={beat.originalName}
                  className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#E5C07B]/45 bg-[#E5C07B]/10 px-3.5 py-2 text-xs font-semibold text-[#E5C07B] hover:bg-[#E5C07B]/20"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tải beat MP3</span>
                </a>
              )}

              <button
                type="button"
                disabled={uploadingBeat || removingVocals}
                onClick={() => beatInputRef.current?.click()}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B0A10] px-3 py-2 text-xs font-medium text-[#D6D3E0] transition-colors hover:border-[#7C3AED] hover:text-white"
              >
                <Music2 className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
                <span>{uploadingBeat ? 'Đang tải...' : 'Hoặc tải file Beat riêng'}</span>
              </button>
            </div>

            {vocalError && (
              <p className="text-xs text-red-300">{vocalError}</p>
            )}

            {/* Active Beat Status & Switch */}
            {beat && (
              <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B0A10] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 text-xs text-[#D6D3E0]">
                    <span className="font-semibold text-[#E5C07B]">
                      {beat.vocalMode ? 'Beat đã tách vocal:' : 'Beat tải lên:'}
                    </span>{' '}
                    <span className="truncate">{beat.originalName}</span>{' '}
                    <span className="font-mono text-[#9B95AC] tabular-nums">
                      ({formatTime(beat.duration)} · {formatFileSize(beat.sizeBytes)})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAudioSourceChange('original')}
                      className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium ${
                        audioSource === 'original'
                          ? 'bg-[#262138] text-[#F4F2F8]'
                          : 'text-[#9B95AC] hover:text-white'
                      }`}
                    >
                      Nghe bản gốc
                    </button>
                    <button
                      type="button"
                      onClick={() => onAudioSourceChange('beat')}
                      className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-semibold ${
                        audioSource === 'beat'
                          ? 'bg-[#E5C07B] text-[#0B0A10]'
                          : 'text-[#A9A3BA] hover:text-[#E5C07B]'
                      }`}
                    >
                      Nghe chỉ beat
                    </button>
                    <button
                      type="button"
                      onClick={onRemoveBeat}
                      aria-label="Xóa file beat"
                      className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md border border-white/[0.08] text-[#9B95AC] hover:text-red-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {beat.methodNote && (
                  <p
                    className={`flex items-start gap-1.5 text-[11px] leading-relaxed ${
                      beat.isMonoWarning ? 'text-amber-300' : 'text-[#9B95AC]'
                    }`}
                  >
                    {beat.isMonoWarning && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <span>{beat.methodNote}</span>
                  </p>
                )}
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-[#8F89A0]">
              Lưu ý thực tế: Tách phổ STFT & lệch pha Stereo hiệu quả nhất với bài hát 2 kênh (Stereo) có giọng ca sĩ đặt giữa — vẫn giữ tốt nhạc cụ hai bên và bass/trống. Đây là thuật toán xử lý tín hiệu số (không phải mô hình AI tách stem), nên với file Mono hoặc muốn beat phòng thu 100%, bạn vẫn có thể tải file Beat gốc riêng.
            </p>
          </div>

          {/* Real FFmpeg DSP Audio Effects Panel */}
          <AudioEffectsPanel
            activeTargetLabel={
              audioSource === 'beat' && beat ? 'Beat Karaoke (chỉ nhạc)' : 'Bản nhạc gốc'
            }
            activeEffect={activeEffect}
            applying={applyingEffect}
            effectError={effectError}
            downloadUrl={
              audioSource === 'beat' && beat ? beat.downloadUrl : song.downloadUrl
            }
            downloadFilename={
              audioSource === 'beat' && beat ? beat.originalName : song.originalName
            }
            disabled={removingVocals}
            onApplyEffect={onApplyEffect}
          />
        </div>
      )}

      {/* Optional Lyrics Input */}
      <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F4F2F8]">
              Lời bài hát (không bắt buộc)
            </h3>
            <p className="mt-0.5 text-xs text-[#9B95AC]">
              Dán lời hoặc tải file TXT / LRC để AI kể chuyện sát lời và tự động đồng bộ phụ đề, Karaoke.
            </p>
          </div>
          <button
            type="button"
            onClick={() => lyricFileInputRef.current?.click()}
            className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#1A1726] px-3 py-2 text-xs font-medium text-[#D6D3E0] transition-colors hover:border-[#E5C07B]/50 hover:text-[#E5C07B]"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tải file TXT / LRC</span>
          </button>
        </div>
        <textarea
          rows={5}
          value={rawLyrics}
          onChange={(e) => onRawLyricsChange(e.target.value)}
          placeholder="Nhập mỗi câu hát trên một dòng (hoặc để trống nếu là nhạc không lời / Remix)..."
          className="w-full resize-y rounded-lg border border-white/[0.09] bg-[#0B0A10] p-3.5 text-sm leading-relaxed text-[#F4F2F8] placeholder-[#6B657B] focus:border-[#E5C07B] focus:outline-none"
        />
      </div>
    </div>
  );
};

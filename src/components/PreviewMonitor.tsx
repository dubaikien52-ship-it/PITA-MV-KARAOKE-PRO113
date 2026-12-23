import React, { useMemo } from 'react';
import { Maximize2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { CURATED_BACKDROPS } from '../shared/constants.ts';
import type {
  AspectRatio,
  LyricLine,
  OverlaySettings,
  SceneItem,
  SubtitleSettings,
} from '../shared/types.ts';
import { MvVisualizerCanvas } from './MvVisualizerCanvas.tsx';
import { formatTimePrecise } from '../utils/time.ts';

interface PreviewMonitorProps {
  scenes: SceneItem[];
  lyrics: LyricLine[];
  subtitleSettings: SubtitleSettings;
  overlaySettings: OverlaySettings;
  aspectRatio: AspectRatio;
  songTitle: string;
  artistName: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  muted: boolean;
  audioSource: 'original' | 'beat';
  hasBeat: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onSeek: (time: number) => void;
  onAudioSourceChange: (src: 'original' | 'beat') => void;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  audioRef?: React.RefObject<HTMLAudioElement | null>;
}

export const PreviewMonitor: React.FC<PreviewMonitorProps> = ({
  scenes,
  lyrics,
  subtitleSettings,
  overlaySettings,
  aspectRatio,
  songTitle,
  artistName,
  currentTime,
  duration,
  isPlaying,
  muted,
  audioSource,
  hasBeat,
  onTogglePlay,
  onRestart,
  onToggleMute,
  onSeek,
  onAudioSourceChange,
  onAspectRatioChange,
  audioRef,
}) => {
  const activeScene = useMemo(() => {
    if (scenes.length === 0) return null;
    const found = scenes.find((s) => currentTime >= s.startTime && currentTime < s.endTime);
    return found || scenes[scenes.length - 1];
  }, [scenes, currentTime]);

  const activeLyricIndex = useMemo(() => {
    if (!subtitleSettings.enabled || lyrics.length === 0) return -1;
    return lyrics.findIndex((l) => currentTime >= l.startTime && currentTime <= l.endTime);
  }, [lyrics, currentTime, subtitleSettings.enabled]);

  const activeLyric = activeLyricIndex >= 0 ? lyrics[activeLyricIndex] : null;
  const upcomingLyric =
    activeLyricIndex >= 0 && activeLyricIndex + 1 < lyrics.length
      ? lyrics[activeLyricIndex + 1]
      : null;

  const karaokePct = useMemo(() => {
    if (!activeLyric) return 0;
    const span = Math.max(0.1, activeLyric.endTime - activeLyric.startTime);
    return Math.min(100, Math.max(0, ((currentTime - activeLyric.startTime) / span) * 100));
  }, [activeLyric, currentTime]);

  const showIntroCard =
    overlaySettings.showTitleCard &&
    Boolean(songTitle.trim()) &&
    currentTime >= 0 &&
    currentTime <= (overlaySettings.titleCardDuration || 5);

  const aspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[500px] mx-auto'
      : aspectRatio === '1:1'
        ? 'aspect-square max-h-[460px] mx-auto'
        : 'aspect-video w-full';

  const subtitleFontFamily =
    subtitleSettings.font === 'Noto Serif'
      ? '"Noto Serif", Georgia, serif'
      : subtitleSettings.font === 'JetBrains Mono'
        ? '"JetBrains Mono", monospace'
        : '"Plus Jakarta Sans", "Noto Sans", sans-serif';

  const positionClass =
    subtitleSettings.position === 'top'
      ? 'top-[9%]'
      : subtitleSettings.position === 'center'
        ? 'top-1/2 -translate-y-1/2'
        : 'bottom-[8%]';

  const logoPosClass =
    overlaySettings.logoPosition === 'top-left'
      ? 'top-3.5 left-3.5'
      : overlaySettings.logoPosition === 'bottom-right'
        ? 'bottom-3.5 right-3.5'
        : 'top-3.5 right-3.5';

  const displayImage = activeScene?.imageUrl || CURATED_BACKDROPS[0].url;
  const motionDur = Math.max(3, activeScene?.duration || 8);

  return (
    <div className="space-y-3 rounded-xl border border-white/[0.09] bg-[#12101A] p-3.5 sm:p-4">
      {/* Top Monitor Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#A9A3BA]">
          <span className="font-semibold text-[#F4F2F8]">Màn hình xem trước</span>
          {activeScene && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[180px] text-[#E5C07B]">{activeScene.section}: {activeScene.title}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-[#0B0A10] p-1">
          {(['16:9', '9:16', '1:1'] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onAspectRatioChange(ratio)}
              className={`min-h-[30px] whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors ${
                aspectRatio === ratio
                  ? 'bg-[#262138] text-[#E5C07B]'
                  : 'text-[#9B95AC] hover:text-[#F4F2F8]'
              }`}
            >
              {ratio}
            </button>
          ))}
        </div>
      </div>

      {/* Video Stage */}
      <div className="overflow-hidden rounded-lg bg-[#060509] p-1">
        <div className={`relative overflow-hidden rounded-md bg-black ${aspectClass}`}>
          <img
            key={activeScene?.id || 'default-preview'}
            src={displayImage}
            alt={activeScene?.title || 'Xem trước MV'}
            referrerPolicy="no-referrer"
            style={{
              animationDuration: `${motionDur}s`,
              animationPlayState: isPlaying ? 'running' : 'paused',
            }}
            className={`absolute inset-0 h-full w-full object-cover scene-enter grade-${
              activeScene?.colorGrade || 'moody_purple'
            } motion-${activeScene?.motion || 'zoom_in'}`}
          />

          {/* Subtle measured contrast scrim & optional vignette */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: overlaySettings.vignette
                ? 'radial-gradient(circle at center, rgba(0,0,0,0.05) 38%, rgba(5,4,10,0.68) 100%)'
                : 'linear-gradient(to top, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0) 40%)',
            }}
          />

          {/* Live Mood-Synced Audio Visualizer, Beat Glow & Floating Musical Notes */}
          <MvVisualizerCanvas
            audioRef={audioRef}
            isPlaying={isPlaying}
            style={overlaySettings.waveformStyle}
            mood={overlaySettings.waveformMood}
            colorGrade={activeScene?.colorGrade}
            position={overlaySettings.waveformPosition}
            opacity={overlaySettings.waveformOpacity}
            beatLightGlow={overlaySettings.beatLightGlow}
            showMusicNotes={overlaySettings.showMusicNotes}
            showMusicParticles={overlaySettings.showMusicParticles}
            showBeatFlash={overlaySettings.showBeatFlash}
            enabled={overlaySettings.showWaveformBar}
          />

          {/* PITA CHILL Watermark */}
          {overlaySettings.showPitaChillLogo && (
            <div
              className={`pointer-events-none absolute ${logoPosClass} rounded bg-[#0B0A10]/65 px-2.5 py-1 text-[11px] font-bold tracking-wider text-[#E5C07B] backdrop-blur-xs`}
            >
              {overlaySettings.showMusicNotes ? '♪ PITA CHILL' : 'PITA CHILL'}
            </div>
          )}

          {/* Intro Title & Artist Card */}
          {showIntroCard && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center bg-black/25">
              <p className="font-display text-xl font-bold text-[#F4F2F8] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] sm:text-2xl md:text-3xl text-balance">
                {songTitle}
              </p>
              {artistName && (
                <p className="mt-1.5 text-sm font-medium text-[#E5C07B] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] sm:text-base">
                  {artistName}
                </p>
              )}
            </div>
          )}

          {/* Subtitle / Karaoke Live Overlay */}
          {subtitleSettings.enabled && activeLyric && (
            <div
              className={`pointer-events-none absolute left-4 right-4 flex flex-col items-center text-center ${positionClass}`}
            >
              <div
                style={{
                  fontFamily: subtitleFontFamily,
                  fontSize: `clamp(14px, ${Math.round((subtitleSettings.fontSize / 48) * 2.4)}vw, ${
                    aspectRatio === '9:16' ? 22 : Math.round((subtitleSettings.fontSize / 48) * 28)
                  }px)`,
                  lineHeight: 1.32,
                  textShadow: `0 2px 6px ${subtitleSettings.outlineColor}, 0 0 12px rgba(0,0,0,0.9)`,
                }}
                className="max-w-[92%] font-bold tracking-wide"
              >
                {subtitleSettings.karaokeMode || subtitleSettings.effect === 'karaoke' ? (
                  <span className="relative inline-block">
                    <span style={{ color: subtitleSettings.primaryColor }}>
                      {overlaySettings.showMusicNotes ? `♪ ${activeLyric.text} ♫` : activeLyric.text}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{
                        color: subtitleSettings.karaokeColor,
                        clipPath: `inset(0 ${100 - karaokePct}% 0 0)`,
                      }}
                      className="absolute inset-0 whitespace-pre-wrap"
                    >
                      {overlaySettings.showMusicNotes ? `♪ ${activeLyric.text} ♫` : activeLyric.text}
                    </span>
                  </span>
                ) : (
                  <span style={{ color: subtitleSettings.primaryColor }}>
                    {overlaySettings.showMusicNotes ? `♪ ${activeLyric.text} ♫` : activeLyric.text}
                  </span>
                )}
              </div>

              {subtitleSettings.karaokeMode && subtitleSettings.showUpcomingLine && upcomingLyric && (
                <p
                  style={{ fontFamily: subtitleFontFamily }}
                  className="mt-1 text-xs font-medium text-[#D6D3E0]/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] sm:text-sm"
                >
                  {upcomingLyric.text}
                </p>
              )}
            </div>
          )}

          {scenes.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0A10]/65 px-6 text-center">
              <Maximize2 className="mb-2.5 h-6 w-6 text-[#A78BFA]" aria-hidden="true" />
              <p className="text-sm font-medium text-[#F4F2F8]">
                Tải bài hát và nhấn “TỰ ĐỘNG TẠO MV”
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#A9A3BA]">
                AI sẽ tự dựng kịch bản cảnh quay, hiệu ứng điện ảnh và đồng bộ lời ngay trên màn hình này.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Transport Bar */}
      <div className="space-y-2">
        <input
          type="range"
          min={0}
          max={Math.max(1, duration)}
          step={0.05}
          value={Math.min(currentTime, Math.max(1, duration))}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Thanh tua xem trước MV"
          className="studio-slider w-full cursor-pointer"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={duration <= 0}
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Tạm dừng xem trước' : 'Phát xem trước'}
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg bg-[#E5C07B] text-[#0B0A10] transition-colors hover:bg-[#EDD096] disabled:opacity-40"
            >
              {isPlaying ? <Pause className="h-4.5 w-4.5" /> : <Play className="h-4.5 w-4.5 translate-x-0.5" />}
            </button>
            <button
              type="button"
              disabled={duration <= 0}
              onClick={onRestart}
              aria-label="Phát lại từ đầu"
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#1A1726] text-[#D6D3E0] hover:text-white disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#1A1726] text-[#D6D3E0] hover:text-white"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <span className="ml-1 font-mono text-xs text-[#D6D3E0] tabular-nums">
              {formatTimePrecise(currentTime)} / {formatTimePrecise(duration)}
            </span>
          </div>

          {hasBeat && (
            <div className="flex items-center gap-1 rounded-lg bg-[#0B0A10] p-1">
              <button
                type="button"
                onClick={() => onAudioSourceChange('original')}
                className={`min-h-[30px] whitespace-nowrap rounded-md px-2.5 text-xs font-medium ${
                  audioSource === 'original' ? 'bg-[#7C3AED] text-white' : 'text-[#9B95AC] hover:text-white'
                }`}
              >
                Bản gốc
              </button>
              <button
                type="button"
                onClick={() => onAudioSourceChange('beat')}
                className={`min-h-[30px] whitespace-nowrap rounded-md px-2.5 text-xs font-medium ${
                  audioSource === 'beat' ? 'bg-[#7C3AED] text-white' : 'text-[#9B95AC] hover:text-white'
                }`}
              >
                Beat Karaoke
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

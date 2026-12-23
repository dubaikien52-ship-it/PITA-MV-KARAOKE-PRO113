import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getDimensions, resolveWaveformPalette } from '../src/shared/constants.ts';
import type {
  AudioEffectId,
  ColorGradeType,
  ExportOptions,
  LyricLine,
  MotionType,
  OverlaySettings,
  SceneItem,
  SubtitleSettings,
  VocalRemovalMode,
} from '../src/shared/types.ts';
import { spectralRemoveVocals } from './vocalRemover.ts';

const FONT_FILE_BOLD = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf';
const FONT_FILE_REGULAR = '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf';
const FONT_FILE_MUSIC = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

export interface MediaInfo {
  duration: number;
  sizeBytes: number;
  hasAudio: boolean;
  hasVideo: boolean;
  channels?: number;
}

function runCommand(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(-800)}`));
      }
    });
  });
}

export async function checkFfmpegCapabilities(): Promise<{
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion: string;
}> {
  let ffmpegAvailable = false;
  let ffprobeAvailable = false;
  let ffmpegVersion = '';

  try {
    const res = await runCommand('ffmpeg', ['-version']);
    ffmpegAvailable = true;
    ffmpegVersion = (res.stdout.split('\n')[0] || 'FFmpeg').trim();
  } catch {
    ffmpegAvailable = false;
  }

  try {
    await runCommand('ffprobe', ['-version']);
    ffprobeAvailable = true;
  } catch {
    ffprobeAvailable = false;
  }

  return { ffmpegAvailable, ffprobeAvailable, ffmpegVersion };
}

export async function probeMediaInfo(filePath: string): Promise<MediaInfo> {
  const stat = await fs.promises.stat(filePath);
  const { stdout } = await runCommand('ffprobe', [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  const info = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string; duration?: string; channels?: number }>;
  };

  const streams = info.streams ?? [];
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const hasAudio = Boolean(audioStream);
  const hasVideo = streams.some((s) => s.codec_type === 'video');
  const channels = typeof audioStream?.channels === 'number' && audioStream.channels > 0
    ? audioStream.channels
    : undefined;
  const durationStr =
    info.format?.duration ??
    streams.find((s) => s.duration && Number(s.duration) > 0)?.duration ??
    '0';
  let duration = Number(durationStr);

  if ((!Number.isFinite(duration) || duration <= 0) && hasAudio) {
    // Fallback for mobile recordings / Zalo / Drive audio files lacking duration headers
    try {
      const { stderr } = await runCommand('ffmpeg', ['-i', filePath, '-f', 'null', '-']);
      const matches = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      if (matches.length > 0) {
        const last = matches[matches.length - 1];
        duration = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
      }
    } catch {
      // keep existing error handling below
    }
  }

  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Không thể đọc thời lượng file nhạc. File có thể bị hỏng hoặc sai định dạng (hãy thử chuyển sang MP3/M4A).');
  }

  return {
    duration: Math.round(duration * 100) / 100,
    sizeBytes: stat.size,
    hasAudio,
    hasVideo,
    channels,
  };
}

/**
 * Downsamples user uploaded MP3/WAV/M4A to compact mono 24kbps MP3 for fast,
 * reliable multimodal upload into Gemini without changing original audio used in export.
 */
export async function prepareAudioForGemini(inputPath: string, outPath: string): Promise<void> {
  await runCommand('ffmpeg', [
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-b:a',
    '24k',
    '-f',
    'mp3',
    outPath,
  ]);
}

export interface VocalRemovalResult {
  duration: number;
  sizeBytes: number;
  channels: number;
  isMonoWarning: boolean;
  methodNote: string;
  mode: VocalRemovalMode;
}

/**
 * Real server-side FFmpeg vocal suppression / karaoke beat extraction.
 * - Stereo tracks (>=2 ch): Linkwitz-Riley 4th-order crossover keeps centered bass/kick intact
 *   in stereo below the split frequency, and applies phase-cancellation (L - R) above it.
 *   The cancelled upper band is written in-phase on both L/R so playback stays loud & clean
 *   on mono phone speakers, Bluetooth speakers, TVs, and headphones (no anti-phase silence).
 * - Mono tracks (1 ch): applies honest mid-range vocal EQ reduction and returns a warning.
 */
export async function removeVocalsKeepBeat(
  inputPath: string,
  outPath: string,
  mode: VocalRemovalMode = 'ultra_clean'
): Promise<VocalRemovalResult> {
  const inputInfo = await probeMediaInfo(inputPath);
  if (!inputInfo.hasAudio) {
    throw new Error('File nhạc không chứa luồng âm thanh hợp lệ.');
  }

  const inputChannels = inputInfo.channels ?? 2;
  const isMono = inputChannels < 2;

  let methodNote: string;

  if (isMono) {
    // Honest fallback for mono tracks: attenuate typical lead vocal formant bands
    const af = [
      'aformat=sample_rates=44100:channel_layouts=stereo',
      'equalizer=f=400:width_type=o:width=1.2:g=-11',
      'equalizer=f=1100:width_type=o:width=1.5:g=-20',
      'equalizer=f=2400:width_type=o:width=1.3:g=-18',
      'equalizer=f=4200:width_type=o:width=1.0:g=-10',
      'volume=1.18',
      'alimiter=limit=0.95',
    ].join(',');
    methodNote =
      'Bài hát gốc là âm thanh Mono (1 kênh) nên không thể triệt tiêu giọng hát bằng tách phổ Stereo. Hệ thống đã giảm mạnh dải tần trung của giọng hát — để beat sạch nhất, bạn nên tải thêm file Beat riêng.';
    await runCommand('ffmpeg', [
      '-y',
      '-i',
      inputPath,
      '-vn',
      '-af',
      af,
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      '-ar',
      '44100',
      '-ac',
      '2',
      outPath,
    ]);
  } else if (mode === 'ultra_clean') {
    // Deep STFT spectral mid-side vocal & reverb suppressor (pure TypeScript DSP + FFmpeg)
    await spectralRemoveVocals(inputPath, outPath, {
      bassProtectHz: 165,
      highAirHz: 9500,
      reverbGateRatio: 0.34,
      midSuppressPower: 2.6,
    });
    methodNote =
      'Đã xóa giọng siêu sạch bằng tách phổ tần STFT Mid-Side (lọc cả giọng chính, tiếng vang reverb & âm xì giữa khung âm, giữ trọn bass/kick và nhạc nền stereo).';
  } else {
    // Fast multi-band FFmpeg stereo center-vocal cancellation keeping kick/bass warm & mono-speaker safe
    const presetConfig =
      mode === 'strong'
        ? {
            splitHz: 115,
            lowGain: 0.96,
            cancelGain: 0.96,
            eq: 'equalizer=f=1200:width_type=o:width=1.0:g=-6,equalizer=f=2600:width_type=o:width=1.0:g=-5,',
            outGain: 1.16,
            note: 'Đã cắt giọng hát mạnh (triệt tiêu lệch pha Stereo trên 115Hz, giữ sub-bass). Hiệu quả nhất với nhạc Stereo có vocal đặt giữa.',
          }
        : mode === 'keep_bass'
          ? {
              splitHz: 230,
              lowGain: 1.15,
              cancelGain: 0.92,
              eq: 'equalizer=f=1800:width_type=o:width=1.1:g=-3,',
              outGain: 1.08,
              note: 'Đã tách vocal & giữ bass/trống dày dưới 230Hz (hợp nhạc Remix/EDM/Ballad ấm). Hiệu quả nhất với nhạc Stereo có vocal đặt giữa.',
            }
          : {
              splitHz: 165,
              lowGain: 1.02,
              cancelGain: 0.92,
              eq: 'equalizer=f=1800:width_type=o:width=1.2:g=-3,',
              outGain: 1.12,
              note: 'Đã tách vocal cân bằng (triệt tiêu giọng ở giữa trên 165Hz, giữ nguyên bass/kick stereo & an toàn cho loa điện thoại).',
            };

    const filterComplex = [
      `[0:a]aformat=sample_rates=44100:channel_layouts=stereo,acrossover=split=${presetConfig.splitHz}:order=4th[lo][hi]`,
      `[lo]volume=${presetConfig.lowGain}[lo_out]`,
      `[hi]pan=stereo|c0=${presetConfig.cancelGain}*c0-${presetConfig.cancelGain}*c1|c1=${presetConfig.cancelGain}*c0-${presetConfig.cancelGain}*c1,${presetConfig.eq}highpass=f=${presetConfig.splitHz}:poles=1[hi_out]`,
      `[lo_out][hi_out]amix=inputs=2:normalize=0:dropout_transition=0,volume=${presetConfig.outGain},alimiter=limit=0.95[out]`,
    ].join(';');

    await runCommand('ffmpeg', [
      '-y',
      '-i',
      inputPath,
      '-vn',
      '-filter_complex',
      filterComplex,
      '-map',
      '[out]',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      '-ar',
      '44100',
      '-ac',
      '2',
      outPath,
    ]);
    methodNote = presetConfig.note;
  }

  const outInfo = await probeMediaInfo(outPath);
  if (!outInfo.hasAudio || outInfo.sizeBytes < 2048) {
    throw new Error('Không thể tạo file beat Karaoke hợp lệ.');
  }

  return {
    duration: outInfo.duration,
    sizeBytes: outInfo.sizeBytes,
    channels: inputChannels,
    isMonoWarning: isMono,
    methodNote,
    mode,
  };
}

export interface AudioEffectResult {
  duration: number;
  sizeBytes: number;
  effectId: AudioEffectId;
  effectLabel: string;
}

const AUDIO_EFFECT_FILTERS: Record<
  Exclude<AudioEffectId, 'none'>,
  { label: string; filter: string }
> = {
  karaoke_echo: {
    label: 'Vang Karaoke sân khấu',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,bass=g=2.5:f=110,treble=g=1.6:f=6500,aecho=0.8:0.86:75|165:0.32|0.22,alimiter=limit=0.95',
  },
  studio_master: {
    label: 'Rõ nét phòng thu (Master)',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,highpass=f=30,bass=g=2.5:f=100,treble=g=2.5:f=8500,acompressor=threshold=-16dB:ratio=2.8:attack=15:release=140,dynaudnorm=f=150:g=11,alimiter=limit=0.95',
  },
  bass_boost: {
    label: 'Tăng Bass / Club Sub',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,bass=g=7.5:f=85:w=0.6,equalizer=f=180:width_type=o:width=1.0:g=2,acompressor=threshold=-14dB:ratio=2.5:attack=12:release=120,alimiter=limit=0.95',
  },
  reverb_hall: {
    label: 'Vang Hall sâu',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,aecho=0.82:0.9:55|115|210:0.34|0.24|0.16,equalizer=f=240:width_type=o:width=1.2:g=-1.5,alimiter=limit=0.95',
  },
  slowed_reverb: {
    label: 'Slowed + Reverb (Chill)',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,asetrate=44100*0.90,aresample=44100,aecho=0.82:0.9:70|155:0.36|0.24,bass=g=2:f=110,alimiter=limit=0.95',
  },
  nightcore: {
    label: 'Sôi động / Nhanh',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,asetrate=44100*1.14,aresample=44100,treble=g=2.4:f=7000,alimiter=limit=0.95',
  },
  wide_8d: {
    label: 'Âm thanh vòm 8D',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,apulsator=hz=0.14:mode=sine:amount=0.84,aecho=0.8:0.88:42|95:0.24|0.16,alimiter=limit=0.95',
  },
  vinyl_lofi: {
    label: 'Lofi đĩa than ấm',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,highpass=f=105,lowpass=f=3800,vibrato=f=1.6:d=0.07,bass=g=3:f=140,alimiter=limit=0.95',
  },
  vocal_clarity: {
    label: 'Ấm & sáng tiếng (Acoustic)',
    filter: 'aformat=sample_rates=44100:channel_layouts=stereo,bass=g=2:f=120,equalizer=f=3400:width_type=o:width=1.2:g=3,crystalizer=i=1.4,alimiter=limit=0.95',
  },
};

export async function applyAudioEffect(
  inputPath: string,
  outPath: string,
  effectId: Exclude<AudioEffectId, 'none'>
): Promise<AudioEffectResult> {
  const preset = AUDIO_EFFECT_FILTERS[effectId];
  if (!preset) {
    throw new Error('Hiệu ứng âm thanh không hợp lệ.');
  }

  await runCommand('ffmpeg', [
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-af',
    preset.filter,
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    '-ar',
    '44100',
    '-ac',
    '2',
    outPath,
  ]);

  const info = await probeMediaInfo(outPath);
  if (!info.hasAudio || info.sizeBytes < 2048) {
    throw new Error('Không thể xuất file âm thanh đã áp hiệu ứng.');
  }

  return {
    duration: info.duration,
    sizeBytes: info.sizeBytes,
    effectId,
    effectLabel: preset.label,
  };
}

function hexToAssColor(hex: string, alphaHex = '00'): string {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, 'F').slice(0, 6);
  const r = full.slice(0, 2);
  const g = full.slice(2, 4);
  const b = full.slice(4, 6);
  // ASS format is &HAABBGGRR
  return `&H${alphaHex}${b}${g}${r}`.toUpperCase();
}

function formatAssTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\r?\n/g, '\\N');
}

export function buildSrtContent(lyrics: LyricLine[]): string {
  return lyrics
    .map((line, i) => {
      return `${i + 1}\n${formatSrtTime(line.startTime)} --> ${formatSrtTime(line.endTime)}\n${line.text.trim()}\n`;
    })
    .join('\n');
}

export function buildAssContent(
  lyrics: LyricLine[],
  settings: SubtitleSettings,
  width: number,
  height: number
): string {
  const scaleFactor = Math.min(width, height) / 1080;
  const fontSize = Math.max(20, Math.round(settings.fontSize * Math.max(0.72, scaleFactor)));
  const marginV = Math.round(height * (settings.position === 'bottom' ? 0.08 : settings.position === 'top' ? 0.09 : 0.04));
  const alignment = settings.position === 'top' ? 8 : settings.position === 'center' ? 5 : 2;
  const outline = Math.max(2, Math.round(3.2 * Math.max(0.7, scaleFactor)));
  const shadow = Math.max(1, Math.round(2 * Math.max(0.7, scaleFactor)));

  // For true ASS karaoke sweep (\kf): PrimaryColour = sung highlight, SecondaryColour = unsung base
  const primaryColor = settings.karaokeMode
    ? hexToAssColor(settings.karaokeColor, '00')
    : hexToAssColor(settings.primaryColor, '00');
  const secondaryColor = settings.karaokeMode
    ? hexToAssColor(settings.primaryColor, '00')
    : hexToAssColor(settings.karaokeColor, '00');
  const outlineColor = hexToAssColor(settings.outlineColor, '15');
  const backColor = '&H80000000';

  const nextColor = hexToAssColor('#D6D3E0', '55');
  const nextFontSize = Math.max(16, Math.round(fontSize * 0.72));

  const header = `[Script Info]
Title: PITA MV STUDIO Subtitles
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: ${width}
PlayResY: ${height}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,${settings.font},${fontSize},${primaryColor},${secondaryColor},${outlineColor},${backColor},-1,0,0,0,100,100,0,0,1,${outline},${shadow},${alignment},${Math.round(width * 0.06)},${Math.round(width * 0.06)},${marginV},1
Style: Upcoming,${settings.font},${nextFontSize},${nextColor},${nextColor},${outlineColor},${backColor},0,0,0,0,100,100,0,0,1,${Math.max(1, outline - 1)},1,${alignment},${Math.round(width * 0.06)},${Math.round(width * 0.06)},${Math.max(8, marginV - Math.round(fontSize * 0.95))},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const sorted = [...lyrics].filter((l) => l.text.trim() && l.endTime > l.startTime).sort((a, b) => a.startTime - b.startTime);
  const events: string[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const line = sorted[i];
    const startStr = formatAssTime(line.startTime);
    const endStr = formatAssTime(line.endTime);
    const durCs = Math.max(20, Math.round((line.endTime - line.startTime) * 100));

    let formattedText = '';
    if (settings.karaokeMode || settings.effect === 'karaoke') {
      const words = line.text.trim().split(/\s+/);
      const totalChars = Math.max(1, words.reduce((acc, w) => acc + w.length, 0));
      let remainingCs = durCs;
      const parts = words.map((w, idx) => {
        const isLast = idx === words.length - 1;
        const wCs = isLast ? Math.max(5, remainingCs) : Math.max(5, Math.round((w.length / totalChars) * durCs));
        remainingCs -= wCs;
        return `{\\kf${wCs}}${escapeAssText(w)}`;
      });
      formattedText = `{\\fad(160,160)}${parts.join(' ')}`;
    } else if (settings.effect === 'pop') {
      formattedText = `{\\fad(120,160)\\t(0,180,\\fscx106\\fscy106)\\t(180,340,\\fscx100\\fscy100)}${escapeAssText(line.text.trim())}`;
    } else {
      formattedText = `{\\fad(260,240)}${escapeAssText(line.text.trim())}`;
    }

    events.push(`Dialogue: 1,${startStr},${endStr},Main,,0,0,0,,${formattedText}`);

    // Upcoming preview line in Karaoke mode
    if (settings.karaokeMode && settings.showUpcomingLine && i + 1 < sorted.length && settings.position === 'bottom') {
      const next = sorted[i + 1];
      if (next.startTime - line.endTime < 6) {
        const upStart = formatAssTime(line.startTime);
        const upEnd = formatAssTime(line.endTime);
        events.push(
          `Dialogue: 0,${upStart},${upEnd},Upcoming,,0,0,${Math.max(8, Math.round(marginV * 0.25))},,{\\fad(200,200)}${escapeAssText(next.text.trim())}`
        );
      }
    }
  }

  return header + events.join('\n') + '\n';
}

function getColorGradeFilter(grade: ColorGradeType, vignette: boolean): string {
  const parts: string[] = [];
  switch (grade) {
    case 'cinematic_warm':
      parts.push('eq=contrast=1.08:saturation=1.12:brightness=-0.01', 'colorbalance=rs=0.05:gs=0.01:bs=-0.04:rh=0.04:bh=-0.03');
      break;
    case 'moody_purple':
      parts.push('eq=contrast=1.12:saturation=1.12:brightness=-0.04', 'colorbalance=rs=0.04:gs=-0.05:bs=0.08:rm=0.03:bm=0.06');
      break;
    case 'melancholy_blue':
      parts.push('eq=contrast=1.08:saturation=0.84:brightness=-0.04', 'colorbalance=rs=-0.05:gs=-0.01:bs=0.09:bh=0.05');
      break;
    case 'golden_hour':
      parts.push('eq=contrast=1.06:saturation=1.22:brightness=0.02', 'colorbalance=rs=0.08:gs=0.03:bs=-0.06:rh=0.06:gh=0.02');
      break;
    case 'noir':
      parts.push('hue=s=0.08', 'eq=contrast=1.22:brightness=-0.02');
      break;
    case 'vivid_pop':
      parts.push('eq=contrast=1.14:saturation=1.32:brightness=0.01');
      break;
    default:
      break;
  }
  if (vignette) {
    parts.push('vignette=PI/4.5');
  }
  return parts.join(',');
}

function getMotionFilter(motion: MotionType, durationSec: number, fps: number, width: number, height: number): string {
  const totalFrames = Math.max(2, Math.round(durationSec * fps));
  // Render zoompan on slightly upscaled canvas to eliminate integer-pixel stepping jitter
  const upW = width >= 3000 ? width : Math.round(width * 1.18);
  const upH = height >= 3000 ? height : Math.round(height * 1.18);
  const evenUpW = upW % 2 === 0 ? upW : upW + 1;
  const evenUpH = upH % 2 === 0 ? upH : upH + 1;

  let zExpr = `1+0.12*on/${totalFrames}`;
  let xExpr = `iw/2-(iw/zoom/2)`;
  let yExpr = `ih/2-(ih/zoom/2)`;

  switch (motion) {
    case 'zoom_in':
      zExpr = `min(1+0.13*on/${totalFrames},1.15)`;
      break;
    case 'zoom_out':
      zExpr = `max(1.15-0.14*on/${totalFrames},1.0)`;
      break;
    case 'pan_left':
      zExpr = '1.12';
      xExpr = `(iw-iw/zoom)*(1-on/${totalFrames})`;
      break;
    case 'pan_right':
      zExpr = '1.12';
      xExpr = `(iw-iw/zoom)*(on/${totalFrames})`;
      break;
    case 'tilt_up':
      zExpr = '1.12';
      yExpr = `(ih-ih/zoom)*(1-on/${totalFrames})`;
      break;
    case 'ken_burns_dramatic':
      zExpr = `min(1.02+0.18*on/${totalFrames},1.22)`;
      xExpr = `(iw-iw/zoom)*(0.3+0.4*on/${totalFrames})`;
      yExpr = `(ih-ih/zoom)*(0.6-0.3*on/${totalFrames})`;
      break;
  }

  return `scale=${evenUpW}:${evenUpH}:force_original_aspect_ratio=increase,crop=${evenUpW}:${evenUpH},zoompan=z='${zExpr}':x='${xExpr}':y='${yExpr}':d=${totalFrames}:s=${width}x${height}:fps=${fps}`;
}

function escapeFilterPath(filePath: string): string {
  // Escape characters special to ffmpeg filtergraph option values
  return filePath.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

export interface RenderParams {
  projectDir: string;
  audioPath: string;
  audioDuration: number;
  songTitle: string;
  artistName: string;
  scenes: Array<SceneItem & { localImagePath: string }>;
  lyrics: LyricLine[];
  subtitleSettings: SubtitleSettings;
  overlaySettings: OverlaySettings;
  options: ExportOptions;
  outputPath: string;
  onProgress: (info: { progress: number; stageLabel: string; etaSeconds: number | null }) => void;
  onProcess?: (proc: ReturnType<typeof spawn>) => void;
  isCancelled: () => boolean;
}

export async function renderMusicVideo(params: RenderParams): Promise<{ fileSizeBytes: number; verifiedDuration: number }> {
  const { width, height } = getDimensions(params.options.resolution, params.options.aspectRatio);
  const fps = params.options.fps || 24;
  const totalDuration = Math.max(1, params.audioDuration);
  const startedAt = Date.now();
  const workDir = path.join(params.projectDir, `render-${Date.now().toString(36)}`);
  await fs.promises.mkdir(workDir, { recursive: true });

  const sceneClips: string[] = [];

  try {
    // 1. Normalize scene durations so sum strictly covers total audio duration (accounting for xfade overlap)
    const rawScenes = params.scenes.filter((s) => fs.existsSync(s.localImagePath));
    if (rawScenes.length === 0) {
      throw new Error('Không tìm thấy hình ảnh cảnh quay hợp lệ để dựng video.');
    }

    const totalRaw = rawScenes.reduce((sum, s) => sum + Math.max(1, s.duration), 0);
    const scaleTime = totalDuration / Math.max(0.1, totalRaw);
    const xfadeDur = rawScenes.length > 1 ? Math.min(0.65, Math.max(0.3, ...rawScenes.map(() => 0.55))) : 0;

    // Each clip needs extra overlap tail (except last) so xfade preserves exact total audio duration
    const clipDurations = rawScenes.map((s, idx) => {
      const baseDur = Math.max(1.2, s.duration * scaleTime);
      return idx < rawScenes.length - 1 ? baseDur + xfadeDur : baseDur + 0.25;
    });

    const isQuickPhone = params.options.quality === 'quick_phone';
    const isMobileFast = params.options.quality === 'mobile_fast' || isQuickPhone;
    const isHigh = params.options.quality === 'high';
    const renderFps = isQuickPhone ? 20 : fps;

    // For quick_phone: skip slow two-pass intermediate MP4 encoding completely!
    // Feed looped images straight into ONE single FFmpeg pass (3x-5x faster & smaller file).
    if (!isQuickPhone) {
      const crfScene = isHigh ? '18' : isMobileFast ? '24' : '21';
      const scenePreset =
        params.options.resolution === '4k'
          ? 'ultrafast'
          : isMobileFast
            ? 'superfast'
            : 'veryfast';

      // 2. Render scene clips in parallel batches of 2 for noticeably faster multi-scene exports
      let completedScenes = 0;
      const batchSize = 2;
      for (let start = 0; start < rawScenes.length; start += batchSize) {
        if (params.isCancelled()) {
          throw new Error('Đã hủy quá trình xuất video.');
        }
        const batch = rawScenes.slice(start, start + batchSize);
        const batchPaths = await Promise.all(
          batch.map(async (scene, offset) => {
            const i = start + offset;
            const clipDur = clipDurations[i];
            const clipPath = path.join(workDir, `scene_${String(i).padStart(3, '0')}.mp4`);
            const motionFilter = getMotionFilter(scene.motion, clipDur, fps, width, height);
            const gradeFilter = getColorGradeFilter(scene.colorGrade, params.overlaySettings.vignette);
            const vf = gradeFilter
              ? `${motionFilter},${gradeFilter},format=yuv420p`
              : `${motionFilter},format=yuv420p`;

            await runCommand('ffmpeg', [
              '-y',
              '-threads',
              '0',
              '-loop',
              '1',
              '-i',
              scene.localImagePath,
              '-t',
              clipDur.toFixed(3),
              '-vf',
              vf,
              '-r',
              String(fps),
              '-c:v',
              'libx264',
              '-preset',
              scenePreset,
              '-crf',
              crfScene,
              '-pix_fmt',
              'yuv420p',
              '-an',
              clipPath,
            ]);
            completedScenes += 1;
            params.onProgress({
              progress: Math.round((completedScenes / rawScenes.length) * 58),
              stageLabel: `Đã dựng ${completedScenes}/${rawScenes.length} cảnh quay...`,
              etaSeconds: null,
            });
            return clipPath;
          })
        );
        sceneClips.push(...batchPaths);
      }

      if (params.isCancelled()) {
        throw new Error('Đã hủy quá trình xuất video.');
      }
    }

    // 3. Prepare subtitle ASS file & overlay text files (UTF-8 safe via textfile=)
    const assPath = path.join(workDir, 'subtitles.ass');
    const hasSubtitles = params.subtitleSettings.enabled && params.lyrics.length > 0;
    if (hasSubtitles) {
      const assContent = buildAssContent(params.lyrics, params.subtitleSettings, width, height);
      await fs.promises.writeFile(assPath, assContent, 'utf-8');
    }

    const brandTextPath = path.join(workDir, 'brand.txt');
    const titleTextPath = path.join(workDir, 'title.txt');
    const artistTextPath = path.join(workDir, 'artist.txt');
    const shouldShowNotes = Boolean(params.overlaySettings.showMusicNotes);
    const shouldShowParticles = Boolean(params.overlaySettings.showMusicParticles);
    await fs.promises.writeFile(
      brandTextPath,
      shouldShowNotes ? '♪ PITA CHILL' : 'PITA CHILL',
      'utf-8'
    );
    await fs.promises.writeFile(titleTextPath, (params.songTitle || 'PITA MV STUDIO').trim(), 'utf-8');
    await fs.promises.writeFile(artistTextPath, (params.artistName || '').trim(), 'utf-8');

    const noteGlyphs = ['♪', '♫', '♬', '♩', '♪', '♫'];
    const noteFiles: string[] = [];
    if (shouldShowNotes) {
      for (let n = 0; n < noteGlyphs.length; n++) {
        const nf = path.join(workDir, `note_${n}.txt`);
        await fs.promises.writeFile(nf, noteGlyphs[n], 'utf-8');
        noteFiles.push(nf);
      }
    }

    const sparkGlyphs = ['✦', '•', '·', '✦', '•', '·', '✦', '•'];
    const sparkFiles: string[] = [];
    if (shouldShowParticles) {
      for (let n = 0; n < sparkGlyphs.length; n++) {
        const sf = path.join(workDir, `spark_${n}.txt`);
        await fs.promises.writeFile(sf, sparkGlyphs[n], 'utf-8');
        sparkFiles.push(sf);
      }
    }

    // 4. Composite all scene clips + transitions + overlays + subtitles + audio
    params.onProgress({
      progress: isQuickPhone ? 8 : 60,
      stageLabel: isQuickPhone
        ? 'Đang xuất siêu nhanh 1 bước cho điện thoại...'
        : 'Đang ghép chuyển cảnh, phụ đề & âm thanh chất lượng cao...',
      etaSeconds: null,
    });

    const args: string[] = ['-y'];
    const filterParts: string[] = [];
    let audioInputIndex = 0;

    if (isQuickPhone) {
      // Single-pass input: decode, scale, crop & grade each image ONCE, then loop frames in memory (much faster!)
      for (let i = 0; i < rawScenes.length; i++) {
        args.push('-i', rawScenes[i].localImagePath);
      }
      audioInputIndex = rawScenes.length;
      args.push('-i', params.audioPath);

      for (let i = 0; i < rawScenes.length; i++) {
        const frameCount = Math.max(2, Math.ceil(clipDurations[i] * renderFps));
        const gradeFilter = getColorGradeFilter(rawScenes[i].colorGrade, params.overlaySettings.vignette);
        const prep = gradeFilter
          ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},${gradeFilter},setsar=1,format=yuv420p`
          : `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,format=yuv420p`;
        filterParts.push(
          `[${i}:v]${prep},loop=loop=${frameCount - 1}:size=1:start=0,setpts=N/${renderFps}/TB,fps=${renderFps}[qv${i}]`
        );
      }
    } else {
      for (const clip of sceneClips) {
        args.push('-i', clip);
      }
      audioInputIndex = sceneClips.length;
      args.push('-i', params.audioPath);
    }

    let currentVideoLabel = '';
    const inputCount = isQuickPhone ? rawScenes.length : sceneClips.length;
    const labelFor = (i: number) => (isQuickPhone ? `[qv${i}]` : `[${i}:v]`);

    if (inputCount === 1) {
      currentVideoLabel = labelFor(0);
    } else {
      let prev = labelFor(0);
      let runningOffset = 0;
      for (let i = 1; i < inputCount; i++) {
        runningOffset += clipDurations[i - 1] - xfadeDur;
        const transition = isQuickPhone ? 'fade' : rawScenes[i]?.transition || 'fade';
        const outLabel = `[vx${i}]`;
        filterParts.push(
          `${prev}${labelFor(i)}xfade=transition=${transition}:duration=${xfadeDur.toFixed(3)}:offset=${Math.max(0.05, runningOffset).toFixed(3)}${outLabel}`
        );
        prev = outLabel;
      }
      currentVideoLabel = prev;
    }

    const postFilters: string[] = [];

    // Mood-synced audio visualizer & ambient light glow
    const shouldShowWave = Boolean(params.overlaySettings.showWaveformBar);
    const shouldShowGlow = Boolean(params.overlaySettings.beatLightGlow);
    const primaryGrade = rawScenes[0]?.colorGrade;
    const palette = resolveWaveformPalette(params.overlaySettings.waveformMood || 'auto', primaryGrade);
    const waveAlpha = Math.max(0.25, Math.min(1, params.overlaySettings.waveformOpacity ?? 0.85));
    const waveStyle = params.overlaySettings.waveformStyle || 'bars_chill';
    const wavePos = params.overlaySettings.waveformPosition || 'bottom';

    // PITA CHILL brand watermark overlay
    if (params.overlaySettings.showPitaChillLogo) {
      const bSize = Math.max(18, Math.round(Math.min(width, height) * 0.026));
      const pad = Math.round(Math.min(width, height) * 0.036);
      let xPos = `w-tw-${pad}`;
      let yPos = `${pad}`;
      if (params.overlaySettings.logoPosition === 'top-left') {
        xPos = `${pad}`;
        yPos = `${pad}`;
      } else if (params.overlaySettings.logoPosition === 'bottom-right') {
        xPos = `w-tw-${pad}`;
        yPos = `h-th-${pad}`;
      }
      postFilters.push(
        `drawtext=fontfile='${shouldShowNotes ? FONT_FILE_MUSIC : FONT_FILE_BOLD}':textfile='${escapeFilterPath(brandTextPath)}':fontsize=${bSize}:fontcolor=#E5C07B@0.92:box=1:boxcolor=#0B0A10@0.58:boxborderw=${Math.round(bSize * 0.42)}:x=${xPos}:y=${yPos}`
      );
    }

    // Floating musical notes rising softly around left/right frame edges
    if (shouldShowNotes && noteFiles.length > 0) {
      const baseNoteSize = Math.max(22, Math.round(Math.min(width, height) * 0.044));
      const lanes = [
        { xPct: 0.08, speed: 0.095, phase: 0.0, sizeMult: 1.0, secondary: false },
        { xPct: 0.90, speed: 0.115, phase: 0.3, sizeMult: 1.15, secondary: true },
        { xPct: 0.16, speed: 0.08, phase: 0.55, sizeMult: 0.85, secondary: true },
        { xPct: 0.82, speed: 0.10, phase: 0.72, sizeMult: 0.95, secondary: false },
        { xPct: 0.11, speed: 0.13, phase: 0.18, sizeMult: 1.05, secondary: false },
        { xPct: 0.87, speed: 0.085, phase: 0.86, sizeMult: 0.9, secondary: true },
      ];
      for (let i = 0; i < noteFiles.length; i++) {
        const lane = lanes[i];
        const nf = escapeFilterPath(noteFiles[i]);
        const nSize = Math.round(baseNoteSize * lane.sizeMult);
        const colorHex = lane.secondary ? palette.secondary : palette.primary;
        const swayPx = Math.round(width * 0.014);
        const xExpr = `w*${lane.xPct.toFixed(2)}+${swayPx}*sin(1.8*t+${(i * 1.4).toFixed(2)})`;
        const yExpr = `h*(1.08-mod(t*${lane.speed.toFixed(3)}+${lane.phase.toFixed(2)}\\,1.18))`;
        const alphaNote = (0.58 * waveAlpha).toFixed(2);
        postFilters.push(
          `drawtext=fontfile='${FONT_FILE_MUSIC}':textfile='${nf}':fontsize=${nSize}:fontcolor=${colorHex}@${alphaNote}:shadowcolor=#000000@0.6:shadowx=1:shadowy=2:x='${xExpr}':y='${yExpr}'`
        );
      }
    }

    // Floating glowing bokeh/sparkle particles rising softly with the music
    if (shouldShowParticles && sparkFiles.length > 0) {
      const baseSparkSize = Math.max(14, Math.round(Math.min(width, height) * 0.028));
      const sparkLanes = [
        { xPct: 0.06, speed: 0.075, phase: 0.12, sizeMult: 1.0, secondary: false },
        { xPct: 0.19, speed: 0.11, phase: 0.44, sizeMult: 0.85, secondary: true },
        { xPct: 0.28, speed: 0.065, phase: 0.78, sizeMult: 0.72, secondary: false },
        { xPct: 0.73, speed: 0.088, phase: 0.28, sizeMult: 0.9, secondary: true },
        { xPct: 0.84, speed: 0.12, phase: 0.62, sizeMult: 1.1, secondary: false },
        { xPct: 0.94, speed: 0.07, phase: 0.9, sizeMult: 0.8, secondary: true },
        { xPct: 0.13, speed: 0.095, phase: 0.56, sizeMult: 1.15, secondary: true },
        { xPct: 0.89, speed: 0.105, phase: 0.05, sizeMult: 0.95, secondary: false },
      ];
      for (let i = 0; i < sparkFiles.length; i++) {
        const lane = sparkLanes[i];
        const sf = escapeFilterPath(sparkFiles[i]);
        const sSize = Math.round(baseSparkSize * lane.sizeMult);
        const colorHex = lane.secondary ? palette.secondary : palette.primary;
        const swayPx = Math.round(width * 0.018);
        const xExpr = `w*${lane.xPct.toFixed(2)}+${swayPx}*sin(1.4*t+${(i * 1.1).toFixed(2)})`;
        const yExpr = `h*(1.05-mod(t*${lane.speed.toFixed(3)}+${lane.phase.toFixed(2)}\\,1.12))`;
        const alphaSpark = (0.52 * waveAlpha).toFixed(2);
        postFilters.push(
          `drawtext=fontfile='${FONT_FILE_MUSIC}':textfile='${sf}':fontsize=${sSize}:fontcolor=${colorHex}@${alphaSpark}:x='${xExpr}':y='${yExpr}'`
        );
      }
    }

    // Intro Title & Artist Card (smooth fade in/out)
    if (params.overlaySettings.showTitleCard && params.songTitle.trim()) {
      const cardDur = Math.max(2.5, Math.min(8, params.overlaySettings.titleCardDuration || 5));
      const tSize = Math.max(28, Math.round(Math.min(width, height) * 0.052));
      const aSize = Math.max(18, Math.round(tSize * 0.56));
      const alphaExpr = `if(lt(t\\,0.7)\\,t/0.7\\,if(lt(t\\,${(cardDur - 0.8).toFixed(2)})\\,1\\,if(lt(t\\,${cardDur.toFixed(2)})\\,(${cardDur.toFixed(2)}-t)/0.8\\,0)))`;
      const hasArtist = params.artistName.trim().length > 0;
      const titleY = hasArtist ? `h*0.44-th/2` : `h*0.48-th/2`;
      postFilters.push(
        `drawtext=fontfile='${FONT_FILE_BOLD}':textfile='${escapeFilterPath(titleTextPath)}':fontsize=${tSize}:fontcolor=#F4F2F8:shadowcolor=#000000@0.75:shadowx=2:shadowy=3:alpha='${alphaExpr}':x=(w-tw)/2:y=${titleY}`
      );
      if (hasArtist) {
        postFilters.push(
          `drawtext=fontfile='${FONT_FILE_REGULAR}':textfile='${escapeFilterPath(artistTextPath)}':fontsize=${aSize}:fontcolor=#E5C07B:shadowcolor=#000000@0.75:shadowx=2:shadowy=2:alpha='${alphaExpr}':x=(w-tw)/2:y=h*0.44+${Math.round(tSize * 0.72)}`
        );
      }
    }

    // Optional soft mood light breathing glow / rhythmic beat flash
    if (shouldShowGlow) {
      postFilters.push(`eq=brightness='0.015*sin(2*PI*t/2.4)'`);
    }
    if (params.overlaySettings.showBeatFlash) {
      postFilters.push(`eq=brightness='0.032*pow(max(0\\,sin(PI*t/0.55))\\,6)'`);
    }

    // Burned-in ASS subtitles / Karaoke sweep (placed cleanly above/with wave)
    if (hasSubtitles) {
      postFilters.push(`ass='${escapeFilterPath(assPath)}'`);
    }

    if (shouldShowWave) {
      const isRadial = waveStyle === 'pulse_glow' || waveStyle === 'vinyl_orbit';
      const waveW = Math.max(320, Math.round(width * (isRadial ? 0.42 : 0.66)));
      const waveH = Math.max(48, Math.round(height * (isRadial ? 0.16 : 0.12)));
      // Keep even dimensions
      const evenWaveW = waveW % 2 === 0 ? waveW : waveW + 1;
      const evenWaveH = waveH % 2 === 0 ? waveH : waveH + 1;

      // Avoid colliding with bottom subtitles/karaoke
      const reserveSubBottom =
        hasSubtitles && params.subtitleSettings.position === 'bottom'
          ? Math.round(height * (params.subtitleSettings.karaokeMode ? 0.18 : 0.15))
          : Math.round(height * 0.045);

      const overlayY =
        wavePos === 'top'
          ? `${Math.round(height * 0.08)}`
          : wavePos === 'center'
            ? `(H-h)/2`
            : `H-h-${reserveSubBottom}`;

      const c1 = palette.primary;
      const c2 = palette.secondary;
      const winSize = isQuickPhone ? 1024 : 2048;

      const baseChain = postFilters.length > 0 ? `${currentVideoLabel}${postFilters.join(',')}[vpre]` : `${currentVideoLabel}null[vpre]`;
      filterParts.push(baseChain);

      if (waveStyle === 'dual_horizon') {
        const lineH = Math.max(36, Math.round(height * 0.075));
        const evenLineH = lineH % 2 === 0 ? lineH : lineH + 1;
        filterParts.push(`[${audioInputIndex}:a]asplit=2[wa1][wa2]`);
        filterParts.push(`[wa1]showwaves=s=${evenWaveW}x${evenLineH}:mode=line:rate=${renderFps}:scale=sqrt:colors=${c1}|${c2},format=rgba,colorkey=0x000000:0.08:0.24,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwtop]`);
        filterParts.push(`[wa2]showwaves=s=${evenWaveW}x${evenLineH}:mode=line:rate=${renderFps}:scale=sqrt:colors=${c2}|${c1},format=rgba,colorkey=0x000000:0.08:0.24,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwbot]`);
        filterParts.push(`[vpre][vwtop]overlay=(W-w)/2:${Math.round(height * 0.06)}:format=auto[vmid]`);
        filterParts.push(`[vmid][vwbot]overlay=(W-w)/2:H-h-${reserveSubBottom}:format=auto[vout]`);
      } else {
        let waveFilter = '';
        if (waveStyle === 'bars_chill') {
          waveFilter = `[${audioInputIndex}:a]showfreqs=s=${evenWaveW}x${evenWaveH}:mode=bar:ascale=log:fscale=log:win_size=${winSize}:colors=${c1}|${c2},format=rgba,colorkey=0x000000:0.12:0.25,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwave]`;
        } else if (waveStyle === 'neon_spectrum') {
          waveFilter = `[${audioInputIndex}:a]showfreqs=s=${evenWaveW}x${Math.round(evenWaveH * 1.15)}:mode=bar:ascale=cbrt:fscale=log:win_size=${winSize}:colors=${c1}|${c2}|#F4F2F8,format=rgba,colorkey=0x000000:0.12:0.28,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwave]`;
        } else if (waveStyle === 'star_equalizer') {
          waveFilter = `[${audioInputIndex}:a]showfreqs=s=${evenWaveW}x${evenWaveH}:mode=bar:cmode=combined:ascale=sqrt:fscale=log:win_size=${winSize}:colors=${c2}|${c1},format=rgba,colorkey=0x000000:0.10:0.26,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwave]`;
        } else if (waveStyle === 'vinyl_orbit') {
          const sq = Math.max(160, Math.round(Math.min(width, height) * 0.34));
          const evenSq = sq % 2 === 0 ? sq : sq + 1;
          waveFilter = `[${audioInputIndex}:a]avectorscope=s=${evenSq}x${evenSq}:mode=polar:draw=line:rate=${renderFps}:rc=195:gc=155:bc=255:rf=24:gf=16:bf=32,format=rgba,colorkey=0x000000:0.08:0.24,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwave]`;
        } else if (waveStyle === 'silk_line') {
          waveFilter = `[${audioInputIndex}:a]showwaves=s=${evenWaveW}x${evenWaveH}:mode=line:rate=${renderFps}:scale=sqrt:colors=${c1}|${c2},format=rgba,colorkey=0x000000:0.08:0.22,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwave]`;
        } else if (waveStyle === 'pulse_glow') {
          waveFilter = `[${audioInputIndex}:a]showwaves=s=${evenWaveW}x${evenWaveH}:mode=p2p:rate=${renderFps}:scale=sqrt:colors=${c1}|${c2},format=rgba,colorkey=0x000000:0.1:0.28,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwave]`;
        } else {
          // mirror_wave: lush centered envelope wave
          waveFilter = `[${audioInputIndex}:a]showwaves=s=${evenWaveW}x${evenWaveH}:mode=cline:rate=${renderFps}:scale=sqrt:colors=${c1}|${c2},format=rgba,colorkey=0x000000:0.08:0.25,colorchannelmixer=aa=${waveAlpha.toFixed(2)}[vwave]`;
        }
        const finalOverlayY = waveStyle === 'vinyl_orbit' ? `(H-h)/2` : overlayY;
        filterParts.push(waveFilter);
        filterParts.push(`[vpre][vwave]overlay=(W-w)/2:${finalOverlayY}:format=auto[vout]`);
      }
    } else if (postFilters.length > 0) {
      filterParts.push(`${currentVideoLabel}${postFilters.join(',')}[vout]`);
    } else {
      filterParts.push(`${currentVideoLabel}null[vout]`);
    }

    const finalCrf = isHigh ? '18' : isQuickPhone ? '28' : isMobileFast ? '24' : '21';
    const finalPreset = isQuickPhone
      ? 'ultrafast'
      : params.options.resolution === '4k'
        ? 'veryfast'
        : isMobileFast
          ? 'superfast'
          : 'veryfast';
    // Universal hardware-decoded H.264 profile/level for all iPhone, iPad, Android, Windows & Mac devices
    const h264Profile = isQuickPhone ? 'main' : 'high';
    const h264Level = isQuickPhone ? '4.0' : params.options.resolution === '4k' ? '5.1' : '4.1';
    const audioBitrate = isHigh ? '256k' : isQuickPhone ? '128k' : isMobileFast ? '160k' : '192k';
    const audioSampleRate = isHigh ? '48000' : '44100';

    args.push(
      '-threads',
      '0',
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[vout]',
      '-map',
      `${audioInputIndex}:a`,
      '-t',
      totalDuration.toFixed(3),
      '-c:v',
      'libx264',
      '-profile:v',
      h264Profile,
      '-level',
      h264Level,
      '-g',
      String(renderFps * 2),
      '-preset',
      finalPreset,
      '-crf',
      finalCrf,
      ...(isQuickPhone ? ['-maxrate', '750k', '-bufsize', '1500k'] : []),
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-c:a',
      'aac',
      '-b:a',
      audioBitrate,
      '-ar',
      audioSampleRate,
      '-ac',
      '2',
      '-progress',
      'pipe:1',
      '-nostats',
      params.outputPath
    );

    await new Promise<void>((resolve, reject) => {
      const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      if (params.onProcess) {
        params.onProcess(proc);
      }

      let stderrTail = '';
      let buffer = '';

      proc.stdout.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const [k, v] = line.trim().split('=');
          if (k === 'out_time_us' || k === 'out_time_ms') {
            const micros = Number(v);
            if (Number.isFinite(micros) && micros > 0) {
              const renderedSec = micros / 1_000_000;
              const frac = Math.min(1, renderedSec / totalDuration);
              const basePct = isQuickPhone ? 8 : 60;
              const spanPct = isQuickPhone ? 89 : 37;
              const pct = Math.min(97, Math.round(basePct + frac * spanPct));
              const elapsed = (Date.now() - startedAt) / 1000;
              const eta = frac > 0.08 ? Math.max(1, Math.round(elapsed * ((1 - frac) / Math.max(0.01, frac)))) : null;
              params.onProgress({
                progress: pct,
                stageLabel: isQuickPhone
                  ? `Đang xuất siêu nhanh cho điện thoại (${Math.round(frac * 100)}%)...`
                  : `Đang xuất MP4 H.264 (${Math.round(frac * 100)}% âm thanh)...`,
                etaSeconds: eta,
              });
            }
          }
        }
      });

      proc.stderr.on('data', (chunk) => {
        stderrTail = (stderrTail + chunk.toString()).slice(-1500);
      });

      proc.on('error', (err) => reject(err));
      proc.on('close', (code) => {
        if (params.isCancelled()) {
          reject(new Error('Đã hủy quá trình xuất video.'));
        } else if (code === 0) {
          resolve();
        } else {
          reject(new Error(`Lỗi FFmpeg (mã ${code}): ${stderrTail.slice(-500)}`));
        }
      });
    });

    // 5. Strictly verify rendered MP4 file exists, non-empty, valid via ffprobe
    params.onProgress({
      progress: 98,
      stageLabel: 'Đang kiểm tra file MP4 hoàn chỉnh...',
      etaSeconds: 1,
    });

    const verified = await probeMediaInfo(params.outputPath);
    if (verified.sizeBytes < 10_000 || !verified.hasVideo || !verified.hasAudio) {
      throw new Error('File video xuất ra không hợp lệ (thiếu hình ảnh hoặc âm thanh).');
    }

    return {
      fileSizeBytes: verified.sizeBytes,
      verifiedDuration: verified.duration,
    };
  } finally {
    // Clean up intermediate scene clip directory to keep disk tidy
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

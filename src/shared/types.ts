export type MvStyleId =
  | 'auto'
  | 'sad_love'
  | 'breakup'
  | 'cinematic_acting'
  | 'lyric_story'
  | 'nature_landscape'
  | 'lonely_mood'
  | 'animation_3d'
  | 'photorealistic_cinema'
  | 'happy_love'
  | 'remix_energetic';

export type SongSectionType =
  | 'Intro'
  | 'Verse'
  | 'Pre-Chorus'
  | 'Chorus'
  | 'Bridge'
  | 'Drop'
  | 'Outro';

export type MotionType =
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_left'
  | 'pan_right'
  | 'tilt_up'
  | 'ken_burns_dramatic';

export type TransitionType =
  | 'fade'
  | 'dissolve'
  | 'fadeblack'
  | 'wipeleft'
  | 'wiperight'
  | 'slideleft'
  | 'circleopen';

export type ColorGradeType =
  | 'none'
  | 'cinematic_warm'
  | 'moody_purple'
  | 'melancholy_blue'
  | 'golden_hour'
  | 'noir'
  | 'vivid_pop';

export type AspectRatio = '16:9' | '9:16' | '1:1';
export type Resolution = '720p' | '1080p' | '4k';

export type SubtitlePosition = 'bottom' | 'center' | 'top';
export type SubtitleEffect = 'fade' | 'karaoke' | 'pop';
export type SubtitleFont = 'Noto Sans' | 'Noto Serif' | 'DejaVu Sans' | 'JetBrains Mono';

export interface SongSection {
  type: SongSectionType;
  label: string;
  startTime: number;
  endTime: number;
  energy: number; // 1-10
  mood: string;
}

export interface SongAnalysis {
  recommendedStyle: Exclude<MvStyleId, 'auto'>;
  styleReason: string;
  moodSummary: string;
  tempoBpm: number;
  energyLevel: string;
  climaxTime: number;
  colorPalette: string[];
  storyArc: string;
  sections: SongSection[];
}

export interface SceneItem {
  id: string;
  title: string;
  section: SongSectionType;
  startTime: number;
  endTime: number;
  duration: number;
  descriptionVi: string;
  imagePrompt: string;
  imageUrl: string;
  imageFilename?: string; // stored inside project folder if uploaded or AI-generated
  imageSource: 'preset' | 'ai' | 'uploaded';
  motion: MotionType;
  transition: TransitionType;
  transitionDuration: number;
  colorGrade: ColorGradeType;
  lightingNote: string;
  generating?: boolean;
  generationError?: string;
}

export interface LyricLine {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
}

export interface SubtitleSettings {
  enabled: boolean;
  karaokeMode: boolean;
  font: SubtitleFont;
  fontSize: number; // relative base size at 1080p (e.g. 48)
  primaryColor: string; // hex e.g. #FFFFFF
  karaokeColor: string; // hex e.g. #E5C07B
  outlineColor: string; // hex e.g. #0B0A10
  position: SubtitlePosition;
  effect: SubtitleEffect;
  showUpcomingLine: boolean;
}

export type WaveformStyle =
  | 'bars_chill'
  | 'mirror_wave'
  | 'silk_line'
  | 'pulse_glow'
  | 'neon_spectrum'
  | 'vinyl_orbit'
  | 'dual_horizon'
  | 'star_equalizer';
export type WaveformMood =
  | 'auto'
  | 'sad_violet'
  | 'rain_blue'
  | 'warm_gold'
  | 'sunset_rose'
  | 'remix_neon'
  | 'minimal_white';
export type WaveformPosition = 'bottom' | 'center' | 'top';

export interface OverlaySettings {
  showPitaChillLogo: boolean;
  logoPosition: 'top-right' | 'top-left' | 'bottom-right';
  showTitleCard: boolean;
  titleCardDuration: number; // seconds
  showWaveformBar: boolean;
  waveformStyle: WaveformStyle;
  waveformMood: WaveformMood;
  waveformPosition: WaveformPosition;
  waveformOpacity: number; // 0.35 - 1.0
  beatLightGlow: boolean;
  showMusicNotes: boolean;
  showMusicParticles?: boolean;
  showBeatFlash?: boolean;
  vignette: boolean;
}

export type VocalRemovalMode = 'ultra_clean' | 'standard' | 'strong' | 'keep_bass';

export type AudioEffectId =
  | 'none'
  | 'bass_boost'
  | 'reverb_hall'
  | 'slowed_reverb'
  | 'nightcore'
  | 'studio_master'
  | 'vocal_clarity'
  | 'wide_8d'
  | 'vinyl_lofi'
  | 'karaoke_echo';

export interface AudioTrackInfo {
  projectId: string;
  filename: string;
  originalName: string;
  url: string;
  duration: number;
  sizeBytes: number;
  mimeType: string;
  downloadUrl?: string;
  channels?: number;
  isMonoWarning?: boolean;
  methodNote?: string;
  vocalMode?: VocalRemovalMode;
  appliedEffect?: AudioEffectId;
}

export interface ExportOptions {
  resolution: Resolution;
  aspectRatio: AspectRatio;
  fps: 24 | 30;
  audioSource: 'original' | 'beat';
  quality: 'quick_phone' | 'mobile_fast' | 'balanced' | 'high';
}

export interface ExportJob {
  id: string;
  projectId: string;
  status: 'queued' | 'preparing' | 'rendering_scenes' | 'compositing' | 'verifying' | 'completed' | 'failed' | 'cancelled';
  progress: number; // 0-100
  stageLabel: string;
  elapsedSeconds: number;
  etaSeconds: number | null;
  resolution: Resolution;
  aspectRatio: AspectRatio;
  outputUrl?: string;
  downloadUrl?: string;
  outputFilename?: string;
  fileSizeBytes?: number;
  verifiedDuration?: number;
  error?: string;
  createdAt: number;
}

export interface ServerCapabilities {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ffmpegVersion: string;
  hasGeminiKey: boolean;
  availableFonts: string[];
  maxUploadMb: number;
  supports4k: boolean;
}

export interface CuratedBackdrop {
  id: string;
  label: string;
  moodTags: MvStyleId[];
  url: string;
  description: string;
}

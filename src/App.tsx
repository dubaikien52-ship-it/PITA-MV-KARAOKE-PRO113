import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  Wand2,
} from 'lucide-react';
import { AudioUploader } from './components/AudioUploader.tsx';
import { ExportPanel } from './components/ExportPanel.tsx';
import { GoogleDrivePanel } from './components/GoogleDrivePanel.tsx';
import { GuideModal } from './components/GuideModal.tsx';
import { LyricsKaraokeEditor } from './components/LyricsKaraokeEditor.tsx';
import { MoodVisualizerControls } from './components/MoodVisualizerControls.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PreviewMonitor } from './components/PreviewMonitor.tsx';
import { SceneEditor } from './components/SceneEditor.tsx';
import { StudioHeader, type StudioTab } from './components/StudioHeader.tsx';
import { StyleSelector } from './components/StyleSelector.tsx';
import { CURATED_BACKDROPS, MV_STYLES } from './shared/constants.ts';
import type {
  AudioEffectId,
  AudioTrackInfo,
  ExportJob,
  ExportOptions,
  LyricLine,
  MvStyleId,
  OverlaySettings,
  SceneItem,
  ServerCapabilities,
  SongAnalysis,
  SubtitleSettings,
  VocalRemovalMode,
} from './shared/types.ts';
import {
  formatFileSize,
  formatTime,
  parseLyricsFileContent,
  splitLyricsEvenly,
  stripFileExtension,
} from './utils/time.ts';
import { fetchVideoBlobChunked, triggerBlobDownload } from './utils/download.ts';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './services/googleAuth.ts';

function recalculateSceneTimeline(scenes: SceneItem[]): SceneItem[] {
  let cursor = 0;
  return scenes.map((s) => {
    const dur = Math.max(2, Math.round(s.duration * 10) / 10);
    const startTime = Math.round(cursor * 100) / 100;
    const endTime = Math.round((cursor + dur) * 100) / 100;
    cursor = endTime;
    return { ...s, startTime, endTime, duration: dur };
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('create');
  const [guideOpen, setGuideOpen] = useState(false);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);

  // Song & Audio State (keep baseSong/baseBeat so user can switch or revert DSP effects losslessly)
  const [song, setSong] = useState<AudioTrackInfo | null>(null);
  const [baseSong, setBaseSong] = useState<AudioTrackInfo | null>(null);
  const [beat, setBeat] = useState<AudioTrackInfo | null>(null);
  const [baseBeat, setBaseBeat] = useState<AudioTrackInfo | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [artistName, setArtistName] = useState('PITA CHILL');
  const [uploadingSong, setUploadingSong] = useState(false);
  const [uploadingBeat, setUploadingBeat] = useState(false);
  const [removingVocals, setRemovingVocals] = useState(false);
  const [vocalMode, setVocalMode] = useState<VocalRemovalMode>('ultra_clean');
  const [vocalError, setVocalError] = useState<string | null>(null);
  const [applyingEffect, setApplyingEffect] = useState(false);
  const [effectError, setEffectError] = useState<string | null>(null);
  const [songEffect, setSongEffect] = useState<AudioEffectId>('none');
  const [beatEffect, setBeatEffect] = useState<AudioEffectId>('none');
  const [audioSource, setAudioSource] = useState<'original' | 'beat'>('original');

  // Lyrics & Style State
  const [rawLyrics, setRawLyrics] = useState('');
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [selectedStyle, setSelectedStyle] = useState<MvStyleId>('auto');
  const [analysis, setAnalysis] = useState<SongAnalysis | null>(null);
  const [scenes, setScenes] = useState<SceneItem[]>([]);

  // Settings
  const [subtitleSettings, setSubtitleSettings] = useState<SubtitleSettings>({
    enabled: true,
    karaokeMode: false,
    font: 'Noto Sans',
    fontSize: 48,
    primaryColor: '#FFFFFF',
    karaokeColor: '#E5C07B',
    outlineColor: '#0B0A10',
    position: 'bottom',
    effect: 'fade',
    showUpcomingLine: true,
  });

  const [overlaySettings, setOverlaySettings] = useState<OverlaySettings>({
    showPitaChillLogo: true,
    logoPosition: 'top-right',
    showTitleCard: true,
    titleCardDuration: 5,
    showWaveformBar: true,
    waveformStyle: 'bars_chill',
    waveformMood: 'auto',
    waveformPosition: 'bottom',
    waveformOpacity: 0.85,
    beatLightGlow: true,
    showMusicNotes: true,
    showMusicParticles: true,
    showBeatFlash: false,
    vignette: true,
  });

  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    resolution: '720p',
    aspectRatio: '16:9',
    fps: 24,
    audioSource: 'original',
    quality: 'quick_phone',
  });

  // Playback State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  // Async Process States
  const [buildingMv, setBuildingMv] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [generatingAllImages, setGeneratingAllImages] = useState(false);
  const [aiImageNotice, setAiImageNotice] = useState<string | null>(null);
  const [syncingLyrics, setSyncingLyrics] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const [exporting, setExporting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Google Drive Auth State (strictly in-memory token)
  const [isCheckingGoogleAuth, setIsCheckingGoogleAuth] = useState(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [googleAuthNotice, setGoogleAuthNotice] = useState<string | null>(null);

  const pollTimerRef = useRef<number | null>(null);

  // Check real server capabilities on mount
  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: ServerCapabilities) => setCapabilities(data))
      .catch(() => {});
  }, []);

  // Initialize Firebase Google Drive auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setGoogleUser(signedInUser);
        setGoogleToken(accessToken);
        setIsCheckingGoogleAuth(false);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
        setIsCheckingGoogleAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = useCallback(async (): Promise<string | null> => {
    setIsGoogleSigningIn(true);
    setGoogleAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setGoogleToken(result.accessToken);
        return result.accessToken;
      }
      return null;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Không thể đăng nhập Google. Vui lòng cho phép cửa sổ bật lên (pop-up) và thử lại.';
      setGoogleAuthNotice(message);
      return null;
    } finally {
      setIsGoogleSigningIn(false);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    await logoutGoogle();
    setGoogleUser(null);
    setGoogleToken(null);
    setGoogleAuthNotice(null);
  }, []);

  const handleGoogleAuthExpired = useCallback(() => {
    clearAccessToken();
    setGoogleToken(null);
    setGoogleAuthNotice('Phiên kết nối Google Drive đã hết hạn. Vui lòng đăng nhập lại.');
  }, []);

  // Synchronized audio playback loop (60fps RAF for smooth Karaoke sweep)
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      if (audioRef.current && !audioRef.current.paused) {
        setCurrentTime(audioRef.current.currentTime);
        rafId = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

  const activeAudioUrl =
    audioSource === 'beat' && beat ? beat.url : song?.url ?? '';
  const activeDuration =
    audioSource === 'beat' && beat ? beat.duration : song?.duration ?? 0;

  // Keep audio src synced without jarring jumps
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = muted;
  }, [muted]);

  const handleTogglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el || !activeAudioUrl) return;
    if (el.paused) {
      el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [activeAudioUrl]);

  const handleSeek = useCallback((time: number) => {
    const el = audioRef.current;
    const clamped = Math.max(0, Math.min(activeDuration || time, time));
    setCurrentTime(clamped);
    if (el) {
      el.currentTime = clamped;
    }
  }, [activeDuration]);

  const handleRestart = useCallback(() => {
    handleSeek(0);
    const el = audioRef.current;
    if (el && activeAudioUrl) {
      el.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  }, [handleSeek, activeAudioUrl]);

  // Shared smart audio uploader: single multipart for <=12MB, 4MB chunks for >12MB (bypasses Cloud Run 32MB limit)
  const uploadAudioFileSmart = async (
    file: File,
    kind: 'original' | 'beat',
    existingProjectId?: string
  ): Promise<AudioTrackInfo> => {
    const MAX_MB = 50;
    if (file.size === 0) {
      throw new Error('File nhạc bị trống (0 KB). Vui lòng chọn lại file khác.');
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      throw new Error(`File nhạc vượt quá ${MAX_MB}MB (${formatFileSize(file.size)}). Hãy nén sang MP3/M4A rồi tải lại.`);
    }

    const parseJsonSafe = async (res: Response): Promise<Record<string, unknown>> => {
      const text = await res.text();
      if (!text) return {};
      try {
        return JSON.parse(text) as Record<string, unknown>;
      } catch {
        if (res.status === 413) {
          throw new Error('File nhạc quá lớn vượt giới hạn truyền tải. Hãy dùng file nhỏ hơn hoặc chuyển sang MP3.');
        }
        throw new Error(`Máy chủ phản hồi không hợp lệ (mã lỗi ${res.status}). Vui lòng thử lại.`);
      }
    };

    const CHUNK_THRESHOLD = 12 * 1024 * 1024;
    if (file.size <= CHUNK_THRESHOLD) {
      const formData = new FormData();
      formData.append('kind', kind);
      if (existingProjectId) {
        formData.append('projectId', existingProjectId);
      }
      formData.append('audio', file);

      const res = await fetch('/api/upload/audio', {
        method: 'POST',
        body: formData,
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(String(data.error || `Không thể tải file nhạc (mã lỗi ${res.status}).`));
      }
      return data as unknown as AudioTrackInfo;
    }

    // Large file: upload sequentially in 4MB binary chunks
    const CHUNK_SIZE = 4 * 1024 * 1024;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    const uploadId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    let resolvedProjectId = existingProjectId || '';

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(file.size, start + CHUNK_SIZE);
      const slice = file.slice(start, end);
      const res = await fetch('/api/upload/audio-chunk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-project-id': resolvedProjectId,
          'x-upload-id': uploadId,
          'x-chunk-index': String(i),
          'x-total-chunks': String(totalChunks),
          'x-audio-kind': kind,
          'x-file-name': encodeURIComponent(file.name || 'song.mp3'),
          'x-file-type': file.type || 'audio/mpeg',
        },
        body: slice,
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(String(data.error || `Lỗi tải gói ${i + 1}/${totalChunks}.`));
      }
      if (typeof data.projectId === 'string') {
        resolvedProjectId = data.projectId;
      }
      if (i === totalChunks - 1) {
        return data as unknown as AudioTrackInfo;
      }
    }

    throw new Error('Không thể hoàn tất tải file nhạc.');
  };

  // Upload Original Song
  const handleUploadSong = async (file: File) => {
    setUploadError(null);
    setBuildError(null);
    setUploadingSong(true);
    try {
      const data = await uploadAudioFileSmart(file, 'original', song?.projectId);
      setSong(data);
      setBaseSong(data);
      setBeat(null);
      setBaseBeat(null);
      setSongEffect('none');
      setBeatEffect('none');
      setVocalError(null);
      setEffectError(null);
      setAudioSource('original');
      setExportOptions((p) => ({ ...p, audioSource: 'original' }));
      setCurrentTime(0);
      setIsPlaying(false);
      setSongTitle((prev) => prev || stripFileExtension(data.originalName));
      // Clear previous rendered video when song changes
      setExportJob(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi tải file nhạc.');
    } finally {
      setUploadingSong(false);
    }
  };

  // Upload Optional Beat Track for Karaoke
  const handleUploadBeat = async (file: File) => {
    if (!song) {
      setUploadError('Vui lòng tải bài hát gốc trước khi tải file Beat.');
      return;
    }
    setUploadError(null);
    setVocalError(null);
    setEffectError(null);
    setUploadingBeat(true);
    try {
      const data = await uploadAudioFileSmart(file, 'beat', song.projectId);
      setBeat(data);
      setBaseBeat(data);
      setBeatEffect('none');
      setAudioSource('beat');
      setExportOptions((p) => ({ ...p, audioSource: 'beat' }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi tải file Beat.');
    } finally {
      setUploadingBeat(false);
    }
  };

  // Remove / Suppress Lead Vocals via STFT spectral DSP or FFmpeg crossover to keep only the Beat (Karaoke)
  const handleRemoveVocals = async (mode: VocalRemovalMode = vocalMode) => {
    const sourceSong = baseSong || song;
    if (!sourceSong) {
      setVocalError('Vui lòng tải bài hát lên trước khi tách vocal.');
      return;
    }
    setVocalError(null);
    setEffectError(null);
    setRemovingVocals(true);
    try {
      const res = await fetch('/api/audio/remove-vocals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: sourceSong.projectId,
          audioFilename: sourceSong.filename,
          mode,
          songTitle: songTitle || stripFileExtension(sourceSong.originalName),
        }),
      });
      const text = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        throw new Error(`Máy chủ phản hồi lỗi (mã ${res.status}). Vui lòng thử lại.`);
      }
      if (!res.ok) {
        throw new Error(String(data.error || 'Không thể tách vocal từ bài hát này.'));
      }
      const beatTrack = data as unknown as AudioTrackInfo;
      setBeat(beatTrack);
      setBaseBeat(beatTrack);
      setBeatEffect('none');
      // Pause & switch immediately to the extracted beat for preview + export
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setAudioSource('beat');
      setExportOptions((p) => ({ ...p, audioSource: 'beat' }));
      setSubtitleSettings((p) => ({ ...p, karaokeMode: true, effect: 'karaoke' }));
    } catch (err) {
      setVocalError(err instanceof Error ? err.message : 'Lỗi khi tách vocal giữ beat.');
    } finally {
      setRemovingVocals(false);
    }
  };

  // Apply real FFmpeg DSP audio effect non-destructively to active track (original song or extracted beat)
  const handleApplyAudioEffect = async (effectId: AudioEffectId) => {
    const isBeatTarget = audioSource === 'beat' && Boolean(baseBeat || beat);
    const sourceTrack = isBeatTarget ? (baseBeat || beat) : (baseSong || song);
    if (!sourceTrack) return;

    setEffectError(null);
    if (effectId === 'none') {
      if (isBeatTarget && baseBeat) {
        setBeat(baseBeat);
        setBeatEffect('none');
      } else if (!isBeatTarget && baseSong) {
        setSong(baseSong);
        setSongEffect('none');
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      return;
    }

    setApplyingEffect(true);
    try {
      const res = await fetch('/api/audio/apply-effect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: sourceTrack.projectId,
          audioFilename: sourceTrack.filename,
          effectId,
          songTitle: songTitle || stripFileExtension(sourceTrack.originalName),
          isBeat: isBeatTarget,
        }),
      });
      const text = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        throw new Error(`Máy chủ phản hồi lỗi (mã ${res.status}). Vui lòng thử lại.`);
      }
      if (!res.ok) {
        throw new Error(String(data.error || 'Không thể áp dụng hiệu ứng âm thanh.'));
      }
      const processed = data as unknown as AudioTrackInfo;
      if (isBeatTarget) {
        setBeat({
          ...processed,
          vocalMode: baseBeat?.vocalMode,
          isMonoWarning: baseBeat?.isMonoWarning,
          channels: baseBeat?.channels,
        });
        setBeatEffect(effectId);
      } else {
        setSong(processed);
        setSongEffect(effectId);
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTime(0);
    } catch (err) {
      setEffectError(err instanceof Error ? err.message : 'Lỗi xử lý hiệu ứng âm thanh.');
    } finally {
      setApplyingEffect(false);
    }
  };

  // Upload TXT or LRC lyrics
  const handleUploadLyricsFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseLyricsFileContent(text, song?.duration || 180);
      setRawLyrics(parsed.rawText);
      if (parsed.timedLines) {
        setLyrics(parsed.timedLines);
      }
    } catch {
      setUploadError('Không thể đọc file lời bài hát. Hãy dùng file TXT hoặc LRC mã hóa UTF-8.');
    }
  };

  // Step 3: Auto Build MV with Gemini AI
  const handleAutoBuildMv = async () => {
    if (!song) {
      setBuildError('Vui lòng tải bài hát MP3, WAV hoặc M4A trước khi nhấn TỰ ĐỘNG TẠO MV.');
      return;
    }
    setBuildError(null);
    setAiImageNotice(null);
    setBuildingMv(true);

    try {
      const res = await fetch('/api/analyze-and-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: song.projectId,
          audioFilename: song.filename,
          songTitle,
          artistName,
          selectedStyle,
          rawLyrics,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể phân tích bài hát bằng AI.');
      }

      setAnalysis(data.analysis);
      setScenes(data.scenes || []);
      if (Array.isArray(data.lyrics) && data.lyrics.length > 0) {
        setLyrics(data.lyrics);
      } else if (rawLyrics.trim() && lyrics.length === 0) {
        setLyrics(splitLyricsEvenly(rawLyrics, song.duration));
      }
      setCurrentTime(0);
      setActiveTab('scenes');
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : 'Lỗi khi AI tự động dựng MV.');
    } finally {
      setBuildingMv(false);
    }
  };

  // Regenerate single scene image via Gemini Image AI
  const handleRegenerateSceneImage = async (sceneId: string): Promise<{ paidKeyBlocked?: boolean }> => {
    if (!song) return {};
    const target = scenes.find((s) => s.id === sceneId);
    if (!target) return {};

    setScenes((prev) =>
      prev.map((s) =>
        s.id === sceneId ? { ...s, generating: true, generationError: undefined } : s
      )
    );

    try {
      const res = await fetch('/api/generate-scene-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: song.projectId,
          prompt: target.imagePrompt,
          styleId: selectedStyle === 'auto' ? analysis?.recommendedStyle || 'sad_love' : selectedStyle,
          aspectRatio: exportOptions.aspectRatio,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const isPaid = data.code === 'PAID_KEY_REQUIRED';
        if (isPaid) {
          setAiImageNotice(
            'Tạo ảnh AI mới theo từng cảnh yêu cầu khóa API Gemini trả phí trong Settings > Secrets. Hiện tại các cảnh đang dùng kho bối cảnh điện ảnh có sẵn — bạn vẫn có thể tải ảnh riêng từ thiết bị cho từng cảnh và xuất MP4 bình thường.'
          );
        }
        setScenes((prev) =>
          prev.map((s) =>
            s.id === sceneId
              ? {
                  ...s,
                  generating: false,
                  generationError: isPaid
                    ? 'Cần khóa API Gemini trả phí để sinh ảnh AI mới. Hãy chọn ảnh từ máy hoặc kho bối cảnh.'
                    : data.error || 'Không thể tạo ảnh AI.',
                }
              : s
          )
        );
        return { paidKeyBlocked: isPaid };
      }

      setScenes((prev) =>
        prev.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                generating: false,
                imageUrl: data.url,
                imageFilename: data.filename,
                imageSource: 'ai',
                generationError: undefined,
              }
            : s
        )
      );
      return {};
    } catch (err) {
      setScenes((prev) =>
        prev.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                generating: false,
                generationError: err instanceof Error ? err.message : 'Lỗi kết nối tạo ảnh AI.',
              }
            : s
        )
      );
      return {};
    }
  };

  const handleGenerateAllImages = async () => {
    if (!song || scenes.length === 0) return;
    setGeneratingAllImages(true);
    setAiImageNotice(null);
    for (const sc of scenes) {
      const result = await handleRegenerateSceneImage(sc.id);
      if (result.paidKeyBlocked) {
        break;
      }
    }
    setGeneratingAllImages(false);
  };

  // Upload custom image for a single scene
  const handleUploadSceneImage = async (sceneId: string, file: File) => {
    if (!song) return;
    try {
      const formData = new FormData();
      formData.append('projectId', song.projectId);
      formData.append('image', file);
      const res = await fetch('/api/upload/scene-image', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Lỗi tải ảnh cảnh quay.');
      }
      setScenes((prev) =>
        prev.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                imageUrl: data.url,
                imageFilename: data.filename,
                imageSource: 'uploaded',
                generationError: undefined,
              }
            : s
        )
      );
    } catch (err) {
      setAiImageNotice(err instanceof Error ? err.message : 'Không thể tải ảnh từ thiết bị.');
    }
  };

  const handleUpdateScene = (id: string, patch: Partial<SceneItem>) => {
    setScenes((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, ...patch } : s));
      return patch.duration !== undefined ? recalculateSceneTimeline(next) : next;
    });
  };

  const handleAddScene = () => {
    const backdrop = CURATED_BACKDROPS[scenes.length % CURATED_BACKDROPS.length];
    const lastEnd = scenes.length > 0 ? scenes[scenes.length - 1].endTime : 0;
    const newScene: SceneItem = {
      id: `scene-new-${Date.now().toString(36)}`,
      title: `Cảnh bổ sung ${scenes.length + 1}`,
      section: 'Verse',
      startTime: lastEnd,
      endTime: lastEnd + 8,
      duration: 8,
      descriptionVi: 'Cảnh quay bổ sung tùy chỉnh.',
      imagePrompt: 'Atmospheric cinematic music video scene, purple and warm gold lighting, 35mm film',
      imageUrl: backdrop.url,
      imageSource: 'preset',
      motion: 'zoom_in',
      transition: 'fade',
      transitionDuration: 0.7,
      colorGrade: 'moody_purple',
      lightingNote: 'Ánh sáng dịu',
    };
    setScenes((prev) => recalculateSceneTimeline([...prev, newScene]));
  };

  const handleDeleteScene = (id: string) => {
    setScenes((prev) => {
      if (prev.length <= 1) return prev;
      return recalculateSceneTimeline(prev.filter((s) => s.id !== id));
    });
  };

  const handleMoveScene = (index: number, direction: -1 | 1) => {
    setScenes((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return recalculateSceneTimeline(copy);
    });
  };

  // AI Lyric Timing Sync
  const handleAiSyncLyrics = async () => {
    if (!song || !rawLyrics.trim()) return;
    setSyncError(null);
    setSyncingLyrics(true);
    try {
      const res = await fetch('/api/sync-lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: song.projectId,
          audioFilename: song.filename,
          rawLyrics,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể đồng bộ lời bài hát.');
      }
      if (Array.isArray(data.lyrics)) {
        setLyrics(data.lyrics);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Lỗi đồng bộ lời.');
    } finally {
      setSyncingLyrics(false);
    }
  };

  // Real FFmpeg Export Job + Polling (supports optional override + auto-download for 1-tap phone export)
  const handleStartExport = async (overrideOptions?: Partial<ExportOptions>, autoDownload = false) => {
    if (!song || scenes.length === 0) return;
    const effectiveOptions: ExportOptions = {
      ...exportOptions,
      ...(overrideOptions || {}),
    };
    if (overrideOptions) {
      setExportOptions(effectiveOptions);
    }
    setExporting(true);
    setExportJob(null);

    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: song.projectId,
          audioFilename: song.filename,
          beatFilename: beat?.filename,
          songTitle: songTitle || song.originalName,
          artistName,
          scenes,
          lyrics,
          subtitleSettings,
          overlaySettings,
          options: effectiveOptions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể bắt đầu xuất video.');
      }

      const jobId = data.jobId as string;
      setExportJob(data.job as ExportJob);

      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const pollRes = await fetch(`/api/export/${jobId}`);
          if (!pollRes.ok) return;
          const status = (await pollRes.json()) as ExportJob;
          setExportJob(status);
          if (status.status === 'completed' || status.status === 'failed' || status.status === 'cancelled') {
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
            setExporting(false);

            // Auto-trigger reliable chunked Blob download when requested (works in iframes & bypasses 32MB proxy caps)
            if (autoDownload && status.status === 'completed' && status.downloadUrl) {
              void fetchVideoBlobChunked(status.downloadUrl, status.fileSizeBytes)
                .then((blob) => {
                  triggerBlobDownload(blob, status.outputFilename || 'pita-mv.mp4');
                })
                .catch(() => {
                  // Manual download buttons are prominently displayed right on screen
                });
            }
          }
        } catch {
          // keep polling briefly
        }
      }, 750);
    } catch (err) {
      setExportJob({
        id: 'error',
        projectId: song.projectId,
        status: 'failed',
        progress: 0,
        stageLabel: 'Xuất video thất bại',
        elapsedSeconds: 0,
        etaSeconds: null,
        resolution: effectiveOptions.resolution,
        aspectRatio: effectiveOptions.aspectRatio,
        error: err instanceof Error ? err.message : 'Lỗi không xác định.',
        createdAt: Date.now(),
      });
      setExporting(false);
    }
  };

  const handleQuickPhoneExport = (ratio?: ExportOptions['aspectRatio'], autoDownload = true) => {
    setActiveTab('export');
    void handleStartExport(
      {
        resolution: '720p',
        aspectRatio: ratio || exportOptions.aspectRatio,
        fps: 24,
        quality: 'quick_phone',
      },
      autoDownload
    );
  };

  const handleCancelExport = async () => {
    if (!exportJob || exportJob.id === 'error') return;
    await fetch(`/api/export/${exportJob.id}`, { method: 'DELETE' }).catch(() => {});
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setExporting(false);
  };

  const handleDownloadSubtitles = async (format: 'srt' | 'ass') => {
    const res = await fetch('/api/export/subtitles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format,
        lyrics,
        subtitleSettings,
        songTitle: songTitle || 'pita-mv',
      }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(songTitle || 'pita-mv').replace(/\s+/g, '_')}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const recommendedStyleMeta = analysis
    ? MV_STYLES.find((s) => s.id === analysis.recommendedStyle)
    : null;

  return (
    <div className="min-h-screen bg-[#0B0A10] text-[#F4F2F8] pb-24 md:pb-12">
      {/* Unified Audio Element powering Waveform, Preview & Karaoke Sync */}
      <audio
        ref={audioRef}
        src={activeAudioUrl || undefined}
        preload="metadata"
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        className="hidden"
      />

      <StudioHeader
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenGuide={() => setGuideOpen(true)}
        hasSong={Boolean(song)}
        sceneCount={scenes.length}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Compact Studio Hero / Action Bar when on Create tab */}
        {activeTab === 'create' && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Left Workspace: Upload + Style + Primary CTA */}
            <div className="space-y-6 lg:col-span-7">
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold tracking-tight text-[#F4F2F8] sm:text-3xl text-balance">
                  Phòng dựng video âm nhạc tự động bằng AI
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-[#A9A3BA]">
                  Tải bài hát MP3, WAV hoặc M4A lên. PITA MV STUDIO sẽ phân tích giai điệu, cấu trúc Intro – Verse – Chorus – Bridge – Outro, dựng kịch bản cảnh quay, đồng bộ phụ đề Karaoke và xuất file MP4 H.264 thực tế bằng FFmpeg.
                </p>
              </div>

              {uploadError && (
                <div className="flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              <AudioUploader
                song={song}
                beat={beat}
                audioSource={audioSource}
                songTitle={songTitle}
                artistName={artistName}
                rawLyrics={rawLyrics}
                isPlaying={isPlaying}
                currentTime={currentTime}
                sections={analysis?.sections || []}
                uploading={uploadingSong}
                uploadingBeat={uploadingBeat}
                removingVocals={removingVocals}
                vocalMode={vocalMode}
                vocalError={vocalError}
                applyingEffect={applyingEffect}
                activeEffect={audioSource === 'beat' && beat ? beatEffect : songEffect}
                effectError={effectError}
                onApplyEffect={(fx) => void handleApplyAudioEffect(fx)}
                onVocalModeChange={setVocalMode}
                onRemoveVocals={(mode) => void handleRemoveVocals(mode)}
                onAudioSourceChange={(src) => {
                  setAudioSource(src);
                  setExportOptions((p) => ({ ...p, audioSource: src }));
                }}
                onUploadSong={handleUploadSong}
                onUploadBeat={handleUploadBeat}
                onRemoveBeat={() => {
                  setBeat(null);
                  setBaseBeat(null);
                  setBeatEffect('none');
                  setVocalError(null);
                  setAudioSource('original');
                  setExportOptions((p) => ({ ...p, audioSource: 'original' }));
                }}
                onSongTitleChange={setSongTitle}
                onArtistNameChange={setArtistName}
                onRawLyricsChange={setRawLyrics}
                onUploadLyricsFile={handleUploadLyricsFile}
                onTogglePlay={handleTogglePlay}
                onSeek={handleSeek}
              />

              <StyleSelector
                selectedStyle={selectedStyle}
                onSelectStyle={setSelectedStyle}
                recommendedStyle={analysis?.recommendedStyle ?? null}
              />

              {buildError && (
                <div className="flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{buildError}</span>
                </div>
              )}

              {/* Primary CTA */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={!song || buildingMv}
                  onClick={handleAutoBuildMv}
                  className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#E5C07B] px-7 py-3.5 text-sm font-bold text-[#0B0A10] transition-colors hover:bg-[#EDD096] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
                >
                  {buildingMv ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      <span>AI đang phân tích bài hát & dựng kịch bản...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-5 w-5" aria-hidden="true" />
                      <span>TỰ ĐỘNG TẠO MV</span>
                    </>
                  )}
                </button>

                {scenes.length > 0 && !buildingMv && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab('scenes')}
                      className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl border border-white/[0.14] bg-[#161320] px-5 text-sm font-medium text-[#F4F2F8] hover:border-[#E5C07B]/50"
                    >
                      <span>Mở kịch bản ({scenes.length} cảnh)</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => handleQuickPhoneExport()}
                      className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl border border-[#7C3AED]/60 bg-[#7C3AED]/20 px-5 text-sm font-semibold text-[#EAE2FF] hover:bg-[#7C3AED]/35 disabled:opacity-45"
                    >
                      <span>Xuất nhanh về điện thoại</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Right Column: Live Monitor + AI Analysis Summary */}
            <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-20">
              <PreviewMonitor
                scenes={scenes}
                lyrics={lyrics}
                subtitleSettings={subtitleSettings}
                overlaySettings={overlaySettings}
                aspectRatio={exportOptions.aspectRatio}
                songTitle={songTitle}
                artistName={artistName}
                currentTime={currentTime}
                duration={activeDuration}
                isPlaying={isPlaying}
                muted={muted}
                audioSource={audioSource}
                hasBeat={Boolean(beat)}
                onTogglePlay={handleTogglePlay}
                onRestart={handleRestart}
                onToggleMute={() => setMuted((m) => !m)}
                onSeek={handleSeek}
                onAudioSourceChange={(src) => {
                  setAudioSource(src);
                  setExportOptions((p) => ({ ...p, audioSource: src }));
                }}
                onAspectRatioChange={(ratio) =>
                  setExportOptions((p) => ({ ...p, aspectRatio: ratio }))
                }
                audioRef={audioRef}
              />

              <MoodVisualizerControls
                overlaySettings={overlaySettings}
                onOverlayChange={(patch) =>
                  setOverlaySettings((prev) => ({ ...prev, ...patch }))
                }
                compact
              />

              {analysis && (
                <div className="space-y-3 rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-[#F4F2F8]">
                      Phân tích âm nhạc từ AI
                    </h3>
                    <span className="font-mono text-xs text-[#E5C07B] tabular-nums">
                      ~{analysis.tempoBpm} BPM · Cao trào {formatTime(analysis.climaxTime)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#D6D3E0]">
                    {analysis.moodSummary}
                  </p>
                  <p className="text-xs leading-relaxed text-[#9B95AC]">
                    Phong cách gợi ý: <span className="text-[#F4F2F8] font-medium">{recommendedStyleMeta?.name || analysis.recommendedStyle}</span> — {analysis.styleReason}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.07] pt-3 text-xs text-[#A9A3BA] font-mono tabular-nums">
                    {analysis.sections.map((sec, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSeek(sec.startTime)}
                        className="hover:text-[#E5C07B] transition-colors"
                      >
                        {sec.type} {formatTime(sec.startTime)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Dedicated Google Drive Tab */}
        {activeTab === 'drive' && (
          <GoogleDrivePanel
            isCheckingAuth={isCheckingGoogleAuth}
            user={googleUser}
            token={googleToken}
            isSigningIn={isGoogleSigningIn}
            authNotice={googleAuthNotice}
            onSignIn={() => void handleGoogleSignIn()}
            onSignOut={() => void handleGoogleSignOut()}
            onAuthExpired={handleGoogleAuthExpired}
            onImportAudio={async (file) => {
              await handleUploadSong(file);
              setActiveTab('create');
            }}
            onImportLyrics={async (file) => {
              await handleUploadLyricsFile(file);
              setActiveTab('lyrics');
            }}
          />
        )}

        {/* Secondary Editing Tabs (Scenes / Lyrics & Karaoke / Export) */}
        {activeTab !== 'create' && activeTab !== 'drive' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-6 order-2 lg:order-1">
              {activeTab === 'scenes' && (
                <SceneEditor
                  scenes={scenes}
                  currentTime={currentTime}
                  overlaySettings={overlaySettings}
                  onOverlayChange={(patch) =>
                    setOverlaySettings((prev) => ({ ...prev, ...patch }))
                  }
                  onSeek={handleSeek}
                  onUpdateScene={handleUpdateScene}
                  onAddScene={handleAddScene}
                  onDeleteScene={handleDeleteScene}
                  onMoveScene={handleMoveScene}
                  onUploadSceneImage={handleUploadSceneImage}
                  onRegenerateSceneImage={(id) => {
                    void handleRegenerateSceneImage(id);
                  }}
                  onGenerateAllImages={handleGenerateAllImages}
                  generatingAll={generatingAllImages}
                  aiNotice={aiImageNotice}
                />
              )}

              {activeTab === 'lyrics' && (
                <LyricsKaraokeEditor
                  rawLyrics={rawLyrics}
                  lyrics={lyrics}
                  subtitleSettings={subtitleSettings}
                  currentTime={currentTime}
                  duration={activeDuration}
                  hasSong={Boolean(song)}
                  beat={beat}
                  audioSource={audioSource}
                  removingVocals={removingVocals}
                  vocalMode={vocalMode}
                  vocalError={vocalError}
                  onVocalModeChange={setVocalMode}
                  onRemoveVocals={(mode) => void handleRemoveVocals(mode)}
                  onAudioSourceChange={(src) => {
                    setAudioSource(src);
                    setExportOptions((p) => ({ ...p, audioSource: src }));
                  }}
                  syncing={syncingLyrics}
                  syncError={syncError}
                  onRawLyricsChange={setRawLyrics}
                  onUploadLyricsFile={handleUploadLyricsFile}
                  onSplitEvenly={() => {
                    setLyrics(splitLyricsEvenly(rawLyrics, song?.duration || 180));
                  }}
                  onAiSyncLyrics={handleAiSyncLyrics}
                  onUpdateLine={(id, patch) =>
                    setLyrics((prev) =>
                      prev
                        .map((l) => (l.id === id ? { ...l, ...patch } : l))
                        .sort((a, b) => a.startTime - b.startTime)
                    )
                  }
                  onAddLine={() => {
                    const st = Math.round(currentTime * 100) / 100;
                    const et = Math.min(activeDuration || st + 4, st + 3.5);
                    setLyrics((prev) =>
                      [
                        ...prev,
                        {
                          id: `lyric-add-${Date.now().toString(36)}`,
                          text: 'Câu hát mới...',
                          startTime: st,
                          endTime: Math.max(st + 0.5, et),
                        },
                      ].sort((a, b) => a.startTime - b.startTime)
                    );
                  }}
                  onDeleteLine={(id) =>
                    setLyrics((prev) => prev.filter((l) => l.id !== id))
                  }
                  onSeek={handleSeek}
                  onSubtitleSettingsChange={(patch) =>
                    setSubtitleSettings((prev) => ({ ...prev, ...patch }))
                  }
                />
              )}

              {activeTab === 'export' && (
                <ExportPanel
                  options={exportOptions}
                  onOptionsChange={(patch) =>
                    setExportOptions((prev) => ({ ...prev, ...patch }))
                  }
                  hasSong={Boolean(song)}
                  hasBeat={Boolean(beat)}
                  hasVocalCutBeat={Boolean(beat?.vocalMode)}
                  sceneCount={scenes.length}
                  lyricCount={lyrics.length}
                  exportJob={exportJob}
                  exporting={exporting}
                  capabilities={capabilities}
                  onStartExport={() => {
                    void handleStartExport(undefined, false);
                  }}
                  onQuickPhoneExport={(ratio, autoDownload) =>
                    handleQuickPhoneExport(ratio, autoDownload)
                  }
                  onCancelExport={handleCancelExport}
                  onDownloadSubtitles={handleDownloadSubtitles}
                  googleToken={googleToken}
                  onRequestGoogleSignIn={handleGoogleSignIn}
                  onGoogleAuthExpired={handleGoogleAuthExpired}
                />
              )}
            </div>

            {/* Sticky Preview Monitor on right side for immediate visual feedback */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 order-1 lg:order-2">
              <PreviewMonitor
                scenes={scenes}
                lyrics={lyrics}
                subtitleSettings={subtitleSettings}
                overlaySettings={overlaySettings}
                aspectRatio={exportOptions.aspectRatio}
                songTitle={songTitle}
                artistName={artistName}
                currentTime={currentTime}
                duration={activeDuration}
                isPlaying={isPlaying}
                muted={muted}
                audioSource={audioSource}
                hasBeat={Boolean(beat)}
                onTogglePlay={handleTogglePlay}
                onRestart={handleRestart}
                onToggleMute={() => setMuted((m) => !m)}
                onSeek={handleSeek}
                onAudioSourceChange={(src) => {
                  setAudioSource(src);
                  setExportOptions((p) => ({ ...p, audioSource: src }));
                }}
                onAspectRatioChange={(ratio) =>
                  setExportOptions((p) => ({ ...p, aspectRatio: ratio }))
                }
                audioRef={audioRef}
              />
            </div>
          </div>
        )}
      </main>

      <GuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        capabilities={capabilities}
      />
      <OfflineIndicator />
    </div>
  );
}

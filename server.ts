import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { randomUUID } from 'crypto';
import type { ChildProcess } from 'child_process';
import multer from 'multer';
import { fileURLToPath } from 'url';
import {
  applyAudioEffect,
  buildAssContent,
  buildSrtContent,
  checkFfmpegCapabilities,
  prepareAudioForGemini,
  probeMediaInfo,
  removeVocalsKeepBeat,
  renderMusicVideo,
} from './server/ffmpeg.ts';
import {
  analyzeSongAndBuildScript,
  generateSceneImageAi,
  hasGeminiApiKey,
  syncLyricsWithAudio,
} from './server/gemini.ts';
import type {
  AspectRatio,
  AudioEffectId,
  ExportJob,
  ExportOptions,
  LyricLine,
  MvStyleId,
  OverlaySettings,
  SceneItem,
  SubtitleSettings,
  VocalRemovalMode,
} from './src/shared/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const STORAGE_ROOT = path.resolve(os.tmpdir(), 'pita-mv-studio');
const MAX_UPLOAD_MB = 50;

fs.mkdirSync(STORAGE_ROOT, { recursive: true });

// Keep jobs in memory for active session polling
const exportJobs = new Map<string, ExportJob>();
const activeProcesses = new Map<string, ChildProcess>();
const cancelledJobs = new Set<string>();

function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{6,80}$/.test(id);
}

function safeProjectDir(projectId: string): string {
  if (!isValidId(projectId)) {
    throw new Error('Mã dự án không hợp lệ.');
  }
  const resolved = path.resolve(STORAGE_ROOT, projectId);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error('Đường dẫn dự án không hợp lệ.');
  }
  return resolved;
}

function safeResolveInProject(projectId: string, filename: string): string {
  const dir = safeProjectDir(projectId);
  const cleanName = path.basename(filename);
  const resolved = path.resolve(dir, cleanName);
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('Tên file không hợp lệ.');
  }
  return resolved;
}

function resolveCuratedImagePath(imageUrl: string): string | null {
  if (!imageUrl || !imageUrl.startsWith('/src/assets/images/')) {
    return null;
  }
  const filename = path.basename(imageUrl);
  if (!/^[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(filename)) {
    return null;
  }
  const candidates = [
    path.resolve(__dirname, 'src', 'assets', 'images', filename),
    path.resolve(__dirname, 'dist', 'src', 'assets', 'images', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function sanitizeDownloadFilename(name: string): string {
  const ascii = (name || 'pita-mv')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9-_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return ascii || 'pita_mv';
}

// Periodically remove stale project folders older than 4 hours
setInterval(() => {
  const cutoff = Date.now() - 4 * 60 * 60 * 1000;
  fs.promises
    .readdir(STORAGE_ROOT, { withFileTypes: true })
    .then(async (entries) => {
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const full = path.join(STORAGE_ROOT, entry.name);
        try {
          const stat = await fs.promises.stat(full);
          if (stat.mtimeMs < cutoff) {
            await fs.promises.rm(full, { recursive: true, force: true });
          }
        } catch {
          // ignore
        }
      }
    })
    .catch(() => {});
}, 30 * 60 * 1000).unref();

// Multer storage for audio & images
const audioAllowedExts = new Set([
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  '.opus',
  '.webm',
  '.mp4',
  '.3gp',
  '.amr',
  '.wma',
  '.mov',
]);
const imageAllowedExts = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function isLikelyAudioMime(mime: string | undefined): boolean {
  if (!mime) return true; // Mobile pickers / Zalo / Drive often send empty MIME
  const m = mime.toLowerCase();
  return (
    m.startsWith('audio/') ||
    m === 'application/octet-stream' ||
    m === 'application/x-m4a' ||
    m === 'application/mp4' ||
    m === 'application/ogg' ||
    m === 'application/x-mpeg' ||
    m === 'video/mp4' ||
    m === 'video/quicktime' ||
    m === 'video/webm' ||
    m === 'video/3gpp' ||
    m === 'video/x-msvideo'
  );
}

const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const requestedId = typeof req.body?.projectId === 'string' && isValidId(req.body.projectId)
        ? req.body.projectId
        : `proj_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      (req as express.Request & { resolvedProjectId?: string }).resolvedProjectId = requestedId;
      const dir = safeProjectDir(requestedId);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = audioAllowedExts.has(ext) ? ext : '.mp3';
      const kind = req.body?.kind === 'beat' ? 'beat' : 'original';
      cb(null, `${kind}_${Date.now().toString(36)}${safeExt}`);
    },
  }),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    // Accept when EITHER extension is allowed OR MIME looks like audio/media;
    // ffprobe performs strict real stream verification right after upload.
    if (audioAllowedExts.has(ext) || (ext === '' && isLikelyAudioMime(file.mimetype)) || isLikelyAudioMime(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Định dạng file không được hỗ trợ. Vui lòng chọn MP3, WAV, M4A, AAC, FLAC, OGG hoặc MP4 có âm thanh.'));
    }
  },
});

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      try {
        const projectId = String(req.body?.projectId || '');
        const dir = safeProjectDir(projectId);
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
      } catch (err) {
        cb(err as Error, STORAGE_ROOT);
      }
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = imageAllowedExts.has(ext) ? ext : '.jpg';
      cb(null, `scene_img_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}${safeExt}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (imageAllowedExts.has(ext) && file.mimetype?.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Định dạng ảnh không hợp lệ. Vui lòng chọn JPG, PNG hoặc WEBP.'));
    }
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Health & real server capabilities (no secret exposure)
  app.get('/api/health', async (_req, res) => {
    const caps = await checkFfmpegCapabilities();
    res.json({
      ffmpegAvailable: caps.ffmpegAvailable,
      ffprobeAvailable: caps.ffprobeAvailable,
      ffmpegVersion: caps.ffmpegVersion,
      hasGeminiKey: hasGeminiApiKey(),
      availableFonts: ['Noto Sans', 'Noto Serif', 'DejaVu Sans', 'JetBrains Mono'],
      maxUploadMb: MAX_UPLOAD_MB,
      supports4k: caps.ffmpegAvailable,
    });
  });

  // Upload MP3 / WAV / M4A / AAC / FLAC / OGG / MP4-audio (original song or beat track)
  app.post('/api/upload/audio', (req, res) => {
    audioUpload.single('audio')(req, res, async (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            error: `File nhạc quá lớn (tối đa ${MAX_UPLOAD_MB}MB). Vui lòng chọn file MP3/M4A nhỏ hơn.`,
          });
          return;
        }
        res.status(400).json({ error: err.message || 'Lỗi tải file âm thanh.' });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Chưa chọn file âm thanh để tải lên.' });
        return;
      }
      try {
        const projectId =
          (req as express.Request & { resolvedProjectId?: string }).resolvedProjectId ||
          path.basename(path.dirname(file.path));
        const info = await probeMediaInfo(file.path);
        if (!info.hasAudio) {
          await fs.promises.rm(file.path, { force: true });
          res.status(400).json({ error: 'File tải lên không chứa luồng âm thanh hợp lệ.' });
          return;
        }
        res.json({
          projectId,
          filename: file.filename,
          originalName: Buffer.from(file.originalname, 'latin1').toString('utf8'),
          url: `/api/media/${projectId}/${file.filename}`,
          duration: info.duration,
          sizeBytes: info.sizeBytes,
          mimeType: file.mimetype || 'audio/mpeg',
        });
      } catch (probeErr) {
        await fs.promises.rm(file.path, { force: true }).catch(() => {});
        res.status(400).json({
          error:
            probeErr instanceof Error
              ? probeErr.message
              : 'Không thể đọc thông tin file nhạc. Vui lòng thử chuyển sang định dạng MP3.',
        });
      }
    });
  });

  // Chunked binary audio upload for large WAV / FLAC / M4A files (bypasses 32MB Cloud Run request cap)
  app.post(
    '/api/upload/audio-chunk',
    express.raw({ type: 'application/octet-stream', limit: '8mb' }),
    async (req, res) => {
      try {
        const rawProjectId = String(req.headers['x-project-id'] || '');
        const projectId = isValidId(rawProjectId)
          ? rawProjectId
          : `proj_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const uploadId = String(req.headers['x-upload-id'] || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!uploadId || uploadId.length < 4 || uploadId.length > 48) {
          res.status(400).json({ error: 'Mã phiên tải lên không hợp lệ.' });
          return;
        }
        const chunkIndex = Number(req.headers['x-chunk-index']);
        const totalChunks = Number(req.headers['x-total-chunks']);
        if (!Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || chunkIndex < 0 || totalChunks < 1 || chunkIndex >= totalChunks) {
          res.status(400).json({ error: 'Thông tin gói dữ liệu không hợp lệ.' });
          return;
        }

        const kind = req.headers['x-audio-kind'] === 'beat' ? 'beat' : 'original';
        const encodedName = String(req.headers['x-file-name'] || 'song.mp3');
        let originalName = 'song.mp3';
        try {
          originalName = decodeURIComponent(encodedName);
        } catch {
          originalName = encodedName;
        }
        const ext = path.extname(originalName).toLowerCase();
        const safeExt = audioAllowedExts.has(ext) ? ext : '.mp3';
        const filename = `${kind}_${uploadId}${safeExt}`;

        const dir = safeProjectDir(projectId);
        fs.mkdirSync(dir, { recursive: true });
        const filePath = safeResolveInProject(projectId, filename);

        const body = req.body as Buffer;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          res.status(400).json({ error: 'Gói dữ liệu âm thanh trống.' });
          return;
        }

        if (chunkIndex === 0) {
          await fs.promises.writeFile(filePath, body);
        } else {
          await fs.promises.appendFile(filePath, body);
        }

        const stat = await fs.promises.stat(filePath);
        if (stat.size > MAX_UPLOAD_MB * 1024 * 1024) {
          await fs.promises.rm(filePath, { force: true }).catch(() => {});
          res.status(413).json({ error: `File nhạc vượt quá giới hạn tối đa ${MAX_UPLOAD_MB}MB.` });
          return;
        }

        if (chunkIndex < totalChunks - 1) {
          res.json({ ok: true, projectId, receivedBytes: stat.size, done: false });
          return;
        }

        // Final chunk received: verify real audio stream with ffprobe
        try {
          const info = await probeMediaInfo(filePath);
          if (!info.hasAudio) {
            await fs.promises.rm(filePath, { force: true }).catch(() => {});
            res.status(400).json({ error: 'File tải lên không chứa luồng âm thanh hợp lệ.' });
            return;
          }
          res.json({
            projectId,
            filename,
            originalName,
            url: `/api/media/${projectId}/${filename}`,
            duration: info.duration,
            sizeBytes: info.sizeBytes,
            mimeType: String(req.headers['x-file-type'] || 'audio/mpeg'),
            done: true,
          });
        } catch (probeErr) {
          await fs.promises.rm(filePath, { force: true }).catch(() => {});
          res.status(400).json({
            error:
              probeErr instanceof Error
                ? probeErr.message
                : 'Không thể đọc thông tin file nhạc. Vui lòng thử file MP3 hoặc M4A.',
          });
        }
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Lỗi tải file nhạc theo từng gói.',
        });
      }
    }
  );

  // Extract karaoke instrumental beat by suppressing vocals via STFT spectral DSP or FFmpeg crossover
  app.post('/api/audio/remove-vocals', async (req, res) => {
    try {
      const {
        projectId,
        audioFilename,
        mode = 'ultra_clean',
        songTitle = '',
      } = req.body as {
        projectId?: string;
        audioFilename?: string;
        mode?: VocalRemovalMode;
        songTitle?: string;
      };

      if (!projectId || !audioFilename) {
        res.status(400).json({ error: 'Thiếu thông tin file nhạc cần tách vocal.' });
        return;
      }

      const validMode: VocalRemovalMode =
        mode === 'ultra_clean' || mode === 'strong' || mode === 'keep_bass' || mode === 'standard'
          ? mode
          : 'ultra_clean';
      const inputPath = safeResolveInProject(projectId, audioFilename);
      if (!fs.existsSync(inputPath)) {
        res.status(404).json({ error: 'Không tìm thấy file bài hát gốc trên máy chủ. Vui lòng tải lại bài hát.' });
        return;
      }

      const outFilename = `beat_vocalcut_${validMode}_${Date.now().toString(36)}.mp3`;
      const outPath = safeResolveInProject(projectId, outFilename);
      const result = await removeVocalsKeepBeat(inputPath, outPath, validMode);

      const cleanTitle = (songTitle || path.parse(audioFilename).name || 'Bai hat').trim().slice(0, 60);
      const displayLabel = `Beat Karaoke - ${cleanTitle}.mp3`;

      res.json({
        projectId,
        filename: outFilename,
        originalName: displayLabel,
        url: `/api/media/${projectId}/${encodeURIComponent(outFilename)}`,
        downloadUrl: `/api/download-audio/${projectId}/${encodeURIComponent(outFilename)}`,
        duration: result.duration,
        sizeBytes: result.sizeBytes,
        mimeType: 'audio/mpeg',
        channels: result.channels,
        isMonoWarning: result.isMonoWarning,
        methodNote: result.methodNote,
        vocalMode: result.mode,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể tách vocal tạo beat Karaoke.',
      });
    }
  });

  // Apply real FFmpeg DSP audio effect (Bass Boost, Reverb, Slowed+Reverb, 8D, Lofi, Karaoke Echo, etc.)
  const allowedAudioEffects = new Set<Exclude<AudioEffectId, 'none'>>([
    'karaoke_echo',
    'studio_master',
    'bass_boost',
    'reverb_hall',
    'slowed_reverb',
    'nightcore',
    'wide_8d',
    'vinyl_lofi',
    'vocal_clarity',
  ]);

  app.post('/api/audio/apply-effect', async (req, res) => {
    try {
      const {
        projectId,
        audioFilename,
        effectId,
        songTitle = '',
        isBeat = false,
      } = req.body as {
        projectId?: string;
        audioFilename?: string;
        effectId?: AudioEffectId;
        songTitle?: string;
        isBeat?: boolean;
      };

      if (!projectId || !audioFilename || !effectId) {
        res.status(400).json({ error: 'Thiếu thông tin file nhạc hoặc hiệu ứng.' });
        return;
      }

      if (effectId === 'none' || !allowedAudioEffects.has(effectId)) {
        res.status(400).json({ error: 'Hiệu ứng âm thanh không hợp lệ.' });
        return;
      }

      const inputPath = safeResolveInProject(projectId, audioFilename);
      if (!fs.existsSync(inputPath)) {
        res.status(404).json({ error: 'Không tìm thấy file âm thanh gốc trên máy chủ.' });
        return;
      }

      const prefix = isBeat ? 'beat_fx' : 'song_fx';
      const outFilename = `${prefix}_${effectId}_${Date.now().toString(36)}.mp3`;
      const outPath = safeResolveInProject(projectId, outFilename);
      const result = await applyAudioEffect(inputPath, outPath, effectId);

      const cleanTitle = (songTitle || path.parse(audioFilename).name || 'Bai hat').trim().slice(0, 50);
      const displayLabel = `${isBeat ? 'Beat' : 'Nhạc'} (${result.effectLabel}) - ${cleanTitle}.mp3`;

      res.json({
        projectId,
        filename: outFilename,
        originalName: displayLabel,
        url: `/api/media/${projectId}/${encodeURIComponent(outFilename)}`,
        downloadUrl: `/api/download-audio/${projectId}/${encodeURIComponent(outFilename)}`,
        duration: result.duration,
        sizeBytes: result.sizeBytes,
        mimeType: 'audio/mpeg',
        appliedEffect: effectId,
        methodNote: `Đã áp dụng hiệu ứng âm thanh: ${result.effectLabel}.`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Không thể áp dụng hiệu ứng âm thanh.',
      });
    }
  });

  // Upload custom image for a specific scene
  app.post('/api/upload/scene-image', (req, res) => {
    imageUpload.single('image')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Lỗi tải ảnh cảnh quay.' });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Chưa chọn file ảnh.' });
        return;
      }
      const projectId = String(req.body?.projectId || '');
      if (!isValidId(projectId)) {
        res.status(400).json({ error: 'Mã dự án không hợp lệ.' });
        return;
      }
      res.json({
        filename: file.filename,
        url: `/api/media/${projectId}/${file.filename}`,
      });
    });
  });

  // Analyze uploaded song + build full MV script & aligned lyrics via Gemini
  app.post('/api/analyze-and-script', async (req, res) => {
    const {
      projectId,
      audioFilename,
      songTitle = '',
      artistName = '',
      selectedStyle = 'auto',
      rawLyrics = '',
    } = req.body as {
      projectId: string;
      audioFilename: string;
      songTitle?: string;
      artistName?: string;
      selectedStyle?: MvStyleId;
      rawLyrics?: string;
    };

    try {
      const audioPath = safeResolveInProject(projectId, audioFilename);
      if (!fs.existsSync(audioPath)) {
        res.status(404).json({ error: 'Không tìm thấy file âm thanh trên máy chủ. Vui lòng tải lại bài hát.' });
        return;
      }
      const info = await probeMediaInfo(audioPath);
      const compactPath = safeResolveInProject(projectId, `compact_${Date.now().toString(36)}.mp3`);

      try {
        await prepareAudioForGemini(audioPath, compactPath);
        const result = await analyzeSongAndBuildScript({
          compactAudioPath: compactPath,
          songTitle: String(songTitle).slice(0, 120),
          artistName: String(artistName).slice(0, 120),
          duration: info.duration,
          selectedStyle,
          rawLyrics: String(rawLyrics).slice(0, 12000),
        });
        res.json({ ...result, duration: info.duration });
      } finally {
        await fs.promises.rm(compactPath, { force: true }).catch(() => {});
      }
    } catch (err) {
      const typed = err as Error & { status?: number; code?: string };
      res.status(typed.status || 500).json({
        error: typed.message || 'Không thể phân tích bài hát bằng AI.',
        code: typed.code || 'AI_ERROR',
      });
    }
  });

  // Dedicated lyric timing synchronization endpoint
  app.post('/api/sync-lyrics', async (req, res) => {
    const { projectId, audioFilename, rawLyrics } = req.body as {
      projectId: string;
      audioFilename: string;
      rawLyrics: string;
    };

    try {
      const audioPath = safeResolveInProject(projectId, audioFilename);
      if (!fs.existsSync(audioPath)) {
        res.status(404).json({ error: 'Không tìm thấy file âm thanh trên máy chủ.' });
        return;
      }
      const info = await probeMediaInfo(audioPath);
      const compactPath = safeResolveInProject(projectId, `sync_${Date.now().toString(36)}.mp3`);
      try {
        await prepareAudioForGemini(audioPath, compactPath);
        const lyrics = await syncLyricsWithAudio(compactPath, String(rawLyrics || ''), info.duration);
        res.json({ lyrics });
      } finally {
        await fs.promises.rm(compactPath, { force: true }).catch(() => {});
      }
    } catch (err) {
      const typed = err as Error & { status?: number; code?: string };
      res.status(typed.status || 500).json({
        error: typed.message || 'Không thể đồng bộ lời bài hát.',
        code: typed.code || 'AI_ERROR',
      });
    }
  });

  // Generate single scene AI image via gemini-3.1-flash-lite-image
  app.post('/api/generate-scene-image', async (req, res) => {
    const { projectId, prompt, styleId = 'auto', aspectRatio = '16:9' } = req.body as {
      projectId: string;
      prompt: string;
      styleId?: MvStyleId;
      aspectRatio?: AspectRatio;
    };

    try {
      const dir = safeProjectDir(projectId);
      await fs.promises.mkdir(dir, { recursive: true });
      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'Vui lòng nhập mô tả hình ảnh cho cảnh quay.' });
        return;
      }
      const img = await generateSceneImageAi(prompt.trim(), styleId, aspectRatio);
      const ext = img.mimeType.includes('jpeg') ? '.jpg' : img.mimeType.includes('webp') ? '.webp' : '.png';
      const filename = `ai_scene_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}${ext}`;
      const fullPath = safeResolveInProject(projectId, filename);
      await fs.promises.writeFile(fullPath, img.data);

      res.json({
        filename,
        url: `/api/media/${projectId}/${filename}`,
      });
    } catch (err) {
      const typed = err as Error & { status?: number; code?: string };
      res.status(typed.status || 500).json({
        error: typed.message || 'Không thể tạo ảnh AI cho cảnh quay này.',
        code: typed.code || 'AI_IMAGE_ERROR',
      });
    }
  });

  // Export SRT / ASS subtitle file directly
  app.post('/api/export/subtitles', (req, res) => {
    const { format = 'srt', lyrics = [], subtitleSettings, songTitle = 'pita_mv' } = req.body as {
      format?: 'srt' | 'ass';
      lyrics: LyricLine[];
      subtitleSettings: SubtitleSettings;
      songTitle?: string;
    };

    const baseName = sanitizeDownloadFilename(songTitle);
    if (format === 'ass' && subtitleSettings) {
      const ass = buildAssContent(lyrics, subtitleSettings, 1920, 1080);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.ass"`);
      res.send(ass);
      return;
    }

    const srt = buildSrtContent(lyrics);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.srt"`);
    res.send(srt);
  });

  // Start real FFmpeg MP4 H.264 render job
  app.post('/api/export', async (req, res) => {
    try {
      const {
        projectId,
        audioFilename,
        beatFilename,
        songTitle = 'PITA MV',
        artistName = '',
        scenes = [],
        lyrics = [],
        subtitleSettings,
        overlaySettings,
        options,
      } = req.body as {
        projectId: string;
        audioFilename: string;
        beatFilename?: string;
        songTitle?: string;
        artistName?: string;
        scenes: SceneItem[];
        lyrics: LyricLine[];
        subtitleSettings: SubtitleSettings;
        overlaySettings: OverlaySettings;
        options: ExportOptions;
      };

      const projectDir = safeProjectDir(projectId);
      const targetAudioFile =
        options?.audioSource === 'beat' && beatFilename ? beatFilename : audioFilename;
      const audioPath = safeResolveInProject(projectId, targetAudioFile);
      if (!fs.existsSync(audioPath)) {
        res.status(404).json({ error: 'Không tìm thấy file âm thanh gốc để xuất video.' });
        return;
      }

      if (!Array.isArray(scenes) || scenes.length === 0) {
        res.status(400).json({ error: 'Vui lòng tạo ít nhất 1 cảnh quay trước khi xuất video.' });
        return;
      }

      // Resolve local paths for every scene image (either project upload/AI or bundled curated asset)
      const resolvedScenes: Array<SceneItem & { localImagePath: string }> = [];
      for (const scene of scenes) {
        let localPath: string | null = null;
        if (scene.imageFilename) {
          const candidate = safeResolveInProject(projectId, scene.imageFilename);
          if (fs.existsSync(candidate)) {
            localPath = candidate;
          }
        }
        if (!localPath && scene.imageUrl?.startsWith('/api/media/')) {
          const parts = scene.imageUrl.split('/');
          const fname = parts[parts.length - 1];
          if (fname) {
            const candidate = safeResolveInProject(projectId, fname);
            if (fs.existsSync(candidate)) {
              localPath = candidate;
            }
          }
        }
        if (!localPath) {
          localPath = resolveCuratedImagePath(scene.imageUrl);
        }
        if (!localPath) {
          res.status(400).json({ error: `Không tìm thấy ảnh cho cảnh "${scene.title}". Vui lòng chọn lại ảnh.` });
          return;
        }
        resolvedScenes.push({ ...scene, localImagePath: localPath });
      }

      const audioInfo = await probeMediaInfo(audioPath);
      const jobId = `job_${randomUUID().replace(/-/g, '').slice(0, 14)}`;
      const cleanName = sanitizeDownloadFilename(songTitle);
      const outFilename = `${cleanName}_${options.resolution}_${options.aspectRatio.replace(':', 'x')}_${Date.now().toString(36)}.mp4`;
      const outPath = safeResolveInProject(projectId, outFilename);

      const job: ExportJob = {
        id: jobId,
        projectId,
        status: 'queued',
        progress: 0,
        stageLabel: 'Đang chuẩn bị tiến trình dựng FFmpeg...',
        elapsedSeconds: 0,
        etaSeconds: null,
        resolution: options.resolution,
        aspectRatio: options.aspectRatio,
        outputFilename: outFilename,
        createdAt: Date.now(),
      };
      exportJobs.set(jobId, job);

      // Respond immediately with jobId and run FFmpeg asynchronously
      res.json({ jobId, job });

      const startMs = Date.now();
      (async () => {
        try {
          job.status = 'rendering_scenes';
          const result = await renderMusicVideo({
            projectDir,
            audioPath,
            audioDuration: audioInfo.duration,
            songTitle: String(songTitle || 'PITA MV'),
            artistName: String(artistName || ''),
            scenes: resolvedScenes,
            lyrics: Array.isArray(lyrics) ? lyrics : [],
            subtitleSettings,
            overlaySettings,
            options,
            outputPath: outPath,
            onProgress: ({ progress, stageLabel, etaSeconds }) => {
              job.progress = progress;
              job.stageLabel = stageLabel;
              job.etaSeconds = etaSeconds;
              job.elapsedSeconds = Math.round((Date.now() - startMs) / 1000);
              if (progress >= 60 && progress < 98) {
                job.status = 'compositing';
              } else if (progress >= 98) {
                job.status = 'verifying';
              }
            },
            onProcess: (proc) => {
              activeProcesses.set(jobId, proc);
            },
            isCancelled: () => cancelledJobs.has(jobId),
          });

          activeProcesses.delete(jobId);
          if (cancelledJobs.has(jobId)) {
            cancelledJobs.delete(jobId);
            job.status = 'cancelled';
            job.stageLabel = 'Đã hủy xuất video.';
            await fs.promises.rm(outPath, { force: true }).catch(() => {});
            return;
          }

          job.status = 'completed';
          job.progress = 100;
          job.stageLabel = 'Xuất video MP4 H.264 hoàn tất!';
          job.elapsedSeconds = Math.round((Date.now() - startMs) / 1000);
          job.etaSeconds = 0;
          job.fileSizeBytes = result.fileSizeBytes;
          job.verifiedDuration = result.verifiedDuration;
          job.outputUrl = `/api/media/${projectId}/${outFilename}`;
          job.downloadUrl = `/api/download-file/${projectId}/${encodeURIComponent(outFilename)}`;
        } catch (err) {
          activeProcesses.delete(jobId);
          await fs.promises.rm(outPath, { force: true }).catch(() => {});
          if (cancelledJobs.has(jobId)) {
            cancelledJobs.delete(jobId);
            job.status = 'cancelled';
            job.stageLabel = 'Đã hủy xuất video.';
          } else {
            job.status = 'failed';
            job.error = err instanceof Error ? err.message : 'Lỗi không xác định khi xuất video MP4.';
            job.stageLabel = 'Xuất video thất bại';
          }
        }
      })();
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Không thể khởi tạo tiến trình xuất video.' });
    }
  });

  app.get('/api/export/:jobId', (req, res) => {
    const job = exportJobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tiến trình xuất video.' });
      return;
    }
    res.json(job);
  });

  app.delete('/api/export/:jobId', (req, res) => {
    const jobId = req.params.jobId;
    const job = exportJobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Không tìm thấy tiến trình.' });
      return;
    }
    cancelledJobs.add(jobId);
    const proc = activeProcesses.get(jobId);
    if (proc) {
      proc.kill('SIGTERM');
    }
    job.status = 'cancelled';
    job.stageLabel = 'Đang hủy xuất video...';
    res.json({ ok: true });
  });

  // Stream audio / image / rendered MP4 with full HTTP Range support (for iPhone/Android/Safari seeking)
  app.get('/api/media/:projectId/:filename', (req, res) => {
    try {
      const filePath = safeResolveInProject(req.params.projectId, req.params.filename);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Không tìm thấy file.' });
        return;
      }
      const stat = fs.statSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.mp4': 'video/mp4',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.aac': 'audio/aac',
        '.ogg': 'audio/ogg',
        '.flac': 'audio/flac',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp',
      };
      const contentType = mimeMap[ext] || 'application/octet-stream';
      const range = req.headers.range;

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
        if (start >= stat.size || end >= stat.size || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
          return;
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': contentType,
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': stat.size,
          'Accept-Ranges': 'bytes',
          'Content-Type': contentType,
        });
        fs.createReadStream(filePath).pipe(res);
      }
    } catch {
      res.status(400).json({ error: 'Yêu cầu file không hợp lệ.' });
    }
  });

  // Shared Range-capable MP4 streamer (supports HEAD + 206 Partial Content for reliable mobile & chunked downloads)
  function sendMp4File(
    req: express.Request,
    res: express.Response,
    filePath: string,
    downloadName: string,
    asAttachment: boolean
  ) {
    const stat = fs.statSync(filePath);
    const baseName = path.basename(downloadName);
    const asciiName = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const encodedName = encodeURIComponent(baseName);

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Content-Disposition, Accept-Ranges');
    if (asAttachment) {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
      );
    }

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(stat.size - 1, parseInt(match[2], 10)) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start >= stat.size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(stat.size));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  // List already-exported MP4 videos on disk (survives refreshes & server restarts)
  app.get('/api/exports', async (_req, res) => {
    try {
      const entries = await fs.promises.readdir(STORAGE_ROOT, { withFileTypes: true });
      const items: Array<{
        projectId: string;
        filename: string;
        sizeBytes: number;
        createdAt: number;
        outputUrl: string;
        downloadUrl: string;
      }> = [];

      for (const entry of entries) {
        if (!entry.isDirectory() || !isValidId(entry.name)) continue;
        const projDir = path.join(STORAGE_ROOT, entry.name);
        let files: fs.Dirent[] = [];
        try {
          files = await fs.promises.readdir(projDir, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const f of files) {
          if (!f.isFile() || !f.name.toLowerCase().endsWith('.mp4')) continue;
          const full = path.join(projDir, f.name);
          try {
            const stat = await fs.promises.stat(full);
            if (stat.size < 1024) continue;
            items.push({
              projectId: entry.name,
              filename: f.name,
              sizeBytes: stat.size,
              createdAt: stat.mtimeMs,
              outputUrl: `/api/media/${entry.name}/${encodeURIComponent(f.name)}`,
              downloadUrl: `/api/download-file/${entry.name}/${encodeURIComponent(f.name)}`,
            });
          } catch {
            // skip unreadable file
          }
        }
      }

      items.sort((a, b) => b.createdAt - a.createdAt);
      res.json({ exports: items.slice(0, 12) });
    } catch {
      res.json({ exports: [] });
    }
  });

  // Stateless direct MP4 download (never breaks after page refresh or server restart)
  app.get('/api/download-file/:projectId/:filename', (req, res) => {
    try {
      const filename = path.basename(req.params.filename || '');
      if (!filename.toLowerCase().endsWith('.mp4')) {
        res.status(400).json({ error: 'Chỉ hỗ trợ tải file MP4.' });
        return;
      }
      const filePath = safeResolveInProject(req.params.projectId, filename);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'File video không còn tồn tại trên máy chủ.' });
        return;
      }
      sendMp4File(req, res, filePath, filename, true);
    } catch {
      res.status(400).json({ error: 'Yêu cầu tải file không hợp lệ.' });
    }
  });

  // Direct audio (extracted karaoke beat MP3) attachment download
  app.get('/api/download-audio/:projectId/:filename', (req, res) => {
    try {
      const filename = path.basename(req.params.filename || '');
      const ext = path.extname(filename).toLowerCase();
      if (!audioAllowedExts.has(ext)) {
        res.status(400).json({ error: 'Chỉ hỗ trợ tải file âm thanh hợp lệ.' });
        return;
      }
      const filePath = safeResolveInProject(req.params.projectId, filename);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'File beat không còn tồn tại trên máy chủ.' });
        return;
      }
      const stat = fs.statSync(filePath);
      const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', ext === '.mp3' ? 'audio/mpeg' : 'application/octet-stream');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(400).json({ error: 'Yêu cầu tải file beat không hợp lệ.' });
    }
  });

  // Download finished MP4 directly as attachment (optimized for iPhone, iPad, Android, Windows & macOS)
  app.get('/api/download/:jobId', (req, res) => {
    const job = exportJobs.get(req.params.jobId);
    if (!job || job.status !== 'completed' || !job.outputFilename) {
      res.status(404).json({ error: 'Video chưa sẵn sàng để tải về. Vui lòng chọn video trong danh sách đã xuất.' });
      return;
    }
    try {
      const filePath = safeResolveInProject(job.projectId, job.outputFilename);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'File video không còn tồn tại trên máy chủ.' });
        return;
      }
      sendMp4File(req, res, filePath, job.outputFilename, true);
    } catch {
      res.status(400).json({ error: 'Không thể tải file video.' });
    }
  });

  // Mount Vite middleware in dev or serve built static files in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // In Vite 8 middleware mode, /@vite/client still tries to open a WebSocket to port 24678
    // even when hmr/ws are disabled, causing "WebSocket closed without opened." behind proxies.
    // Serve the real client module (keeping updateStyle/removeStyle/exports) with auto-connect disabled.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in Express middleware mode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PITA MV STUDIO server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PITA MV STUDIO server:', err);
  process.exit(1);
});

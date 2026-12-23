import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import {
  CURATED_BACKDROPS,
  MV_STYLES,
  pickBackdropForStyle,
} from '../src/shared/constants.ts';
import type {
  AspectRatio,
  ColorGradeType,
  LyricLine,
  MotionType,
  MvStyleId,
  SceneItem,
  SongAnalysis,
  SongSectionType,
  TransitionType,
} from '../src/shared/types.ts';

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY chưa được cấu hình trên máy chủ. Vui lòng kiểm tra Settings > Secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

const VALID_SECTIONS: SongSectionType[] = [
  'Intro',
  'Verse',
  'Pre-Chorus',
  'Chorus',
  'Bridge',
  'Drop',
  'Outro',
];
const VALID_MOTIONS: MotionType[] = [
  'zoom_in',
  'zoom_out',
  'pan_left',
  'pan_right',
  'tilt_up',
  'ken_burns_dramatic',
];
const VALID_TRANSITIONS: TransitionType[] = [
  'fade',
  'dissolve',
  'fadeblack',
  'wipeleft',
  'wiperight',
  'slideleft',
  'circleopen',
];
const VALID_GRADES: ColorGradeType[] = [
  'none',
  'cinematic_warm',
  'moody_purple',
  'melancholy_blue',
  'golden_hour',
  'noir',
  'vivid_pop',
];
const VALID_STYLE_IDS = MV_STYLES.filter((s) => s.id !== 'auto').map((s) => s.id) as Exclude<
  MvStyleId,
  'auto'
>[];

function clamp(num: number, min: number, max: number): number {
  return Math.min(Math.max(Number.isFinite(num) ? num : min, min), max);
}

function round2(num: number): number {
  return Math.round(num * 100) / 100;
}

function extractGeminiError(err: unknown): { message: string; code: string; status: number } {
  const anyErr = err as { status?: number; code?: string | number; message?: string };
  const msg = String(anyErr?.message ?? err ?? 'Lỗi không xác định khi gọi AI');
  const lower = msg.toLowerCase();
  const status = Number(anyErr?.status) || 500;

  if (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('429') ||
    lower.includes('billing') ||
    lower.includes('paid')
  ) {
    return {
      status: 429,
      code: 'PAID_KEY_REQUIRED',
      message:
        'Tính năng này vượt hạn mức miễn phí hoặc yêu cầu khóa API Gemini có trả phí. Vui lòng kiểm tra Settings > Secrets.',
    };
  }
  if (lower.includes('permission_denied') || lower.includes('403') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message: 'Khóa API Gemini không hợp lệ hoặc chưa đủ quyền. Vui lòng kiểm tra lại trong Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    code: 'AI_ERROR',
    message: msg,
  };
}

export interface AnalyzeRequest {
  compactAudioPath: string;
  songTitle: string;
  artistName: string;
  duration: number;
  selectedStyle: MvStyleId;
  rawLyrics: string;
}

export interface AnalyzeResponse {
  analysis: SongAnalysis;
  scenes: SceneItem[];
  lyrics: LyricLine[];
}

export async function analyzeSongAndBuildScript(req: AnalyzeRequest): Promise<AnalyzeResponse> {
  const ai = getAiClient();
  const audioBuffer = await fs.promises.readFile(req.compactAudioPath);
  const audioBase64 = audioBuffer.toString('base64');

  const styleMeta = MV_STYLES.find((s) => s.id === req.selectedStyle) ?? MV_STYLES[0];
  const targetSceneCount = clamp(Math.round(req.duration / 10), 6, 18);
  const hasLyrics = req.rawLyrics.trim().length > 0;

  const systemInstruction = `Bạn là đạo diễn hình ảnh MV âm nhạc chuyên nghiệp của PITA MV STUDIO.
Nhiệm vụ của bạn là lắng nghe toàn bộ bản nhạc âm thanh đính kèm (tổng thời lượng chính xác: ${req.duration.toFixed(2)} giây) và xây dựng kịch bản MV hoàn chỉnh bằng tiếng Việt cùng prompt tạo hình ảnh tiếng Anh giàu chất điện ảnh.

Quy tắc bắt buộc:
- Phân tích thực tế giai điệu, cao trào, nhịp độ BPM, cảm xúc, và các đoạn Intro, Verse, Pre-Chorus, Chorus, Bridge, Drop, Outro theo đúng thời lượng ${req.duration.toFixed(2)} giây.
- Tạo đúng khoảng ${targetSceneCount} cảnh quay liên tiếp phủ kín toàn bộ bài hát từ 0.00 đến ${req.duration.toFixed(2)} giây, không bỏ trống, không chồng lấp bất hợp lý.
- Mỗi cảnh quay chọn backdropIndex (0 đến ${CURATED_BACKDROPS.length - 1}) phù hợp nhất từ danh sách bối cảnh điện ảnh:
  0: Phố mưa Sài Gòn đêm (buồn, lãng mạn, tâm trạng)
  1: Cửa sổ đêm mưa (thất tình, chia tay, diễn xuất)
  2: Hồ sương bình minh Đà Lạt (thiên nhiên, mơ màng, tự sự)
  3: Biển hoàng hôn vàng ấm (hạnh phúc, tươi sáng, lãng mạn)
  4: Sân thượng nhìn thành phố đêm (cô đơn, chill, sâu lắng)
  5: Sân khấu ánh sáng tím – vàng (remix, cao trào, sôi động)
- Mỗi cảnh quay phải có imagePrompt bằng tiếng Anh chi tiết (ánh sáng, góc máy, cảm xúc, ống kính 35mm, không chứa chữ hay watermark).
- ${
    hasLyrics
      ? 'Người dùng đã cung cấp lời bài hát. Hãy chia từng câu lời bài hát ngắn gọn và đồng bộ thời gian startTime/endTime khớp với nhịp hát trong bản nhạc (giây). Không tự bịa thêm câu không có trong lời.'
      : 'Người dùng không cung cấp lời bài hát. Trả về mảng lyrics rỗng [].'
  }
- Phải trả về JSON thuần hợp lệ đúng schema.`;

  const userPrompt = `Tên bài hát: "${req.songTitle || 'Chưa đặt tên'}"
Nghệ sĩ: "${req.artistName || 'Không rõ'}"
Tổng thời lượng: ${req.duration.toFixed(2)} giây
Phong cách người dùng chọn: ${styleMeta.id} — ${styleMeta.name} (${styleMeta.shortDesc})
${hasLyrics ? `\nLời bài hát người dùng cung cấp:\n${req.rawLyrics.trim()}` : '\n(Không có lời bài hát)'}

Hãy nghe kỹ âm thanh và trả về phân tích bài hát, danh sách cảnh quay từ 0s đến ${req.duration.toFixed(2)}s${hasLyrics ? ', và bảng thời gian lời bài hát.' : '.'}`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: [
        {
          type: 'audio',
          mime_type: 'audio/mpeg',
          data: audioBase64,
        },
        {
          type: 'text',
          text: userPrompt,
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            analysis: {
              type: 'object',
              properties: {
                recommendedStyle: {
                  type: 'string',
                  enum: VALID_STYLE_IDS,
                },
                styleReason: { type: 'string' },
                moodSummary: { type: 'string' },
                tempoBpm: { type: 'number' },
                energyLevel: { type: 'string' },
                climaxTime: { type: 'number' },
                colorPalette: {
                  type: 'array',
                  items: { type: 'string' },
                },
                storyArc: { type: 'string' },
                sections: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      type: { type: 'string', enum: VALID_SECTIONS },
                      label: { type: 'string' },
                      startTime: { type: 'number' },
                      endTime: { type: 'number' },
                      energy: { type: 'number' },
                      mood: { type: 'string' },
                    },
                    required: ['type', 'label', 'startTime', 'endTime', 'energy', 'mood'],
                  },
                },
              },
              required: [
                'recommendedStyle',
                'styleReason',
                'moodSummary',
                'tempoBpm',
                'energyLevel',
                'climaxTime',
                'colorPalette',
                'storyArc',
                'sections',
              ],
            },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  section: { type: 'string', enum: VALID_SECTIONS },
                  startTime: { type: 'number' },
                  endTime: { type: 'number' },
                  descriptionVi: { type: 'string' },
                  imagePrompt: { type: 'string' },
                  backdropIndex: { type: 'integer' },
                  motion: { type: 'string', enum: VALID_MOTIONS },
                  transition: { type: 'string', enum: VALID_TRANSITIONS },
                  colorGrade: { type: 'string', enum: VALID_GRADES },
                  lightingNote: { type: 'string' },
                },
                required: [
                  'title',
                  'section',
                  'startTime',
                  'endTime',
                  'descriptionVi',
                  'imagePrompt',
                  'backdropIndex',
                  'motion',
                  'transition',
                  'colorGrade',
                  'lightingNote',
                ],
              },
            },
            lyrics: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  startTime: { type: 'number' },
                  endTime: { type: 'number' },
                },
                required: ['text', 'startTime', 'endTime'],
              },
            },
          },
          required: ['analysis', 'scenes', 'lyrics'],
        },
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      throw new Error('AI không trả về dữ liệu kịch bản. Vui lòng thử lại.');
    }

    const parsed = JSON.parse(rawJson) as {
      analysis: SongAnalysis;
      scenes: Array<{
        title: string;
        section: SongSectionType;
        startTime: number;
        endTime: number;
        descriptionVi: string;
        imagePrompt: string;
        backdropIndex?: number;
        motion: MotionType;
        transition: TransitionType;
        colorGrade: ColorGradeType;
        lightingNote: string;
      }>;
      lyrics?: Array<{ text: string; startTime: number; endTime: number }>;
    };

    const effectiveStyle =
      req.selectedStyle === 'auto'
        ? VALID_STYLE_IDS.includes(parsed.analysis?.recommendedStyle)
          ? parsed.analysis.recommendedStyle
          : 'sad_love'
        : req.selectedStyle;

    // Normalize sections
    const sections = (parsed.analysis?.sections ?? [])
      .map((s) => ({
        type: VALID_SECTIONS.includes(s.type) ? s.type : 'Verse',
        label: s.label || s.type,
        startTime: round2(clamp(s.startTime, 0, req.duration)),
        endTime: round2(clamp(s.endTime, 0, req.duration)),
        energy: clamp(Math.round(s.energy || 5), 1, 10),
        mood: s.mood || 'Sâu lắng',
      }))
      .filter((s) => s.endTime > s.startTime)
      .sort((a, b) => a.startTime - b.startTime);

    const analysis: SongAnalysis = {
      recommendedStyle: VALID_STYLE_IDS.includes(parsed.analysis?.recommendedStyle)
        ? parsed.analysis.recommendedStyle
        : effectiveStyle,
      styleReason: parsed.analysis?.styleReason || 'Phù hợp với giai điệu và nhịp độ bài hát.',
      moodSummary: parsed.analysis?.moodSummary || 'Cảm xúc điện ảnh sâu lắng.',
      tempoBpm: clamp(Math.round(parsed.analysis?.tempoBpm || 92), 50, 200),
      energyLevel: parsed.analysis?.energyLevel || 'Trung bình',
      climaxTime: round2(clamp(parsed.analysis?.climaxTime || req.duration * 0.65, 0, req.duration)),
      colorPalette:
        Array.isArray(parsed.analysis?.colorPalette) && parsed.analysis.colorPalette.length > 0
          ? parsed.analysis.colorPalette.slice(0, 5)
          : ['#0B0A10', '#5B21B6', '#E5C07B'],
      storyArc: parsed.analysis?.storyArc || 'Hành trình cảm xúc phát triển theo từng đoạn nhạc.',
      sections:
        sections.length > 0
          ? sections
          : [
              {
                type: 'Intro',
                label: 'Intro mở đầu',
                startTime: 0,
                endTime: round2(req.duration * 0.15),
                energy: 4,
                mood: 'Mở màn',
              },
              {
                type: 'Verse',
                label: 'Verse chính',
                startTime: round2(req.duration * 0.15),
                endTime: round2(req.duration * 0.5),
                energy: 6,
                mood: 'Kể chuyện',
              },
              {
                type: 'Chorus',
                label: 'Điệp khúc cao trào',
                startTime: round2(req.duration * 0.5),
                endTime: round2(req.duration * 0.85),
                energy: 9,
                mood: 'Bùng nổ cảm xúc',
              },
              {
                type: 'Outro',
                label: 'Outro lắng đọng',
                startTime: round2(req.duration * 0.85),
                endTime: round2(req.duration),
                energy: 3,
                mood: 'Kết thúc',
              },
            ],
    };

    // Normalize scenes to seamlessly span exact [0, duration]
    const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes.filter((s) => s && s.title) : [];
    const safeCount = Math.max(rawScenes.length, 1);
    let cursor = 0;
    const scenes: SceneItem[] = (rawScenes.length > 0 ? rawScenes : [
      {
        title: 'Mở đầu điện ảnh',
        section: 'Intro' as SongSectionType,
        startTime: 0,
        endTime: req.duration,
        descriptionVi: 'Không gian mở đầu giàu cảm xúc hòa theo giai điệu.',
        imagePrompt: 'Atmospheric cinematic music video scene, soft violet and gold lighting, 35mm film grain',
        backdropIndex: 0,
        motion: 'zoom_in' as MotionType,
        transition: 'fade' as TransitionType,
        colorGrade: 'moody_purple' as ColorGradeType,
        lightingNote: 'Ánh sáng ngược dịu nhẹ',
      },
    ]).map((s, idx) => {
      const remainingScenes = safeCount - idx;
      const startTime = round2(cursor);
      let endTime: number;
      if (idx === safeCount - 1) {
        endTime = round2(req.duration);
      } else {
        const proposed = Number(s.endTime) > startTime + 2 ? Number(s.endTime) : startTime + (req.duration - startTime) / remainingScenes;
        const maxAllowed = req.duration - (remainingScenes - 1) * 2.5;
        endTime = round2(clamp(proposed, startTime + 2.5, Math.max(startTime + 2.5, maxAllowed)));
      }
      cursor = endTime;
      const duration = round2(Math.max(1.5, endTime - startTime));
      const backdropIdx =
        typeof s.backdropIndex === 'number' && s.backdropIndex >= 0 && s.backdropIndex < CURATED_BACKDROPS.length
          ? s.backdropIndex
          : -1;
      const chosenBackdrop =
        backdropIdx >= 0 ? CURATED_BACKDROPS[backdropIdx] : pickBackdropForStyle(effectiveStyle, idx);

      return {
        id: `scene-${idx + 1}-${Date.now().toString(36)}`,
        title: s.title || `Cảnh ${idx + 1}`,
        section: VALID_SECTIONS.includes(s.section) ? s.section : 'Verse',
        startTime,
        endTime,
        duration,
        descriptionVi: s.descriptionVi || 'Cảnh quay điện ảnh đồng bộ cảm xúc bài hát.',
        imagePrompt:
          s.imagePrompt ||
          `Cinematic music video frame for ${styleMeta.promptStyle}, moody lighting, 35mm anamorphic film`,
        imageUrl: chosenBackdrop.url,
        imageSource: 'preset',
        motion: VALID_MOTIONS.includes(s.motion) ? s.motion : VALID_MOTIONS[idx % VALID_MOTIONS.length],
        transition: VALID_TRANSITIONS.includes(s.transition) ? s.transition : 'fade',
        transitionDuration: 0.8,
        colorGrade: VALID_GRADES.includes(s.colorGrade) ? s.colorGrade : styleMeta.defaultGrade,
        lightingNote: s.lightingNote || 'Ánh sáng điện ảnh mềm',
      };
    });

    // Normalize lyrics
    let lyrics: LyricLine[] = [];
    if (hasLyrics) {
      const aiLyrics = Array.isArray(parsed.lyrics) ? parsed.lyrics.filter((l) => l && l.text?.trim()) : [];
      if (aiLyrics.length > 0) {
        lyrics = aiLyrics
          .map((l, idx) => {
            const st = round2(clamp(Number(l.startTime) || 0, 0, Math.max(0, req.duration - 0.5)));
            const et = round2(clamp(Number(l.endTime) || st + 3, st + 0.5, req.duration));
            return {
              id: `lyric-${idx + 1}-${Date.now().toString(36)}`,
              text: l.text.trim(),
              startTime: st,
              endTime: et,
            };
          })
          .sort((a, b) => a.startTime - b.startTime);
      } else {
        // Fallback uniform line distribution ONLY if AI returned empty lyrics despite user input
        const lines = req.rawLyrics
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const startOffset = Math.min(4, req.duration * 0.05);
        const usable = Math.max(1, req.duration - startOffset * 1.5);
        const step = usable / Math.max(lines.length, 1);
        lyrics = lines.map((text, idx) => ({
          id: `lyric-${idx + 1}-${Date.now().toString(36)}`,
          text,
          startTime: round2(startOffset + idx * step),
          endTime: round2(Math.min(req.duration, startOffset + (idx + 1) * step - 0.15)),
        }));
      }
    }

    return { analysis, scenes, lyrics };
  } catch (err) {
    const info = extractGeminiError(err);
    const wrapped = new Error(info.message) as Error & { code?: string; status?: number };
    wrapped.code = info.code;
    wrapped.status = info.status;
    throw wrapped;
  }
}

export async function syncLyricsWithAudio(
  compactAudioPath: string,
  rawLyrics: string,
  duration: number
): Promise<LyricLine[]> {
  const ai = getAiClient();
  const audioBuffer = await fs.promises.readFile(compactAudioPath);
  const audioBase64 = audioBuffer.toString('base64');

  const lines = rawLyrics
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return [];
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `Bạn là kỹ sư đồng bộ lời Karaoke chính xác. Hãy lắng nghe bài hát (thời lượng ${duration.toFixed(2)} giây) và căn thời gian startTime/endTime (giây) cho từng câu lời bài hát được cung cấp. Giữ nguyên văn từng câu lời, sắp xếp theo đúng thứ tự xuất hiện.`,
      input: [
        {
          type: 'audio',
          mime_type: 'audio/mpeg',
          data: audioBase64,
        },
        {
          type: 'text',
          text: `Danh sách ${lines.length} câu lời cần đồng bộ (0.00s đến ${duration.toFixed(2)}s):\n${lines
            .map((t, i) => `${i + 1}. ${t}`)
            .join('\n')}`,
        },
      ],
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              startTime: { type: 'number' },
              endTime: { type: 'number' },
            },
            required: ['text', 'startTime', 'endTime'],
          },
        },
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim() || '[]';
    const items = JSON.parse(rawJson) as Array<{ text: string; startTime: number; endTime: number }>;

    return items
      .filter((i) => i && i.text?.trim())
      .map((item, idx) => {
        const st = round2(clamp(Number(item.startTime) || 0, 0, Math.max(0, duration - 0.5)));
        const et = round2(clamp(Number(item.endTime) || st + 2.5, st + 0.5, duration));
        return {
          id: `lyric-sync-${idx + 1}-${Date.now().toString(36)}`,
          text: item.text.trim(),
          startTime: st,
          endTime: et,
        };
      })
      .sort((a, b) => a.startTime - b.startTime);
  } catch (err) {
    const info = extractGeminiError(err);
    const wrapped = new Error(info.message) as Error & { code?: string; status?: number };
    wrapped.code = info.code;
    wrapped.status = info.status;
    throw wrapped;
  }
}

export async function generateSceneImageAi(
  prompt: string,
  styleId: MvStyleId,
  aspectRatio: AspectRatio
): Promise<{ data: Buffer; mimeType: string }> {
  const ai = getAiClient();
  const styleMeta = MV_STYLES.find((s) => s.id === styleId) ?? MV_STYLES[0];
  const fullPrompt = `${prompt}. Visual style: ${styleMeta.promptStyle}. Ultra high quality music video still, cinematic lighting, rich atmosphere, absolutely no text, no subtitles, no watermark, no logos.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: fullPrompt,
      response_format: {
        type: 'image',
        aspect_ratio: aspectRatio === '9:16' ? '9:16' : aspectRatio === '1:1' ? '1:1' : '16:9',
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      throw new Error('Dịch vụ tạo ảnh AI không trả về dữ liệu ảnh.');
    }

    return {
      data: Buffer.from(img.data, 'base64'),
      mimeType: img.mime_type || 'image/png',
    };
  } catch (err) {
    const info = extractGeminiError(err);
    const wrapped = new Error(info.message) as Error & { code?: string; status?: number };
    wrapped.code = info.code;
    wrapped.status = info.status;
    throw wrapped;
  }
}

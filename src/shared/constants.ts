import type {
  AspectRatio,
  AudioEffectId,
  ColorGradeType,
  CuratedBackdrop,
  MotionType,
  MvStyleId,
  Resolution,
  SubtitleFont,
  TransitionType,
  WaveformMood,
  WaveformStyle,
} from './types.ts';

export interface MvStyleMeta {
  id: MvStyleId;
  name: string;
  shortDesc: string;
  promptStyle: string;
  defaultGrade: ColorGradeType;
  previewUrl: string;
}

export const CURATED_BACKDROPS: CuratedBackdrop[] = [
  {
    id: 'sad_rain_city',
    label: 'Phố mưa Sài Gòn đêm',
    moodTags: ['sad_love', 'lonely_mood', 'lyric_story', 'cinematic_acting'],
    url: '/src/assets/images/scene_sad_rain_city_1797922011948.jpg',
    description: 'Ánh đèn đường vàng ấm phản chiếu trên mặt đường ướt mưa và sắc tím đêm.',
  },
  {
    id: 'breakup_window',
    label: 'Cửa sổ đêm mưa tâm trạng',
    moodTags: ['breakup', 'sad_love', 'cinematic_acting', 'photorealistic_cinema'],
    url: '/src/assets/images/scene_breakup_window_1797922017338.jpg',
    description: 'Không gian trầm lắng nhìn qua ô kính đọng giọt mưa về phía ánh đèn xa.',
  },
  {
    id: 'nature_mist_lake',
    label: 'Hồ sương bình minh Đà Lạt',
    moodTags: ['nature_landscape', 'lyric_story', 'lonely_mood', 'animation_3d'],
    url: '/src/assets/images/scene_nature_mist_lake_1797922017173.jpg',
    description: 'Rừng thông mờ sương và mặt hồ phẳng lặng đón tia nắng vàng đầu ngày.',
  },
  {
    id: 'happy_golden_beach',
    label: 'Biển hoàng hôn vàng ấm',
    moodTags: ['happy_love', 'nature_landscape', 'photorealistic_cinema'],
    url: '/src/assets/images/scene_happy_golden_beach_1797922015943.jpg',
    description: 'Bãi biển ánh hoàng hôn rực rỡ, sắc tím hồng dịu dàng và năng lượng hạnh phúc.',
  },
  {
    id: 'lonely_rooftop_night',
    label: 'Sân thượng nhìn thành phố',
    moodTags: ['lonely_mood', 'sad_love', 'breakup', 'lyric_story'],
    url: '/src/assets/images/scene_lonely_rooftop_night_1797922016218.jpg',
    description: 'Ánh đèn thành phố đêm dưới bầu trời tím sẫm và ánh trăng khuyết lặng lẽ.',
  },
  {
    id: 'remix_stage_lights',
    label: 'Sân khấu ánh sáng Remix',
    moodTags: ['remix_energetic', 'animation_3d', 'cinematic_acting'],
    url: '/src/assets/images/scene_remix_stage_lights_1797922018279.jpg',
    description: 'Tia sáng sân khấu tím và vàng champagne cắt qua làn khói mờ đầy năng lượng.',
  },
];

export const MV_STYLES: MvStyleMeta[] = [
  {
    id: 'auto',
    name: 'AI tự chọn phong cách',
    shortDesc: 'Phân tích giai điệu và cảm xúc để chọn tông MV tối ưu.',
    promptStyle: 'cinematic music video matching song emotion and tempo',
    defaultGrade: 'moody_purple',
    previewUrl: CURATED_BACKDROPS[0].url,
  },
  {
    id: 'sad_love',
    name: 'MV tình yêu buồn',
    shortDesc: 'Mưa đêm, ánh đèn vàng mờ, khung hình giàu cảm xúc.',
    promptStyle: 'melancholic Vietnamese ballad romance, rain reflections, warm vintage streetlamps, soft bokeh, 35mm film grain',
    defaultGrade: 'melancholy_blue',
    previewUrl: CURATED_BACKDROPS[0].url,
  },
  {
    id: 'breakup',
    name: 'MV thất tình, chia tay',
    shortDesc: 'Góc máy cô đơn, tương phản lạnh – ấm, nhịp dựng lắng đọng.',
    promptStyle: 'heartbreak breakup cinema still, raindrops on glass window, moody twilight bedroom, lonely shadows, Kodak 500T look',
    defaultGrade: 'noir',
    previewUrl: CURATED_BACKDROPS[1].url,
  },
  {
    id: 'cinematic_acting',
    name: 'MV điện ảnh có diễn xuất',
    shortDesc: 'Bối cảnh phim truyện, chiều sâu ống kính, ánh sáng kịch tính.',
    promptStyle: 'dramatic cinematic narrative film still, expressive human silhouette, anamorphic lens flare, theatrical rim lighting',
    defaultGrade: 'cinematic_warm',
    previewUrl: CURATED_BACKDROPS[1].url,
  },
  {
    id: 'lyric_story',
    name: 'MV kể chuyện theo lời bài hát',
    shortDesc: 'Bám sát hình ảnh trong từng câu hát tạo mạch truyện liền lạc.',
    promptStyle: 'poetic storytelling music video frame directly illustrating lyrics, atmospheric depth, soft golden backlight',
    defaultGrade: 'cinematic_warm',
    previewUrl: CURATED_BACKDROPS[4].url,
  },
  {
    id: 'nature_landscape',
    name: 'MV phong cảnh thiên nhiên',
    shortDesc: 'Đồi thông, mặt hồ, mây trôi và ánh sáng bình minh.',
    promptStyle: 'breathtaking wide-angle nature landscape cinematography, morning mist, mirror lake, golden sunrise rays, 8k film still',
    defaultGrade: 'golden_hour',
    previewUrl: CURATED_BACKDROPS[2].url,
  },
  {
    id: 'lonely_mood',
    name: 'MV cô đơn, tâm trạng',
    shortDesc: 'Thành phố nửa đêm, sân thượng chill, tông tím đen huyền ảo.',
    promptStyle: 'introspective midnight city rooftop, deep obsidian and muted violet sky, solitary figure, lofi chill aesthetic',
    defaultGrade: 'moody_purple',
    previewUrl: CURATED_BACKDROPS[4].url,
  },
  {
    id: 'animation_3d',
    name: 'MV hoạt hình 3D',
    shortDesc: 'Thế giới 3D cách điệu lung linh, ánh sáng thể tích mềm mại.',
    promptStyle: 'stylized high-craft 3D animated cinema frame, painterly volumetric lighting, expressive atmospheric world, Pixar-grade render',
    defaultGrade: 'moody_purple',
    previewUrl: CURATED_BACKDROPS[2].url,
  },
  {
    id: 'photorealistic_cinema',
    name: 'MV điện ảnh chân thực',
    shortDesc: 'Màu phim Leica 35mm, hạt mịn tự nhiên, bố cục chuẩn rạp.',
    promptStyle: 'photorealistic live-action movie cinematography, Leica 35mm prime lens, rich natural textures, balanced film grading',
    defaultGrade: 'cinematic_warm',
    previewUrl: CURATED_BACKDROPS[3].url,
  },
  {
    id: 'happy_love',
    name: 'MV tình yêu hạnh phúc',
    shortDesc: 'Hoàng hôn vàng ấm, bãi biển rộng, năng lượng tươi sáng.',
    promptStyle: 'uplifting romantic golden hour cinema frame, sunlit coastal horizon, warm honey glow, dreamy lens bokeh, joyful mood',
    defaultGrade: 'golden_hour',
    previewUrl: CURATED_BACKDROPS[3].url,
  },
  {
    id: 'remix_energetic',
    name: 'MV remix sôi động',
    shortDesc: 'Ánh đèn sân khấu tím – vàng, nhịp chuyển cảnh nhanh theo beat.',
    promptStyle: 'dynamic electronic concert stage visual, volumetric purple and champagne-gold spotlights cutting through haze, glossy floor reflections',
    defaultGrade: 'vivid_pop',
    previewUrl: CURATED_BACKDROPS[5].url,
  },
];

export const MOTION_OPTIONS: { id: MotionType; label: string }[] = [
  { id: 'zoom_in', label: 'Phóng vào chậm' },
  { id: 'zoom_out', label: 'Thu ra chậm' },
  { id: 'pan_left', label: 'Lia sang trái' },
  { id: 'pan_right', label: 'Lia sang phải' },
  { id: 'tilt_up', label: 'Nâng góc lên' },
  { id: 'ken_burns_dramatic', label: 'Ken Burns mạnh' },
];

export const TRANSITION_OPTIONS: { id: TransitionType; label: string }[] = [
  { id: 'fade', label: 'Hòa mờ (Fade)' },
  { id: 'dissolve', label: 'Tan cảnh (Dissolve)' },
  { id: 'fadeblack', label: 'Chuyển qua đen' },
  { id: 'wipeleft', label: 'Gạt sang trái' },
  { id: 'wiperight', label: 'Gạt sang phải' },
  { id: 'slideleft', label: 'Trượt cảnh' },
  { id: 'circleopen', label: 'Mở vòng tròn' },
];

export const COLOR_GRADE_OPTIONS: { id: ColorGradeType; label: string }[] = [
  { id: 'cinematic_warm', label: 'Điện ảnh ấm' },
  { id: 'moody_purple', label: 'Tím tâm trạng' },
  { id: 'melancholy_blue', label: 'Xanh mưa buồn' },
  { id: 'golden_hour', label: 'Hoàng hôn vàng' },
  { id: 'noir', label: 'Trắng đen Noir' },
  { id: 'vivid_pop', label: 'Rực rỡ Remix' },
  { id: 'none', label: 'Màu gốc' },
];

export const FONT_OPTIONS: { id: SubtitleFont; label: string; sampleClass: string }[] = [
  { id: 'Noto Sans', label: 'Noto Sans (Hiện đại)', sampleClass: 'font-sans' },
  { id: 'Noto Serif', label: 'Noto Serif (Trữ tình)', sampleClass: 'font-serif' },
  { id: 'DejaVu Sans', label: 'DejaVu Sans (Đậm rõ)', sampleClass: 'font-sans' },
  { id: 'JetBrains Mono', label: 'JetBrains Mono (Tối giản)', sampleClass: 'font-mono' },
];

export const ASPECT_RATIO_OPTIONS: {
  id: AspectRatio;
  label: string;
  platform: string;
}[] = [
  { id: '16:9', label: '16:9 Ngang', platform: 'YouTube / TV' },
  { id: '9:16', label: '9:16 Dọc', platform: 'TikTok / Shorts' },
  { id: '1:1', label: '1:1 Vuông', platform: 'Facebook / Feed' },
];

export const RESOLUTION_OPTIONS: {
  id: Resolution;
  label: string;
  note: string;
}[] = [
  { id: '720p', label: '720p HD', note: 'Xuất nhanh, gọn nhẹ' },
  { id: '1080p', label: '1080p Full HD', note: 'Khuyên dùng cho YouTube & TikTok' },
  { id: '4k', label: '4K Ultra HD', note: 'Siêu nét (xử lý lâu hơn)' },
];

export function getDimensions(resolution: Resolution, aspectRatio: AspectRatio): { width: number; height: number } {
  if (resolution === '4k') {
    if (aspectRatio === '16:9') return { width: 3840, height: 2160 };
    if (aspectRatio === '9:16') return { width: 2160, height: 3840 };
    return { width: 2160, height: 2160 };
  }
  if (resolution === '1080p') {
    if (aspectRatio === '16:9') return { width: 1920, height: 1080 };
    if (aspectRatio === '9:16') return { width: 1080, height: 1920 };
    return { width: 1080, height: 1080 };
  }
  // 720p
  if (aspectRatio === '16:9') return { width: 1280, height: 720 };
  if (aspectRatio === '9:16') return { width: 720, height: 1280 };
  return { width: 720, height: 720 };
}

export function pickBackdropForStyle(styleId: MvStyleId, index: number): CuratedBackdrop {
  const matching =
    styleId === 'auto'
      ? CURATED_BACKDROPS
      : CURATED_BACKDROPS.filter((b) => b.moodTags.includes(styleId));
  const pool = matching.length > 0 ? matching : CURATED_BACKDROPS;
  // Rotate through matching first, then include entire pool for variety across scenes
  if (index < pool.length) {
    return pool[index];
  }
  return CURATED_BACKDROPS[index % CURATED_BACKDROPS.length];
}

export const WAVEFORM_STYLE_OPTIONS: {
  id: WaveformStyle;
  label: string;
  desc: string;
}[] = [
  { id: 'bars_chill', label: 'Cột sóng Chill', desc: 'Cột đối xứng mềm mại kiểu Lofi / Ballad' },
  { id: 'mirror_wave', label: 'Sóng đối xứng', desc: 'Dải sóng đầy đặn lan theo nhịp trống' },
  { id: 'silk_line', label: 'Dải lụa mềm', desc: 'Đường sáng thanh mảnh giàu chất thơ' },
  { id: 'pulse_glow', label: 'Vòng hào quang', desc: 'Quầng sáng tròn rung theo cao trào' },
  { id: 'neon_spectrum', label: 'Phổ tần Neon', desc: 'Sóng màu rực rỡ nhiều tầng hợp Remix' },
  { id: 'vinyl_orbit', label: 'Đĩa than & quỹ đạo', desc: 'Vòng đĩa xoay cùng tia sóng bay quanh' },
  { id: 'dual_horizon', label: 'Chân trời sóng đôi', desc: 'Hai dải sóng chạy trên dưới khung hình' },
  { id: 'star_equalizer', label: 'Mưa sao Equalizer', desc: 'Thanh LED nấc sáng có đỉnh rơi mượt' },
];

export const AUDIO_EFFECT_OPTIONS: {
  id: AudioEffectId;
  label: string;
  desc: string;
  category: 'karaoke' | 'chill' | 'remix' | 'studio';
}[] = [
  { id: 'none', label: 'Âm thanh gốc', desc: 'Giữ nguyên chất âm ban đầu', category: 'studio' },
  { id: 'karaoke_echo', label: 'Vang Karaoke', desc: 'Tiếng vang sân khấu ấm, hợp hát live', category: 'karaoke' },
  { id: 'studio_master', label: 'Rõ nét phòng thu', desc: 'Cân bằng sáng tiếng, nén mượt đều âm', category: 'studio' },
  { id: 'bass_boost', label: 'Tăng Bass / Club', desc: 'Dải trầm mạnh mẽ, lực đập chắc hơn', category: 'remix' },
  { id: 'reverb_hall', label: 'Vang Hall sâu', desc: 'Không gian hội trường rộng lắng đọng', category: 'chill' },
  { id: 'slowed_reverb', label: 'Slowed + Reverb', desc: 'Chậm lại 10% + vang chill kiểu TikTok', category: 'chill' },
  { id: 'nightcore', label: 'Sôi động / Nhanh', desc: 'Tăng tốc 14% trẻ trung, bắt tai', category: 'remix' },
  { id: 'wide_8d', label: 'Âm thanh vòm 8D', desc: 'Xoay trái phải quanh đầu khi đeo tai nghe', category: 'remix' },
  { id: 'vinyl_lofi', label: 'Lofi đĩa than', desc: 'Lọc ấm hoài niệm kèm rung băng nhẹ', category: 'chill' },
  { id: 'vocal_clarity', label: 'Ấm & sáng tiếng', desc: 'Làm nổi chi tiết nhạc cụ Acoustic', category: 'studio' },
];

export interface WaveformPalette {
  id: Exclude<WaveformMood, 'auto'>;
  label: string;
  primary: string;
  secondary: string;
  glow: string; // rgba template with __A__
  glowSecondary: string; // rgba template with __A__
}

export const WAVEFORM_PALETTES: Record<Exclude<WaveformMood, 'auto'>, WaveformPalette> = {
  sad_violet: {
    id: 'sad_violet',
    label: 'Tím đêm tâm trạng',
    primary: '#A78BFA',
    secondary: '#E5C07B',
    glow: 'rgba(124, 58, 237, __A__)',
    glowSecondary: 'rgba(229, 192, 123, __A__)',
  },
  rain_blue: {
    id: 'rain_blue',
    label: 'Xanh mưa buồn',
    primary: '#60A5FA',
    secondary: '#C4B5FD',
    glow: 'rgba(59, 130, 246, __A__)',
    glowSecondary: 'rgba(167, 139, 250, __A__)',
  },
  warm_gold: {
    id: 'warm_gold',
    label: 'Vàng ấm hoài niệm',
    primary: '#E5C07B',
    secondary: '#FDE68A',
    glow: 'rgba(229, 192, 123, __A__)',
    glowSecondary: 'rgba(245, 158, 11, __A__)',
  },
  sunset_rose: {
    id: 'sunset_rose',
    label: 'Hồng hoàng hôn',
    primary: '#F472B6',
    secondary: '#FCD34D',
    glow: 'rgba(244, 114, 182, __A__)',
    glowSecondary: 'rgba(252, 211, 77, __A__)',
  },
  remix_neon: {
    id: 'remix_neon',
    label: 'Tím vàng Remix',
    primary: '#C084FC',
    secondary: '#FACC15',
    glow: 'rgba(192, 132, 252, __A__)',
    glowSecondary: 'rgba(250, 204, 21, __A__)',
  },
  minimal_white: {
    id: 'minimal_white',
    label: 'Trắng tinh khôi',
    primary: '#F4F2F8',
    secondary: '#CBD5E1',
    glow: 'rgba(244, 242, 248, __A__)',
    glowSecondary: 'rgba(167, 139, 250, __A__)',
  },
};

export const WAVEFORM_MOOD_OPTIONS: {
  id: WaveformMood;
  label: string;
  swatch: string;
}[] = [
  { id: 'auto', label: 'Tự theo tông MV', swatch: 'linear-gradient(135deg,#A78BFA,#E5C07B)' },
  { id: 'sad_violet', label: 'Tím đêm tâm trạng', swatch: '#A78BFA' },
  { id: 'rain_blue', label: 'Xanh mưa buồn', swatch: '#60A5FA' },
  { id: 'warm_gold', label: 'Vàng ấm hoài niệm', swatch: '#E5C07B' },
  { id: 'sunset_rose', label: 'Hồng hoàng hôn', swatch: '#F472B6' },
  { id: 'remix_neon', label: 'Tím vàng Remix', swatch: '#C084FC' },
  { id: 'minimal_white', label: 'Trắng tinh khôi', swatch: '#F4F2F8' },
];

export function resolveWaveformPalette(
  mood: WaveformMood,
  colorGrade?: ColorGradeType
): WaveformPalette {
  if (mood !== 'auto' && WAVEFORM_PALETTES[mood]) {
    return WAVEFORM_PALETTES[mood];
  }
  switch (colorGrade) {
    case 'melancholy_blue':
      return WAVEFORM_PALETTES.rain_blue;
    case 'golden_hour':
    case 'cinematic_warm':
      return WAVEFORM_PALETTES.warm_gold;
    case 'vivid_pop':
      return WAVEFORM_PALETTES.remix_neon;
    case 'noir':
      return WAVEFORM_PALETTES.minimal_white;
    case 'moody_purple':
    default:
      return WAVEFORM_PALETTES.sad_violet;
  }
}


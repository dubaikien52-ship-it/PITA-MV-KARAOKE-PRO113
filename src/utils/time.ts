import type { LyricLine } from '../shared/types.ts';

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTimePrecise(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

/**
 * Parses either plain TXT lyrics or timestamped LRC lyrics ([mm:ss.xx] line text)
 */
export function parseLyricsFileContent(content: string, songDuration: number): {
  rawText: string;
  timedLines: LyricLine[] | null;
} {
  const rawLines = content.split(/\r?\n/);
  const lrcRegex = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
  const parsed: Array<{ time: number; text: string }> = [];

  for (const line of rawLines) {
    const match = line.trim().match(lrcRegex);
    if (match) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracStr = match[3] || '0';
      const frac = Number(fracStr) / Math.pow(10, fracStr.length);
      const text = match[4].trim();
      if (text) {
        parsed.push({ time: mins * 60 + secs + frac, text });
      }
    }
  }

  if (parsed.length >= 2) {
    parsed.sort((a, b) => a.time - b.time);
    const timedLines: LyricLine[] = parsed.map((item, idx) => {
      const nextTime = idx < parsed.length - 1 ? parsed[idx + 1].time - 0.15 : Math.max(item.time + 3, songDuration);
      return {
        id: `lrc-${idx + 1}-${Date.now().toString(36)}`,
        text: item.text,
        startTime: Math.round(Math.max(0, item.time) * 100) / 100,
        endTime: Math.round(Math.min(songDuration || nextTime, Math.max(item.time + 0.8, nextTime)) * 100) / 100,
      };
    });
    return {
      rawText: parsed.map((p) => p.text).join('\n'),
      timedLines,
    };
  }

  return {
    rawText: content.trim(),
    timedLines: null,
  };
}

export function splitLyricsEvenly(rawText: string, duration: number): LyricLine[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const safeDur = Math.max(lines.length * 1.5, duration || lines.length * 3.5);
  const leadIn = Math.min(3, safeDur * 0.04);
  const usable = Math.max(1, safeDur - leadIn * 1.5);
  const step = usable / lines.length;

  return lines.map((text, idx) => {
    const startTime = Math.round((leadIn + idx * step) * 100) / 100;
    const endTime = Math.round(Math.min(safeDur, leadIn + (idx + 1) * step - 0.12) * 100) / 100;
    return {
      id: `line-${idx + 1}-${Date.now().toString(36)}`,
      text,
      startTime,
      endTime: Math.max(startTime + 0.5, endTime),
    };
  });
}

export function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
}

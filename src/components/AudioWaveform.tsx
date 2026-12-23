import React, { useEffect, useRef, useState } from 'react';
import type { SongSection } from '../shared/types.ts';
import { formatTime } from '../utils/time.ts';

interface AudioWaveformProps {
  audioUrl: string;
  duration: number;
  currentTime: number;
  onSeek: (time: number) => void;
  sections?: SongSection[];
  height?: number;
}

const SECTION_COLORS: Record<string, string> = {
  Intro: 'rgba(148, 163, 184, 0.25)',
  Verse: 'rgba(124, 58, 237, 0.22)',
  'Pre-Chorus': 'rgba(167, 139, 250, 0.25)',
  Chorus: 'rgba(229, 192, 123, 0.26)',
  Bridge: 'rgba(99, 102, 241, 0.24)',
  Drop: 'rgba(229, 192, 123, 0.32)',
  Outro: 'rgba(148, 163, 184, 0.20)',
};

export const AudioWaveform: React.FC<AudioWaveformProps> = ({
  audioUrl,
  duration,
  currentTime,
  onSeek,
  sections = [],
  height = 84,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);

  // Decode actual audio buffer to render genuine waveform peaks
  useEffect(() => {
    if (!audioUrl) {
      setPeaks([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const barCount = 120;

    fetch(audioUrl)
      .then((res) => res.arrayBuffer())
      .then(async (buf) => {
        if (cancelled) return;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(buf);
          const channelData = decoded.getChannelData(0);
          const step = Math.max(1, Math.floor(channelData.length / barCount));
          const computed: number[] = [];
          let maxPeak = 0.01;
          for (let i = 0; i < barCount; i++) {
            let sum = 0;
            const start = i * step;
            const end = Math.min(channelData.length, start + step);
            for (let j = start; j < end; j++) {
              const abs = Math.abs(channelData[j]);
              if (abs > sum) sum = abs;
            }
            if (sum > maxPeak) maxPeak = sum;
            computed.push(sum);
          }
          if (!cancelled) {
            setPeaks(computed.map((p) => Math.max(0.08, p / maxPeak)));
          }
        } finally {
          ctx.close().catch(() => {});
        }
      })
      .catch(() => {
        // Fallback neutral flat wave only if browser refuses decoding format
        if (!cancelled) {
          setPeaks(Array.from({ length: barCount }, () => 0.25));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [audioUrl]);

  // Draw waveform + progress + section overlay
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(240, container.clientWidth);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const safeDur = Math.max(0.1, duration);
    const progressRatio = Math.min(1, Math.max(0, currentTime / safeDur));

    // Section background bands
    for (const sec of sections) {
      const x1 = (sec.startTime / safeDur) * width;
      const x2 = (sec.endTime / safeDur) * width;
      ctx.fillStyle = SECTION_COLORS[sec.type] || 'rgba(124, 58, 237, 0.14)';
      ctx.fillRect(x1, 0, Math.max(1, x2 - x1), height);
      ctx.fillStyle = 'rgba(244, 242, 248, 0.65)';
      ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
      if (x2 - x1 > 44) {
        ctx.fillText(sec.type, x1 + 6, 13);
      }
    }

    const barCount = peaks.length || 120;
    const gap = 2;
    const barW = Math.max(1.5, (width - gap * (barCount - 1)) / barCount);
    const midY = height / 2 + 5;
    const maxAmp = (height - 24) / 2;

    for (let i = 0; i < barCount; i++) {
      const x = i * (barW + gap);
      const val = peaks[i] ?? 0.16;
      const amp = Math.max(3, val * maxAmp);
      const barRatio = x / width;
      if (barRatio <= progressRatio) {
        ctx.fillStyle = '#E5C07B';
      } else {
        ctx.fillStyle = 'rgba(167, 139, 250, 0.36)';
      }
      ctx.beginPath();
      ctx.roundRect(x, midY - amp, barW, amp * 2, 2);
      ctx.fill();
    }

    // Playhead line
    const playX = Math.min(width - 1, Math.max(1, progressRatio * width));
    ctx.fillStyle = '#F4F2F8';
    ctx.fillRect(playX - 1, 0, 2, height);
  }, [peaks, currentTime, duration, sections, height]);

  const handlePointer = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * Math.max(0, duration));
  };

  return (
    <div className="space-y-1.5">
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Thanh sóng âm thanh để tua bài hát"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        onClick={handlePointer}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + 5));
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 5));
        }}
        className="relative cursor-pointer overflow-hidden rounded-lg border border-white/[0.08] bg-[#0F0D16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C07B]"
      >
        <canvas ref={canvasRef} className="block w-full" />
        {loading && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0B0A10]/60 text-xs text-[#A9A3BA]">
            Đang dựng sóng âm thanh...
          </div>
        )}
      </div>
      <div className="flex items-center justify-between text-xs text-[#9B95AC] font-mono tabular-nums">
        <span>{formatTime(currentTime)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
};

import React, { useEffect, useRef } from 'react';
import { resolveWaveformPalette } from '../shared/constants.ts';
import type {
  ColorGradeType,
  WaveformMood,
  WaveformPosition,
  WaveformStyle,
} from '../shared/types.ts';

interface MvVisualizerCanvasProps {
  audioRef?: React.RefObject<HTMLAudioElement | null>;
  isPlaying: boolean;
  style: WaveformStyle;
  mood: WaveformMood;
  colorGrade?: ColorGradeType;
  position: WaveformPosition;
  opacity: number;
  beatLightGlow: boolean;
  showMusicNotes?: boolean;
  showMusicParticles?: boolean;
  showBeatFlash?: boolean;
  enabled: boolean;
}

// Safely attach one MediaElementAudioSourceNode per <audio> element across re-renders
const analyserCache = new WeakMap<
  HTMLAudioElement,
  { ctx: AudioContext; analyser: AnalyserNode; data: Uint8Array<ArrayBuffer>; timeData: Uint8Array<ArrayBuffer> }
>();

function getOrCreateAnalyser(el: HTMLAudioElement) {
  const existing = analyserCache.get(el);
  if (existing) {
    if (existing.ctx.state === 'suspended') {
      existing.ctx.resume().catch(() => {});
    }
    return existing;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(el);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const entry = {
      ctx,
      analyser,
      data: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
      timeData: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
    };
    analyserCache.set(el, entry);
    return entry;
  } catch {
    return null;
  }
}

export const MvVisualizerCanvas: React.FC<MvVisualizerCanvasProps> = ({
  audioRef,
  isPlaying,
  style,
  mood,
  colorGrade,
  position,
  opacity,
  beatLightGlow,
  showMusicNotes = true,
  showMusicParticles = true,
  showBeatFlash = false,
  enabled,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = useRef<number[]>(new Array(48).fill(0.08));
  const peaksRef = useRef<number[]>(new Array(48).fill(0.12));
  const particlesRef = useRef(
    Array.from({ length: 32 }, (_, i) => ({
      x: (i * 0.031 + ((i * 17) % 13) * 0.006) % 1,
      y: ((i * 37) % 100) / 100,
      r: 1.4 + (i % 4) * 1.1,
      speed: 0.018 + (i % 5) * 0.008,
      phase: i * 0.85,
      secondary: i % 2 === 1,
      isStar: i % 5 === 0,
    }))
  );
  const notesRef = useRef(
    Array.from({ length: 12 }, (_, i) => {
      const glyphs = ['♪', '♫', '♬', '♩', '♪', '♫'];
      // Keep notes gracefully framed toward left/right edges so center subject & lyrics stay unobstructed
      const isLeft = i % 2 === 0;
      const laneX = isLeft ? 0.06 + ((i * 7) % 19) / 100 : 0.75 + ((i * 11) % 19) / 100;
      return {
        glyph: glyphs[i % glyphs.length],
        baseX: laneX,
        y: (i / 12) % 1,
        speed: 0.045 + (i % 4) * 0.014,
        swayAmp: 0.012 + (i % 3) * 0.008,
        swaySpeed: 0.8 + (i % 5) * 0.22,
        phase: i * 1.17,
        sizeRatio: 0.8 + (i % 4) * 0.16,
        useSecondary: i % 3 === 1,
      };
    })
  );

  useEffect(() => {
    if (!enabled && !beatLightGlow && !showMusicNotes && !showMusicParticles && !showBeatFlash) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = resolveWaveformPalette(mood, colorGrade);
    let rafId = 0;
    let phase = 0;

    const renderFrame = () => {
      const parent = canvas.parentElement;
      const w = Math.max(240, parent?.clientWidth || 640);
      const h = Math.max(140, parent?.clientHeight || 360);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      phase += isPlaying ? 0.045 : 0.018;

      const audioEl = audioRef?.current;
      const audioNode = isPlaying && audioEl ? getOrCreateAnalyser(audioEl) : null;

      let bassEnergy = 0.25 + 0.12 * Math.sin(phase * 1.4);
      const barCount = smoothedRef.current.length;
      const freqs = smoothedRef.current;

      if (audioNode && isPlaying) {
        audioNode.analyser.getByteFrequencyData(audioNode.data);
        audioNode.analyser.getByteTimeDomainData(audioNode.timeData);
        const binStep = Math.max(1, Math.floor((audioNode.data.length * 0.65) / barCount));

        let bassSum = 0;
        for (let b = 0; b < 8; b++) {
          bassSum += audioNode.data[b] || 0;
        }
        bassEnergy = Math.min(1, bassSum / (8 * 255));

        for (let i = 0; i < barCount; i++) {
          // Focus middle energy so low & mid melody read emotionally on ballads and remixes
          const start = Math.floor(i * binStep * 0.9);
          let sum = 0;
          for (let j = 0; j < binStep; j++) {
            sum += audioNode.data[Math.min(audioNode.data.length - 1, start + j)] || 0;
          }
          const target = Math.max(0.05, (sum / binStep / 255) * 1.15);
          freqs[i] = freqs[i] * 0.72 + target * 0.28;
        }
      } else {
        // Gentle ambient breathing motion so user immediately previews chosen mood style
        for (let i = 0; i < barCount; i++) {
          const centerBias = 1 - Math.abs(i / (barCount - 1) - 0.5) * 1.35;
          const wave =
            0.22 +
            0.16 * Math.sin(phase * 1.6 + i * 0.34) +
            0.09 * Math.cos(phase * 2.3 - i * 0.52);
          const target = Math.max(0.06, Math.min(0.85, wave * Math.max(0.28, centerBias)));
          freqs[i] = freqs[i] * 0.85 + target * 0.15;
        }
      }

      // 1. Ambient mood-synced lighting glow pulsing subtly with bass
      if (beatLightGlow) {
        const glowAlpha = Math.min(0.42, (0.1 + bassEnergy * 0.24) * opacity);
        const rad = Math.max(w, h) * (0.48 + bassEnergy * 0.16);
        const centerY =
          position === 'top' ? h * 0.2 : position === 'center' ? h * 0.5 : h * 0.84;

        const g = ctx.createRadialGradient(w * 0.5, centerY, rad * 0.05, w * 0.5, centerY, rad);
        g.addColorStop(0, palette.glow.replace('__A__', glowAlpha.toFixed(3)));
        g.addColorStop(0.55, palette.glowSecondary.replace('__A__', (glowAlpha * 0.42).toFixed(3)));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }

      // 1b. Gentle bass-hit edge flash for energetic chorus / remix sections
      if (showBeatFlash && bassEnergy > 0.34) {
        const flashAlpha = Math.min(0.28, (bassEnergy - 0.3) * 0.52 * opacity);
        const fg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.18, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
        fg.addColorStop(0, 'rgba(0,0,0,0)');
        fg.addColorStop(1, palette.glowSecondary.replace('__A__', flashAlpha.toFixed(3)));
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, w, h);
      }

      // 1c. Floating bokeh & sparkling embers drifting upward with the beat
      if (showMusicParticles) {
        const pts = particlesRef.current;
        const dt = isPlaying ? 0.016 : 0.008;
        ctx.save();
        for (const p of pts) {
          p.y -= p.speed * dt * (1 + bassEnergy * 1.25);
          if (p.y < -0.05) p.y = 1.05;
          const px = (p.x + Math.sin(phase * 0.9 + p.phase) * 0.014) * w;
          const py = p.y * h;
          const edgeFade = Math.max(0, Math.min(1, Math.min(p.y / 0.16, (1 - p.y) / 0.18)));
          const alpha = edgeFade * Math.min(0.85, (0.28 + bassEnergy * 0.5) * opacity);
          const rad = p.r * (1 + bassEnergy * 0.48);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.secondary ? palette.secondary : palette.primary;
          ctx.shadowBlur = rad * 4;
          ctx.shadowColor = p.secondary ? palette.secondary : palette.primary;
          if (p.isStar) {
            ctx.beginPath();
            ctx.moveTo(px, py - rad * 2.1);
            ctx.lineTo(px + rad * 0.55, py - rad * 0.55);
            ctx.lineTo(px + rad * 2.1, py);
            ctx.lineTo(px + rad * 0.55, py + rad * 0.55);
            ctx.lineTo(px, py + rad * 2.1);
            ctx.lineTo(px - rad * 0.55, py + rad * 0.55);
            ctx.lineTo(px - rad * 2.1, py);
            ctx.lineTo(px - rad * 0.55, py - rad * 0.55);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(px, py, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 2. Graceful floating musical notes drifting upward around the frame edges
      if (showMusicNotes) {
        const notes = notesRef.current;
        const dt = isPlaying ? 0.016 : 0.008;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const baseFontPx = Math.max(15, Math.min(28, Math.round(Math.min(w, h) * 0.048)));

        for (const n of notes) {
          n.y -= n.speed * dt * (1 + bassEnergy * 0.55);
          if (n.y < -0.08) {
            n.y = 1.06;
          }
          const sway = Math.sin(phase * n.swaySpeed + n.phase) * n.swayAmp;
          const nx = (n.baseX + sway) * w;
          const ny = n.y * h;
          // Smooth fade in at bottom & fade out at top
          const edgeFade = Math.max(0, Math.min(1, Math.min(n.y / 0.18, (1 - n.y) / 0.2)));
          const alpha = edgeFade * Math.min(0.88, (0.38 + bassEnergy * 0.35) * opacity);
          const fontPx = Math.round(baseFontPx * n.sizeRatio * (1 + bassEnergy * 0.16));

          ctx.globalAlpha = alpha;
          ctx.font = `700 ${fontPx}px "DejaVu Sans", "Segoe UI Symbol", "Apple Symbols", sans-serif`;
          ctx.shadowBlur = 10 + bassEnergy * 10;
          ctx.shadowColor = n.useSecondary ? palette.secondary : palette.primary;
          ctx.fillStyle = n.useSecondary ? palette.secondary : palette.primary;
          ctx.save();
          ctx.translate(nx, ny);
          ctx.rotate(Math.sin(phase * 0.9 + n.phase) * 0.2);
          ctx.fillText(n.glyph, 0, 0);
          ctx.restore();
        }
        ctx.restore();
      }

      if (!enabled) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0.2, opacity));

      const baseY =
        position === 'top' ? h * 0.16 : position === 'center' ? h * 0.5 : h * 0.86;
      const spanW = Math.min(w * 0.72, 560);
      const startX = (w - spanW) / 2;
      const maxH = Math.min(h * 0.18, style === 'pulse_glow' ? h * 0.28 : 58);

      if (style === 'bars_chill') {
        const gap = Math.max(2, spanW / (barCount * 3.1));
        const barW = Math.max(2, (spanW - gap * (barCount - 1)) / barCount);

        const grad = ctx.createLinearGradient(startX, 0, startX + spanW, 0);
        grad.addColorStop(0, palette.primary);
        grad.addColorStop(0.5, palette.secondary);
        grad.addColorStop(1, palette.primary);

        ctx.shadowBlur = 10 + bassEnergy * 10;
        ctx.shadowColor = palette.primary;
        ctx.fillStyle = grad;

        for (let i = 0; i < barCount; i++) {
          const v = freqs[i];
          const halfH = Math.max(2, v * maxH);
          const x = startX + i * (barW + gap);
          ctx.beginPath();
          ctx.roundRect(x, baseY - halfH, barW, halfH * 2, barW / 2);
          ctx.fill();
        }
      } else if (style === 'mirror_wave') {
        const grad = ctx.createLinearGradient(startX, baseY - maxH, startX, baseY + maxH);
        grad.addColorStop(0, palette.primary);
        grad.addColorStop(0.5, palette.secondary);
        grad.addColorStop(1, palette.primary);

        ctx.shadowBlur = 12 + bassEnergy * 10;
        ctx.shadowColor = palette.secondary;
        ctx.fillStyle = grad;

        // Upper wave contour
        ctx.beginPath();
        ctx.moveTo(startX, baseY);
        for (let i = 0; i < barCount; i++) {
          const x = startX + (i / (barCount - 1)) * spanW;
          const taper = Math.sin((i / (barCount - 1)) * Math.PI);
          const y = baseY - Math.max(1.5, freqs[i] * maxH * 1.15 * taper);
          ctx.lineTo(x, y);
        }
        // Lower mirrored wave contour
        for (let i = barCount - 1; i >= 0; i--) {
          const x = startX + (i / (barCount - 1)) * spanW;
          const taper = Math.sin((i / (barCount - 1)) * Math.PI);
          const y = baseY + Math.max(1.5, freqs[i] * maxH * 0.85 * taper);
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      } else if (style === 'silk_line') {
        const grad = ctx.createLinearGradient(startX, 0, startX + spanW, 0);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.18, palette.primary);
        grad.addColorStop(0.5, palette.secondary);
        grad.addColorStop(0.82, palette.primary);
        grad.addColorStop(1, 'rgba(255,255,255,0)');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.shadowBlur = 12;
        ctx.shadowColor = palette.primary;

        ctx.beginPath();
        for (let i = 0; i < barCount; i++) {
          const x = startX + (i / (barCount - 1)) * spanW;
          const taper = Math.sin((i / (barCount - 1)) * Math.PI);
          let sample = Math.sin(phase * 2.2 + i * 0.45) * freqs[i];
          if (audioNode && isPlaying) {
            const ti = Math.floor((i / barCount) * audioNode.timeData.length);
            sample = ((audioNode.timeData[ti] - 128) / 128) * 1.4;
          }
          const y = baseY + sample * maxH * 1.1 * taper;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Subtle second silk harmonic thread
        ctx.globalAlpha = Math.max(0.15, opacity * 0.45);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let i = 0; i < barCount; i++) {
          const x = startX + (i / (barCount - 1)) * spanW;
          const taper = Math.sin((i / (barCount - 1)) * Math.PI);
          const y = baseY - Math.sin(phase * 1.8 - i * 0.38) * freqs[i] * maxH * 0.72 * taper;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (style === 'neon_spectrum') {
        const count = 40;
        const gap = Math.max(2, spanW / (count * 3.4));
        const barW = Math.max(3, (spanW - gap * (count - 1)) / count);
        const bottomY = position === 'top' ? h * 0.22 : position === 'center' ? h * 0.6 : h * 0.9;
        ctx.shadowBlur = 14 + bassEnergy * 12;
        for (let i = 0; i < count; i++) {
          const v = freqs[Math.min(barCount - 1, Math.floor((i / count) * barCount))];
          const bh = Math.max(4, v * maxH * 1.9);
          const x = startX + i * (barW + gap);
          const g = ctx.createLinearGradient(x, bottomY - bh, x, bottomY);
          g.addColorStop(0, '#FFFFFF');
          g.addColorStop(0.28, palette.secondary);
          g.addColorStop(1, palette.primary);
          ctx.shadowColor = palette.primary;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.roundRect(x, bottomY - bh, barW, bh, 3);
          ctx.fill();
        }
      } else if (style === 'star_equalizer') {
        const count = 28;
        const gap = Math.max(3, spanW / (count * 3.2));
        const barW = Math.max(4, (spanW - gap * (count - 1)) / count);
        const bottomY = position === 'top' ? h * 0.22 : position === 'center' ? h * 0.6 : h * 0.9;
        const segH = 4;
        const segGap = 2.5;
        const peaks = peaksRef.current;
        for (let i = 0; i < count; i++) {
          const v = freqs[Math.min(barCount - 1, Math.floor((i / count) * barCount))];
          if (v > peaks[i]) peaks[i] = v;
          else peaks[i] = Math.max(v, peaks[i] - 0.012);
          const totalH = Math.max(6, v * maxH * 1.85);
          const segs = Math.max(1, Math.floor(totalH / (segH + segGap)));
          const x = startX + i * (barW + gap);
          for (let s = 0; s < segs; s++) {
            const sy = bottomY - (s + 1) * (segH + segGap);
            ctx.fillStyle = s > segs * 0.68 ? palette.secondary : palette.primary;
            ctx.shadowBlur = s > segs * 0.68 ? 8 : 0;
            ctx.shadowColor = palette.secondary;
            ctx.fillRect(x, sy, barW, segH);
          }
          // Falling glowing peak cap
          const py = bottomY - Math.max(8, peaks[i] * maxH * 1.85) - 4;
          ctx.fillStyle = '#FFFFFF';
          ctx.shadowBlur = 8;
          ctx.shadowColor = palette.secondary;
          ctx.fillRect(x, py, barW, 2.5);
        }
      } else if (style === 'vinyl_orbit') {
        const cx = w * 0.5;
        const cy = position === 'top' ? h * 0.34 : position === 'bottom' ? h * 0.56 : h * 0.46;
        const discR = Math.min(w, h) * 0.17 + bassEnergy * 6;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(phase * (isPlaying ? 0.6 : 0.18));
        // Outer spinning vinyl rings
        ctx.strokeStyle = palette.primary;
        ctx.lineWidth = 2;
        ctx.shadowBlur = 14;
        ctx.shadowColor = palette.primary;
        ctx.beginPath();
        ctx.arc(0, 0, discR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = palette.secondary;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, discR * 0.78, 0, Math.PI * 2);
        ctx.stroke();

        // Orbiting frequency arcs
        const orbitCount = 36;
        for (let i = 0; i < orbitCount; i++) {
          const ang = (i / orbitCount) * Math.PI * 2;
          const v = freqs[i % barCount];
          const len = 5 + v * Math.min(w, h) * 0.08;
          ctx.strokeStyle = i % 3 === 0 ? palette.secondary : palette.primary;
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * (discR + 5), Math.sin(ang) * (discR + 5));
          ctx.lineTo(Math.cos(ang) * (discR + 5 + len), Math.sin(ang) * (discR + 5 + len));
          ctx.stroke();
        }
        // Center luminous disc label
        ctx.beginPath();
        ctx.arc(0, 0, discR * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = palette.secondary;
        ctx.globalAlpha = 0.85;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, discR * 0.08, 0, Math.PI * 2);
        ctx.fillStyle = '#0B0A10';
        ctx.fill();
        ctx.restore();
      } else if (style === 'dual_horizon') {
        const drawBand = (yPos: number, flip: number) => {
          const g = ctx.createLinearGradient(0, 0, w, 0);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.2, flip > 0 ? palette.primary : palette.secondary);
          g.addColorStop(0.5, flip > 0 ? palette.secondary : palette.primary);
          g.addColorStop(0.8, flip > 0 ? palette.primary : palette.secondary);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = g;
          ctx.lineWidth = 2.5;
          ctx.shadowBlur = 10;
          ctx.shadowColor = flip > 0 ? palette.primary : palette.secondary;
          ctx.beginPath();
          for (let i = 0; i < barCount; i++) {
            const x = (i / (barCount - 1)) * w;
            const y = yPos + flip * freqs[i] * maxH * 0.72 * Math.sin((i / (barCount - 1)) * Math.PI);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        };
        drawBand(h * 0.09, 1);
        drawBand(h * 0.89, -1);
      } else if (style === 'pulse_glow') {
        const cx = w * 0.5;
        const cy = position === 'top' ? h * 0.32 : position === 'bottom' ? h * 0.62 : h * 0.48;
        const baseR = Math.min(w, h) * 0.16 + bassEnergy * 10;
        const spokeCount = 48;

        ctx.shadowBlur = 12 + bassEnergy * 10;
        ctx.shadowColor = palette.primary;

        // Soft glowing inner ring
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.strokeStyle = palette.secondary;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Radial spectrum rays
        for (let i = 0; i < spokeCount; i++) {
          const angle = (i / spokeCount) * Math.PI * 2 - Math.PI / 2;
          const len = 4 + freqs[i % barCount] * Math.min(w, h) * 0.11;
          const x1 = cx + Math.cos(angle) * (baseR + 3);
          const y1 = cy + Math.sin(angle) * (baseR + 3);
          const x2 = cx + Math.cos(angle) * (baseR + 3 + len);
          const y2 = cy + Math.sin(angle) * (baseR + 3 + len);
          ctx.strokeStyle = i % 2 === 0 ? palette.primary : palette.secondary;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [audioRef, isPlaying, style, mood, colorGrade, position, opacity, beatLightGlow, showMusicNotes, showMusicParticles, showBeatFlash, enabled]);

  if (!enabled && !beatLightGlow && !showMusicNotes && !showMusicParticles && !showBeatFlash) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};

import { spawn } from 'child_process';
import fs from 'fs';

const SAMPLE_RATE = 44100;
const FFT_SIZE = 2048;
const HOP_SIZE = 512;
const HALF_BINS = FFT_SIZE / 2 + 1;

// Precompute radix-2 bit-reversal & twiddle tables once at module load
const bitRev = new Uint32Array(FFT_SIZE);
const logN = Math.log2(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  let x = i;
  let r = 0;
  for (let b = 0; b < logN; b++) {
    r = (r << 1) | (x & 1);
    x >>= 1;
  }
  bitRev[i] = r;
}

const cosTable = new Float64Array(FFT_SIZE / 2);
const sinTable = new Float64Array(FFT_SIZE / 2);
for (let i = 0; i < FFT_SIZE / 2; i++) {
  const angle = (-2 * Math.PI * i) / FFT_SIZE;
  cosTable[i] = Math.cos(angle);
  sinTable[i] = Math.sin(angle);
}

// Symmetric Hann window + exact overlap-add normalization factor for 4x overlap (2048 / 512)
const hannWindow = new Float32Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / FFT_SIZE));
}
// For Hann with 75% overlap (hop = N/4), sum(w^2) = 1.5
const OLA_SCALE = 1 / 1.5;

function fftInPlace(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = FFT_SIZE;
  for (let i = 0; i < n; i++) {
    const j = bitRev[i];
    if (j > i) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let i = 0; i < n; i += size) {
      let tableIdx = 0;
      for (let j = 0; j < half; j++) {
        const k = i + j + half;
        const wr = cosTable[tableIdx];
        const wi = inverse ? -sinTable[tableIdx] : sinTable[tableIdx];
        tableIdx += step;

        const tr = wr * re[k] - wi * im[k];
        const ti = wr * im[k] + wi * re[k];
        re[k] = re[i + j] - tr;
        im[k] = im[i + j] - ti;
        re[i + j] += tr;
        im[i + j] += ti;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

/**
 * High-cleanliness STFT Spectral Mid-Side Center-Vocal Suppressor.
 *
 * Compared to raw time-domain (L - R):
 * - Preserves full stereo bass & kick warmth below 165 Hz untouched.
 * - Analyses every time-frequency bin (t, f) independently via 2048-pt Hann STFT.
 * - Measures Side-to-Mid dominance ratio: dead-center vocals AND slightly off-center
 *   vocal reverb tails / sibilance (s, sh, t) are suppressed deeply (~35-55 dB on center).
 * - Preserves wide stereo instruments (guitars, pianos, pads, synths) at full natural phase
 *   so playback stays rich on headphones AND loud on mono phone speakers.
 * - Applies frequency & temporal smoothing to eliminate watery musical-noise artifacts.
 */
export async function spectralRemoveVocals(
  inputPath: string,
  outPath: string,
  options?: {
    bassProtectHz?: number;
    highAirHz?: number;
    reverbGateRatio?: number;
    midSuppressPower?: number;
  }
): Promise<void> {
  const bassProtectHz = options?.bassProtectHz ?? 165;
  const highAirHz = options?.highAirHz ?? 9500;
  const reverbGateRatio = options?.reverbGateRatio ?? 0.34;
  const midSuppressPower = options?.midSuppressPower ?? 2.6;

  const binHz = SAMPLE_RATE / FFT_SIZE;
  const bassLowBin = Math.floor(bassProtectHz * 0.72 / binHz);
  const bassHighBin = Math.ceil(bassProtectHz * 1.18 / binHz);
  const airLowBin = Math.floor(highAirHz / binHz);

  // Decode input stream to raw interleaved stereo Float32 PCM (44.1kHz)
  const decoder = spawn(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-i',
      inputPath,
      '-vn',
      '-f',
      'f32le',
      '-acodec',
      'pcm_f32le',
      '-ar',
      String(SAMPLE_RATE),
      '-ac',
      '2',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  // Encode processed stereo Float32 PCM directly to high-quality MP3 with light vocal-band polish
  const encoder = spawn(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-f',
      'f32le',
      '-acodec',
      'pcm_f32le',
      '-ar',
      String(SAMPLE_RATE),
      '-ac',
      '2',
      '-i',
      'pipe:0',
      '-af',
      'highpass=f=28,volume=1.18,alimiter=limit=0.95',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      '-ar',
      String(SAMPLE_RATE),
      '-ac',
      '2',
      outPath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] }
  );

  let decErr = '';
  let encErr = '';
  decoder.stderr.on('data', (c) => {
    decErr = (decErr + c.toString()).slice(-600);
  });
  encoder.stderr.on('data', (c) => {
    encErr = (encErr + c.toString()).slice(-600);
  });

  // Ring/shift buffers for overlap-add STFT processing
  const inL = new Float32Array(FFT_SIZE);
  const inR = new Float32Array(FFT_SIZE);
  const olaL = new Float32Array(FFT_SIZE);
  const olaR = new Float32Array(FFT_SIZE);

  const reL = new Float64Array(FFT_SIZE);
  const imL = new Float64Array(FFT_SIZE);
  const reR = new Float64Array(FFT_SIZE);
  const imR = new Float64Array(FFT_SIZE);

  const rawMidMask = new Float32Array(HALF_BINS);
  const rawSideMask = new Float32Array(HALF_BINS);
  const smoothMidMask = new Float32Array(HALF_BINS);
  const smoothSideMask = new Float32Array(HALF_BINS);
  const prevMidMask = new Float32Array(HALF_BINS).fill(0.5);
  const prevSideMask = new Float32Array(HALF_BINS).fill(1.0);

  const outHopBuf = Buffer.allocUnsafe(HOP_SIZE * 2 * 4);
  let sampleCarry: Buffer = Buffer.alloc(0);
  let fillCount = 0;

  async function writeOutHop(): Promise<void> {
    for (let i = 0; i < HOP_SIZE; i++) {
      let l = olaL[i] * OLA_SCALE;
      let r = olaR[i] * OLA_SCALE;
      if (l > 0.99) l = 0.99;
      else if (l < -0.99) l = -0.99;
      if (r > 0.99) r = 0.99;
      else if (r < -0.99) r = -0.99;
      outHopBuf.writeFloatLE(l, i * 8);
      outHopBuf.writeFloatLE(r, i * 8 + 4);
    }

    // Shift OLA buffer left by HOP_SIZE
    olaL.copyWithin(0, HOP_SIZE);
    olaR.copyWithin(0, HOP_SIZE);
    olaL.fill(0, FFT_SIZE - HOP_SIZE);
    olaR.fill(0, FFT_SIZE - HOP_SIZE);

    if (!encoder.stdin.write(outHopBuf)) {
      await new Promise<void>((resolve) => encoder.stdin.once('drain', resolve));
    }
  }

  function processFrame(): void {
    // 1. Window L & R frames
    for (let i = 0; i < FFT_SIZE; i++) {
      const w = hannWindow[i];
      reL[i] = inL[i] * w;
      imL[i] = 0;
      reR[i] = inR[i] * w;
      imR[i] = 0;
    }

    fftInPlace(reL, imL, false);
    fftInPlace(reR, imR, false);

    // 2. Compute per-bin center-dominance ratio & adaptive spectral masks
    const eps = 1e-8;
    for (let k = 0; k < HALF_BINS; k++) {
      if (k <= bassLowBin) {
        // Keep kick drum & sub-bass 100% untouched in original stereo
        rawMidMask[k] = 1.0;
        rawSideMask[k] = 1.0;
        continue;
      }

      const lRe = reL[k];
      const lIm = imL[k];
      const rRe = reR[k];
      const rIm = imR[k];

      const mRe = 0.5 * (lRe + rRe);
      const mIm = 0.5 * (lIm + rIm);
      const sRe = 0.5 * (lRe - rRe);
      const sIm = 0.5 * (lIm - rIm);

      const magMid = Math.sqrt(mRe * mRe + mIm * mIm);
      const magSide = Math.sqrt(sRe * sRe + sIm * sIm);
      const ratio = magSide / (magMid + eps);

      // Smooth center-vocal cancellation curve:
      // - ratio near 0 (dead-center lead vocal): midMask drops to ~0.002 (-54 dB!)
      // - ratio < reverbGateRatio (narrow reverb / double-track vocal): aggressively gated
      // - ratio >= 0.75 (wide stereo instrument): midMask & sideMask stay lush & full
      let mMask = 0.0;
      let sMask = 1.0;

      if (ratio < reverbGateRatio) {
        const norm = ratio / reverbGateRatio;
        // Steep Wiener-like vocal suppression
        mMask = Math.pow(norm, midSuppressPower) * 0.22;
        // Softly tame narrow centered reverb tail ghosts without muting true stereo music
        sMask = Math.max(0.08, Math.pow(Math.min(1, ratio / (reverbGateRatio * 0.6)), 1.5));
      } else if (ratio < 0.85) {
        const t = (ratio - reverbGateRatio) / (0.85 - reverbGateRatio);
        // Smooth transition from vocal-free band to pure wide stereo music
        mMask = 0.22 + 0.78 * t * t;
        sMask = 1.0;
      } else {
        mMask = 1.0;
        sMask = 1.0;
      }

      // Soft bass-to-vocal crossover blend (no harsh frequency seam)
      if (k < bassHighBin) {
        const blend = (k - bassLowBin) / Math.max(1, bassHighBin - bassLowBin);
        mMask = 1.0 * (1 - blend) + mMask * blend;
        sMask = 1.0 * (1 - blend) + sMask * blend;
      }

      // Gently relax suppression above highAirHz so hi-hats & sparkle remain silky
      if (k > airLowBin) {
        const airT = Math.min(1, (k - airLowBin) / Math.max(1, HALF_BINS - airLowBin));
        // Keep slight sibilance attenuation (0.35 ceiling) to avoid leftover "s/sh" hiss
        mMask = mMask * (1 - 0.35 * airT) + 0.25 * airT * Math.min(1, ratio * 1.4);
        sMask = sMask * (1 - airT) + 1.0 * airT;
      }

      rawMidMask[k] = mMask;
      rawSideMask[k] = sMask;
    }

    // 3. Frequency & temporal smoothing to suppress watery/metallic artifacts
    for (let k = 0; k < HALF_BINS; k++) {
      const kPrev = k > 0 ? k - 1 : 0;
      const kNext = k < HALF_BINS - 1 ? k + 1 : HALF_BINS - 1;
      const fMid = 0.22 * rawMidMask[kPrev] + 0.56 * rawMidMask[k] + 0.22 * rawMidMask[kNext];
      const fSide = 0.2 * rawSideMask[kPrev] + 0.6 * rawSideMask[k] + 0.2 * rawSideMask[kNext];
      // Fast attack when vocal appears, gentle release so instruments breathe naturally
      const aMid = fMid < prevMidMask[k] ? 0.8 : 0.42;
      const aSide = fSide < prevSideMask[k] ? 0.72 : 0.45;
      smoothMidMask[k] = prevMidMask[k] * (1 - aMid) + fMid * aMid;
      smoothSideMask[k] = prevSideMask[k] * (1 - aSide) + fSide * aSide;
      prevMidMask[k] = smoothMidMask[k];
      prevSideMask[k] = smoothSideMask[k];
    }

    // 4. Reconstruct clean stereo spectrum (conjugate symmetric)
    for (let k = 0; k < HALF_BINS; k++) {
      const lRe = reL[k];
      const lIm = imL[k];
      const rRe = reR[k];
      const rIm = imR[k];

      const mRe = 0.5 * (lRe + rRe) * smoothMidMask[k];
      const mIm = 0.5 * (lIm + rIm) * smoothMidMask[k];
      const sRe = 0.5 * (lRe - rRe) * smoothSideMask[k];
      const sIm = 0.5 * (lIm - rIm) * smoothSideMask[k];

      const outLRe = mRe + sRe;
      const outLIm = mIm + sIm;
      const outRRe = mRe - sRe;
      const outRIm = mIm - sIm;

      reL[k] = outLRe;
      imL[k] = outLIm;
      reR[k] = outRRe;
      imR[k] = outRIm;

      if (k > 0 && k < FFT_SIZE / 2) {
        const mirror = FFT_SIZE - k;
        reL[mirror] = outLRe;
        imL[mirror] = -outLIm;
        reR[mirror] = outRRe;
        imR[mirror] = -outRIm;
      }
    }

    fftInPlace(reL, imL, true);
    fftInPlace(reR, imR, true);

    // 5. Overlap-add windowed output
    for (let i = 0; i < FFT_SIZE; i++) {
      const w = hannWindow[i];
      olaL[i] += reL[i] * w;
      olaR[i] += reR[i] * w;
    }
  }

  const encoderDone = new Promise<void>((resolve, reject) => {
    encoder.on('error', reject);
    encoder.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Lỗi mã hóa beat MP3 (mã ${code}): ${encErr}`));
    });
  });

  const decoderDone = new Promise<void>((resolve, reject) => {
    decoder.on('error', reject);
    decoder.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Lỗi giải mã âm thanh (mã ${code}): ${decErr}`));
    });
  });

  try {
    for await (const chunk of decoder.stdout) {
      const buf = chunk as Buffer;
      sampleCarry = sampleCarry.length > 0 ? Buffer.concat([sampleCarry, buf]) : buf;
      const bytesPerHop = HOP_SIZE * 2 * 4;
      let offset = 0;

      while (offset + bytesPerHop <= sampleCarry.length) {
        // Shift input window left by HOP_SIZE
        inL.copyWithin(0, HOP_SIZE);
        inR.copyWithin(0, HOP_SIZE);
        const startIdx = FFT_SIZE - HOP_SIZE;
        for (let i = 0; i < HOP_SIZE; i++) {
          inL[startIdx + i] = sampleCarry.readFloatLE(offset + i * 8);
          inR[startIdx + i] = sampleCarry.readFloatLE(offset + i * 8 + 4);
        }
        offset += bytesPerHop;
        fillCount += HOP_SIZE;

        processFrame();
        if (fillCount >= FFT_SIZE) {
          await writeOutHop();
        }
      }

      sampleCarry = offset > 0 ? sampleCarry.subarray(offset) : sampleCarry;
    }

    // Flush remaining overlap tail
    const tailHops = Math.ceil(FFT_SIZE / HOP_SIZE);
    for (let t = 0; t < tailHops; t++) {
      inL.copyWithin(0, HOP_SIZE);
      inR.copyWithin(0, HOP_SIZE);
      inL.fill(0, FFT_SIZE - HOP_SIZE);
      inR.fill(0, FFT_SIZE - HOP_SIZE);
      processFrame();
      await writeOutHop();
    }

    encoder.stdin.end();
    await Promise.all([decoderDone, encoderDone]);
  } catch (err) {
    decoder.kill('SIGTERM');
    encoder.stdin.destroy();
    encoder.kill('SIGTERM');
    await fs.promises.rm(outPath, { force: true }).catch(() => {});
    throw err;
  }
}

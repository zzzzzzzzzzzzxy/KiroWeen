import { EXCERPT_OFFSET_S, SONG_SHA256, SONG_URL } from '../slice/slice-config';

/** 多声道平均成单声道，[startS, startS + durS) 截取，线性插值重采样到 dstRate */
export function sliceMono(
  channels: Float32Array[],
  srcRate: number,
  startS: number,
  durS: number,
  dstRate: number,
): Float32Array {
  const outLen = Math.round(durS * dstRate);
  const out = new Float32Array(outLen);
  if (channels.length === 0 || outLen <= 0) return out;

  const numCh = channels.length;
  const srcLen = channels[0].length;

  const sampleAt = (idx: number): number => {
    if (idx < 0 || idx >= srcLen) return 0;
    let sum = 0;
    for (let c = 0; c < numCh; c++) {
      sum += channels[c][idx];
    }
    return sum / numCh;
  };

  for (let i = 0; i < outLen; i++) {
    const tS = startS + i / dstRate;
    const srcIdx = tS * srcRate;
    const i0 = Math.floor(srcIdx);
    const frac = srcIdx - i0;
    const v0 = sampleAt(i0);
    const v1 = sampleAt(i0 + 1);
    out[i] = v0 + (v1 - v0) * frac;
  }
  return out;
}

/** 在 [aroundS − searchMs, aroundS + searchMs] 内找最强的起音时刻（秒）。
 *  能量包络：1ms 步长、10ms 窗口的 RMS；起音强度 = max(0, env[i] − env[i − 3])；返回强度最大的 env 时刻。 */
export function findOnset(
  mono: Float32Array,
  rate: number,
  aroundS: number,
  searchMs: number,
): number {
  const searchS = searchMs / 1000;
  const startS = aroundS - searchS;
  const totalSteps = Math.round(searchMs * 2) + 1;
  const halfWinSamples = Math.round(rate * 0.005);
  const winSamples = halfWinSamples * 2;
  const env = new Float32Array(totalSteps + 3);

  for (let i = -3; i < totalSteps; i++) {
    const tS = startS + i * 0.001;
    const center = Math.round(tS * rate);
    const lo = Math.max(0, center - halfWinSamples);
    const hi = Math.min(mono.length, center + halfWinSamples);
    let sumSq = 0;
    for (let s = lo; s < hi; s++) {
      const v = mono[s];
      sumSq += v * v;
    }
    env[i + 3] = winSamples > 0 ? Math.sqrt(sumSq / winSamples) : 0;
  }

  let bestIdx = 0;
  let bestStrength = -1;
  for (let i = 0; i < totalSteps; i++) {
    const strength = Math.max(0, env[i + 3] - env[i]);
    if (strength > bestStrength) {
      bestStrength = strength;
      bestIdx = i;
    }
  }
  return startS + bestIdx * 0.001;
}

export function loopCrossfade(
  x: Float32Array,
  rate: number,
  fadeMs: number,
): Float32Array {
  const out = new Float32Array(x);
  const len = out.length;
  const fade = Math.min(Math.floor(len / 2), Math.round((fadeMs / 1000) * rate));
  if (fade <= 0) return out;

  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const headVal = x[i];
    const tailVal = x[len - fade + i];
    const headW = 0.5 + 0.5 * t;
    const tailW = 0.5 * t;
    out[i] = headVal * headW + tailVal * (1 - headW);
    out[len - fade + i] = tailVal * (1 - tailW) + headVal * tailW;
  }
  return out;
}

export function normalizePeak(
  x: Float32Array,
  targetPeak = 0.9,
): Float32Array {
  const out = new Float32Array(x.length);
  let maxAbs = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs === 0) return out;
  const scale = targetPeak / maxAbs;
  for (let i = 0; i < x.length; i++) {
    out[i] = x[i] * scale;
  }
  return out;
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export interface LoadedSong {
  buffer: AudioBuffer;
  measuredDownbeatS: number;
}

function bufferToMonoChannels(buf: AudioBuffer): Float32Array[] {
  const chs: Float32Array[] = [];
  for (let c = 0; c < buf.numberOfChannels; c++) {
    chs.push(buf.getChannelData(c));
  }
  return chs;
}

export async function loadSong(
  debug = false,
): Promise<LoadedSong | null> {
  try {
    const res = await fetch(SONG_URL);
    if (!res.ok) {
      console.error(`[song] fetch failed: ${res.status}`);
      return null;
    }
    const buf = await res.arrayBuffer();
    const hash = await sha256Hex(buf);
    if (hash !== SONG_SHA256) {
      console.error(`[song] sha256 mismatch: ${hash}`);
      return null;
    }
    const offline = new OfflineAudioContext(2, 44100, 44100);
    const buffer = await offline.decodeAudioData(buf);
    const channels = bufferToMonoChannels(buffer);
    const mono = sliceMono(
      channels,
      buffer.sampleRate,
      0,
      buffer.duration,
      44100,
    );
    const measuredDownbeatS = findOnset(mono, 44100, EXCERPT_OFFSET_S, 30);
    if (debug) {
      console.info('[song] measuredDownbeatS', measuredDownbeatS);
    }
    return { buffer, measuredDownbeatS };
  } catch (err) {
    console.error('[song] load failed:', err);
    return null;
  }
}

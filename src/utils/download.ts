/**
 * Chunked HTTP Range MP4 downloader.
 * Downloads in 4 MB slices so large videos (30-150+ MB) never fail behind
 * reverse-proxy response size caps, work reliably inside embedded iframes,
 * and report real download progress on iPhone, Android, and desktop.
 */

const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB per chunk

export interface DownloadProgress {
  loaded: number;
  total: number;
  percent: number;
}

export async function fetchVideoBlobChunked(
  url: string,
  expectedSizeBytes: number | undefined,
  onProgress?: (p: DownloadProgress) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const chunks: BlobPart[] = [];
  let offset = 0;
  let total = expectedSizeBytes && expectedSizeBytes > 0 ? expectedSizeBytes : 0;

  while (true) {
    const end = total > 0 ? Math.min(offset + CHUNK_SIZE - 1, total - 1) : offset + CHUNK_SIZE - 1;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Range: `bytes=${offset}-${end}`,
      },
      signal,
    });

    if (res.status === 200) {
      // Server returned the full body without range slicing
      const fullBlob = await res.blob();
      const finalSize = fullBlob.size;
      onProgress?.({ loaded: finalSize, total: finalSize, percent: 100 });
      return fullBlob.type ? fullBlob : new Blob([fullBlob], { type: 'video/mp4' });
    }

    if (res.status === 416) {
      break;
    }

    if (!res.ok) {
      let msg = `Không thể tải file video (mã lỗi ${res.status}).`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore non-JSON body
      }
      throw new Error(msg);
    }

    const contentRange = res.headers.get('Content-Range');
    if (contentRange) {
      const m = /bytes\s+\d+-\d+\/(\d+)/i.exec(contentRange);
      if (m && m[1]) {
        total = parseInt(m[1], 10);
      }
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0) break;
    chunks.push(buf);
    offset += buf.byteLength;

    const effectiveTotal = total > 0 ? total : offset;
    const percent = Math.min(100, Math.round((offset / effectiveTotal) * 100));
    onProgress?.({ loaded: offset, total: effectiveTotal, percent });

    if (total > 0 && offset >= total) {
      break;
    }
    if (buf.byteLength < CHUNK_SIZE && total === 0) {
      break;
    }
  }

  if (chunks.length === 0) {
    throw new Error('Dữ liệu video tải về bị trống. Vui lòng thử lại.');
  }

  return new Blob(chunks, { type: 'video/mp4' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const safeName = filename.toLowerCase().endsWith('.mp4') ? filename : `${filename}.mp4`;
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = safeName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Delay revoke so iOS Safari & Android Chrome have ample time to start saving
  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 60_000);
}

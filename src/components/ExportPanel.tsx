import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Film,
  HardDrive,
  Loader2,
  RefreshCw,
  Share2,
  StopCircle,
  AlertCircle,
  ExternalLink,
  Smartphone,
  Zap,
} from 'lucide-react';
import { ASPECT_RATIO_OPTIONS, RESOLUTION_OPTIONS } from '../shared/constants.ts';
import type {
  ExportJob,
  ExportOptions,
  ServerCapabilities,
} from '../shared/types.ts';
import {
  DriveApiError,
  ensurePitaFolder,
  uploadBlobToDriveResumable,
} from '../services/googleDrive.ts';
import {
  fetchVideoBlobChunked,
  triggerBlobDownload,
  type DownloadProgress,
} from '../utils/download.ts';
import { formatFileSize, formatTime } from '../utils/time.ts';

interface ExportedFileItem {
  projectId: string;
  filename: string;
  sizeBytes: number;
  createdAt: number;
  outputUrl: string;
  downloadUrl: string;
}

interface ExportPanelProps {
  options: ExportOptions;
  onOptionsChange: (patch: Partial<ExportOptions>) => void;
  hasSong: boolean;
  hasBeat: boolean;
  hasVocalCutBeat?: boolean;
  sceneCount: number;
  lyricCount: number;
  exportJob: ExportJob | null;
  exporting: boolean;
  capabilities: ServerCapabilities | null;
  onStartExport: () => void;
  onQuickPhoneExport: (ratio: ExportOptions['aspectRatio'], autoDownload: boolean) => void;
  onCancelExport: () => void;
  onDownloadSubtitles: (format: 'srt' | 'ass') => void;
  googleToken: string | null;
  onRequestGoogleSignIn: () => Promise<string | null>;
  onGoogleAuthExpired: () => void;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  options,
  onOptionsChange,
  hasSong,
  hasBeat,
  hasVocalCutBeat,
  sceneCount,
  lyricCount,
  exportJob,
  exporting,
  capabilities,
  onStartExport,
  onQuickPhoneExport,
  onCancelExport,
  onDownloadSubtitles,
  googleToken,
  onRequestGoogleSignIn,
  onGoogleAuthExpired,
}) => {
  const canExport = hasSong && sceneCount > 0 && !exporting && (capabilities?.ffmpegAvailable ?? true);
  const [sharingKey, setSharingKey] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [savingDriveKey, setSavingDriveKey] = useState<string | null>(null);
  const [driveUploadPhase, setDriveUploadPhase] = useState<string>('');
  const [driveLinks, setDriveLinks] = useState<Record<string, string>>({});
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadMessage, setDownloadMessage] = useState<{ key: string; kind: 'ok' | 'err'; text: string } | null>(null);
  const [autoDownload, setAutoDownload] = useState(true);
  const [savedExports, setSavedExports] = useState<ExportedFileItem[]>([]);
  const [loadingExports, setLoadingExports] = useState(false);

  const blobCacheRef = useRef<Map<string, Blob>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  const supportsNativeFileShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

  const loadSavedExports = useCallback(async () => {
    setLoadingExports(true);
    try {
      const res = await fetch('/api/exports');
      if (!res.ok) return;
      const data = (await res.json()) as { exports?: ExportedFileItem[] };
      if (Array.isArray(data.exports)) {
        setSavedExports(data.exports);
      }
    } catch {
      // ignore transient network failure
    } finally {
      setLoadingExports(false);
    }
  }, []);

  useEffect(() => {
    void loadSavedExports();
  }, [loadSavedExports]);

  useEffect(() => {
    if (exportJob?.status === 'completed') {
      void loadSavedExports();
    }
  }, [exportJob?.status, exportJob?.outputFilename, loadSavedExports]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const getOrDownloadBlob = async (
    key: string,
    url: string,
    sizeBytes?: number
  ): Promise<Blob> => {
    const cached = blobCacheRef.current.get(url);
    if (cached && cached.size > 0) {
      return cached;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloadProgress({ loaded: 0, total: sizeBytes || 0, percent: 0 });
    const blob = await fetchVideoBlobChunked(
      url,
      sizeBytes,
      (p) => setDownloadProgress(p),
      controller.signal
    );
    // Keep cache bounded to 2 latest blobs to avoid excessive phone RAM
    if (blobCacheRef.current.size >= 2) {
      const firstKey = blobCacheRef.current.keys().next().value;
      if (firstKey) blobCacheRef.current.delete(firstKey);
    }
    blobCacheRef.current.set(url, blob);
    return blob;
  };

  const handleReliableDownload = async (
    key: string,
    url: string,
    filename: string,
    sizeBytes?: number
  ) => {
    setDownloadMessage(null);
    setDownloadingKey(key);
    try {
      const blob = await getOrDownloadBlob(key, url, sizeBytes);
      triggerBlobDownload(blob, filename);
      setDownloadMessage({
        key,
        kind: 'ok',
        text: `Đã bắt đầu tải file "${filename}" (${formatFileSize(blob.size)}) về máy của bạn.`,
      });
    } catch (err) {
      const anyErr = err as { name?: string; message?: string };
      if (anyErr?.name !== 'AbortError') {
        setDownloadMessage({
          key,
          kind: 'err',
          text: anyErr?.message || 'Không thể tải video. Vui lòng thử nhấn “Mở trực tiếp MP4” để lưu về máy.',
        });
      }
    } finally {
      setDownloadingKey(null);
      setDownloadProgress(null);
    }
  };

  const handleSaveToPhoneGallery = async (
    key: string,
    url: string,
    filename: string,
    sizeBytes?: number
  ) => {
    setDownloadMessage(null);
    setSharingKey(key);
    try {
      const blob = await getOrDownloadBlob(key, url, sizeBytes);
      const file = new File([blob], filename, { type: 'video/mp4' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: filename,
          files: [file],
        });
      } else {
        triggerBlobDownload(blob, filename);
        setDownloadMessage({
          key,
          kind: 'ok',
          text: 'Trình duyệt không hỗ trợ Chia sẻ trực tiếp — đã tự động chuyển sang tải file MP4 về máy.',
        });
      }
    } catch (err) {
      const anyErr = err as { name?: string; message?: string };
      if (anyErr?.name !== 'AbortError') {
        setDownloadMessage({
          key,
          kind: 'err',
          text: anyErr?.message || 'Không thể mở hộp chia sẻ. Vui lòng nhấn nút “TẢI VIDEO VỀ MÁY”.',
        });
      }
    } finally {
      setSharingKey(null);
      setDownloadProgress(null);
    }
  };

  const handleSaveToGoogleDrive = async (
    key: string,
    url: string,
    filename: string,
    sizeBytes?: number
  ) => {
    setDownloadMessage(null);
    let activeToken = googleToken;
    if (!activeToken) {
      activeToken = await onRequestGoogleSignIn();
      if (!activeToken) {
        setDownloadMessage({
          key,
          kind: 'err',
          text: 'Cần đăng nhập Google để lưu video lên Google Drive.',
        });
        return;
      }
    }

    setSavingDriveKey(key);
    try {
      setDriveUploadPhase('Đang chuẩn bị dữ liệu MP4');
      const blob = await getOrDownloadBlob(key, url, sizeBytes);

      setDriveUploadPhase('Đang mở thư mục PITA MV STUDIO');
      const folder = await ensurePitaFolder(activeToken);

      setDriveUploadPhase('Đang tải lên Google Drive');
      setDownloadProgress({ loaded: 0, total: blob.size, percent: 0 });
      const uploaded = await uploadBlobToDriveResumable({
        token: activeToken,
        blob,
        filename,
        mimeType: 'video/mp4',
        parentId: folder.id,
        onProgress: (percent, uploadedBytes, totalBytes) => {
          setDownloadProgress({ loaded: uploadedBytes, total: totalBytes, percent });
        },
      });
      if (uploaded.webViewLink) {
        setDriveLinks((prev) => ({ ...prev, [key]: uploaded.webViewLink! }));
      }
      setDownloadMessage({
        key,
        kind: 'ok',
        text: `Đã lưu "${filename}" vào thư mục PITA MV STUDIO trên Google Drive!`,
      });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onGoogleAuthExpired();
        setDownloadMessage({
          key,
          kind: 'err',
          text: 'Phiên Google Drive đã hết hạn. Vui lòng nhấn “Lưu lên Drive” để đăng nhập lại.',
        });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Không thể lưu video lên Google Drive.';
      setDownloadMessage({ key, kind: 'err', text: msg });
    } finally {
      setSavingDriveKey(null);
      setDriveUploadPhase('');
      setDownloadProgress(null);
    }
  };

  const estimateDownloadSec = (bytes?: number) => {
    if (!bytes || bytes <= 0) return null;
    return Math.max(1, Math.round(bytes / (3.5 * 1024 * 1024)));
  };

  const formatDateTime = (ms: number) => {
    try {
      return new Date(ms).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const activeCompletedFilename = exportJob?.status === 'completed' ? exportJob.outputFilename : null;
  const previousExports = savedExports.filter((item) => item.filename !== activeCompletedFilename);

  return (
    <div className="space-y-6">
      {/* Live Completed Video (placed at TOP so user can download immediately without scrolling) */}
      {exportJob?.status === 'completed' && exportJob.outputUrl && exportJob.downloadUrl && (() => {
        const key = `active:${exportJob.outputFilename || exportJob.id}`;
        const fname = exportJob.outputFilename || 'pita-mv.mp4';
        const isBusyDl = downloadingKey === key;
        const isBusyShare = sharingKey === key;
        const isBusyDrive = savingDriveKey === key;
        const isAnyBusy = isBusyDl || isBusyShare || isBusyDrive;
        const driveUrl = driveLinks[key];
        const msg = downloadMessage?.key === key ? downloadMessage : null;
        return (
          <div className="rounded-xl border border-[#E5C07B]/55 bg-[#171323] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[#E5C07B]">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#F4F2F8]">
                    Video MP4 H.264 đã sẵn sàng — Tải về máy ngay!
                  </p>
                  <p className="text-xs text-[#A9A3BA] font-mono tabular-nums">
                    {exportJob.resolution.toUpperCase()} · {exportJob.aspectRatio} ·{' '}
                    {formatTime(exportJob.verifiedDuration || 0)} ·{' '}
                    {formatFileSize(exportJob.fileSizeBytes || 0)}
                    {estimateDownloadSec(exportJob.fileSizeBytes)
                      ? ` · ~${estimateDownloadSec(exportJob.fileSizeBytes)}s trên 4G`
                      : ''}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={isAnyBusy}
                onClick={() => handleReliableDownload(key, exportJob.downloadUrl!, fname, exportJob.fileSizeBytes)}
                className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#E5C07B] px-5 py-3 text-sm font-bold text-[#0B0A10] transition-colors hover:bg-[#EDD096] disabled:opacity-60 sm:flex-none sm:min-w-[220px]"
              >
                {isBusyDl ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4.5 w-4.5" aria-hidden="true" />
                )}
                <span>
                  {isBusyDl
                    ? `Đang tải ${downloadProgress?.percent ?? 0}%...`
                    : 'TẢI VIDEO VỀ MÁY'}
                </span>
              </button>

              <button
                type="button"
                disabled={isAnyBusy}
                onClick={() => void handleSaveToGoogleDrive(key, exportJob.downloadUrl!, fname, exportJob.fileSizeBytes)}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#4285F4]/60 bg-[#4285F4]/15 px-4 py-3 text-sm font-semibold text-[#DCE9FF] transition-colors hover:bg-[#4285F4]/25 disabled:opacity-50"
              >
                {isBusyDrive ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {isBusyDrive
                    ? `Drive ${downloadProgress?.percent ?? 0}%...`
                    : 'Lưu lên Google Drive'}
                </span>
              </button>

              {driveUrl && (
                <a
                  href={driveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border border-[#34A853]/60 bg-[#34A853]/15 px-4 py-3 text-xs font-semibold text-[#C8F7D6] hover:bg-[#34A853]/25"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mở trên Drive</span>
                </a>
              )}

              {supportsNativeFileShare && (exportJob.fileSizeBytes || 0) <= 120 * 1024 * 1024 && (
                <button
                  type="button"
                  disabled={isAnyBusy}
                  onClick={() => handleSaveToPhoneGallery(key, exportJob.downloadUrl!, fname, exportJob.fileSizeBytes)}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#7C3AED]/60 bg-[#7C3AED]/20 px-4 py-3 text-sm font-semibold text-[#E8DEFF] transition-colors hover:bg-[#7C3AED]/35 disabled:opacity-50"
                >
                  {isBusyShare ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {isBusyShare
                      ? `Đang chuẩn bị ${downloadProgress?.percent ?? 0}%...`
                      : 'Lưu vào Ảnh / Chia sẻ'}
                  </span>
                </button>
              )}

              <a
                href={exportJob.downloadUrl}
                download={fname}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#1A1726] px-4 py-3 text-xs font-medium text-[#D6D3E0] hover:border-[#E5C07B]/50"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Link dự phòng MP4</span>
              </a>
            </div>

            {isAnyBusy && downloadProgress && (
              <div className="space-y-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B0A10]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#E5C07B] transition-all duration-150"
                    style={{ width: `${Math.max(4, downloadProgress.percent)}%` }}
                  />
                </div>
                <p className="text-xs font-mono text-[#B8B1CA] tabular-nums">
                  {isBusyDrive ? `${driveUploadPhase || 'Đang tải lên Drive'}: ` : 'Đang tải theo từng gói 4 MB: '}
                  {formatFileSize(downloadProgress.loaded)} / {formatFileSize(downloadProgress.total)} ({downloadProgress.percent}%)
                </p>
              </div>
            )}

            {msg && (
              <p className={`text-xs ${msg.kind === 'ok' ? 'text-[#E5C07B]' : 'text-red-300'}`}>
                {msg.text}
              </p>
            )}

            <div className="overflow-hidden rounded-lg border border-white/[0.1] bg-black">
              <video
                src={exportJob.outputUrl}
                controls
                playsInline
                preload="metadata"
                className="mx-auto max-h-[420px] w-full"
              />
            </div>
            <p className="text-xs leading-relaxed text-[#9B95AC]">
              File được tải chia gói an toàn 4 MB nên không bị đứt quãng hay giới hạn dung lượng trên iPhone, Android và máy tính. Trên iPhone: nhấn “Lưu vào Ảnh / Chia sẻ” → chọn “Lưu video” để lưu thẳng vào thư viện Ảnh.
            </p>
          </div>
        );
      })()}

      {/* Ready-to-Download Exported Videos from Server Disk (survives refreshes & server restarts!) */}
      {previousExports.length > 0 && (
        <div className="rounded-xl border border-[#7C3AED]/40 bg-[#14111E] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-[#E5C07B] shrink-0" aria-hidden="true" />
              <div>
                <h2 className="font-display text-sm font-bold text-[#F4F2F8] sm:text-base">
                  Video đã xuất sẵn sàng tải về máy ({previousExports.length})
                </h2>
                <p className="text-xs text-[#A9A3BA]">
                  Nhấn tải ngay — không cần xuất lại. Hỗ trợ chia gói 4 MB chống lỗi trên mọi thiết bị.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadSavedExports()}
              disabled={loadingExports}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B0A10] px-3 text-xs text-[#D6D3E0] hover:border-[#E5C07B]/50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingExports ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {previousExports.map((item) => {
              const key = `saved:${item.projectId}/${item.filename}`;
              const isBusyDl = downloadingKey === key;
              const isBusyShare = sharingKey === key;
              const isBusyDrive = savingDriveKey === key;
              const isAnyBusy = isBusyDl || isBusyShare || isBusyDrive;
              const driveUrl = driveLinks[key];
              const msg = downloadMessage?.key === key ? downloadMessage : null;
              return (
                <div
                  key={key}
                  className="rounded-lg border border-white/[0.09] bg-[#0B0A10] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#F4F2F8]">
                        {item.filename}
                      </p>
                      <p className="text-xs font-mono text-[#9B95AC] tabular-nums">
                        {formatFileSize(item.sizeBytes)} · {formatDateTime(item.createdAt)}
                        {estimateDownloadSec(item.sizeBytes)
                          ? ` · ~${estimateDownloadSec(item.sizeBytes)}s trên 4G`
                          : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isAnyBusy}
                        onClick={() => handleReliableDownload(key, item.downloadUrl, item.filename, item.sizeBytes)}
                        className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#E5C07B] px-4 py-2 text-xs font-bold text-[#0B0A10] transition-colors hover:bg-[#EDD096] disabled:opacity-60"
                      >
                        {isBusyDl ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isBusyDl ? `Đang tải ${downloadProgress?.percent ?? 0}%` : 'Tải về máy'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isAnyBusy}
                        onClick={() => void handleSaveToGoogleDrive(key, item.downloadUrl, item.filename, item.sizeBytes)}
                        className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#4285F4]/60 bg-[#4285F4]/15 px-3 py-2 text-xs font-semibold text-[#DCE9FF] hover:bg-[#4285F4]/25 disabled:opacity-50"
                      >
                        {isBusyDrive ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <HardDrive className="h-3.5 w-3.5" />
                        )}
                        <span>{isBusyDrive ? `Drive ${downloadProgress?.percent ?? 0}%` : 'Lưu lên Drive'}</span>
                      </button>

                      {driveUrl && (
                        <a
                          href={driveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[42px] items-center justify-center gap-1 rounded-lg border border-[#34A853]/60 bg-[#34A853]/15 px-3 py-2 text-xs font-semibold text-[#C8F7D6] hover:bg-[#34A853]/25"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Mở Drive</span>
                        </a>
                      )}

                      {supportsNativeFileShare && item.sizeBytes <= 120 * 1024 * 1024 && (
                        <button
                          type="button"
                          disabled={isAnyBusy}
                          onClick={() => handleSaveToPhoneGallery(key, item.downloadUrl, item.filename, item.sizeBytes)}
                          className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#7C3AED]/60 bg-[#7C3AED]/20 px-3 py-2 text-xs font-semibold text-[#E8DEFF] hover:bg-[#7C3AED]/35 disabled:opacity-50"
                        >
                          {isBusyShare ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Share2 className="h-3.5 w-3.5" />
                          )}
                          <span>{isBusyShare ? `${downloadProgress?.percent ?? 0}%` : 'Lưu vào Ảnh'}</span>
                        </button>
                      )}

                      <a
                        href={item.downloadUrl}
                        download={item.filename}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[42px] items-center justify-center gap-1 rounded-lg border border-white/[0.12] bg-[#1A1726] px-3 py-2 text-xs text-[#D6D3E0] hover:border-[#E5C07B]/50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Mở</span>
                      </a>
                    </div>
                  </div>

                  {isAnyBusy && downloadProgress && (
                    <div className="space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#171323]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#E5C07B] transition-all duration-150"
                          style={{ width: `${Math.max(4, downloadProgress.percent)}%` }}
                        />
                      </div>
                      <p className="text-[11px] font-mono text-[#B8B1CA] tabular-nums">
                        {isBusyDrive ? `${driveUploadPhase || 'Đang tải lên Drive'}: ` : ''}
                        {formatFileSize(downloadProgress.loaded)} / {formatFileSize(downloadProgress.total)} ({downloadProgress.percent}%)
                      </p>
                    </div>
                  )}

                  {msg && (
                    <p className={`text-xs ${msg.kind === 'ok' ? 'text-[#E5C07B]' : 'text-red-300'}`}>
                      {msg.text}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Export Progress / Error */}
      {exportJob && exportJob.status !== 'completed' && (
        <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-6 space-y-4">
          {exportJob.status !== 'failed' && exportJob.status !== 'cancelled' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F2F8]">
                  <Loader2 className="h-4.5 w-4.5 animate-spin text-[#E5C07B]" aria-hidden="true" />
                  <span>{exportJob.stageLabel}</span>
                </div>
                <span className="font-mono text-sm font-bold text-[#E5C07B] tabular-nums">
                  {exportJob.progress}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#0B0A10]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#E5C07B] transition-all duration-300"
                  style={{ width: `${Math.max(3, exportJob.progress)}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#9B95AC] font-mono tabular-nums">
                <span>Đã xử lý: {formatTime(exportJob.elapsedSeconds)}</span>
                {exportJob.etaSeconds !== null && exportJob.etaSeconds > 0 && (
                  <span>Còn khoảng: ~{formatTime(exportJob.etaSeconds)}</span>
                )}
              </div>
            </div>
          )}

          {exportJob.status === 'failed' && (
            <div className="flex items-start gap-3 rounded-lg border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Xuất video thất bại</p>
                <p className="mt-1 text-xs leading-relaxed text-red-200/90">{exportJob.error}</p>
              </div>
            </div>
          )}

          {exportJob.status === 'cancelled' && (
            <p className="text-sm text-[#A9A3BA]">Quá trình xuất video đã được hủy.</p>
          )}
        </div>
      )}

      {/* Dedicated 1-Tap Quick Phone Export Card */}
      <div className="rounded-xl border border-[#E5C07B]/40 bg-[#171323] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E5C07B]/15 text-[#E5C07B]">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#F4F2F8]">
                Xuất nhanh 1 chạm tải về điện thoại
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[#B8B1CA]">
                Mã hóa 1 bước siêu tốc (720p H.264, dung lượng nhẹ ~15–22 MB cho bài 3–4 phút, AAC stereo) giúp xuất nhanh và tải tức thì về mọi dòng iPhone & Android.
              </p>
            </div>
          </div>
          <label className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-xs text-[#D6D3E0]">
            <input
              type="checkbox"
              checked={autoDownload}
              onChange={(e) => setAutoDownload(e.target.checked)}
              className="h-4 w-4 accent-[#E5C07B]"
            />
            <span>Tự tải về khi xong</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            disabled={!canExport}
            onClick={() => onQuickPhoneExport('9:16', autoDownload)}
            className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#E5C07B] px-4 py-2.5 text-xs font-bold text-[#0B0A10] transition-colors hover:bg-[#EDD096] disabled:opacity-45 sm:text-sm"
          >
            <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nhanh 9:16 (TikTok / Shorts)</span>
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => onQuickPhoneExport('16:9', autoDownload)}
            className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[#E5C07B]/50 bg-[#0B0A10] px-4 py-2.5 text-xs font-semibold text-[#F4F2F8] transition-colors hover:bg-[#E5C07B]/15 disabled:opacity-45 sm:text-sm"
          >
            <Zap className="h-4 w-4 shrink-0 text-[#E5C07B]" aria-hidden="true" />
            <span>Nhanh 16:9 (YouTube)</span>
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => onQuickPhoneExport('1:1', autoDownload)}
            className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[#E5C07B]/50 bg-[#0B0A10] px-4 py-2.5 text-xs font-semibold text-[#F4F2F8] transition-colors hover:bg-[#E5C07B]/15 disabled:opacity-45 sm:text-sm"
          >
            <Zap className="h-4 w-4 shrink-0 text-[#E5C07B]" aria-hidden="true" />
            <span>Nhanh 1:1 (Facebook)</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-6 space-y-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F4F2F8]">
            Tùy chỉnh xuất video MP4 H.264 đầy đủ
          </h2>
          <p className="mt-1 text-sm text-[#A9A3BA]">
            Chọn độ phân giải 720p / Full HD 1080p / 4K và hiệu ứng chuyển động Ken Burns đầy đủ cho từng cảnh.
          </p>
        </div>

        {/* Aspect Ratio */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[#D6D3E0]">Tỷ lệ khung hình</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {ASPECT_RATIO_OPTIONS.map((item) => {
              const active = options.aspectRatio === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOptionsChange({ aspectRatio: item.id })}
                  className={`flex min-h-[58px] flex-col items-start justify-center rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? 'border-[#E5C07B] bg-[#E5C07B]/[0.1]'
                      : 'border-white/[0.09] bg-[#0B0A10] hover:border-white/[0.24]'
                  }`}
                >
                  <span className={`text-sm font-semibold ${active ? 'text-[#E5C07B]' : 'text-[#F4F2F8]'}`}>
                    {item.label}
                  </span>
                  <span className="text-xs text-[#9B95AC]">{item.platform}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Resolution */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-[#D6D3E0]">Độ phân giải</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {RESOLUTION_OPTIONS.map((item) => {
              const active = options.resolution === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOptionsChange({ resolution: item.id })}
                  className={`flex min-h-[58px] flex-col items-start justify-center rounded-xl border px-4 py-3 text-left transition-colors ${
                    active
                      ? 'border-[#E5C07B] bg-[#E5C07B]/[0.1]'
                      : 'border-white/[0.09] bg-[#0B0A10] hover:border-white/[0.24]'
                  }`}
                >
                  <span className={`text-sm font-semibold ${active ? 'text-[#E5C07B]' : 'text-[#F4F2F8]'}`}>
                    {item.label}
                  </span>
                  <span className="text-xs text-[#9B95AC]">{item.note}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Audio Source, FPS & Quality */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#A9A3BA]">Nguồn âm thanh</label>
            <select
              value={options.audioSource}
              onChange={(e) => onOptionsChange({ audioSource: e.target.value as 'original' | 'beat' })}
              className="min-h-[44px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-sm text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
            >
              <option value="original">Bản nhạc gốc (giữ chất lượng cao)</option>
              <option value="beat" disabled={!hasBeat}>
                {hasBeat
                  ? hasVocalCutBeat
                    ? 'Beat tách vocal — Karaoke (không lời)'
                    : 'Beat / Instrumental (Karaoke)'
                  : 'Beat (chưa tách vocal hoặc tải file Beat)'}
              </option>
            </select>
            {hasBeat && options.audioSource === 'beat' && (
              <p className="mt-1 text-[11px] text-[#E5C07B]">
                Video xuất ra sẽ dùng bản Karaoke chỉ beat.
              </p>
            )}
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#A9A3BA]">Tốc độ khung hình</label>
            <select
              value={options.fps}
              onChange={(e) => onOptionsChange({ fps: Number(e.target.value) as 24 | 30 })}
              className="min-h-[44px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-sm text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
            >
              <option value={24}>24 fps (Điện ảnh mượt, xuất nhanh)</option>
              <option value={30}>30 fps (Chuẩn YouTube / TikTok)</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#A9A3BA]">Tốc độ & chất lượng mã hóa</label>
            <select
              value={options.quality}
              onChange={(e) =>
                onOptionsChange({
                  quality: e.target.value as 'quick_phone' | 'mobile_fast' | 'balanced' | 'high',
                })
              }
              className="min-h-[44px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-sm text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
            >
              <option value="quick_phone">Xuất nhanh 1 bước (Điện thoại — nhanh nhất, siêu nhẹ)</option>
              <option value="mobile_fast">Nhanh + Ken Burns (Tối ưu di động)</option>
              <option value="balanced">Cân bằng (CRF 21 — rõ nét, gọn nhẹ)</option>
              <option value="high">Chất lượng cao (CRF 18 — siêu nét)</option>
            </select>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {!exporting ? (
            <button
              type="button"
              disabled={!canExport}
              onClick={onStartExport}
              className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#E5C07B] px-6 py-3.5 text-sm font-bold text-[#0B0A10] transition-colors hover:bg-[#EDD096] disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none sm:min-w-[260px]"
            >
              <Film className="h-5 w-5" aria-hidden="true" />
              <span>XUẤT VIDEO MP4 ({options.resolution.toUpperCase()} · {options.aspectRatio})</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onCancelExport}
              className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-6 py-3.5 text-sm font-semibold text-red-200 hover:bg-red-500/25"
            >
              <StopCircle className="h-5 w-5" aria-hidden="true" />
              <span>Hủy xuất video</span>
            </button>
          )}

          {lyricCount > 0 && (
            <>
              <button
                type="button"
                onClick={() => onDownloadSubtitles('srt')}
                className="flex min-h-[48px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1A1726] px-4 text-xs font-medium text-[#D6D3E0] hover:border-[#E5C07B]/50"
              >
                <FileText className="h-4 w-4" />
                <span>Tải phụ đề .SRT</span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadSubtitles('ass')}
                className="flex min-h-[48px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1A1726] px-4 text-xs font-medium text-[#D6D3E0] hover:border-[#E5C07B]/50"
              >
                <FileText className="h-4 w-4" />
                <span>Tải Karaoke .ASS</span>
              </button>
            </>
          )}
        </div>

        {!hasSong && (
          <p className="text-xs text-[#F3DFAF]">
            Bạn cần tải bài hát ở bước “Tạo MV” trước khi xuất video.
          </p>
        )}
        {hasSong && sceneCount === 0 && (
          <p className="text-xs text-[#F3DFAF]">
            Bạn cần nhấn “TỰ ĐỘNG TẠO MV” hoặc thêm ít nhất 1 cảnh quay trước khi xuất MP4.
          </p>
        )}
      </div>
    </div>
  );
};

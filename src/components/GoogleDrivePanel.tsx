import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Download,
  ExternalLink,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  LogOut,
  Music,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createDriveFolder,
  deleteDriveFile,
  downloadDriveFileBlob,
  DriveApiError,
  ensurePitaFolder,
  isAudioFile,
  isDriveFolder,
  isImageFile,
  isLyricsFile,
  isVideoFile,
  listDriveFiles,
  uploadBlobToDriveResumable,
  type DriveFileItem,
  type DriveFilterKind,
} from '../services/googleDrive.ts';
import { formatFileSize } from '../utils/time.ts';
import { triggerBlobDownload } from '../utils/download.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface FolderCrumb {
  id: string;
  name: string;
}

interface GoogleDrivePanelProps {
  isCheckingAuth: boolean;
  user: User | null;
  token: string | null;
  isSigningIn: boolean;
  authNotice: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
  onImportAudio: (file: File) => Promise<void>;
  onImportLyrics: (file: File) => Promise<void>;
}

const FILTER_OPTIONS: Array<{ id: DriveFilterKind; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'audio', label: 'Nhạc (MP3/WAV)' },
  { id: 'video', label: 'Video MP4' },
  { id: 'image', label: 'Ảnh' },
  { id: 'lyrics', label: 'Lời (TXT/LRC)' },
];

export const GoogleDrivePanel: React.FC<GoogleDrivePanelProps> = ({
  isCheckingAuth,
  user,
  token,
  isSigningIn,
  authNotice,
  onSignIn,
  onSignOut,
  onAuthExpired,
  onImportAudio,
  onImportLyrics,
}) => {
  const [breadcrumbs, setBreadcrumbs] = useState<FolderCrumb[]>([
    { id: 'root', name: 'Google Drive của tôi' },
  ]);
  const [filter, setFilter] = useState<DriveFilterKind>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadLabel, setUploadLabel] = useState('');

  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<DriveFileItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  const fetchFiles = useCallback(
    async (opts?: { pageToken?: string; append?: boolean }) => {
      if (!token) return;
      if (opts?.append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await listDriveFiles({
          token,
          folderId: searchQuery ? undefined : currentFolder.id,
          search: searchQuery || undefined,
          filter,
          pageToken: opts?.pageToken,
        });
        setFiles((prev) => (opts?.append ? [...prev, ...res.files] : res.files));
        setNextPageToken(res.nextPageToken);
      } catch (err) {
        if (err instanceof DriveApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách file từ Google Drive.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [token, currentFolder.id, searchQuery, filter, onAuthExpired]
  );

  useEffect(() => {
    if (token) {
      void fetchFiles();
    } else {
      setFiles([]);
      setNextPageToken(undefined);
    }
  }, [token, fetchFiles]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(searchInput.trim());
  };

  const handleOpenFolder = (folder: DriveFileItem) => {
    setSearchInput('');
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleJumpBreadcrumb = (idx: number) => {
    setSearchInput('');
    setSearchQuery('');
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
  };

  const handleOpenPitaFolder = async () => {
    if (!token) return;
    setStatusMessage(null);
    setLoading(true);
    try {
      const folder = await ensurePitaFolder(token);
      setSearchInput('');
      setSearchQuery('');
      setBreadcrumbs([
        { id: 'root', name: 'Google Drive của tôi' },
        { id: folder.id, name: folder.name },
      ]);
      setStatusMessage({ kind: 'ok', text: 'Đã mở thư mục PITA MV STUDIO trên Google Drive.' });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể mở thư mục PITA MV STUDIO.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newFolderName.trim()) return;
    setCreatingFolder(true);
    setStatusMessage(null);
    try {
      await createDriveFolder(token, newFolderName.trim(), currentFolder.id);
      setNewFolderName('');
      setShowNewFolder(false);
      setStatusMessage({ kind: 'ok', text: 'Đã tạo thư mục mới trên Google Drive.' });
      await fetchFiles();
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể tạo thư mục.',
      });
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleUploadLocalFile = async (file: File) => {
    if (!token) return;
    setUploading(true);
    setUploadPercent(0);
    setUploadLabel(file.name);
    setStatusMessage(null);
    try {
      await uploadBlobToDriveResumable({
        token,
        blob: file,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        parentId: currentFolder.id,
        onProgress: (pct) => setUploadPercent(pct),
      });
      setStatusMessage({ kind: 'ok', text: `Đã tải "${file.name}" lên Google Drive thành công!` });
      await fetchFiles();
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Tải file lên Google Drive thất bại.',
      });
    } finally {
      setUploading(false);
      setUploadPercent(0);
      setUploadLabel('');
    }
  };

  const handleUseAsAudio = async (item: DriveFileItem) => {
    if (!token) return;
    setBusyFileId(item.id);
    setStatusMessage(null);
    try {
      const blob = await downloadDriveFileBlob(token, item.id);
      const mime = item.mimeType || 'audio/mpeg';
      const file = new File([blob], item.name, { type: mime });
      await onImportAudio(file);
      setStatusMessage({ kind: 'ok', text: `Đã nạp bài hát "${item.name}" vào phòng dựng MV.` });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể nạp bài hát từ Google Drive.',
      });
    } finally {
      setBusyFileId(null);
    }
  };

  const handleUseAsLyrics = async (item: DriveFileItem) => {
    if (!token) return;
    setBusyFileId(item.id);
    setStatusMessage(null);
    try {
      const blob = await downloadDriveFileBlob(token, item.id);
      const file = new File([blob], item.name, { type: item.mimeType || 'text/plain' });
      await onImportLyrics(file);
      setStatusMessage({ kind: 'ok', text: `Đã nạp lời bài hát từ "${item.name}".` });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể nạp file lời từ Google Drive.',
      });
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDownloadFile = async (item: DriveFileItem) => {
    if (!token) return;
    setBusyFileId(item.id);
    setStatusMessage(null);
    try {
      const blob = await downloadDriveFileBlob(token, item.id);
      triggerBlobDownload(blob, item.name);
      setStatusMessage({ kind: 'ok', text: `Đang tải "${item.name}" về thiết bị.` });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể tải file từ Google Drive.',
      });
    } finally {
      setBusyFileId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!token || !confirmDelete) return;
    setDeleting(true);
    setStatusMessage(null);
    try {
      await deleteDriveFile(token, confirmDelete.id);
      const deletedName = confirmDelete.name;
      setConfirmDelete(null);
      setFiles((prev) => prev.filter((f) => f.id !== confirmDelete.id));
      setStatusMessage({ kind: 'ok', text: `Đã xóa "${deletedName}" khỏi Google Drive.` });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        setConfirmDelete(null);
        onAuthExpired();
        return;
      }
      setStatusMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể xóa file khỏi Google Drive.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const renderIcon = (item: DriveFileItem) => {
    if (isDriveFolder(item)) return <Folder className="h-5 w-5 text-[#E5C07B]" />;
    if (isAudioFile(item)) return <FileAudio className="h-5 w-5 text-[#A78BFA]" />;
    if (isVideoFile(item)) return <FileVideo className="h-5 w-5 text-[#F3C969]" />;
    if (isImageFile(item)) return <FileImage className="h-5 w-5 text-[#67E8F9]" />;
    return <FileText className="h-5 w-5 text-[#A9A3BA]" />;
  };

  const formatDate = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-white/[0.08] bg-[#12101A]">
        <div className="flex items-center gap-2.5 text-sm text-[#B8B1CA]">
          <Loader2 className="h-5 w-5 animate-spin text-[#E5C07B]" />
          <span>Đang kiểm tra kết nối Google Drive...</span>
        </div>
      </div>
    );
  }

  // Signed-out connect screen (strictly no fake/seeded Drive data)
  if (!token) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-[#7C3AED]/35 bg-[#12101A] p-6 sm:p-8 text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E5C07B]/40 bg-[#1B152C]">
          <HardDrive className="h-7 w-7 text-[#E5C07B]" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h2 className="font-display text-xl font-bold text-[#F4F2F8]">
            Kết nối Google Drive với PITA MV STUDIO
          </h2>
          <p className="text-sm leading-relaxed text-[#A9A3BA]">
            Đăng nhập bằng tài khoản Google để lấy nhạc MP3/WAV/M4A, lời bài hát TXT/LRC từ Drive và lưu trực tiếp video MV MP4 đã xuất vào thư mục riêng trên Google Drive để tải nhanh trên mọi dòng điện thoại.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 text-left text-xs text-[#C8BFE0] sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0A10] p-3">
            <Music className="mb-1.5 h-4 w-4 text-[#A78BFA]" />
            <p className="font-semibold text-[#F4F2F8]">Nạp nhạc từ Drive</p>
            <p className="mt-0.5 text-[#9B95AC]">Chọn thẳng file MP3, WAV, M4A để dựng MV.</p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0A10] p-3">
            <Cloud className="mb-1.5 h-4 w-4 text-[#E5C07B]" />
            <p className="font-semibold text-[#F4F2F8]">Lưu MV MP4 lên Drive</p>
            <p className="mt-0.5 text-[#9B95AC]">Tải lên an toàn dung lượng lớn kèm tiến trình %.</p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0A10] p-3">
            <Folder className="mb-1.5 h-4 w-4 text-[#A78BFA]" />
            <p className="font-semibold text-[#F4F2F8]">Quản lý thư mục</p>
            <p className="mt-0.5 text-[#9B95AC]">Tạo thư mục, tìm kiếm và tải file mọi lúc.</p>
          </div>
        </div>

        <div className="pt-1">
          <GoogleSignInButton onClick={onSignIn} loading={isSigningIn} />
        </div>

        {authNotice && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-left text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{authNotice}</span>
          </div>
        )}

        <p className="text-[11px] text-[#7E7891]">
          Mã truy cập Google chỉ được lưu tạm trong bộ nhớ phiên hiện tại, tự xóa khi bạn đóng trang hoặc đăng xuất.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Account & Quick Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.09] bg-[#12101A] p-4">
        <div className="flex min-w-0 items-center gap-3">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Google Account'}
              className="h-9 w-9 rounded-full border border-[#E5C07B]/40 object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#7C3AED]/25 text-xs font-bold text-[#E5C07B]">
              {(user?.displayName || user?.email || 'G')[0].toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#F4F2F8]">
              {user?.displayName || 'Tài khoản Google'}
            </p>
            <p className="truncate text-xs text-[#9B95AC]">{user?.email || 'Đã kết nối Google Drive'}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleOpenPitaFolder()}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5C07B]/45 bg-[#1B152C] px-3 text-xs font-semibold text-[#E5C07B] hover:bg-[#251D3D]"
          >
            <Folder className="h-3.5 w-3.5" />
            <span>Thư mục PITA MV</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#E5C07B] px-3 text-xs font-bold text-[#0B0A10] hover:bg-[#EDD096] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Tải lên Drive</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadLocalFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => setShowNewFolder((v) => !v)}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B0A10] px-3 text-xs font-medium text-[#D6D3E0] hover:border-[#E5C07B]/50"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Tạo thư mục</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-xs text-[#A9A3BA] hover:border-red-400/50 hover:text-red-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>

      {/* Upload Progress */}
      {uploading && (
        <div className="rounded-xl border border-[#E5C07B]/40 bg-[#171323] p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-[#F4F2F8] truncate">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E5C07B] shrink-0" />
              Đang tải “{uploadLabel}” lên Google Drive...
            </span>
            <span className="font-mono font-bold text-[#E5C07B]">{uploadPercent}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#0B0A10]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#E5C07B] transition-all duration-150"
              style={{ width: `${Math.max(4, uploadPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* New Folder Form */}
      {showNewFolder && (
        <form
          onSubmit={(e) => void handleCreateFolder(e)}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.1] bg-[#12101A] p-3"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Nhập tên thư mục mới..."
            className="min-h-[40px] flex-1 rounded-lg border border-white/[0.12] bg-[#0B0A10] px-3 text-sm text-[#F4F2F8] placeholder:text-[#7A748B] focus:border-[#E5C07B] focus:outline-none"
          />
          <button
            type="submit"
            disabled={creatingFolder || !newFolderName.trim()}
            className="min-h-[40px] rounded-lg bg-[#E5C07B] px-4 text-xs font-bold text-[#0B0A10] hover:bg-[#EDD096] disabled:opacity-50"
          >
            {creatingFolder ? 'Đang tạo...' : 'Tạo'}
          </button>
          <button
            type="button"
            onClick={() => setShowNewFolder(false)}
            className="min-h-[40px] rounded-lg border border-white/[0.12] px-3 text-xs text-[#A9A3BA] hover:text-white"
          >
            Hủy
          </button>
        </form>
      )}

      {statusMessage && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            statusMessage.kind === 'ok'
              ? 'border-[#E5C07B]/40 bg-[#E5C07B]/10 text-[#F5DC9F]'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {statusMessage.kind === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#E5C07B]" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {statusMessage.text}
          </span>
          <button type="button" onClick={() => setStatusMessage(null)} className="text-current opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Search, Filter & Breadcrumbs */}
      <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={`${crumb.id}-${idx}`}>
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[#6D677E]" />}
                <button
                  type="button"
                  onClick={() => handleJumpBreadcrumb(idx)}
                  className={`rounded px-1.5 py-1 transition-colors ${
                    idx === breadcrumbs.length - 1
                      ? 'font-semibold text-[#E5C07B]'
                      : 'text-[#A9A3BA] hover:text-white'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A748B]" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm file trên Drive..."
                className="min-h-[36px] w-44 sm:w-56 rounded-lg border border-white/[0.1] bg-[#0B0A10] pl-8 pr-3 text-xs text-[#F4F2F8] placeholder:text-[#7A748B] focus:border-[#E5C07B] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void fetchFiles()}
              disabled={loading}
              aria-label="Làm mới danh sách"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#0B0A10] text-[#A9A3BA] hover:text-[#E5C07B]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </form>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`min-h-[32px] rounded-lg px-3 text-xs font-medium transition-colors ${
                filter === opt.id
                  ? 'bg-[#7C3AED] text-white'
                  : 'border border-white/[0.08] bg-[#0B0A10] text-[#A9A3BA] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* File List */}
        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 p-4 text-xs text-red-200">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => void fetchFiles()}
              className="rounded-lg bg-red-500/20 px-3 py-1.5 font-semibold text-red-100 hover:bg-red-500/35"
            >
              Thử lại
            </button>
          </div>
        ) : loading ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-14 animate-pulse rounded-lg border border-white/[0.06] bg-[#0B0A10]"
              />
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.12] bg-[#0B0A10]/60 py-12 text-center">
            <Folder className="mx-auto h-8 w-8 text-[#5F5970]" />
            <p className="mt-2 text-sm font-medium text-[#D6D3E0]">
              {searchQuery ? 'Không tìm thấy file phù hợp' : 'Thư mục này đang trống'}
            </p>
            <p className="mt-1 text-xs text-[#8D87A0]">
              Hãy nhấn “Tải lên Drive” hoặc xuất MV và chọn “Lưu lên Google Drive”.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0B0A10]">
            {files.map((item) => {
              const folder = isDriveFolder(item);
              const audio = isAudioFile(item);
              const lyrics = isLyricsFile(item);
              const busy = busyFileId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 hover:bg-white/[0.02]"
                >
                  <button
                    type="button"
                    onClick={() => (folder ? handleOpenFolder(item) : undefined)}
                    className={`flex min-w-0 flex-1 items-center gap-3 text-left ${
                      folder ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#161320]">
                      {renderIcon(item)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#F4F2F8]">{item.name}</p>
                      <p className="text-[11px] font-mono text-[#8D87A0]">
                        {folder
                          ? 'Thư mục'
                          : `${item.size ? formatFileSize(Number(item.size)) : '—'}${
                              item.modifiedTime ? ` · ${formatDate(item.modifiedTime)}` : ''
                            }`}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {folder ? (
                      <button
                        type="button"
                        onClick={() => handleOpenFolder(item)}
                        className="min-h-[34px] rounded-lg border border-white/[0.12] bg-[#161320] px-3 text-xs font-medium text-[#E5C07B] hover:border-[#E5C07B]/50"
                      >
                        Mở
                      </button>
                    ) : (
                      <>
                        {audio && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUseAsAudio(item)}
                            className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#E5C07B] px-3 text-xs font-bold text-[#0B0A10] hover:bg-[#EDD096] disabled:opacity-50"
                          >
                            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Music className="h-3 w-3" />}
                            <span>Dùng làm nhạc</span>
                          </button>
                        )}
                        {lyrics && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUseAsLyrics(item)}
                            className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#7C3AED] px-3 text-xs font-semibold text-white hover:bg-[#8B5CF6] disabled:opacity-50"
                          >
                            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileText className="h-3 w-3" />}
                            <span>Nạp lời</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDownloadFile(item)}
                          title="Tải file về máy"
                          className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/[0.12] bg-[#161320] text-[#D6D3E0] hover:border-[#E5C07B]/50"
                        >
                          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        </button>
                        {item.webViewLink && (
                          <a
                            href={item.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Mở trên Google Drive"
                            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/[0.12] bg-[#161320] text-[#D6D3E0] hover:border-[#E5C07B]/50"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(item)}
                      title="Xóa khỏi Google Drive"
                      className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#161320] text-[#A9A3BA] hover:border-red-500/50 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {nextPageToken && !loading && (
          <div className="pt-1 text-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchFiles({ pageToken: nextPageToken, append: true })}
              className="min-h-[38px] rounded-lg border border-white/[0.12] bg-[#0B0A10] px-4 text-xs font-medium text-[#D6D3E0] hover:border-[#E5C07B]/50 disabled:opacity-50"
            >
              {loadingMore ? 'Đang tải thêm...' : 'Tải thêm file'}
            </button>
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal for Deleting Files (MANDATORY safety check) */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => !deleting && setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-red-500/40 bg-[#12101A] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div>
                <h3 className="font-display text-base font-bold text-[#F4F2F8]">
                  Xác nhận xóa khỏi Google Drive
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#B8B1CA]">
                  Bạn có chắc muốn xóa vĩnh viễn {isDriveFolder(confirmDelete) ? 'thư mục' : 'file'}{' '}
                  <strong className="text-white">“{confirmDelete.name}”</strong> khỏi Google Drive không? Thao tác này không thể hoàn tác.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="min-h-[40px] rounded-lg border border-white/[0.12] bg-[#1A1726] px-4 text-xs font-medium text-[#D6D3E0] hover:text-white disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] rounded-lg bg-red-500 px-4 text-xs font-bold text-white hover:bg-red-600 disabled:opacity-60"
              >
                {deleting ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

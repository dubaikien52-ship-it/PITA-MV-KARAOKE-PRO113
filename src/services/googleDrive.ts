export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
  parents?: string[];
}

export type DriveFilterKind = 'all' | 'audio' | 'video' | 'image' | 'lyrics';

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export function isDriveFolder(item: DriveFileItem): boolean {
  return item.mimeType === FOLDER_MIME;
}

export function isAudioFile(item: DriveFileItem): boolean {
  return (
    item.mimeType.startsWith('audio/') ||
    /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(item.name)
  );
}

export function isLyricsFile(item: DriveFileItem): boolean {
  return (
    item.mimeType === 'text/plain' ||
    /\.(txt|lrc)$/i.test(item.name)
  );
}

export function isImageFile(item: DriveFileItem): boolean {
  return (
    item.mimeType.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp)$/i.test(item.name)
  );
}

export function isVideoFile(item: DriveFileItem): boolean {
  return (
    item.mimeType.startsWith('video/') ||
    /\.mp4$/i.test(item.name)
  );
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseErrorResponse(res: Response, fallback: string): Promise<DriveApiError> {
  let msg = fallback;
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    if (data?.error?.message) {
      msg = data.error.message;
    }
  } catch {
    // ignore non-JSON body
  }
  if (res.status === 401) {
    return new DriveApiError('Phiên kết nối Google Drive đã hết hạn. Vui lòng đăng nhập lại.', 401);
  }
  if (res.status === 403) {
    return new DriveApiError(`Không có quyền truy cập Google Drive: ${msg}`, 403);
  }
  return new DriveApiError(msg, res.status);
}

export async function listDriveFiles(params: {
  token: string;
  folderId?: string;
  search?: string;
  filter?: DriveFilterKind;
  pageToken?: string;
}): Promise<{ files: DriveFileItem[]; nextPageToken?: string }> {
  const clauses: string[] = ['trashed = false'];
  const trimmedSearch = params.search?.trim() || '';

  if (trimmedSearch) {
    clauses.push(`name contains '${escapeDriveQuery(trimmedSearch)}'`);
  } else if (params.folderId) {
    clauses.push(`'${escapeDriveQuery(params.folderId)}' in parents`);
  }

  if (params.filter === 'audio') {
    clauses.push(`(mimeType contains 'audio/' or mimeType = '${FOLDER_MIME}' or name contains '.mp3' or name contains '.wav' or name contains '.m4a')`);
  } else if (params.filter === 'video') {
    clauses.push(`(mimeType contains 'video/' or mimeType = '${FOLDER_MIME}' or name contains '.mp4')`);
  } else if (params.filter === 'image') {
    clauses.push(`(mimeType contains 'image/' or mimeType = '${FOLDER_MIME}')`);
  } else if (params.filter === 'lyrics') {
    clauses.push(`(mimeType = 'text/plain' or mimeType = '${FOLDER_MIME}' or name contains '.txt' or name contains '.lrc')`);
  }

  const query = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '40',
    orderBy: 'folder,modifiedTime desc',
    fields:
      'nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,webContentLink,thumbnailLink,iconLink,parents)',
  });
  if (params.pageToken) {
    query.set('pageToken', params.pageToken);
  }

  const res = await fetch(`${DRIVE_API}/files?${query.toString()}`, {
    headers: { Authorization: `Bearer ${params.token}` },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Không thể tải danh sách file từ Google Drive.');
  }
  const data = (await res.json()) as { files?: DriveFileItem[]; nextPageToken?: string };
  return {
    files: Array.isArray(data.files) ? data.files : [],
    nextPageToken: data.nextPageToken,
  };
}

export async function downloadDriveFileBlob(token: string, fileId: string): Promise<Blob> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Không thể tải file từ Google Drive.');
  }
  return res.blob();
}

export async function createDriveFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<DriveFileItem> {
  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: name.trim() || 'Thư mục mới',
    mimeType: FOLDER_MIME,
  };
  if (parentId && parentId !== 'root') {
    metadata.parents = [parentId];
  }
  const res = await fetch(`${DRIVE_API}/files?fields=id,name,mimeType,webViewLink,modifiedTime`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Không thể tạo thư mục trên Google Drive.');
  }
  return (await res.json()) as DriveFileItem;
}

export async function ensurePitaFolder(token: string): Promise<DriveFileItem> {
  const q = `name = 'PITA MV STUDIO' and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const searchParams = new URLSearchParams({
    q,
    pageSize: '1',
    fields: 'files(id,name,mimeType,webViewLink,modifiedTime)',
  });
  const res = await fetch(`${DRIVE_API}/files?${searchParams.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res, 'Không thể kiểm tra thư mục PITA MV STUDIO trên Drive.');
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  if (data.files && data.files.length > 0) {
    return data.files[0];
  }
  return createDriveFolder(token, 'PITA MV STUDIO');
}

export async function uploadBlobToDriveResumable(params: {
  token: string;
  blob: Blob;
  filename: string;
  mimeType: string;
  parentId?: string;
  onProgress?: (percent: number, uploadedBytes: number, totalBytes: number) => void;
}): Promise<DriveFileItem> {
  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: params.filename,
    mimeType: params.mimeType,
  };
  if (params.parentId && params.parentId !== 'root') {
    metadata.parents = [params.parentId];
  }

  // 1. Start resumable upload session
  const initRes = await fetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink,webContentLink,modifiedTime`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': params.mimeType,
        'X-Upload-Content-Length': String(params.blob.size),
      },
      body: JSON.stringify(metadata),
    }
  );
  if (!initRes.ok) {
    throw await parseErrorResponse(initRes, 'Không thể khởi tạo tải file lên Google Drive.');
  }
  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive không trả về đường dẫn tải lên (Location).');
  }

  // 2. Upload via XMLHttpRequest for real upload progress events
  return new Promise<DriveFileItem>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', params.mimeType);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && params.onProgress) {
        const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
        params.onProgress(pct, ev.loaded, ev.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const file = JSON.parse(xhr.responseText) as DriveFileItem;
          params.onProgress?.(100, params.blob.size, params.blob.size);
          resolve(file);
        } catch {
          reject(new Error('Phản hồi tải lên Google Drive không hợp lệ.'));
        }
      } else if (xhr.status === 401) {
        reject(new DriveApiError('Phiên kết nối Google Drive đã hết hạn. Vui lòng đăng nhập lại.', 401));
      } else {
        reject(new DriveApiError(`Tải lên Google Drive thất bại (mã lỗi ${xhr.status}).`, xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Mất kết nối mạng khi đang tải file lên Google Drive.'));
    };

    xhr.send(params.blob);
  });
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 204) {
    throw await parseErrorResponse(res, 'Không thể xóa file khỏi Google Drive.');
  }
}

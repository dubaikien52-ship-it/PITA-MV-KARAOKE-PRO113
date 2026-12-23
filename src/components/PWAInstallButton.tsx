import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Monitor,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

const SHARED_PROD_URL = 'https://ais-pre-2bhjtnttq6n42yun4x7jje-337461262748.asia-southeast1.run.app';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Hide when already launched as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const getPublicAppUrl = () => {
    if (typeof window === 'undefined') return SHARED_PROD_URL;
    const origin = window.location.origin;
    if (origin.includes('localhost') || origin.includes('ais-dev-')) {
      return SHARED_PROD_URL;
    }
    return origin;
  };

  const handleCopyUrl = async () => {
    const url = getPublicAppUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback: ignore if clipboard blocked inside sandbox
    }
  };

  const handleDownloadTwaConfig = () => {
    const appUrl = getPublicAppUrl();
    const host = appUrl.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const twaManifest = {
      packageId: 'studio.pitamv.app',
      host,
      name: 'PITA MV STUDIO',
      launcherName: 'PITA MV',
      display: 'standalone',
      themeColor: '#0B0A10',
      navigationColor: '#0B0A10',
      navigationColorDark: '#0B0A10',
      navigationDividerColor: '#0B0A10',
      backgroundColor: '#0B0A10',
      enableNotifications: false,
      startUrl: '/',
      iconUrl: `${appUrl}/pwa-512x512.png`,
      maskableIconUrl: `${appUrl}/pwa-maskable-512x512.png`,
      splashScreenFadeOutDuration: 300,
      signingKey: {
        path: './android.keystore',
        alias: 'android',
      },
      appVersionName: '1.0.0',
      appVersionCode: 1,
      shortcuts: [],
      generatorApp: 'pita-mv-studio',
      webManifestUrl: `${appUrl}/manifest.webmanifest`,
      fallbackType: 'customtabs',
      orientation: 'default',
      minSdkVersion: 21,
      isChromeOSOnly: false,
    };

    const blob = new Blob([JSON.stringify(twaManifest, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'twa-manifest.json';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
  };

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  const publicUrl = getPublicAppUrl();

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#E5C07B] px-3 py-2 text-xs font-bold text-[#0B0A10] transition-colors hover:bg-[#EDD096] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C07B]"
        title="Cài đặt PITA MV STUDIO về điện thoại hoặc đóng gói APK Android"
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Cài đặt về máy</span>
        <span className="sm:hidden">Cài app</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E5C07B]/35 bg-[#12101A] p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="PITA MV STUDIO"
                  className="h-12 w-12 rounded-xl border border-[#E5C07B]/40 object-cover"
                />
                <div>
                  <h3
                    id="pwa-install-title"
                    className="font-display text-base font-bold text-[#F4F2F8]"
                  >
                    Cài đặt &amp; Đóng gói APK Android
                  </h3>
                  <p className="text-xs text-[#A9A3BA]">
                    Mở toàn màn hình như app thật trên điện thoại &amp; PC
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Đóng hướng dẫn"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#1A1726] text-[#A9A3BA] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="rounded-xl border border-[#E5C07B]/35 bg-[#E5C07B]/10 p-3 text-xs leading-relaxed text-[#F5DC9F]">
                <p className="flex items-center gap-1.5 font-semibold text-[#E5C07B]">
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span>Lưu ý khi mở trong khung xem trước</span>
                </p>
                <p className="mt-1 text-[#EDE2C6]">
                  Nếu không thấy nút cài tự động, hãy mở đường dẫn ứng dụng trực tiếp bằng trình duyệt <strong>Chrome</strong> (Android / máy tính) hoặc <strong>Safari</strong> (iPhone).
                </p>
              </div>
            )}

            {/* Android APK / PWABuilder section */}
            <div className="rounded-xl border border-[#7C3AED]/55 bg-[#1B152C] p-3.5 text-xs leading-relaxed text-[#E4DCF7] space-y-2.5">
              <p className="flex items-center gap-2 font-bold text-[#F4F2F8]">
                <Smartphone className="h-4 w-4 text-[#E5C07B]" />
                <span>Lấy file APK Android cài trực tiếp</span>
              </p>
              <p className="text-[#C8BFE0]">
                Máy chủ web không tích hợp bộ biên dịch Android SDK/Java nên không thể xuất file <code className="text-[#E5C07B]">.apk</code> trực tiếp tại đây. Bạn có thể tạo file <strong>APK đã ký thật</strong> trong 1 phút bằng <strong>PWABuilder</strong> (miễn phí, dùng sẵn chuẩn PWA của ứng dụng):
              </p>
              <div className="flex items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 py-2">
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#D6D3E0]">
                  {publicUrl}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="flex shrink-0 items-center gap-1 rounded bg-[#27213B] px-2 py-1 text-[11px] font-semibold text-[#E5C07B] hover:bg-[#332B4D]"
                >
                  {copiedUrl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedUrl ? 'Đã chép' : 'Sao chép'}</span>
                </button>
              </div>
              <ol className="list-decimal space-y-1 pl-4 text-[#C8BFE0]">
                <li>Sao chép link ứng dụng ở trên (cần xuất bản/Publish nếu chưa public).</li>
                <li>Mở <strong>PWABuilder</strong>, dán link và nhấn <strong>Package for stores → Android → Download APK</strong>.</li>
                <li>Tải file <code className="text-[#E5C07B]">.apk</code> về điện thoại Android và mở để cài đặt trực tiếp.</li>
              </ol>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <a
                  href={`https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(publicUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#E5C07B] px-3 text-xs font-bold text-[#0B0A10] hover:bg-[#EDD096]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Mở PWABuilder tạo APK</span>
                </a>
                <button
                  type="button"
                  onClick={handleDownloadTwaConfig}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.15] bg-[#0B0A10] px-3 text-xs font-medium text-[#F4F2F8] hover:border-[#E5C07B]/50"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-[#A78BFA]" />
                  <span>twa-manifest.json</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5 text-xs leading-relaxed text-[#D6D3E0]">
              {/* Android Chrome */}
              <div
                className={`rounded-xl border p-3 ${
                  isAndroid
                    ? 'border-[#E5C07B]/50 bg-[#1B1629]'
                    : 'border-white/[0.08] bg-[#0B0A10]'
                }`}
              >
                <p className="flex items-center gap-2 font-semibold text-[#F4F2F8]">
                  <Smartphone className="h-4 w-4 text-[#A78BFA]" />
                  <span>Cài nhanh trên Android (WebAPK tự động)</span>
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#B8B1CA]">
                  <li>Mở bằng <strong>Chrome</strong> → nhấn menu <strong>⋮</strong> ở góc trên phải.</li>
                  <li>Chọn <strong>Cài đặt ứng dụng</strong> → Chrome tự tạo và cài app vào máy.</li>
                </ol>
              </div>

              {/* iOS Safari */}
              <div
                className={`rounded-xl border p-3 ${
                  isIOS
                    ? 'border-[#E5C07B]/50 bg-[#1B1629]'
                    : 'border-white/[0.08] bg-[#0B0A10]'
                }`}
              >
                <p className="flex items-center gap-2 font-semibold text-[#F4F2F8]">
                  <Share className="h-4 w-4 text-[#E5C07B]" />
                  <span>iPhone / iPad (Safari)</span>
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#B8B1CA]">
                  <li>Mở bằng <strong>Safari</strong> → nhấn <strong>Chia sẻ</strong> → <strong>Thêm vào Màn hình chính</strong>.</li>
                </ol>
              </div>

              {/* Desktop */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0A10] p-3">
                <p className="flex items-center gap-2 font-semibold text-[#F4F2F8]">
                  <Monitor className="h-4 w-4 text-[#A78BFA]" />
                  <span>Windows / Mac (Chrome / Edge)</span>
                </p>
                <p className="mt-1 text-[#B8B1CA]">
                  Nhấn biểu tượng <strong>Cài đặt</strong> ở cuối thanh địa chỉ trình duyệt.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[#A9A3BA]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#E5C07B]" />
              <span>Không tốn dung lượng lớn, luôn giữ đủ chức năng AI &amp; xuất MP4.</span>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[44px] w-full rounded-xl bg-[#E5C07B] px-4 py-2.5 text-sm font-bold text-[#0B0A10] transition-colors hover:bg-[#EDD096]"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
};

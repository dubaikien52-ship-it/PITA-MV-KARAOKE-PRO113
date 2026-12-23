import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-400/40 bg-[#1B1629]/95 px-3 py-2 text-xs font-medium text-amber-200 shadow-xl backdrop-blur-md md:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
      <span>Đang ngoại tuyến — cần mạng để phân tích AI &amp; xuất video MP4.</span>
    </div>
  );
};

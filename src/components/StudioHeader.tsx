import React from 'react';
import { Film, HardDrive, HelpCircle, Layers, Mic2, Download } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export type StudioTab = 'create' | 'scenes' | 'lyrics' | 'export' | 'drive';

interface StudioHeaderProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  onOpenGuide: () => void;
  hasSong: boolean;
  sceneCount: number;
}

const NAV_ITEMS: Array<{ id: StudioTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'create', label: 'Tạo MV', shortLabel: 'Tạo MV', icon: Film },
  { id: 'scenes', label: 'Cảnh quay', shortLabel: 'Cảnh', icon: Layers },
  { id: 'lyrics', label: 'Lời & Karaoke', shortLabel: 'Lời', icon: Mic2 },
  { id: 'export', label: 'Xuất MP4', shortLabel: 'Xuất', icon: Download },
  { id: 'drive', label: 'Google Drive', shortLabel: 'Drive', icon: HardDrive },
];

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  activeTab,
  onTabChange,
  onOpenGuide,
}) => {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0B0A10]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => onTabChange('create')}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C07B] rounded-md"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="2" y="2" width="20" height="20" rx="5" fill="#1A1726" stroke="#E5C07B" strokeWidth="1.5" />
              <path d="M9 7.5L17 12L9 16.5V7.5Z" fill="#E5C07B" />
              <path d="M5 6.5V17.5" stroke="#7C3AED" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span className="font-display text-base font-bold tracking-tight text-[#F4F2F8] sm:text-lg">
              PITA MV STUDIO
            </span>
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav aria-label="Điều hướng chính" className="hidden items-center gap-6 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`relative whitespace-nowrap shrink-0 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C07B] rounded ${
                    active ? 'text-[#E5C07B]' : 'text-[#A9A3BA] hover:text-[#F4F2F8]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-[17px] left-0 right-0 h-[2px] bg-[#E5C07B]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Install & Guide actions */}
          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onOpenGuide}
              className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/[0.12] bg-[#161320] px-3 py-2 text-xs font-medium text-[#F4F2F8] transition-colors hover:border-[#E5C07B]/50 hover:text-[#E5C07B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C07B]"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Hướng dẫn</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile bottom navigation bar — thumb-friendly */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-white/[0.08] bg-[#0B0A10]/95 backdrop-blur-md pb-safe md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#E5C07B]' : 'text-[#9B95AC]'
              }`}
            >
              <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};

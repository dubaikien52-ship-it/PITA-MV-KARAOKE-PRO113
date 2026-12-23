import React from 'react';
import { Check, Wand2 } from 'lucide-react';
import { MV_STYLES } from '../shared/constants.ts';
import type { MvStyleId } from '../shared/types.ts';

interface StyleSelectorProps {
  selectedStyle: MvStyleId;
  onSelectStyle: (style: MvStyleId) => void;
  recommendedStyle?: Exclude<MvStyleId, 'auto'> | null;
}

export const StyleSelector: React.FC<StyleSelectorProps> = ({
  selectedStyle,
  onSelectStyle,
  recommendedStyle,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-[#F4F2F8]">
            Bước 2: Chọn phong cách MV
          </h3>
          <p className="mt-0.5 text-xs text-[#9B95AC]">
            Chọn một phong cách bên dưới hoặc để AI lắng nghe bài hát và tự đề xuất phù hợp nhất.
          </p>
        </div>
        {recommendedStyle && (
          <span className="text-xs text-[#E5C07B]">
            AI đề xuất: {MV_STYLES.find((s) => s.id === recommendedStyle)?.name}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {MV_STYLES.map((style) => {
          const isSelected = selectedStyle === style.id;
          const isAuto = style.id === 'auto';
          const isRecommended = recommendedStyle === style.id;

          return (
            <button
              key={style.id}
              type="button"
              onClick={() => onSelectStyle(style.id)}
              className={`group relative overflow-hidden rounded-xl border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C07B] ${
                isSelected
                  ? 'border-[#E5C07B] bg-[#1A1726]'
                  : 'border-white/[0.08] bg-[#12101A] hover:border-white/[0.22]'
              }`}
            >
              <div className="relative h-20 w-full overflow-hidden bg-[#1A1726]">
                <img
                  src={style.previewUrl}
                  alt={style.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover opacity-75 transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0A10] via-[#0B0A10]/45 to-transparent" />
                {isAuto && (
                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1 text-[11px] font-medium text-[#E5C07B]">
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tự động</span>
                  </div>
                )}
                {isSelected && (
                  <div className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#E5C07B] text-[#0B0A10]">
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                  </div>
                )}
              </div>
              <div className="p-3">
                <p className="text-xs font-semibold text-[#F4F2F8] sm:text-[13px] line-clamp-1">
                  {style.name}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#9B95AC] line-clamp-2">
                  {isRecommended && !isAuto ? 'Gợi ý tối ưu từ AI · ' : ''}
                  {style.shortDesc}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

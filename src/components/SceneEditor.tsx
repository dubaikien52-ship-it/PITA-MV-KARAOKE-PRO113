import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Plus,
  RefreshCw,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  COLOR_GRADE_OPTIONS,
  CURATED_BACKDROPS,
  MOTION_OPTIONS,
  TRANSITION_OPTIONS,
} from '../shared/constants.ts';
import type { OverlaySettings, SceneItem } from '../shared/types.ts';
import { formatTime } from '../utils/time.ts';
import { MoodVisualizerControls } from './MoodVisualizerControls.tsx';

interface SceneEditorProps {
  scenes: SceneItem[];
  currentTime: number;
  overlaySettings: OverlaySettings;
  onOverlayChange: (patch: Partial<OverlaySettings>) => void;
  onSeek: (time: number) => void;
  onUpdateScene: (id: string, patch: Partial<SceneItem>) => void;
  onAddScene: () => void;
  onDeleteScene: (id: string) => void;
  onMoveScene: (index: number, direction: -1 | 1) => void;
  onUploadSceneImage: (sceneId: string, file: File) => void;
  onRegenerateSceneImage: (sceneId: string) => void;
  onGenerateAllImages: () => void;
  generatingAll: boolean;
  aiNotice: string | null;
}

export const SceneEditor: React.FC<SceneEditorProps> = ({
  scenes,
  currentTime,
  overlaySettings,
  onOverlayChange,
  onSeek,
  onUpdateScene,
  onAddScene,
  onDeleteScene,
  onMoveScene,
  onUploadSceneImage,
  onRegenerateSceneImage,
  onGenerateAllImages,
  generatingAll,
  aiNotice,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(scenes[0]?.id ?? null);
  const [showGalleryFor, setShowGalleryFor] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetIdRef = useRef<string | null>(null);

  const selectedScene = scenes.find((s) => s.id === selectedId) || scenes[0] || null;
  const selectedIndex = selectedScene ? scenes.findIndex((s) => s.id === selectedScene.id) : -1;

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const targetId = uploadTargetIdRef.current;
          if (f && targetId) {
            onUploadSceneImage(targetId, f);
          }
          e.target.value = '';
        }}
      />

      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.09] bg-[#12101A] p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F4F2F8]">
            Kịch bản & chỉnh sửa từng cảnh ({scenes.length} cảnh)
          </h2>
          <p className="mt-0.5 text-xs text-[#9B95AC]">
            Thay ảnh riêng, tạo lại 1 cảnh bằng AI mà không phải dựng lại cả MV, chỉnh thời lượng và hiệu ứng chuyển cảnh.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingAll || scenes.length === 0}
            onClick={onGenerateAllImages}
            className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#7C3AED]/60 bg-[#7C3AED]/15 px-3.5 py-2 text-xs font-medium text-[#D8C8FF] transition-colors hover:bg-[#7C3AED]/30 disabled:opacity-50"
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{generatingAll ? 'Đang tạo ảnh AI...' : 'Tạo ảnh AI cho các cảnh'}</span>
          </button>
          <button
            type="button"
            onClick={onAddScene}
            className="flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#E5C07B] px-3.5 py-2 text-xs font-semibold text-[#0B0A10] hover:bg-[#EDD096]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Thêm cảnh</span>
          </button>
        </div>
      </div>

      {aiNotice && (
        <div className="rounded-lg border border-[#E5C07B]/40 bg-[#E5C07B]/[0.08] px-4 py-3 text-xs leading-relaxed text-[#F3DFAF]">
          {aiNotice}
        </div>
      )}

      {/* Horizontal Storyboard Strip */}
      {scenes.length > 0 && (
        <div className="overflow-x-auto pb-2">
          <div className="flex gap-3">
            {scenes.map((scene, idx) => {
              const isActivePlay = currentTime >= scene.startTime && currentTime < scene.endTime;
              const isSelected = selectedScene?.id === scene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(scene.id);
                    onSeek(scene.startTime);
                  }}
                  className={`group relative w-44 shrink-0 overflow-hidden rounded-lg border text-left transition-all ${
                    isSelected
                      ? 'border-[#E5C07B] bg-[#1A1726]'
                      : isActivePlay
                        ? 'border-[#7C3AED] bg-[#161322]'
                        : 'border-white/[0.08] bg-[#12101A] hover:border-white/[0.2]'
                  }`}
                >
                  <div className="relative h-24 w-full overflow-hidden bg-[#0B0A10]">
                    <img
                      src={scene.imageUrl}
                      alt={scene.title}
                      referrerPolicy="no-referrer"
                      className={`h-full w-full object-cover grade-${scene.colorGrade}`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/25" />
                    <span className="absolute left-2 top-1.5 font-mono text-[11px] font-medium text-[#F4F2F8] tabular-nums drop-shadow">
                      #{idx + 1} · {scene.section}
                    </span>
                    <span className="absolute bottom-1.5 right-2 font-mono text-[11px] text-[#E5C07B] tabular-nums drop-shadow">
                      {scene.duration.toFixed(1)}s
                    </span>
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-xs font-semibold text-[#F4F2F8]">{scene.title}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#9B95AC] tabular-nums">
                      {formatTime(scene.startTime)} – {formatTime(scene.endTime)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Scene Detail Editor */}
      {selectedScene ? (
        <div className="grid grid-cols-1 gap-5 rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5 lg:grid-cols-12">
          {/* Left: Visual Preview & Replace Controls */}
          <div className="space-y-3 lg:col-span-5">
            <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/[0.08] bg-black">
              <img
                src={selectedScene.imageUrl}
                alt={selectedScene.title}
                referrerPolicy="no-referrer"
                className={`h-full w-full object-cover grade-${selectedScene.colorGrade}`}
              />
              {selectedScene.generating && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#0B0A10]/75 text-xs font-medium text-[#E5C07B]">
                  Đang tạo ảnh mới bằng AI...
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={selectedScene.generating}
                onClick={() => onRegenerateSceneImage(selectedScene.id)}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#7C3AED]/60 bg-[#7C3AED]/15 px-3 text-xs font-medium text-[#E4DAFF] hover:bg-[#7C3AED]/30 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${selectedScene.generating ? 'animate-spin' : ''}`} />
                <span>Tạo lại ảnh AI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  uploadTargetIdRef.current = selectedScene.id;
                  fileInputRef.current?.click();
                }}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#1A1726] px-3 text-xs font-medium text-[#F4F2F8] hover:border-[#E5C07B]/50"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Tải ảnh từ máy</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setShowGalleryFor(showGalleryFor === selectedScene.id ? null : selectedScene.id)
              }
              className="w-full min-h-[38px] rounded-lg border border-white/[0.08] bg-[#0B0A10] text-xs text-[#A9A3BA] hover:border-white/[0.2] hover:text-[#F4F2F8]"
            >
              {showGalleryFor === selectedScene.id ? 'Ẩn kho bối cảnh điện ảnh' : 'Chọn từ kho bối cảnh có sẵn'}
            </button>

            {showGalleryFor === selectedScene.id && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {CURATED_BACKDROPS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => {
                      onUpdateScene(selectedScene.id, {
                        imageUrl: bg.url,
                        imageFilename: undefined,
                        imageSource: 'preset',
                        generationError: undefined,
                      });
                    }}
                    className={`overflow-hidden rounded-md border transition-colors ${
                      selectedScene.imageUrl === bg.url ? 'border-[#E5C07B]' : 'border-white/[0.08] hover:border-white/[0.3]'
                    }`}
                  >
                    <img
                      src={bg.url}
                      alt={bg.label}
                      referrerPolicy="no-referrer"
                      className="h-14 w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {selectedScene.generationError && (
              <p className="text-xs text-[#F3DFAF]">{selectedScene.generationError}</p>
            )}
          </div>

          {/* Right: Scene Parameters */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#A9A3BA] tabular-nums">
                Cảnh #{selectedIndex + 1} · {formatTime(selectedScene.startTime)} → {formatTime(selectedScene.endTime)}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedIndex <= 0}
                  onClick={() => onMoveScene(selectedIndex, -1)}
                  aria-label="Chuyển cảnh lên trước"
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#1A1726] text-[#D6D3E0] disabled:opacity-35"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={selectedIndex >= scenes.length - 1}
                  onClick={() => onMoveScene(selectedIndex, 1)}
                  aria-label="Chuyển cảnh xuống sau"
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-white/[0.1] bg-[#1A1726] text-[#D6D3E0] disabled:opacity-35"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={scenes.length <= 1}
                  onClick={() => {
                    onDeleteScene(selectedScene.id);
                    const fallback = scenes.find((s) => s.id !== selectedScene.id);
                    setSelectedId(fallback?.id ?? null);
                  }}
                  aria-label="Xóa cảnh này"
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 disabled:opacity-35"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#A9A3BA]">Tên cảnh</label>
                <input
                  type="text"
                  value={selectedScene.title}
                  onChange={(e) => onUpdateScene(selectedScene.id, { title: e.target.value })}
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-sm text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#A9A3BA]">Thời lượng cảnh (giây)</label>
                <input
                  type="number"
                  min={2}
                  max={60}
                  step={0.5}
                  value={selectedScene.duration}
                  onChange={(e) => {
                    const dur = Math.max(2, Math.min(60, Number(e.target.value) || 4));
                    onUpdateScene(selectedScene.id, { duration: dur });
                  }}
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 font-mono text-sm text-[#F4F2F8] tabular-nums focus:border-[#E5C07B] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[#A9A3BA]">Chuyển động camera</label>
                <select
                  value={selectedScene.motion}
                  onChange={(e) =>
                    onUpdateScene(selectedScene.id, { motion: e.target.value as SceneItem['motion'] })
                  }
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
                >
                  {MOTION_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#A9A3BA]">Hiệu ứng chuyển cảnh</label>
                <select
                  value={selectedScene.transition}
                  onChange={(e) =>
                    onUpdateScene(selectedScene.id, { transition: e.target.value as SceneItem['transition'] })
                  }
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
                >
                  {TRANSITION_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#A9A3BA]">Tông màu điện ảnh</label>
                <select
                  value={selectedScene.colorGrade}
                  onChange={(e) =>
                    onUpdateScene(selectedScene.id, { colorGrade: e.target.value as SceneItem['colorGrade'] })
                  }
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-2.5 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
                >
                  {COLOR_GRADE_OPTIONS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#A9A3BA]">
                Mô tả nội dung cảnh quay (tiếng Việt)
              </label>
              <input
                type="text"
                value={selectedScene.descriptionVi}
                onChange={(e) => onUpdateScene(selectedScene.id, { descriptionVi: e.target.value })}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] px-3 text-xs text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#A9A3BA]">
                Prompt tạo ảnh AI cho cảnh này (tiếng Anh để ảnh đẹp nhất)
              </label>
              <textarea
                rows={3}
                value={selectedScene.imagePrompt}
                onChange={(e) => onUpdateScene(selectedScene.id, { imagePrompt: e.target.value })}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B0A10] p-3 text-xs leading-relaxed text-[#F4F2F8] focus:border-[#E5C07B] focus:outline-none"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Mood-Synced Audio Visualizer & Ambient Beat Lighting */}
      <MoodVisualizerControls
        overlaySettings={overlaySettings}
        onOverlayChange={onOverlayChange}
      />

      {/* Branding & Cinema Overlay Settings */}
      <div className="rounded-xl border border-white/[0.09] bg-[#12101A] p-4 sm:p-5">
        <h3 className="mb-3.5 font-display text-sm font-semibold text-[#F4F2F8]">
          Logo & hiệu ứng khung hình toàn MV
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#0B0A10] px-3.5 text-xs text-[#D6D3E0]">
            <span>Logo PITA CHILL</span>
            <input
              type="checkbox"
              checked={overlaySettings.showPitaChillLogo}
              onChange={(e) => onOverlayChange({ showPitaChillLogo: e.target.checked })}
              className="h-4 w-4 accent-[#E5C07B]"
            />
          </label>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#0B0A10] px-3.5 text-xs text-[#D6D3E0]">
            <span>Tên bài hát mở đầu</span>
            <input
              type="checkbox"
              checked={overlaySettings.showTitleCard}
              onChange={(e) => onOverlayChange({ showTitleCard: e.target.checked })}
              className="h-4 w-4 accent-[#E5C07B]"
            />
          </label>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#0B0A10] px-3.5 text-xs text-[#D6D3E0]">
            <span>Viền tối điện ảnh (Vignette)</span>
            <input
              type="checkbox"
              checked={overlaySettings.vignette}
              onChange={(e) => onOverlayChange({ vignette: e.target.checked })}
              className="h-4 w-4 accent-[#E5C07B]"
            />
          </label>

          <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0B0A10] px-3 text-xs">
            <span className="shrink-0 text-[#9B95AC]">Vị trí logo:</span>
            <select
              value={overlaySettings.logoPosition}
              onChange={(e) =>
                onOverlayChange({ logoPosition: e.target.value as OverlaySettings['logoPosition'] })
              }
              className="min-h-[42px] flex-1 bg-transparent text-[#F4F2F8] focus:outline-none"
            >
              <option value="top-right" className="bg-[#12101A]">Trên phải</option>
              <option value="top-left" className="bg-[#12101A]">Trên trái</option>
              <option value="bottom-right" className="bg-[#12101A]">Dưới phải</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};

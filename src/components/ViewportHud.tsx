import React from 'react';
import { Crosshair, Eraser, Eye, EyeOff, Paintbrush, X } from 'lucide-react';
import type {
  AlignArch,
  ArchColorState,
  ArticulatorPresetConfig,
  CameraPreset,
  CameraProjection,
  ExtraAlignState,
  ExtraScanConfig,
  ExtraScanKey,
  GumballMode,
  GumballState,
  GumballTarget,
  LandmarkKey,
  LoadedModelInfo,
  OcclusionColorMode,
  VisibilityState,
} from '../types/dental';
import {
  getExtraScanLabel,
  getLocalizedLandmarkMeta,
  useLanguage,
} from '../i18n/LanguageContext';
import { GumballMenu, type GumballExtraScanItem } from './GumballMenu';
import { VisibilityMenu } from './VisibilityMenu';

interface ViewportHudProps {
  preset: ArticulatorPresetConfig;
  modelInfo: LoadedModelInfo;
  isMounted: boolean;
  alignArch: AlignArch;
  activePickLandmark: LandmarkKey | null;
  occlusionMode: OcclusionColorMode;
  visibility: VisibilityState;
  archColors: ArchColorState;
  extraScanColors: Record<ExtraScanKey, string>;
  extraScanConfigs: Record<ExtraScanKey, ExtraScanConfig>;
  extraAlign: ExtraAlignState;
  gumball: GumballState;
  cameraProjection: CameraProjection;
  onChangeCameraProjection: (projection: CameraProjection) => void;
  onUpdateVisibility: (patch: Partial<VisibilityState>) => void;
  onChangeArchColors: (patch: Partial<ArchColorState>) => void;
  onChangeExtraScanColor: (key: ExtraScanKey, hex: string) => void;
  onToggleExtraLinked: () => void;
  onChangeGumballMode: (mode: GumballMode) => void;
  onChangeGumballTarget: (target: GumballTarget) => void;
  onUpdateGumballOffset: (
    axis: 'x' | 'y' | 'z',
    kind: 'pos' | 'rotDeg',
    value: number
  ) => void;
  onResetGumball: () => void;
  onLockBonwillOffset: () => Promise<'server' | 'local'>;
  onCancelPick: () => void;
  onCancelExtraAlignPick: () => void;
  onCancelExtraBrush: () => void;
  onToggleExtraColormap: () => void;
  onSelectCameraPreset: (cam: CameraPreset) => void;
}

const EXTRA_PAIR_COLORS = ['#ef4444', '#22c55e', '#38bdf8'] as const;

export const ViewportHud: React.FC<ViewportHudProps> = ({
  preset,
  modelInfo,
  isMounted,
  alignArch,
  activePickLandmark,
  occlusionMode,
  visibility,
  archColors,
  extraScanColors,
  extraScanConfigs,
  extraAlign,
  gumball,
  cameraProjection,
  onChangeCameraProjection,
  onUpdateVisibility,
  onChangeArchColors,
  onChangeExtraScanColor,
  onToggleExtraLinked,
  onChangeGumballMode,
  onChangeGumballTarget,
  onUpdateGumballOffset,
  onResetGumball,
  onLockBonwillOffset,
  onCancelPick,
  onCancelExtraAlignPick,
  onCancelExtraBrush,
  onToggleExtraColormap,
  onSelectCameraPreset,
}) => {
  const { lang, pick } = useLanguage();

  const cameraButtons: { id: CameraPreset; label: string }[] = [
    { id: 'perspective', label: pick('3D 기본', '3D Home') },
    { id: 'front', label: pick('정면', 'Front') },
    { id: 'right', label: pick('우측', 'Right') },
    { id: 'left', label: pick('좌측', 'Left') },
    { id: 'upper-occlusal', label: pick('상악 교합면', 'Upper Occl.') },
    { id: 'lower-occlusal', label: pick('하악 교합면', 'Lower Occl.') },
  ];

  const projectionOptions: { id: CameraProjection; label: string; title: string }[] = [
    {
      id: 'perspective',
      label: 'Perspective',
      title: pick('원근 투영 (Perspective)', 'Perspective Projection'),
    },
    {
      id: 'orthogonal',
      label: 'Orthogonal',
      title: pick('직교 투영 (Orthogonal)', 'Orthographic Projection'),
    },
  ];

  const loadedExtraScans: GumballExtraScanItem[] = (
    [
      modelInfo.facialScanName
        ? {
            key: 'facial' as ExtraScanKey,
            shortLabel: getExtraScanLabel('facial', lang, 'short'),
            linked: extraScanConfigs.facial.linked,
            hasTransform: extraScanConfigs.facial.gumballMatrix !== null,
          }
        : null,
      modelInfo.ctScanName
        ? {
            key: 'ct' as ExtraScanKey,
            shortLabel: getExtraScanLabel('ct', lang, 'short'),
            linked: extraScanConfigs.ct.linked,
            hasTransform: extraScanConfigs.ct.gumballMatrix !== null,
          }
        : null,
      modelInfo.extraUpperScanName
        ? {
            key: 'extraUpper' as ExtraScanKey,
            shortLabel: getExtraScanLabel('extraUpper', lang, 'short'),
            linked: extraScanConfigs.extraUpper.linked,
            hasTransform: extraScanConfigs.extraUpper.gumballMatrix !== null,
          }
        : null,
      modelInfo.extraLowerScanName
        ? {
            key: 'extraLower' as ExtraScanKey,
            shortLabel: getExtraScanLabel('extraLower', lang, 'short'),
            linked: extraScanConfigs.extraLower.linked,
            hasTransform: extraScanConfigs.extraLower.gumballMatrix !== null,
          }
        : null,
    ] as const
  ).filter((item): item is GumballExtraScanItem => item !== null);

  return (
    <>
      {/* Top-Left Minimal Spec, Camera Viewpoint & Gumball Menu Bar */}
      <div className="pointer-events-none absolute top-4 left-5 z-10 flex flex-col gap-2 max-w-[min(700px,calc(100vw-40px))]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
          <span className="font-display font-semibold text-slate-100">{preset.name}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-slate-400">{preset.manufacturer}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-tabular text-slate-400">
            Bonwill {preset.bonwillMm}mm
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className={isMounted ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {isMounted ? pick('마운팅 완료', 'Mounted') : pick('미정렬 스캔', 'Unmounted')}
          </span>
        </div>

        <div className="text-[11px] text-slate-500 font-mono-tabular truncate">
          {pick('상악', 'Upper')} {modelInfo.upperName} ({modelInfo.upperTriangles.toLocaleString()} tris)
          <span className="mx-1.5 text-slate-700">/</span>
          {pick('하악', 'Lower')} {modelInfo.lowerName} ({modelInfo.lowerTriangles.toLocaleString()} tris)
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="pointer-events-auto inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#121821]/92 border border-slate-800 w-fit">
            {cameraButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSelectCameraPreset(btn.id)}
                className="px-2.5 py-1 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400"
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label={pick('카메라 투영 방식', 'Camera projection mode')}
            className="pointer-events-auto inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#121821]/92 border border-slate-800 w-fit"
          >
            {projectionOptions.map((opt) => {
              const active = cameraProjection === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  title={opt.title}
                  onClick={() => onChangeCameraProjection(opt.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
                    active
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/45'
                      : 'text-slate-400 border border-transparent hover:text-white hover:bg-slate-800/90'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <GumballMenu
          gumball={gumball}
          loadedExtraScans={loadedExtraScans}
          extraLinked={extraAlign.linkedAlign}
          onToggleExtraLinked={onToggleExtraLinked}
          onChangeMode={onChangeGumballMode}
          onChangeTarget={onChangeGumballTarget}
          onUpdateOffset={onUpdateGumballOffset}
          onResetGumball={onResetGumball}
          onLockBonwillOffset={onLockBonwillOffset}
        />
      </div>

      {/* Top-Center Active Landmark Picking Guidance Banner (only shown when actively picking) */}
      {activePickLandmark && (() => {
        const meta = getLocalizedLandmarkMeta(activePickLandmark, alignArch, lang);
        return (
          <div className="pointer-events-auto absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-md bg-[#131b26] border border-sky-500/70 shadow-lg">
            <Crosshair
              className="w-4 h-4 shrink-0"
              style={{ color: meta.color }}
              aria-hidden="true"
            />
            <div className="text-xs text-slate-100 whitespace-nowrap">
              <span
                className="font-mono-tabular font-semibold mr-2"
                style={{ color: meta.color }}
              >
                {meta.code}
              </span>
              <span>{meta.instruction}</span>
            </div>
            <button
              type="button"
              onClick={onCancelPick}
              className="ml-1 p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label={pick('기준점 선택 취소', 'Cancel landmark picking')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Top-Center Active Extra Scan 3-Point Registration Picking Guidance Banner */}
      {!activePickLandmark &&
        extraAlign.activePickSlot &&
        extraAlign.sourceKey &&
        (() => {
          const { role, index } = extraAlign.activePickSlot;
          const color = EXTRA_PAIR_COLORS[index];
          const code = `${role === 'source' ? 'S' : 'T'}${index + 1}`;
          const srcLabel = getExtraScanLabel(extraAlign.sourceKey, lang);
          const tgtLabel =
            extraAlign.targetMode === 'upper'
              ? pick('상악 모델', 'Upper Arch')
              : extraAlign.targetMode === 'lower'
                ? pick('하악 모델', 'Lower Arch')
                : extraAlign.targetMode === 'articulator-and-models'
                  ? pick('교합기 / 치아 모델', 'Articulator / Arches')
                  : pick('교합기 STL', 'Articulator STL');
          const pickedCount =
            extraAlign.sourcePoints.filter(Boolean).length +
            extraAlign.targetPoints.filter(Boolean).length;
          return (
            <div className="pointer-events-auto absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-md bg-[#131b26] border border-sky-500/70 shadow-lg">
              <Crosshair
                className="w-4 h-4 shrink-0"
                style={{ color }}
                aria-hidden="true"
              />
              <div className="text-xs text-slate-100 whitespace-nowrap">
                <span className="font-mono-tabular font-semibold mr-2" style={{ color }}>
                  {code}
                </span>
                <span>
                  {role === 'source'
                    ? pick(
                        `${srcLabel} 위에서 ${index + 1}번 기준점을 클릭하세요`,
                        `Click source point #${index + 1} on ${srcLabel}`
                      )
                    : pick(
                        `${tgtLabel} 위에서 ${index + 1}번 대응점을 클릭하세요`,
                        `Click target point #${index + 1} on ${tgtLabel}`
                      )}
                </span>
                <span className="ml-2 font-mono-tabular text-[11px] text-slate-400">
                  ({pickedCount}/6)
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelExtraAlignPick}
                className="ml-1 p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label={pick('3점 정렬 기준점 선택 취소', 'Cancel 3-point picking')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}

      {/* Top-Center Active 3D Brush ROI Painting Guidance Banner */}
      {!activePickLandmark &&
        !extraAlign.activePickSlot &&
        extraAlign.brushMode !== 'off' &&
        extraAlign.sourceKey &&
        (() => {
          const isErase = extraAlign.brushMode === 'erase';
          const srcLabel = getExtraScanLabel(extraAlign.sourceKey, lang);
          const paintedCount = extraAlign.brushCounts[extraAlign.sourceKey] ?? 0;
          return (
            <div
              className={`pointer-events-auto absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-md bg-[#131b26] border shadow-lg ${
                isErase ? 'border-rose-500/70' : 'border-orange-400/75'
              }`}
            >
              {isErase ? (
                <Eraser className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
              ) : (
                <Paintbrush className="w-4 h-4 shrink-0 text-orange-400" aria-hidden="true" />
              )}
              <div className="text-xs text-slate-100 whitespace-nowrap">
                <span
                  className={`font-semibold mr-2 ${
                    isErase ? 'text-rose-300' : 'text-orange-300'
                  }`}
                >
                  {isErase ? pick('브러시 지우개', 'Brush Eraser') : pick('ICP 브러싱', 'ICP Brush ROI')}
                </span>
                <span>
                  {isErase
                    ? pick(
                        `${srcLabel} 위 드래그: 영역 지우기 · 빈 화면 드래그: 회전`,
                        `Drag on ${srcLabel}: erase ROI · Empty drag: orbit`
                      )
                    : pick(
                        `${srcLabel} 위 드래그: 칠하면 즉시 최적조합 실행 · 빈 화면 드래그: 회전`,
                        `Drag on ${srcLabel}: paint for instant ICP · Empty drag: orbit`
                      )}
                </span>
                <span className="ml-2 font-mono-tabular text-[11px] text-slate-400">
                  ({extraAlign.brushRadiusMm}mm · {paintedCount.toLocaleString()}
                  {pick('점', ' pts')}
                  {extraAlign.lastMethod === 'icp-brush' && extraAlign.lastRmsErrorMm !== null
                    ? ` · RMS ${extraAlign.lastRmsErrorMm.toFixed(2)}mm`
                    : ''}
                  )
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelExtraBrush}
                className="ml-1 p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label={pick('브러시 모드 종료', 'Exit brush mode')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}

      {/* Top-Right Stack: Eye-Icon 3D Layer Visibility Panel + Occlusal Clearance Color Scale */}
      <div className="pointer-events-none absolute top-4 right-5 z-10 flex flex-col items-end gap-2">
        <VisibilityMenu
          visibility={visibility}
          archColors={archColors}
          extraScanColors={extraScanColors}
          extraAlign={extraAlign}
          preset={preset}
          modelInfo={modelInfo}
          isMounted={isMounted}
          alignArch={alignArch}
          occlusionMode={occlusionMode}
          onUpdateVisibility={onUpdateVisibility}
          onChangeArchColors={onChangeArchColors}
          onChangeExtraScanColor={onChangeExtraScanColor}
          onToggleExtraColormap={onToggleExtraColormap}
        />

        {extraAlign.colormapStats && extraAlign.showColormap && (
          <div className="pointer-events-auto px-3 py-2.5 rounded-md bg-[#121821]/94 border border-slate-800 w-[236px] shadow-lg">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-200 truncate">
                  {pick('정렬 결과 컬러맵 (mm)', 'Alignment Colormap (mm)')}
                </div>
                <div className="text-[9px] font-mono-tabular text-slate-400 truncate">
                  {getExtraScanLabel(extraAlign.colormapStats.sourceKey, lang)} ·{' '}
                  {extraAlign.lastMethod === 'icp-brush'
                    ? pick('브러시 ICP', 'Brush ICP')
                    : extraAlign.lastMethod === 'icp-full'
                      ? pick('최적조합 ICP', 'Best-Fit ICP')
                      : pick('3점 정렬', '3-Point Align')}
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleExtraColormap}
                aria-pressed={extraAlign.showColormap}
                aria-label={pick('정렬 결과 컬러맵 숨기기', 'Hide alignment colormap')}
                title={pick('정렬 결과 컬러맵 숨기기', 'Hide alignment colormap')}
                className="p-1 rounded text-sky-400 bg-sky-500/12 hover:bg-sky-500/20 transition-colors shrink-0 cursor-pointer"
              >
                {extraAlign.showColormap ? (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="flex items-stretch gap-2.5">
              <div
                className="w-2.5 rounded-xs shrink-0"
                style={{
                  background:
                    'linear-gradient(to bottom, #ef4444 0%, #f97316 18%, #facc15 34%, #10b981 50%, #22d3ee 66%, #3b82f6 82%, #1d4ed8 100%)',
                }}
              />
              <div className="flex flex-col justify-between text-[10px] font-mono-tabular text-slate-400 leading-none gap-2 flex-1">
                <span className="text-red-400 font-medium">
                  +{extraAlign.colormapRangeMm.toFixed(1)}mm {pick('외측 편차', 'Outward')}
                </span>
                <span className="text-amber-300">
                  +{(extraAlign.colormapRangeMm * 0.5).toFixed(2)}mm
                </span>
                <span className="text-emerald-400 font-semibold">
                  0.00mm {pick('정밀 일치', 'Exact Match')}
                </span>
                <span className="text-cyan-300">
                  -{(extraAlign.colormapRangeMm * 0.5).toFixed(2)}mm
                </span>
                <span className="text-blue-400 font-medium">
                  -{extraAlign.colormapRangeMm.toFixed(1)}mm {pick('내측 편차', 'Inward')}
                </span>
              </div>
            </div>

            <div className="mt-2 pt-1.5 border-t border-slate-800/80 grid grid-cols-3 gap-1 text-[9px] font-mono-tabular text-slate-300">
              <div className="flex flex-col">
                <span className="text-slate-500">{pick('표면 RMS', 'Surf. RMS')}</span>
                <span className="text-emerald-300 font-semibold">
                  {extraAlign.colormapStats.rmsMm.toFixed(2)}mm
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-slate-500">{pick('평균 오차', 'Mean Err')}</span>
                <span>{extraAlign.colormapStats.meanAbsMm.toFixed(2)}mm</span>
              </div>
              <div className="flex flex-col text-right">
                <span className="text-slate-500">±0.25mm</span>
                <span className="text-sky-300 font-semibold">
                  {extraAlign.colormapStats.withinTolPct.toFixed(0)}%
                </span>
              </div>
            </div>
          </div>
        )}

        {occlusionMode !== 'off' && (
          <div className="pointer-events-none px-3 py-2.5 rounded-md bg-[#121821]/92 border border-slate-800 w-[236px]">
            <div className="text-[11px] font-medium text-slate-300 mb-2">
              {occlusionMode === 'articulating-paper'
                ? pick('교합지 마킹 (40µm)', 'Articulating Paper (40µm)')
                : pick('교합 간격 (mm)', 'Occlusal Clearance (mm)')}
            </div>
            {occlusionMode === 'articulating-paper' ? (
              <div className="flex flex-col gap-1.5 text-[11px] text-slate-300">
                <div
                  className={`flex items-center justify-between gap-2 ${
                    visibility.showCentricContacts ? '' : 'opacity-40 line-through'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-xs bg-[#dc2626] shrink-0" />
                    <span className="truncate">
                      {pick('중심위 강한 간섭 (<-0.05mm)', 'Heavy Centric (<-0.05mm)')}
                    </span>
                  </div>
                </div>
                <div
                  className={`flex items-center justify-between gap-2 ${
                    visibility.showCentricContacts ? '' : 'opacity-40 line-through'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-xs bg-[#2563eb] shrink-0" />
                    <span className="truncate">
                      {pick('중심위 정상 접촉', 'Ideal Centric Contact')}
                    </span>
                  </div>
                  {visibility.showCentricContacts && visibility.centricContactOpacity < 0.99 && (
                    <span className="text-[9px] font-mono-tabular text-slate-400 shrink-0">
                      {Math.round(visibility.centricContactOpacity * 100)}%
                    </span>
                  )}
                </div>
                <div
                  className={`flex items-center justify-between gap-2 ${
                    visibility.showProtrusionContacts ? '' : 'opacity-40 line-through'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-xs bg-[#0b5d2a] border border-emerald-400/55 shrink-0" />
                    <span className="truncate">
                      {pick('전방운동 접촉 (진한 녹색)', 'Protrusive (Dark Green)')}
                    </span>
                  </div>
                  {visibility.showProtrusionContacts &&
                    visibility.protrusionContactOpacity < 0.99 && (
                      <span className="text-[9px] font-mono-tabular text-slate-400 shrink-0">
                        {Math.round(visibility.protrusionContactOpacity * 100)}%
                      </span>
                    )}
                </div>
                <div
                  className={`flex items-center justify-between gap-2 ${
                    visibility.showLeftLaterotrusionContacts ? '' : 'opacity-40 line-through'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-xs bg-[#290778] border border-violet-400/50 shrink-0" />
                    <span className="truncate">
                      {pick('좌측방 운동 접촉 (#290778)', 'Left Lateral (#290778)')}
                    </span>
                  </div>
                  {visibility.showLeftLaterotrusionContacts &&
                    visibility.leftLaterotrusionContactOpacity < 0.99 && (
                      <span className="text-[9px] font-mono-tabular text-slate-400 shrink-0">
                        {Math.round(visibility.leftLaterotrusionContactOpacity * 100)}%
                      </span>
                    )}
                </div>
                <div
                  className={`flex items-center justify-between gap-2 ${
                    visibility.showRightLaterotrusionContacts ? '' : 'opacity-40 line-through'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-xs bg-[#c48f00] border border-yellow-400/60 shrink-0" />
                    <span className="truncate">
                      {pick('우측방 운동 접촉 (진한 노란색)', 'Right Lateral (Dark Yellow)')}
                    </span>
                  </div>
                  {visibility.showRightLaterotrusionContacts &&
                    visibility.rightLaterotrusionContactOpacity < 0.99 && (
                      <span className="text-[9px] font-mono-tabular text-slate-400 shrink-0">
                        {Math.round(visibility.rightLaterotrusionContactOpacity * 100)}%
                      </span>
                    )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div
                  className={`flex items-stretch gap-2.5 ${
                    visibility.showCentricContacts ? '' : 'opacity-35'
                  }`}
                >
                  <div
                    className="w-2.5 rounded-xs"
                    style={{
                      background:
                        'linear-gradient(to bottom, #ef4444 0%, #f97316 32%, #10b981 62%, #38bdf8 86%, #ebe5d8 100%)',
                    }}
                  />
                  <div className="flex flex-col justify-between text-[10px] font-mono-tabular text-slate-400 leading-none gap-2.5">
                    <span className="text-red-400 font-medium">
                      {pick('< -0.10 관통 간섭', '< -0.10 Penetration')}
                    </span>
                    <span className="text-orange-400">
                      {pick('0.00 조기 접촉', '0.00 Heavy Contact')}
                    </span>
                    <span className="text-emerald-400">
                      {pick('+0.15 정상 접촉', '+0.15 Ideal Contact')}
                    </span>
                    <span className="text-sky-400">
                      {pick('+0.50 근접', '+0.50 Near')}
                    </span>
                    <span>{pick('> +0.60 비접촉', '> +0.60 Clearance')}</span>
                  </div>
                </div>
                <div className="pt-1.5 border-t border-slate-800/80 flex flex-col gap-1.5 text-[10px] text-slate-300">
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      visibility.showProtrusionContacts ? '' : 'opacity-40 line-through'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#0b5d2a] border border-emerald-400/55 shrink-0" />
                      <span className="font-mono-tabular truncate">
                        {pick('전방운동 접촉 (진한 녹색)', 'Protrusive (Dark Green)')}
                      </span>
                    </div>
                    {visibility.showProtrusionContacts &&
                      visibility.protrusionContactOpacity < 0.99 && (
                        <span className="text-[9px] font-mono-tabular text-slate-400 shrink-0">
                          {Math.round(visibility.protrusionContactOpacity * 100)}%
                        </span>
                      )}
                  </div>
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      visibility.showLeftLaterotrusionContacts ? '' : 'opacity-40 line-through'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#290778] border border-violet-400/50 shrink-0" />
                      <span className="font-mono-tabular truncate">
                        {pick('좌측방 운동 접촉 (#290778)', 'Left Lateral (#290778)')}
                      </span>
                    </div>
                    {visibility.showLeftLaterotrusionContacts &&
                      visibility.leftLaterotrusionContactOpacity < 0.99 && (
                        <span className="text-[9px] font-mono-tabular text-slate-400 shrink-0">
                          {Math.round(visibility.leftLaterotrusionContactOpacity * 100)}%
                        </span>
                      )}
                  </div>
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      visibility.showRightLaterotrusionContacts ? '' : 'opacity-40 line-through'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#c48f00] border border-yellow-400/60 shrink-0" />
                      <span className="font-mono-tabular truncate">
                        {pick('우측방 운동 접촉 (진한 노란색)', 'Right Lateral (Dark Yellow)')}
                      </span>
                    </div>
                    {visibility.showRightLaterotrusionContacts &&
                      visibility.rightLaterotrusionContactOpacity < 0.99 && (
                        <span className="text-[9px] font-mono-tabular text-slate-400 shrink-0">
                          {Math.round(visibility.rightLaterotrusionContactOpacity * 100)}%
                        </span>
                      )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};

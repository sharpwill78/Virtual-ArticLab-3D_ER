import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Download,
  Eye,
  Pause,
  Play,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  ARTICULATOR_PRESETS,
  type AlignArch,
  type AlignMode,
  type ArchViewMode,
  type ArticulatorPresetConfig,
  type ArticulatorPresetId,
  type ExcursionPreset,
  type InterferenceHotspot,
  type KinematicState,
  type LandmarkKey,
  type LandmarkSet,
  type LoadedModelInfo,
  type OcclusionColorMode,
  type OcclusionReport,
  type VisibilityState,
  type WorkflowStep,
} from '../types/dental';
import { hasRequiredLandmarks } from '../engine/alignmentMath';
import {
  getLocalizedLandmarkMeta,
  translateAnatomicalZone,
  translateExcursionTag,
  useLanguage,
} from '../i18n/LanguageContext';

interface NumericUnitFieldProps {
  value: number;
  min: number;
  max: number;
  unit: string;
  ariaLabel: string;
  title?: string;
  prefix?: string;
  fixedDecimals?: boolean;
  arrowStep?: number;
  shiftStep?: number;
  widthClass?: string;
  onCommit: (next: number) => void;
}

const NumericUnitField: React.FC<NumericUnitFieldProps> = ({
  value,
  min,
  max,
  unit,
  ariaLabel,
  title,
  prefix,
  fixedDecimals = false,
  arrowStep = 1,
  shiftStep = 0.5,
  widthClass = 'w-9',
  onCommit,
}) => {
  const { pick } = useLanguage();
  const formatVal = (v: number) =>
    fixedDecimals ? v.toFixed(1) : Number.isInteger(v) ? String(v) : v.toFixed(1);
  const [draft, setDraft] = useState<string>(() => formatVal(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
  }, [value, focused, fixedDecimals]);

  const commitDraft = (raw: string) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(formatVal(value));
      return;
    }
    const clamped = Math.round(Math.min(max, Math.max(min, parsed)) * 10) / 10;
    onCommit(clamped);
    setDraft(formatVal(clamped));
  };

  return (
    <label
      className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#0c1117] border border-slate-700/80 hover:border-sky-500/60 focus-within:border-sky-400 transition-colors cursor-text shrink-0"
      title={
        title ??
        pick(
          `클릭하여 수치 직접 입력 (${min}${unit} ~ ${max}${unit})`,
          `Click to enter value (${min}${unit} ~ ${max}${unit})`
        )
      }
    >
      {prefix && (
        <span className="text-[10px] text-sky-400/90 font-medium mr-0.5 select-none">
          {prefix}
        </span>
      )}
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          // Avoid prematurely committing incomplete negative/decimal inputs like "-" or "2."
          if (next === '' || next === '-' || next === '.' || next === '-.' || next.endsWith('.')) {
            return;
          }
          const parsed = parseFloat(next);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onCommit(Math.round(parsed * 10) / 10);
          }
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft(draft);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(formatVal(value));
            setFocused(false);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const step = e.shiftKey ? shiftStep : arrowStep;
            const delta = e.key === 'ArrowUp' ? step : -step;
            const next = Math.round(Math.min(max, Math.max(min, value + delta)) * 10) / 10;
            onCommit(next);
            setDraft(formatVal(next));
          }
        }}
        className={`${widthClass} bg-transparent font-mono-tabular text-[11px] text-slate-100 text-right focus:outline-none`}
      />
      <span className="font-mono-tabular text-[10px] text-slate-400 ml-0.5 select-none">
        {unit}
      </span>
    </label>
  );
};

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeStep: WorkflowStep;
  onSelectStep: (step: WorkflowStep) => void;
  // Step 1: Models & Articulator
  selectedPresetId: ArticulatorPresetId;
  activePreset: ArticulatorPresetConfig;
  hasCustomArticulator: boolean;
  onSelectPreset: (id: ArticulatorPresetId) => void;
  modelInfo: LoadedModelInfo;
  onOpenImportModal: () => void;
  onExportArticulatorStl: () => void;
  // Step 2: Landmarks & Auto-Align
  alignArch: AlignArch;
  onChangeAlignArch: (arch: AlignArch) => void;
  alignMode: AlignMode;
  onChangeAlignMode: (mode: AlignMode) => void;
  landmarks: LandmarkSet;
  activePickLandmark: LandmarkKey | null;
  onArmPickLandmark: (key: LandmarkKey | null) => void;
  onAutoDetectLandmarks: () => void;
  onClearLandmarks: () => void;
  onRunAutoMount: () => void;
  onQuickUpperOcclusalView: () => void;
  onQuickLowerOcclusalView: () => void;
  // Step 3: Mounting & Kinematics
  isMounted: boolean;
  onToggleMounted: () => void;
  onReplayMountAnimation: () => void;
  kinematics: KinematicState;
  onUpdateKinematics: (patch: Partial<KinematicState>) => void;
  onResetKinematics: () => void;
  visibility: VisibilityState;
  onUpdateVisibility: (patch: Partial<VisibilityState>) => void;
  onExportAlignedArch: (arch: 'upper' | 'lower') => void;
  // Step 4: Occlusion Analysis
  occlusionMode: OcclusionColorMode;
  onChangeOcclusionMode: (mode: OcclusionColorMode) => void;
  occlusionToleranceMm: number;
  onChangeToleranceMm: (mm: number) => void;
  occlusionReport: OcclusionReport | null;
  onRerunAnalysis: () => void;
  onFocusHotspot: (hs: InterferenceHotspot) => void;
  onSetArchInspectionView: (view: ArchViewMode) => void;
}

const EXCURSION_MODES: { id: ExcursionPreset; ko: string; en: string }[] = [
  { id: 'cycle', ko: '전체 사이클', en: 'Full Cycle' },
  { id: 'protrusion', ko: '전방', en: 'Protrusion' },
  { id: 'left', ko: '좌측방', en: 'Left Lat.' },
  { id: 'right', ko: '우측방', en: 'Right Lat.' },
  { id: 'opening', ko: '개폐구', en: 'Opening' },
];

export const ControlDock: React.FC<ControlDockProps> = ({
  collapsed,
  onToggleCollapse,
  activeStep,
  onSelectStep,
  selectedPresetId,
  activePreset,
  hasCustomArticulator,
  onSelectPreset,
  modelInfo,
  onOpenImportModal,
  onExportArticulatorStl,
  alignArch,
  onChangeAlignArch,
  alignMode,
  onChangeAlignMode,
  landmarks,
  activePickLandmark,
  onArmPickLandmark,
  onAutoDetectLandmarks,
  onClearLandmarks,
  onRunAutoMount,
  onQuickUpperOcclusalView,
  onQuickLowerOcclusalView,
  isMounted,
  onToggleMounted,
  onReplayMountAnimation,
  kinematics,
  onUpdateKinematics,
  onResetKinematics,
  visibility,
  onUpdateVisibility,
  onExportAlignedArch,
  occlusionMode,
  onChangeOcclusionMode,
  occlusionToleranceMm,
  onChangeToleranceMm,
  occlusionReport,
  onRerunAnalysis,
  onFocusHotspot,
  onSetArchInspectionView,
}) => {
  const { lang, pick } = useLanguage();
  const readyToMount = hasRequiredLandmarks(landmarks, alignMode);
  const landmarkSlots: LandmarkKey[] =
    alignMode === '4-point'
      ? ['molar16', 'molar26', 'incisor11', 'incisor21']
      : ['molar16', 'molar26', 'incisor11'];

  if (collapsed) {
    return (
      <div className="pointer-events-none absolute bottom-2 inset-x-0 z-20 flex justify-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#131922] border border-slate-700/80 text-xs font-medium text-slate-200 hover:text-white hover:border-slate-500 shadow-lg transition-colors cursor-pointer"
          title={pick('단축키: H', 'Shortcut: H')}
        >
          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          {pick('컨트롤 펼치기 (H)', 'Show Controls (H)')}
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute bottom-3 inset-x-0 z-20 flex justify-center px-4">
      <div
        className="flex flex-col items-center"
        style={{ width: 'min(1040px, 100%)' }}
      >
        {/* Collapse / Hide Control Window Handle */}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1 rounded-t-md bg-[#131922] border border-b-0 border-slate-700/80 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          title={pick('단축키: H', 'Shortcut: H')}
        >
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          {pick('컨트롤 숨기기 (H)', 'Hide Controls (H)')}
        </button>

        {/* Centered Control Window (solid dark slate, zero backdrop-filter) */}
        <section
          aria-label={pick('작업 컨트롤 창', 'Workflow Control Dock')}
          className="pointer-events-auto w-full rounded-lg bg-[#131922]/96 border border-slate-700/80 shadow-2xl px-5 py-4"
        >
        {/* STEP 1: MODELS & ARTICULATOR PRESETS */}
        {activeStep === 'models' && (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">
                  {pick('기본 교합기 STL 프리셋', 'Articulator STL Presets')}
                </span>
                <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0c1117] border border-slate-800">
                  {ARTICULATOR_PRESETS.map((p) => {
                    const active = selectedPresetId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectPreset(p.id)}
                        className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-sky-500 text-[#071018] font-semibold'
                            : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                        }`}
                      >
                        {p.name}
                      </button>
                    );
                  })}
                  {hasCustomArticulator && (
                    <button
                      type="button"
                      onClick={() => onSelectPreset('custom')}
                      className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedPresetId === 'custom'
                          ? 'bg-sky-500 text-[#071018] font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                      }`}
                    >
                      {pick('사용자 교합기 STL', 'Custom Articulator STL')}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onExportArticulatorStl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {pick('교합기 STL 다운로드', 'Download Articulator STL')}
                </button>
                <button
                  type="button"
                  onClick={onOpenImportModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  {pick('치아/교합기 STL 가져오기', 'Import Arch / Articulator STL')}
                </button>
              </div>
            </div>

            <div className="h-px bg-slate-800/90" />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-xs text-slate-400 min-w-0">
                <span className="font-semibold text-slate-200 whitespace-nowrap shrink-0">
                  {pick('현재 치아 STL', 'Loaded Arch STL')}
                </span>
                <span className="font-mono-tabular truncate">
                  {pick('상악', 'Upper')} {modelInfo.upperName} · {pick('하악', 'Lower')} {modelInfo.lowerName}
                </span>
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-400">
                <span className="font-mono-tabular">
                  SCI {activePreset.defaultSciDeg}° · Bennett {activePreset.defaultBennettDeg}° · Balkwill {activePreset.balkwillDeg}°
                </span>
                <button
                  type="button"
                  onClick={() => onSelectStep('landmarks')}
                  className="px-4 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-[#071018] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {pick('다음: 기준점 지정 →', 'Next: Landmarks →')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: ANATOMICAL LANDMARK PICKING (#16/#26/#11/#21 or #46/#36/#41/#31) */}
        {activeStep === 'landmarks' && (
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto">
              <span className="text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 mr-0.5">
                {pick('정렬 기준 옵션', 'Alignment Options')}
              </span>

              {/* Upper / Lower Reference Arch Selector */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#0c1117] border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeAlignArch('upper')}
                  aria-pressed={alignArch === 'upper'}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    alignArch === 'upper'
                      ? 'bg-sky-500 text-[#071018] font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {pick('상악 기준', 'Upper Ref')}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeAlignArch('lower')}
                  aria-pressed={alignArch === 'lower'}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    alignArch === 'lower'
                      ? 'bg-sky-500 text-[#071018] font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {pick('하악 기준', 'Lower Ref')}
                </button>
              </div>

              {/* 4-point / 3-point Mode Selector */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#0c1117] border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeAlignMode('4-point')}
                  title={pick(
                    '4점 정밀 (좌·우 6번 + 좌·우 중절치)',
                    '4-Point Precision (L/R 1st Molars + L/R Central Incisors)'
                  )}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    alignMode === '4-point'
                      ? 'bg-sky-500 text-[#071018] font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {pick('4점 정밀', '4-Point')}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeAlignMode('3-point')}
                  title={pick(
                    '3점 표준 (좌·우 6번 + 중절치 중앙)',
                    '3-Point Standard (L/R 1st Molars + Incisal Midpoint)'
                  )}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    alignMode === '3-point'
                      ? 'bg-sky-500 text-[#071018] font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {pick('3점 표준', '3-Point')}
                </button>
              </div>

              <span className="w-px h-4 bg-slate-800 shrink-0 mx-0.5" aria-hidden="true" />

              <button
                type="button"
                onClick={onQuickUpperOcclusalView}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {pick('상악 교합면 보기', 'Upper Occlusal')}
              </button>
              <button
                type="button"
                onClick={onQuickLowerOcclusalView}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {pick('하악 교합면 보기', 'Lower Occlusal')}
              </button>
              <button
                type="button"
                onClick={onAutoDetectLandmarks}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                {pick('자동 기준점 탐색', 'Auto Detect')}
              </button>
              <button
                type="button"
                onClick={onClearLandmarks}
                className="px-2 py-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {pick('초기화', 'Reset')}
              </button>
            </div>

            {/* Landmark Picking Buttons (#16/#26/#11/#21 for upper, #46/#36/#41/#31 for lower) */}
            <div
              className={`grid gap-2.5 ${
                alignMode === '4-point' ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 md:grid-cols-3'
              }`}
            >
              {landmarkSlots.map((key) => {
                const meta = getLocalizedLandmarkMeta(key, alignArch, lang);
                const pt = landmarks[key];
                const isPicking = activePickLandmark === key;
                const displayTitle =
                  alignMode === '3-point' && key === 'incisor11'
                    ? alignArch === 'lower'
                      ? pick('하악 중절치 중앙 (#41/#31)', 'Lower Incisor Mid (#41/#31)')
                      : pick('중절치 중앙 (#11/#21)', 'Incisor Midpoint (#11/#21)')
                    : meta.shortLabel;

                return (
                  <button
                    key={`${alignArch}-${key}`}
                    type="button"
                    onClick={() => onArmPickLandmark(isPicking ? null : key)}
                    className={`flex flex-col items-start gap-1 px-3 py-2 rounded-md border text-left transition-colors cursor-pointer ${
                      isPicking
                        ? 'bg-sky-500/15 border-sky-400 text-white'
                        : pt
                          ? 'bg-[#0e141c] border-slate-700/80 hover:border-slate-500 text-slate-100'
                          : 'bg-[#0e141c] border-dashed border-slate-700 hover:border-slate-500 text-slate-300'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        {displayTitle}
                      </span>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1 whitespace-nowrap">
                        <Crosshair className="w-3 h-3" aria-hidden="true" />
                        {isPicking
                          ? pick('클릭 대기', 'Picking...')
                          : pt
                            ? pick('재지정', 'Repick')
                            : pick('지정', 'Pick')}
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-slate-400">
                      {pt
                        ? `X ${pt.x.toFixed(1)} · Y ${pt.y.toFixed(1)} · Z ${pt.z.toFixed(1)}`
                        : alignArch === 'lower'
                          ? pick(
                              '3D 하악 치아 위를 클릭하여 지정',
                              'Click on 3D lower arch to pick'
                            )
                          : pick(
                              '3D 상악 치아 위를 클릭하여 지정',
                              'Click on 3D upper arch to pick'
                            )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-0.5">
              <div className="flex items-center gap-3 min-w-[260px]">
                <label
                  htmlFor="occlusal-tilt-slider"
                  className="text-xs text-slate-400 whitespace-nowrap"
                >
                  {pick('교합평면 경사각', 'Occlusal Plane Tilt')}
                </label>
                <input
                  id="occlusal-tilt-slider"
                  type="range"
                  min={-12}
                  max={20}
                  step={0.5}
                  value={kinematics.occlusalTiltDeg}
                  onChange={(e) =>
                    onUpdateKinematics({ occlusalTiltDeg: parseFloat(e.target.value) })
                  }
                  className="cad-slider w-36"
                />
                <span className="font-mono-tabular text-xs text-slate-200 w-12 text-right">
                  {kinematics.occlusalTiltDeg > 0 ? '+' : ''}
                  {kinematics.occlusalTiltDeg.toFixed(1)}°
                </span>
              </div>

              <button
                type="button"
                disabled={!readyToMount}
                onClick={onRunAutoMount}
                className={`px-5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  readyToMount
                    ? 'bg-sky-500 hover:bg-sky-400 text-[#071018]'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                {pick(
                  '자동 정렬 및 교합기 마운팅 실행 →',
                  'Run Auto-Align & Articulator Mounting →'
                )}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: MOUNTING SIMULATION & KINEMATICS */}
        {activeStep === 'mounting' && (
          <div className="flex flex-col gap-3.5">
            {/* Row 1: Jaw Excursion Sliders + Condylar Settings */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">{pick('개폐구 (Opening)', 'Opening')}</span>
                  <span className="font-mono-tabular text-slate-200">
                    {kinematics.openingDeg.toFixed(1)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25}
                  step={0.5}
                  value={kinematics.openingDeg}
                  onChange={(e) =>
                    onUpdateKinematics({
                      openingDeg: parseFloat(e.target.value),
                      isPlaying: false,
                    })
                  }
                  className="cad-slider w-full"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1.5 text-[11px]">
                  <span className="text-slate-400 whitespace-nowrap">
                    {pick('전방운동', 'Protrusion')}
                  </span>
                  <NumericUnitField
                    value={kinematics.protrusionMm}
                    min={0}
                    max={8}
                    unit="mm"
                    fixedDecimals
                    arrowStep={0.5}
                    shiftStep={0.1}
                    widthClass="w-8"
                    ariaLabel={pick('전방운동 (Protrusion) mm 입력', 'Protrusion (mm)')}
                    title={pick(
                      '클릭하여 전방운동 이동량 직접 입력 (0.0 ~ 8.0 mm)',
                      'Click to enter protrusion value (0.0 ~ 8.0 mm)'
                    )}
                    onCommit={(protrusionMm) =>
                      onUpdateKinematics({ protrusionMm, isPlaying: false })
                    }
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.2}
                  value={kinematics.protrusionMm}
                  onChange={(e) =>
                    onUpdateKinematics({
                      protrusionMm: parseFloat(e.target.value),
                      isPlaying: false,
                    })
                  }
                  className="cad-slider w-full"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1.5 text-[11px]">
                  <span className="text-slate-400 whitespace-nowrap">
                    {pick('측방운동', 'Laterotrusion')}
                  </span>
                  <NumericUnitField
                    value={kinematics.laterotrusionMm}
                    min={-8}
                    max={8}
                    unit="mm"
                    fixedDecimals
                    arrowStep={0.5}
                    shiftStep={0.1}
                    widthClass="w-9"
                    prefix={
                      kinematics.laterotrusionMm > 0
                        ? pick('좌', 'L')
                        : kinematics.laterotrusionMm < 0
                          ? pick('우', 'R')
                          : undefined
                    }
                    ariaLabel={pick('측방운동 (Laterotrusion) mm 입력', 'Laterotrusion (mm)')}
                    title={pick(
                      '클릭하여 측방운동 이동량 직접 입력 (-8.0 우 ~ +8.0 좌 mm)',
                      'Click to enter laterotrusion (-8.0 R ~ +8.0 L mm)'
                    )}
                    onCommit={(laterotrusionMm) =>
                      onUpdateKinematics({ laterotrusionMm, isPlaying: false })
                    }
                  />
                </div>
                <input
                  type="range"
                  min={-8}
                  max={8}
                  step={0.2}
                  value={kinematics.laterotrusionMm}
                  onChange={(e) =>
                    onUpdateKinematics({
                      laterotrusionMm: parseFloat(e.target.value),
                      isPlaying: false,
                    })
                  }
                  className="cad-slider w-full"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1.5 text-[11px]">
                  <span className="text-slate-400 whitespace-nowrap">
                    {pick('과로경사각 (SCI)', 'Condylar (SCI)')}
                  </span>
                  <NumericUnitField
                    value={kinematics.sciDeg}
                    min={15}
                    max={55}
                    unit="°"
                    ariaLabel={pick('과로경사각 (SCI) 각도 입력', 'SCI angle (deg)')}
                    title={pick(
                      '클릭하여 각도 직접 입력 (15° ~ 55°)',
                      'Click to enter angle (15° ~ 55°)'
                    )}
                    onCommit={(sciDeg) => onUpdateKinematics({ sciDeg })}
                  />
                </div>
                <input
                  type="range"
                  min={15}
                  max={55}
                  step={0.5}
                  value={kinematics.sciDeg}
                  onChange={(e) =>
                    onUpdateKinematics({ sciDeg: parseFloat(e.target.value) })
                  }
                  className="cad-slider w-full"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1.5 text-[11px]">
                  <span className="text-slate-400 whitespace-nowrap">
                    {pick('벤넷각 (Bennett)', 'Bennett Angle')}
                  </span>
                  <NumericUnitField
                    value={kinematics.bennettDeg}
                    min={0}
                    max={30}
                    unit="°"
                    ariaLabel={pick('벤넷각 (Bennett) 각도 입력', 'Bennett angle (deg)')}
                    title={pick(
                      '클릭하여 각도 직접 입력 (0° ~ 30°)',
                      'Click to enter angle (0° ~ 30°)'
                    )}
                    onCommit={(bennettDeg) => onUpdateKinematics({ bennettDeg })}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={0.5}
                  value={kinematics.bennettDeg}
                  onChange={(e) =>
                    onUpdateKinematics({ bennettDeg: parseFloat(e.target.value) })
                  }
                  className="cad-slider w-full"
                />
              </div>
            </div>

            <div className="h-px bg-slate-800/90" />

            {/* Row 2: Excursion Playback + Mounting Visibility & STL Export */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateKinematics({
                      isPlaying: !kinematics.isPlaying,
                      excursionMode:
                        kinematics.excursionMode === 'manual'
                          ? 'cycle'
                          : kinematics.excursionMode,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-[#071018] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {kinematics.isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      {pick('정지', 'Pause')}
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      {pick('운동 재생', 'Play Motion')}
                    </>
                  )}
                </button>

                <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#0c1117] border border-slate-800">
                  {EXCURSION_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onUpdateKinematics({ excursionMode: m.id, isPlaying: true })
                      }
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        kinematics.excursionMode === m.id && kinematics.isPlaying
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {pick(m.ko, m.en)}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onResetKinematics}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors whitespace-nowrap cursor-pointer"
                  title={pick('중심교합(ICP) 위치로 초기화', 'Reset to Centric Occlusion (ICP)')}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  ICP
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={onReplayMountAnimation}
                  className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {pick('마운팅 시뮬레이션 재생', 'Replay Mounting')}
                </button>
                <button
                  type="button"
                  onClick={onToggleMounted}
                  className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isMounted
                    ? pick('미정렬 보기', 'Show Unmounted')
                    : pick('마운팅 적용', 'Apply Mounting')}
                </button>

                <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={visibility.showBonwillGuide}
                    onChange={(e) =>
                      onUpdateVisibility({ showBonwillGuide: e.target.checked })
                    }
                    className="accent-sky-400"
                  />
                  {pick('Bonwill 가이드', 'Bonwill Guide')}
                </label>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {pick('프레임', 'Frame')}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={visibility.showArticulator ? visibility.articulatorOpacity : 0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      onUpdateVisibility({
                        showArticulator: val > 0.02,
                        articulatorOpacity: val,
                      });
                    }}
                    className="cad-slider w-16"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onExportAlignedArch('upper')}
                  className="text-[11px] text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline whitespace-nowrap cursor-pointer"
                >
                  {pick('정렬 상악 STL', 'Aligned Upper STL')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: OCCLUSAL INTERFERENCE ANALYSIS */}
        {activeStep === 'occlusion' && (
          <div className="flex flex-col gap-3">
            {/* Top Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0c1117] border border-slate-800">
                {(
                  [
                    { id: 'static-icp', label: pick('정적 교합 히트맵', 'Static Heatmap') },
                    { id: 'dynamic-envelope', label: pick('동적 운동 일괄 간섭', 'Dynamic Envelope') },
                    { id: 'articulating-paper', label: pick('교합지 마킹', 'Articulating Paper') },
                    { id: 'off', label: pick('끄기', 'Off') },
                  ] as { id: OcclusionColorMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeOcclusionMode(m.id)}
                    className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      occlusionMode === m.id
                        ? 'bg-sky-500 text-[#071018] font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0c1117] border border-slate-800">
                  {(
                    [
                      { id: 'both', label: pick('상·하악', 'Both') },
                      { id: 'upper-only', label: pick('상악 교합면', 'Upper Occl.') },
                      { id: 'lower-only', label: pick('하악 교합면', 'Lower Occl.') },
                    ] as { id: ArchViewMode; label: string }[]
                  ).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onSetArchInspectionView(v.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        visibility.archView === v.id
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {pick('접촉 허용치', 'Tolerance')}
                  </span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.5}
                    step={0.05}
                    value={occlusionToleranceMm}
                    onChange={(e) => onChangeToleranceMm(parseFloat(e.target.value))}
                    className="cad-slider w-20"
                  />
                  <span className="font-mono-tabular text-xs text-slate-200 w-12">
                    {occlusionToleranceMm.toFixed(2)}mm
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onRerunAnalysis}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ScanSearch className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  {pick('재스캔', 'Rescan')}
                </button>
              </div>
            </div>

            <div className="h-px bg-slate-800/90" />

            {/* Metrics & Clickable Interference Hotspot List */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              {occlusionReport && occlusionMode !== 'off' ? (
                <>
                  <div className="flex flex-wrap items-center gap-6 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">
                        {pick('최대 관통 간섭', 'Max Penetration')}
                      </div>
                      <div
                        className={`font-mono-tabular text-sm font-semibold ${
                          occlusionReport.maxPenetrationMm > 0.1
                            ? 'text-red-400'
                            : occlusionReport.maxPenetrationMm > 0
                              ? 'text-orange-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {occlusionReport.maxPenetrationMm > 0
                          ? `-${occlusionReport.maxPenetrationMm.toFixed(2)} mm`
                          : pick('0.00 mm (정상)', '0.00 mm (OK)')}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">
                        {pick('검출 간섭 부위', 'Interference Spots')}
                      </div>
                      <div className="font-mono-tabular text-sm font-semibold text-slate-100">
                        {pick('심각', 'Severe')} {occlusionReport.severeCount} · {pick('주의', 'Heavy')} {occlusionReport.heavyCount}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">
                        {pick('유효 접촉 면적', 'Contact Area')}
                      </div>
                      <div className="font-mono-tabular text-sm font-semibold text-slate-100">
                        {occlusionReport.contactAreaMm2.toFixed(1)} mm²
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">
                        {pick('좌 / 우 교합 균형', 'R / L Occlusal Balance')}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-sm font-semibold text-slate-100">
                          R {occlusionReport.rightBalancePct}% : L {occlusionReport.leftBalancePct}%
                        </span>
                        <div className="w-16 h-1.5 rounded-xs bg-slate-800 overflow-hidden flex">
                          <div
                            className="h-full bg-sky-400"
                            style={{ width: `${occlusionReport.rightBalancePct}%` }}
                          />
                          <div
                            className="h-full bg-emerald-400"
                            style={{ width: `${occlusionReport.leftBalancePct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Clickable Hotspot Focus Strip */}
                  <div className="flex items-center gap-1.5 overflow-x-auto cad-scroll max-w-full py-0.5">
                    {occlusionReport.hotspots.length === 0 ? (
                      <span className="text-xs text-emerald-400">
                        {pick(
                          '조기 접촉 간섭이 검출되지 않았습니다',
                          'No premature occlusal interference detected'
                        )}
                      </span>
                    ) : (
                      occlusionReport.hotspots.slice(0, 5).map((hs) => (
                        <button
                          key={hs.id}
                          type="button"
                          onClick={() => onFocusHotspot(hs)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0c1117] border border-slate-700/90 hover:border-red-400/70 text-[11px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          title={pick(
                            '클릭하여 해당 교합 간섭 부위로 카메라 이동',
                            'Click to focus camera on this interference spot'
                          )}
                        >
                          <span
                            className={`w-2 h-2 rounded-xs shrink-0 ${
                              hs.contactKind === 'laterotrusion-left'
                                ? 'bg-[#5b21b6] ring-1 ring-violet-400/70'
                                : hs.contactKind === 'laterotrusion-right'
                                  ? 'bg-[#c48f00] ring-1 ring-yellow-400/70'
                                  : hs.contactKind === 'protrusion'
                                    ? 'bg-[#0b5d2a] ring-1 ring-emerald-400/70'
                                    : hs.severity === 'severe'
                                      ? 'bg-red-500'
                                      : 'bg-orange-400'
                            }`}
                          />
                          <span className="text-slate-200 font-medium">
                            {translateAnatomicalZone(hs.zone, lang)} ({hs.toothHint})
                          </span>
                          <span className="font-mono-tabular text-red-300">
                            {hs.depthMm < 0
                              ? `${hs.depthMm.toFixed(2)}mm`
                              : `+${hs.depthMm.toFixed(2)}mm`}
                          </span>
                          {hs.excursionTag &&
                            (occlusionMode === 'dynamic-envelope' ||
                              (hs.contactKind && hs.contactKind !== 'static')) && (
                              <span className="text-slate-400">
                                · {translateExcursionTag(hs.excursionTag, lang)}
                              </span>
                            )}
                        </button>
                      ))
                    )}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-400">
                  {pick(
                    '상단의 정적 교합 히트맵, 동적 운동 일괄 간섭, 또는 교합지 마킹 모드를 선택해 분석을 시작하세요.',
                    'Select Static Heatmap, Dynamic Envelope, or Articulating Paper above to begin analysis.'
                  )}
                </div>
              )}
            </div>
          </div>
        )}
        </section>
      </div>
    </div>
  );
};

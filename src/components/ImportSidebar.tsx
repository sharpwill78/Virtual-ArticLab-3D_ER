import React, { useRef, useState } from 'react';
import {
  Archive,
  Check,
  Crosshair,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileUp,
  Link2,
  Lock,
  Move,
  Paintbrush,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Unlink2,
} from 'lucide-react';
import {
  ARTICULATOR_PRESETS,
  DEFAULT_ARCH_COLORS,
  extraKeyToGumballTarget,
  type AlignArch,
  type ArchColorState,
  type ArticulatorPresetId,
  type ExportItemKey,
  type ExtraAlignPickSlot,
  type ExtraAlignState,
  type ExtraAlignTargetMode,
  type ExtraBrushMode,
  type ExtraScanConfig,
  type ExtraScanKey,
  type GumballMode,
  type GumballTarget,
  type LoadedModelInfo,
  type OcclusionColorMode,
  type Vec3,
  type VisibilityState,
} from '../types/dental';
import { getExtraScanLabel, useLanguage } from '../i18n/LanguageContext';

export interface PresetOverrideMeta {
  filename: string;
  displayName?: string;
  rotateZUp: boolean;
  storageSource?: 'server' | 'local';
}

interface ImportSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  modelInfo: LoadedModelInfo;
  selectedPresetId: ArticulatorPresetId;
  hasCustomArticulator: boolean;
  customArticulatorRotateZUp: boolean;
  presetOverrides: Partial<Record<ArticulatorPresetId, PresetOverrideMeta>>;
  onSelectPreset: (id: ArticulatorPresetId) => void;
  onImportUpperStl: (file: File) => Promise<void>;
  onImportLowerStl: (file: File) => Promise<void>;
  onImportExtraScanStl: (key: ExtraScanKey, file: File) => Promise<void>;
  extraScanConfigs: Record<ExtraScanKey, ExtraScanConfig>;
  onUpdateExtraScanConfig: (key: ExtraScanKey, patch: Partial<ExtraScanConfig>) => void;
  onClearExtraScan: (key: ExtraScanKey) => void;
  extraAlign: ExtraAlignState;
  onChangeExtraAlignSource: (key: ExtraScanKey) => void;
  onChangeExtraAlignTargetMode: (mode: ExtraAlignTargetMode) => void;
  onToggleExtraLinkedAlign: () => void;
  onArmExtraAlignPick: (slot: ExtraAlignPickSlot | null) => void;
  onStartExtraAlignSequence: () => void;
  onExecuteExtraAlign: () => boolean;
  onExecuteExtraIcp: (useBrushRoi: boolean) => boolean;
  onChangeExtraBrushMode: (mode: ExtraBrushMode) => void;
  onChangeExtraBrushRadius: (radiusMm: number) => void;
  onClearExtraBrush: (key: ExtraScanKey) => void;
  onToggleExtraColormap: () => void;
  onChangeExtraColormapRange: (rangeMm: number) => void;
  onClearExtraAlignPoints: () => void;
  onResetExtraScanAlignment: () => void;
  gumballMode: GumballMode;
  gumballTarget: GumballTarget;
  onActivateExtraGumball: (key: ExtraScanKey) => void;
  onImportArticulatorStl: (file: File) => Promise<void>;
  onToggleCustomRotateZUp: () => void;
  onCommitCustomToPreset: (
    targetPresetId: ArticulatorPresetId,
    displayName?: string
  ) => Promise<'server' | 'local'>;
  onReplacePresetStl: (presetId: ArticulatorPresetId, file: File) => Promise<'server' | 'local'>;
  onTogglePresetRotateZUp: (presetId: ArticulatorPresetId) => void;
  onResetPresetStl: (presetId: ArticulatorPresetId) => void;
  onExportArticulatorStl: () => void;
  onExportSingleStl: (target: ExportItemKey) => boolean;
  onExportAllZip: () => Promise<number>;
  visibility: VisibilityState;
  archColors: ArchColorState;
  activePresetName: string;
  isMounted: boolean;
  alignArch: AlignArch;
  occlusionMode: OcclusionColorMode;
  liveBonwillOffset: Vec3;
  isBonwillLocked: boolean;
  onChangeBonwillAxis: (axis: 'x' | 'y' | 'z', value: number) => void;
  onLockBonwillOffset: () => Promise<'server' | 'local'>;
  onResetBonwillOffset: () => Promise<void>;
  onUpdateVisibility: (patch: Partial<VisibilityState>) => void;
  onChangeArchColors: (patch: Partial<ArchColorState>) => void;
}

const UPPER_COLOR_SWATCHES = [
  { hex: '#f2ede2', ko: '석고 아이보리', en: 'Plaster Ivory' },
  { hex: '#e8c49a', ko: '골든 스톤', en: 'Golden Stone' },
  { hex: '#f5c6cb', ko: '치은 핑크', en: 'Gingiva Pink' },
  { hex: '#93c5fd', ko: '스카이 블루', en: 'Sky Blue' },
  { hex: '#a7f3d0', ko: '민트 그린', en: 'Mint Green' },
  { hex: '#cbd5e1', ko: '쿨 그레이', en: 'Cool Gray' },
];

const LOWER_COLOR_SWATCHES = [
  { hex: '#ebe5d8', ko: '내추럴 석고', en: 'Natural Stone' },
  { hex: '#d9b99b', ko: '샌드 베이지', en: 'Sand Beige' },
  { hex: '#fca5a5', ko: '코랄 핑크', en: 'Coral Pink' },
  { hex: '#60a5fa', ko: '코발트 블루', en: 'Cobalt Blue' },
  { hex: '#6ee7b7', ko: '에메랄드 민트', en: 'Emerald Mint' },
  { hex: '#94a3b8', ko: '슬레이트 그레이', en: 'Slate Gray' },
];

export const ImportSidebar: React.FC<ImportSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  modelInfo,
  selectedPresetId,
  hasCustomArticulator,
  customArticulatorRotateZUp,
  presetOverrides,
  onSelectPreset,
  onImportUpperStl,
  onImportLowerStl,
  onImportExtraScanStl,
  extraScanConfigs,
  onUpdateExtraScanConfig,
  onClearExtraScan,
  extraAlign,
  onChangeExtraAlignSource,
  onChangeExtraAlignTargetMode,
  onToggleExtraLinkedAlign,
  onArmExtraAlignPick,
  onStartExtraAlignSequence,
  onExecuteExtraAlign,
  onExecuteExtraIcp,
  onChangeExtraBrushMode,
  onChangeExtraBrushRadius,
  onClearExtraBrush,
  onToggleExtraColormap,
  onChangeExtraColormapRange,
  onClearExtraAlignPoints,
  onResetExtraScanAlignment,
  gumballMode,
  gumballTarget,
  onActivateExtraGumball,
  onImportArticulatorStl,
  onToggleCustomRotateZUp,
  onCommitCustomToPreset,
  onReplacePresetStl,
  onTogglePresetRotateZUp,
  onResetPresetStl,
  onExportArticulatorStl,
  onExportSingleStl,
  onExportAllZip,
  visibility,
  archColors,
  activePresetName,
  alignArch,
  occlusionMode,
  liveBonwillOffset,
  isBonwillLocked,
  onChangeBonwillAxis,
  onLockBonwillOffset,
  onResetBonwillOffset,
  onUpdateVisibility,
  onChangeArchColors,
}) => {
  const { lang, pick } = useLanguage();
  const upperInputRef = useRef<HTMLInputElement | null>(null);
  const lowerInputRef = useRef<HTMLInputElement | null>(null);
  const facialInputRef = useRef<HTMLInputElement | null>(null);
  const ctInputRef = useRef<HTMLInputElement | null>(null);
  const extraUpperInputRef = useRef<HTMLInputElement | null>(null);
  const extraLowerInputRef = useRef<HTMLInputElement | null>(null);
  const articInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<ArticulatorPresetId | null>(null);

  const [busySlot, setBusySlot] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [commitTargetId, setCommitTargetId] = useState<ArticulatorPresetId>('kavo-protar');
  const [customDisplayName, setCustomDisplayName] = useState<string>('');

  const exportableCount =
    4 +
    (modelInfo.facialScanName ? 1 : 0) +
    (modelInfo.ctScanName ? 1 : 0) +
    (modelInfo.extraUpperScanName ? 1 : 0) +
    (modelInfo.extraLowerScanName ? 1 : 0);

  const handleFile = async (
    slot: string,
    file: File | undefined,
    handler: (f: File) => Promise<void | 'server' | 'local'>
  ) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.stl')) {
      setErrorMsg(pick('.stl 파일만 불러올 수 있습니다.', 'Only .stl files can be imported.'));
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setBusySlot(slot);
    try {
      const result = await handler(file);
      if (result === 'server') {
        setStatusMsg(
          pick(
            '기본 교합기가 교체되어 서버에 영구 저장되었습니다.',
            'Default articulator replaced and permanently saved to server.'
          )
        );
      } else if (result === 'local') {
        setStatusMsg(
          pick(
            '기본 교합기가 교체되어 로컬 저장소에 영구 저장되었습니다.',
            'Default articulator replaced and permanently saved locally.'
          )
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? pick(`STL 로드 오류: ${err.message}`, `STL load error: ${err.message}`)
          : pick('STL 파일을 읽지 못했습니다.', 'Failed to read STL file.')
      );
    } finally {
      setBusySlot(null);
    }
  };

  const handleCommitCustom = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusySlot('commit-custom');
    try {
      const targetPreset = ARTICULATOR_PRESETS.find((p) => p.id === commitTargetId);
      const source = await onCommitCustomToPreset(
        commitTargetId,
        customDisplayName.trim() || undefined
      );
      setCustomDisplayName('');
      const targetName = targetPreset?.name ?? commitTargetId;
      setStatusMsg(
        source === 'server'
          ? pick(
              `${targetName} 교합기가 교체되어 서버에 영구 저장되었습니다.`,
              `${targetName} replaced and permanently saved to server.`
            )
          : pick(
              `${targetName} 교합기가 교체되어 영구 저장되었습니다.`,
              `${targetName} replaced and permanently saved.`
            )
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : pick(
              '교합기 영구 저장 중 오류가 발생했습니다.',
              'Failed to save custom articulator.'
            )
      );
    } finally {
      setBusySlot(null);
    }
  };

  if (collapsed) {
    return (
      <aside
        aria-label={pick('파일 가져오기 메뉴', 'File Import Menu')}
        className="w-11 shrink-0 h-full bg-[#10161f] border-r border-slate-800/90 flex flex-col items-center py-3 gap-3 z-20"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          title={pick('좌측 파일 Import 메뉴 열기', 'Open left file import menu')}
          aria-label={pick('좌측 파일 Import 메뉴 열기', 'Open left file import menu')}
        >
          <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label={pick('모델 및 교합기 파일 가져오기 메뉴', 'Model & Articulator Import Menu')}
      className="w-[284px] shrink-0 h-full bg-[#10161f] border-r border-slate-800/90 flex flex-col z-20 overflow-hidden"
    >
      {/* Sidebar Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/90 shrink-0">
        <span className="text-xs font-semibold text-slate-200 tracking-tight">
          {pick('파일 Import 메뉴', 'File Import Menu')}
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          title={pick('좌측 메뉴 접기', 'Collapse left menu')}
          aria-label={pick('좌측 메뉴 접기', 'Collapse left menu')}
        >
          <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Separated Import Sections */}
      <div className="flex-1 overflow-y-auto cad-scroll px-4 py-4 flex flex-col gap-6">
        {errorMsg && (
          <div className="px-3 py-2 rounded bg-red-950/70 border border-red-700/60 text-[11px] text-red-200 leading-snug">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="px-3 py-2 rounded bg-emerald-950/60 border border-emerald-700/50 text-[11px] text-emerald-200 leading-snug flex items-start gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* MENU 1: DENTAL MODEL FILE IMPORT */}
        <section aria-labelledby="sidebar-model-import-heading" className="flex flex-col gap-3">
          <div>
            <h2
              id="sidebar-model-import-heading"
              className="text-xs font-semibold text-slate-100"
            >
              {pick('1. 치아 모델 파일 Import', '1. Dental Model STL Import')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {pick('상악·하악 구강스캔 STL 불러오기', 'Load upper & lower intraoral scan STL')}
            </p>
          </div>

          <input
            ref={upperInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              void handleFile('upper', e.target.files?.[0], onImportUpperStl);
              e.target.value = '';
            }}
          />
          <input
            ref={lowerInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              void handleFile('lower', e.target.files?.[0], onImportLowerStl);
              e.target.value = '';
            }}
          />

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => upperInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-sky-500 hover:bg-sky-400 text-[#071018] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {busySlot === 'upper'
                ? pick('상악 로딩 중...', 'Loading Upper...')
                : pick('상악 모델 STL Import', 'Import Upper Arch STL')}
            </button>

            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => lowerInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {busySlot === 'lower'
                ? pick('하악 로딩 중...', 'Loading Lower...')
                : pick('하악 모델 STL Import', 'Import Lower Arch STL')}
            </button>
          </div>

          {/* Loaded Model Metadata with inline Eye ON/OFF toggles */}
          <div className="flex flex-col gap-1.5 pt-1 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onUpdateVisibility({ showUpper: !visibility.showUpper })}
                  aria-pressed={visibility.showUpper}
                  aria-label={
                    visibility.showUpper
                      ? pick('상악 치아 STL 숨기기', 'Hide Upper Arch STL')
                      : pick('상악 치아 STL 보이기', 'Show Upper Arch STL')
                  }
                  title={
                    visibility.showUpper
                      ? pick('상악 숨기기', 'Hide Upper Arch')
                      : pick('상악 보이기', 'Show Upper Arch')
                  }
                  className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                    visibility.showUpper
                      ? 'text-sky-400 hover:bg-slate-800'
                      : 'text-slate-600 hover:text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {visibility.showUpper ? (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <span className="text-slate-500 shrink-0">{pick('상악', 'Upper')}</span>
              </div>
              <span
                className={`font-mono-tabular truncate ${
                  visibility.showUpper ? 'text-slate-300' : 'text-slate-600 line-through'
                }`}
                title={modelInfo.upperName}
              >
                {modelInfo.upperName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onUpdateVisibility({ showLower: !visibility.showLower })}
                  aria-pressed={visibility.showLower}
                  aria-label={
                    visibility.showLower
                      ? pick('하악 치아 STL 숨기기', 'Hide Lower Arch STL')
                      : pick('하악 치아 STL 보이기', 'Show Lower Arch STL')
                  }
                  title={
                    visibility.showLower
                      ? pick('하악 숨기기', 'Hide Lower Arch')
                      : pick('하악 보이기', 'Show Lower Arch')
                  }
                  className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                    visibility.showLower
                      ? 'text-sky-400 hover:bg-slate-800'
                      : 'text-slate-600 hover:text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {visibility.showLower ? (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <span className="text-slate-500 shrink-0">{pick('하악', 'Lower')}</span>
              </div>
              <span
                className={`font-mono-tabular truncate ${
                  visibility.showLower ? 'text-slate-300' : 'text-slate-600 line-through'
                }`}
                title={modelInfo.lowerName}
              >
                {modelInfo.lowerName}
              </span>
            </div>
          </div>

          {/* Upper & Lower Model Color & Opacity Controls */}
          <div className="p-2.5 rounded-md bg-[#0c1118]/90 border border-slate-800/90 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Palette className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                  {pick('상악·하악 색상 및 투명도', 'Arch Colors & Opacity')}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onChangeArchColors({ upper: '#93c5fd', lower: '#e8c49a' })
                  }
                  className="text-[10px] font-medium text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap cursor-pointer"
                  title={pick(
                    '상악(블루)과 하악(골든 스톤)을 구분 색상으로 적용',
                    'Apply contrasting Blue (Upper) & Golden Stone (Lower)'
                  )}
                >
                  {pick('대비색', 'Contrast')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeArchColors(DEFAULT_ARCH_COLORS);
                    onUpdateVisibility({ upperOpacity: 1, lowerOpacity: 1 });
                  }}
                  className="text-[10px] text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                  title={pick(
                    '상악·하악 기본 색상 및 불투명도(100%) 복원',
                    'Restore default arch colors & 100% opacity'
                  )}
                >
                  {pick('초기화', 'Reset')}
                </button>
              </div>
            </div>

            {/* Upper Arch Color & Opacity */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">{pick('상악 색상', 'Upper Color')}</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <span className="text-[10px] font-mono-tabular uppercase text-slate-400">
                    {archColors.upper}
                  </span>
                  <input
                    type="color"
                    value={archColors.upper}
                    onChange={(e) => onChangeArchColors({ upper: e.target.value })}
                    aria-label={pick('상악 모델 사용자 지정 색상', 'Custom upper arch color')}
                    className="w-5 h-5 rounded border border-slate-600 bg-transparent p-0 cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex items-center gap-1.5">
                {UPPER_COLOR_SWATCHES.map((sw) => {
                  const selected = archColors.upper.toLowerCase() === sw.hex.toLowerCase();
                  const swName = pick(sw.ko, sw.en);
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => onChangeArchColors({ upper: sw.hex })}
                      title={pick(`상악: ${swName}`, `Upper: ${swName}`)}
                      aria-label={pick(`상악 색상 ${swName}`, `Upper color ${swName}`)}
                      aria-pressed={selected}
                      className={`w-5 h-5 rounded-sm border transition-transform cursor-pointer ${
                        selected
                          ? 'border-sky-400 ring-1 ring-sky-400 scale-110'
                          : 'border-slate-700 hover:border-slate-400'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                  {pick('상악 투명도', 'Upper Opacity')}
                </span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={visibility.upperOpacity}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onUpdateVisibility({
                      showUpper: val > 0.02,
                      upperOpacity: val,
                    });
                  }}
                  aria-label={pick('상악 모델 투명도', 'Upper arch opacity')}
                  className="flex-1 min-w-0"
                />
                <span className="text-[10px] font-mono-tabular text-slate-400 w-7 text-right shrink-0">
                  {Math.round(visibility.upperOpacity * 100)}%
                </span>
              </div>
            </div>

            {/* Lower Arch Color & Opacity */}
            <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-800/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">{pick('하악 색상', 'Lower Color')}</span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <span className="text-[10px] font-mono-tabular uppercase text-slate-400">
                    {archColors.lower}
                  </span>
                  <input
                    type="color"
                    value={archColors.lower}
                    onChange={(e) => onChangeArchColors({ lower: e.target.value })}
                    aria-label={pick('하악 모델 사용자 지정 색상', 'Custom lower arch color')}
                    className="w-5 h-5 rounded border border-slate-600 bg-transparent p-0 cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex items-center gap-1.5">
                {LOWER_COLOR_SWATCHES.map((sw) => {
                  const selected = archColors.lower.toLowerCase() === sw.hex.toLowerCase();
                  const swName = pick(sw.ko, sw.en);
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => onChangeArchColors({ lower: sw.hex })}
                      title={pick(`하악: ${swName}`, `Lower: ${swName}`)}
                      aria-label={pick(`하악 색상 ${swName}`, `Lower color ${swName}`)}
                      aria-pressed={selected}
                      className={`w-5 h-5 rounded-sm border transition-transform cursor-pointer ${
                        selected
                          ? 'border-sky-400 ring-1 ring-sky-400 scale-110'
                          : 'border-slate-700 hover:border-slate-400'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                  {pick('하악 투명도', 'Lower Opacity')}
                </span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={visibility.lowerOpacity}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onUpdateVisibility({
                      showLower: val > 0.02,
                      lowerOpacity: val,
                    });
                  }}
                  aria-label={pick('하악 모델 투명도', 'Lower arch opacity')}
                  className="flex-1 min-w-0"
                />
                <span className="text-[10px] font-mono-tabular text-slate-400 w-7 text-right shrink-0">
                  {Math.round(visibility.lowerOpacity * 100)}%
                </span>
              </div>
            </div>
          </div>
        </section>

        <div className="h-px bg-slate-800/90" />

        {/* MENU 2: EXTRA SCAN IMPORT (FACIAL, CT, EXTRA UPPER/LOWER STL) + 3-POINT ALIGNMENT */}
        <section aria-labelledby="sidebar-extra-scan-heading" className="flex flex-col gap-3">
          <div>
            <h2
              id="sidebar-extra-scan-heading"
              className="text-xs font-semibold text-slate-100"
            >
              {pick('2. 추가 스캔 (Extra Scan) Import', '2. Extra Scan STL Import')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {pick(
                '안면스캔 · CT · 추가 상악/하악 STL 불러오기 및 교합기 3점 정렬',
                'Import Facial, CT, Extra Upper/Lower STL & 3-Point / ICP align'
              )}
            </p>
          </div>

          <input
            ref={facialInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              void handleFile('facial', e.target.files?.[0], (f) =>
                onImportExtraScanStl('facial', f)
              );
              e.target.value = '';
            }}
          />
          <input
            ref={ctInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              void handleFile('ct', e.target.files?.[0], (f) =>
                onImportExtraScanStl('ct', f)
              );
              e.target.value = '';
            }}
          />
          <input
            ref={extraUpperInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              void handleFile('extraUpper', e.target.files?.[0], (f) =>
                onImportExtraScanStl('extraUpper', f)
              );
              e.target.value = '';
            }}
          />
          <input
            ref={extraLowerInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              void handleFile('extraLower', e.target.files?.[0], (f) =>
                onImportExtraScanStl('extraLower', f)
              );
              e.target.value = '';
            }}
          />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => facialInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-100 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              {busySlot === 'facial'
                ? pick('로딩...', 'Loading...')
                : pick('안면스캔 STL', 'Facial Scan STL')}
            </button>

            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => ctInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-100 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              {busySlot === 'ct' ? pick('로딩...', 'Loading...') : 'CT STL'}
            </button>

            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => extraUpperInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-100 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
              {busySlot === 'extraUpper'
                ? pick('로딩...', 'Loading...')
                : pick('추가 상악 STL', 'Extra Upper STL')}
            </button>

            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => extraLowerInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-100 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              {busySlot === 'extraLower'
                ? pick('로딩...', 'Loading...')
                : pick('추가 하악 STL', 'Extra Lower STL')}
            </button>
          </div>

          {/* Loaded Extra Scan Cards + 3-Point Articulator Alignment Panel */}
          {(() => {
            const loadedScans = (
              [
                modelInfo.facialScanName
                  ? {
                      key: 'facial' as ExtraScanKey,
                      label: getExtraScanLabel('facial', lang, 'full'),
                      shortLabel: getExtraScanLabel('facial', lang, 'short'),
                      filename: modelInfo.facialScanName,
                      triangles: modelInfo.facialScanTriangles,
                      config: extraScanConfigs.facial,
                      visible: visibility.showFacialScan,
                      opacity: visibility.facialScanOpacity,
                      toggleVisible: () =>
                        onUpdateVisibility({ showFacialScan: !visibility.showFacialScan }),
                      changeOpacity: (val: number) =>
                        onUpdateVisibility({
                          showFacialScan: val > 0.02,
                          facialScanOpacity: val,
                        }),
                    }
                  : null,
                modelInfo.ctScanName
                  ? {
                      key: 'ct' as ExtraScanKey,
                      label: getExtraScanLabel('ct', lang, 'full'),
                      shortLabel: getExtraScanLabel('ct', lang, 'short'),
                      filename: modelInfo.ctScanName,
                      triangles: modelInfo.ctScanTriangles,
                      config: extraScanConfigs.ct,
                      visible: visibility.showCtScan,
                      opacity: visibility.ctScanOpacity,
                      toggleVisible: () =>
                        onUpdateVisibility({ showCtScan: !visibility.showCtScan }),
                      changeOpacity: (val: number) =>
                        onUpdateVisibility({
                          showCtScan: val > 0.02,
                          ctScanOpacity: val,
                        }),
                    }
                  : null,
                modelInfo.extraUpperScanName
                  ? {
                      key: 'extraUpper' as ExtraScanKey,
                      label: getExtraScanLabel('extraUpper', lang, 'full'),
                      shortLabel: getExtraScanLabel('extraUpper', lang, 'short'),
                      filename: modelInfo.extraUpperScanName,
                      triangles: modelInfo.extraUpperScanTriangles,
                      config: extraScanConfigs.extraUpper,
                      visible: visibility.showExtraUpper,
                      opacity: visibility.extraUpperOpacity,
                      toggleVisible: () =>
                        onUpdateVisibility({ showExtraUpper: !visibility.showExtraUpper }),
                      changeOpacity: (val: number) =>
                        onUpdateVisibility({
                          showExtraUpper: val > 0.02,
                          extraUpperOpacity: val,
                        }),
                    }
                  : null,
                modelInfo.extraLowerScanName
                  ? {
                      key: 'extraLower' as ExtraScanKey,
                      label: getExtraScanLabel('extraLower', lang, 'full'),
                      shortLabel: getExtraScanLabel('extraLower', lang, 'short'),
                      filename: modelInfo.extraLowerScanName,
                      triangles: modelInfo.extraLowerScanTriangles,
                      config: extraScanConfigs.extraLower,
                      visible: visibility.showExtraLower,
                      opacity: visibility.extraLowerOpacity,
                      toggleVisible: () =>
                        onUpdateVisibility({ showExtraLower: !visibility.showExtraLower }),
                      changeOpacity: (val: number) =>
                        onUpdateVisibility({
                          showExtraLower: val > 0.02,
                          extraLowerOpacity: val,
                        }),
                    }
                  : null,
              ] as const
            ).filter((x): x is NonNullable<typeof x> => x !== null);

            if (loadedScans.length === 0) return null;

            const activeSourceKey =
              extraAlign.sourceKey && loadedScans.some((s) => s.key === extraAlign.sourceKey)
                ? extraAlign.sourceKey
                : loadedScans[0].key;
            const activeSourceScan = loadedScans.find((s) => s.key === activeSourceKey)!;
            const linkedLoadedScans = loadedScans.filter((s) => s.config.linked);
            const willMoveLinkedGroup =
              extraAlign.linkedAlign && activeSourceScan.config.linked;
            const movingCount = willMoveLinkedGroup ? linkedLoadedScans.length : 1;

            const readyToAlign =
              Boolean(extraAlign.sourcePoints[0]) &&
              Boolean(extraAlign.sourcePoints[1]) &&
              Boolean(extraAlign.sourcePoints[2]) &&
              Boolean(extraAlign.targetPoints[0]) &&
              Boolean(extraAlign.targetPoints[1]) &&
              Boolean(extraAlign.targetPoints[2]);
            const hasAnyPickedPoint =
              extraAlign.sourcePoints.some(Boolean) || extraAlign.targetPoints.some(Boolean);
            const hasAnyAlignedScan = loadedScans.some((s) => s.config.alignMatrix !== null);
            const pairColors = ['#ef4444', '#22c55e', '#38bdf8'] as const;

            return (
              <div className="flex flex-col gap-2">
                {loadedScans.map((scan) => {
                  const isAligned = scan.config.alignMatrix !== null;
                  return (
                    <div
                      key={scan.key}
                      className="p-2.5 rounded-md bg-[#0c1118]/90 border border-slate-800/90 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            onClick={scan.toggleVisible}
                            aria-pressed={scan.visible}
                            aria-label={`${scan.label} ${scan.visible ? pick('숨기기', 'Hide') : pick('보이기', 'Show')}`}
                            title={
                              scan.visible
                                ? pick(`${scan.label} 숨기기`, `Hide ${scan.label}`)
                                : pick(`${scan.label} 보이기`, `Show ${scan.label}`)
                            }
                            className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                              scan.visible
                                ? 'text-sky-400 hover:bg-slate-800'
                                : 'text-slate-600 hover:text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {scan.visible ? (
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateExtraScanConfig(scan.key, {
                                linked: !scan.config.linked,
                              })
                            }
                            aria-pressed={scan.config.linked}
                            aria-label={
                              scan.config.linked
                                ? pick(`${scan.label} 일괄 정렬 링크 해제`, `Unlink ${scan.label}`)
                                : pick(`${scan.label} 일괄 정렬 링크 연결`, `Link ${scan.label}`)
                            }
                            title={
                              scan.config.linked
                                ? pick(
                                    '사슬 연동 ON: 3점 정렬 및 Gumball 이동 시 링크된 스캔과 함께 이동 (클릭하여 개별 해제)',
                                    'Chain Link ON: Moves & aligns together with linked scans (click to unlink)'
                                  )
                                : pick(
                                    '사슬 연동 OFF: 단독 개별 정렬 및 Gumball 이동 (클릭하여 묶음 연동)',
                                    'Chain Link OFF: Moves & aligns independently (click to link)'
                                  )
                            }
                            className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                              scan.config.linked
                                ? 'text-cyan-300 bg-cyan-500/15 hover:bg-cyan-500/25'
                                : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {scan.config.linked ? (
                              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Unlink2 className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <div className="min-w-0 pl-0.5">
                            <div
                              className={`text-[11px] font-semibold truncate ${
                                scan.visible ? 'text-slate-200' : 'text-slate-500 line-through'
                              }`}
                            >
                              {scan.label}
                            </div>
                            <div
                              className="text-[10px] font-mono-tabular text-slate-500 truncate"
                              title={`${scan.filename} (${scan.triangles.toLocaleString()} tris)`}
                            >
                              {scan.filename}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onActivateExtraGumball(scan.key)}
                            aria-pressed={
                              gumballMode !== 'off' &&
                              gumballTarget === extraKeyToGumballTarget(scan.key)
                            }
                            aria-label={pick(`${scan.label} Gumball 이동`, `Move ${scan.label} with Gumball`)}
                            title={pick(
                              `${scan.label}을(를) Gumball로 수직·수평·회전 이동`,
                              `Translate/rotate ${scan.label} with Gumball`
                            )}
                            className={`p-1 rounded transition-colors cursor-pointer ${
                              gumballMode !== 'off' &&
                              gumballTarget === extraKeyToGumballTarget(scan.key)
                                ? 'text-cyan-200 bg-cyan-500/25'
                                : 'text-slate-400 hover:text-sky-300 hover:bg-slate-800'
                            }`}
                          >
                            <Move className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <input
                            type="color"
                            value={scan.config.color}
                            onChange={(e) =>
                              onUpdateExtraScanConfig(scan.key, { color: e.target.value })
                            }
                            aria-label={pick(`${scan.label} 색상 변경`, `Change ${scan.label} color`)}
                            title={pick(`${scan.label} 색상 변경`, `Change ${scan.label} color`)}
                            className="w-4 h-4 rounded-xs border border-slate-600 bg-transparent p-0 cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => onClearExtraScan(scan.key)}
                            aria-label={pick(`${scan.label} 제거`, `Remove ${scan.label}`)}
                            title={pick(`${scan.label} 제거`, `Remove ${scan.label}`)}
                            className="p-1 rounded text-slate-500 hover:text-red-300 hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                          {pick('투명도', 'Opacity')}
                        </span>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={scan.opacity}
                          onChange={(e) => scan.changeOpacity(Number(e.target.value))}
                          aria-label={pick(`${scan.label} 투명도`, `${scan.label} opacity`)}
                          className="flex-1 min-w-0"
                        />
                        <span className="text-[10px] font-mono-tabular text-slate-400 w-7 text-right shrink-0">
                          {Math.round(scan.opacity * 100)}%
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-[10px]">
                        {isAligned ? (
                          <span className="text-emerald-400 font-medium font-mono-tabular whitespace-nowrap">
                            {pick('정렬 완료', 'Aligned')}
                            {scan.config.rmsErrorMm !== null
                              ? ` · RMS ${scan.config.rmsErrorMm.toFixed(2)}mm`
                              : ''}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateExtraScanConfig(scan.key, {
                                followUpper: !scan.config.followUpper,
                              })
                            }
                            className={`transition-colors whitespace-nowrap cursor-pointer ${
                              scan.config.followUpper
                                ? 'text-sky-400 hover:text-sky-300 font-medium'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                            title={pick(
                              '상악 STL 정렬 좌표계 연동 또는 Bonwill 중앙 배치 전환',
                              'Toggle following Upper STL alignment frame or Bonwill center placement'
                            )}
                          >
                            {scan.config.followUpper
                              ? pick('상악 좌표 연동 중', 'Following Upper Frame')
                              : pick('Bonwill 중앙 배치', 'Bonwill Centered')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateExtraScanConfig(scan.key, {
                              rotateZUp: !scan.config.rotateZUp,
                            })
                          }
                          className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300 transition-colors whitespace-nowrap cursor-pointer"
                          title={pick(
                            '좌표축(Z-Up / Y-Up) 90° 회전 보정',
                            'Rotate axis 90° (Z-Up / Y-Up)'
                          )}
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                          {scan.config.rotateZUp
                            ? pick('Y-Up 전환', 'Switch Y-Up')
                            : pick('Z-Up 보정', 'Fix Z-Up')}
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* 3-Point Rigid Registration & ICP Panel (Extra Scan <-> Target) */}
                <div className="p-2.5 rounded-md bg-[#0b131d] border border-sky-500/35 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-sky-300 truncate">
                        {pick('3점 정합 · 최적조합 (ICP)', '3-Point & Best-Fit (ICP)')}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {willMoveLinkedGroup
                          ? pick(
                              `링크 연동 ON · ${movingCount}개 메쉬 동시 정렬`,
                              `Linked ON · Align ${movingCount} meshes together`
                            )
                          : pick(
                              '개별 정렬 OFF · 선택 메쉬 1개만 정렬',
                              'Single OFF · Align selected mesh only'
                            )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onToggleExtraLinkedAlign}
                      aria-pressed={extraAlign.linkedAlign}
                      title={
                        extraAlign.linkedAlign
                          ? pick(
                              '연동 정렬 ON: 사슬 아이콘이 연결된 추가 스캔을 묶어서 한꺼번에 정렬',
                              'Linked Align ON: Align all chain-linked extra scans together'
                            )
                          : pick(
                              '연동 정렬 OFF: 선택한 추가 스캔 1개만 개별 정렬',
                              'Linked Align OFF: Align only the selected extra scan'
                            )
                      }
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        extraAlign.linkedAlign
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200 hover:bg-cyan-500/30'
                          : 'bg-slate-800/90 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {extraAlign.linkedAlign ? (
                        <>
                          <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {pick('연동 ON', 'Link ON')}
                        </>
                      ) : (
                        <>
                          <Unlink2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {pick('개별 OFF', 'Single OFF')}
                        </>
                      )}
                    </button>
                  </div>

                  {/* Moving Source Scan Selector */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-slate-400">
                      {pick('정렬 기준 스캔 (이동 메쉬)', 'Source Scan (Moving Mesh)')}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {loadedScans.map((scan) => {
                        const selected = scan.key === activeSourceKey;
                        return (
                          <button
                            key={scan.key}
                            type="button"
                            onClick={() => onChangeExtraAlignSource(scan.key)}
                            aria-pressed={selected}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                              selected
                                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                                : 'bg-[#0c1118] border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {scan.config.linked && (
                              <Link2 className="w-2.5 h-2.5 text-cyan-400 shrink-0" aria-hidden="true" />
                            )}
                            {scan.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fixed Target Mesh Selector */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">
                      Target
                    </span>
                    <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded bg-[#0c1118] border border-slate-800">
                      {(
                        [
                          { id: 'articulator', label: pick('교합기 STL', 'Articulator') },
                          { id: 'articulator-and-models', label: pick('교합기+치아', 'Artic+Arch') },
                          { id: 'upper', label: pick('상악', 'Upper') },
                          { id: 'lower', label: pick('하악', 'Lower') },
                        ] as const
                      ).map((opt) => {
                        const active = extraAlign.targetMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onChangeExtraAlignTargetMode(opt.id)}
                            aria-pressed={active}
                            className={`px-1 py-1 rounded text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                              active
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3-Pair Landmark Picker Matrix (S1↔T1, S2↔T2, S3↔T3) */}
                  <div className="flex flex-col gap-1 pt-1 border-t border-slate-800/80">
                    {([0, 1, 2] as const).map((idx) => {
                      const srcPt = extraAlign.sourcePoints[idx];
                      const tgtPt = extraAlign.targetPoints[idx];
                      const color = pairColors[idx];
                      const isSrcArmed =
                        extraAlign.activePickSlot?.role === 'source' &&
                        extraAlign.activePickSlot?.index === idx;
                      const isTgtArmed =
                        extraAlign.activePickSlot?.role === 'target' &&
                        extraAlign.activePickSlot?.index === idx;
                      const residual = extraAlign.lastPointErrorsMm?.[idx];

                      return (
                        <div key={idx} className="flex items-center gap-1">
                          <span
                            className="w-4 h-4 rounded-xs text-[10px] font-mono-tabular font-bold flex items-center justify-center shrink-0 text-[#071018]"
                            style={{ backgroundColor: color }}
                          >
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onArmExtraAlignPick(
                                isSrcArmed ? null : { role: 'source', index: idx }
                              )
                            }
                            className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                              isSrcArmed
                                ? 'bg-sky-500/25 border-sky-400 text-white'
                                : srcPt
                                  ? 'bg-[#0e1722] border-slate-700 text-slate-200 hover:border-slate-500'
                                  : 'bg-[#0c1118] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                            }`}
                            title={pick(
                              `${activeSourceScan.label} 위 ${idx + 1}번 기준점 찍기`,
                              `Pick point #${idx + 1} on ${activeSourceScan.label}`
                            )}
                          >
                            {srcPt ? (
                              <Check className="w-2.5 h-2.5 shrink-0" style={{ color }} />
                            ) : (
                              <Crosshair className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                            )}
                            S{idx + 1}
                          </button>
                          <span className="text-[10px] text-slate-600 shrink-0" aria-hidden="true">
                            ↔
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onArmExtraAlignPick(
                                isTgtArmed ? null : { role: 'target', index: idx }
                              )
                            }
                            className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                              isTgtArmed
                                ? 'bg-sky-500/25 border-sky-400 text-white'
                                : tgtPt
                                  ? 'bg-[#0e1722] border-slate-700 text-slate-200 hover:border-slate-500'
                                  : 'bg-[#0c1118] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                            }`}
                            title={pick(
                              `Target 기준 ${idx + 1}번 대응점 찍기`,
                              `Pick target point #${idx + 1}`
                            )}
                          >
                            {tgtPt ? (
                              <Check className="w-2.5 h-2.5 shrink-0" style={{ color }} />
                            ) : (
                              <Crosshair className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                            )}
                            T{idx + 1}
                          </button>
                          {residual !== undefined && (
                            <span
                              className="text-[9px] font-mono-tabular text-emerald-400 w-10 text-right shrink-0"
                              title={pick(
                                `점 ${idx + 1} 정합 잔차 오차`,
                                `Point #${idx + 1} residual error`
                              )}
                            >
                              {residual.toFixed(2)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick Pick Start & Clear Row */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        extraAlign.activePickSlot
                          ? onArmExtraAlignPick(null)
                          : onStartExtraAlignSequence()
                      }
                      className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                        extraAlign.activePickSlot
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 hover:bg-amber-500/30'
                          : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                      }`}
                    >
                      <Crosshair className="w-3 h-3 shrink-0" aria-hidden="true" />
                      {extraAlign.activePickSlot
                        ? pick('점 찍기 중단', 'Stop Picking')
                        : pick('3점 찍기 시작', 'Start 3-Pt Pick')}
                    </button>

                    <button
                      type="button"
                      disabled={!hasAnyPickedPoint}
                      onClick={onClearExtraAlignPoints}
                      className="px-2 py-1.5 rounded text-[10px] font-medium bg-[#0c1118] hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 disabled:opacity-40 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                    >
                      {pick('점 지우기', 'Clear Pts')}
                    </button>
                  </div>

                  {/* Execute Alignment & Reset Row */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!readyToAlign}
                      onClick={() => {
                        setErrorMsg(null);
                        setStatusMsg(null);
                        const ok = onExecuteExtraAlign();
                        if (ok) {
                          setStatusMsg(
                            willMoveLinkedGroup
                              ? pick(
                                  `링크된 추가 스캔 ${movingCount}개를 Target 기준으로 3점 정렬했습니다.`,
                                  `Aligned ${movingCount} linked scans to Target via 3-Point registration.`
                                )
                              : pick(
                                  `${activeSourceScan.label}을(를) Target 기준으로 단독 3점 정렬했습니다.`,
                                  `Aligned ${activeSourceScan.label} to Target via 3-Point registration.`
                                )
                          );
                        } else {
                          setErrorMsg(
                            pick(
                              '3점이 일직선상에 너무 가깝습니다. 삼각형을 이루도록 3점을 다시 선택하세요.',
                              'Selected 3 points are nearly collinear. Pick 3 points forming a wider triangle.'
                            )
                          );
                        }
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-[#071018] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {willMoveLinkedGroup
                        ? pick(`일괄 3점 정렬 (${movingCount}개)`, `Linked 3-Pt Align (${movingCount})`)
                        : pick('단독 3점 정렬 실행', 'Run 3-Pt Alignment')}
                    </button>

                    {hasAnyAlignedScan && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetExtraScanAlignment();
                          setStatusMsg(
                            pick(
                              '추가 스캔 정렬 위치를 초기화했습니다.',
                              'Extra scan alignment has been reset.'
                            )
                          );
                        }}
                        title={pick('정렬 초기화', 'Reset Alignment')}
                        aria-label={pick('추가 스캔 정렬 초기화', 'Reset extra scan alignment')}
                        className="p-2 rounded-md bg-[#0c1118] hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-amber-300 transition-colors cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {/* Best-Fit ICP & Brush ROI Section */}
                  {(() => {
                    const paintedCount = extraAlign.brushCounts[activeSourceKey] ?? 0;
                    const hasBrushRoi = paintedCount >= 6;
                    const isPaintOn = extraAlign.brushMode === 'paint';
                    const isEraseOn = extraAlign.brushMode === 'erase';

                    return (
                      <div className="pt-2 mt-0.5 border-t border-slate-800/90 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-semibold text-slate-200 whitespace-nowrap">
                            {pick('최적조합 (ICP) · 브러싱 영역', 'Best-Fit (ICP) · Brush ROI')}
                          </span>
                          <span
                            className={`text-[10px] font-mono-tabular whitespace-nowrap ${
                              hasBrushRoi ? 'text-orange-300' : 'text-slate-500'
                            }`}
                          >
                            {paintedCount > 0
                              ? pick(
                                  `칠한 영역 ${paintedCount.toLocaleString()}점`,
                                  `${paintedCount.toLocaleString()} pts painted`
                                )
                              : pick('브러시 미선택', 'No brush ROI')}
                          </span>
                        </div>

                        {/* Brush Mode Controls (Paint / Erase / Clear) */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeExtraBrushMode(isPaintOn ? 'off' : 'paint')
                            }
                            aria-pressed={isPaintOn}
                            title={pick(
                              '선택된 추가 스캔 표면에서 최적조합에 사용할 부위를 브러시로 칠합니다',
                              'Paint the surface region on the extra scan to use for Best-Fit ICP'
                            )}
                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                              isPaintOn
                                ? 'bg-orange-500/25 border-orange-400/75 text-orange-200 font-semibold'
                                : 'bg-[#0c1118] hover:bg-slate-800 border-slate-800 text-slate-300'
                            }`}
                          >
                            <Paintbrush className="w-3 h-3 shrink-0" aria-hidden="true" />
                            {isPaintOn
                              ? pick('칠하기 ON', 'Brush ON')
                              : pick('브러시 칠하기', 'Paint Brush')}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onChangeExtraBrushMode(isEraseOn ? 'off' : 'erase')
                            }
                            aria-pressed={isEraseOn}
                            disabled={paintedCount === 0 && !isEraseOn}
                            title={pick('칠한 브러시 영역을 지웁니다', 'Erase painted brush region')}
                            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              isEraseOn
                                ? 'bg-rose-500/25 border-rose-400/75 text-rose-200 font-semibold'
                                : 'bg-[#0c1118] hover:bg-slate-800 border-slate-800 text-slate-300'
                            }`}
                          >
                            <Eraser className="w-3 h-3 shrink-0" aria-hidden="true" />
                            {pick('지우개', 'Erase')}
                          </button>

                          <button
                            type="button"
                            disabled={paintedCount === 0}
                            onClick={() => onClearExtraBrush(activeSourceKey)}
                            title={pick('칠한 브러시 영역 모두 지우기', 'Clear all painted ROI')}
                            aria-label={pick('브러시 영역 초기화', 'Clear brush ROI')}
                            className="p-1.5 rounded bg-[#0c1118] hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-rose-300 disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>

                        {/* Brush Radius Presets (1mm, 3mm, 6mm) & Fine Slider */}
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                              {pick('브러시 크기', 'Brush Size')}
                            </span>
                            <div className="inline-flex items-center gap-1">
                              {([1, 3, 6] as const).map((sz) => {
                                const active = extraAlign.brushRadiusMm === sz;
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => onChangeExtraBrushRadius(sz)}
                                    aria-pressed={active}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular border transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-orange-500/25 border-orange-400/75 text-orange-200 font-semibold'
                                        : 'bg-[#0c1118] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                                    }`}
                                  >
                                    {sz}mm
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="range"
                              min={1}
                              max={25}
                              step={1}
                              value={extraAlign.brushRadiusMm}
                              onChange={(e) => onChangeExtraBrushRadius(Number(e.target.value))}
                              aria-label={pick('브러시 반경 (mm)', 'Brush radius (mm)')}
                              className="flex-1 min-w-0"
                            />
                            <span className="text-[10px] font-mono-tabular text-slate-300 w-9 text-right shrink-0">
                              {extraAlign.brushRadiusMm}mm
                            </span>
                          </div>
                          <div className="text-[9px] text-slate-500">
                            {pick(
                              '브러시 칠하기 완료 시 칠한 영역으로 최적조합 자동 실행',
                              'Auto-runs Best-Fit ICP on painted region immediately after stroke'
                            )}
                          </div>
                        </div>

                        {/* ICP Best-Fit Execution Buttons: Full Surface ICP & Brush ROI ICP */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg(null);
                              setStatusMsg(null);
                              const ok = onExecuteExtraIcp(false);
                              if (ok) {
                                setStatusMsg(
                                  willMoveLinkedGroup
                                    ? pick(
                                        `링크된 추가 스캔 ${movingCount}개를 전체 표면 ICP로 최적조합했습니다.`,
                                        `Best-Fit ICP completed for ${movingCount} linked scans.`
                                      )
                                    : pick(
                                        `${activeSourceScan.label}을(를) 전체 표면 ICP로 최적조합했습니다.`,
                                        `Full-surface Best-Fit ICP completed for ${activeSourceScan.label}.`
                                      )
                                );
                              } else {
                                setErrorMsg(
                                  pick(
                                    '최적조합(ICP) 대응 표면을 찾지 못했습니다. 3점 정렬이나 Gumball로 먼저 근접 배치해 주세요.',
                                    'No matching target surface found for ICP. Bring meshes closer using 3-Point alignment or Gumball first.'
                                  )
                                );
                              }
                            }}
                            title={pick(
                              '선택된 추가 스캔 전체 표면을 기준으로 최적조합(ICP) 정밀 정합 실행',
                              'Run full-surface Best-Fit ICP registration on the selected extra scan'
                            )}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/55 text-emerald-200 text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                            {pick('전체 최적조합', 'Full Best-Fit')}
                          </button>

                          <button
                            type="button"
                            disabled={!hasBrushRoi}
                            onClick={() => {
                              setErrorMsg(null);
                              setStatusMsg(null);
                              const ok = onExecuteExtraIcp(true);
                              if (ok) {
                                setStatusMsg(
                                  willMoveLinkedGroup
                                    ? pick(
                                        `칠한 브러시 영역 중심으로 링크된 ${movingCount}개 스캔을 ICP 최적조합했습니다.`,
                                        `Brush-ROI ICP completed for ${movingCount} linked scans.`
                                      )
                                    : pick(
                                        `${activeSourceScan.label}의 칠한 브러시 영역 중심으로 ICP 최적조합했습니다.`,
                                        `Brush-ROI ICP completed for ${activeSourceScan.label}.`
                                      )
                                );
                              } else {
                                setErrorMsg(
                                  pick(
                                    '칠한 영역 근처에서 대응 표면을 찾지 못했습니다. 3점 정렬이나 Gumball로 먼저 가깝게 배치한 뒤 실행하세요.',
                                    'No matching surface found near painted region. Pre-align closer with 3-Point or Gumball first.'
                                  )
                                );
                              }
                            }}
                            title={
                              hasBrushRoi
                                ? pick(
                                    '브러시로 칠한 영역을 중심으로 정밀 ICP 최적조합 실행',
                                    'Run Best-Fit ICP focused on the painted brush ROI'
                                  )
                                : pick(
                                    '먼저 브러시로 추가 스캔 표면의 정합할 부위를 칠하세요',
                                    'Paint the desired registration region on the extra scan first'
                                  )
                            }
                            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md border text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              hasBrushRoi
                                ? 'bg-orange-500 hover:bg-orange-400 border-orange-400 text-[#071018]'
                                : 'bg-[#0c1118] border-slate-800 text-slate-500'
                            }`}
                          >
                            <Paintbrush className="w-3 h-3 shrink-0" aria-hidden="true" />
                            {pick('칠한 영역 ICP', 'Brush ROI ICP')}
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {extraAlign.lastRmsErrorMm !== null && (
                    <div
                      className="flex items-center justify-between text-[10px] font-mono-tabular px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                      title={
                        extraAlign.lastIcpIterations !== null &&
                        extraAlign.lastIcpMatchedCount !== null
                          ? pick(
                              `${extraAlign.lastIcpIterations}회 반복 · ${extraAlign.lastIcpMatchedCount.toLocaleString()}개 대응점`,
                              `${extraAlign.lastIcpIterations} iters · ${extraAlign.lastIcpMatchedCount.toLocaleString()} pairs`
                            )
                          : undefined
                      }
                    >
                      <span>
                        {extraAlign.lastMethod === 'icp-brush'
                          ? pick('브러시 영역 ICP 완료', 'Brush ROI ICP Done')
                          : extraAlign.lastMethod === 'icp-full'
                            ? pick('최적조합(ICP) 완료', 'Best-Fit ICP Done')
                            : pick('3점 정합 완료', '3-Point Aligned')}
                      </span>
                      <span>RMS {extraAlign.lastRmsErrorMm.toFixed(2)} mm</span>
                    </div>
                  )}

                  {/* Registration Deviation Colormap Card with Eye ON/OFF Toggle & Scale Range */}
                  {extraAlign.colormapStats && (
                    <div className="p-2 rounded bg-[#0c1118]/95 border border-slate-800 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`w-3 h-3 rounded-xs border border-slate-500/80 shrink-0 ${
                              extraAlign.showColormap ? '' : 'opacity-35'
                            }`}
                            style={{
                              background:
                                'linear-gradient(135deg, #ef4444 0%, #facc15 30%, #10b981 52%, #22d3ee 75%, #1d4ed8 100%)',
                            }}
                          />
                          <span
                            className={`text-[10px] font-semibold truncate ${
                              extraAlign.showColormap
                                ? 'text-slate-100'
                                : 'text-slate-500 line-through'
                            }`}
                          >
                            {pick('정렬 결과 컬러맵', 'Alignment Colormap')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onToggleExtraColormap}
                          aria-pressed={extraAlign.showColormap}
                          aria-label={
                            extraAlign.showColormap
                              ? pick('정렬 결과 컬러맵 숨기기', 'Hide alignment colormap')
                              : pick('정렬 결과 컬러맵 보이기', 'Show alignment colormap')
                          }
                          title={
                            extraAlign.showColormap
                              ? pick('정렬 결과 컬러맵 숨기기', 'Hide alignment colormap')
                              : pick('정렬 결과 컬러맵 보이기', 'Show alignment colormap')
                          }
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors shrink-0 cursor-pointer ${
                            extraAlign.showColormap
                              ? 'bg-sky-500/20 border-sky-400/60 text-sky-300 hover:bg-sky-500/30'
                              : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {extraAlign.showColormap ? (
                            <>
                              <Eye className="w-3 h-3 shrink-0" aria-hidden="true" />
                              ON
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3 shrink-0" aria-hidden="true" />
                              OFF
                            </>
                          )}
                        </button>
                      </div>

                      {/* Horizontal Deviation Gradient Bar */}
                      <div className="flex flex-col gap-0.5">
                        <div
                          className={`h-2 w-full rounded-xs ${
                            extraAlign.showColormap ? '' : 'opacity-35'
                          }`}
                          style={{
                            background:
                              'linear-gradient(to right, #1d4ed8 0%, #3b82f6 18%, #22d3ee 34%, #10b981 50%, #facc15 66%, #f97316 82%, #ef4444 100%)',
                          }}
                        />
                        <div className="flex items-center justify-between text-[9px] font-mono-tabular text-slate-400">
                          <span className="text-blue-400">
                            -{extraAlign.colormapRangeMm.toFixed(1)}mm
                          </span>
                          <span className="text-emerald-400">0.00</span>
                          <span className="text-red-400">
                            +{extraAlign.colormapRangeMm.toFixed(1)}mm
                          </span>
                        </div>
                      </div>

                      {/* Range Preset Selector */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9px] text-slate-500 whitespace-nowrap shrink-0">
                          {pick('허용 범위', 'Range')}
                        </span>
                        <div className="inline-flex items-center gap-0.5">
                          {[0.5, 1.0, 2.0, 5.0].map((rng) => {
                            const active = Math.abs(extraAlign.colormapRangeMm - rng) < 0.05;
                            return (
                              <button
                                key={rng}
                                type="button"
                                onClick={() => onChangeExtraColormapRange(rng)}
                                aria-pressed={active}
                                className={`px-1.5 py-0.5 rounded text-[9px] font-mono-tabular border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-sky-500/20 border-sky-400/60 text-sky-200 font-semibold'
                                    : 'bg-[#090e15] border-slate-800 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                ±{rng.toFixed(1)}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Compact Deviation Metrics */}
                      <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 text-[9px] font-mono-tabular text-slate-400">
                        <span>
                          {pick('표면 RMS', 'Surface RMS')}{' '}
                          <strong className="text-emerald-300 font-semibold">
                            {extraAlign.colormapStats.rmsMm.toFixed(2)}mm
                          </strong>
                        </span>
                        <span>
                          ±0.25mm{' '}
                          <strong className="text-sky-300 font-semibold">
                            {extraAlign.colormapStats.withinTolPct.toFixed(0)}%
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </section>

        <div className="h-px bg-slate-800/90" />

        {/* MENU 3: ARTICULATOR FILE IMPORT & PERMANENT PRESET REPLACEMENT */}
        <section aria-labelledby="sidebar-articulator-import-heading" className="flex flex-col gap-3">
          <div>
            <h2
              id="sidebar-articulator-import-heading"
              className="text-xs font-semibold text-slate-100"
            >
              {pick('3. 교합기 파일 Import', '3. Articulator STL Import')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {pick(
                '새 교합기 STL 불러오기 → 기본 교합기 교체 및 영구 저장',
                'Load new articulator STL to replace & save default preset'
              )}
            </p>
          </div>

          <input
            ref={articInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              void handleFile('artic', e.target.files?.[0], onImportArticulatorStl);
              e.target.value = '';
            }}
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept=".stl"
            className="hidden"
            onChange={(e) => {
              const targetId = replaceTargetIdRef.current;
              const file = e.target.files?.[0];
              if (targetId && file) {
                void handleFile(`replace-${targetId}`, file, (f) =>
                  onReplacePresetStl(targetId, f)
                );
              }
              e.target.value = '';
            }}
          />

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={busySlot !== null}
              onClick={() => articInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              {busySlot === 'artic'
                ? pick('교합기 로딩 중...', 'Loading Articulator...')
                : pick('새 교합기 STL 불러오기', 'Import New Articulator STL')}
            </button>

            <button
              type="button"
              onClick={onExportArticulatorStl}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {pick('선택된 교합기 STL 내보내기', 'Export Selected Articulator STL')}
            </button>
          </div>

          {/* Loaded New Articulator STL Staging Box -> Replace Default Preset & Permanently Save */}
          {hasCustomArticulator && (
            <div className="p-3 rounded-md bg-[#0c121a] border border-sky-500/45 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateVisibility({
                        showArticulator: !visibility.showArticulator,
                        articulatorOpacity:
                          !visibility.showArticulator && visibility.articulatorOpacity <= 0.05
                            ? 1
                            : visibility.articulatorOpacity,
                      })
                    }
                    aria-pressed={visibility.showArticulator}
                    aria-label={
                      visibility.showArticulator
                        ? pick('불러온 새 교합기 STL 숨기기', 'Hide imported articulator STL')
                        : pick('불러온 새 교합기 STL 보이기', 'Show imported articulator STL')
                    }
                    title={
                      visibility.showArticulator
                        ? pick('교합기 숨기기', 'Hide Articulator')
                        : pick('교합기 보이기', 'Show Articulator')
                    }
                    className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                      visibility.showArticulator
                        ? 'text-sky-400 hover:bg-slate-800'
                        : 'text-slate-600 hover:text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {visibility.showArticulator ? (
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <span className="text-[11px] font-semibold text-sky-300 truncate">
                    {pick('불러온 새 교합기 STL', 'New Imported Articulator STL')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onToggleCustomRotateZUp}
                  className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-sky-300 transition-colors cursor-pointer shrink-0"
                  title={pick('미리보기 좌표축 90° 회전', 'Rotate preview axis 90°')}
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  {customArticulatorRotateZUp
                    ? pick('Y-Up 전환', 'Switch Y-Up')
                    : pick('Z-Up 보정', 'Fix Z-Up')}
                </button>
              </div>

              <div
                className="text-[11px] font-mono-tabular text-slate-200 truncate"
                title={modelInfo.customArticulatorName ?? ''}
              >
                {modelInfo.customArticulatorName}
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="commit-preset-select"
                  className="text-[10px] text-slate-400"
                >
                  {pick('교체할 기본 교합기 선택', 'Select Default Preset to Replace')}
                </label>
                <select
                  id="commit-preset-select"
                  value={commitTargetId}
                  onChange={(e) => setCommitTargetId(e.target.value as ArticulatorPresetId)}
                  className="w-full px-2 py-1.5 rounded bg-[#131b26] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
                >
                  {ARTICULATOR_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.manufacturer})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="custom-preset-name"
                  className="text-[10px] text-slate-400"
                >
                  {pick(
                    '표시 이름 (비워두면 기존 이름 유지)',
                    'Display Name (leave blank to keep existing)'
                  )}
                </label>
                <input
                  id="custom-preset-name"
                  type="text"
                  maxLength={60}
                  value={customDisplayName}
                  onChange={(e) => setCustomDisplayName(e.target.value)}
                  placeholder={pick(
                    '예: PROTARevo 7 (실측 STL)',
                    'e.g., PROTARevo 7 (Scanned STL)'
                  )}
                  className="w-full px-2 py-1.5 rounded bg-[#131b26] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400"
                />
              </div>

              <button
                type="button"
                disabled={busySlot !== null}
                onClick={() => void handleCommitCustom()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-sky-500 hover:bg-sky-400 text-[#071018] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {busySlot === 'commit-custom'
                  ? pick('영구 저장 중...', 'Saving...')
                  : pick('기본 교합기 교체 및 영구 저장', 'Replace Default & Save')}
              </button>
            </div>
          )}

          {/* Built-in Pre-configured Articulator STL Presets with Direct 1-Click STL Replacement */}
          <div className="flex flex-col gap-1.5 pt-1">
            <span className="text-[11px] font-medium text-slate-400">
              {pick('기본 셋팅 교합기 STL 목록', 'Default Articulator STL Presets')}
            </span>
            <div className="flex flex-col gap-1.5">
              {ARTICULATOR_PRESETS.map((p) => {
                const active = selectedPresetId === p.id;
                const override = presetOverrides[p.id];
                const isReplacing = busySlot === `replace-${p.id}`;
                const shownName = override?.displayName || p.name;

                return (
                  <div
                    key={p.id}
                    className={`rounded px-2.5 py-2 transition-colors border ${
                      active
                        ? 'bg-sky-500/12 border-sky-500/45'
                        : 'bg-[#0c1118]/60 border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectPreset(p.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div
                          className={`text-xs font-semibold truncate ${
                            active ? 'text-sky-300' : 'text-slate-200'
                          }`}
                        >
                          {shownName}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate mt-0.5">
                          {p.manufacturer} · {p.bonwillMm}mm
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {active && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateVisibility({
                                showArticulator: !visibility.showArticulator,
                                articulatorOpacity:
                                  !visibility.showArticulator &&
                                  visibility.articulatorOpacity <= 0.05
                                    ? 1
                                    : visibility.articulatorOpacity,
                              })
                            }
                            aria-pressed={visibility.showArticulator}
                            aria-label={
                              visibility.showArticulator
                                ? pick(`${shownName} 교합기 숨기기`, `Hide ${shownName}`)
                                : pick(`${shownName} 교합기 보이기`, `Show ${shownName}`)
                            }
                            title={
                              visibility.showArticulator
                                ? pick('교합기 숨기기', 'Hide Articulator')
                                : pick('교합기 보이기', 'Show Articulator')
                            }
                            className={`p-1 rounded transition-colors cursor-pointer ${
                              visibility.showArticulator
                                ? 'text-sky-400 hover:bg-slate-800'
                                : 'text-slate-600 hover:text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {visibility.showArticulator ? (
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busySlot !== null}
                          onClick={() => {
                            replaceTargetIdRef.current = p.id;
                            replaceInputRef.current?.click();
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          title={pick(
                            `${p.name} 교합기를 새 STL로 교체하고 영구 저장`,
                            `Replace ${p.name} with a new STL and save permanently`
                          )}
                        >
                          {isReplacing
                            ? pick('저장 중...', 'Saving...')
                            : pick('STL 교체', 'Replace STL')}
                        </button>
                      </div>
                    </div>

                    {override && (
                      <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex flex-col gap-1.5">
                        <div
                          className="text-[10px] font-mono-tabular text-emerald-400 truncate"
                          title={override.filename}
                        >
                          {pick('영구 저장됨', 'Saved')} · {override.filename}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onTogglePresetRotateZUp(p.id)}
                            className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-sky-300 transition-colors cursor-pointer"
                            title={pick(
                              'STL 좌표축(Z-Up / Y-Up) 90° 회전 보정',
                              'Rotate STL axis 90° (Z-Up / Y-Up)'
                            )}
                          >
                            <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            {override.rotateZUp
                              ? pick('Y-Up 전환', 'Switch Y-Up')
                              : pick('Z-Up 보정', 'Fix Z-Up')}
                          </button>
                          <span className="text-slate-700" aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => onResetPresetStl(p.id)}
                            className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                            title={pick(
                              '영구 저장된 STL 삭제 후 내장 기본 형상으로 복원',
                              'Delete saved STL and restore built-in geometry'
                            )}
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            {pick('기본 복원', 'Restore Default')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Permanent Bonwill Guide Reference Calibration Card for Selected Articulator */}
          <div className="p-2.5 rounded-md bg-[#0c121a] border border-slate-800/90 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Lock className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-semibold text-slate-200 truncate">
                  {pick('Bonwill 기준 좌표 고정', 'Bonwill Reference Lock')}
                </span>
              </div>
              {isBonwillLocked && (
                <span className="text-[10px] font-medium text-emerald-400 whitespace-nowrap shrink-0">
                  {pick('영구 고정됨', 'Locked')}
                </span>
              )}
            </div>

            <div className="text-[10px] text-slate-400 leading-snug">
              {lang === 'en' ? (
                <>
                  Lock to <span className="text-slate-200 font-medium">{activePresetName}</span>{' '}
                  coordinate system for automatic placement on new model import
                </>
              ) : (
                <>
                  <span className="text-slate-200 font-medium">{activePresetName}</span> 좌표계에
                  고정하여 새 모델 Import 시 기준 위치로 자동 불러오기
                </>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { axis: 'x', label: 'X', color: 'text-red-400' },
                  { axis: 'y', label: 'Y', color: 'text-emerald-400' },
                  { axis: 'z', label: 'Z', color: 'text-sky-400' },
                ] as const
              ).map(({ axis, label, color }) => (
                <label
                  key={axis}
                  className="flex flex-col gap-0.5 text-[10px]"
                >
                  <span className={`font-mono-tabular font-semibold ${color}`}>
                    {label} (mm)
                  </span>
                  <input
                    type="number"
                    step={0.5}
                    value={Number(liveBonwillOffset[axis].toFixed(1))}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v)) onChangeBonwillAxis(axis, v);
                    }}
                    className="w-full px-1.5 py-1 rounded bg-[#131b26] border border-slate-700 font-mono-tabular text-[11px] text-slate-100 text-right focus:outline-none focus:border-sky-400"
                  />
                </label>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busySlot !== null}
                onClick={async () => {
                  setBusySlot('bonwill-lock');
                  setErrorMsg(null);
                  setStatusMsg(null);
                  try {
                    const source = await onLockBonwillOffset();
                    setStatusMsg(
                      source === 'server'
                        ? pick(
                            `${activePresetName} 교합기에 Bonwill 기준 좌표가 영구 고정되었습니다.`,
                            `Bonwill reference coordinates locked permanently for ${activePresetName}.`
                          )
                        : pick(
                            `${activePresetName} 교합기의 Bonwill 기준 좌표가 저장되었습니다.`,
                            `Bonwill reference coordinates saved for ${activePresetName}.`
                          )
                    );
                  } catch {
                    setErrorMsg(
                      pick(
                        'Bonwill 기준 좌표 고정에 실패했습니다.',
                        'Failed to lock Bonwill reference coordinates.'
                      )
                    );
                  } finally {
                    setBusySlot(null);
                  }
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-[#071018] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                {busySlot === 'bonwill-lock'
                  ? pick('고정 중...', 'Locking...')
                  : pick('현재 Bonwill 좌표 영구 고정', 'Lock Current Bonwill Coords')}
              </button>

              {isBonwillLocked && (
                <button
                  type="button"
                  disabled={busySlot !== null}
                  onClick={async () => {
                    setBusySlot('bonwill-reset');
                    setErrorMsg(null);
                    setStatusMsg(null);
                    try {
                      await onResetBonwillOffset();
                      setStatusMsg(
                        pick(
                          `${activePresetName}의 Bonwill 기준 좌표를 기본값으로 복원했습니다.`,
                          `Restored default Bonwill reference coordinates for ${activePresetName}.`
                        )
                      );
                    } finally {
                      setBusySlot(null);
                    }
                  }}
                  title={pick(
                    '고정된 Bonwill 기준 좌표를 기본값으로 복원',
                    'Restore locked Bonwill reference coordinates to default'
                  )}
                  className="inline-flex items-center justify-center p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
                  aria-label={pick(
                    'Bonwill 기준 좌표 기본값 복원',
                    'Restore default Bonwill coordinates'
                  )}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </section>

        <div className="h-px bg-slate-800/90" />

        {/* MENU 4: 3D VIEWPORT OBJECT VISIBILITY (EYE-ICON TOGGLES) */}
        <section aria-labelledby="sidebar-visibility-heading" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="sidebar-visibility-heading"
                className="text-xs font-semibold text-slate-100"
              >
                {pick('4. 3D 뷰포트 표시 (On/Off)', '4. 3D Viewport Visibility')}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {pick(
                  '로딩·생성된 STL 오브젝트 표시 전환',
                  'Toggle visibility of loaded & generated STL objects'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateVisibility({
                  showUpper: true,
                  showLower: true,
                  upperOpacity: Math.max(visibility.upperOpacity, 0.9),
                  lowerOpacity: Math.max(visibility.lowerOpacity, 0.9),
                  showArticulator: true,
                  articulatorOpacity: Math.max(visibility.articulatorOpacity, 0.9),
                  showFacialScan: true,
                  facialScanOpacity: Math.max(visibility.facialScanOpacity, 0.45),
                  showCtScan: true,
                  ctScanOpacity: Math.max(visibility.ctScanOpacity, 0.5),
                  showExtraUpper: true,
                  extraUpperOpacity: Math.max(visibility.extraUpperOpacity, 0.85),
                  showExtraLower: true,
                  extraLowerOpacity: Math.max(visibility.extraLowerOpacity, 0.85),
                  showBonwillGuide: true,
                  showLandmarks: true,
                  showHotspots: true,
                  showCentricContacts: true,
                  centricContactOpacity: Math.max(visibility.centricContactOpacity, 1),
                  showLeftLaterotrusionContacts: true,
                  leftLaterotrusionContactOpacity: Math.max(
                    visibility.leftLaterotrusionContactOpacity,
                    1
                  ),
                  showRightLaterotrusionContacts: true,
                  rightLaterotrusionContactOpacity: Math.max(
                    visibility.rightLaterotrusionContactOpacity,
                    1
                  ),
                  showProtrusionContacts: true,
                  protrusionContactOpacity: Math.max(
                    visibility.protrusionContactOpacity,
                    1
                  ),
                })
              }
              className="text-[10px] font-medium text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {pick('전체 켜기', 'Show All')}
            </button>
          </div>

          <div className="flex flex-col gap-1">
            {[
              {
                id: 'upper',
                label: pick('상악 치아 STL', 'Upper Arch STL'),
                meta: modelInfo.upperName,
                shortcutKey: 'U',
                on: visibility.showUpper,
                disabled: false,
                toggle: () => onUpdateVisibility({ showUpper: !visibility.showUpper }),
              },
              {
                id: 'lower',
                label: pick('하악 치아 STL', 'Lower Arch STL'),
                meta: modelInfo.lowerName,
                shortcutKey: 'L',
                on: visibility.showLower,
                disabled: false,
                toggle: () => onUpdateVisibility({ showLower: !visibility.showLower }),
              },
              ...(modelInfo.facialScanName
                ? [
                    {
                      id: 'facial-scan',
                      label: getExtraScanLabel('facial', lang, 'full'),
                      meta: modelInfo.facialScanName,
                      on: visibility.showFacialScan,
                      disabled: false,
                      toggle: () =>
                        onUpdateVisibility({ showFacialScan: !visibility.showFacialScan }),
                    },
                  ]
                : []),
              ...(modelInfo.ctScanName
                ? [
                    {
                      id: 'ct-scan',
                      label: getExtraScanLabel('ct', lang, 'full'),
                      meta: modelInfo.ctScanName,
                      on: visibility.showCtScan,
                      disabled: false,
                      toggle: () => onUpdateVisibility({ showCtScan: !visibility.showCtScan }),
                    },
                  ]
                : []),
              ...(modelInfo.extraUpperScanName
                ? [
                    {
                      id: 'extra-upper-scan',
                      label: getExtraScanLabel('extraUpper', lang, 'full'),
                      meta: modelInfo.extraUpperScanName,
                      on: visibility.showExtraUpper,
                      disabled: false,
                      toggle: () =>
                        onUpdateVisibility({ showExtraUpper: !visibility.showExtraUpper }),
                    },
                  ]
                : []),
              ...(modelInfo.extraLowerScanName
                ? [
                    {
                      id: 'extra-lower-scan',
                      label: getExtraScanLabel('extraLower', lang, 'full'),
                      meta: modelInfo.extraLowerScanName,
                      on: visibility.showExtraLower,
                      disabled: false,
                      toggle: () =>
                        onUpdateVisibility({ showExtraLower: !visibility.showExtraLower }),
                    },
                  ]
                : []),
              {
                id: 'articulator',
                label: pick('교합기 STL', 'Articulator STL'),
                meta: modelInfo.customArticulatorName || activePresetName,
                shortcutKey: 'A',
                on: visibility.showArticulator,
                disabled: false,
                toggle: () =>
                  onUpdateVisibility({
                    showArticulator: !visibility.showArticulator,
                    articulatorOpacity:
                      !visibility.showArticulator && visibility.articulatorOpacity <= 0.05
                        ? 1
                        : visibility.articulatorOpacity,
                  }),
              },
              {
                id: 'bonwill',
                label: pick('생성된 Bonwill 가이드', 'Bonwill Guide'),
                meta: pick('교합평면·삼각형 기준선', 'Occlusal plane & triangle guide'),
                on: visibility.showBonwillGuide,
                disabled: false,
                toggle: () =>
                  onUpdateVisibility({ showBonwillGuide: !visibility.showBonwillGuide }),
              },
              {
                id: 'landmarks',
                label: pick('정렬 기준점 핀', 'Alignment Landmarks'),
                meta: alignArch === 'lower' ? '#46 · #36 · #41 · #31' : '#16 · #26 · #11 · #21',
                on: visibility.showLandmarks,
                disabled: false,
                toggle: () => onUpdateVisibility({ showLandmarks: !visibility.showLandmarks }),
              },
              {
                id: 'hotspots',
                label: pick('교합 간섭 마커', 'Interference Pins'),
                meta:
                  occlusionMode === 'off'
                    ? pick('간섭 분석 꺼짐', 'Analysis off')
                    : pick('조기접촉 3D 핀', 'Premature contact 3D pins'),
                shortcutKey: 'I',
                on: visibility.showHotspots && occlusionMode !== 'off',
                disabled: occlusionMode === 'off',
                toggle: () => onUpdateVisibility({ showHotspots: !visibility.showHotspots }),
              },
            ].map((row) => (
              <button
                key={row.id}
                type="button"
                disabled={row.disabled}
                onClick={row.toggle}
                aria-pressed={row.on}
                aria-label={`${row.label} ${row.on ? pick('숨기기', 'Hide') : pick('보이기', 'Show')}`}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  row.on
                    ? 'bg-[#0c1118]/80 hover:bg-slate-800/70 border border-slate-800/80'
                    : 'bg-[#0a0f15]/50 hover:bg-slate-800/40 border border-slate-800/40'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div
                      className={`text-[11px] leading-tight truncate ${
                        row.on ? 'text-slate-200 font-medium' : 'text-slate-500 line-through'
                      }`}
                    >
                      {row.label}
                    </div>
                    {'shortcutKey' in row && row.shortcutKey && (
                      <kbd
                        title={pick(
                          `단축키 ${row.shortcutKey} (표시 켜기/끄기)`,
                          `Shortcut ${row.shortcutKey} (Toggle visibility)`
                        )}
                        className="px-1 py-px rounded border border-slate-700/80 bg-[#0b1016] text-[9px] font-mono-tabular leading-none text-slate-400 shrink-0"
                      >
                        {row.shortcutKey}
                      </kbd>
                    )}
                  </div>
                  <div
                    className="text-[10px] font-mono-tabular text-slate-500 truncate mt-0.5"
                    title={row.meta}
                  >
                    {row.meta}
                  </div>
                </div>
                <span
                  className={`p-1 rounded shrink-0 transition-colors ${
                    row.on
                      ? 'text-sky-400 bg-sky-500/12'
                      : 'text-slate-600 bg-slate-800/60'
                  }`}
                >
                  {row.on ? (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </span>
              </button>
            ))}
          </div>

          {/* Individual Occlusal Contact Marker Controls with Opacity Sliders */}
          <div className="mt-1 pt-2 border-t border-slate-800/80 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-semibold text-slate-300">
                  {pick('교합 접촉 마커 (개별 표시·투명도)', 'Contact Markers (Visibility & Opacity)')}
                </span>
                <kbd
                  title={pick(
                    '단축키 C (교합접촉 마크 전체 켜기/끄기)',
                    'Shortcut C (Toggle all contact marks)'
                  )}
                  className="px-1 py-px rounded border border-slate-700/80 bg-[#0b1016] text-[9px] font-mono-tabular leading-none text-slate-400 shrink-0"
                >
                  C
                </kbd>
              </div>
            </div>
            {[
              {
                id: 'contact-centric',
                label: pick('중심위접촉 (Centric)', 'Centric Contact'),
                meta:
                  occlusionMode === 'off'
                    ? pick('간섭 분석 꺼짐', 'Analysis off')
                    : pick('ICP 정적 교합 접촉', 'ICP static occlusal contact'),
                swatchBg: occlusionMode === 'articulating-paper' ? '#2563eb' : '#ef4444',
                swatchBorder:
                  occlusionMode === 'articulating-paper'
                    ? 'border-blue-400/70'
                    : 'border-red-400/70',
                on: visibility.showCentricContacts && occlusionMode !== 'off',
                disabled: occlusionMode === 'off',
                opacity: visibility.centricContactOpacity,
                toggle: () =>
                  onUpdateVisibility({
                    showCentricContacts: !visibility.showCentricContacts,
                  }),
                setOpacity: (val: number) =>
                  onUpdateVisibility({ centricContactOpacity: val }),
              },
              {
                id: 'contact-laterotrusion-left',
                label: pick('측방운동 접촉 (좌측방)', 'Lateral Contact (Left)'),
                meta:
                  occlusionMode === 'off'
                    ? pick('간섭 분석 꺼짐', 'Analysis off')
                    : pick('좌측방 운동로 (#290778)', 'Left lateral path (#290778)'),
                swatchBg: '#290778',
                swatchBorder: 'border-violet-400/70',
                on: visibility.showLeftLaterotrusionContacts && occlusionMode !== 'off',
                disabled: occlusionMode === 'off',
                opacity: visibility.leftLaterotrusionContactOpacity,
                toggle: () =>
                  onUpdateVisibility({
                    showLeftLaterotrusionContacts: !visibility.showLeftLaterotrusionContacts,
                  }),
                setOpacity: (val: number) =>
                  onUpdateVisibility({ leftLaterotrusionContactOpacity: val }),
              },
              {
                id: 'contact-laterotrusion-right',
                label: pick('측방운동 접촉 (우측방)', 'Lateral Contact (Right)'),
                meta:
                  occlusionMode === 'off'
                    ? pick('간섭 분석 꺼짐', 'Analysis off')
                    : pick('우측방 운동로 (진한 노란색)', 'Right lateral path (Dark Yellow)'),
                swatchBg: '#c48f00',
                swatchBorder: 'border-yellow-400/75',
                on: visibility.showRightLaterotrusionContacts && occlusionMode !== 'off',
                disabled: occlusionMode === 'off',
                opacity: visibility.rightLaterotrusionContactOpacity,
                toggle: () =>
                  onUpdateVisibility({
                    showRightLaterotrusionContacts: !visibility.showRightLaterotrusionContacts,
                  }),
                setOpacity: (val: number) =>
                  onUpdateVisibility({ rightLaterotrusionContactOpacity: val }),
              },
              {
                id: 'contact-protrusion',
                label: pick('전방운동 접촉', 'Protrusive Contact'),
                meta:
                  occlusionMode === 'off'
                    ? pick('간섭 분석 꺼짐', 'Analysis off')
                    : pick('전방 운동로 (진한 녹색)', 'Protrusive path (Dark Green)'),
                swatchBg: '#0b5d2a',
                swatchBorder: 'border-emerald-400/70',
                on: visibility.showProtrusionContacts && occlusionMode !== 'off',
                disabled: occlusionMode === 'off',
                opacity: visibility.protrusionContactOpacity,
                toggle: () =>
                  onUpdateVisibility({
                    showProtrusionContacts: !visibility.showProtrusionContacts,
                  }),
                setOpacity: (val: number) =>
                  onUpdateVisibility({ protrusionContactOpacity: val }),
              },
            ].map((row) => (
              <div
                key={row.id}
                className={`rounded px-2 py-1.5 border transition-colors ${
                  row.disabled
                    ? 'opacity-45 bg-[#0a0f15]/50 border-slate-800/40'
                    : row.on
                      ? 'bg-[#0c1118]/80 border-slate-800/80'
                      : 'bg-[#0a0f15]/50 border-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={row.disabled}
                    onClick={row.toggle}
                    aria-pressed={row.on}
                    aria-label={`${row.label} ${row.on ? pick('숨기기', 'Hide') : pick('보이기', 'Show')}`}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${row.swatchBorder} ${
                        row.on ? '' : 'opacity-35'
                      }`}
                      style={{ backgroundColor: row.swatchBg }}
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[11px] leading-tight truncate ${
                          row.on ? 'text-slate-200 font-medium' : 'text-slate-500 line-through'
                        }`}
                      >
                        {row.label}
                      </div>
                      <div
                        className="text-[10px] font-mono-tabular text-slate-500 truncate mt-0.5"
                        title={row.meta}
                      >
                        {row.meta}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={row.disabled}
                    onClick={row.toggle}
                    aria-pressed={row.on}
                    aria-label={`${row.label} ${row.on ? pick('숨기기', 'Hide') : pick('보이기', 'Show')}`}
                    className={`p-1 rounded shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      row.on
                        ? 'text-sky-400 bg-sky-500/12 hover:bg-sky-500/20'
                        : 'text-slate-600 bg-slate-800/60 hover:text-slate-300'
                    }`}
                  >
                    {row.on ? (
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {row.on && !row.disabled && (
                  <div className="flex items-center gap-1.5 pt-1.5 mt-1 border-t border-slate-800/60">
                    <span className="text-[10px] text-slate-500 whitespace-nowrap shrink-0">
                      {pick('투명도', 'Opacity')}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={row.opacity}
                      onChange={(e) => row.setOpacity(Number(e.target.value))}
                      aria-label={pick(`${row.label} 투명도`, `${row.label} opacity`)}
                      className="flex-1 min-w-0"
                    />
                    <span className="text-[10px] font-mono-tabular text-slate-400 w-7 text-right shrink-0">
                      {Math.round(row.opacity * 100)}%
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <div className="h-px bg-slate-800/90" />

        {/* MENU 5: STL & ZIP BATCH EXPORT */}
        <section aria-labelledby="sidebar-export-heading" className="flex flex-col gap-3 pb-6">
          <div>
            <h2
              id="sidebar-export-heading"
              className="text-xs font-semibold text-slate-100"
            >
              {pick('5. STL / ZIP 내보내기 (Export)', '5. STL / ZIP Batch Export')}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {pick(
                '현재 정렬 좌표계 기준 개별 STL 또는 전체 ZIP 다운로드',
                'Export individual STLs or batch ZIP in aligned coordinates'
              )}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                {
                  key: 'upper' as ExportItemKey,
                  label: pick('상악 모델', 'Upper Arch'),
                  available: true,
                },
                {
                  key: 'lower' as ExportItemKey,
                  label: pick('하악 모델', 'Lower Arch'),
                  available: true,
                },
                {
                  key: 'articulator' as ExportItemKey,
                  label: pick('교합기', 'Articulator'),
                  available: true,
                },
                {
                  key: 'facial' as ExportItemKey,
                  label: getExtraScanLabel('facial', lang, 'short'),
                  available: Boolean(modelInfo.facialScanName),
                },
                {
                  key: 'ct' as ExportItemKey,
                  label: 'CT STL',
                  available: Boolean(modelInfo.ctScanName),
                },
                {
                  key: 'extraUpper' as ExportItemKey,
                  label: getExtraScanLabel('extraUpper', lang, 'short'),
                  available: Boolean(modelInfo.extraUpperScanName),
                },
                {
                  key: 'extraLower' as ExportItemKey,
                  label: getExtraScanLabel('extraLower', lang, 'short'),
                  available: Boolean(modelInfo.extraLowerScanName),
                },
                {
                  key: 'bonwill' as ExportItemKey,
                  label: pick('Bonwill 가이드', 'Bonwill Guide'),
                  available: true,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                disabled={!item.available || busySlot !== null}
                onClick={() => {
                  setErrorMsg(null);
                  const ok = onExportSingleStl(item.key);
                  if (ok) {
                    setStatusMsg(
                      pick(
                        `${item.label} STL 파일을 내보냈습니다.`,
                        `Exported ${item.label} STL file.`
                      )
                    );
                  } else {
                    setErrorMsg(
                      pick(
                        `${item.label} 파일을 내보낼 수 없습니다.`,
                        `Unable to export ${item.label} file.`
                      )
                    );
                  }
                }}
                title={
                  item.available
                    ? pick(
                        `${item.label}을(를) .stl 파일로 내보내기`,
                        `Export ${item.label} as .stl`
                      )
                    : pick(
                        `${item.label} 파일을 먼저 Import하세요`,
                        `Import ${item.label} file first`
                      )
                }
                className={`inline-flex items-center justify-between gap-1 px-2.5 py-2 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  item.available
                    ? 'bg-[#0c1118]/90 hover:bg-slate-800 border-slate-800 hover:border-slate-600 text-slate-200 cursor-pointer'
                    : 'bg-[#0a0f15]/50 border-slate-800/40 text-slate-600 cursor-not-allowed'
                }`}
              >
                <span className="truncate">{item.label}</span>
                <Download
                  className={`w-3 h-3 shrink-0 ${
                    item.available ? 'text-sky-400' : 'text-slate-700'
                  }`}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={busySlot !== null}
            onClick={async () => {
              setErrorMsg(null);
              setStatusMsg(null);
              setBusySlot('export-zip');
              try {
                const count = await onExportAllZip();
                if (count > 0) {
                  setStatusMsg(
                    pick(
                      `총 ${count}개 STL 파일을 ZIP으로 일괄 내보냈습니다.`,
                      `Exported ${count} STL files as a batch ZIP archive.`
                    )
                  );
                } else {
                  setErrorMsg(
                    pick('내보낼 STL 파일이 없습니다.', 'No STL files available to export.')
                  );
                }
              } catch (err) {
                setErrorMsg(
                  err instanceof Error
                    ? pick(`ZIP 내보내기 오류: ${err.message}`, `ZIP export error: ${err.message}`)
                    : pick('ZIP 파일을 생성하지 못했습니다.', 'Failed to create ZIP archive.')
                );
              } finally {
                setBusySlot(null);
              }
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-sky-500 hover:bg-sky-400 text-[#071018] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {busySlot === 'export-zip'
              ? pick('ZIP 파일 생성 중...', 'Building ZIP Archive...')
              : pick(
                  `전체 파일 ZIP 일괄 내보내기 (${exportableCount}개 STL)`,
                  `Export All as ZIP (${exportableCount} STLs)`
                )}
          </button>
        </section>
      </div>
    </aside>
  );
};

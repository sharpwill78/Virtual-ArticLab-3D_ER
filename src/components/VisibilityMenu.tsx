import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import type {
  AlignArch,
  ArchColorState,
  ArticulatorPresetConfig,
  ExtraAlignState,
  ExtraScanKey,
  LoadedModelInfo,
  OcclusionColorMode,
  VisibilityState,
} from '../types/dental';
import { getExtraScanLabel, useLanguage } from '../i18n/LanguageContext';

interface VisibilityMenuProps {
  visibility: VisibilityState;
  archColors: ArchColorState;
  extraScanColors: Record<ExtraScanKey, string>;
  extraAlign: ExtraAlignState;
  preset: ArticulatorPresetConfig;
  modelInfo: LoadedModelInfo;
  isMounted: boolean;
  alignArch: AlignArch;
  occlusionMode: OcclusionColorMode;
  onUpdateVisibility: (patch: Partial<VisibilityState>) => void;
  onChangeArchColors: (patch: Partial<ArchColorState>) => void;
  onChangeExtraScanColor: (key: ExtraScanKey, hex: string) => void;
  onToggleExtraColormap: () => void;
}

interface LayerItem {
  id: string;
  label: string;
  sublabel: string;
  shortcutKey?: string;
  visible: boolean;
  disabled?: boolean;
  colorHex?: string;
  onChangeColor?: (hex: string) => void;
  swatchBg?: string;
  swatchBorderClass?: string;
  opacity?: number;
  minOpacity?: number;
  onChangeOpacity?: (val: number) => void;
  onToggle: () => void;
}

export const VisibilityMenu: React.FC<VisibilityMenuProps> = ({
  visibility,
  archColors,
  extraScanColors,
  extraAlign,
  preset,
  modelInfo,
  alignArch,
  occlusionMode,
  onUpdateVisibility,
  onChangeArchColors,
  onChangeExtraScanColor,
  onToggleExtraColormap,
}) => {
  const { lang, pick } = useLanguage();
  const [expanded, setExpanded] = useState(true);
  const hasAnyExtraScan = Boolean(
    modelInfo.facialScanName ||
      modelInfo.ctScanName ||
      modelInfo.extraUpperScanName ||
      modelInfo.extraLowerScanName
  );
  const hasExtraColormap = extraAlign.colormapStats !== null;

  const objectLayers: LayerItem[] = [
    {
      id: 'upper',
      label: pick('상악 치아 STL', 'Upper Arch STL'),
      sublabel: modelInfo.upperName,
      shortcutKey: 'U',
      visible: visibility.showUpper,
      colorHex: archColors.upper,
      onChangeColor: (hex) => onChangeArchColors({ upper: hex }),
      opacity: visibility.upperOpacity,
      minOpacity: 0.1,
      onChangeOpacity: (val) =>
        onUpdateVisibility({
          showUpper: val > 0.02,
          upperOpacity: val,
        }),
      onToggle: () => onUpdateVisibility({ showUpper: !visibility.showUpper }),
    },
    {
      id: 'lower',
      label: pick('하악 치아 STL', 'Lower Arch STL'),
      sublabel: modelInfo.lowerName,
      shortcutKey: 'L',
      visible: visibility.showLower,
      colorHex: archColors.lower,
      onChangeColor: (hex) => onChangeArchColors({ lower: hex }),
      opacity: visibility.lowerOpacity,
      minOpacity: 0.1,
      onChangeOpacity: (val) =>
        onUpdateVisibility({
          showLower: val > 0.02,
          lowerOpacity: val,
        }),
      onToggle: () => onUpdateVisibility({ showLower: !visibility.showLower }),
    },
    {
      id: 'articulator',
      label: pick('교합기 STL', 'Articulator STL'),
      sublabel: modelInfo.customArticulatorName || preset.name,
      shortcutKey: 'A',
      visible: visibility.showArticulator,
      opacity: visibility.articulatorOpacity,
      minOpacity: 0.1,
      onChangeOpacity: (val) =>
        onUpdateVisibility({
          showArticulator: val > 0.02,
          articulatorOpacity: val,
        }),
      onToggle: () =>
        onUpdateVisibility({
          showArticulator: !visibility.showArticulator,
          articulatorOpacity:
            !visibility.showArticulator && visibility.articulatorOpacity <= 0.05
              ? 1
              : visibility.articulatorOpacity,
        }),
    },
    ...(modelInfo.facialScanName
      ? [
          {
            id: 'facial-scan',
            label: getExtraScanLabel('facial', lang),
            sublabel: modelInfo.facialScanName,
            visible: visibility.showFacialScan,
            colorHex: extraScanColors.facial,
            onChangeColor: (hex: string) => onChangeExtraScanColor('facial', hex),
            opacity: visibility.facialScanOpacity,
            minOpacity: 0.05,
            onChangeOpacity: (val: number) =>
              onUpdateVisibility({
                showFacialScan: val > 0.02,
                facialScanOpacity: val,
              }),
            onToggle: () =>
              onUpdateVisibility({ showFacialScan: !visibility.showFacialScan }),
          } as LayerItem,
        ]
      : []),
    ...(modelInfo.ctScanName
      ? [
          {
            id: 'ct-scan',
            label: getExtraScanLabel('ct', lang),
            sublabel: modelInfo.ctScanName,
            visible: visibility.showCtScan,
            colorHex: extraScanColors.ct,
            onChangeColor: (hex: string) => onChangeExtraScanColor('ct', hex),
            opacity: visibility.ctScanOpacity,
            minOpacity: 0.05,
            onChangeOpacity: (val: number) =>
              onUpdateVisibility({
                showCtScan: val > 0.02,
                ctScanOpacity: val,
              }),
            onToggle: () =>
              onUpdateVisibility({ showCtScan: !visibility.showCtScan }),
          } as LayerItem,
        ]
      : []),
    ...(modelInfo.extraUpperScanName
      ? [
          {
            id: 'extra-upper-scan',
            label: getExtraScanLabel('extraUpper', lang),
            sublabel: modelInfo.extraUpperScanName,
            visible: visibility.showExtraUpper,
            colorHex: extraScanColors.extraUpper,
            onChangeColor: (hex: string) => onChangeExtraScanColor('extraUpper', hex),
            opacity: visibility.extraUpperOpacity,
            minOpacity: 0.05,
            onChangeOpacity: (val: number) =>
              onUpdateVisibility({
                showExtraUpper: val > 0.02,
                extraUpperOpacity: val,
              }),
            onToggle: () =>
              onUpdateVisibility({ showExtraUpper: !visibility.showExtraUpper }),
          } as LayerItem,
        ]
      : []),
    ...(modelInfo.extraLowerScanName
      ? [
          {
            id: 'extra-lower-scan',
            label: getExtraScanLabel('extraLower', lang),
            sublabel: modelInfo.extraLowerScanName,
            visible: visibility.showExtraLower,
            colorHex: extraScanColors.extraLower,
            onChangeColor: (hex: string) => onChangeExtraScanColor('extraLower', hex),
            opacity: visibility.extraLowerOpacity,
            minOpacity: 0.05,
            onChangeOpacity: (val: number) =>
              onUpdateVisibility({
                showExtraLower: val > 0.02,
                extraLowerOpacity: val,
              }),
            onToggle: () =>
              onUpdateVisibility({ showExtraLower: !visibility.showExtraLower }),
          } as LayerItem,
        ]
      : []),
    ...(hasAnyExtraScan || hasExtraColormap
      ? [
          {
            id: 'extra-align-colormap',
            label: pick('정렬 결과 컬러맵', 'Alignment Colormap'),
            sublabel: hasExtraColormap
              ? `±${extraAlign.colormapRangeMm.toFixed(1)}mm · RMS ${extraAlign.colormapStats!.rmsMm.toFixed(2)}mm`
              : pick('3점·ICP 정렬 후 활성화', 'Enabled after 3-Pt / ICP align'),
            visible: extraAlign.showColormap && hasExtraColormap,
            disabled: !hasExtraColormap,
            swatchBg:
              'linear-gradient(135deg, #ef4444 0%, #facc15 30%, #10b981 52%, #22d3ee 75%, #1d4ed8 100%)',
            swatchBorderClass: 'border-slate-500/80',
            onToggle: onToggleExtraColormap,
          } as LayerItem,
        ]
      : []),
    {
      id: 'bonwill',
      label: pick('Bonwill 가이드', 'Bonwill Guide'),
      sublabel: pick('교합평면 기준선', 'Occlusal plane reference'),
      visible: visibility.showBonwillGuide,
      onToggle: () =>
        onUpdateVisibility({ showBonwillGuide: !visibility.showBonwillGuide }),
    },
    {
      id: 'landmarks',
      label: pick('정렬 기준점', 'Alignment Landmarks'),
      sublabel: alignArch === 'lower' ? '#46 · #36 · #41 · #31' : '#16 · #26 · #11 · #21',
      visible: visibility.showLandmarks,
      onToggle: () =>
        onUpdateVisibility({ showLandmarks: !visibility.showLandmarks }),
    },
    {
      id: 'hotspots',
      label: pick('교합 간섭 마커', 'Interference Pins'),
      sublabel:
        occlusionMode === 'off'
          ? pick('분석 꺼짐', 'Analysis off')
          : pick('조기접촉 핀', 'Premature contact pins'),
      shortcutKey: 'I',
      visible: visibility.showHotspots && occlusionMode !== 'off',
      disabled: occlusionMode === 'off',
      onToggle: () =>
        onUpdateVisibility({ showHotspots: !visibility.showHotspots }),
    },
  ];

  const contactMarkerLayers: LayerItem[] = [
    {
      id: 'contact-centric',
      label: pick('중심위접촉 (Centric)', 'Centric Contact'),
      sublabel:
        occlusionMode === 'off'
          ? pick('분석 꺼짐', 'Analysis off')
          : pick('ICP 정적 교합 접촉', 'ICP static occlusal contact'),
      visible: visibility.showCentricContacts && occlusionMode !== 'off',
      disabled: occlusionMode === 'off',
      swatchBg: occlusionMode === 'articulating-paper' ? '#2563eb' : '#ef4444',
      swatchBorderClass:
        occlusionMode === 'articulating-paper' ? 'border-blue-400/70' : 'border-red-400/70',
      opacity: visibility.centricContactOpacity,
      minOpacity: 0,
      onChangeOpacity: (val) =>
        onUpdateVisibility({
          centricContactOpacity: val,
        }),
      onToggle: () =>
        onUpdateVisibility({
          showCentricContacts: !visibility.showCentricContacts,
        }),
    },
    {
      id: 'contact-laterotrusion-left',
      label: pick('측방운동 접촉 (좌측방)', 'Lateral Contact (Left)'),
      sublabel:
        occlusionMode === 'off'
          ? pick('분석 꺼짐', 'Analysis off')
          : pick('좌측방 경로 (#290778)', 'Left lateral path (#290778)'),
      visible: visibility.showLeftLaterotrusionContacts && occlusionMode !== 'off',
      disabled: occlusionMode === 'off',
      swatchBg: '#290778',
      swatchBorderClass: 'border-violet-400/70',
      opacity: visibility.leftLaterotrusionContactOpacity,
      minOpacity: 0,
      onChangeOpacity: (val) =>
        onUpdateVisibility({
          leftLaterotrusionContactOpacity: val,
        }),
      onToggle: () =>
        onUpdateVisibility({
          showLeftLaterotrusionContacts: !visibility.showLeftLaterotrusionContacts,
        }),
    },
    {
      id: 'contact-laterotrusion-right',
      label: pick('측방운동 접촉 (우측방)', 'Lateral Contact (Right)'),
      sublabel:
        occlusionMode === 'off'
          ? pick('분석 꺼짐', 'Analysis off')
          : pick('우측방 경로 (진한 노란색)', 'Right lateral path (Dark Yellow)'),
      visible: visibility.showRightLaterotrusionContacts && occlusionMode !== 'off',
      disabled: occlusionMode === 'off',
      swatchBg: '#c48f00',
      swatchBorderClass: 'border-yellow-400/75',
      opacity: visibility.rightLaterotrusionContactOpacity,
      minOpacity: 0,
      onChangeOpacity: (val) =>
        onUpdateVisibility({
          rightLaterotrusionContactOpacity: val,
        }),
      onToggle: () =>
        onUpdateVisibility({
          showRightLaterotrusionContacts: !visibility.showRightLaterotrusionContacts,
        }),
    },
    {
      id: 'contact-protrusion',
      label: pick('전방운동 접촉', 'Protrusive Contact'),
      sublabel:
        occlusionMode === 'off'
          ? pick('분석 꺼짐', 'Analysis off')
          : pick('전방 운동로 마킹 (진한 녹색)', 'Protrusive path (Dark Green)'),
      visible: visibility.showProtrusionContacts && occlusionMode !== 'off',
      disabled: occlusionMode === 'off',
      swatchBg: '#0b5d2a',
      swatchBorderClass: 'border-emerald-400/70',
      opacity: visibility.protrusionContactOpacity,
      minOpacity: 0,
      onChangeOpacity: (val) =>
        onUpdateVisibility({
          protrusionContactOpacity: val,
        }),
      onToggle: () =>
        onUpdateVisibility({
          showProtrusionContacts: !visibility.showProtrusionContacts,
        }),
    },
  ];

  const allLayers = [...objectLayers, ...contactMarkerLayers];
  const visibleCount = allLayers.filter((l) => l.visible && !l.disabled).length;

  const handleShowAll = () => {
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
      leftLaterotrusionContactOpacity: Math.max(visibility.leftLaterotrusionContactOpacity, 1),
      showRightLaterotrusionContacts: true,
      rightLaterotrusionContactOpacity: Math.max(visibility.rightLaterotrusionContactOpacity, 1),
      showProtrusionContacts: true,
      protrusionContactOpacity: Math.max(visibility.protrusionContactOpacity, 1),
    });
  };

  const handleDentalOnly = () => {
    onUpdateVisibility({
      showUpper: true,
      showLower: true,
      showArticulator: false,
      showBonwillGuide: false,
    });
  };

  const renderLayerRow = (item: LayerItem) => {
    const isOn = item.visible && !item.disabled;
    return (
      <div
        key={item.id}
        className={`flex flex-col gap-1 px-1.5 py-1 rounded transition-colors ${
          item.disabled
            ? 'opacity-45'
            : isOn
              ? 'hover:bg-slate-800/60'
              : 'hover:bg-slate-800/40'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            disabled={item.disabled}
            onClick={item.onToggle}
            aria-pressed={isOn}
            aria-label={`${item.label} ${isOn ? pick('숨기기', 'Hide') : pick('보이기', 'Show')}`}
            className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer disabled:cursor-not-allowed"
          >
            <span
              className={`p-1 rounded transition-colors shrink-0 ${
                isOn
                  ? 'text-sky-400 bg-sky-500/12'
                  : 'text-slate-500 bg-slate-800/70'
              }`}
            >
              {isOn ? (
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <div
                  className={`text-[11px] leading-tight truncate ${
                    isOn ? 'text-slate-200 font-medium' : 'text-slate-500 line-through'
                  }`}
                >
                  {item.label}
                </div>
                {item.shortcutKey && (
                  <kbd
                    title={pick(
                      `단축키 ${item.shortcutKey} (표시 켜기/끄기)`,
                      `Shortcut ${item.shortcutKey} (Toggle visibility)`
                    )}
                    className="px-1 py-px rounded border border-slate-700/80 bg-[#0b1016] text-[9px] font-mono-tabular leading-none text-slate-400 shrink-0"
                  >
                    {item.shortcutKey}
                  </kbd>
                )}
              </div>
              <div
                className="text-[9px] font-mono-tabular text-slate-500 truncate mt-0.5"
                title={item.sublabel}
              >
                {item.sublabel}
              </div>
            </div>
          </button>

          {item.swatchBg && (
            <span
              aria-hidden="true"
              className={`w-3 h-3 rounded-xs border shrink-0 ${
                item.swatchBorderClass ?? 'border-slate-600'
              } ${isOn ? '' : 'opacity-35'}`}
              style={{ background: item.swatchBg }}
            />
          )}

          {item.colorHex && item.onChangeColor && (
            <input
              type="color"
              value={item.colorHex}
              onChange={(e) => item.onChangeColor!(e.target.value)}
              title={pick(`${item.label} 색상 변경`, `Change ${item.label} color`)}
              aria-label={pick(`${item.label} 색상 변경`, `Change ${item.label} color`)}
              className="w-4 h-4 rounded-xs border border-slate-600 bg-transparent p-0 shrink-0 cursor-pointer"
            />
          )}
        </div>

        {isOn && item.opacity !== undefined && item.onChangeOpacity && (
          <div className="flex items-center gap-1.5 pl-7 pr-0.5 pb-0.5">
            <span className="text-[9px] text-slate-500 whitespace-nowrap shrink-0">
              {pick('투명도', 'Opacity')}
            </span>
            <input
              type="range"
              min={item.minOpacity ?? 0.1}
              max={1}
              step={0.05}
              value={item.opacity}
              onChange={(e) => item.onChangeOpacity!(Number(e.target.value))}
              aria-label={pick(`${item.label} 투명도`, `${item.label} opacity`)}
              className="flex-1 min-w-0"
            />
            <span className="text-[9px] font-mono-tabular text-slate-400 w-7 text-right shrink-0">
              {Math.round(item.opacity * 100)}%
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      aria-label={pick('3D 오브젝트 표시 제어', '3D object visibility controls')}
      className="pointer-events-auto w-[236px] rounded-md bg-[#121821]/95 border border-slate-800 shadow-lg overflow-hidden"
    >
      {/* Header Bar */}
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-800/60 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-semibold text-slate-200 whitespace-nowrap">
            {pick('3D 표시', '3D Display')}
          </span>
          <span className="text-[10px] font-mono-tabular text-slate-500">
            {visibleCount}/{allLayers.length}
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-slate-800/90 px-2 py-2 flex flex-col gap-1 max-h-[calc(100vh-280px)] overflow-y-auto cad-scroll">
          {/* Quick Presets */}
          <div className="flex items-center justify-between gap-1 px-1 pb-1.5 mb-0.5 border-b border-slate-800/70">
            <button
              type="button"
              onClick={handleShowAll}
              className="text-[10px] font-medium text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap cursor-pointer"
            >
              {pick('전체 켜기', 'Show All')}
            </button>
            <button
              type="button"
              onClick={handleDentalOnly}
              className="text-[10px] font-medium text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              {pick('치아만 보기', 'Arches Only')}
            </button>
          </div>

          {/* Standard 3D Object Layer Rows */}
          {objectLayers.map(renderLayerRow)}

          {/* Individual Occlusal Contact Marker Controls */}
          <div className="mt-1 pt-1.5 border-t border-slate-800/80 flex flex-col gap-1">
            <div className="px-1.5 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">
                  {pick('교합 접촉 마커', 'Contact Markers')}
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
              {occlusionMode !== 'off' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVisibility({
                      showCentricContacts: true,
                      centricContactOpacity: 1,
                      showLeftLaterotrusionContacts: true,
                      leftLaterotrusionContactOpacity: 1,
                      showRightLaterotrusionContacts: true,
                      rightLaterotrusionContactOpacity: 1,
                      showProtrusionContacts: true,
                      protrusionContactOpacity: 1,
                    })
                  }
                  className="text-[9px] text-slate-500 hover:text-sky-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {pick('마커 초기화', 'Reset Markers')}
                </button>
              )}
            </div>
            {contactMarkerLayers.map(renderLayerRow)}
          </div>
        </div>
      )}
    </div>
  );
};

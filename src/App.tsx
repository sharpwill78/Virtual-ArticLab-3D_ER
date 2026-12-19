import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ARTICULATOR_PRESETS,
  DEFAULT_ARCH_COLORS,
  DEFAULT_BONWILL_OFFSET,
  extraKeyToGumballTarget,
  gumballTargetToExtraKey,
  type AlignArch,
  type AlignMode,
  type ArchColorState,
  type ArchTransformOffset,
  type ArchViewMode,
  type ArticulatorPresetConfig,
  type ArticulatorPresetId,
  type CameraPreset,
  type CameraProjection,
  type ExportItemKey,
  type ExtraAlignPickSlot,
  type ExtraAlignPointIndex,
  type ExtraAlignPointRole,
  type ExtraAlignState,
  type ExtraAlignTargetMode,
  type ExtraBrushMode,
  type ExtraScanConfig,
  type ExtraScanKey,
  type GumballMode,
  type GumballState,
  type GumballTarget,
  type InterferenceHotspot,
  type KinematicState,
  type LandmarkKey,
  type LandmarkSet,
  type LoadedModelInfo,
  type OcclusionColorMode,
  type OcclusionReport,
  type Vec3,
  type VisibilityState,
  type WorkflowStep,
} from './types/dental';
import {
  generateSampleDentalCase,
  parseStlArrayBuffer,
} from './engine/dentalModelGenerator';
import { autoDetectArchLandmarks } from './engine/alignmentMath';
import {
  deleteBonwillOffset,
  deletePresetStl,
  loadAllBonwillOffsets,
  loadAllPresetStls,
  saveBonwillOffset,
  savePresetStl,
  updatePresetStlMeta,
} from './engine/stlStorage';
import { Eye, EyeOff, Redo2, Undo2 } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ViewportHud } from './components/ViewportHud';
import { ControlDock } from './components/ControlDock';
import { ImportSidebar, type PresetOverrideMeta } from './components/ImportSidebar';
import { StlImportModal } from './components/StlImportModal';
import { useLanguage } from './i18n/LanguageContext';
import {
  ArticulatorViewport,
  type ArticulatorViewportHandle,
  type ExtraScanGumballDelta,
  type ExtraViewportBuffersSnapshot,
} from './components/ArticulatorViewport';

const MAX_HISTORY_STEPS = 80;
const CONTINUOUS_COALESCE_MS = 350;

type ExtraAlignUndoableData = Omit<ExtraAlignState, 'activePickSlot' | 'brushMode'>;

interface GumballOffsetsSnapshot {
  upper: ArchTransformOffset;
  lower: ArchTransformOffset;
  extra: Record<ExtraScanKey, ArchTransformOffset>;
}

interface AppHistoryData {
  selectedPresetId: ArticulatorPresetId;
  bonwillOffsets: Partial<Record<ArticulatorPresetId, Vec3>>;
  stagedBonwillOffset: Vec3;
  cameraProjection: CameraProjection;
  alignArch: AlignArch;
  alignMode: AlignMode;
  landmarksByArch: Record<AlignArch, LandmarkSet>;
  isMounted: boolean;
  kinematics: KinematicState;
  visibility: VisibilityState;
  archColors: ArchColorState;
  gumballOffsets: GumballOffsetsSnapshot;
  occlusionMode: OcclusionColorMode;
  occlusionToleranceMm: number;
  extraConfigs: Record<ExtraScanKey, ExtraScanConfig>;
  extraAlignData: ExtraAlignUndoableData;
}

type HistorySliceKey = keyof AppHistoryData;

const HISTORY_SLICE_KEYS: HistorySliceKey[] = [
  'selectedPresetId',
  'bonwillOffsets',
  'stagedBonwillOffset',
  'cameraProjection',
  'alignArch',
  'alignMode',
  'landmarksByArch',
  'isMounted',
  'kinematics',
  'visibility',
  'archColors',
  'gumballOffsets',
  'occlusionMode',
  'occlusionToleranceMm',
  'extraConfigs',
  'extraAlignData',
];

const CONTINUOUS_HISTORY_SLICES = new Set<HistorySliceKey>([
  'bonwillOffsets',
  'stagedBonwillOffset',
  'kinematics',
  'visibility',
  'archColors',
  'occlusionToleranceMm',
  'gumballOffsets',
]);

const OCCLUSION_AFFECTING_SLICES = new Set<HistorySliceKey>([
  'selectedPresetId',
  'bonwillOffsets',
  'stagedBonwillOffset',
  'alignArch',
  'alignMode',
  'landmarksByArch',
  'isMounted',
  'gumballOffsets',
  'occlusionMode',
  'occlusionToleranceMm',
]);

interface AppHistoryEntry {
  data: AppHistoryData;
  fingerprints: Record<HistorySliceKey, string>;
  extraBuffers: ExtraViewportBuffersSnapshot;
}

function cloneJsonData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeEmptyExtraBuffers(): ExtraViewportBuffersSnapshot {
  return {
    brushMasks: { facial: null, ct: null, extraUpper: null, extraLower: null },
    deviationMaps: { facial: null, ct: null, extraUpper: null, extraLower: null },
  };
}

function cloneExtraBuffers(src: ExtraViewportBuffersSnapshot): ExtraViewportBuffersSnapshot {
  return {
    brushMasks: {
      facial: src.brushMasks.facial ? src.brushMasks.facial.slice() : null,
      ct: src.brushMasks.ct ? src.brushMasks.ct.slice() : null,
      extraUpper: src.brushMasks.extraUpper ? src.brushMasks.extraUpper.slice() : null,
      extraLower: src.brushMasks.extraLower ? src.brushMasks.extraLower.slice() : null,
    },
    deviationMaps: {
      facial: src.deviationMaps.facial ? src.deviationMaps.facial.slice() : null,
      ct: src.deviationMaps.ct ? src.deviationMaps.ct.slice() : null,
      extraUpper: src.deviationMaps.extraUpper ? src.deviationMaps.extraUpper.slice() : null,
      extraLower: src.deviationMaps.extraLower ? src.deviationMaps.extraLower.slice() : null,
    },
  };
}

function buildSliceFingerprints(data: AppHistoryData): Record<HistorySliceKey, string> {
  return {
    selectedPresetId: JSON.stringify(data.selectedPresetId),
    bonwillOffsets: JSON.stringify(data.bonwillOffsets),
    stagedBonwillOffset: JSON.stringify(data.stagedBonwillOffset),
    cameraProjection: JSON.stringify(data.cameraProjection),
    alignArch: JSON.stringify(data.alignArch),
    alignMode: JSON.stringify(data.alignMode),
    landmarksByArch: JSON.stringify(data.landmarksByArch),
    isMounted: JSON.stringify(data.isMounted),
    kinematics: JSON.stringify(data.kinematics),
    visibility: JSON.stringify(data.visibility),
    archColors: JSON.stringify(data.archColors),
    gumballOffsets: JSON.stringify(data.gumballOffsets),
    occlusionMode: JSON.stringify(data.occlusionMode),
    occlusionToleranceMm: JSON.stringify(data.occlusionToleranceMm),
    extraConfigs: JSON.stringify(data.extraConfigs),
    extraAlignData: JSON.stringify(data.extraAlignData),
  };
}

const ZERO_TRANSFORM_OFFSET: ArchTransformOffset = {
  pos: { x: 0, y: 0, z: 0 },
  rotDeg: { x: 0, y: 0, z: 0 },
};

function makeZeroOffset(): ArchTransformOffset {
  return {
    pos: { x: 0, y: 0, z: 0 },
    rotDeg: { x: 0, y: 0, z: 0 },
  };
}

function triangleCountOf(g: THREE.BufferGeometry): number {
  const idx = g.getIndex();
  const pos = g.getAttribute('position');
  if (idx) return Math.round(idx.count / 3);
  return pos ? Math.round(pos.count / 3) : 0;
}

export default function App() {
  const viewportRef = useRef<ArticulatorViewportHandle | null>(null);

  // Initial default dental arches loaded into the viewport
  const initialCase = useMemo(() => generateSampleDentalCase('molar16-interference'), []);

  const [upperGeometry, setUpperGeometry] = useState<THREE.BufferGeometry>(
    initialCase.upperGeometry
  );
  const [lowerGeometry, setLowerGeometry] = useState<THREE.BufferGeometry>(
    initialCase.lowerGeometry
  );
  const [extraGeometries, setExtraGeometries] = useState<
    Record<ExtraScanKey, THREE.BufferGeometry | null>
  >({
    facial: null,
    ct: null,
    extraUpper: null,
    extraLower: null,
  });

  const [extraConfigs, setExtraConfigs] = useState<Record<ExtraScanKey, ExtraScanConfig>>({
    facial: {
      color: '#e6c2a6',
      rotateZUp: false,
      followUpper: false,
      linked: true,
      alignMatrix: null,
      gumballMatrix: null,
      rmsErrorMm: null,
    },
    ct: {
      color: '#d8ccb8',
      rotateZUp: false,
      followUpper: false,
      linked: true,
      alignMatrix: null,
      gumballMatrix: null,
      rmsErrorMm: null,
    },
    extraUpper: {
      color: '#93c5fd',
      rotateZUp: false,
      followUpper: false,
      linked: true,
      alignMatrix: null,
      gumballMatrix: null,
      rmsErrorMm: null,
    },
    extraLower: {
      color: '#86efac',
      rotateZUp: false,
      followUpper: false,
      linked: true,
      alignMatrix: null,
      gumballMatrix: null,
      rmsErrorMm: null,
    },
  });

  const [extraAlign, setExtraAlign] = useState<ExtraAlignState>({
    sourceKey: null,
    targetMode: 'articulator',
    linkedAlign: true,
    sourcePoints: [null, null, null],
    targetPoints: [null, null, null],
    activePickSlot: null,
    brushMode: 'off',
    brushRadiusMm: 3,
    brushCounts: {
      facial: 0,
      ct: 0,
      extraUpper: 0,
      extraLower: 0,
    },
    showColormap: false,
    colormapRangeMm: 2.0,
    colormapStats: null,
    lastMethod: null,
    lastRmsErrorMm: null,
    lastPointErrorsMm: null,
    lastIcpIterations: null,
    lastIcpMatchedCount: null,
  });

  const extraScansForViewport = useMemo(
    () => ({
      facial: { geometry: extraGeometries.facial, config: extraConfigs.facial },
      ct: { geometry: extraGeometries.ct, config: extraConfigs.ct },
      extraUpper: { geometry: extraGeometries.extraUpper, config: extraConfigs.extraUpper },
      extraLower: { geometry: extraGeometries.extraLower, config: extraConfigs.extraLower },
    }),
    [extraGeometries, extraConfigs]
  );

  const extraScanColors = useMemo(
    () => ({
      facial: extraConfigs.facial.color,
      ct: extraConfigs.ct.color,
      extraUpper: extraConfigs.extraUpper.color,
      extraLower: extraConfigs.extraLower.color,
    }),
    [extraConfigs]
  );

  const [modelInfo, setModelInfo] = useState<LoadedModelInfo>({
    upperName: initialCase.upperFilename,
    lowerName: initialCase.lowerFilename,
    upperTriangles: triangleCountOf(initialCase.upperGeometry),
    lowerTriangles: triangleCountOf(initialCase.lowerGeometry),
    isCustomUpper: false,
    isCustomLower: false,
    customArticulatorName: null,
    facialScanName: null,
    facialScanTriangles: 0,
    ctScanName: null,
    ctScanTriangles: 0,
    extraUpperScanName: null,
    extraUpperScanTriangles: 0,
    extraLowerScanName: null,
    extraLowerScanTriangles: 0,
  });

  // Pre-configured Articulator STL Presets + per-preset STL overrides (permanently persisted on server & IndexedDB)
  const [selectedPresetId, setSelectedPresetId] = useState<ArticulatorPresetId>('artex-cr');
  const [stagedCustomArticulator, setStagedCustomArticulator] = useState<{
    geometry: THREE.BufferGeometry;
    buffer: ArrayBuffer;
    filename: string;
    rotateZUp: boolean;
  } | null>(null);
  const [presetOverrides, setPresetOverrides] = useState<
    Partial<
      Record<
        ArticulatorPresetId,
        {
          geometry: THREE.BufferGeometry;
          buffer: ArrayBuffer;
          filename: string;
          displayName?: string;
          rotateZUp: boolean;
          storageSource?: 'server' | 'local';
        }
      >
    >
  >({});

  const [bonwillOffsets, setBonwillOffsets] = useState<
    Partial<Record<ArticulatorPresetId, Vec3>>
  >({});
  const [stagedBonwillOffset, setStagedBonwillOffset] = useState<Vec3>(DEFAULT_BONWILL_OFFSET);

  // Hydrate permanently saved preset STL replacements & Bonwill calibrations from server & local storage on initial load
  useEffect(() => {
    let active = true;
    void loadAllPresetStls().then((rows) => {
      if (!active || rows.length === 0) return;
      const loaded: Partial<
        Record<
          ArticulatorPresetId,
          {
            geometry: THREE.BufferGeometry;
            buffer: ArrayBuffer;
            filename: string;
            displayName?: string;
            rotateZUp: boolean;
            storageSource?: 'server' | 'local';
          }
        >
      > = {};
      for (const row of rows) {
        try {
          const geom = parseStlArrayBuffer(row.buffer, 0x94a3b8);
          loaded[row.presetId] = {
            geometry: geom,
            buffer: row.buffer,
            filename: row.filename,
            displayName: row.displayName,
            rotateZUp: row.rotateZUp,
            storageSource: row.storageSource,
          };
        } catch {
          // Skip corrupted cached entry
        }
      }
      setPresetOverrides(loaded);
    });
    void loadAllBonwillOffsets().then((savedMap) => {
      if (!active) return;
      if (Object.keys(savedMap).length > 0) {
        isHydratingBonwillRef.current = true;
        setBonwillOffsets(savedMap);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const presetOverrideMetaMap = useMemo(() => {
    const out: Partial<Record<ArticulatorPresetId, PresetOverrideMeta>> = {};
    for (const [k, v] of Object.entries(presetOverrides)) {
      if (v) {
        out[k as ArticulatorPresetId] = {
          filename: v.filename,
          displayName: v.displayName,
          rotateZUp: v.rotateZUp,
          storageSource: v.storageSource,
        };
      }
    }
    return out;
  }, [presetOverrides]);

  const activePresetOverride = presetOverrides[selectedPresetId] ?? null;

  const { pick } = useLanguage();

  const activePreset: ArticulatorPresetConfig = useMemo(() => {
    if (selectedPresetId === 'custom') {
      const base = ARTICULATOR_PRESETS[0];
      return {
        ...base,
        id: 'custom',
        name: stagedCustomArticulator?.filename
          ? stagedCustomArticulator.filename.replace(/\.stl$/i, '')
          : pick('사용자 교합기', 'Custom Articulator'),
        manufacturer: pick('새 교합기 미리보기', 'New Articulator Preview'),
        typeLabel: pick('미저장 미리보기', 'Unsaved Preview'),
        stlFilename: stagedCustomArticulator?.filename ?? 'Custom_Articulator.stl',
        bonwillOffset: stagedBonwillOffset,
      };
    }
    const base =
      ARTICULATOR_PRESETS.find((p) => p.id === selectedPresetId) ?? ARTICULATOR_PRESETS[0];
    const override = presetOverrides[base.id];
    const calibratedBonwill = bonwillOffsets[base.id] ?? DEFAULT_BONWILL_OFFSET;
    if (override) {
      return {
        ...base,
        name: override.displayName || base.name,
        stlFilename: override.filename,
        bonwillOffset: calibratedBonwill,
      };
    }
    return {
      ...base,
      bonwillOffset: calibratedBonwill,
    };
  }, [
    selectedPresetId,
    stagedCustomArticulator,
    stagedBonwillOffset,
    presetOverrides,
    bonwillOffsets,
    pick,
  ]);

  // Workflow UI State
  const [activeStep, setActiveStep] = useState<WorkflowStep>('models');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [cameraProjection, setCameraProjection] = useState<CameraProjection>('perspective');

  // Landmark Picking & Auto-Align State (Upper: #16/#26/#11/#21, Lower: #46/#36/#41/#31)
  const [alignArch, setAlignArch] = useState<AlignArch>('upper');
  const [alignMode, setAlignMode] = useState<AlignMode>('4-point');
  const [landmarksByArch, setLandmarksByArch] = useState<Record<AlignArch, LandmarkSet>>(() => ({
    upper: initialCase.idealLandmarks,
    lower: autoDetectArchLandmarks(initialCase.lowerGeometry, 'lower'),
  }));
  const landmarks = landmarksByArch[alignArch];
  const [activePickLandmark, setActivePickLandmark] = useState<LandmarkKey | null>(null);
  const [isMounted, setIsMounted] = useState(true);
  const [mountAnimToken, setMountAnimToken] = useState(0);

  // Articulator Kinematics State
  const [kinematics, setKinematics] = useState<KinematicState>({
    openingDeg: 0,
    protrusionMm: 0,
    laterotrusionMm: 0,
    sciDeg: ARTICULATOR_PRESETS[0].defaultSciDeg,
    bennettDeg: ARTICULATOR_PRESETS[0].defaultBennettDeg,
    occlusalTiltDeg: 8.5,
    isPlaying: false,
    excursionMode: 'cycle',
  });

  // Visibility & Arch Inspection State
  const [visibility, setVisibility] = useState<VisibilityState>({
    showUpper: true,
    showLower: true,
    upperOpacity: 1,
    lowerOpacity: 1,
    showArticulator: true,
    articulatorOpacity: 1,
    showFacialScan: true,
    facialScanOpacity: 0.45,
    showCtScan: true,
    ctScanOpacity: 0.5,
    showExtraUpper: true,
    extraUpperOpacity: 0.85,
    showExtraLower: true,
    extraLowerOpacity: 0.85,
    showBonwillGuide: true,
    showLandmarks: true,
    showHotspots: true,
    showCentricContacts: true,
    centricContactOpacity: 1,
    showLeftLaterotrusionContacts: true,
    leftLaterotrusionContactOpacity: 1,
    showRightLaterotrusionContacts: true,
    rightLaterotrusionContactOpacity: 1,
    showProtrusionContacts: true,
    protrusionContactOpacity: 1,
    archView: 'both',
  });

  // Upper & Lower Dental Model Color State
  const [archColors, setArchColors] = useState<ArchColorState>(DEFAULT_ARCH_COLORS);

  // 3D Gumball Manual Translation & Rotation State for Upper/Lower & Extra Scan STLs
  const [gumball, setGumball] = useState<GumballState>({
    mode: 'off',
    target: 'both',
    upper: makeZeroOffset(),
    lower: makeZeroOffset(),
    extra: {
      facial: makeZeroOffset(),
      ct: makeZeroOffset(),
      extraUpper: makeZeroOffset(),
      extraLower: makeZeroOffset(),
    },
  });

  // Live Bonwill Guide offset combining selected articulator's fixed coordinates + current model vertical shift
  const activeModelDeltaY =
    gumball.target === 'lower'
      ? gumball.lower.pos.y
      : gumball.target === 'upper'
        ? gumball.upper.pos.y
        : alignArch === 'lower'
          ? gumball.lower.pos.y
          : gumball.upper.pos.y;

  const baseBonwillOffset = activePreset.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;
  const liveBonwillOffset: Vec3 = useMemo(
    () => ({
      x: Number(baseBonwillOffset.x.toFixed(2)),
      y: Number((baseBonwillOffset.y + activeModelDeltaY).toFixed(2)),
      z: Number(baseBonwillOffset.z.toFixed(2)),
    }),
    [baseBonwillOffset.x, baseBonwillOffset.y, baseBonwillOffset.z, activeModelDeltaY]
  );

  const isBonwillLocked =
    selectedPresetId !== 'custom' && Boolean(bonwillOffsets[selectedPresetId]);

  // Occlusal Interference Analysis State
  const [occlusionMode, setOcclusionMode] = useState<OcclusionColorMode>('static-icp');
  const [occlusionToleranceMm, setOcclusionToleranceMm] = useState<number>(0.2);
  const [analysisVersion, setAnalysisVersion] = useState(0);
  const [occlusionReport, setOcclusionReport] = useState<OcclusionReport | null>(null);

  // Global Undo / Redo History Engine (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z across all editable app features)
  const pastRef = useRef<AppHistoryEntry[]>([]);
  const futureRef = useRef<AppHistoryEntry[]>([]);
  const presentRef = useRef<AppHistoryEntry | null>(null);
  const isRestoringRef = useRef(false);
  const isHydratingBonwillRef = useRef(false);
  const pendingRestoreBuffersRef = useRef<ExtraViewportBuffersSnapshot | null>(null);
  const lastCommitMetaRef = useRef<{ slice: HistorySliceKey | null; at: number }>({
    slice: null,
    at: 0,
  });
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const [shortcutToast, setShortcutToast] = useState<
    | { kind: 'undo'; id: number }
    | { kind: 'redo'; id: number }
    | {
        kind: 'visibility';
        target: 'upper' | 'lower' | 'articulator' | 'contacts' | 'hotspots';
        visible: boolean;
        id: number;
      }
    | null
  >(null);
  const shortcutToastTimerRef = useRef<number | null>(null);

  const showShortcutToast = useCallback(
    (
      payload:
        | { kind: 'undo' }
        | { kind: 'redo' }
        | {
            kind: 'visibility';
            target: 'upper' | 'lower' | 'articulator' | 'contacts' | 'hotspots';
            visible: boolean;
          }
    ) => {
      setShortcutToast({ ...payload, id: Date.now() });
      if (shortcutToastTimerRef.current !== null) {
        window.clearTimeout(shortcutToastTimerRef.current);
      }
      shortcutToastTimerRef.current = window.setTimeout(() => {
        setShortcutToast(null);
        shortcutToastTimerRef.current = null;
      }, 1400);
    },
    []
  );

  const showHistoryToast = useCallback(
    (kind: 'undo' | 'redo') => {
      showShortcutToast({ kind });
    },
    [showShortcutToast]
  );

  useEffect(() => {
    return () => {
      if (shortcutToastTimerRef.current !== null) {
        window.clearTimeout(shortcutToastTimerRef.current);
      }
    };
  }, []);

  const applyHistoryEntry = useCallback(
    (target: AppHistoryEntry, prevEntry: AppHistoryEntry | null) => {
      const d = target.data;
      isRestoringRef.current = true;
      pendingRestoreBuffersRef.current = cloneExtraBuffers(target.extraBuffers);
      lastCommitMetaRef.current = { slice: null, at: 0 };

      setSelectedPresetId(d.selectedPresetId);
      setBonwillOffsets(cloneJsonData(d.bonwillOffsets));
      setStagedBonwillOffset(cloneJsonData(d.stagedBonwillOffset));
      setCameraProjection(d.cameraProjection);
      setAlignArch(d.alignArch);
      setAlignMode(d.alignMode);
      setLandmarksByArch(cloneJsonData(d.landmarksByArch));
      setActivePickLandmark(null);
      setIsMounted(d.isMounted);
      setKinematics({ ...cloneJsonData(d.kinematics), isPlaying: false });
      setVisibility(cloneJsonData(d.visibility));
      setArchColors(cloneJsonData(d.archColors));
      setGumball((prev) => ({
        ...prev,
        upper: cloneJsonData(d.gumballOffsets.upper),
        lower: cloneJsonData(d.gumballOffsets.lower),
        extra: cloneJsonData(d.gumballOffsets.extra),
      }));
      setOcclusionMode(d.occlusionMode);
      setOcclusionToleranceMm(d.occlusionToleranceMm);
      setExtraConfigs(cloneJsonData(d.extraConfigs));
      setExtraAlign((prev) => {
        const restored = cloneJsonData(d.extraAlignData);
        return {
          ...restored,
          activePickSlot: null,
          brushMode: restored.sourceKey ? prev.brushMode : 'off',
        };
      });

      const needsOcclusionRefresh =
        !prevEntry ||
        HISTORY_SLICE_KEYS.some(
          (k) =>
            OCCLUSION_AFFECTING_SLICES.has(k) &&
            prevEntry.fingerprints[k] !== target.fingerprints[k]
        );
      if (needsOcclusionRefresh) {
        setAnalysisVersion((v) => v + 1);
      }
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    const previous = pastRef.current.pop()!;
    const current = presentRef.current;
    if (current) {
      futureRef.current.push(current);
      if (futureRef.current.length > MAX_HISTORY_STEPS) {
        futureRef.current.shift();
      }
    }
    presentRef.current = previous;
    applyHistoryEntry(previous, current);
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
    showHistoryToast('undo');
  }, [applyHistoryEntry, showHistoryToast]);

  const handleRedo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    const next = futureRef.current.pop()!;
    const current = presentRef.current;
    if (current) {
      pastRef.current.push(current);
      if (pastRef.current.length > MAX_HISTORY_STEPS) {
        pastRef.current.shift();
      }
    }
    presentRef.current = next;
    applyHistoryEntry(next, current);
    setHistoryCounts({ past: pastRef.current.length, future: futureRef.current.length });
    showHistoryToast('redo');
  }, [applyHistoryEntry, showHistoryToast]);

  const handleUndoRef = useRef(handleUndo);
  const handleRedoRef = useRef(handleRedo);
  handleUndoRef.current = handleUndo;
  handleRedoRef.current = handleRedo;

  // Track changes across all undoable state slices & sync viewport buffers after Undo/Redo commits
  useEffect(() => {
    if (pendingRestoreBuffersRef.current) {
      const buffersToRestore = pendingRestoreBuffersRef.current;
      pendingRestoreBuffersRef.current = null;
      viewportRef.current?.restoreExtraViewportBuffers(buffersToRestore);
    }

    if (kinematics.isPlaying) {
      return;
    }

    const { activePickSlot: _ignoredPick, brushMode: _ignoredBrush, ...extraAlignData } =
      extraAlign;

    const currentData: AppHistoryData = {
      selectedPresetId,
      bonwillOffsets,
      stagedBonwillOffset,
      cameraProjection,
      alignArch,
      alignMode,
      landmarksByArch,
      isMounted,
      kinematics: { ...kinematics, isPlaying: false },
      visibility,
      archColors,
      gumballOffsets: {
        upper: gumball.upper,
        lower: gumball.lower,
        extra: gumball.extra,
      },
      occlusionMode,
      occlusionToleranceMm,
      extraConfigs,
      extraAlignData,
    };

    const fingerprints = buildSliceFingerprints(currentData);

    const makeEntry = (): AppHistoryEntry => ({
      data: cloneJsonData(currentData),
      fingerprints,
      extraBuffers:
        viewportRef.current?.captureExtraViewportBuffers() ?? makeEmptyExtraBuffers(),
    });

    if (isRestoringRef.current) {
      isRestoringRef.current = false;
      presentRef.current = makeEntry();
      return;
    }

    if (!presentRef.current) {
      presentRef.current = makeEntry();
      return;
    }

    if (isHydratingBonwillRef.current) {
      isHydratingBonwillRef.current = false;
      presentRef.current = makeEntry();
      return;
    }

    const prev = presentRef.current;
    const changedSlices = HISTORY_SLICE_KEYS.filter(
      (k) => prev.fingerprints[k] !== fingerprints[k]
    );
    if (changedSlices.length === 0) {
      return;
    }

    const nextEntry = makeEntry();
    const now = Date.now();
    const singleContinuousSlice =
      changedSlices.length === 1 && CONTINUOUS_HISTORY_SLICES.has(changedSlices[0])
        ? changedSlices[0]
        : null;
    const isExtraGumballSliderDrag =
      changedSlices.length === 2 &&
      changedSlices.includes('gumballOffsets') &&
      changedSlices.includes('extraConfigs');
    const coalesceKey: HistorySliceKey | null = singleContinuousSlice
      ? singleContinuousSlice
      : isExtraGumballSliderDrag
        ? 'gumballOffsets'
        : null;

    if (
      coalesceKey &&
      lastCommitMetaRef.current.slice === coalesceKey &&
      now - lastCommitMetaRef.current.at < CONTINUOUS_COALESCE_MS &&
      pastRef.current.length > 0
    ) {
      presentRef.current = nextEntry;
      lastCommitMetaRef.current = { slice: coalesceKey, at: now };
      return;
    }

    pastRef.current.push(prev);
    if (pastRef.current.length > MAX_HISTORY_STEPS) {
      pastRef.current.shift();
    }
    futureRef.current = [];
    presentRef.current = nextEntry;
    lastCommitMetaRef.current = { slice: coalesceKey, at: now };
    setHistoryCounts({ past: pastRef.current.length, future: 0 });
  }, [
    selectedPresetId,
    bonwillOffsets,
    stagedBonwillOffset,
    cameraProjection,
    alignArch,
    alignMode,
    landmarksByArch,
    isMounted,
    kinematics,
    visibility,
    archColors,
    gumball.upper,
    gumball.lower,
    gumball.extra,
    occlusionMode,
    occlusionToleranceMm,
    extraConfigs,
    extraAlign,
  ]);

  const visibilityRef = useRef(visibility);
  visibilityRef.current = visibility;
  const occlusionModeRef = useRef(occlusionMode);
  occlusionModeRef.current = occlusionMode;
  const lastActiveOcclusionModeRef = useRef<Exclude<OcclusionColorMode, 'off'>>('static-icp');
  if (occlusionMode !== 'off') {
    lastActiveOcclusionModeRef.current = occlusionMode;
  }
  const updateVisibilityRef = useRef<(patch: Partial<VisibilityState>) => void>(() => {});
  const showShortcutToastRef = useRef(showShortcutToast);
  showShortcutToastRef.current = showShortcutToast;

  // Global keyboard shortcuts: Ctrl+Z (Undo), Ctrl+Y / Ctrl+Shift+Z (Redo), U/L/A/C visibility toggles, H/G/V/T/R, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextEditable = (() => {
        if (!target) return false;
        if (target.isContentEditable) return true;
        if (target.tagName === 'TEXTAREA') return true;
        if (target.tagName === 'INPUT') {
          const inputType = ((target as HTMLInputElement).type || 'text').toLowerCase();
          return (
            inputType === 'text' ||
            inputType === 'search' ||
            inputType === 'email' ||
            inputType === 'url' ||
            inputType === 'password' ||
            inputType === 'tel' ||
            inputType === 'number'
          );
        }
        return false;
      })();

      const hasPrimaryMod = (e.ctrlKey || e.metaKey) && !e.altKey;
      if (hasPrimaryMod && !isTextEditable) {
        const lowerKey = e.key.toLowerCase();
        const isUndoKey =
          !e.shiftKey && (e.code === 'KeyZ' || lowerKey === 'z' || e.key === 'ㅋ');
        const isRedoKey =
          (!e.shiftKey && (e.code === 'KeyY' || lowerKey === 'y' || e.key === 'ㅛ')) ||
          (e.shiftKey && (e.code === 'KeyZ' || lowerKey === 'z' || e.key === 'ㅋ'));

        if (isUndoKey) {
          e.preventDefault();
          handleUndoRef.current();
          return;
        }
        if (isRedoKey) {
          e.preventDefault();
          handleRedoRef.current();
          return;
        }
      }

      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (isTextEditable || (target && target.tagName === 'SELECT')) {
        return;
      }

      const lowerKey = e.key.toLowerCase();
      if (!e.shiftKey && !e.repeat) {
        if (e.code === 'KeyU' || lowerKey === 'u' || e.key === 'ㅕ') {
          e.preventDefault();
          const nextOn = !visibilityRef.current.showUpper;
          updateVisibilityRef.current({ showUpper: nextOn });
          showShortcutToastRef.current({
            kind: 'visibility',
            target: 'upper',
            visible: nextOn,
          });
          return;
        }
        if (e.code === 'KeyL' || lowerKey === 'l' || e.key === 'ㅣ') {
          e.preventDefault();
          const nextOn = !visibilityRef.current.showLower;
          updateVisibilityRef.current({ showLower: nextOn });
          showShortcutToastRef.current({
            kind: 'visibility',
            target: 'lower',
            visible: nextOn,
          });
          return;
        }
        if (e.code === 'KeyA' || lowerKey === 'a' || e.key === 'ㅁ') {
          e.preventDefault();
          const nextOn = !visibilityRef.current.showArticulator;
          updateVisibilityRef.current({ showArticulator: nextOn });
          showShortcutToastRef.current({
            kind: 'visibility',
            target: 'articulator',
            visible: nextOn,
          });
          return;
        }
        if (e.code === 'KeyC' || lowerKey === 'c' || e.key === 'ㅊ') {
          e.preventDefault();
          const curVis = visibilityRef.current;
          const isModeOff = occlusionModeRef.current === 'off';
          const anyContactVisible =
            !isModeOff &&
            (curVis.showCentricContacts ||
              curVis.showLeftLaterotrusionContacts ||
              curVis.showRightLaterotrusionContacts ||
              curVis.showProtrusionContacts);
          const nextOn = !anyContactVisible;
          if (nextOn && isModeOff) {
            setOcclusionMode(lastActiveOcclusionModeRef.current);
          }
          updateVisibilityRef.current({
            showCentricContacts: nextOn,
            showLeftLaterotrusionContacts: nextOn,
            showRightLaterotrusionContacts: nextOn,
            showProtrusionContacts: nextOn,
          });
          showShortcutToastRef.current({
            kind: 'visibility',
            target: 'contacts',
            visible: nextOn,
          });
          return;
        }
        if (e.code === 'KeyI' || lowerKey === 'i' || e.key === 'ㅑ') {
          e.preventDefault();
          const curVis = visibilityRef.current;
          const isModeOff = occlusionModeRef.current === 'off';
          const isCurrentlyVisible = !isModeOff && curVis.showHotspots;
          const nextOn = !isCurrentlyVisible;
          if (nextOn && isModeOff) {
            setOcclusionMode(lastActiveOcclusionModeRef.current);
          }
          updateVisibilityRef.current({
            showHotspots: nextOn,
          });
          showShortcutToastRef.current({
            kind: 'visibility',
            target: 'hotspots',
            visible: nextOn,
          });
          return;
        }
      }

      if (target && target.tagName === 'INPUT') {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'g' || e.key === 'G') {
        setActivePickLandmark(null);
        setExtraAlign((prev) =>
          prev.activePickSlot || prev.brushMode !== 'off'
            ? { ...prev, activePickSlot: null, brushMode: 'off' }
            : prev
        );
        setGumball((prev) => ({
          ...prev,
          mode: prev.mode === 'horizontal' ? 'off' : 'horizontal',
        }));
      } else if (e.key === 'v' || e.key === 'V') {
        setActivePickLandmark(null);
        setExtraAlign((prev) =>
          prev.activePickSlot || prev.brushMode !== 'off'
            ? { ...prev, activePickSlot: null, brushMode: 'off' }
            : prev
        );
        setGumball((prev) => ({
          ...prev,
          mode: prev.mode === 'vertical' ? 'off' : 'vertical',
        }));
      } else if (e.key === 't' || e.key === 'T') {
        setActivePickLandmark(null);
        setExtraAlign((prev) =>
          prev.activePickSlot || prev.brushMode !== 'off'
            ? { ...prev, activePickSlot: null, brushMode: 'off' }
            : prev
        );
        setGumball((prev) => ({
          ...prev,
          mode: prev.mode === 'translate' ? 'off' : 'translate',
        }));
      } else if (e.key === 'r' || e.key === 'R') {
        setActivePickLandmark(null);
        setExtraAlign((prev) =>
          prev.activePickSlot || prev.brushMode !== 'off'
            ? { ...prev, activePickSlot: null, brushMode: 'off' }
            : prev
        );
        setGumball((prev) => ({
          ...prev,
          mode: prev.mode === 'rotate' ? 'off' : 'rotate',
        }));
      } else if (e.key === 'Escape') {
        setActivePickLandmark(null);
        setExtraAlign((prev) =>
          prev.activePickSlot || prev.brushMode !== 'off'
            ? { ...prev, activePickSlot: null, brushMode: 'off' }
            : prev
        );
        setGumball((prev) => (prev.mode !== 'off' ? { ...prev, mode: 'off' } : prev));
        setImportModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Switch Articulator STL Preset (updates condylar default SCI/Bennett automatically)
  const handleSelectPreset = useCallback((id: ArticulatorPresetId) => {
    setSelectedPresetId(id);
    const found = ARTICULATOR_PRESETS.find((p) => p.id === id);
    if (found) {
      setKinematics((prev) => ({
        ...prev,
        sciDeg: found.defaultSciDeg,
        bennettDeg: found.defaultBennettDeg,
      }));
    }
    setAnalysisVersion((v) => v + 1);
  }, []);

  // Import Custom Upper STL -> Load directly onto the selected articulator's fixed Bonwill guide reference
  const handleImportUpperStl = useCallback(
    async (file: File) => {
      const buf = await file.arrayBuffer();
      const baseHex = parseInt(archColors.upper.replace('#', ''), 16) || 0xf2ede2;
      const geom = parseStlArrayBuffer(buf, baseHex);
      upperGeometry.dispose();

      const detected = autoDetectArchLandmarks(geom, 'upper');
      setUpperGeometry(geom);
      setLandmarksByArch((prev) => ({ ...prev, upper: detected }));
      setModelInfo((prev) => ({
        ...prev,
        upperName: file.name,
        upperTriangles: triangleCountOf(geom),
        isCustomUpper: true,
      }));
      // Reset manual Gumball offsets and mount directly at the fixed Bonwill guide reference position
      setGumball((prev) => ({
        ...prev,
        upper: { pos: { x: 0, y: 0, z: 0 }, rotDeg: { x: 0, y: 0, z: 0 } },
        lower: { pos: { x: 0, y: 0, z: 0 }, rotDeg: { x: 0, y: 0, z: 0 } },
      }));
      setIsMounted(true);
      setActiveStep('landmarks');
      setVisibility((prev) => ({
        ...prev,
        showUpper: true,
        showLandmarks: true,
        showBonwillGuide: true,
        archView: prev.showLower ? 'both' : 'upper-only',
      }));
      setAnalysisVersion((v) => v + 1);
    },
    [upperGeometry, archColors.upper]
  );

  // Import Custom Lower STL -> Load directly onto the selected articulator's fixed Bonwill guide reference
  const handleImportLowerStl = useCallback(
    async (file: File) => {
      const buf = await file.arrayBuffer();
      const baseHex = parseInt(archColors.lower.replace('#', ''), 16) || 0xebe5d8;
      const geom = parseStlArrayBuffer(buf, baseHex);
      lowerGeometry.dispose();

      const detectedLower = autoDetectArchLandmarks(geom, 'lower');
      setLowerGeometry(geom);
      setLandmarksByArch((prev) => ({ ...prev, lower: detectedLower }));
      setModelInfo((prev) => ({
        ...prev,
        lowerName: file.name,
        lowerTriangles: triangleCountOf(geom),
        isCustomLower: true,
      }));
      setGumball((prev) => ({
        ...prev,
        upper: { pos: { x: 0, y: 0, z: 0 }, rotDeg: { x: 0, y: 0, z: 0 } },
        lower: { pos: { x: 0, y: 0, z: 0 }, rotDeg: { x: 0, y: 0, z: 0 } },
      }));
      setIsMounted(true);
      setVisibility((prev) => ({
        ...prev,
        showLower: true,
        showBonwillGuide: true,
        archView: prev.showUpper ? 'both' : 'lower-only',
      }));
      setAnalysisVersion((v) => v + 1);
    },
    [lowerGeometry, archColors.lower]
  );

  // Unified Extra Scan STL Importer (Facial, CT, Extra Upper, Extra Lower)
  const handleImportExtraScanStl = useCallback(
    async (key: ExtraScanKey, file: File) => {
      const buf = await file.arrayBuffer();
      const baseHex = parseInt(extraConfigs[key].color.replace('#', ''), 16) || 0xd8ccb8;
      const geom = parseStlArrayBuffer(buf, baseHex);

      extraGeometries[key]?.dispose();
      setExtraGeometries((prev) => ({ ...prev, [key]: geom }));
      setExtraConfigs((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          rotateZUp: false,
          followUpper: false,
          linked: true,
          alignMatrix: null,
          gumballMatrix: null,
          rmsErrorMm: null,
        },
      }));
      setGumball((prev) => ({
        ...prev,
        extra: { ...prev.extra, [key]: makeZeroOffset() },
      }));

      const tris = triangleCountOf(geom);
      setModelInfo((prev) => {
        if (key === 'facial') {
          return { ...prev, facialScanName: file.name, facialScanTriangles: tris };
        }
        if (key === 'ct') {
          return { ...prev, ctScanName: file.name, ctScanTriangles: tris };
        }
        if (key === 'extraUpper') {
          return { ...prev, extraUpperScanName: file.name, extraUpperScanTriangles: tris };
        }
        return { ...prev, extraLowerScanName: file.name, extraLowerScanTriangles: tris };
      });

      setVisibility((prev) => {
        if (key === 'facial') {
          return {
            ...prev,
            showFacialScan: true,
            facialScanOpacity: prev.facialScanOpacity <= 0.05 ? 0.45 : prev.facialScanOpacity,
          };
        }
        if (key === 'ct') {
          return {
            ...prev,
            showCtScan: true,
            ctScanOpacity: prev.ctScanOpacity <= 0.05 ? 0.5 : prev.ctScanOpacity,
          };
        }
        if (key === 'extraUpper') {
          return {
            ...prev,
            showExtraUpper: true,
            extraUpperOpacity: prev.extraUpperOpacity <= 0.05 ? 0.85 : prev.extraUpperOpacity,
          };
        }
        return {
          ...prev,
          showExtraLower: true,
          extraLowerOpacity: prev.extraLowerOpacity <= 0.05 ? 0.85 : prev.extraLowerOpacity,
        };
      });

      setExtraAlign((prev) => ({
        ...prev,
        sourceKey: prev.sourceKey ?? key,
        brushCounts: { ...prev.brushCounts, [key]: 0 },
        ...(prev.colormapStats?.sourceKey === key
          ? { showColormap: false, colormapStats: null }
          : {}),
        ...(prev.sourceKey === key
          ? {
              sourcePoints: [null, null, null],
              brushMode: 'off',
              lastMethod: null,
              lastRmsErrorMm: null,
              lastPointErrorsMm: null,
              lastIcpIterations: null,
              lastIcpMatchedCount: null,
            }
          : {}),
      }));
    },
    [extraGeometries, extraConfigs]
  );

  const handleClearExtraScan = useCallback(
    (key: ExtraScanKey) => {
      extraGeometries[key]?.dispose();
      const remainingKeys = (['facial', 'ct', 'extraUpper', 'extraLower'] as ExtraScanKey[]).filter(
        (k) => k !== key && extraGeometries[k] !== null
      );
      setExtraGeometries((prev) => ({ ...prev, [key]: null }));
      setExtraConfigs((prev) => ({
        ...prev,
        [key]: {
          ...prev[key],
          alignMatrix: null,
          gumballMatrix: null,
          rmsErrorMm: null,
        },
      }));
      setGumball((prev) => {
        const nextExtra = { ...prev.extra, [key]: makeZeroOffset() };
        const clearedTarget = extraKeyToGumballTarget(key);
        if (prev.target === clearedTarget) {
          const fallbackTarget = remainingKeys[0]
            ? extraKeyToGumballTarget(remainingKeys[0])
            : 'both';
          return {
            ...prev,
            target: fallbackTarget,
            extra: nextExtra,
          };
        }
        return { ...prev, extra: nextExtra };
      });
      setModelInfo((prev) => {
        if (key === 'facial') {
          return { ...prev, facialScanName: null, facialScanTriangles: 0 };
        }
        if (key === 'ct') {
          return { ...prev, ctScanName: null, ctScanTriangles: 0 };
        }
        if (key === 'extraUpper') {
          return { ...prev, extraUpperScanName: null, extraUpperScanTriangles: 0 };
        }
        return { ...prev, extraLowerScanName: null, extraLowerScanTriangles: 0 };
      });
      setExtraAlign((prev) => {
        const nextBrushCounts = { ...prev.brushCounts, [key]: 0 };
        const clearCmap = prev.colormapStats?.sourceKey === key;
        if (prev.sourceKey !== key) {
          return {
            ...prev,
            brushCounts: nextBrushCounts,
            ...(clearCmap ? { showColormap: false, colormapStats: null } : {}),
          };
        }
        return {
          ...prev,
          sourceKey: remainingKeys[0] ?? null,
          sourcePoints: [null, null, null],
          activePickSlot: null,
          brushMode: 'off',
          brushCounts: nextBrushCounts,
          ...(clearCmap ? { showColormap: false, colormapStats: null } : {}),
          lastMethod: null,
          lastRmsErrorMm: null,
          lastPointErrorsMm: null,
          lastIcpIterations: null,
          lastIcpMatchedCount: null,
        };
      });
    },
    [extraGeometries]
  );

  const handleUpdateExtraScanConfig = useCallback(
    (key: ExtraScanKey, patch: Partial<ExtraScanConfig>) => {
      setExtraConfigs((prev) => ({
        ...prev,
        [key]: { ...prev[key], ...patch },
      }));
    },
    []
  );

  // OsteoVox-Style 3-Point Extra Scan <-> Articulator STL Registration Handlers
  const ensureExtraAlignSourceVisible = useCallback(
    (
      srcKey: ExtraScanKey | null,
      role: ExtraAlignPointRole,
      targetMode: ExtraAlignTargetMode = 'articulator'
    ) => {
      setVisibility((prev) => {
        const next = { ...prev };
        if (role === 'target') {
          if (targetMode === 'upper') {
            next.showUpper = true;
            next.upperOpacity = Math.max(next.upperOpacity, 0.85);
          } else if (targetMode === 'lower') {
            next.showLower = true;
            next.lowerOpacity = Math.max(next.lowerOpacity, 0.85);
          } else if (targetMode === 'articulator-and-models') {
            next.showArticulator = true;
            next.articulatorOpacity = Math.max(next.articulatorOpacity, 0.85);
            next.showUpper = true;
            next.showLower = true;
          } else {
            next.showArticulator = true;
            next.articulatorOpacity = Math.max(next.articulatorOpacity, 0.85);
          }
        } else if (srcKey === 'facial') {
          next.showFacialScan = true;
          next.facialScanOpacity = Math.max(next.facialScanOpacity, 0.45);
        } else if (srcKey === 'ct') {
          next.showCtScan = true;
          next.ctScanOpacity = Math.max(next.ctScanOpacity, 0.5);
        } else if (srcKey === 'extraUpper') {
          next.showExtraUpper = true;
          next.extraUpperOpacity = Math.max(next.extraUpperOpacity, 0.8);
        } else if (srcKey === 'extraLower') {
          next.showExtraLower = true;
          next.extraLowerOpacity = Math.max(next.extraLowerOpacity, 0.8);
        }
        return next;
      });
    },
    []
  );

  const handleChangeExtraAlignSource = useCallback((key: ExtraScanKey) => {
    setExtraAlign((prev) => ({
      ...prev,
      sourceKey: key,
      sourcePoints: [null, null, null],
      activePickSlot: null,
      brushMode: 'off',
      lastMethod: null,
      lastRmsErrorMm: null,
      lastPointErrorsMm: null,
      lastIcpIterations: null,
      lastIcpMatchedCount: null,
    }));
  }, []);

  const handleChangeExtraAlignTargetMode = useCallback(
    (mode: ExtraAlignTargetMode) => {
      ensureExtraAlignSourceVisible(null, 'target', mode);
      setExtraAlign((prev) => ({ ...prev, targetMode: mode }));
    },
    [ensureExtraAlignSourceVisible]
  );

  const handleToggleExtraLinkedAlign = useCallback(() => {
    setExtraAlign((prev) => ({ ...prev, linkedAlign: !prev.linkedAlign }));
  }, []);

  const handleArmExtraAlignPick = useCallback(
    (slot: ExtraAlignPickSlot | null) => {
      if (slot) {
        setActivePickLandmark(null);
        setGumball((prev) => (prev.mode !== 'off' ? { ...prev, mode: 'off' } : prev));
        setExtraAlign((prev) => {
          const resolvedKey =
            prev.sourceKey ??
            (['facial', 'ct', 'extraUpper', 'extraLower'] as ExtraScanKey[]).find(
              (k) => extraGeometries[k] !== null
            ) ??
            null;
          ensureExtraAlignSourceVisible(resolvedKey, slot.role, prev.targetMode);
          return { ...prev, sourceKey: resolvedKey, activePickSlot: slot, brushMode: 'off' };
        });
      } else {
        setExtraAlign((prev) => ({ ...prev, activePickSlot: null }));
      }
    },
    [extraGeometries, ensureExtraAlignSourceVisible]
  );

  const handleStartExtraAlignSequence = useCallback(() => {
    const seq: ExtraAlignPickSlot[] = [
      { role: 'source', index: 0 },
      { role: 'target', index: 0 },
      { role: 'source', index: 1 },
      { role: 'target', index: 1 },
      { role: 'source', index: 2 },
      { role: 'target', index: 2 },
    ];
    const firstMissing =
      seq.find((s) =>
        s.role === 'source'
          ? !extraAlign.sourcePoints[s.index]
          : !extraAlign.targetPoints[s.index]
      ) ?? seq[0];
    handleArmExtraAlignPick(firstMissing);
  }, [extraAlign.sourcePoints, extraAlign.targetPoints, handleArmExtraAlignPick]);

  const handlePickExtraAlignPoint = useCallback(
    (role: ExtraAlignPointRole, index: ExtraAlignPointIndex, pos: Vec3) => {
      setExtraAlign((prev) => {
        const nextSource = [...prev.sourcePoints] as [Vec3 | null, Vec3 | null, Vec3 | null];
        const nextTarget = [...prev.targetPoints] as [Vec3 | null, Vec3 | null, Vec3 | null];
        if (role === 'source') nextSource[index] = pos;
        else nextTarget[index] = pos;

        // OsteoVox paired auto-advance: S1 -> T1 -> S2 -> T2 -> S3 -> T3
        const seq: ExtraAlignPickSlot[] = [
          { role: 'source', index: 0 },
          { role: 'target', index: 0 },
          { role: 'source', index: 1 },
          { role: 'target', index: 1 },
          { role: 'source', index: 2 },
          { role: 'target', index: 2 },
        ];
        const curPos = seq.findIndex((s) => s.role === role && s.index === index);
        const isMissing = (s: ExtraAlignPickSlot) =>
          s.role === 'source' ? !nextSource[s.index] : !nextTarget[s.index];
        const nextSlot =
          seq.slice(curPos + 1).find(isMissing) ?? seq.find(isMissing) ?? null;

        if (nextSlot) {
          ensureExtraAlignSourceVisible(prev.sourceKey, nextSlot.role, prev.targetMode);
        }

        return {
          ...prev,
          sourcePoints: nextSource,
          targetPoints: nextTarget,
          activePickSlot: nextSlot,
          lastMethod: null,
          lastRmsErrorMm: null,
          lastPointErrorsMm: null,
          lastIcpIterations: null,
          lastIcpMatchedCount: null,
        };
      });
    },
    [ensureExtraAlignSourceVisible]
  );

  const handleExecuteExtraAlign = useCallback((): boolean => {
    const result = viewportRef.current?.computeExtraScan3PointAlignment();
    if (!result) return false;

    setExtraConfigs((prev) => {
      const next = { ...prev };
      for (const [k, matArr] of Object.entries(result.alignedMatrices)) {
        const scanKey = k as ExtraScanKey;
        if (matArr) {
          next[scanKey] = {
            ...next[scanKey],
            alignMatrix: matArr,
            gumballMatrix: null,
            followUpper: false,
            rmsErrorMm: result.rmsErrorMm,
          };
        }
      }
      return next;
    });

    setGumball((prev) => {
      const nextExtra = { ...prev.extra };
      for (const k of Object.keys(result.alignedMatrices)) {
        nextExtra[k as ExtraScanKey] = makeZeroOffset();
      }
      return { ...prev, extra: nextExtra };
    });

    setExtraAlign((prev) => ({
      ...prev,
      activePickSlot: null,
      brushMode: 'off',
      showColormap: result.colormapStats !== null,
      colormapStats: result.colormapStats,
      lastMethod: '3-point',
      lastRmsErrorMm: result.rmsErrorMm,
      lastPointErrorsMm: result.pointErrorsMm,
      lastIcpIterations: null,
      lastIcpMatchedCount: null,
    }));
    return true;
  }, []);

  const handleClearExtraAlignPoints = useCallback(() => {
    setExtraAlign((prev) => ({
      ...prev,
      sourcePoints: [null, null, null],
      targetPoints: [null, null, null],
      activePickSlot: null,
      lastMethod: null,
      lastRmsErrorMm: null,
      lastPointErrorsMm: null,
      lastIcpIterations: null,
      lastIcpMatchedCount: null,
    }));
  }, []);

  const handleResetExtraScanAlignment = useCallback(() => {
    const allKeys: ExtraScanKey[] = ['facial', 'ct', 'extraUpper', 'extraLower'];
    const srcKey = extraAlign.sourceKey;
    const resetAllLinked =
      extraAlign.linkedAlign && (!srcKey || extraConfigs[srcKey].linked);
    const resetKeys = allKeys.filter((k) =>
      resetAllLinked ? extraConfigs[k].linked : k === srcKey
    );

    setExtraConfigs((prev) => {
      const next = { ...prev };
      for (const k of resetKeys) {
        next[k] = {
          ...next[k],
          alignMatrix: null,
          gumballMatrix: null,
          rmsErrorMm: null,
        };
      }
      return next;
    });
    setGumball((prev) => {
      const nextExtra = { ...prev.extra };
      for (const k of resetKeys) {
        nextExtra[k] = makeZeroOffset();
      }
      return { ...prev, extra: nextExtra };
    });
    for (const k of resetKeys) {
      viewportRef.current?.clearExtraDeviationMap(k);
    }
    setExtraAlign((prev) => {
      const clearCmap =
        prev.colormapStats !== null && resetKeys.includes(prev.colormapStats.sourceKey);
      return {
        ...prev,
        ...(clearCmap ? { showColormap: false, colormapStats: null } : {}),
        lastMethod: null,
        lastRmsErrorMm: null,
        lastPointErrorsMm: null,
        lastIcpIterations: null,
        lastIcpMatchedCount: null,
      };
    });
  }, [extraAlign.linkedAlign, extraAlign.sourceKey, extraConfigs]);

  const handleChangeExtraBrushMode = useCallback(
    (mode: ExtraBrushMode) => {
      if (mode !== 'off') {
        setActivePickLandmark(null);
        setGumball((prev) => (prev.mode !== 'off' ? { ...prev, mode: 'off' } : prev));
        setKinematics((prev) => (prev.isPlaying ? { ...prev, isPlaying: false } : prev));
        setExtraAlign((prev) => {
          const resolvedKey =
            prev.sourceKey ??
            (['facial', 'ct', 'extraUpper', 'extraLower'] as ExtraScanKey[]).find(
              (k) => extraGeometries[k] !== null
            ) ??
            null;
          if (!resolvedKey) return { ...prev, brushMode: 'off' };
          ensureExtraAlignSourceVisible(resolvedKey, 'source');
          return {
            ...prev,
            sourceKey: resolvedKey,
            activePickSlot: null,
            brushMode: mode,
          };
        });
      } else {
        setExtraAlign((prev) =>
          prev.brushMode !== 'off' ? { ...prev, brushMode: 'off' } : prev
        );
      }
    },
    [extraGeometries, ensureExtraAlignSourceVisible]
  );

  const handleChangeExtraBrushRadius = useCallback((radiusMm: number) => {
    const clamped = Math.max(1, Math.min(25, radiusMm));
    setExtraAlign((prev) => ({ ...prev, brushRadiusMm: clamped }));
  }, []);

  const handleExtraBrushCountChange = useCallback((key: ExtraScanKey, count: number) => {
    setExtraAlign((prev) => {
      if (prev.brushCounts[key] === count) return prev;
      return {
        ...prev,
        brushCounts: { ...prev.brushCounts, [key]: count },
      };
    });
  }, []);

  const handleClearExtraBrush = useCallback((key: ExtraScanKey) => {
    viewportRef.current?.clearExtraBrushMask(key);
    setExtraAlign((prev) => ({
      ...prev,
      brushCounts: { ...prev.brushCounts, [key]: 0 },
      brushMode: prev.brushMode === 'erase' ? 'off' : prev.brushMode,
    }));
  }, []);

  const handleExecuteExtraIcp = useCallback(
    (
      useBrushRoi: boolean,
      options?: { keepBrushMode?: boolean; liveMode?: boolean }
    ): boolean => {
      const result = viewportRef.current?.computeExtraScanIcpAlignment(
        useBrushRoi,
        options?.liveMode ?? false
      );
      if (!result) return false;

      setExtraConfigs((prev) => {
        const next = { ...prev };
        for (const [k, matArr] of Object.entries(result.alignedMatrices)) {
          const scanKey = k as ExtraScanKey;
          if (matArr) {
            next[scanKey] = {
              ...next[scanKey],
              alignMatrix: matArr,
              gumballMatrix: null,
              followUpper: false,
              rmsErrorMm: result.rmsErrorMm,
            };
          }
        }
        return next;
      });

      setGumball((prev) => {
        const nextExtra = { ...prev.extra };
        for (const k of Object.keys(result.alignedMatrices)) {
          nextExtra[k as ExtraScanKey] = makeZeroOffset();
        }
        return { ...prev, extra: nextExtra };
      });

      setExtraAlign((prev) => ({
        ...prev,
        activePickSlot: null,
        brushMode: options?.keepBrushMode ? prev.brushMode : 'off',
        showColormap: result.colormapStats !== null,
        colormapStats: result.colormapStats,
        lastMethod: result.usedBrushRoi ? 'icp-brush' : 'icp-full',
        lastRmsErrorMm: result.rmsErrorMm,
        lastPointErrorsMm: null,
        lastIcpIterations: result.iterations,
        lastIcpMatchedCount: result.matchedCount,
      }));
      return true;
    },
    []
  );

  const handleLiveBrushIcp = useCallback(() => {
    handleExecuteExtraIcp(true, { keepBrushMode: true, liveMode: true });
  }, [handleExecuteExtraIcp]);

  const handleToggleExtraColormap = useCallback(() => {
    setExtraAlign((prev) => {
      if (!prev.colormapStats) return prev;
      const nextShow = !prev.showColormap;
      return {
        ...prev,
        showColormap: nextShow,
        brushMode: nextShow ? 'off' : prev.brushMode,
      };
    });
  }, []);

  const handleChangeExtraColormapRange = useCallback((rangeMm: number) => {
    const clamped = Math.max(0.25, Math.min(10, rangeMm));
    setExtraAlign((prev) => ({ ...prev, colormapRangeMm: clamped }));
  }, []);

  const handleExportSingleStl = useCallback((target: ExportItemKey): boolean => {
    return viewportRef.current?.exportSingleStl(target) ?? false;
  }, []);

  const handleExportAllZip = useCallback(async (): Promise<number> => {
    if (!viewportRef.current) return 0;
    return viewportRef.current.exportAllZip();
  }, []);

  // Import New Articulator STL for immediate 3D preview (ready to replace any default preset & permanently save)
  const handleImportArticulatorStl = useCallback(
    async (file: File) => {
      const buf = await file.arrayBuffer();
      const geom = parseStlArrayBuffer(buf, 0x94a3b8);
      geom.computeBoundingBox();
      const size = new THREE.Vector3();
      geom.boundingBox?.getSize(size);
      const autoRotateZUp = size.z > size.y * 1.15;

      stagedCustomArticulator?.geometry.dispose();
      setStagedCustomArticulator({
        geometry: geom,
        buffer: buf,
        filename: file.name,
        rotateZUp: autoRotateZUp,
      });
      setModelInfo((prev) => ({
        ...prev,
        customArticulatorName: file.name,
      }));
      setVisibility((prev) => ({
        ...prev,
        showArticulator: true,
        articulatorOpacity: Math.max(prev.articulatorOpacity, 0.9),
      }));
      setSelectedPresetId('custom');
    },
    [stagedCustomArticulator]
  );

  const handleToggleCustomRotateZUp = useCallback(() => {
    setStagedCustomArticulator((prev) =>
      prev ? { ...prev, rotateZUp: !prev.rotateZUp } : prev
    );
  }, []);

  // Commit the staged custom articulator STL to permanently replace a chosen default preset
  const handleCommitCustomToPreset = useCallback(
    async (
      targetPresetId: ArticulatorPresetId,
      displayName?: string
    ): Promise<'server' | 'local'> => {
      if (!stagedCustomArticulator) {
        throw new Error(
          pick(
            '먼저 새 교합기 STL 파일을 불러와 주세요.',
            'Please import a new articulator STL file first.'
          )
        );
      }
      const { buffer, filename, rotateZUp } = stagedCustomArticulator;
      const clonedGeom = stagedCustomArticulator.geometry.clone();

      const storageSource = await savePresetStl({
        presetId: targetPresetId,
        filename,
        displayName,
        buffer,
        rotateZUp,
        savedAt: Date.now(),
      });

      setPresetOverrides((prev) => {
        prev[targetPresetId]?.geometry.dispose();
        return {
          ...prev,
          [targetPresetId]: {
            geometry: clonedGeom,
            buffer,
            filename,
            displayName,
            rotateZUp,
            storageSource,
          },
        };
      });

      // Also persist the currently positioned Bonwill guide coordinates onto the target articulator preset
      const fixedOffset = { ...liveBonwillOffset };
      await saveBonwillOffset(targetPresetId, fixedOffset);
      setBonwillOffsets((prev) => ({ ...prev, [targetPresetId]: fixedOffset }));
      if (Math.abs(activeModelDeltaY) > 1e-4) {
        setGumball((prev) => ({
          ...prev,
          upper: {
            ...prev.upper,
            pos: {
              ...prev.upper.pos,
              y: Number((prev.upper.pos.y - activeModelDeltaY).toFixed(2)),
            },
          },
          lower: {
            ...prev.lower,
            pos: {
              ...prev.lower.pos,
              y: Number((prev.lower.pos.y - activeModelDeltaY).toFixed(2)),
            },
          },
        }));
      }

      stagedCustomArticulator.geometry.dispose();
      setStagedCustomArticulator(null);
      setModelInfo((prev) => ({ ...prev, customArticulatorName: null }));
      handleSelectPreset(targetPresetId);
      return storageSource;
    },
    [stagedCustomArticulator, handleSelectPreset, liveBonwillOffset, activeModelDeltaY]
  );

  // Replace a specific built-in Articulator Preset (e.g. PROTARevo 7) directly with an uploaded STL file
  const handleReplacePresetStl = useCallback(
    async (
      presetId: ArticulatorPresetId,
      file: File
    ): Promise<'server' | 'local'> => {
      const buf = await file.arrayBuffer();
      const geom = parseStlArrayBuffer(buf, 0x94a3b8);

      geom.computeBoundingBox();
      const size = new THREE.Vector3();
      geom.boundingBox?.getSize(size);
      const autoRotateZUp = size.z > size.y * 1.15;

      const storageSource = await savePresetStl({
        presetId,
        filename: file.name,
        buffer: buf,
        rotateZUp: autoRotateZUp,
        savedAt: Date.now(),
      });

      setPresetOverrides((prev) => {
        prev[presetId]?.geometry.dispose();
        return {
          ...prev,
          [presetId]: {
            geometry: geom,
            buffer: buf,
            filename: file.name,
            rotateZUp: autoRotateZUp,
            storageSource,
          },
        };
      });

      setVisibility((prev) => ({
        ...prev,
        showArticulator: true,
        articulatorOpacity: Math.max(prev.articulatorOpacity, 0.9),
      }));
      handleSelectPreset(presetId);
      return storageSource;
    },
    [handleSelectPreset]
  );

  const handleTogglePresetRotateZUp = useCallback((presetId: ArticulatorPresetId) => {
    setPresetOverrides((prev) => {
      const cur = prev[presetId];
      if (!cur) return prev;
      const nextRotate = !cur.rotateZUp;
      void updatePresetStlMeta(
        presetId,
        { rotateZUp: nextRotate },
        {
          presetId,
          filename: cur.filename,
          displayName: cur.displayName,
          buffer: cur.buffer,
          rotateZUp: nextRotate,
          savedAt: Date.now(),
          storageSource: cur.storageSource,
        }
      );
      return {
        ...prev,
        [presetId]: { ...cur, rotateZUp: nextRotate },
      };
    });
  }, []);

  const handleResetPresetStl = useCallback((presetId: ArticulatorPresetId) => {
    setPresetOverrides((prev) => {
      const cur = prev[presetId];
      if (!cur) return prev;
      cur.geometry.dispose();
      const next = { ...prev };
      delete next[presetId];
      return next;
    });
    void deletePresetStl(presetId);
  }, []);

  // Fine-tune Bonwill guide X/Y/Z coordinates directly on the active articulator
  const handleChangeBonwillAxis = useCallback(
    (axis: 'x' | 'y' | 'z', value: number) => {
      const nextBaseVal = axis === 'y' ? Number((value - activeModelDeltaY).toFixed(2)) : Number(value.toFixed(2));
      if (selectedPresetId === 'custom') {
        setStagedBonwillOffset((prev) => ({ ...prev, [axis]: nextBaseVal }));
        return;
      }
      setBonwillOffsets((prev) => {
        const cur = prev[selectedPresetId] ?? DEFAULT_BONWILL_OFFSET;
        return {
          ...prev,
          [selectedPresetId]: { ...cur, [axis]: nextBaseVal },
        };
      });
    },
    [selectedPresetId, activeModelDeltaY]
  );

  // Permanently lock the current Bonwill guide coordinates onto the selected articulator STL preset
  const handleLockBonwillOffset = useCallback(async (): Promise<'server' | 'local'> => {
    const fixed: Vec3 = {
      x: Number(liveBonwillOffset.x.toFixed(2)),
      y: Number(liveBonwillOffset.y.toFixed(2)),
      z: Number(liveBonwillOffset.z.toFixed(2)),
    };

    let source: 'server' | 'local' = 'local';
    if (selectedPresetId === 'custom') {
      setStagedBonwillOffset(fixed);
    } else {
      source = await saveBonwillOffset(selectedPresetId, fixed);
      setBonwillOffsets((prev) => ({
        ...prev,
        [selectedPresetId]: fixed,
      }));
    }

    // Absorb active vertical Gumball offset cleanly into the permanently fixed Bonwill coordinate (zero jump)
    if (Math.abs(activeModelDeltaY) > 1e-4) {
      setGumball((prev) => ({
        ...prev,
        upper: {
          ...prev.upper,
          pos: {
            ...prev.upper.pos,
            y: Number((prev.upper.pos.y - activeModelDeltaY).toFixed(2)),
          },
        },
        lower: {
          ...prev.lower,
          pos: {
            ...prev.lower.pos,
            y: Number((prev.lower.pos.y - activeModelDeltaY).toFixed(2)),
          },
        },
      }));
    }
    return source;
  }, [selectedPresetId, liveBonwillOffset, activeModelDeltaY]);

  // Restore selected articulator's Bonwill guide coordinates to default
  const handleResetBonwillOffset = useCallback(async () => {
    if (selectedPresetId === 'custom') {
      setStagedBonwillOffset(DEFAULT_BONWILL_OFFSET);
      return;
    }
    await deleteBonwillOffset(selectedPresetId);
    setBonwillOffsets((prev) => {
      const next = { ...prev };
      delete next[selectedPresetId];
      return next;
    });
  }, [selectedPresetId]);

  // Handle Workflow Step Switching
  const handleSelectStep = useCallback(
    (step: WorkflowStep) => {
      setActiveStep(step);
      setDockCollapsed(false);
      if (step !== 'landmarks') {
        setActivePickLandmark(null);
      }
      if (step === 'landmarks') {
        setVisibility((prev) => ({
          ...prev,
          showUpper: alignArch === 'upper' ? true : prev.showUpper,
          showLower: alignArch === 'lower' ? true : prev.showLower,
          showLandmarks: true,
        }));
      } else if (step === 'mounting') {
        setVisibility((prev) => ({
          ...prev,
          showUpper: true,
          showLower: true,
          archView: 'both',
          showArticulator: true,
        }));
      } else if (step === 'occlusion') {
        if (occlusionMode === 'off') {
          setOcclusionMode('static-icp');
        }
        setKinematics((prev) => ({ ...prev, isPlaying: false }));
      }
    },
    [occlusionMode, alignArch]
  );

  // Switch Reference Alignment Arch (Upper vs Lower)
  const handleChangeAlignArch = useCallback((arch: AlignArch) => {
    setAlignArch(arch);
    setActivePickLandmark(null);
    setVisibility((prev) => ({
      ...prev,
      showUpper: arch === 'upper' ? true : prev.showUpper,
      showLower: arch === 'lower' ? true : prev.showLower,
      showLandmarks: true,
    }));
  }, []);

  // Handle Landmark Click on 3D Reference Arch Mesh (Upper or Lower)
  const handlePickLandmark = useCallback(
    (key: LandmarkKey, localPos: Vec3) => {
      setLandmarksByArch((prev) => {
        const nextArchSet = { ...prev[alignArch], [key]: localPos };
        // Auto-advance to the next unpicked landmark in clinical sequence
        const seq: LandmarkKey[] =
          alignMode === '4-point'
            ? ['molar16', 'molar26', 'incisor11', 'incisor21']
            : ['molar16', 'molar26', 'incisor11'];
        const curIdx = seq.indexOf(key);
        const nextMissing =
          seq.slice(curIdx + 1).find((k) => !nextArchSet[k]) ??
          seq.find((k) => !nextArchSet[k]) ??
          null;
        setActivePickLandmark(nextMissing);
        if (!nextMissing) {
          setDockCollapsed(false);
        }
        return { ...prev, [alignArch]: nextArchSet };
      });
    },
    [alignMode, alignArch]
  );

  // Auto-detect landmarks on currently active reference arch STL (upper or lower)
  const handleAutoDetectLandmarks = useCallback(() => {
    const targetGeom = alignArch === 'lower' ? lowerGeometry : upperGeometry;
    const detected = autoDetectArchLandmarks(targetGeom, alignArch);
    setLandmarksByArch((prev) => ({ ...prev, [alignArch]: detected }));
    setActivePickLandmark(null);
  }, [upperGeometry, lowerGeometry, alignArch]);

  // Clear all picked landmarks for active reference arch
  const handleClearLandmarks = useCallback(() => {
    setLandmarksByArch((prev) => ({
      ...prev,
      [alignArch]: { molar16: null, molar26: null, incisor11: null, incisor21: null },
    }));
    setActivePickLandmark('molar16');
  }, [alignArch]);

  // Execute Auto-Align & Animated Mounting Simulation
  const handleRunAutoMount = useCallback(() => {
    setActivePickLandmark(null);
    setIsMounted(true);
    setVisibility((prev) => ({
      ...prev,
      showUpper: true,
      showLower: true,
      archView: 'both',
      showArticulator: true,
      articulatorOpacity: Math.max(prev.articulatorOpacity, 0.85),
      showBonwillGuide: true,
    }));
    setKinematics((prev) => ({
      ...prev,
      openingDeg: 0,
      protrusionMm: 0,
      laterotrusionMm: 0,
      isPlaying: false,
    }));
    setMountAnimToken((t) => t + 1);
    setActiveStep('mounting');
    viewportRef.current?.focusCameraPreset('perspective');
  }, []);

  // Quick Upper Occlusal View for convenient maxillary landmark picking
  const handleQuickUpperOcclusalView = useCallback(() => {
    setVisibility((prev) => ({
      ...prev,
      showUpper: true,
      showLower: false,
      showArticulator: false,
      archView: 'upper-only',
      showLandmarks: true,
    }));
    viewportRef.current?.focusCameraPreset('upper-occlusal');
  }, []);

  // Quick Lower Occlusal View for convenient mandibular landmark picking
  const handleQuickLowerOcclusalView = useCallback(() => {
    setVisibility((prev) => ({
      ...prev,
      showUpper: false,
      showLower: true,
      showArticulator: false,
      archView: 'lower-only',
      showLandmarks: true,
    }));
    viewportRef.current?.focusCameraPreset('lower-occlusal');
  }, []);

  // Camera Preset Selection (automatically isolates arch for occlusal surface inspection!)
  const handleSelectCameraPreset = useCallback((cam: CameraPreset) => {
    if (cam === 'upper-occlusal') {
      setVisibility((prev) => ({
        ...prev,
        showUpper: true,
        showLower: false,
        showArticulator: false,
        archView: 'upper-only',
      }));
    } else if (cam === 'lower-occlusal') {
      setVisibility((prev) => ({
        ...prev,
        showUpper: false,
        showLower: true,
        showArticulator: false,
        archView: 'lower-only',
      }));
    } else {
      setVisibility((prev) => ({
        ...prev,
        showUpper: true,
        showLower: true,
        showArticulator: true,
        archView: 'both',
      }));
    }
    viewportRef.current?.focusCameraPreset(cam);
  }, []);

  // Isolated Arch Inspection View from Step 4 Occlusion tab
  const handleSetArchInspectionView = useCallback((view: ArchViewMode) => {
    if (view === 'upper-only') {
      setVisibility((prev) => ({
        ...prev,
        showUpper: true,
        showLower: false,
        showArticulator: false,
        archView: view,
      }));
      viewportRef.current?.focusCameraPreset('upper-occlusal');
    } else if (view === 'lower-only') {
      setVisibility((prev) => ({
        ...prev,
        showUpper: false,
        showLower: true,
        showArticulator: false,
        archView: view,
      }));
      viewportRef.current?.focusCameraPreset('lower-occlusal');
    } else {
      setVisibility((prev) => ({
        ...prev,
        showUpper: true,
        showLower: true,
        showArticulator: true,
        archView: view,
      }));
      viewportRef.current?.focusCameraPreset('perspective');
    }
  }, []);

  // Focus 3D camera directly onto an occlusal interference hotspot
  const handleFocusHotspot = useCallback((hs: InterferenceHotspot) => {
    setVisibility((prev) => ({
      ...prev,
      articulatorOpacity: Math.min(prev.articulatorOpacity, 0.35),
    }));
    viewportRef.current?.focusWorldPoint(hs.position);
  }, []);

  const handleUpdateKinematics = useCallback((patch: Partial<KinematicState>) => {
    setKinematics((prev) => ({ ...prev, ...patch }));
    const startsMovement =
      patch.isPlaying === true ||
      (patch.protrusionMm !== undefined && Math.abs(patch.protrusionMm) >= 0.05) ||
      (patch.laterotrusionMm !== undefined && Math.abs(patch.laterotrusionMm) >= 0.05);
    if (startsMovement) {
      setOcclusionMode((prevMode) => (prevMode === 'off' ? 'static-icp' : prevMode));
    }
  }, []);

  const handleResetKinematics = useCallback(() => {
    setKinematics((prev) => ({
      ...prev,
      openingDeg: 0,
      protrusionMm: 0,
      laterotrusionMm: 0,
      isPlaying: false,
    }));
    setAnalysisVersion((v) => v + 1);
  }, []);

  const handleUpdateVisibility = useCallback((patch: Partial<VisibilityState>) => {
    setVisibility((prev) => {
      const next: VisibilityState = { ...prev, ...patch };
      if (patch.showUpper === true && next.upperOpacity <= 0.05) {
        next.upperOpacity = 1;
      }
      if (patch.showLower === true && next.lowerOpacity <= 0.05) {
        next.lowerOpacity = 1;
      }
      if (patch.showArticulator === true && next.articulatorOpacity <= 0.05) {
        next.articulatorOpacity = 1;
      }
      if (patch.showFacialScan === true && next.facialScanOpacity <= 0.05) {
        next.facialScanOpacity = 0.45;
      }
      if (patch.showCtScan === true && next.ctScanOpacity <= 0.05) {
        next.ctScanOpacity = 0.5;
      }
      if (patch.showExtraUpper === true && next.extraUpperOpacity <= 0.05) {
        next.extraUpperOpacity = 0.85;
      }
      if (patch.showExtraLower === true && next.extraLowerOpacity <= 0.05) {
        next.extraLowerOpacity = 0.85;
      }
      if (patch.showCentricContacts === true && next.centricContactOpacity <= 0.02) {
        next.centricContactOpacity = 1;
      }
      if (
        patch.showLeftLaterotrusionContacts === true &&
        next.leftLaterotrusionContactOpacity <= 0.02
      ) {
        next.leftLaterotrusionContactOpacity = 1;
      }
      if (
        patch.showRightLaterotrusionContacts === true &&
        next.rightLaterotrusionContactOpacity <= 0.02
      ) {
        next.rightLaterotrusionContactOpacity = 1;
      }
      if (patch.showProtrusionContacts === true && next.protrusionContactOpacity <= 0.02) {
        next.protrusionContactOpacity = 1;
      }
      if (patch.showUpper !== undefined || patch.showLower !== undefined) {
        if (next.showUpper && !next.showLower) next.archView = 'upper-only';
        else if (!next.showUpper && next.showLower) next.archView = 'lower-only';
        else next.archView = 'both';
      }
      return next;
    });
  }, []);
  updateVisibilityRef.current = handleUpdateVisibility;

  const handleChangeArchColors = useCallback((patch: Partial<ArchColorState>) => {
    setArchColors((prev) => ({ ...prev, ...patch }));
  }, []);

  // Gumball Handlers
  const handleChangeGumballMode = useCallback((mode: GumballMode) => {
    if (mode !== 'off') {
      setActivePickLandmark(null);
      setExtraAlign((prev) =>
        prev.activePickSlot || prev.brushMode !== 'off'
          ? { ...prev, activePickSlot: null, brushMode: 'off' }
          : prev
      );
      setKinematics((prev) => ({ ...prev, isPlaying: false }));
    }
    setGumball((prev) => ({ ...prev, mode }));
  }, []);

  const handleChangeGumballTarget = useCallback((target: GumballTarget) => {
    setGumball((prev) => ({ ...prev, target }));
  }, []);

  const handleGumballTransformChange = useCallback(
    (upper: ArchTransformOffset, lower: ArchTransformOffset) => {
      setGumball((prev) => ({ ...prev, upper, lower }));
    },
    []
  );

  const handleExtraGumballTransformChange = useCallback(
    (updates: Partial<Record<ExtraScanKey, ExtraScanGumballDelta>>) => {
      setExtraConfigs((prev) => {
        const next = { ...prev };
        for (const [k, u] of Object.entries(updates)) {
          const scanKey = k as ExtraScanKey;
          if (u) {
            next[scanKey] = {
              ...next[scanKey],
              gumballMatrix: u.gumballMatrix,
            };
          }
        }
        return next;
      });
      setGumball((prev) => {
        const nextExtra = { ...prev.extra };
        for (const [k, u] of Object.entries(updates)) {
          const scanKey = k as ExtraScanKey;
          if (!u) continue;
          const cur = nextExtra[scanKey] ?? ZERO_TRANSFORM_OFFSET;
          nextExtra[scanKey] = {
            pos: {
              x: Number((cur.pos.x + u.deltaPos.x).toFixed(2)),
              y: Number((cur.pos.y + u.deltaPos.y).toFixed(2)),
              z: Number((cur.pos.z + u.deltaPos.z).toFixed(2)),
            },
            rotDeg: {
              x: Number((cur.rotDeg.x + u.deltaRotDeg.x).toFixed(1)),
              y: Number((cur.rotDeg.y + u.deltaRotDeg.y).toFixed(1)),
              z: Number((cur.rotDeg.z + u.deltaRotDeg.z).toFixed(1)),
            },
          };
        }
        return { ...prev, extra: nextExtra };
      });
    },
    []
  );

  const handleActivateExtraGumball = useCallback(
    (key: ExtraScanKey) => {
      setActivePickLandmark(null);
      setExtraAlign((prev) =>
        prev.activePickSlot || prev.brushMode !== 'off'
          ? { ...prev, activePickSlot: null, brushMode: 'off' }
          : prev
      );
      setKinematics((prev) => ({ ...prev, isPlaying: false }));
      ensureExtraAlignSourceVisible(key, 'source');
      setGumball((prev) => ({
        ...prev,
        target: extraKeyToGumballTarget(key),
        mode: prev.mode === 'off' ? 'translate' : prev.mode,
      }));
    },
    [ensureExtraAlignSourceVisible]
  );

  const handleUpdateGumballOffset = useCallback(
    (axis: 'x' | 'y' | 'z', kind: 'pos' | 'rotDeg', value: number) => {
      const targetExtraKey = gumballTargetToExtraKey(gumball.target);
      if (targetExtraKey) {
        const curVal = gumball.extra[targetExtraKey][kind][axis];
        const delta = value - curVal;
        if (Math.abs(delta) < 1e-6) return;

        const nextMatrices = viewportRef.current?.applyExtraGumballStep(
          targetExtraKey,
          axis,
          kind,
          delta
        );
        if (!nextMatrices) return;

        const movedKeys = Object.keys(nextMatrices) as ExtraScanKey[];
        setExtraConfigs((prev) => {
          const next = { ...prev };
          for (const k of movedKeys) {
            const mat = nextMatrices[k];
            if (mat) {
              next[k] = { ...next[k], gumballMatrix: mat };
            }
          }
          return next;
        });
        setGumball((prev) => {
          const nextExtra = { ...prev.extra };
          for (const k of movedKeys) {
            const cur = nextExtra[k];
            nextExtra[k] = {
              ...cur,
              [kind]: {
                ...cur[kind],
                [axis]:
                  k === targetExtraKey
                    ? value
                    : Number((cur[kind][axis] + delta).toFixed(2)),
              },
            };
          }
          return { ...prev, extra: nextExtra };
        });
        return;
      }

      setGumball((prev) => {
        if (prev.target === 'both') {
          const delta = value - prev.upper[kind][axis];
          return {
            ...prev,
            upper: {
              ...prev.upper,
              [kind]: { ...prev.upper[kind], [axis]: value },
            },
            lower: {
              ...prev.lower,
              [kind]: {
                ...prev.lower[kind],
                [axis]: Number((prev.lower[kind][axis] + delta).toFixed(2)),
              },
            },
          };
        }
        const key = prev.target === 'lower' ? 'lower' : 'upper';
        return {
          ...prev,
          [key]: {
            ...prev[key],
            [kind]: { ...prev[key][kind], [axis]: value },
          },
        };
      });
    },
    [gumball.target, gumball.extra]
  );

  const handleResetGumball = useCallback(() => {
    const targetExtraKey = gumballTargetToExtraKey(gumball.target);
    if (targetExtraKey) {
      const allKeys: ExtraScanKey[] = ['facial', 'ct', 'extraUpper', 'extraLower'];
      const resetBundle = extraAlign.linkedAlign && extraConfigs[targetExtraKey].linked;
      const keysToReset = resetBundle
        ? allKeys.filter(
            (k) =>
              extraGeometries[k] !== null &&
              (k === targetExtraKey || extraConfigs[k].linked)
          )
        : [targetExtraKey];

      setExtraConfigs((prev) => {
        const next = { ...prev };
        for (const k of keysToReset) {
          next[k] = { ...next[k], gumballMatrix: null };
        }
        return next;
      });
      setGumball((prev) => {
        const nextExtra = { ...prev.extra };
        for (const k of keysToReset) {
          nextExtra[k] = makeZeroOffset();
        }
        return { ...prev, extra: nextExtra };
      });
      return;
    }

    setGumball((prev) => ({
      ...prev,
      upper: makeZeroOffset(),
      lower: makeZeroOffset(),
    }));
  }, [gumball.target, extraAlign.linkedAlign, extraConfigs, extraGeometries]);

  return (
    <div className="w-screen h-screen flex flex-col bg-[#0e1319] text-slate-100 overflow-hidden">
      {/* Clean 3-Zone Top Navigation Bar */}
      <TopBar
        activeStep={activeStep}
        onSelectStep={handleSelectStep}
        onOpenImportModal={() => setImportModalOpen(true)}
        canUndo={historyCounts.past > 0}
        canRedo={historyCounts.future > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      {/* Main Workspace: Left Separated Import Menu + 3D Articulator Viewport */}
      <div className="flex-1 flex w-full min-h-0 overflow-hidden">
        <ImportSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          modelInfo={modelInfo}
          selectedPresetId={selectedPresetId}
          hasCustomArticulator={stagedCustomArticulator !== null}
          customArticulatorRotateZUp={stagedCustomArticulator?.rotateZUp ?? false}
          presetOverrides={presetOverrideMetaMap}
          onSelectPreset={handleSelectPreset}
          onImportUpperStl={handleImportUpperStl}
          onImportLowerStl={handleImportLowerStl}
          onImportExtraScanStl={handleImportExtraScanStl}
          extraScanConfigs={extraConfigs}
          onUpdateExtraScanConfig={handleUpdateExtraScanConfig}
          onClearExtraScan={handleClearExtraScan}
          extraAlign={extraAlign}
          onChangeExtraAlignSource={handleChangeExtraAlignSource}
          onChangeExtraAlignTargetMode={handleChangeExtraAlignTargetMode}
          onToggleExtraLinkedAlign={handleToggleExtraLinkedAlign}
          onArmExtraAlignPick={handleArmExtraAlignPick}
          onStartExtraAlignSequence={handleStartExtraAlignSequence}
          onExecuteExtraAlign={handleExecuteExtraAlign}
          onExecuteExtraIcp={handleExecuteExtraIcp}
          onChangeExtraBrushMode={handleChangeExtraBrushMode}
          onChangeExtraBrushRadius={handleChangeExtraBrushRadius}
          onClearExtraBrush={handleClearExtraBrush}
          onToggleExtraColormap={handleToggleExtraColormap}
          onChangeExtraColormapRange={handleChangeExtraColormapRange}
          onClearExtraAlignPoints={handleClearExtraAlignPoints}
          onResetExtraScanAlignment={handleResetExtraScanAlignment}
          gumballMode={gumball.mode}
          gumballTarget={gumball.target}
          onActivateExtraGumball={handleActivateExtraGumball}
          onImportArticulatorStl={handleImportArticulatorStl}
          onToggleCustomRotateZUp={handleToggleCustomRotateZUp}
          onCommitCustomToPreset={handleCommitCustomToPreset}
          onReplacePresetStl={handleReplacePresetStl}
          onTogglePresetRotateZUp={handleTogglePresetRotateZUp}
          onResetPresetStl={handleResetPresetStl}
          onExportArticulatorStl={() => viewportRef.current?.exportArticulatorStl()}
          onExportSingleStl={handleExportSingleStl}
          onExportAllZip={handleExportAllZip}
          visibility={visibility}
          archColors={archColors}
          activePresetName={activePreset.name}
          isMounted={isMounted}
          alignArch={alignArch}
          occlusionMode={occlusionMode}
          liveBonwillOffset={liveBonwillOffset}
          isBonwillLocked={isBonwillLocked}
          onChangeBonwillAxis={handleChangeBonwillAxis}
          onLockBonwillOffset={handleLockBonwillOffset}
          onResetBonwillOffset={handleResetBonwillOffset}
          onUpdateVisibility={handleUpdateVisibility}
          onChangeArchColors={handleChangeArchColors}
        />

        <main className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
        <ArticulatorViewport
          ref={viewportRef}
          preset={activePreset}
          customArticulatorGeometry={
            selectedPresetId === 'custom'
              ? stagedCustomArticulator?.geometry ?? null
              : activePresetOverride?.geometry ?? null
          }
          customArticulatorRotateZUp={
            selectedPresetId === 'custom'
              ? stagedCustomArticulator?.rotateZUp ?? false
              : activePresetOverride?.rotateZUp ?? false
          }
          upperGeometry={upperGeometry}
          lowerGeometry={lowerGeometry}
          extraScans={extraScansForViewport}
          extraAlign={extraAlign}
          landmarks={landmarks}
          alignMode={alignMode}
          alignArch={alignArch}
          activePickLandmark={activePickLandmark}
          isMounted={isMounted}
          mountAnimToken={mountAnimToken}
          kinematics={kinematics}
          visibility={visibility}
          archColors={archColors}
          gumball={gumball}
          occlusionMode={occlusionMode}
          occlusionToleranceMm={occlusionToleranceMm}
          analysisVersion={analysisVersion}
          cameraProjection={cameraProjection}
          onPickLandmark={handlePickLandmark}
          onPickExtraAlignPoint={handlePickExtraAlignPoint}
          onExtraBrushCountChange={handleExtraBrushCountChange}
          onLiveBrushIcp={handleLiveBrushIcp}
          onGumballTransformChange={handleGumballTransformChange}
          onExtraGumballTransformChange={handleExtraGumballTransformChange}
          onOcclusionReport={setOcclusionReport}
          onKinematicTick={handleUpdateKinematics}
          onSelectHotspot={handleFocusHotspot}
        />

        {/* Minimal Unobtrusive Top HUD Overlays */}
        <ViewportHud
          preset={activePreset}
          modelInfo={modelInfo}
          isMounted={isMounted}
          alignArch={alignArch}
          activePickLandmark={activePickLandmark}
          occlusionMode={occlusionMode}
          visibility={visibility}
          archColors={archColors}
          extraScanColors={extraScanColors}
          extraScanConfigs={extraConfigs}
          extraAlign={extraAlign}
          gumball={gumball}
          cameraProjection={cameraProjection}
          onChangeCameraProjection={setCameraProjection}
          onUpdateVisibility={handleUpdateVisibility}
          onChangeArchColors={handleChangeArchColors}
          onChangeExtraScanColor={(key, color) =>
            handleUpdateExtraScanConfig(key, { color })
          }
          onToggleExtraLinked={handleToggleExtraLinkedAlign}
          onChangeGumballMode={handleChangeGumballMode}
          onChangeGumballTarget={handleChangeGumballTarget}
          onUpdateGumballOffset={handleUpdateGumballOffset}
          onResetGumball={handleResetGumball}
          onLockBonwillOffset={handleLockBonwillOffset}
          onCancelPick={() => setActivePickLandmark(null)}
          onCancelExtraAlignPick={() => handleArmExtraAlignPick(null)}
          onCancelExtraBrush={() => handleChangeExtraBrushMode('off')}
          onToggleExtraColormap={handleToggleExtraColormap}
          onSelectCameraPreset={handleSelectCameraPreset}
        />

        {/* Brief Top-Center Shortcut / Undo / Redo Toast Feedback */}
        {shortcutToast && (
          <div
            key={shortcutToast.id}
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#0e141c]/95 border border-sky-500/40 shadow-lg backdrop-blur-sm text-xs font-medium text-slate-100"
          >
            {shortcutToast.kind === 'undo' ? (
              <>
                <Undo2 className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <span>{pick('실행 취소 (Ctrl+Z)', 'Undo (Ctrl+Z)')}</span>
              </>
            ) : shortcutToast.kind === 'redo' ? (
              <>
                <Redo2 className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <span>{pick('다시 실행 (Ctrl+Y)', 'Redo (Ctrl+Y)')}</span>
              </>
            ) : (
              <>
                {shortcutToast.visible ? (
                  <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {shortcutToast.target === 'upper'
                    ? shortcutToast.visible
                      ? pick('상악 모델 표시 (U)', 'Upper Arch Shown (U)')
                      : pick('상악 모델 숨김 (U)', 'Upper Arch Hidden (U)')
                    : shortcutToast.target === 'lower'
                      ? shortcutToast.visible
                        ? pick('하악 모델 표시 (L)', 'Lower Arch Shown (L)')
                        : pick('하악 모델 숨김 (L)', 'Lower Arch Hidden (L)')
                      : shortcutToast.target === 'articulator'
                        ? shortcutToast.visible
                          ? pick('교합기 표시 (A)', 'Articulator Shown (A)')
                          : pick('교합기 숨김 (A)', 'Articulator Hidden (A)')
                        : shortcutToast.target === 'hotspots'
                          ? shortcutToast.visible
                            ? pick('교합 간섭 마커 표시 (I)', 'Interference Pins Shown (I)')
                            : pick('교합 간섭 마커 숨김 (I)', 'Interference Pins Hidden (I)')
                          : shortcutToast.visible
                            ? pick('교합접촉 마크 전체 표시 (C)', 'All Contact Marks Shown (C)')
                            : pick('교합접촉 마크 전체 숨김 (C)', 'All Contact Marks Hidden (C)')}
                </span>
              </>
            )}
          </div>
        )}

        {/* Collapsible Unified Bottom Control Dock */}
        <ControlDock
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          activeStep={activeStep}
          onSelectStep={handleSelectStep}
          selectedPresetId={selectedPresetId}
          activePreset={activePreset}
          hasCustomArticulator={stagedCustomArticulator !== null}
          onSelectPreset={handleSelectPreset}
          modelInfo={modelInfo}
          onOpenImportModal={() => setImportModalOpen(true)}
          onExportArticulatorStl={() => viewportRef.current?.exportArticulatorStl()}
          alignArch={alignArch}
          onChangeAlignArch={handleChangeAlignArch}
          alignMode={alignMode}
          onChangeAlignMode={(mode) => {
            setAlignMode(mode);
            if (mode === '3-point' && activePickLandmark === 'incisor21') {
              setActivePickLandmark(null);
            }
          }}
          landmarks={landmarks}
          activePickLandmark={activePickLandmark}
          onArmPickLandmark={(key) => {
            setActivePickLandmark(key);
            if (key) {
              setExtraAlign((prev) =>
                prev.activePickSlot || prev.brushMode !== 'off'
                  ? { ...prev, activePickSlot: null, brushMode: 'off' }
                  : prev
              );
              setGumball((prev) => (prev.mode !== 'off' ? { ...prev, mode: 'off' } : prev));
              setVisibility((prev) => ({
                ...prev,
                showUpper: alignArch === 'upper' ? true : prev.showUpper,
                showLower: alignArch === 'lower' ? true : prev.showLower,
                showLandmarks: true,
              }));
            }
          }}
          onAutoDetectLandmarks={handleAutoDetectLandmarks}
          onClearLandmarks={handleClearLandmarks}
          onRunAutoMount={handleRunAutoMount}
          onQuickUpperOcclusalView={handleQuickUpperOcclusalView}
          onQuickLowerOcclusalView={handleQuickLowerOcclusalView}
          isMounted={isMounted}
          onToggleMounted={() => {
            setIsMounted((prev) => !prev);
            setAnalysisVersion((v) => v + 1);
          }}
          onReplayMountAnimation={() => {
            setIsMounted(true);
            viewportRef.current?.replayMountingAnimation();
          }}
          kinematics={kinematics}
          onUpdateKinematics={handleUpdateKinematics}
          onResetKinematics={handleResetKinematics}
          visibility={visibility}
          onUpdateVisibility={handleUpdateVisibility}
          onExportAlignedArch={(arch) => viewportRef.current?.exportAlignedArchStl(arch)}
          occlusionMode={occlusionMode}
          onChangeOcclusionMode={setOcclusionMode}
          occlusionToleranceMm={occlusionToleranceMm}
          onChangeToleranceMm={setOcclusionToleranceMm}
          occlusionReport={occlusionReport}
          onRerunAnalysis={() => setAnalysisVersion((v) => v + 1)}
          onFocusHotspot={handleFocusHotspot}
          onSetArchInspectionView={handleSetArchInspectionView}
        />
        </main>
      </div>

      {/* STL File Import Modal */}
      <StlImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        upperFilename={modelInfo.upperName}
        lowerFilename={modelInfo.lowerName}
        customArticulatorName={modelInfo.customArticulatorName}
        onImportUpperStl={handleImportUpperStl}
        onImportLowerStl={handleImportLowerStl}
        onImportArticulatorStl={handleImportArticulatorStl}
      />
    </div>
  );
}

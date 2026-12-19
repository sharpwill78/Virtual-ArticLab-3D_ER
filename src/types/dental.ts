export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ArticulatorPresetId =
  | 'artex-cr'
  | 'kavo-protar'
  | 'sam-3'
  | 'stratos-300'
  | 'custom';

export interface ArticulatorPresetConfig {
  id: ArticulatorPresetId;
  name: string;
  manufacturer: string;
  typeLabel: string;
  bonwillMm: number;
  balkwillDeg: number;
  defaultSciDeg: number;
  defaultBennettDeg: number;
  intercondylarWidthMm: number;
  condyleHeightY: number;
  condyleZ: number;
  occlusalPlaneY: number;
  incisalRefZ: number;
  upperPlateY: number;
  lowerPlateY: number;
  frameColor: number;
  accentColor: number;
  condyleColor: number;
  style: 'artex' | 'kavo' | 'sam' | 'stratos';
  stlFilename: string;
  bonwillOffset?: Vec3;
}

export const DEFAULT_BONWILL_OFFSET: Vec3 = { x: 0, y: 0, z: -10 };

export type LandmarkKey = 'molar16' | 'molar26' | 'incisor11' | 'incisor21';

export type AlignMode = '4-point' | '3-point';

export type AlignArch = 'upper' | 'lower';

export interface LandmarkSet {
  molar16: Vec3 | null;
  molar26: Vec3 | null;
  incisor11: Vec3 | null;
  incisor21: Vec3 | null;
}

export type WorkflowStep = 'models' | 'landmarks' | 'mounting' | 'occlusion';

export type SampleCaseId = 'balanced-class1' | 'molar16-interference' | 'anterior-deepbite';

export type CameraPreset =
  | 'perspective'
  | 'front'
  | 'left'
  | 'right'
  | 'upper-occlusal'
  | 'lower-occlusal';

export type CameraProjection = 'perspective' | 'orthogonal';

export type ArchViewMode = 'both' | 'upper-only' | 'lower-only';

export type ExcursionPreset = 'manual' | 'cycle' | 'protrusion' | 'left' | 'right' | 'opening';

export interface KinematicState {
  openingDeg: number;
  protrusionMm: number;
  laterotrusionMm: number;
  sciDeg: number;
  bennettDeg: number;
  occlusalTiltDeg: number;
  isPlaying: boolean;
  excursionMode: ExcursionPreset;
}

export type ContactExcursionKind =
  | 'static'
  | 'protrusion'
  | 'laterotrusion-left'
  | 'laterotrusion-right';

export interface ContactLayerVisibility {
  showCentric: boolean;
  centricOpacity: number;
  showLeftLaterotrusion: boolean;
  leftLaterotrusionOpacity: number;
  showRightLaterotrusion: boolean;
  rightLaterotrusionOpacity: number;
  showProtrusion: boolean;
  protrusionOpacity: number;
}

export interface VisibilityState {
  showUpper: boolean;
  showLower: boolean;
  upperOpacity: number;
  lowerOpacity: number;
  showArticulator: boolean;
  articulatorOpacity: number;
  showFacialScan: boolean;
  facialScanOpacity: number;
  showCtScan: boolean;
  ctScanOpacity: number;
  showExtraUpper: boolean;
  extraUpperOpacity: number;
  showExtraLower: boolean;
  extraLowerOpacity: number;
  showBonwillGuide: boolean;
  showLandmarks: boolean;
  showHotspots: boolean;
  showCentricContacts: boolean;
  centricContactOpacity: number;
  showLeftLaterotrusionContacts: boolean;
  leftLaterotrusionContactOpacity: number;
  showRightLaterotrusionContacts: boolean;
  rightLaterotrusionContactOpacity: number;
  showProtrusionContacts: boolean;
  protrusionContactOpacity: number;
  archView: ArchViewMode;
}

export type ExtraScanKey = 'facial' | 'ct' | 'extraUpper' | 'extraLower';

export interface ExtraScanConfig {
  color: string;
  rotateZUp: boolean;
  followUpper: boolean;
  linked: boolean;
  alignMatrix: number[] | null;
  gumballMatrix: number[] | null;
  rmsErrorMm: number | null;
}

export type ExtraAlignPointRole = 'source' | 'target';
export type ExtraAlignPointIndex = 0 | 1 | 2;
export type ExtraAlignTargetMode =
  | 'articulator'
  | 'articulator-and-models'
  | 'upper'
  | 'lower';
export type ExtraBrushMode = 'off' | 'paint' | 'erase';
export type ExtraAlignMethod = '3-point' | 'icp-full' | 'icp-brush';

export interface ExtraAlignPickSlot {
  role: ExtraAlignPointRole;
  index: ExtraAlignPointIndex;
}

export interface ExtraAlignColormapStats {
  sourceKey: ExtraScanKey;
  rmsMm: number;
  meanAbsMm: number;
  withinTolPct: number;
  overlapPct: number;
  maxPosMm: number;
  maxNegMm: number;
}

export interface ExtraAlignState {
  sourceKey: ExtraScanKey | null;
  targetMode: ExtraAlignTargetMode;
  linkedAlign: boolean;
  sourcePoints: [Vec3 | null, Vec3 | null, Vec3 | null];
  targetPoints: [Vec3 | null, Vec3 | null, Vec3 | null];
  activePickSlot: ExtraAlignPickSlot | null;
  brushMode: ExtraBrushMode;
  brushRadiusMm: number;
  brushCounts: Record<ExtraScanKey, number>;
  showColormap: boolean;
  colormapRangeMm: number;
  colormapStats: ExtraAlignColormapStats | null;
  lastMethod: ExtraAlignMethod | null;
  lastRmsErrorMm: number | null;
  lastPointErrorsMm: [number, number, number] | null;
  lastIcpIterations: number | null;
  lastIcpMatchedCount: number | null;
}

export type ExportItemKey =
  | 'upper'
  | 'lower'
  | 'articulator'
  | 'facial'
  | 'ct'
  | 'extraUpper'
  | 'extraLower'
  | 'bonwill';

export interface ArchColorState {
  upper: string;
  lower: string;
}

export const DEFAULT_ARCH_COLORS: ArchColorState = {
  upper: '#f2ede2',
  lower: '#ebe5d8',
};

export type GumballMode = 'off' | 'horizontal' | 'vertical' | 'translate' | 'rotate';

export type GumballTarget =
  | 'both'
  | 'upper'
  | 'lower'
  | 'extra-facial'
  | 'extra-ct'
  | 'extra-upper'
  | 'extra-lower';

export function gumballTargetToExtraKey(target: GumballTarget): ExtraScanKey | null {
  switch (target) {
    case 'extra-facial':
      return 'facial';
    case 'extra-ct':
      return 'ct';
    case 'extra-upper':
      return 'extraUpper';
    case 'extra-lower':
      return 'extraLower';
    default:
      return null;
  }
}

export function extraKeyToGumballTarget(key: ExtraScanKey): GumballTarget {
  switch (key) {
    case 'facial':
      return 'extra-facial';
    case 'ct':
      return 'extra-ct';
    case 'extraUpper':
      return 'extra-upper';
    case 'extraLower':
      return 'extra-lower';
  }
}

export interface ArchTransformOffset {
  pos: Vec3; // mm (X: 좌/우, Y: 상/하, Z: 전/후)
  rotDeg: Vec3; // degrees (RX, RY, RZ)
}

export interface GumballState {
  mode: GumballMode;
  target: GumballTarget;
  upper: ArchTransformOffset;
  lower: ArchTransformOffset;
  extra: Record<ExtraScanKey, ArchTransformOffset>;
}

export type InterferenceSeverity = 'severe' | 'heavy' | 'ideal';

export interface InterferenceHotspot {
  id: string;
  zone: string;
  toothHint: string;
  depthMm: number;
  severity: InterferenceSeverity;
  position: Vec3;
  arch: 'upper' | 'lower';
  excursionTag?: string;
  contactKind?: ContactExcursionKind;
}

export type OcclusionColorMode = 'off' | 'static-icp' | 'dynamic-envelope' | 'articulating-paper';

export interface OcclusionReport {
  maxPenetrationMm: number;
  minClearanceMm: number;
  severeCount: number;
  heavyCount: number;
  idealCount: number;
  contactAreaMm2: number;
  leftBalancePct: number;
  rightBalancePct: number;
  hotspots: InterferenceHotspot[];
  mode: OcclusionColorMode;
  computedAtMs: number;
}

export interface LoadedModelInfo {
  upperName: string;
  lowerName: string;
  upperTriangles: number;
  lowerTriangles: number;
  isCustomUpper: boolean;
  isCustomLower: boolean;
  customArticulatorName: string | null;
  facialScanName: string | null;
  facialScanTriangles: number;
  ctScanName: string | null;
  ctScanTriangles: number;
  extraUpperScanName: string | null;
  extraUpperScanTriangles: number;
  extraLowerScanName: string | null;
  extraLowerScanTriangles: number;
}

export const ARTICULATOR_PRESETS: ArticulatorPresetConfig[] = [
  {
    id: 'artex-cr',
    name: 'Artex CR',
    manufacturer: 'Amann Girrbach',
    typeLabel: 'Arcon 반조절성',
    bonwillMm: 110,
    balkwillDeg: 20,
    defaultSciDeg: 35,
    defaultBennettDeg: 15,
    intercondylarWidthMm: 110,
    condyleHeightY: 74,
    condyleZ: -78,
    occlusalPlaneY: 36,
    incisalRefZ: 17,
    upperPlateY: 88,
    lowerPlateY: 8,
    frameColor: 0x262c34,
    accentColor: 0xd0d7e2,
    condyleColor: 0x94a3b8,
    style: 'artex',
    stlFilename: 'Artex_CR_Reference_Frame.stl',
  },
  {
    id: 'kavo-protar',
    name: 'PROTARevo 7',
    manufacturer: 'KaVo Dental',
    typeLabel: 'Arcon 정밀형',
    bonwillMm: 110,
    balkwillDeg: 22,
    defaultSciDeg: 32,
    defaultBennettDeg: 15,
    intercondylarWidthMm: 110,
    condyleHeightY: 78,
    condyleZ: -76,
    occlusalPlaneY: 37,
    incisalRefZ: 19,
    upperPlateY: 92,
    lowerPlateY: 8,
    frameColor: 0xb8c2ce,
    accentColor: 0x1e293b,
    condyleColor: 0x38bdf8,
    style: 'kavo',
    stlFilename: 'KaVo_PROTARevo7_Frame.stl',
  },
  {
    id: 'sam-3',
    name: 'SAM 3',
    manufacturer: 'SAM Präzisionstechnik',
    typeLabel: 'Arcon 마이크로미터',
    bonwillMm: 110,
    balkwillDeg: 20,
    defaultSciDeg: 38,
    defaultBennettDeg: 12,
    intercondylarWidthMm: 110,
    condyleHeightY: 76,
    condyleZ: -79,
    occlusalPlaneY: 36,
    incisalRefZ: 16,
    upperPlateY: 90,
    lowerPlateY: 8,
    frameColor: 0x9ca6b2,
    accentColor: 0xd9a73a,
    condyleColor: 0xc9962b,
    style: 'sam',
    stlFilename: 'SAM3_Precision_Articulator.stl',
  },
  {
    id: 'stratos-300',
    name: 'Stratos 300',
    manufacturer: 'Ivoclar Vivadent',
    typeLabel: 'Biofunctional 반조절성',
    bonwillMm: 108,
    balkwillDeg: 19,
    defaultSciDeg: 30,
    defaultBennettDeg: 15,
    intercondylarWidthMm: 108,
    condyleHeightY: 72,
    condyleZ: -75,
    occlusalPlaneY: 35,
    incisalRefZ: 18,
    upperPlateY: 86,
    lowerPlateY: 8,
    frameColor: 0x64748b,
    accentColor: 0xe2e8f0,
    condyleColor: 0x0ea5e9,
    style: 'stratos',
    stlFilename: 'Ivoclar_Stratos300_Frame.stl',
  },
];

export const LANDMARK_META: Record<
  LandmarkKey,
  {
    code: string;
    label: string;
    shortLabel: string;
    instruction: string;
    color: string;
    hex: number;
  }
> = {
  molar16: {
    code: '#16',
    label: '우측 상악 제1대구치 (6번)',
    shortLabel: '우측 6번 (#16)',
    instruction: '상악 우측 제1대구치(#16) 근심협측 교두정을 클릭하세요',
    color: '#38bdf8',
    hex: 0x38bdf8,
  },
  molar26: {
    code: '#26',
    label: '좌측 상악 제1대구치 (6번)',
    shortLabel: '좌측 6번 (#26)',
    instruction: '상악 좌측 제1대구치(#26) 근심협측 교두정을 클릭하세요',
    color: '#34d399',
    hex: 0x34d399,
  },
  incisor11: {
    code: '#11',
    label: '우측 상악 중절치',
    shortLabel: '우측 중절치 (#11)',
    instruction: '상악 우측 중절치(#11) 절단연 중앙을 클릭하세요',
    color: '#fbbf24',
    hex: 0xfbbf24,
  },
  incisor21: {
    code: '#21',
    label: '좌측 상악 중절치',
    shortLabel: '좌측 중절치 (#21)',
    instruction: '상악 좌측 중절치(#21) 절단연 중앙을 클릭하세요',
    color: '#f472b6',
    hex: 0xf472b6,
  },
};

export const LOWER_LANDMARK_META: Record<
  LandmarkKey,
  {
    code: string;
    label: string;
    shortLabel: string;
    instruction: string;
    color: string;
    hex: number;
  }
> = {
  molar16: {
    code: '#46',
    label: '우측 하악 제1대구치 (6번)',
    shortLabel: '우측 6번 (#46)',
    instruction: '하악 우측 제1대구치(#46) 근심협측 교두정을 클릭하세요',
    color: '#38bdf8',
    hex: 0x38bdf8,
  },
  molar26: {
    code: '#36',
    label: '좌측 하악 제1대구치 (6번)',
    shortLabel: '좌측 6번 (#36)',
    instruction: '하악 좌측 제1대구치(#36) 근심협측 교두정을 클릭하세요',
    color: '#34d399',
    hex: 0x34d399,
  },
  incisor11: {
    code: '#41',
    label: '우측 하악 중절치',
    shortLabel: '우측 중절치 (#41)',
    instruction: '하악 우측 중절치(#41) 절단연 중앙을 클릭하세요',
    color: '#fbbf24',
    hex: 0xfbbf24,
  },
  incisor21: {
    code: '#31',
    label: '좌측 하악 중절치',
    shortLabel: '좌측 중절치 (#31)',
    instruction: '하악 좌측 중절치(#31) 절단연 중앙을 클릭하세요',
    color: '#f472b6',
    hex: 0xf472b6,
  },
};

export function getLandmarkMeta(key: LandmarkKey, arch: AlignArch) {
  return arch === 'lower' ? LOWER_LANDMARK_META[key] : LANDMARK_META[key];
}

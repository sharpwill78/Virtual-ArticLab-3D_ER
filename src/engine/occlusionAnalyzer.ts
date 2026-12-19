import * as THREE from 'three';
import type {
  ContactExcursionKind,
  ContactLayerVisibility,
  InterferenceHotspot,
  InterferenceSeverity,
  OcclusionColorMode,
  OcclusionReport,
} from '../types/dental';

export type { ContactExcursionKind, ContactLayerVisibility };

export const DEFAULT_CONTACT_LAYER_VISIBILITY: ContactLayerVisibility = {
  showCentric: true,
  centricOpacity: 1,
  showLeftLaterotrusion: true,
  leftLaterotrusionOpacity: 1,
  showRightLaterotrusion: true,
  rightLaterotrusionOpacity: 1,
  showProtrusion: true,
  protrusionOpacity: 1,
};

interface SpatialEntry {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

class SpatialHashGrid {
  private cellSize: number;
  private invCellSize: number;
  private buckets = new Map<string, SpatialEntry[]>();

  constructor(cellSize = 2.0) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  private key(ix: number, iy: number, iz: number): string {
    return `${ix},${iy},${iz}`;
  }

  insert(entry: SpatialEntry): void {
    const ix = Math.floor(entry.x * this.invCellSize);
    const iy = Math.floor(entry.y * this.invCellSize);
    const iz = Math.floor(entry.z * this.invCellSize);
    const k = this.key(ix, iy, iz);
    let list = this.buckets.get(k);
    if (!list) {
      list = [];
      this.buckets.set(k, list);
    }
    list.push(entry);
  }

  /**
   * Computes signed clearance (mm) from query point q to the opposing arch.
   * Negative values indicate penetration/interference; positive values indicate occlusal clearance.
   */
  querySignedClearance(
    qx: number,
    qy: number,
    qz: number,
    maxSearchDist: number
  ): number {
    const ix = Math.floor(qx * this.invCellSize);
    const iy = Math.floor(qy * this.invCellSize);
    const iz = Math.floor(qz * this.invCellSize);

    let bestDistSq = maxSearchDist * maxSearchDist;
    let bestEntry: SpatialEntry | null = null;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = this.buckets.get(this.key(ix + dx, iy + dy, iz + dz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const e = list[i];
            const vx = qx - e.x;
            const vy = qy - e.y;
            const vz = qz - e.z;
            const d2 = vx * vx + vy * vy + vz * vz;
            if (d2 < bestDistSq) {
              bestDistSq = d2;
              bestEntry = e;
            }
          }
        }
      }
    }

    if (!bestEntry) return maxSearchDist + 1;

    const dist = Math.sqrt(bestDistSq);
    const vx = qx - bestEntry.x;
    const vy = qy - bestEntry.y;
    const vz = qz - bestEntry.z;
    const dot = vx * bestEntry.nx + vy * bestEntry.ny + vz * bestEntry.nz;
    return dot < 0 ? -dist : dist;
  }
}

interface ArchContactCache {
  centricDist: Float32Array;
  leftLateroDist: Float32Array;
  rightLateroDist: Float32Array;
  protrusionDist: Float32Array;
}

export interface LiveOcclusionSession {
  upperGeom: THREE.BufferGeometry;
  lowerGeom: THREE.BufferGeometry;
  upperOcclusalIndices: Uint32Array;
  lowerOcclusalIndices: Uint32Array;
  upperLocalGrid: SpatialHashGrid;
  lowerLocalGrid: SpatialHashGrid;
  searchDist: number;
  toleranceMm: number;
  occlusalCenterZ: number;
  uCentricDist: Float32Array;
  uLeftLateroDist: Float32Array;
  uRightLateroDist: Float32Array;
  uProtDist: Float32Array;
  lCentricDist: Float32Array;
  lLeftLateroDist: Float32Array;
  lRightLateroDist: Float32Array;
  lProtDist: Float32Array;
}

const BASE_UPPER_COLOR = new THREE.Color(0xf2ede2);
const BASE_LOWER_COLOR = new THREE.Color(0xebe5d8);
const COL_SEVERE = new THREE.Color(0xef4444); // Deep Crimson
const COL_HEAVY = new THREE.Color(0xf97316); // Vibrant Orange
const COL_IDEAL = new THREE.Color(0x10b981); // Clinical Emerald
const COL_NEAR = new THREE.Color(0x38bdf8); // Sky Blue
const COL_PAPER_STATIC = new THREE.Color(0x2563eb); // Cobalt Articulating Paper
const COL_PAPER_HEAVY = new THREE.Color(0xdc2626); // Red Articulating Paper Interference
const COL_PROTRUSION = new THREE.Color(0x0b5d2a); // 전방운동 접촉 (진한 녹색)
const COL_LATEROTRUSION_LEFT = new THREE.Color(0x290778); // 좌측방 운동 접촉 (기존 색 유지 #290778)
const COL_LATEROTRUSION_RIGHT = new THREE.Color(0xc48f00); // 우측방 운동 접촉 (진한 노란색)

// Reusable scratch objects (zero GC inside real-time simulation loop)
const _outColor = new THREE.Color();
const _layerColor = new THREE.Color();
const _customUpperColor = new THREE.Color();
const _customLowerColor = new THREE.Color();
const _vTmp = new THREE.Vector3();
const _nTmp = new THREE.Vector3();
const _normMatUpper = new THREE.Matrix3();
const _normMatLower = new THREE.Matrix3();
const _invLower = new THREE.Matrix4();
const _invUpper = new THREE.Matrix4();
const _upperToLower = new THREE.Matrix4();
const _lowerToUpper = new THREE.Matrix4();

// Pre-allocated tiny sort buffer for up to 3 excursive layers per vertex
interface ActiveExcursiveLayer {
  d: number;
  alpha: number;
  color: THREE.Color;
}
const _excursiveStack: [ActiveExcursiveLayer, ActiveExcursiveLayer, ActiveExcursiveLayer] = [
  { d: 99, alpha: 0, color: COL_LATEROTRUSION_LEFT },
  { d: 99, alpha: 0, color: COL_LATEROTRUSION_RIGHT },
  { d: 99, alpha: 0, color: COL_PROTRUSION },
];

// Cache per-vertex signed occlusal clearances separately for Centric, Left Laterotrusion,
// Right Laterotrusion, and Protrusion so toggling any contact layer or dragging its opacity
// slider re-paints instantaneously (<1ms).
const archContactCache = new WeakMap<THREE.BufferGeometry, ArchContactCache>();

/**
 * Evaluates raw centric contact pigment color and intrinsic coverage alpha [0..1].
 * Returns alpha = 0 when vertex has no centric contact/heatmap signal.
 */
function evaluateCentricPigment(
  d: number,
  toleranceMm: number,
  mode: OcclusionColorMode,
  targetColor: THREE.Color
): number {
  if (mode === 'off') return 0;

  if (mode === 'articulating-paper') {
    if (d < -0.05) {
      targetColor.copy(COL_PAPER_HEAVY);
      return 1;
    }
    if (d <= toleranceMm * 0.65) {
      const t = THREE.MathUtils.clamp((d + 0.05) / (toleranceMm * 0.65 + 0.05), 0, 1);
      targetColor.copy(COL_PAPER_STATIC);
      return 1 - t * 0.35;
    }
    return 0;
  }

  // Static ICP & Dynamic Envelope clinical clearance heatmap
  if (d < -0.08) {
    targetColor.copy(COL_SEVERE);
    return 1;
  }
  if (d < 0.04) {
    const t = THREE.MathUtils.clamp((d + 0.08) / 0.12, 0, 1);
    targetColor.copy(COL_SEVERE).lerp(COL_HEAVY, t);
    return 1;
  }
  if (d <= toleranceMm) {
    const t = THREE.MathUtils.clamp((d - 0.04) / Math.max(0.05, toleranceMm - 0.04), 0, 1);
    targetColor.copy(COL_HEAVY).lerp(COL_IDEAL, t);
    return 1;
  }
  if (d <= toleranceMm + 0.45) {
    const t = THREE.MathUtils.clamp((d - toleranceMm) / 0.45, 0, 1);
    targetColor.copy(COL_IDEAL).lerp(COL_NEAR, Math.min(1, t * 1.4));
    return 1 - t;
  }
  return 0;
}

/**
 * Evaluates intrinsic coverage alpha [0..1] for an excursive contact pathway
 * (Left Laterotrusion, Right Laterotrusion, or Protrusion).
 */
function evaluateExcursionAlpha(d: number, toleranceMm: number): number {
  if (d > toleranceMm) return 0;
  if (d <= toleranceMm * 0.72) return 1;
  const t = THREE.MathUtils.clamp(
    (d - toleranceMm * 0.72) / Math.max(0.03, toleranceMm * 0.28),
    0,
    1
  );
  return 1 - t * 0.5;
}

/**
 * Composites Centric, Left Laterotrusion (#290778), Right Laterotrusion (Dark Yellow),
 * and Protrusion (Dark Green) occlusal contact layers onto the base dental arch color
 * respecting each layer's individual ON/OFF state and opacity.
 */
function compositeContactVertexColor(
  dCentric: number,
  dLeftLatero: number,
  dRightLatero: number,
  dProt: number,
  toleranceMm: number,
  mode: OcclusionColorMode,
  baseColor: THREE.Color,
  layers: ContactLayerVisibility
): THREE.Color {
  _outColor.copy(baseColor);
  if (mode === 'off') return _outColor;

  // 1. Centric (중심위접촉) base contact layer
  const centricOp = layers.showCentric
    ? THREE.MathUtils.clamp(layers.centricOpacity, 0, 1)
    : 0;
  if (centricOp > 0.005) {
    const cAlpha = evaluateCentricPigment(dCentric, toleranceMm, mode, _layerColor);
    if (cAlpha > 0.005) {
      _outColor.lerp(_layerColor, cAlpha * centricOp);
    }
  }

  // 2. Excursive layers: Left Laterotrusion (#290778), Right Laterotrusion (Dark Yellow), Protrusion (Dark Green)
  let count = 0;

  if (layers.showLeftLaterotrusion && layers.leftLaterotrusionOpacity > 0.005) {
    const a =
      evaluateExcursionAlpha(dLeftLatero, toleranceMm) *
      THREE.MathUtils.clamp(layers.leftLaterotrusionOpacity, 0, 1);
    if (a > 0.005) {
      const slot = _excursiveStack[count++];
      slot.d = dLeftLatero;
      slot.alpha = a;
      slot.color = COL_LATEROTRUSION_LEFT;
    }
  }

  if (layers.showRightLaterotrusion && layers.rightLaterotrusionOpacity > 0.005) {
    const a =
      evaluateExcursionAlpha(dRightLatero, toleranceMm) *
      THREE.MathUtils.clamp(layers.rightLaterotrusionOpacity, 0, 1);
    if (a > 0.005) {
      const slot = _excursiveStack[count++];
      slot.d = dRightLatero;
      slot.alpha = a;
      slot.color = COL_LATEROTRUSION_RIGHT;
    }
  }

  if (layers.showProtrusion && layers.protrusionOpacity > 0.005) {
    const a =
      evaluateExcursionAlpha(dProt, toleranceMm) *
      THREE.MathUtils.clamp(layers.protrusionOpacity, 0, 1);
    if (a > 0.005) {
      const slot = _excursiveStack[count++];
      slot.d = dProt;
      slot.alpha = a;
      slot.color = COL_PROTRUSION;
    }
  }

  if (count === 1) {
    _outColor.lerp(_excursiveStack[0].color, _excursiveStack[0].alpha);
  } else if (count === 2) {
    // Composite farther contact first and tighter/deeper contact on top
    const a0 = _excursiveStack[0];
    const a1 = _excursiveStack[1];
    if (a0.d >= a1.d) {
      _outColor.lerp(a0.color, a0.alpha);
      _outColor.lerp(a1.color, a1.alpha);
    } else {
      _outColor.lerp(a1.color, a1.alpha);
      _outColor.lerp(a0.color, a0.alpha);
    }
  } else if (count === 3) {
    // Sort 3 elements in descending order of distance (shallowest first, deepest last on top)
    let i0 = 0;
    let i1 = 1;
    let i2 = 2;
    if (_excursiveStack[i0].d < _excursiveStack[i1].d) {
      const t = i0;
      i0 = i1;
      i1 = t;
    }
    if (_excursiveStack[i1].d < _excursiveStack[i2].d) {
      const t = i1;
      i1 = i2;
      i2 = t;
    }
    if (_excursiveStack[i0].d < _excursiveStack[i1].d) {
      const t = i0;
      i0 = i1;
      i1 = t;
    }
    _outColor.lerp(_excursiveStack[i0].color, _excursiveStack[i0].alpha);
    _outColor.lerp(_excursiveStack[i1].color, _excursiveStack[i1].alpha);
    _outColor.lerp(_excursiveStack[i2].color, _excursiveStack[i2].alpha);
  }

  return _outColor;
}

function classifyAnatomicalZone(
  worldPos: THREE.Vector3,
  occlusalCenterZ: number
): { zone: string; toothHint: string } {
  const relZ = worldPos.z - occlusalCenterZ;
  const x = worldPos.x;

  if (relZ > 15 && Math.abs(x) < 14) {
    const tooth = x < 0 ? '#11/#41' : '#21/#31';
    return { zone: '전치부 절단연', toothHint: tooth };
  }
  if (relZ > 6 && Math.abs(x) < 22) {
    return x < 0
      ? { zone: '우측 견치부', toothHint: '#13/#43' }
      : { zone: '좌측 견치부', toothHint: '#23/#33' };
  }
  if (relZ > -8) {
    return x < 0
      ? { zone: '우측 소구치부', toothHint: '#14-#15' }
      : { zone: '좌측 소구치부', toothHint: '#24-#25' };
  }
  if (relZ > -23) {
    return x < 0
      ? { zone: '우측 제1대구치부', toothHint: '#16/#46' }
      : { zone: '좌측 제1대구치부', toothHint: '#26/#36' };
  }
  return x < 0
    ? { zone: '우측 제2대구치부', toothHint: '#17/#47' }
    : { zone: '좌측 제2대구치부', toothHint: '#27/#37' };
}

function ensureColorAttribute(
  geom: THREE.BufferGeometry,
  baseColor: THREE.Color
): THREE.BufferAttribute {
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  let attr = geom.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!attr || attr.count !== pos.count) {
    attr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    for (let i = 0; i < pos.count; i++) {
      attr.setXYZ(i, baseColor.r, baseColor.g, baseColor.b);
    }
    geom.setAttribute('color', attr);
  }
  return attr;
}

/**
 * Resets vertex colors back to the chosen upper/lower base colors when heatmap is turned off.
 */
export function clearOcclusionHeatmap(
  upperGeom: THREE.BufferGeometry,
  lowerGeom: THREE.BufferGeometry,
  upperColorHex = '#f2ede2',
  lowerColorHex = '#ebe5d8'
): void {
  const uBase = _customUpperColor.set(upperColorHex || BASE_UPPER_COLOR);
  const lBase = _customLowerColor.set(lowerColorHex || BASE_LOWER_COLOR);

  const paintSolid = (g: THREE.BufferGeometry, col: THREE.Color) => {
    const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    let attr = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (!attr || attr.count !== pos.count) {
      attr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      g.setAttribute('color', attr);
    }
    for (let i = 0; i < attr.count; i++) {
      attr.setXYZ(i, col.r, col.g, col.b);
    }
    attr.needsUpdate = true;
  };

  paintSolid(upperGeom, uBase);
  paintSolid(lowerGeom, lBase);
}

/**
 * Re-paints upper & lower arch vertex colors instantaneously (<1ms) when the user changes
 * base model colors, toggles individual Centric / Left Laterotrusion / Right Laterotrusion /
 * Protrusion contact markers, or drags any contact marker opacity slider.
 */
export function recolorArchMeshes(
  upperGeom: THREE.BufferGeometry,
  lowerGeom: THREE.BufferGeometry,
  upperColorHex: string,
  lowerColorHex: string,
  mode: OcclusionColorMode,
  toleranceMm: number,
  layers: ContactLayerVisibility = DEFAULT_CONTACT_LAYER_VISIBILITY
): void {
  if (mode === 'off') {
    clearOcclusionHeatmap(upperGeom, lowerGeom, upperColorHex, lowerColorHex);
    return;
  }

  const uCache = archContactCache.get(upperGeom);
  const lCache = archContactCache.get(lowerGeom);
  const uPos = upperGeom.getAttribute('position') as THREE.BufferAttribute | undefined;
  const lPos = lowerGeom.getAttribute('position') as THREE.BufferAttribute | undefined;

  if (
    !uPos ||
    !lPos ||
    !uCache ||
    !lCache ||
    uCache.centricDist.length !== uPos.count ||
    lCache.centricDist.length !== lPos.count
  ) {
    clearOcclusionHeatmap(upperGeom, lowerGeom, upperColorHex, lowerColorHex);
    return;
  }

  const uBase = _customUpperColor.set(upperColorHex || BASE_UPPER_COLOR);
  const lBase = _customLowerColor.set(lowerColorHex || BASE_LOWER_COLOR);

  const uColor = ensureColorAttribute(upperGeom, uBase);
  for (let i = 0; i < uPos.count; i++) {
    const col = compositeContactVertexColor(
      uCache.centricDist[i],
      uCache.leftLateroDist[i],
      uCache.rightLateroDist[i],
      uCache.protrusionDist[i],
      toleranceMm,
      mode,
      uBase,
      layers
    );
    uColor.setXYZ(i, col.r, col.g, col.b);
  }
  uColor.needsUpdate = true;

  const lColor = ensureColorAttribute(lowerGeom, lBase);
  for (let i = 0; i < lPos.count; i++) {
    const col = compositeContactVertexColor(
      lCache.centricDist[i],
      lCache.leftLateroDist[i],
      lCache.rightLateroDist[i],
      lCache.protrusionDist[i],
      toleranceMm,
      mode,
      lBase,
      layers
    );
    lColor.setXYZ(i, col.r, col.g, col.b);
  }
  lColor.needsUpdate = true;
}

/**
 * Pre-indexes upper & lower occlusal-band vertices into static local-space spatial hash grids.
 * Because articulator excursions apply pure rigid transforms, each subsequent pose query runs
 * in ~1–3ms with zero grid rebuilds — enabling real-time occlusal contact coloring during
 * live jaw movement simulations.
 */
export function createLiveOcclusionSession(
  upperGeom: THREE.BufferGeometry,
  lowerGeom: THREE.BufferGeometry,
  refUpperWorld: THREE.Matrix4,
  refLowerWorld: THREE.Matrix4,
  toleranceMm: number,
  occlusalPlaneY: number,
  occlusalCenterZ = -10,
  preserveExistingCache = false
): LiveOcclusionSession {
  const uPos = upperGeom.getAttribute('position') as THREE.BufferAttribute;
  const uNorm = upperGeom.getAttribute('normal') as THREE.BufferAttribute;
  const lPos = lowerGeom.getAttribute('position') as THREE.BufferAttribute;
  const lNorm = lowerGeom.getAttribute('normal') as THREE.BufferAttribute;

  const uCount = uPos.count;
  const lCount = lPos.count;
  const searchDist = Math.max(1.8, toleranceMm + 1.0);

  // Band filter around occlusal plane so gingival bases far from teeth are skipped fast
  const yBandMin = occlusalPlaneY - 16;
  const yBandMax = occlusalPlaneY + 16;

  _normMatUpper.getNormalMatrix(refUpperWorld);
  _normMatLower.getNormalMatrix(refLowerWorld);

  const lIndexStride = lCount > 60000 ? Math.ceil(lCount / 40000) : 1;
  const uIndexStride = uCount > 60000 ? Math.ceil(uCount / 40000) : 1;

  const upperIndicesArr: number[] = [];
  const lowerIndicesArr: number[] = [];
  const upperLocalGrid = new SpatialHashGrid(searchDist);
  const lowerLocalGrid = new SpatialHashGrid(searchDist);

  for (let i = 0; i < uCount; i++) {
    _vTmp.fromBufferAttribute(uPos, i).applyMatrix4(refUpperWorld);
    if (_vTmp.y < yBandMin || _vTmp.y > yBandMax) continue;
    _nTmp.fromBufferAttribute(uNorm, i).applyMatrix3(_normMatUpper).normalize();
    if (_nTmp.y > 0.25) continue;
    upperIndicesArr.push(i);
    if (i % uIndexStride === 0) {
      upperLocalGrid.insert({
        x: uPos.getX(i),
        y: uPos.getY(i),
        z: uPos.getZ(i),
        nx: uNorm.getX(i),
        ny: uNorm.getY(i),
        nz: uNorm.getZ(i),
      });
    }
  }

  for (let i = 0; i < lCount; i++) {
    _vTmp.fromBufferAttribute(lPos, i).applyMatrix4(refLowerWorld);
    if (_vTmp.y < yBandMin || _vTmp.y > yBandMax) continue;
    _nTmp.fromBufferAttribute(lNorm, i).applyMatrix3(_normMatLower).normalize();
    if (_nTmp.y < -0.25) continue;
    lowerIndicesArr.push(i);
    if (i % lIndexStride === 0) {
      lowerLocalGrid.insert({
        x: lPos.getX(i),
        y: lPos.getY(i),
        z: lPos.getZ(i),
        nx: lNorm.getX(i),
        ny: lNorm.getY(i),
        nz: lNorm.getZ(i),
      });
    }
  }

  const prevUCache = preserveExistingCache ? archContactCache.get(upperGeom) : undefined;
  const prevLCache = preserveExistingCache ? archContactCache.get(lowerGeom) : undefined;
  const canReuse =
    Boolean(prevUCache && prevLCache) &&
    prevUCache!.centricDist.length === uCount &&
    prevLCache!.centricDist.length === lCount;

  const uCentricDist = canReuse ? prevUCache!.centricDist : new Float32Array(uCount).fill(99);
  const uLeftLateroDist = canReuse
    ? prevUCache!.leftLateroDist
    : new Float32Array(uCount).fill(99);
  const uRightLateroDist = canReuse
    ? prevUCache!.rightLateroDist
    : new Float32Array(uCount).fill(99);
  const uProtDist = canReuse ? prevUCache!.protrusionDist : new Float32Array(uCount).fill(99);

  const lCentricDist = canReuse ? prevLCache!.centricDist : new Float32Array(lCount).fill(99);
  const lLeftLateroDist = canReuse
    ? prevLCache!.leftLateroDist
    : new Float32Array(lCount).fill(99);
  const lRightLateroDist = canReuse
    ? prevLCache!.rightLateroDist
    : new Float32Array(lCount).fill(99);
  const lProtDist = canReuse ? prevLCache!.protrusionDist : new Float32Array(lCount).fill(99);

  archContactCache.set(upperGeom, {
    centricDist: uCentricDist,
    leftLateroDist: uLeftLateroDist,
    rightLateroDist: uRightLateroDist,
    protrusionDist: uProtDist,
  });
  archContactCache.set(lowerGeom, {
    centricDist: lCentricDist,
    leftLateroDist: lLeftLateroDist,
    rightLateroDist: lRightLateroDist,
    protrusionDist: lProtDist,
  });

  return {
    upperGeom,
    lowerGeom,
    upperOcclusalIndices: new Uint32Array(upperIndicesArr),
    lowerOcclusalIndices: new Uint32Array(lowerIndicesArr),
    upperLocalGrid,
    lowerLocalGrid,
    searchDist,
    toleranceMm,
    occlusalCenterZ,
    uCentricDist,
    uLeftLateroDist,
    uRightLateroDist,
    uProtDist,
    lCentricDist,
    lLeftLateroDist,
    lRightLateroDist,
    lProtDist,
  };
}

/**
 * Resets one or all excursive contact trail layers in an active live simulation session
 * while preserving the Centric (ICP) baseline.
 */
export function resetLiveExcursionLayers(
  session: LiveOcclusionSession,
  scope: 'all' | 'protrusion' | 'laterotrusion-left' | 'laterotrusion-right'
): void {
  if (scope === 'all' || scope === 'protrusion') {
    session.uProtDist.fill(99);
    session.lProtDist.fill(99);
  }
  if (scope === 'all' || scope === 'laterotrusion-left') {
    session.uLeftLateroDist.fill(99);
    session.lLeftLateroDist.fill(99);
  }
  if (scope === 'all' || scope === 'laterotrusion-right') {
    session.uRightLateroDist.fill(99);
    session.lRightLateroDist.fill(99);
  }
}

/**
 * Stamps a single kinematic pose into the session's distance arrays using the pre-built
 * local spatial grids (~1–3ms) and optionally repaints occlusal vertex colors immediately
 * for simultaneous real-time marking during occlusal simulation.
 */
export function stampLiveOcclusionPose(
  session: LiveOcclusionSession,
  upperWorld: THREE.Matrix4,
  lowerWorld: THREE.Matrix4,
  kind: ContactExcursionKind,
  paintOptions?: {
    mode: OcclusionColorMode;
    upperColorHex: string;
    lowerColorHex: string;
    layers: ContactLayerVisibility;
  }
): void {
  const uPos = session.upperGeom.getAttribute('position') as THREE.BufferAttribute;
  const lPos = session.lowerGeom.getAttribute('position') as THREE.BufferAttribute;

  _invLower.copy(lowerWorld).invert();
  _upperToLower.multiplyMatrices(_invLower, upperWorld);

  _invUpper.copy(upperWorld).invert();
  _lowerToUpper.multiplyMatrices(_invUpper, lowerWorld);

  const uTarget =
    kind === 'laterotrusion-left'
      ? session.uLeftLateroDist
      : kind === 'laterotrusion-right'
        ? session.uRightLateroDist
        : kind === 'protrusion'
          ? session.uProtDist
          : session.uCentricDist;

  const lTarget =
    kind === 'laterotrusion-left'
      ? session.lLeftLateroDist
      : kind === 'laterotrusion-right'
        ? session.lRightLateroDist
        : kind === 'protrusion'
          ? session.lProtDist
          : session.lCentricDist;

  const { upperOcclusalIndices, lowerOcclusalIndices, upperLocalGrid, lowerLocalGrid, searchDist } =
    session;

  for (let k = 0; k < upperOcclusalIndices.length; k++) {
    const i = upperOcclusalIndices[k];
    _vTmp.fromBufferAttribute(uPos, i).applyMatrix4(_upperToLower);
    const d = lowerLocalGrid.querySignedClearance(_vTmp.x, _vTmp.y, _vTmp.z, searchDist);
    if (d < uTarget[i]) uTarget[i] = d;
  }

  for (let k = 0; k < lowerOcclusalIndices.length; k++) {
    const i = lowerOcclusalIndices[k];
    _vTmp.fromBufferAttribute(lPos, i).applyMatrix4(_lowerToUpper);
    const d = upperLocalGrid.querySignedClearance(_vTmp.x, _vTmp.y, _vTmp.z, searchDist);
    if (d < lTarget[i]) lTarget[i] = d;
  }

  if (!paintOptions || paintOptions.mode === 'off') return;

  const uBase = _customUpperColor.set(paintOptions.upperColorHex || BASE_UPPER_COLOR);
  const lBase = _customLowerColor.set(paintOptions.lowerColorHex || BASE_LOWER_COLOR);
  const uColor = ensureColorAttribute(session.upperGeom, uBase);
  const lColor = ensureColorAttribute(session.lowerGeom, lBase);

  for (let k = 0; k < upperOcclusalIndices.length; k++) {
    const i = upperOcclusalIndices[k];
    const col = compositeContactVertexColor(
      session.uCentricDist[i],
      session.uLeftLateroDist[i],
      session.uRightLateroDist[i],
      session.uProtDist[i],
      session.toleranceMm,
      paintOptions.mode,
      uBase,
      paintOptions.layers
    );
    uColor.setXYZ(i, col.r, col.g, col.b);
  }
  uColor.needsUpdate = true;

  for (let k = 0; k < lowerOcclusalIndices.length; k++) {
    const i = lowerOcclusalIndices[k];
    const col = compositeContactVertexColor(
      session.lCentricDist[i],
      session.lLeftLateroDist[i],
      session.lRightLateroDist[i],
      session.lProtDist[i],
      session.toleranceMm,
      paintOptions.mode,
      lBase,
      paintOptions.layers
    );
    lColor.setXYZ(i, col.r, col.g, col.b);
  }
  lColor.needsUpdate = true;
}

/**
 * Generates quantitative clinical metrics and clustered interference hotspots directly from
 * a LiveOcclusionSession's accumulated distance caches without re-querying any spatial grids.
 */
export function buildOcclusionReportFromSession(
  session: LiveOcclusionSession,
  refUpperMat: THREE.Matrix4,
  mode: OcclusionColorMode,
  startedAtMs = performance.now()
): OcclusionReport {
  const uPos = session.upperGeom.getAttribute('position') as THREE.BufferAttribute;
  const uCount = uPos.count;
  const {
    upperOcclusalIndices,
    uCentricDist,
    uLeftLateroDist,
    uRightLateroDist,
    uProtDist,
    toleranceMm,
    occlusalCenterZ,
  } = session;

  let minClearance = Infinity;
  let severeVerts = 0;
  let heavyVerts = 0;
  let idealVerts = 0;
  let leftWeight = 0;
  let rightWeight = 0;

  interface RawCandidate {
    pos: THREE.Vector3;
    depth: number;
    severity: InterferenceSeverity;
    tag: string;
    contactKind: ContactExcursionKind;
  }
  const candidates: RawCandidate[] = [];

  for (let k = 0; k < upperOcclusalIndices.length; k++) {
    const i = upperOcclusalIndices[k];
    const dC = uCentricDist[i];
    const dL = uLeftLateroDist[i];
    const dR = uRightLateroDist[i];
    const dP = uProtDist[i];

    let dMin = dC;
    let worstKind: ContactExcursionKind = 'static';
    let worstTag = 'ICP';

    if (dL < dMin) {
      dMin = dL;
      worstKind = 'laterotrusion-left';
      worstTag = '좌측방';
    }
    if (dR < dMin) {
      dMin = dR;
      worstKind = 'laterotrusion-right';
      worstTag = '우측방';
    }
    if (dP < dMin) {
      dMin = dP;
      worstKind = 'protrusion';
      worstTag = '전방';
    }

    if (dMin < minClearance) minClearance = dMin;

    if (dMin <= toleranceMm) {
      _vTmp.fromBufferAttribute(uPos, i).applyMatrix4(refUpperMat);
      const weight = dMin < 0 ? 1 + Math.abs(dMin) * 5 : 0.6;
      if (_vTmp.x >= 0) leftWeight += weight;
      else rightWeight += weight;

      if (dMin < -0.08) {
        severeVerts++;
        candidates.push({
          pos: _vTmp.clone(),
          depth: dMin,
          severity: 'severe',
          tag: worstTag,
          contactKind: worstKind,
        });
      } else if (dMin < 0.05) {
        heavyVerts++;
        candidates.push({
          pos: _vTmp.clone(),
          depth: dMin,
          severity: 'heavy',
          tag: worstTag,
          contactKind: worstKind,
        });
      } else {
        idealVerts++;
      }
    }

    // Ensure active left-lateral, right-lateral, and protrusive spots produce categorized hotspots
    // even when centric contact is deeper at the same vertex
    if (dL < 0.05 && worstKind !== 'laterotrusion-left') {
      _vTmp.fromBufferAttribute(uPos, i).applyMatrix4(refUpperMat);
      candidates.push({
        pos: _vTmp.clone(),
        depth: dL,
        severity: dL < -0.08 ? 'severe' : 'heavy',
        tag: '좌측방',
        contactKind: 'laterotrusion-left',
      });
    }
    if (dR < 0.05 && worstKind !== 'laterotrusion-right') {
      _vTmp.fromBufferAttribute(uPos, i).applyMatrix4(refUpperMat);
      candidates.push({
        pos: _vTmp.clone(),
        depth: dR,
        severity: dR < -0.08 ? 'severe' : 'heavy',
        tag: '우측방',
        contactKind: 'laterotrusion-right',
      });
    }
    if (dP < 0.05 && worstKind !== 'protrusion') {
      _vTmp.fromBufferAttribute(uPos, i).applyMatrix4(refUpperMat);
      candidates.push({
        pos: _vTmp.clone(),
        depth: dP,
        severity: dP < -0.08 ? 'severe' : 'heavy',
        tag: '전방',
        contactKind: 'protrusion',
      });
    }
  }

  // Cluster interference candidates into distinct clinical hotspots (minimum 7.5mm separation per kind)
  candidates.sort((a, b) => a.depth - b.depth);
  const hotspots: InterferenceHotspot[] = [];
  const clusterRadiusSq = 7.5 * 7.5;

  for (const cand of candidates) {
    if (hotspots.length >= 12) break;
    let merged = false;
    for (const hs of hotspots) {
      if (hs.contactKind !== cand.contactKind) continue;
      const dx = cand.pos.x - hs.position.x;
      const dy = cand.pos.y - hs.position.y;
      const dz = cand.pos.z - hs.position.z;
      if (dx * dx + dy * dy + dz * dz < clusterRadiusSq) {
        merged = true;
        break;
      }
    }
    if (!merged) {
      const { zone, toothHint } = classifyAnatomicalZone(cand.pos, occlusalCenterZ);
      hotspots.push({
        id: `hs-${hotspots.length + 1}`,
        zone,
        toothHint,
        depthMm: Number(cand.depth.toFixed(2)),
        severity: cand.severity,
        position: { x: cand.pos.x, y: cand.pos.y, z: cand.pos.z },
        arch: 'upper',
        excursionTag: cand.tag,
        contactKind: cand.contactKind,
      });
    }
  }

  const totalWeight = leftWeight + rightWeight;
  const leftBalancePct = totalWeight > 0 ? Math.round((leftWeight / totalWeight) * 100) : 50;
  const rightBalancePct = 100 - leftBalancePct;

  const totalContactVerts = severeVerts + heavyVerts + idealVerts;
  const approxVertAreaMm2 = uCount > 0 ? 1900 / uCount : 0.08;
  const contactAreaMm2 = Number((totalContactVerts * approxVertAreaMm2).toFixed(1));

  const maxPenetrationMm =
    minClearance < 0 ? Number(Math.abs(minClearance).toFixed(2)) : 0;

  return {
    maxPenetrationMm,
    minClearanceMm: Number((minClearance === Infinity ? 0 : minClearance).toFixed(2)),
    severeCount: hotspots.filter((h) => h.severity === 'severe').length,
    heavyCount: hotspots.filter((h) => h.severity === 'heavy').length,
    idealCount: Math.max(0, Math.round(idealVerts / 14)),
    contactAreaMm2,
    leftBalancePct,
    rightBalancePct,
    hotspots,
    mode,
    computedAtMs: Math.round(performance.now() - startedAtMs),
  };
}

/**
 * Computes real-time 3D occlusal clearance & interference between Upper and Lower
 * meshes across one or more world matrix pairs (Centric ICP, Left Laterotrusion,
 * Right Laterotrusion, and/or Protrusion), caches each contact category independently
 * for instant layer toggling & opacity blending, updates vertex colors on both geometries,
 * and produces a clinical OcclusionReport with categorized interference hotspots.
 */
export function analyzeOcclusalInterference(
  upperGeom: THREE.BufferGeometry,
  lowerGeom: THREE.BufferGeometry,
  poseMatrixPairs: {
    upperWorld: THREE.Matrix4;
    lowerWorld: THREE.Matrix4;
    tag: string;
    contactKind?: ContactExcursionKind;
  }[],
  toleranceMm: number,
  mode: OcclusionColorMode,
  occlusalPlaneY: number,
  occlusalCenterZ = -10,
  upperColorHex = '#f2ede2',
  lowerColorHex = '#ebe5d8',
  layers: ContactLayerVisibility = DEFAULT_CONTACT_LAYER_VISIBILITY
): OcclusionReport {
  const t0 = performance.now();

  if (mode === 'off' || poseMatrixPairs.length === 0) {
    clearOcclusionHeatmap(upperGeom, lowerGeom, upperColorHex, lowerColorHex);
    return {
      maxPenetrationMm: 0,
      minClearanceMm: 0,
      severeCount: 0,
      heavyCount: 0,
      idealCount: 0,
      contactAreaMm2: 0,
      leftBalancePct: 50,
      rightBalancePct: 50,
      hotspots: [],
      mode,
      computedAtMs: 0,
    };
  }

  const refPose = poseMatrixPairs[0];
  const session = createLiveOcclusionSession(
    upperGeom,
    lowerGeom,
    refPose.upperWorld,
    refPose.lowerWorld,
    toleranceMm,
    occlusalPlaneY,
    occlusalCenterZ,
    false
  );

  for (const pose of poseMatrixPairs) {
    stampLiveOcclusionPose(
      session,
      pose.upperWorld,
      pose.lowerWorld,
      pose.contactKind ?? 'static'
    );
  }

  // Paint all vertex colors respecting active contact layer toggles & opacities
  recolorArchMeshes(
    upperGeom,
    lowerGeom,
    upperColorHex,
    lowerColorHex,
    mode,
    toleranceMm,
    layers
  );

  return buildOcclusionReportFromSession(session, refPose.upperWorld, mode, t0);
}

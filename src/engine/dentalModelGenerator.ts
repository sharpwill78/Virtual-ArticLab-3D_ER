import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { LandmarkSet, SampleCaseId } from '../types/dental';

interface ToothSpec {
  fdi: number;
  side: -1 | 1; // -1 = patient right (-X), +1 = patient left (+X)
  archT: number; // 0 = midline, 1 = posterior 2nd molar
  width: number; // mesiodistal width (mm)
  depth: number; // buccolingual depth (mm)
  height: number; // crown height (mm)
  type: 'incisor' | 'canine' | 'premolar' | 'molar';
  extrudeOffsetY?: number; // clinical hyper-eruption / interference adjustment (mm)
  tiltZ?: number;
}

const UPPER_TEETH_HALF: Omit<ToothSpec, 'side' | 'fdi'>[] = [
  { archT: 0.08, width: 8.4, depth: 6.8, height: 10.2, type: 'incisor' }, // 1
  { archT: 0.21, width: 6.6, depth: 6.0, height: 9.2, type: 'incisor' }, // 2
  { archT: 0.34, width: 7.4, depth: 7.6, height: 10.4, type: 'canine' }, // 3
  { archT: 0.47, width: 7.0, depth: 8.8, height: 8.4, type: 'premolar' }, // 4
  { archT: 0.60, width: 6.8, depth: 9.0, height: 8.0, type: 'premolar' }, // 5
  { archT: 0.76, width: 10.4, depth: 11.2, height: 7.6, type: 'molar' }, // 6 (First Molar)
  { archT: 0.93, width: 9.4, depth: 10.6, height: 7.2, type: 'molar' }, // 7 (Second Molar)
];

const LOWER_TEETH_HALF: Omit<ToothSpec, 'side' | 'fdi'>[] = [
  { archT: 0.06, width: 5.4, depth: 5.8, height: 8.8, type: 'incisor' }, // 1
  { archT: 0.16, width: 5.8, depth: 6.0, height: 9.0, type: 'incisor' }, // 2
  { archT: 0.28, width: 6.8, depth: 7.0, height: 10.0, type: 'canine' }, // 3
  { archT: 0.42, width: 6.9, depth: 7.8, height: 8.2, type: 'premolar' }, // 4
  { archT: 0.56, width: 7.1, depth: 8.2, height: 8.0, type: 'premolar' }, // 5
  { archT: 0.74, width: 11.0, depth: 10.6, height: 7.6, type: 'molar' }, // 6
  { archT: 0.92, width: 10.0, depth: 10.0, height: 7.2, type: 'molar' }, // 7
];

/**
 * Evaluates a natural parabolic/catenary dental arch curve in local arch coordinates.
 * +Z = anterior, -Z = posterior, +X = patient left, -X = patient right.
 */
function archCurvePoint(
  t: number,
  side: -1 | 1,
  isUpper: boolean
): { x: number; z: number; tangentAngle: number } {
  // Upper arch slightly wider & longer anteriorly than lower arch (overjet ~2mm)
  const halfWidth = isUpper ? 28.5 : 26.2;
  const anteriorZ = isUpper ? 16.5 : 14.3;
  const archLength = isUpper ? 47.0 : 45.5;

  const angle = t * (Math.PI * 0.49);
  const x = side * halfWidth * Math.pow(Math.sin(angle), 0.86);
  const z = anteriorZ - archLength * Math.pow(1 - Math.cos(angle), 1.08);

  // Finite difference for tangent angle
  const dt = 0.005;
  const t2 = Math.min(1, t + dt);
  const a2 = t2 * (Math.PI * 0.49);
  const x2 = side * halfWidth * Math.pow(Math.sin(a2), 0.86);
  const z2 = anteriorZ - archLength * Math.pow(1 - Math.cos(a2), 1.08);

  const dx = x2 - x;
  const dz = z2 - z;
  // Angle around Y so local +X runs along arch mesial->distal
  const tangentAngle = Math.atan2(-dz, dx);
  return { x, z, tangentAngle };
}

/**
 * Generates an anatomically sculpted tooth crown BufferGeometry with cusps,
 * occlusal fossa, marginal ridges, and smooth cervical taper.
 * Origin sits at cervical base (y=0); occlusal surface points toward -Y for upper, +Y for lower.
 */
function buildSculptedToothGeometry(spec: ToothSpec, isUpper: boolean): THREE.BufferGeometry {
  const segW = 14;
  const segH = 12;
  const geom = new THREE.SphereGeometry(0.5, segW, segH);
  const pos = geom.attributes.position as THREE.BufferAttribute;

  const signY = isUpper ? -1 : 1; // Upper grows downward (-Y), lower grows upward (+Y)
  const halfW = spec.width * 0.5;
  const halfD = spec.depth * 0.5;
  const h = spec.height;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 2; // -1..1 mesiodistal
    let y = pos.getY(i) * 2; // -1..1 height (-1 cervical, +1 occlusal)
    let z = pos.getZ(i) * 2; // -1..1 buccolingual (+1 buccal/labial, -1 lingual/palatal)

    // Normalize y from -1..1 -> u in 0..1 (0 = gingival margin, 1 = occlusal table)
    const u = (y + 1) * 0.5;

    // Cervical narrowing & buccal height of contour
    const cervicalTaper = 0.78 + 0.26 * Math.sin(u * Math.PI * 0.85);
    let sx = x * halfW * cervicalTaper;
    let sz = z * halfD * cervicalTaper;
    let sy = u * h;

    // Square off corners slightly for molars & premolars (superellipse feel)
    const boxFactor = spec.type === 'molar' ? 0.24 : spec.type === 'premolar' ? 0.16 : 0.1;
    const r2 = Math.min(1, x * x + z * z);
    if (r2 > 0.001) {
      const sqScale = 1 + boxFactor * (Math.abs(x * z) * 1.4);
      sx *= sqScale;
      sz *= sqScale;
    }

    // Anatomical occlusal morphology when near occlusal third (u > 0.55)
    if (u > 0.5) {
      const occBlend = THREE.MathUtils.smoothstep(u, 0.5, 1.0);

      if (spec.type === 'incisor') {
        // Taper buccolingually into a crisp incisal edge
        const edgeThin = 1 - occBlend * 0.68;
        sz *= edgeThin;
        // Slight labial convexity and lingual cingulum concavity
        sz += occBlend * 0.45 * (1 - x * x * 0.5);
        sy += occBlend * (0.4 - 0.15 * x * x);
      } else if (spec.type === 'canine') {
        const edgeThin = 1 - occBlend * 0.52;
        sz *= edgeThin;
        // Prominent central cusp peak
        const peak = Math.exp(-(x * x * 3.2 + (z - 0.15) * (z - 0.15) * 4.0));
        sy += occBlend * peak * 1.85;
      } else if (spec.type === 'premolar') {
        // Buccal & lingual cusps separated by central mesiodistal groove
        const buccalCusp = Math.exp(-((z - 0.48) * (z - 0.48) * 6.0 + x * x * 2.5));
        const lingualCusp = Math.exp(-((z + 0.46) * (z + 0.46) * 6.0 + x * x * 2.5));
        const centralGroove = Math.exp(-(z * z * 10.0)) * (1 - 0.5 * x * x);
        sy += occBlend * (buccalCusp * 1.45 + lingualCusp * 1.15 - centralGroove * 0.85);
      } else if (spec.type === 'molar') {
        // 4-cusp occlusal table (MB, DB, ML, DL) with central fossa & developmental grooves
        const mb = Math.exp(-((x - 0.44) * (x - 0.44) * 5.2 + (z - 0.44) * (z - 0.44) * 5.2));
        const db = Math.exp(-((x + 0.44) * (x + 0.44) * 5.2 + (z - 0.44) * (z - 0.44) * 5.2));
        const ml = Math.exp(-((x - 0.42) * (x - 0.42) * 5.2 + (z + 0.44) * (z + 0.44) * 5.2));
        const dl = Math.exp(-((x + 0.42) * (x + 0.42) * 5.2 + (z + 0.44) * (z + 0.44) * 5.2));
        const centralFossa = Math.exp(-(x * x * 4.0 + z * z * 4.0));
        const grooveX = Math.exp(-(z * z * 14.0)) * 0.45;
        const grooveZ = Math.exp(-(x * x * 14.0)) * 0.35;
        sy +=
          occBlend *
          (mb * 1.55 +
            db * 1.35 +
            ml * 1.45 +
            dl * 1.2 -
            centralFossa * 1.15 -
            grooveX * 0.55 -
            grooveZ * 0.45);
      }
    }

    // Apply clinical interference / extrusion offset if specified for this case
    if (spec.extrudeOffsetY && u > 0.4) {
      sy += THREE.MathUtils.smoothstep(u, 0.4, 1.0) * spec.extrudeOffsetY;
    }

    pos.setXYZ(i, sx, sy * signY, sz);
  }

  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates the horseshoe alveolar gingival base ridge & palatal/lingual floor
 * so the intraoral model looks like a real trimmed dental scan (.stl).
 */
function buildGingivalBaseGeometry(isUpper: boolean): THREE.BufferGeometry {
  const numArchSteps = 44;
  const numProfileSteps = 14;
  const signY = isUpper ? 1 : -1; // Gingival base sits above upper teeth (+Y) and below lower teeth (-Y)

  const positions: number[] = [];
  const indices: number[] = [];

  // Create continuous horseshoe tube from right 2nd molar (side=-1, t=0.98) -> midline (t=0) -> left 2nd molar (side=+1, t=0.98)
  const samples: { x: number; z: number; nx: number; nz: number; halfWidth: number }[] = [];

  for (let i = 0; i <= numArchSteps; i++) {
    const frac = i / numArchSteps; // 0..1
    const s = frac * 2 - 1; // -1 (right posterior) -> 0 (anterior) -> +1 (left posterior)
    const side: -1 | 1 = s < 0 ? -1 : 1;
    const t = Math.abs(s) * 0.99;
    const pt = archCurvePoint(t, side, isUpper);

    // Outward normal approximation
    const dt = 0.01;
    const ptA = archCurvePoint(Math.max(0, t - dt), side, isUpper);
    const ptB = archCurvePoint(Math.min(1, t + dt), side, isUpper);
    let tx = ptB.x - ptA.x;
    let tz = ptB.z - ptA.z;
    if (side === -1) {
      tx = -tx;
      tz = -tz;
    }
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Outward normal pointing buccally/labially
    const nx = -tz;
    const nz = tx;

    const halfWidth = 5.4 + t * 2.5;
    samples.push({ x: pt.x, z: pt.z, nx, nz, halfWidth });
  }

  const baseHeight = isUpper ? 13.5 : 13.0;
  const ringVerts = numProfileSteps + 1;

  for (let i = 0; i < samples.length; i++) {
    const smp = samples[i];
    const endTaper =
      i === 0 || i === samples.length - 1 ? 0.85 : 1.0;

    for (let j = 0; j <= numProfileSteps; j++) {
      const a = (j / numProfileSteps) * Math.PI * 2;
      // Profile: rounded labial/lingual wall, flat trimmed base at top (upper) or bottom (lower)
      let localOut = Math.cos(a) * smp.halfWidth * endTaper;
      let localY = (Math.sin(a) * 0.5 + 0.5) * baseHeight;

      // Flatten the mounting face slightly
      if (localY > baseHeight * 0.84) {
        localY = baseHeight * 0.86;
      }
      // Subtle scalloped collar near teeth (localY near 0)
      const collarWiden = 1 + 0.14 * (localY / baseHeight);
      localOut *= collarWiden;

      const vx = smp.x + smp.nx * localOut;
      const vz = smp.z + smp.nz * localOut;
      const vy = (localY - 1.2) * signY;
      positions.push(vx, vy, vz);
    }
  }

  for (let i = 0; i < samples.length - 1; i++) {
    for (let j = 0; j < numProfileSteps; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      if (isUpper) {
        indices.push(a, b, d);
        indices.push(b, c, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
  }

  // Cap both posterior ends
  const capEnd = (ringIndex: number, flip: boolean) => {
    const smp = samples[ringIndex];
    const centerIdx = positions.length / 3;
    positions.push(smp.x, (baseHeight * 0.45 - 1.2) * signY, smp.z);
    for (let j = 0; j < numProfileSteps; j++) {
      const v1 = ringIndex * ringVerts + j;
      const v2 = ringIndex * ringVerts + j + 1;
      if (flip) {
        indices.push(centerIdx, v2, v1);
      } else {
        indices.push(centerIdx, v1, v2);
      }
    }
  };
  capEnd(0, !isUpper);
  capEnd(samples.length - 1, isUpper);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom.toNonIndexed();
}

export interface GeneratedDentalCase {
  upperGeometry: THREE.BufferGeometry;
  lowerGeometry: THREE.BufferGeometry;
  idealLandmarks: LandmarkSet;
  rawScanMatrix: THREE.Matrix4;
  caseLabel: string;
  upperFilename: string;
  lowerFilename: string;
}

/**
 * Generates a complete upper & lower intraoral dental arch case in a realistic
 * slightly tilted raw intraoral scan coordinate system (so Auto-Align has real work to do!).
 */
export function generateSampleDentalCase(caseId: SampleCaseId): GeneratedDentalCase {
  const upperParts: THREE.BufferGeometry[] = [];
  const lowerParts: THREE.BufferGeometry[] = [];

  const occlusalGap = caseId === 'anterior-deepbite' ? -0.18 : 0.0;
  // Upper crown tips land near y = -7.6 .. -10.2 in aligned arch space;
  // Let's place upper gingival cervical margin at y = +8.5 so occlusal plane sits around y = 0.
  const upperCervicalY = 8.4;
  const lowerCervicalY = -8.35 + occlusalGap;

  // Curve of Spee helper (gentle sagittal concavity)
  const speeOffset = (t: number) => -1.35 * Math.sin(t * Math.PI) + t * 0.55;

  const trueLandmarks: LandmarkSet = {
    molar16: null,
    molar26: null,
    incisor11: null,
    incisor21: null,
  };

  // Build Upper Arch Teeth (#17..#11, #21..#27)
  for (const side of [-1, 1] as const) {
    UPPER_TEETH_HALF.forEach((baseSpec, idx) => {
      const toothNum = idx + 1;
      const fdi = (side === -1 ? 10 : 20) + toothNum;

      let extrudeOffsetY = 0;
      if (caseId === 'balanced-class1') {
        // Subtle physiological contact with minor bilateral 6th molar spots
        if (fdi === 16) extrudeOffsetY = 0.52;
        if (fdi === 26) extrudeOffsetY = 0.44;
        if (fdi === 14 || fdi === 24) extrudeOffsetY = 0.25;
      } else if (caseId === 'molar16-interference') {
        // Strong premature contact on right upper 1st molar (#16) and slight #17 interference
        if (fdi === 16) extrudeOffsetY = 1.15;
        if (fdi === 17) extrudeOffsetY = 0.72;
        if (fdi === 26) extrudeOffsetY = 0.22;
      } else if (caseId === 'anterior-deepbite') {
        // Deep anterior overbite interference on #11, #21, #13
        if (fdi === 11 || fdi === 21) extrudeOffsetY = 0.95;
        if (fdi === 13 || fdi === 23) extrudeOffsetY = 0.65;
        if (fdi === 16 || fdi === 26) extrudeOffsetY = 0.35;
      }

      const spec: ToothSpec = { ...baseSpec, side, fdi, extrudeOffsetY };
      const geom = buildSculptedToothGeometry(spec, true);

      const pt = archCurvePoint(spec.archT, side, true);
      const yBase = upperCervicalY + speeOffset(spec.archT);
      const rotY = side === 1 ? pt.tangentAngle : pt.tangentAngle + Math.PI;

      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          spec.type === 'incisor' ? 0.14 : 0.04, // Labial proclination for upper incisors
          rotY,
          0,
          'YXZ'
        )
      );
      m.compose(new THREE.Vector3(pt.x, yBase, pt.z), q, new THREE.Vector3(1, 1, 1));
      geom.applyMatrix4(m);
      upperParts.push(geom.toNonIndexed());

      // Record exact anatomical landmark cusp/incisal points in ideal arch local frame
      if (fdi === 16) {
        trueLandmarks.molar16 = {
          x: pt.x - 2.6,
          y: yBase - spec.height - 1.1 - extrudeOffsetY,
          z: pt.z + 2.2,
        };
      } else if (fdi === 26) {
        trueLandmarks.molar26 = {
          x: pt.x + 2.6,
          y: yBase - spec.height - 1.1 - extrudeOffsetY,
          z: pt.z + 2.2,
        };
      } else if (fdi === 11) {
        trueLandmarks.incisor11 = {
          x: pt.x,
          y: yBase - spec.height - 0.3 - extrudeOffsetY,
          z: pt.z + 1.4,
        };
      } else if (fdi === 21) {
        trueLandmarks.incisor21 = {
          x: pt.x,
          y: yBase - spec.height - 0.3 - extrudeOffsetY,
          z: pt.z + 1.4,
        };
      }
    });
  }

  // Add Upper Gingival Alveolar Base
  const upperBase = buildGingivalBaseGeometry(true);
  upperBase.translate(0, upperCervicalY + 0.5, 0);
  upperParts.push(upperBase);

  // Build Lower Arch Teeth (#47..#41, #31..#37)
  for (const side of [-1, 1] as const) {
    LOWER_TEETH_HALF.forEach((baseSpec, idx) => {
      const toothNum = idx + 1;
      const fdi = (side === -1 ? 40 : 30) + toothNum;

      let extrudeOffsetY = 0;
      if (caseId === 'balanced-class1') {
        if (fdi === 46 || fdi === 36) extrudeOffsetY = 0.45;
        if (fdi === 45 || fdi === 35) extrudeOffsetY = 0.28;
      } else if (caseId === 'molar16-interference') {
        if (fdi === 46) extrudeOffsetY = 0.78;
        if (fdi === 36) extrudeOffsetY = 0.25;
      } else if (caseId === 'anterior-deepbite') {
        if (fdi === 41 || fdi === 31) extrudeOffsetY = 0.92;
        if (fdi === 46 || fdi === 36) extrudeOffsetY = 0.38;
      }

      const spec: ToothSpec = { ...baseSpec, side, fdi, extrudeOffsetY };
      const geom = buildSculptedToothGeometry(spec, false);

      const pt = archCurvePoint(spec.archT, side, false);
      const yBase = lowerCervicalY + speeOffset(spec.archT);
      const rotY = side === 1 ? pt.tangentAngle : pt.tangentAngle + Math.PI;

      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(spec.type === 'incisor' ? -0.06 : -0.02, rotY, 0, 'YXZ')
      );
      m.compose(new THREE.Vector3(pt.x, yBase, pt.z), q, new THREE.Vector3(1, 1, 1));
      geom.applyMatrix4(m);
      lowerParts.push(geom.toNonIndexed());
    });
  }

  // Add Lower Gingival Base
  const lowerBase = buildGingivalBaseGeometry(false);
  lowerBase.translate(0, lowerCervicalY - 0.5, 0);
  lowerParts.push(lowerBase);

  // Strip UVs before merging so all geometries share identical attributes (position + normal)
  const cleanForMerge = (geoms: THREE.BufferGeometry[]) =>
    geoms.map((g) => {
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
      if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
      return nonIdx;
    });

  const mergedUpper = mergeGeometries(cleanForMerge(upperParts), false);
  const mergedLower = mergeGeometries(cleanForMerge(lowerParts), false);

  upperParts.forEach((g) => g.dispose());
  lowerParts.forEach((g) => g.dispose());

  // Apply realistic intraoral scanner raw pose tilt so Auto-Align visibly corrects roll/pitch/yaw!
  const rawScanMatrix = new THREE.Matrix4();
  const rawQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      THREE.MathUtils.degToRad(13.5),
      THREE.MathUtils.degToRad(-11.0),
      THREE.MathUtils.degToRad(8.5),
      'XYZ'
    )
  );
  rawScanMatrix.compose(new THREE.Vector3(6.5, 4.0, -7.5), rawQuat, new THREE.Vector3(1, 1, 1));

  mergedUpper.applyMatrix4(rawScanMatrix);
  mergedLower.applyMatrix4(rawScanMatrix);
  mergedUpper.computeVertexNormals();
  mergedLower.computeVertexNormals();

  // Initialize vertex color attribute with clean natural ivory dental stone
  initVertexColors(mergedUpper, 0xf2ede2);
  initVertexColors(mergedLower, 0xebe5d8);

  // Transform true landmarks into the raw scan local coordinate frame
  const transformPt = (p: { x: number; y: number; z: number } | null) => {
    if (!p) return null;
    const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(rawScanMatrix);
    return { x: v.x, y: v.y, z: v.z };
  };

  const idealLandmarks: LandmarkSet = {
    molar16: transformPt(trueLandmarks.molar16),
    molar26: transformPt(trueLandmarks.molar26),
    incisor11: transformPt(trueLandmarks.incisor11),
    incisor21: transformPt(trueLandmarks.incisor21),
  };

  const metaByCase: Record<
    SampleCaseId,
    { label: string; upper: string; lower: string }
  > = {
    'balanced-class1': {
      label: '표준 Class I 교합 (미세 구치부 조기접촉)',
      upper: 'Case01_Maxilla_Class1.stl',
      lower: 'Case01_Mandible_Class1.stl',
    },
    'molar16-interference': {
      label: '우측 #16 과교합 간섭 케이스',
      upper: 'Case02_Maxilla_Molar16_Interference.stl',
      lower: 'Case02_Mandible_Molar46.stl',
    },
    'anterior-deepbite': {
      label: '전치부 과개교합 (#11/#21 간섭)',
      upper: 'Case03_Maxilla_DeepBite.stl',
      lower: 'Case03_Mandible_DeepBite.stl',
    },
  };

  return {
    upperGeometry: mergedUpper,
    lowerGeometry: mergedLower,
    idealLandmarks,
    rawScanMatrix,
    caseLabel: metaByCase[caseId].label,
    upperFilename: metaByCase[caseId].upper,
    lowerFilename: metaByCase[caseId].lower,
  };
}

export function initVertexColors(geometry: THREE.BufferGeometry, hexColor: number): void {
  const count = geometry.attributes.position.count;
  const color = new THREE.Color(hexColor);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

const stlLoader = new STLLoader();

/**
 * Parses a binary or ASCII STL ArrayBuffer into a Three.js BufferGeometry
 * with vertex normals and initialized vertex colors for occlusion heatmap rendering.
 */
export function parseStlArrayBuffer(
  buffer: ArrayBuffer,
  baseHexColor = 0xf2ede2
): THREE.BufferGeometry {
  const geometry = stlLoader.parse(buffer);
  if (!geometry.attributes.normal) {
    geometry.computeVertexNormals();
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // Auto-detect meter-scale STL files (dental STLs should be in millimeters ~50-80mm wide)
  const box = geometry.boundingBox;
  if (box) {
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 0 && maxDim < 1.2) {
      // Likely exported in meters -> convert to millimeters
      geometry.scale(1000, 1000, 1000);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    } else if (maxDim > 0 && maxDim < 15) {
      // Likely centimeters -> convert to millimeters
      geometry.scale(10, 10, 10);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
  }

  initVertexColors(geometry, baseHexColor);
  return geometry;
}

export interface BinaryStlExportOptions {
  includeHidden?: boolean;
  exclude?: THREE.Object3D[];
}

/**
 * Serializes any THREE.Object3D hierarchy into raw binary STL bytes (Uint8Array)
 * with optional exclusion subtrees and hidden-object inclusion (for reliable single & ZIP exports).
 */
export function exportObjectToBinaryStlBytes(
  root: THREE.Object3D,
  options?: BinaryStlExportOptions
): Uint8Array {
  const includeHidden = options?.includeHidden ?? false;
  const excludeSet = new Set<THREE.Object3D>(options?.exclude ?? []);

  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];

  const collect = (obj: THREE.Object3D) => {
    if (excludeSet.has(obj)) return;
    if (!includeHidden && !obj.visible) return;
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
    for (let i = 0; i < obj.children.length; i++) {
      collect(obj.children[i]);
    }
  };
  collect(root);

  let totalTriangles = 0;
  for (const mesh of meshes) {
    const geom = mesh.geometry;
    const index = geom.getIndex();
    const pos = geom.getAttribute('position');
    if (!pos) continue;
    totalTriangles += index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  }

  const bufferLength = 84 + totalTriangles * 50;
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(arrayBuffer);

  // 80-byte STL header
  const headerText = 'ArticLab 3D Binary STL Export (Units: mm)';
  for (let i = 0; i < headerText.length && i < 80; i++) {
    view.setUint8(i, headerText.charCodeAt(i));
  }
  view.setUint32(80, totalTriangles, true);

  let offset = 84;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  for (const mesh of meshes) {
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) continue;
    const index = geom.getIndex();
    const mat = mesh.matrixWorld;

    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(mat);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mat);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mat);

      cb.subVectors(vC, vB);
      ab.subVectors(vA, vB);
      cb.cross(ab).normalize();

      view.setFloat32(offset, cb.x, true);
      offset += 4;
      view.setFloat32(offset, cb.y, true);
      offset += 4;
      view.setFloat32(offset, cb.z, true);
      offset += 4;

      view.setFloat32(offset, vA.x, true);
      offset += 4;
      view.setFloat32(offset, vA.y, true);
      offset += 4;
      view.setFloat32(offset, vA.z, true);
      offset += 4;

      view.setFloat32(offset, vB.x, true);
      offset += 4;
      view.setFloat32(offset, vB.y, true);
      offset += 4;
      view.setFloat32(offset, vB.z, true);
      offset += 4;

      view.setFloat32(offset, vC.x, true);
      offset += 4;
      view.setFloat32(offset, vC.y, true);
      offset += 4;
      view.setFloat32(offset, vC.z, true);
      offset += 4;

      view.setUint16(offset, 0, true);
      offset += 2;
    }
  }

  return new Uint8Array(arrayBuffer);
}

/**
 * Serializes any THREE.Object3D hierarchy (e.g., an Articulator Preset, Dental Arch, Extra Scan, or Bonwill Guide)
 * into a standard binary STL Blob so users can download/verify the STL data.
 */
export function exportObjectToBinaryStl(
  root: THREE.Object3D,
  options?: BinaryStlExportOptions
): Blob {
  const bytes = exportObjectToBinaryStlBytes(root, options);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], {
    type: 'application/octet-stream',
  });
}

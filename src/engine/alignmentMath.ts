import * as THREE from 'three';
import {
  DEFAULT_BONWILL_OFFSET,
  type AlignArch,
  type AlignMode,
  type ArticulatorPresetConfig,
  type KinematicState,
  type LandmarkSet,
  type Vec3,
} from '../types/dental';

/**
 * Checks whether the required landmarks for the active alignment mode are specified.
 */
export function hasRequiredLandmarks(landmarks: LandmarkSet, mode: AlignMode): boolean {
  if (!landmarks.molar16 || !landmarks.molar26) return false;
  if (mode === '4-point') {
    return Boolean(landmarks.incisor11 && landmarks.incisor21);
  }
  // 3-point mode requires right & left 6th molars and at least one central incisor
  return Boolean(landmarks.incisor11 || landmarks.incisor21);
}

/**
 * Computes the exact 3D rigid-body transformation matrix (Matrix4) that maps the
 * intraoral scan's coordinate space into the selected articulator's Bonwill Triangle
 * & Occlusal Plane space using user-picked maxillary (#16, #26, #11, #21) or
 * mandibular (#46, #36, #41, #31) landmarks.
 *
 * Articulator Coordinate Convention:
 *   +X = Patient Left (#21/#26 or #31/#36)
 *   -X = Patient Right (#11/#16 or #41/#46)
 *   +Y = Superior (Toward Upper Bow / Maxillary Alveolar Base)
 *   +Z = Anterior (Toward Incisal Guide Pin)
 */
export function computeAutoAlignMatrix(
  landmarks: LandmarkSet,
  mode: AlignMode,
  preset: ArticulatorPresetConfig,
  occlusalTiltDeg: number,
  refMeshCentroidLocal?: THREE.Vector3,
  alignArch: AlignArch = 'upper'
): THREE.Matrix4 | null {
  if (!hasRequiredLandmarks(landmarks, mode)) return null;

  const p16 = new THREE.Vector3(landmarks.molar16!.x, landmarks.molar16!.y, landmarks.molar16!.z);
  const p26 = new THREE.Vector3(landmarks.molar26!.x, landmarks.molar26!.y, landmarks.molar26!.z);

  let pInc: THREE.Vector3;
  if (mode === '4-point' && landmarks.incisor11 && landmarks.incisor21) {
    pInc = new THREE.Vector3(
      (landmarks.incisor11.x + landmarks.incisor21.x) * 0.5,
      (landmarks.incisor11.y + landmarks.incisor21.y) * 0.5,
      (landmarks.incisor11.z + landmarks.incisor21.z) * 0.5
    );
  } else {
    const src = landmarks.incisor11 ?? landmarks.incisor21!;
    pInc = new THREE.Vector3(src.x, src.y, src.z);
  }

  // Posterior molar midpoint
  const pPostMid = new THREE.Vector3().addVectors(p16, p26).multiplyScalar(0.5);

  // Source orthonormal clinical basis in raw scan space
  const zSrc = new THREE.Vector3().subVectors(pInc, pPostMid); // Anterior direction (+Z)
  const xRaw = new THREE.Vector3().subVectors(p26, p16); // Right -> Left (+X)

  if (zSrc.lengthSq() < 1e-4 || xRaw.lengthSq() < 1e-4) {
    return null;
  }
  zSrc.normalize();

  // ySrc = zSrc x xRaw -> points Superior (+Y) for standard dental occlusion
  const ySrc = new THREE.Vector3().crossVectors(zSrc, xRaw).normalize();
  if (ySrc.lengthSq() < 1e-4) return null;

  // Verify superior (+Y) direction against reference arch centroid if available:
  // - Maxillary alveolar base / palate always lies SUPERIOR (+Y) to maxillary cusps (dot > 0)
  // - Mandibular alveolar base always lies INFERIOR (-Y) to mandibular cusps (dot < 0)
  if (refMeshCentroidLocal) {
    const planeCenter = new THREE.Vector3().addVectors(pInc, pPostMid).multiplyScalar(0.5);
    const toCentroid = new THREE.Vector3().subVectors(refMeshCentroidLocal, planeCenter);
    const dot = toCentroid.dot(ySrc);
    if ((alignArch === 'upper' && dot < 0) || (alignArch === 'lower' && dot > 0)) {
      ySrc.negate();
    }
  }

  // Re-orthogonalize X = Y x Z to guarantee pure orthonormal right-handed rotation
  const xSrc = new THREE.Vector3().crossVectors(ySrc, zSrc).normalize();
  // Re-compute Z = X x Y
  zSrc.crossVectors(xSrc, ySrc).normalize();

  // Source frame matrix M_src (maps canonical clinical frame -> raw scan space)
  const mSrc = new THREE.Matrix4().makeBasis(xSrc, ySrc, zSrc);
  mSrc.setPosition(pInc);

  // Target frame in Articulator space:
  // Origin placed at calibrated Bonwill Guide Incisal Reference Point
  // [bx, preset.occlusalPlaneY + by, preset.incisalRefZ + bz]
  const bx = preset.bonwillOffset?.x ?? DEFAULT_BONWILL_OFFSET.x;
  const by = preset.bonwillOffset?.y ?? DEFAULT_BONWILL_OFFSET.y;
  const bz = preset.bonwillOffset?.z ?? DEFAULT_BONWILL_OFFSET.z;
  const tiltRad = THREE.MathUtils.degToRad(occlusalTiltDeg);
  const targetRot = new THREE.Matrix4().makeRotationX(tiltRad);
  const mTarget = new THREE.Matrix4().copy(targetRot);
  mTarget.setPosition(bx, preset.occlusalPlaneY + by, preset.incisalRefZ + bz);

  // Rigid alignment transform: M_align = M_target * inv(M_src)
  const mSrcInv = mSrc.clone().invert();
  return new THREE.Matrix4().multiplyMatrices(mTarget, mSrcInv);
}

/**
 * Heuristic anatomical landmark auto-detector for any uploaded maxillary or mandibular STL.
 * Analyzes vertex extents along arch axes and proposes #16/#26/#11/#21 (upper) or
 * #46/#36/#41/#31 (lower) points directly snapped to actual mesh surface vertices.
 */
export function autoDetectArchLandmarks(
  geometry: THREE.BufferGeometry,
  arch: AlignArch = 'upper'
): LandmarkSet {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const pos = geometry.attributes.position as THREE.BufferAttribute;

  if (!box || !pos || pos.count === 0) {
    return { molar16: null, molar26: null, incisor11: null, incisor21: null };
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  // Find closest surface vertex to a target heuristic point
  const snapToMesh = (target: THREE.Vector3): Vec3 => {
    let bestDistSq = Infinity;
    let bx = target.x;
    let by = target.y;
    let bz = target.z;
    const step = Math.max(1, Math.floor(pos.count / 12000));
    for (let i = 0; i < pos.count; i += step) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const dx = vx - target.x;
      const dy = vy - target.y;
      const dz = vz - target.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bx = vx;
        by = vy;
        bz = vz;
      }
    }
    return { x: bx, y: by, z: bz };
  };

  // Assume widest axis is Mediolateral (X), shortest is Occlusal-Gingival (Y or Z)
  const isZUp = size.z < size.y && size.z < size.x;

  if (!isZUp) {
    // Upper occlusal cusps face downward (min.y); lower occlusal cusps face upward (max.y)
    const occY =
      arch === 'lower' ? box.max.y - size.y * 0.08 : box.min.y + size.y * 0.08;
    const antZ = box.max.z - size.z * 0.06;
    const postZ = box.min.z + size.z * 0.3;
    const molarX = size.x * 0.39;
    const incX = size.x * 0.065;

    return {
      molar16: snapToMesh(new THREE.Vector3(center.x - molarX, occY, postZ)),
      molar26: snapToMesh(new THREE.Vector3(center.x + molarX, occY, postZ)),
      incisor11: snapToMesh(new THREE.Vector3(center.x - incX, occY, antZ)),
      incisor21: snapToMesh(new THREE.Vector3(center.x + incX, occY, antZ)),
    };
  } else {
    // Z-up intraoral STL (e.g. Medit / 3Shape default export)
    const occZ =
      arch === 'lower' ? box.max.z - size.z * 0.08 : box.min.z + size.z * 0.08;
    const antY = box.max.y - size.y * 0.06;
    const postY = box.min.y + size.y * 0.3;
    const molarX = size.x * 0.39;
    const incX = size.x * 0.065;

    return {
      molar16: snapToMesh(new THREE.Vector3(center.x - molarX, postY, occZ)),
      molar26: snapToMesh(new THREE.Vector3(center.x + molarX, postY, occZ)),
      incisor11: snapToMesh(new THREE.Vector3(center.x - incX, antY, occZ)),
      incisor21: snapToMesh(new THREE.Vector3(center.x + incX, antY, occZ)),
    };
  }
}

export function autoDetectMaxillaryLandmarks(geometry: THREE.BufferGeometry): LandmarkSet {
  return autoDetectArchLandmarks(geometry, 'upper');
}

/**
 * Computes the kinematic pose (position & Euler/Quaternion) of the Articulator's
 * Upper Pivot (`upperPivot`) for Opening, Protrusion (SCI), and Laterotrusion (Bennett).
 *
 * Remember: In an Arcon mechanical articulator, the lower member is fixed to the bench
 * and the upper member moves posteriorly/upward on the condylar tracks to reproduce
 * exact relative mandibular protrusion and laterotrusion!
 */
export function computeUpperPivotKinematics(
  preset: ArticulatorPresetConfig,
  kin: KinematicState
): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  const basePos = new THREE.Vector3(0, preset.condyleHeightY, preset.condyleZ);

  const openRad = THREE.MathUtils.degToRad(kin.openingDeg);
  const sciRad = THREE.MathUtils.degToRad(kin.sciDeg);
  const bennettRad = THREE.MathUtils.degToRad(kin.bennettDeg);

  // 1. Protrusion: Lower jaw moves forward (+Z) & downward along SCI =>
  //    Equivalently, Upper Member moves posteriorly (-Z) and upward (+Y) along SCI slope.
  const prot = kin.protrusionMm;
  const protDz = -prot * Math.cos(sciRad);
  const protDy = prot * Math.sin(sciRad);
  // Subtle compensating Christensen pitch so anterior incisal pin follows incisal table
  const protPitch = THREE.MathUtils.degToRad(prot * 0.45);

  // 2. Laterotrusion (mm):
  //    +laterotrusionMm = Mandible moves to Patient Left (+X)
  //    -laterotrusionMm = Mandible moves to Patient Right (-X)
  //    In upper-member-moving articulator kinematics:
  //    Orbiting condyle shifts medially & forward/downward => upper pivot yaws & translates
  const lat = kin.laterotrusionMm;
  const intercondylar = preset.intercondylarWidthMm;
  const yawRad = (lat / intercondylar) * 1.12; // Horizontal rotation around working condyle
  const latDx = -lat * Math.cos(bennettRad) * 0.85;
  const latDy = Math.abs(lat) * Math.sin(sciRad) * 0.34;
  const latRoll = -(lat / intercondylar) * Math.sin(sciRad) * 0.72;

  // Hinge opening rotates Upper Member upward around -X axis (open mouth: +openRad -> -X rotation)
  const finalEuler = new THREE.Euler(
    -openRad - protPitch,
    yawRad,
    latRoll,
    'YXZ'
  );
  const quaternion = new THREE.Quaternion().setFromEuler(finalEuler);

  const position = new THREE.Vector3(
    basePos.x + latDx,
    basePos.y + protDy + latDy,
    basePos.z + protDz
  );

  return { position, quaternion };
}

export interface Rigid3PointAlignmentResult {
  matrix: THREE.Matrix4;
  rmsErrorMm: number;
  pointErrorsMm: [number, number, number];
}

/**
 * Computes the largest-eigenvalue eigenvector of a 4x4 real symmetric matrix
 * using cyclic Jacobi rotations (converges to <1e-12 in a few sweeps).
 */
function principalEigenvector4x4(mat: number[][]): [number, number, number, number] {
  const A = mat.map((row) => row.slice());
  const V = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];

  for (let sweep = 0; sweep < 24; sweep++) {
    let maxOff = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const val = Math.abs(A[i][j]);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-12) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t =
      tau >= 0
        ? 1 / (tau + Math.sqrt(1 + tau * tau))
        : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = 0;
    A[q][p] = 0;

    for (let r = 0; r < 4; r++) {
      if (r === p || r === q) continue;
      const arp = A[r][p];
      const arq = A[r][q];
      A[r][p] = c * arp - s * arq;
      A[p][r] = A[r][p];
      A[r][q] = s * arp + c * arq;
      A[q][r] = A[r][q];
    }

    for (let r = 0; r < 4; r++) {
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = c * vrp - s * vrq;
      V[r][q] = s * vrp + c * vrq;
    }
  }

  let bestCol = 0;
  let bestVal = A[0][0];
  for (let i = 1; i < 4; i++) {
    if (A[i][i] > bestVal) {
      bestVal = A[i][i];
      bestCol = i;
    }
  }

  return [V[0][bestCol], V[1][bestCol], V[2][bestCol], V[3][bestCol]];
}

/**
 * OsteoVox-style 3-Point Rigid Registration (Horn 1987 / Kabsch optimal least-squares SO(3) solver).
 * Finds the exact proper rigid transformation M (rotation R + translation t, det(R) = +1)
 * that minimizes sum_i || (R * source_i + t) - target_i ||^2 across the 3 paired landmarks,
 * returning the transformation matrix together with overall RMS error and per-point residuals (mm).
 */
export function computeRigid3PointAlignment(
  sourcePts: readonly [Vec3, Vec3, Vec3],
  targetPts: readonly [Vec3, Vec3, Vec3]
): Rigid3PointAlignmentResult | null {
  const src = sourcePts.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const dst = targetPts.map((p) => new THREE.Vector3(p.x, p.y, p.z));

  // Verify non-collinear triangles on both source and target
  const sEdge1 = new THREE.Vector3().subVectors(src[1], src[0]);
  const sEdge2 = new THREE.Vector3().subVectors(src[2], src[0]);
  const dEdge1 = new THREE.Vector3().subVectors(dst[1], dst[0]);
  const dEdge2 = new THREE.Vector3().subVectors(dst[2], dst[0]);
  const sArea2 = new THREE.Vector3().crossVectors(sEdge1, sEdge2).length();
  const dArea2 = new THREE.Vector3().crossVectors(dEdge1, dEdge2).length();
  if (sArea2 < 1e-3 || dArea2 < 1e-3) {
    return null;
  }

  // 1. Centroids
  const sMean = new THREE.Vector3()
    .add(src[0])
    .add(src[1])
    .add(src[2])
    .multiplyScalar(1 / 3);
  const dMean = new THREE.Vector3()
    .add(dst[0])
    .add(dst[1])
    .add(dst[2])
    .multiplyScalar(1 / 3);

  // 2. Cross-covariance matrix S = sum_i (s'_i * d'_i^T)
  let Sxx = 0,
    Sxy = 0,
    Sxz = 0;
  let Syx = 0,
    Syy = 0,
    Syz = 0;
  let Szx = 0,
    Szy = 0,
    Szz = 0;

  for (let i = 0; i < 3; i++) {
    const sx = src[i].x - sMean.x;
    const sy = src[i].y - sMean.y;
    const sz = src[i].z - sMean.z;
    const dx = dst[i].x - dMean.x;
    const dy = dst[i].y - dMean.y;
    const dz = dst[i].z - dMean.z;

    Sxx += sx * dx;
    Sxy += sx * dy;
    Sxz += sx * dz;
    Syx += sy * dx;
    Syy += sy * dy;
    Syz += sy * dz;
    Szx += sz * dx;
    Szy += sz * dy;
    Szz += sz * dz;
  }

  // 3. Horn 4x4 symmetric matrix N
  const N = [
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
  ];

  const [qw, qx, qy, qz] = principalEigenvector4x4(N);
  const quat = new THREE.Quaternion(qx, qy, qz, qw).normalize();

  // 4. Optimal translation t = dMean - R * sMean
  const rotatedSMean = sMean.clone().applyQuaternion(quat);
  const translation = new THREE.Vector3().subVectors(dMean, rotatedSMean);

  const matrix = new THREE.Matrix4().compose(
    translation,
    quat,
    new THREE.Vector3(1, 1, 1)
  );

  // 5. Compute residual error per landmark and overall RMS error (mm)
  const errs: [number, number, number] = [0, 0, 0];
  let sumSq = 0;
  for (let i = 0; i < 3; i++) {
    const mapped = src[i].clone().applyMatrix4(matrix);
    const e = mapped.distanceTo(dst[i]);
    errs[i] = Number(e.toFixed(2));
    sumSq += e * e;
  }
  const rmsErrorMm = Number(Math.sqrt(sumSq / 3).toFixed(2));

  return { matrix, rmsErrorMm, pointErrorsMm: errs };
}

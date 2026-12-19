import * as THREE from 'three';

export interface IcpRegistrationOptions {
  /** Optional vertex mask (1 = painted ROI vertex) on the source geometry */
  brushMask?: Uint8Array | null;
  /** If true and brushMask has painted vertices, restrict ICP strictly to brushed ROI */
  useBrushRoi?: boolean;
  /** Maximum ICP iterations (default 35) */
  maxIterations?: number;
  /** Maximum correspondence search distance in mm (default 22) */
  maxCorrespondenceDistMm?: number;
  /** Fraction of closest pairs kept per iteration for Trimmed ICP (0.5..0.95) */
  trimRatio?: number;
  /** Maximum source points sampled per iteration (default 1800) */
  maxSourceSamples?: number;
  /** Maximum target points indexed in KD-Tree (default 28000) */
  maxTargetSamples?: number;
}

export interface IcpRegistrationResult {
  /** World-space rigid delta matrix (det(R) = +1) moving current source onto target */
  matrix: THREE.Matrix4;
  /** Trimmed inlier Root Mean Square surface distance (mm) */
  rmsErrorMm: number;
  /** Trimmed inlier mean surface distance (mm) */
  meanErrorMm: number;
  /** Number of ICP iterations performed */
  iterations: number;
  /** Number of trimmed inlier point correspondences used in final step */
  matchedCount: number;
  /** Whether brush-painted ROI vertices were used */
  usedBrushRoi: boolean;
}

/**
 * Lightweight, flat typed-array 3D KD-Tree for fast exact nearest-neighbor queries.
 * Avoids JS object allocation overhead during iterative ICP matching.
 */
class FlatKdTree3D {
  readonly count: number;
  readonly coords: Float32Array; // length = count * 3
  readonly normals: Float32Array; // length = count * 3
  private readonly order: Int32Array;
  private readonly splitAxis: Uint8Array;
  private readonly splitVal: Float32Array;
  private readonly leftChild: Int32Array;
  private readonly rightChild: Int32Array;
  private readonly leafStart: Int32Array;
  private readonly leafEnd: Int32Array;
  private nodeCount = 0;

  constructor(coords: Float32Array, normals: Float32Array) {
    this.coords = coords;
    this.normals = normals;
    this.count = Math.floor(coords.length / 3);
    this.order = new Int32Array(this.count);
    for (let i = 0; i < this.count; i++) this.order[i] = i;

    const maxNodes = Math.max(8, Math.ceil(this.count / 4) * 2 + 16);
    this.splitAxis = new Uint8Array(maxNodes);
    this.splitVal = new Float32Array(maxNodes);
    this.leftChild = new Int32Array(maxNodes).fill(-1);
    this.rightChild = new Int32Array(maxNodes).fill(-1);
    this.leafStart = new Int32Array(maxNodes);
    this.leafEnd = new Int32Array(maxNodes);

    if (this.count > 0) {
      this.build(0, this.count);
    }
  }

  private build(start: number, end: number): number {
    const nodeIdx = this.nodeCount++;
    const n = end - start;
    if (n <= 12) {
      this.leftChild[nodeIdx] = -1;
      this.rightChild[nodeIdx] = -1;
      this.leafStart[nodeIdx] = start;
      this.leafEnd[nodeIdx] = end;
      return nodeIdx;
    }

    // Find bounding box extent to pick longest split axis
    let minX = Infinity,
      maxX = -Infinity;
    let minY = Infinity,
      maxY = -Infinity;
    let minZ = Infinity,
      maxZ = -Infinity;
    const coords = this.coords;
    const order = this.order;

    for (let i = start; i < end; i++) {
      const idx = order[i] * 3;
      const x = coords[idx];
      const y = coords[idx + 1];
      const z = coords[idx + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const dx = maxX - minX;
    const dy = maxY - minY;
    const dz = maxZ - minZ;
    const axis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
    const mid = (start + end) >> 1;

    this.nthElement(start, end - 1, mid, axis);

    const pivotPointIdx = order[mid] * 3 + axis;
    this.splitAxis[nodeIdx] = axis;
    this.splitVal[nodeIdx] = coords[pivotPointIdx];

    this.leftChild[nodeIdx] = this.build(start, mid);
    this.rightChild[nodeIdx] = this.build(mid, end);
    return nodeIdx;
  }

  private nthElement(left: number, right: number, k: number, axis: number) {
    const order = this.order;
    const coords = this.coords;
    let l = left;
    let r = right;

    while (l < r) {
      const mid = (l + r) >> 1;
      const pivotIdx = order[mid];
      const pivotVal = coords[pivotIdx * 3 + axis];

      let i = l;
      let j = r;
      while (i <= j) {
        while (coords[order[i] * 3 + axis] < pivotVal) i++;
        while (coords[order[j] * 3 + axis] > pivotVal) j--;
        if (i <= j) {
          const tmp = order[i];
          order[i] = order[j];
          order[j] = tmp;
          i++;
          j--;
        }
      }
      if (j < k) l = i;
      if (k < i) r = j;
    }
  }

  /**
   * Returns the point index of the nearest point within maxDistSq, or -1 if none.
   */
  nearest(
    qx: number,
    qy: number,
    qz: number,
    maxDistSq: number
  ): { index: number; distSq: number } {
    if (this.count === 0) return { index: -1, distSq: maxDistSq };

    let bestIdx = -1;
    let bestDistSq = maxDistSq;

    // Iterative DFS stack (no recursion overhead)
    const stack = new Int32Array(64);
    let sp = 0;
    stack[sp++] = 0;

    const coords = this.coords;
    const order = this.order;
    const leftChild = this.leftChild;
    const rightChild = this.rightChild;
    const splitAxis = this.splitAxis;
    const splitVal = this.splitVal;
    const leafStart = this.leafStart;
    const leafEnd = this.leafEnd;

    while (sp > 0) {
      const node = stack[--sp];
      const lc = leftChild[node];
      if (lc === -1) {
        const s = leafStart[node];
        const e = leafEnd[node];
        for (let i = s; i < e; i++) {
          const ptIdx = order[i];
          const off = ptIdx * 3;
          const dx = coords[off] - qx;
          const dy = coords[off + 1] - qy;
          const dz = coords[off + 2] - qz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestIdx = ptIdx;
          }
        }
      } else {
        const axis = splitAxis[node];
        const qVal = axis === 0 ? qx : axis === 1 ? qy : qz;
        const diff = qVal - splitVal[node];
        const nearChild = diff <= 0 ? lc : rightChild[node];
        const farChild = diff <= 0 ? rightChild[node] : lc;

        if (diff * diff < bestDistSq) {
          stack[sp++] = farChild;
        }
        stack[sp++] = nearChild;
      }
    }

    return { index: bestIdx, distSq: bestDistSq };
  }
}

/**
 * Cyclic Jacobi eigendecomposition for a 4x4 real symmetric matrix.
 * Returns the unit eigenvector corresponding to the largest eigenvalue.
 */
function principalEigenvector4x4(sym: number[][]): [number, number, number, number] {
  const A = sym.map((row) => row.slice());
  const V = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];

  for (let sweep = 0; sweep < 36; sweep++) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(A[0][1]);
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
      if (r !== p && r !== q) {
        const arp = A[r][p];
        const arq = A[r][q];
        A[r][p] = c * arp - s * arq;
        A[p][r] = A[r][p];
        A[r][q] = s * arp + c * arq;
        A[q][r] = A[r][q];
      }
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
 * Weighted Horn (1987) / Kabsch optimal rigid SO(3) transform solver.
 * Finds proper rotation quat + translation t minimizing sum_i w_i || R * p_i + t - q_i ||^2.
 */
function solveWeightedRigidStep(
  srcCoords: Float32Array,
  dstCoords: Float32Array,
  weights: Float32Array,
  pairCount: number
): { quat: THREE.Quaternion; translation: THREE.Vector3 } | null {
  if (pairCount < 3) return null;

  let wSum = 0;
  let sxMean = 0,
    syMean = 0,
    szMean = 0;
  let dxMean = 0,
    dyMean = 0,
    dzMean = 0;

  for (let i = 0; i < pairCount; i++) {
    const w = weights[i];
    const off = i * 3;
    wSum += w;
    sxMean += w * srcCoords[off];
    syMean += w * srcCoords[off + 1];
    szMean += w * srcCoords[off + 2];
    dxMean += w * dstCoords[off];
    dyMean += w * dstCoords[off + 1];
    dzMean += w * dstCoords[off + 2];
  }
  if (wSum < 1e-9) return null;

  sxMean /= wSum;
  syMean /= wSum;
  szMean /= wSum;
  dxMean /= wSum;
  dyMean /= wSum;
  dzMean /= wSum;

  let Sxx = 0,
    Sxy = 0,
    Sxz = 0;
  let Syx = 0,
    Syy = 0,
    Syz = 0;
  let Szx = 0,
    Szy = 0,
    Szz = 0;

  for (let i = 0; i < pairCount; i++) {
    const w = weights[i];
    const off = i * 3;
    const sx = srcCoords[off] - sxMean;
    const sy = srcCoords[off + 1] - syMean;
    const sz = srcCoords[off + 2] - szMean;
    const dx = dstCoords[off] - dxMean;
    const dy = dstCoords[off + 1] - dyMean;
    const dz = dstCoords[off + 2] - dzMean;

    Sxx += w * sx * dx;
    Sxy += w * sx * dy;
    Sxz += w * sx * dz;
    Syx += w * sy * dx;
    Syy += w * sy * dy;
    Syz += w * sy * dz;
    Szx += w * sz * dx;
    Szy += w * sz * dy;
    Szz += w * sz * dz;
  }

  const N = [
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
  ];

  const [qw, qx, qy, qz] = principalEigenvector4x4(N);
  const quat = new THREE.Quaternion(qx, qy, qz, qw).normalize();

  const rotatedSMean = new THREE.Vector3(sxMean, syMean, szMean).applyQuaternion(quat);
  const translation = new THREE.Vector3(
    dxMean - rotatedSMean.x,
    dyMean - rotatedSMean.y,
    dzMean - rotatedSMean.z
  );

  return { quat, translation };
}

/**
 * Extracts world-space sampled vertices and normals from a list of Three.js meshes.
 */
function sampleMeshesWorldPoints(
  meshes: THREE.Object3D[],
  maxSamples: number
): { coords: Float32Array; normals: Float32Array; count: number } {
  const validMeshes: THREE.Mesh[] = [];
  let totalVerts = 0;

  for (const obj of meshes) {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) continue;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos || pos.count === 0) continue;
    mesh.updateMatrixWorld(true);
    if (!mesh.geometry.getAttribute('normal')) {
      mesh.geometry.computeVertexNormals();
    }
    validMeshes.push(mesh);
    totalVerts += pos.count;
  }

  if (totalVerts === 0) {
    return { coords: new Float32Array(0), normals: new Float32Array(0), count: 0 };
  }

  const stride = Math.max(1, Math.floor(totalVerts / maxSamples));
  const estCount = Math.ceil(totalVerts / stride);
  const coords = new Float32Array(estCount * 3);
  const normals = new Float32Array(estCount * 3);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();
  let out = 0;

  for (const mesh of validMeshes) {
    const pos = mesh.geometry.getAttribute('position');
    const norm = mesh.geometry.getAttribute('normal');
    const mw = mesh.matrixWorld;
    normalMat.getNormalMatrix(mw);

    for (let i = 0; i < pos.count && out < estCount; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mw);
      coords[out * 3] = v.x;
      coords[out * 3 + 1] = v.y;
      coords[out * 3 + 2] = v.z;

      if (norm) {
        n.fromBufferAttribute(norm, i).applyMatrix3(normalMat).normalize();
        normals[out * 3] = n.x;
        normals[out * 3 + 1] = n.y;
        normals[out * 3 + 2] = n.z;
      } else {
        normals[out * 3] = 0;
        normals[out * 3 + 1] = 1;
        normals[out * 3 + 2] = 0;
      }
      out++;
    }
  }

  return {
    coords: coords.subarray(0, out * 3),
    normals: normals.subarray(0, out * 3),
    count: out,
  };
}

/**
 * Extracts world-space source points from the active Extra Scan mesh.
 * When `useBrushRoi` is true and the brush mask has painted vertices, samples strictly
 * from the painted vertices so ICP locks onto the user-brushed anatomical region.
 */
function sampleSourceMeshPoints(
  srcMesh: THREE.Mesh,
  brushMask: Uint8Array | null | undefined,
  useBrushRoi: boolean,
  maxSamples: number
): { coords: Float32Array; normals: Float32Array; count: number; usedBrushRoi: boolean } {
  const geom = srcMesh.geometry;
  const pos = geom?.getAttribute('position');
  if (!pos || pos.count === 0) {
    return {
      coords: new Float32Array(0),
      normals: new Float32Array(0),
      count: 0,
      usedBrushRoi: false,
    };
  }

  srcMesh.updateMatrixWorld(true);
  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  const norm = geom.getAttribute('normal');
  const mw = srcMesh.matrixWorld;
  const normalMat = new THREE.Matrix3().getNormalMatrix(mw);

  // Collect painted vertex indices if Brush ROI mode is requested
  let paintedIndices: number[] | null = null;
  if (useBrushRoi) {
    if (!brushMask || brushMask.length !== pos.count) {
      return {
        coords: new Float32Array(0),
        normals: new Float32Array(0),
        count: 0,
        usedBrushRoi: true,
      };
    }
    const list: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (brushMask[i] === 1) list.push(i);
    }
    if (list.length < 6) {
      return {
        coords: new Float32Array(0),
        normals: new Float32Array(0),
        count: 0,
        usedBrushRoi: true,
      };
    }
    paintedIndices = list;
  }

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  if (paintedIndices) {
    const stride = Math.max(1, Math.floor(paintedIndices.length / maxSamples));
    const est = Math.ceil(paintedIndices.length / stride);
    const coords = new Float32Array(est * 3);
    const normals = new Float32Array(est * 3);
    let out = 0;

    for (let j = 0; j < paintedIndices.length && out < est; j += stride) {
      const idx = paintedIndices[j];
      v.fromBufferAttribute(pos, idx).applyMatrix4(mw);
      coords[out * 3] = v.x;
      coords[out * 3 + 1] = v.y;
      coords[out * 3 + 2] = v.z;

      if (norm) {
        n.fromBufferAttribute(norm, idx).applyMatrix3(normalMat).normalize();
        normals[out * 3] = n.x;
        normals[out * 3 + 1] = n.y;
        normals[out * 3 + 2] = n.z;
      } else {
        normals[out * 3] = 0;
        normals[out * 3 + 1] = 1;
        normals[out * 3 + 2] = 0;
      }
      out++;
    }
    return {
      coords: coords.subarray(0, out * 3),
      normals: normals.subarray(0, out * 3),
      count: out,
      usedBrushRoi: true,
    };
  }

  // Full surface sampling
  const stride = Math.max(1, Math.floor(pos.count / maxSamples));
  const est = Math.ceil(pos.count / stride);
  const coords = new Float32Array(est * 3);
  const normals = new Float32Array(est * 3);
  let out = 0;

  for (let i = 0; i < pos.count && out < est; i += stride) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mw);
    coords[out * 3] = v.x;
    coords[out * 3 + 1] = v.y;
    coords[out * 3 + 2] = v.z;

    if (norm) {
      n.fromBufferAttribute(norm, i).applyMatrix3(normalMat).normalize();
      normals[out * 3] = n.x;
      normals[out * 3 + 1] = n.y;
      normals[out * 3 + 2] = n.z;
    } else {
      normals[out * 3] = 0;
      normals[out * 3 + 1] = 1;
      normals[out * 3 + 2] = 0;
    }
    out++;
  }

  return {
    coords: coords.subarray(0, out * 3),
    normals: normals.subarray(0, out * 3),
    count: out,
    usedBrushRoi: false,
  };
}

/**
 * Trimmed Rigid ICP Surface Best-Fit Registration (Full Surface or Brush-Painted ROI).
 * Uses exact 3D KD-Tree nearest-neighbor lookup, automatic winding-tolerant normal
 * consistency check, adaptive outlier trimming, Cauchy IRLS weighting, and Horn SO(3) solving.
 */
export function runSurfaceIcpRegistration(
  srcMesh: THREE.Mesh,
  targetMeshes: THREE.Object3D[],
  options: IcpRegistrationOptions = {}
): IcpRegistrationResult | null {
  const {
    brushMask = null,
    useBrushRoi = false,
    maxIterations = 35,
    maxCorrespondenceDistMm = 24,
    trimRatio = useBrushRoi ? 0.85 : 0.72,
    maxSourceSamples = useBrushRoi ? 2000 : 1600,
    maxTargetSamples = 28000,
  } = options;

  const src = sampleSourceMeshPoints(srcMesh, brushMask, useBrushRoi, maxSourceSamples);
  if (src.count < 6) return null;

  const tgt = sampleMeshesWorldPoints(targetMeshes, maxTargetSamples);
  if (tgt.count < 12) return null;

  const kdTree = new FlatKdTree3D(tgt.coords, tgt.normals);

  // Working transformed copy of source coordinates & normals
  const curCoords = new Float32Array(src.coords);
  const curNormals = new Float32Array(src.normals);

  const cumMatrix = new THREE.Matrix4(); // identity
  const stepMat = new THREE.Matrix4();
  const unitScale = new THREE.Vector3(1, 1, 1);

  const candSrcIdx = new Int32Array(src.count);
  const candTgtIdx = new Int32Array(src.count);
  const candDistSq = new Float32Array(src.count);
  const sortOrder = new Int32Array(src.count);

  const pairSrc = new Float32Array(src.count * 3);
  const pairDst = new Float32Array(src.count * 3);
  const pairW = new Float32Array(src.count);

  let maxDistSq = maxCorrespondenceDistMm * maxCorrespondenceDistMm;
  let lastRms = 0;
  let lastMean = 0;
  let lastMatched = 0;
  let itersDone = 0;

  // Detect whether normals are generally aligned or inverted on iteration 0
  let useAbsNormalDot = false;

  for (let iter = 0; iter < maxIterations; iter++) {
    itersDone = iter + 1;

    // 1. Find nearest neighbor for each source sample
    let candCount = 0;
    let posDotCount = 0;
    let negDotCount = 0;

    for (let i = 0; i < src.count; i++) {
      const off = i * 3;
      const hit = kdTree.nearest(
        curCoords[off],
        curCoords[off + 1],
        curCoords[off + 2],
        maxDistSq
      );
      if (hit.index < 0) continue;

      const tOff = hit.index * 3;
      const dot =
        curNormals[off] * tgt.normals[tOff] +
        curNormals[off + 1] * tgt.normals[tOff + 1] +
        curNormals[off + 2] * tgt.normals[tOff + 2];

      if (iter === 0) {
        if (dot > 0.2) posDotCount++;
        else if (dot < -0.2) negDotCount++;
      }

      const normalOk =
        iter === 0
          ? Math.abs(dot) >= 0.15
          : useAbsNormalDot
            ? Math.abs(dot) >= 0.25
            : dot >= 0.2;

      if (!normalOk) continue;

      candSrcIdx[candCount] = i;
      candTgtIdx[candCount] = hit.index;
      candDistSq[candCount] = hit.distSq;
      sortOrder[candCount] = candCount;
      candCount++;
    }

    if (iter === 0 && negDotCount > posDotCount * 1.25) {
      useAbsNormalDot = true;
    }

    // Fallback without normal filtering if too few correspondences survived
    if (candCount < 8) {
      candCount = 0;
      for (let i = 0; i < src.count; i++) {
        const off = i * 3;
        const hit = kdTree.nearest(
          curCoords[off],
          curCoords[off + 1],
          curCoords[off + 2],
          maxDistSq
        );
        if (hit.index < 0) continue;
        candSrcIdx[candCount] = i;
        candTgtIdx[candCount] = hit.index;
        candDistSq[candCount] = hit.distSq;
        sortOrder[candCount] = candCount;
        candCount++;
      }
    }

    if (candCount < 6) break;

    // 2. Sort candidates by squared distance for Trimmed ICP outlier rejection
    const activeOrder = Array.from(sortOrder.subarray(0, candCount));
    activeOrder.sort((a, b) => candDistSq[a] - candDistSq[b]);

    const medianDist = Math.sqrt(candDistSq[activeOrder[candCount >> 1]]);
    const keepTarget = Math.max(6, Math.min(candCount, Math.floor(candCount * trimRatio)));
    const adaptiveCap = Math.max(medianDist * 2.6, 0.85);
    const adaptiveCapSq = adaptiveCap * adaptiveCap;
    const sigma = Math.max(medianDist * 1.5, 0.35);
    const invSigmaSq = 1 / (sigma * sigma);

    let pairCount = 0;
    let sumSq = 0;
    let sumDist = 0;

    for (let k = 0; k < keepTarget; k++) {
      const cIdx = activeOrder[k];
      const d2 = candDistSq[cIdx];
      if (d2 > adaptiveCapSq && pairCount >= 12) break;

      const sOff = candSrcIdx[cIdx] * 3;
      const tOff = candTgtIdx[cIdx] * 3;
      const pOff = pairCount * 3;

      pairSrc[pOff] = curCoords[sOff];
      pairSrc[pOff + 1] = curCoords[sOff + 1];
      pairSrc[pOff + 2] = curCoords[sOff + 2];

      pairDst[pOff] = tgt.coords[tOff];
      pairDst[pOff + 1] = tgt.coords[tOff + 1];
      pairDst[pOff + 2] = tgt.coords[tOff + 2];

      // Cauchy robust weight suppresses remaining partial-overlap edge outliers
      pairW[pairCount] = 1 / (1 + d2 * invSigmaSq);
      sumSq += d2;
      sumDist += Math.sqrt(d2);
      pairCount++;
    }

    if (pairCount < 6) break;

    // 3. Solve weighted Horn SO(3) rigid step
    const step = solveWeightedRigidStep(pairSrc, pairDst, pairW, pairCount);
    if (!step) break;

    stepMat.compose(step.translation, step.quat, unitScale);
    cumMatrix.premultiply(stepMat);

    // 4. Apply incremental step to working source coordinates & normals
    const te = stepMat.elements;
    const r00 = te[0],
      r01 = te[4],
      r02 = te[8],
      tx = te[12];
    const r10 = te[1],
      r11 = te[5],
      r12 = te[9],
      ty = te[13];
    const r20 = te[2],
      r21 = te[6],
      r22 = te[10],
      tz = te[14];

    for (let i = 0; i < src.count; i++) {
      const off = i * 3;
      const x = curCoords[off];
      const y = curCoords[off + 1];
      const z = curCoords[off + 2];
      curCoords[off] = r00 * x + r01 * y + r02 * z + tx;
      curCoords[off + 1] = r10 * x + r11 * y + r12 * z + ty;
      curCoords[off + 2] = r20 * x + r21 * y + r22 * z + tz;

      const nx = curNormals[off];
      const ny = curNormals[off + 1];
      const nz = curNormals[off + 2];
      curNormals[off] = r00 * nx + r01 * ny + r02 * nz;
      curNormals[off + 1] = r10 * nx + r11 * ny + r12 * nz;
      curNormals[off + 2] = r20 * nx + r21 * ny + r22 * nz;
    }

    lastRms = Math.sqrt(sumSq / pairCount);
    lastMean = sumDist / pairCount;
    lastMatched = pairCount;

    // Tighten search radius progressively as convergence improves
    const nextCap = Math.min(maxCorrespondenceDistMm, Math.max(3.0, medianDist * 4.0));
    maxDistSq = nextCap * nextCap;

    // Convergence check (sub-0.005mm translation & sub-0.01deg rotation)
    const transMag = step.translation.length();
    const clampedW = Math.min(1, Math.max(-1, Math.abs(step.quat.w)));
    const rotDeg = THREE.MathUtils.radToDeg(2 * Math.acos(clampedW));
    if (transMag < 0.005 && rotDeg < 0.015) {
      break;
    }
  }

  if (lastMatched < 6) return null;

  return {
    matrix: cumMatrix,
    rmsErrorMm: Number(lastRms.toFixed(2)),
    meanErrorMm: Number(lastMean.toFixed(2)),
    iterations: itersDone,
    matchedCount: lastMatched,
    usedBrushRoi: src.usedBrushRoi,
  };
}

export interface SurfaceDeviationMapResult {
  /** Per-vertex signed distance (mm); NaN when outside overlap cutoff */
  signedDistances: Float32Array;
  rmsMm: number;
  meanAbsMm: number;
  withinTolPct: number;
  overlapPct: number;
  maxPosMm: number;
  maxNegMm: number;
}

export interface SurfaceDeviationMapOptions {
  /** Override world matrix of srcMesh (e.g., post-alignment matrix before React re-render) */
  overrideSrcWorldMatrix?: THREE.Matrix4;
  /** Maximum overlap search distance in mm (vertices farther than this are marked NaN) */
  maxSearchDistMm?: number;
  /** Tight fit tolerance band in mm used for withinTolPct statistic (default 0.25mm) */
  toleranceMm?: number;
  /** Max target vertices indexed in KD-Tree (default 36000) */
  maxTargetSamples?: number;
}

/**
 * Computes a per-vertex signed surface deviation map (mm) from `srcMesh` to `targetMeshes`
 * using the flat 3D KD-Tree. Automatically reconciles STL normal winding consistency so
 * positive (+) means outward deviation and negative (-) means inward penetration/recess.
 */
export function computeSurfaceDeviationMap(
  srcMesh: THREE.Mesh,
  targetMeshes: THREE.Object3D[],
  options: SurfaceDeviationMapOptions = {}
): SurfaceDeviationMapResult | null {
  const {
    overrideSrcWorldMatrix,
    maxSearchDistMm = 10,
    toleranceMm = 0.25,
    maxTargetSamples = 36000,
  } = options;

  const geom = srcMesh.geometry;
  const pos = geom?.getAttribute('position');
  if (!pos || pos.count === 0) return null;

  const tgt = sampleMeshesWorldPoints(targetMeshes, maxTargetSamples);
  if (tgt.count < 6) return null;

  const kdTree = new FlatKdTree3D(tgt.coords, tgt.normals);

  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  const norm = geom.getAttribute('normal');

  srcMesh.updateMatrixWorld(true);
  const mw = overrideSrcWorldMatrix ?? srcMesh.matrixWorld;
  const te = mw.elements;
  const m00 = te[0],
    m01 = te[4],
    m02 = te[8],
    m03 = te[12];
  const m10 = te[1],
    m11 = te[5],
    m12 = te[9],
    m13 = te[13];
  const m20 = te[2],
    m21 = te[6],
    m22 = te[10],
    m23 = te[14];

  const normalMat = new THREE.Matrix3().getNormalMatrix(mw);
  const ne = normalMat.elements;
  const n00 = ne[0],
    n01 = ne[3],
    n02 = ne[6];
  const n10 = ne[1],
    n11 = ne[4],
    n12 = ne[7];
  const n20 = ne[2],
    n21 = ne[5],
    n22 = ne[8];

  const vertCount = pos.count;
  const signedDistances = new Float32Array(vertCount);
  const maxDistSq = maxSearchDistMm * maxSearchDistMm;
  const posArr = pos.array as Float32Array;
  const normArr = norm ? (norm.array as Float32Array) : null;

  // Quick pre-pass on a small subset to detect whether target STL normals are flipped
  let normalSignFlip = 1;
  if (normArr) {
    let posVotes = 0;
    let negVotes = 0;
    const probeStride = Math.max(1, Math.floor(vertCount / 400));
    for (let i = 0; i < vertCount; i += probeStride) {
      const off = i * 3;
      const lx = posArr[off];
      const ly = posArr[off + 1];
      const lz = posArr[off + 2];
      const wx = m00 * lx + m01 * ly + m02 * lz + m03;
      const wy = m10 * lx + m11 * ly + m12 * lz + m13;
      const wz = m20 * lx + m21 * ly + m22 * lz + m23;

      const hit = kdTree.nearest(wx, wy, wz, maxDistSq);
      if (hit.index < 0) continue;

      const lnx = normArr[off];
      const lny = normArr[off + 1];
      const lnz = normArr[off + 2];
      const wnx = n00 * lnx + n01 * lny + n02 * lnz;
      const wny = n10 * lnx + n11 * lny + n12 * lnz;
      const wnz = n20 * lnx + n21 * lny + n22 * lnz;

      const tOff = hit.index * 3;
      const dot =
        wnx * tgt.normals[tOff] +
        wny * tgt.normals[tOff + 1] +
        wnz * tgt.normals[tOff + 2];
      if (dot > 0.15) posVotes++;
      else if (dot < -0.15) negVotes++;
    }
    if (negVotes > posVotes * 1.25) {
      normalSignFlip = -1;
    }
  }

  let overlapCount = 0;
  let withinTolCount = 0;
  let sumSq = 0;
  let sumAbs = 0;
  let maxPos = 0;
  let maxNeg = 0;

  for (let i = 0; i < vertCount; i++) {
    const off = i * 3;
    const lx = posArr[off];
    const ly = posArr[off + 1];
    const lz = posArr[off + 2];

    const wx = m00 * lx + m01 * ly + m02 * lz + m03;
    const wy = m10 * lx + m11 * ly + m12 * lz + m13;
    const wz = m20 * lx + m21 * ly + m22 * lz + m23;

    const hit = kdTree.nearest(wx, wy, wz, maxDistSq);
    if (hit.index < 0) {
      signedDistances[i] = Number.NaN;
      continue;
    }

    const dist = Math.sqrt(hit.distSq);
    const tOff = hit.index * 3;
    const dx = wx - tgt.coords[tOff];
    const dy = wy - tgt.coords[tOff + 1];
    const dz = wz - tgt.coords[tOff + 2];

    const dot =
      (dx * tgt.normals[tOff] + dy * tgt.normals[tOff + 1] + dz * tgt.normals[tOff + 2]) *
      normalSignFlip;
    const signed = dot >= 0 ? dist : -dist;
    signedDistances[i] = signed;

    overlapCount++;
    sumSq += hit.distSq;
    sumAbs += dist;
    if (dist <= toleranceMm) withinTolCount++;
    if (signed > maxPos) maxPos = signed;
    if (signed < maxNeg) maxNeg = signed;
  }

  const rms = overlapCount > 0 ? Math.sqrt(sumSq / overlapCount) : 0;
  const meanAbs = overlapCount > 0 ? sumAbs / overlapCount : 0;
  const withinTolPct = overlapCount > 0 ? (withinTolCount / overlapCount) * 100 : 0;
  const overlapPct = (overlapCount / vertCount) * 100;

  return {
    signedDistances,
    rmsMm: Number(rms.toFixed(2)),
    meanAbsMm: Number(meanAbs.toFixed(2)),
    withinTolPct: Number(withinTolPct.toFixed(1)),
    overlapPct: Number(overlapPct.toFixed(1)),
    maxPosMm: Number(maxPos.toFixed(2)),
    maxNegMm: Number(maxNeg.toFixed(2)),
  };
}

/**
 * Dental CAD inspection colormap ramp (Geomagic / Medit / 3Shape convention):
 *  -rangeMm  -> Deep Blue   (#1d4ed8)
 *  -0.5*rng  -> Sky / Cyan  (#22d3ee)
 *  ±tol      -> Emerald     (#10b981)
 *  +0.5*rng  -> Yellow      (#facc15)
 *  +rangeMm  -> Vivid Red   (#ef4444)
 *  NaN (non-overlapping) -> Softened neutral base mesh color
 */
export function writeSignedDeviationColor(
  signedDistMm: number,
  rangeMm: number,
  baseR: number,
  baseG: number,
  baseB: number,
  outArr: Float32Array,
  offset: number
): void {
  if (Number.isNaN(signedDistMm)) {
    // Softly desaturated base tint for non-overlapping regions outside search cutoff
    const lum = baseR * 0.299 + baseG * 0.587 + baseB * 0.114;
    outArr[offset] = baseR * 0.55 + lum * 0.3 + 0.08;
    outArr[offset + 1] = baseG * 0.55 + lum * 0.3 + 0.09;
    outArr[offset + 2] = baseB * 0.55 + lum * 0.3 + 0.11;
    return;
  }

  const safeRange = Math.max(0.2, rangeMm);
  const t = Math.max(-1, Math.min(1, signedDistMm / safeRange));

  // Green center zone around 0 (±10% of range)
  let r: number;
  let g: number;
  let b: number;

  if (Math.abs(t) <= 0.1) {
    // Pure emerald green (#10b981 -> linear approx 0.06, 0.72, 0.45)
    r = 0.06;
    g = 0.72;
    b = 0.44;
  } else if (t > 0) {
    // Positive deviation: Emerald -> Yellow -> Orange -> Red
    const u = (t - 0.1) / 0.9; // 0..1
    if (u < 0.42) {
      const k = u / 0.42;
      // Emerald (0.06, 0.72, 0.44) -> Yellow (0.98, 0.80, 0.08)
      r = 0.06 + (0.98 - 0.06) * k;
      g = 0.72 + (0.8 - 0.72) * k;
      b = 0.44 + (0.08 - 0.44) * k;
    } else if (u < 0.75) {
      const k = (u - 0.42) / 0.33;
      // Yellow (0.98, 0.80, 0.08) -> Orange (0.98, 0.45, 0.09)
      r = 0.98;
      g = 0.8 + (0.45 - 0.8) * k;
      b = 0.08 + (0.09 - 0.08) * k;
    } else {
      const k = (u - 0.75) / 0.25;
      // Orange (0.98, 0.45, 0.09) -> Vivid Red (0.92, 0.15, 0.15)
      r = 0.98 + (0.92 - 0.98) * k;
      g = 0.45 + (0.15 - 0.45) * k;
      b = 0.09 + (0.15 - 0.09) * k;
    }
  } else {
    // Negative deviation: Emerald -> Cyan -> Sky Blue -> Deep Blue
    const u = (-t - 0.1) / 0.9; // 0..1
    if (u < 0.42) {
      const k = u / 0.42;
      // Emerald (0.06, 0.72, 0.44) -> Cyan (0.08, 0.78, 0.90)
      r = 0.06 + (0.08 - 0.06) * k;
      g = 0.72 + (0.78 - 0.72) * k;
      b = 0.44 + (0.9 - 0.44) * k;
    } else if (u < 0.75) {
      const k = (u - 0.42) / 0.33;
      // Cyan (0.08, 0.78, 0.90) -> Sky Blue (0.18, 0.46, 0.96)
      r = 0.08 + (0.18 - 0.08) * k;
      g = 0.78 + (0.46 - 0.78) * k;
      b = 0.9 + (0.96 - 0.9) * k;
    } else {
      const k = (u - 0.75) / 0.25;
      // Sky Blue (0.18, 0.46, 0.96) -> Deep Cobalt Blue (0.11, 0.22, 0.80)
      r = 0.18 + (0.11 - 0.18) * k;
      g = 0.46 + (0.22 - 0.46) * k;
      b = 0.96 + (0.8 - 0.96) * k;
    }
  }

  outArr[offset] = r;
  outArr[offset + 1] = g;
  outArr[offset + 2] = b;
}


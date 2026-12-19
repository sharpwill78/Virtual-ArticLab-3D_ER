import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_BONWILL_OFFSET,
  getLandmarkMeta,
  gumballTargetToExtraKey,
  type AlignArch,
  type AlignMode,
  type ArchColorState,
  type ArchTransformOffset,
  type ArticulatorPresetConfig,
  type CameraPreset,
  type CameraProjection,
  type ContactExcursionKind,
  type ContactLayerVisibility,
  type ExcursionPreset,
  type ExportItemKey,
  type ExtraAlignColormapStats,
  type ExtraAlignPointIndex,
  type ExtraAlignPointRole,
  type ExtraAlignState,
  type ExtraScanConfig,
  type ExtraScanKey,
  type GumballState,
  type InterferenceHotspot,
  type KinematicState,
  type LandmarkKey,
  type LandmarkSet,
  type OcclusionColorMode,
  type OcclusionReport,
  type Vec3,
  type VisibilityState,
} from '../types/dental';
import {
  buildArticulatorRig,
  buildBonwillGuideSolidExportGroup,
  type ArticulatorRig,
} from '../engine/articulatorBuilder';
import {
  computeAutoAlignMatrix,
  computeRigid3PointAlignment,
  computeUpperPivotKinematics,
} from '../engine/alignmentMath';
import {
  computeSurfaceDeviationMap,
  runSurfaceIcpRegistration,
  writeSignedDeviationColor,
} from '../engine/icpRegistration';
import {
  analyzeOcclusalInterference,
  buildOcclusionReportFromSession,
  clearOcclusionHeatmap,
  createLiveOcclusionSession,
  recolorArchMeshes,
  resetLiveExcursionLayers,
  stampLiveOcclusionPose,
  type LiveOcclusionSession,
} from '../engine/occlusionAnalyzer';
import {
  exportObjectToBinaryStl,
  exportObjectToBinaryStlBytes,
} from '../engine/dentalModelGenerator';
import { createZipBlob, type ZipEntryInput } from '../engine/zipBuilder';
import { useLanguage } from '../i18n/LanguageContext';

export interface ExtraScan3PointAlignOutput {
  alignedMatrices: Partial<Record<ExtraScanKey, number[]>>;
  rmsErrorMm: number;
  pointErrorsMm: [number, number, number];
  colormapStats: ExtraAlignColormapStats | null;
}

export interface ExtraScanIcpAlignOutput {
  alignedMatrices: Partial<Record<ExtraScanKey, number[]>>;
  rmsErrorMm: number;
  meanErrorMm: number;
  iterations: number;
  matchedCount: number;
  usedBrushRoi: boolean;
  colormapStats: ExtraAlignColormapStats | null;
}

export interface ExtraScanSlotData {
  geometry: THREE.BufferGeometry | null;
  config: ExtraScanConfig;
}

export interface ExtraScanGumballDelta {
  gumballMatrix: number[];
  deltaPos: Vec3;
  deltaRotDeg: Vec3;
}

export interface ExtraViewportBuffersSnapshot {
  brushMasks: Record<ExtraScanKey, Uint8Array | null>;
  deviationMaps: Record<ExtraScanKey, Float32Array | null>;
}

export interface ArticulatorViewportHandle {
  focusCameraPreset: (preset: CameraPreset) => void;
  focusWorldPoint: (pt: Vec3) => void;
  replayMountingAnimation: () => void;
  exportArticulatorStl: () => void;
  exportAlignedArchStl: (arch: 'upper' | 'lower') => void;
  exportSingleStl: (target: ExportItemKey) => boolean;
  exportAllZip: () => Promise<number>;
  computeExtraScan3PointAlignment: () => ExtraScan3PointAlignOutput | null;
  computeExtraScanIcpAlignment: (
    useBrushRoi: boolean,
    liveMode?: boolean
  ) => ExtraScanIcpAlignOutput | null;
  clearExtraBrushMask: (key: ExtraScanKey) => void;
  clearExtraDeviationMap: (key?: ExtraScanKey) => void;
  captureExtraViewportBuffers: () => ExtraViewportBuffersSnapshot;
  restoreExtraViewportBuffers: (snapshot: ExtraViewportBuffersSnapshot) => void;
  applyExtraGumballStep: (
    targetKey: ExtraScanKey,
    axis: 'x' | 'y' | 'z',
    kind: 'pos' | 'rotDeg',
    delta: number
  ) => Partial<Record<ExtraScanKey, number[]>> | null;
}

interface ArticulatorViewportProps {
  preset: ArticulatorPresetConfig;
  customArticulatorGeometry: THREE.BufferGeometry | null;
  customArticulatorRotateZUp?: boolean;
  upperGeometry: THREE.BufferGeometry;
  lowerGeometry: THREE.BufferGeometry;
  extraScans: Record<ExtraScanKey, ExtraScanSlotData>;
  extraAlign: ExtraAlignState;
  landmarks: LandmarkSet;
  alignMode: AlignMode;
  alignArch: AlignArch;
  activePickLandmark: LandmarkKey | null;
  isMounted: boolean;
  mountAnimToken: number;
  kinematics: KinematicState;
  visibility: VisibilityState;
  archColors: ArchColorState;
  gumball: GumballState;
  occlusionMode: OcclusionColorMode;
  occlusionToleranceMm: number;
  analysisVersion: number;
  cameraProjection: CameraProjection;
  onPickLandmark: (key: LandmarkKey, localPos: Vec3) => void;
  onPickExtraAlignPoint: (
    role: ExtraAlignPointRole,
    index: ExtraAlignPointIndex,
    pos: Vec3
  ) => void;
  onExtraBrushCountChange: (key: ExtraScanKey, count: number) => void;
  onLiveBrushIcp: () => void;
  onGumballTransformChange: (
    upper: ArchTransformOffset,
    lower: ArchTransformOffset
  ) => void;
  onExtraGumballTransformChange: (
    updates: Partial<Record<ExtraScanKey, ExtraScanGumballDelta>>
  ) => void;
  onOcclusionReport: (report: OcclusionReport) => void;
  onKinematicTick: (patch: Partial<KinematicState>) => void;
  onSelectHotspot: (hotspot: InterferenceHotspot) => void;
}

interface ProjectedPin {
  id: string;
  label: string;
  sublabel?: string;
  color: string;
  x: number;
  y: number;
  visible: boolean;
  kind: 'landmark' | 'hotspot' | 'extra-align';
  contactKind?: ContactExcursionKind;
  opacity?: number;
  hotspot?: InterferenceHotspot;
}

const EXTRA_SCAN_KEYS: ExtraScanKey[] = ['facial', 'ct', 'extraUpper', 'extraLower'];
const EXTRA_ALIGN_PAIR_COLORS = [
  { hex: 0xef4444, css: '#ef4444' },
  { hex: 0x22c55e, css: '#22c55e' },
  { hex: 0x38bdf8, css: '#38bdf8' },
] as const;

function toContactLayerVisibility(vis: VisibilityState): ContactLayerVisibility {
  return {
    showCentric: vis.showCentricContacts,
    centricOpacity: vis.centricContactOpacity,
    showLeftLaterotrusion: vis.showLeftLaterotrusionContacts,
    leftLaterotrusionOpacity: vis.leftLaterotrusionContactOpacity,
    showRightLaterotrusion: vis.showRightLaterotrusionContacts,
    rightLaterotrusionOpacity: vis.rightLaterotrusionContactOpacity,
    showProtrusion: vis.showProtrusionContacts,
    protrusionOpacity: vis.protrusionContactOpacity,
  };
}

function getContactKindVisibility(
  vis: VisibilityState,
  kind: ContactExcursionKind = 'static'
): { visible: boolean; opacity: number } {
  if (kind === 'laterotrusion-left') {
    return {
      visible: vis.showLeftLaterotrusionContacts && vis.leftLaterotrusionContactOpacity > 0.02,
      opacity: THREE.MathUtils.clamp(vis.leftLaterotrusionContactOpacity, 0, 1),
    };
  }
  if (kind === 'laterotrusion-right') {
    return {
      visible: vis.showRightLaterotrusionContacts && vis.rightLaterotrusionContactOpacity > 0.02,
      opacity: THREE.MathUtils.clamp(vis.rightLaterotrusionContactOpacity, 0, 1),
    };
  }
  if (kind === 'protrusion') {
    return {
      visible: vis.showProtrusionContacts && vis.protrusionContactOpacity > 0.02,
      opacity: THREE.MathUtils.clamp(vis.protrusionContactOpacity, 0, 1),
    };
  }
  return {
    visible: vis.showCentricContacts && vis.centricContactOpacity > 0.02,
    opacity: THREE.MathUtils.clamp(vis.centricContactOpacity, 0, 1),
  };
}

// Reusable math scratchpad (zero GC inside animation loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vPos0 = new THREE.Vector3();
const _vPos1 = new THREE.Vector3();
const _vScale0 = new THREE.Vector3();
const _vScale1 = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _qInterp = new THREE.Quaternion();
const _posInterp = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _mouseNdc = new THREE.Vector2();
const _switchDir = new THREE.Vector3();

// Orthographic camera base frustum half-height (mm) & fixed reference eye distance for crisp panning
const ORTHO_BASE_HALF_H = 100;
const ORTHO_EYE_DIST = 260;
const PERSP_FOV_DEG = 38;
const PERSP_HALF_TAN = Math.tan(THREE.MathUtils.degToRad(PERSP_FOV_DEG * 0.5));

function createLabBenchFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#121820';
  ctx.fillRect(0, 0, size, size);

  // Subtle calibration grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  const step = size / 8;
  for (let i = 0; i <= 8; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major cross line
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, size - 1.5, size - 1.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(2, 6, 12, 0.65)');
  grad.addColorStop(0.55, 'rgba(2, 6, 12, 0.28)');
  grad.addColorStop(1, 'rgba(2, 6, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ArticulatorViewport = React.forwardRef<
  ArticulatorViewportHandle,
  ArticulatorViewportProps
>(function ArticulatorViewport(props, ref) {
  const {
    preset,
    customArticulatorGeometry,
    customArticulatorRotateZUp = false,
    upperGeometry,
    lowerGeometry,
    extraScans,
    extraAlign,
    landmarks,
    alignMode,
    alignArch,
    activePickLandmark,
    isMounted,
    mountAnimToken,
    kinematics,
    visibility,
    archColors,
    gumball,
    occlusionMode,
    occlusionToleranceMm,
    analysisVersion,
    cameraProjection,
    onPickLandmark,
    onPickExtraAlignPoint,
    onGumballTransformChange,
    onOcclusionReport,
    onKinematicTick,
    onSelectHotspot,
  } = props;

  const { pick } = useLanguage();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [projectedPins, setProjectedPins] = useState<ProjectedPin[]>([]);

  // Mutable state bridge so WebGL loop never tears down on React state changes
  const propsRef = useRef(props);
  propsRef.current = props;

  // Engine internal refs
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    perspCamera: THREE.PerspectiveCamera;
    orthoCamera: THREE.OrthographicCamera;
    activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    controls: TrackballControls;
    transformControls: TransformControls;
    gumballHelper: THREE.Object3D;
    isSoftwareGl: boolean;
    rig: ArticulatorRig | null;
    upperGumballPivot: THREE.Group;
    upperGumballInner: THREE.Group;
    lowerGumballPivot: THREE.Group;
    lowerGumballInner: THREE.Group;
    extraGumballPivot: THREE.Group;
    upperAlignGroup: THREE.Group;
    lowerAlignGroup: THREE.Group;
    upperMesh: THREE.Mesh;
    lowerMesh: THREE.Mesh;
    extraGroups: Record<ExtraScanKey, THREE.Group>;
    extraMeshes: Record<ExtraScanKey, THREE.Mesh>;
    brushMasks: Record<ExtraScanKey, Uint8Array | null>;
    deviationMaps: Record<ExtraScanKey, Float32Array | null>;
    landmarkGroup: THREE.Group;
    extraAlignGroup: THREE.Group;
    hotspotGroup: THREE.Group;
    hoverRing: THREE.Mesh;
    brushCursorRing: THREE.Mesh;
    alignedMatrix: THREE.Matrix4;
    unmountedMatrix: THREE.Matrix4;
    mountProgress: number;
    mountTarget: number;
    cameraGoalPos: THREE.Vector3 | null;
    cameraGoalTarget: THREE.Vector3 | null;
    cameraGoalOrthoZoom: number | null;
    hotspots: InterferenceHotspot[];
    preserveLiveMarksOnPause: boolean;
    invalidateLiveOcclusionSession: () => void;
    requestRender: () => void;
    recomputeAlignment: (animateFromZero: boolean) => void;
    syncGumballPivotsFromState: () => void;
    syncExtraGumballPivot: () => boolean;
    getExtraMovingKeys: (targetKey: ExtraScanKey) => ExtraScanKey[];
    collectExtraAlignTargetMeshes: (
      targetMode: ExtraAlignState['targetMode']
    ) => THREE.Object3D[];
    applyExtraScanVertexColors: (key: ExtraScanKey) => void;
    clearExtraBrushMask: (key: ExtraScanKey) => void;
    clearExtraDeviationMap: (key?: ExtraScanKey) => void;
    syncBonwillGuideVerticalOffset: () => void;
    runOcclusionAnalysis: () => void;
    updatePinMarkers: () => void;
    updateExtraAlignMarkers: () => void;
    updateHotspotMarkers: (hotspots: InterferenceHotspot[]) => void;
  } | null>(null);

  // Initialize Three.js Scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL detection from GPU renderer string
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // 2. Scene, Fog & Studio PMREM Environment
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f141b);
    scene.fog = new THREE.FogExp2(0x0f141b, 0.00145);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3. Dual Perspective / Orthographic Cameras & Unrestricted 360° TrackballControls
    const initialAspect = width / height;
    const perspCamera = new THREE.PerspectiveCamera(PERSP_FOV_DEG, initialAspect, 0.5, 2400);
    perspCamera.position.set(145, 118, 182);

    const orthoCamera = new THREE.OrthographicCamera(
      -ORTHO_BASE_HALF_H * initialAspect,
      ORTHO_BASE_HALF_H * initialAspect,
      ORTHO_BASE_HALF_H,
      -ORTHO_BASE_HALF_H,
      -2000,
      4000
    );
    orthoCamera.position.copy(perspCamera.position);
    orthoCamera.zoom = 1.14;
    orthoCamera.updateProjectionMatrix();

    const controls = new TrackballControls(perspCamera, renderer.domElement);
    controls.rotateSpeed = 2.6;
    controls.zoomSpeed = 1.25;
    controls.panSpeed = 0.85;
    controls.staticMoving = isSoftwareGl;
    controls.dynamicDampingFactor = 0.16;
    controls.minDistance = 12;
    controls.maxDistance = 1000;
    controls.minZoom = 0.25;
    controls.maxZoom = 24;
    controls.keys = ['', '', ''];
    controls.target.set(0, 44, -14);
    controls.handleResize();
    controls.update();

    const getActiveCamera = (): THREE.PerspectiveCamera | THREE.OrthographicCamera =>
      engineRef.current?.activeCamera ?? perspCamera;

    // 4. Balanced Laboratory Studio Lighting Rig (including gentle bottom fill for inverted occlusal inspection)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x475569, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e9, 1.85);
    keyLight.position.set(130, 210, 145);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 40;
    keyLight.shadow.camera.far = 520;
    const sd = 135;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc7dfff, 0.65);
    fillLight.position.set(-150, 90, 80);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.85);
    rimLight.position.set(-40, 145, -180);
    scene.add(rimLight);

    const bottomFillLight = new THREE.DirectionalLight(0xe2e8f0, 0.55);
    bottomFillLight.position.set(20, -180, 90);
    scene.add(bottomFillLight);

    // 5. Laboratory Bench Floor + Radial Contact Shadow Grounding
    const floorTex = createLabBenchFloorTexture(renderer.capabilities.getMaxAnisotropy());
    const floorGeo = new THREE.PlaneGeometry(1400, 1400);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.86,
      metalness: 0.08,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.15;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(210, 225);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.position.set(0, 0.05, -22);
    scene.add(shadowPlane);

    // 6. Dental Arch Groups, Gumball Pivots & Meshes (vertexColors enabled for live occlusion heatmaps!)
    const upperGumballPivot = new THREE.Group();
    upperGumballPivot.name = 'UpperGumballPivot';
    const upperGumballInner = new THREE.Group();
    upperGumballInner.name = 'UpperGumballInner';
    upperGumballPivot.add(upperGumballInner);

    const lowerGumballPivot = new THREE.Group();
    lowerGumballPivot.name = 'LowerGumballPivot';
    const lowerGumballInner = new THREE.Group();
    lowerGumballInner.name = 'LowerGumballInner';
    lowerGumballPivot.add(lowerGumballInner);

    const upperAlignGroup = new THREE.Group();
    upperAlignGroup.name = 'UpperArchAlignedGroup';
    upperGumballInner.add(upperAlignGroup);

    const lowerAlignGroup = new THREE.Group();
    lowerAlignGroup.name = 'LowerArchAlignedGroup';
    lowerGumballInner.add(lowerAlignGroup);

    const extraGumballPivot = new THREE.Group();
    extraGumballPivot.name = 'ExtraScanGumballPivot';
    scene.add(extraGumballPivot);

    // 7. Interactive 3D Gumball Gizmo (TransformControls)
    const transformControls = new TransformControls(perspCamera, renderer.domElement);
    transformControls.setSize(0.88);
    transformControls.setSpace('world');
    const gumballHelper = transformControls.getHelper();
    gumballHelper.visible = false;
    scene.add(gumballHelper);

    const dentalUpperMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.22,
      clearcoatRoughness: 0.35,
      side: THREE.DoubleSide,
    });

    const dentalLowerMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.2,
      clearcoatRoughness: 0.38,
      side: THREE.DoubleSide,
    });

    const upperMesh = new THREE.Mesh(propsRef.current.upperGeometry, dentalUpperMat);
    upperMesh.name = 'UpperDentalArch';
    upperMesh.castShadow = true;
    upperMesh.receiveShadow = true;
    upperMesh.layers.enable(1); // Dedicated raycast layer for landmark picking
    upperAlignGroup.add(upperMesh);

    const lowerMesh = new THREE.Mesh(propsRef.current.lowerGeometry, dentalLowerMat);
    lowerMesh.name = 'LowerDentalArch';
    lowerMesh.castShadow = true;
    lowerMesh.receiveShadow = true;
    lowerMesh.layers.enable(1); // Dedicated raycast layer for mandibular landmark picking
    lowerAlignGroup.add(lowerMesh);

    // Extra Scans (Facial Scan, CT STL, Extra Upper STL, Extra Lower STL) groups & materials
    const emptyExtraGeo = new THREE.BufferGeometry();
    const makeExtraSlot = (
      name: string,
      roughness: number,
      opacity: number
    ) => {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness,
        metalness: 0.03,
        clearcoat: 0.12,
        transparent: opacity < 0.99,
        opacity,
        depthWrite: opacity > 0.85,
        side: THREE.DoubleSide,
      });
      const group = new THREE.Group();
      group.name = `${name}Group`;
      const mesh = new THREE.Mesh(emptyExtraGeo, mat);
      mesh.name = `${name}Mesh`;
      mesh.visible = false;
      group.add(mesh);
      scene.add(group);
      return { group, mesh, mat };
    };

    const facialSlot = makeExtraSlot('FacialScan', 0.58, 0.45);
    const ctSlot = makeExtraSlot('CtScan', 0.46, 0.5);
    const extraUpperSlot = makeExtraSlot('ExtraUpperScan', 0.36, 0.85);
    const extraLowerSlot = makeExtraSlot('ExtraLowerScan', 0.38, 0.85);

    const extraGroups: Record<ExtraScanKey, THREE.Group> = {
      facial: facialSlot.group,
      ct: ctSlot.group,
      extraUpper: extraUpperSlot.group,
      extraLower: extraLowerSlot.group,
    };
    const extraMeshes: Record<ExtraScanKey, THREE.Mesh> = {
      facial: facialSlot.mesh,
      ct: ctSlot.mesh,
      extraUpper: extraUpperSlot.mesh,
      extraLower: extraLowerSlot.mesh,
    };
    const extraMaterials = [
      facialSlot.mat,
      ctSlot.mat,
      extraUpperSlot.mat,
      extraLowerSlot.mat,
    ];
    const brushMasks: Record<ExtraScanKey, Uint8Array | null> = {
      facial: null,
      ct: null,
      extraUpper: null,
      extraLower: null,
    };
    const deviationMaps: Record<ExtraScanKey, Float32Array | null> = {
      facial: null,
      ct: null,
      extraUpper: null,
      extraLower: null,
    };

    // Landmark pins attach to upperAlignGroup or lowerAlignGroup depending on alignArch
    const landmarkGroup = new THREE.Group();
    landmarkGroup.name = 'LandmarkPins';
    (propsRef.current.alignArch === 'lower' ? lowerAlignGroup : upperAlignGroup).add(landmarkGroup);

    // Extra Scan 3-point registration markers & correspondence lines (world space)
    const extraAlignGroup = new THREE.Group();
    extraAlignGroup.name = 'ExtraScan3PointAlignMarkers';
    scene.add(extraAlignGroup);

    // Interference hotspot pins attach in world space
    const hotspotGroup = new THREE.Group();
    hotspotGroup.name = 'InterferenceHotspotPins';
    scene.add(hotspotGroup);

    // Hover target ring for landmark picking
    const hoverRingGeo = new THREE.RingGeometry(1.1, 1.85, 24);
    const hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.92,
    });
    const hoverRing = new THREE.Mesh(hoverRingGeo, hoverRingMat);
    hoverRing.visible = false;
    hoverRing.renderOrder = 20;
    scene.add(hoverRing);

    // True-to-scale 3D surface brush cursor ring (unit radius scaled by brushRadiusMm)
    const brushRingGeo = new THREE.RingGeometry(0.9, 1.0, 40);
    const brushRingMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.92,
    });
    const brushFillGeo = new THREE.CircleGeometry(0.9, 40);
    const brushFillMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.16,
    });
    const brushCursorRing = new THREE.Mesh(brushRingGeo, brushRingMat);
    const brushCursorFill = new THREE.Mesh(brushFillGeo, brushFillMat);
    brushCursorRing.add(brushCursorFill);
    brushCursorRing.visible = false;
    brushCursorRing.renderOrder = 22;
    brushCursorFill.renderOrder = 21;
    scene.add(brushCursorRing);

    // Coalesced On-Demand Renderer with Software WebGL Fence Pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastClockMs = performance.now();
    let excursionPhase = 0;
    let lastProjectionMs = 0;
    let lastKinematicSyncMs = 0;
    let lastLiveReportMs = 0;
    let liveSession: LiveOcclusionSession | null = null;
    let prevWasPlaying = false;
    let prevExcursionMode: ExcursionPreset = propsRef.current.kinematics.excursionMode;
    let prevCycleIndex = -1;
    let prevOscPass = -1;
    let lastStampedProt = -999;
    let lastStampedLat = -999;
    let lastStampedKind: ContactExcursionKind | null = null;

    function invalidateLiveOcclusionSession() {
      liveSession = null;
    }

    function ensureLiveOcclusionSession(
      eng: NonNullable<typeof engineRef.current>,
      resetScope: 'none' | 'all' | 'protrusion' | 'laterotrusion-left' | 'laterotrusion-right'
    ): LiveOcclusionSession | null {
      if (!eng.rig) return null;
      const p = propsRef.current.preset;
      const tol = propsRef.current.occlusionToleranceMm;
      const mode = propsRef.current.occlusionMode;
      const colors = propsRef.current.archColors;
      const layers = toContactLayerVisibility(propsRef.current.visibility);

      const needCreate =
        !liveSession ||
        liveSession.upperGeom !== upperMesh.geometry ||
        liveSession.lowerGeom !== lowerMesh.geometry ||
        Math.abs(liveSession.toleranceMm - tol) > 1e-4;

      if (needCreate) {
        const savedPos = eng.rig.upperPivot.position.clone();
        const savedQuat = eng.rig.upperPivot.quaternion.clone();

        const icpTf = computeUpperPivotKinematics(p, {
          ...propsRef.current.kinematics,
          openingDeg: 0,
          protrusionMm: 0,
          laterotrusionMm: 0,
        });
        eng.rig.upperPivot.position.copy(icpTf.position);
        eng.rig.upperPivot.quaternion.copy(icpTf.quaternion);
        eng.rig.root.updateMatrixWorld(true);

        const bo = p.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;
        const refUpperWorld = upperMesh.matrixWorld.clone();
        const refLowerWorld = lowerMesh.matrixWorld.clone();
        liveSession = createLiveOcclusionSession(
          upperMesh.geometry,
          lowerMesh.geometry,
          refUpperWorld,
          refLowerWorld,
          tol,
          p.occlusalPlaneY + bo.y,
          p.incisalRefZ - 26 + bo.z,
          true
        );

        // Stamp Centric (ICP) baseline so centric contacts are always ready
        stampLiveOcclusionPose(liveSession, refUpperWorld, refLowerWorld, 'static');

        eng.rig.upperPivot.position.copy(savedPos);
        eng.rig.upperPivot.quaternion.copy(savedQuat);
        eng.rig.root.updateMatrixWorld(true);
      }

      if (liveSession && resetScope !== 'none') {
        resetLiveExcursionLayers(liveSession, resetScope);
        recolorArchMeshes(
          upperMesh.geometry,
          lowerMesh.geometry,
          colors.upper,
          colors.lower,
          mode,
          tol,
          layers
        );
      }

      return liveSession;
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function projectOverlayPins() {
      const eng = engineRef.current;
      if (!eng) return;
      const activeCam = eng.activeCamera;
      const cw = renderer.domElement.clientWidth || width;
      const ch = renderer.domElement.clientHeight || height;
      const pins: ProjectedPin[] = [];

      // Project Landmark pins (#16/#26/#11/#21 for upper, #46/#36/#41/#31 for lower)
      const curArch = propsRef.current.alignArch;
      const hostArchVisible =
        curArch === 'lower'
          ? propsRef.current.visibility.showLower
          : propsRef.current.visibility.showUpper;
      if (propsRef.current.visibility.showLandmarks && hostArchVisible) {
        const keys: LandmarkKey[] =
          propsRef.current.alignMode === '4-point'
            ? ['molar16', 'molar26', 'incisor11', 'incisor21']
            : ['molar16', 'molar26', 'incisor11'];
        const hostGroup = curArch === 'lower' ? eng.lowerAlignGroup : eng.upperAlignGroup;
        hostGroup.updateMatrixWorld(true);
        for (const k of keys) {
          const pt = propsRef.current.landmarks[k];
          if (!pt) continue;
          const meta = getLandmarkMeta(k, curArch);
          _projVec.set(pt.x, pt.y, pt.z).applyMatrix4(hostGroup.matrixWorld);
          _projVec.project(activeCam);
          const visible = _projVec.z >= -1 && _projVec.z <= 1;
          pins.push({
            id: `lm-${curArch}-${k}`,
            label: meta.code,
            color: meta.color,
            x: ((_projVec.x + 1) * 0.5) * cw,
            y: ((-_projVec.y + 1) * 0.5) * ch,
            visible,
            kind: 'landmark',
          });
        }
      }

      // Project top Interference Hotspots respecting individual Centric / Laterotrusion / Protrusion visibility & opacity
      if (
        propsRef.current.visibility.showHotspots &&
        propsRef.current.occlusionMode !== 'off' &&
        eng.hotspots.length > 0
      ) {
        let shownPins = 0;
        for (let i = 0; i < eng.hotspots.length && shownPins < 6; i++) {
          const hs = eng.hotspots[i];
          const cKind: ContactExcursionKind = hs.contactKind ?? 'static';
          const layerState = getContactKindVisibility(propsRef.current.visibility, cKind);
          if (!layerState.visible) continue;
          _projVec.set(hs.position.x, hs.position.y, hs.position.z).project(activeCam);
          const visible = _projVec.z >= -1 && _projVec.z <= 1;
          const pinColor =
            cKind === 'laterotrusion-left'
              ? '#a78bfa'
              : cKind === 'laterotrusion-right'
                ? '#facc15'
                : cKind === 'protrusion'
                  ? '#4ade80'
                  : hs.severity === 'severe'
                    ? '#ef4444'
                    : '#f97316';
          pins.push({
            id: hs.id,
            label: `${hs.toothHint}`,
            sublabel: `${hs.depthMm < 0 ? hs.depthMm.toFixed(2) : `+${hs.depthMm.toFixed(2)}`}mm`,
            color: pinColor,
            x: ((_projVec.x + 1) * 0.5) * cw,
            y: ((-_projVec.y + 1) * 0.5) * ch,
            visible,
            kind: 'hotspot',
            contactKind: cKind,
            opacity: layerState.opacity,
            hotspot: hs,
          });
          shownPins++;
        }
      }

      // Project OsteoVox-style 3-Point Extra Scan Registration pins (S1..S3 & T1..T3)
      const ea = propsRef.current.extraAlign;
      if (ea.sourceKey && propsRef.current.extraScans[ea.sourceKey].geometry) {
        const srcMesh = eng.extraMeshes[ea.sourceKey];
        srcMesh.updateMatrixWorld(true);
        for (let i = 0; i < 3; i++) {
          const sp = ea.sourcePoints[i];
          const tp = ea.targetPoints[i];
          const pairColor = EXTRA_ALIGN_PAIR_COLORS[i].css;
          if (sp) {
            _projVec.set(sp.x, sp.y, sp.z).applyMatrix4(srcMesh.matrixWorld);
            _projVec.project(activeCam);
            pins.push({
              id: `ea-src-${i}`,
              label: `S${i + 1}`,
              color: pairColor,
              x: ((_projVec.x + 1) * 0.5) * cw,
              y: ((-_projVec.y + 1) * 0.5) * ch,
              visible: _projVec.z >= -1 && _projVec.z <= 1,
              kind: 'extra-align',
            });
          }
          if (tp) {
            _projVec.set(tp.x, tp.y, tp.z).project(activeCam);
            pins.push({
              id: `ea-tgt-${i}`,
              label: `T${i + 1}`,
              color: pairColor,
              x: ((_projVec.x + 1) * 0.5) * cw,
              y: ((-_projVec.y + 1) * 0.5) * ch,
              visible: _projVec.z >= -1 && _projVec.z <= 1,
              kind: 'extra-align',
            });
          }
        }
      }

      setProjectedPins(pins);
    }

    function applyAlignInterpolation(eng: NonNullable<typeof engineRef.current>) {
      const t = THREE.MathUtils.smoothstep(eng.mountProgress, 0, 1);

      eng.unmountedMatrix.decompose(_vPos0, _q0, _vScale0);
      eng.alignedMatrix.decompose(_vPos1, _q1, _vScale1);

      _posInterp.lerpVectors(_vPos0, _vPos1, t);
      _qInterp.slerpQuaternions(_q0, _q1, t);

      eng.upperAlignGroup.position.copy(_posInterp);
      eng.upperAlignGroup.quaternion.copy(_qInterp);
      eng.upperAlignGroup.scale.set(1, 1, 1);

      eng.lowerAlignGroup.position.copy(_posInterp);
      eng.lowerAlignGroup.quaternion.copy(_qInterp);
      eng.lowerAlignGroup.scale.set(1, 1, 1);
    }

    function renderFrame() {
      if (disposed) return;
      const eng = engineRef.current;
      if (!eng) return;

      const now = performance.now();
      const delta = Math.min(0.05, Math.max(0.001, (now - lastClockMs) / 1000));
      lastClockMs = now;

      let needsAnotherFrame = false;

      // 1. Smooth mounting glide transition
      if (Math.abs(eng.mountProgress - eng.mountTarget) > 0.002) {
        eng.mountProgress = THREE.MathUtils.damp(eng.mountProgress, eng.mountTarget, 5.2, delta);
        if (Math.abs(eng.mountProgress - eng.mountTarget) <= 0.003) {
          eng.mountProgress = eng.mountTarget;
          applyAlignInterpolation(eng);
          if (propsRef.current.occlusionMode !== 'off') {
            eng.runOcclusionAnalysis();
          }
        } else {
          applyAlignInterpolation(eng);
          needsAnotherFrame = true;
        }
      }

      // 2. Active jaw excursion playback animation with simultaneous real-time occlusal contact coloring
      const kin = propsRef.current.kinematics;
      if (kin.isPlaying && eng.rig) {
        const startedFresh = !prevWasPlaying || kin.excursionMode !== prevExcursionMode;
        if (startedFresh) {
          excursionPhase = 0;
          prevWasPlaying = true;
          prevExcursionMode = kin.excursionMode;
          prevCycleIndex = 0;
          prevOscPass = 0;
          lastStampedProt = -999;
          lastStampedLat = -999;
          lastStampedKind = null;

          if (propsRef.current.occlusionMode !== 'off') {
            const resetScope =
              kin.excursionMode === 'cycle' ||
              propsRef.current.occlusionMode === 'dynamic-envelope'
                ? 'all'
                : kin.excursionMode === 'protrusion'
                  ? 'protrusion'
                  : kin.excursionMode === 'left'
                    ? 'laterotrusion-left'
                    : kin.excursionMode === 'right'
                      ? 'laterotrusion-right'
                      : 'none';
            ensureLiveOcclusionSession(eng, resetScope);
          }
        }

        excursionPhase += delta * 0.95;
        let openingDeg = 0;
        let protrusionMm = 0;
        let laterotrusionMm = 0;
        let loopResetScope:
          | 'none'
          | 'all'
          | 'protrusion'
          | 'laterotrusion-left'
          | 'laterotrusion-right' = 'none';

        if (kin.excursionMode === 'opening') {
          openingDeg = (1 - Math.cos(excursionPhase * 1.4)) * 10.5;
        } else if (kin.excursionMode === 'protrusion') {
          const oscPass = Math.floor((excursionPhase * 1.4) / (Math.PI * 2));
          if (oscPass > prevOscPass) {
            prevOscPass = oscPass;
            loopResetScope = 'protrusion';
          }
          protrusionMm = (1 - Math.cos(excursionPhase * 1.4)) * 3.2;
        } else if (kin.excursionMode === 'left') {
          const oscPass = Math.floor((excursionPhase * 1.4) / (Math.PI * 2));
          if (oscPass > prevOscPass) {
            prevOscPass = oscPass;
            loopResetScope = 'laterotrusion-left';
          }
          laterotrusionMm = (1 - Math.cos(excursionPhase * 1.4)) * 3.5;
        } else if (kin.excursionMode === 'right') {
          const oscPass = Math.floor((excursionPhase * 1.4) / (Math.PI * 2));
          if (oscPass > prevOscPass) {
            prevOscPass = oscPass;
            loopResetScope = 'laterotrusion-right';
          }
          laterotrusionMm = -(1 - Math.cos(excursionPhase * 1.4)) * 3.5;
        } else {
          // Full multi-phase physiological cycle: Protrusion -> Left -> Right -> Hinge Opening
          const totalCycle = excursionPhase * 0.35;
          const cycleIndex = Math.floor(totalCycle / 4);
          if (cycleIndex > prevCycleIndex) {
            prevCycleIndex = cycleIndex;
            loopResetScope = 'all';
          }
          const cycle = totalCycle % 4;
          if (cycle < 1) {
            protrusionMm = Math.sin(cycle * Math.PI) * 5.2;
          } else if (cycle < 2) {
            laterotrusionMm = Math.sin((cycle - 1) * Math.PI) * 5.8;
          } else if (cycle < 3) {
            laterotrusionMm = -Math.sin((cycle - 2) * Math.PI) * 5.8;
          } else {
            openingDeg = Math.sin((cycle - 3) * Math.PI) * 16;
          }
        }

        const liveKin: KinematicState = {
          ...kin,
          openingDeg,
          protrusionMm,
          laterotrusionMm,
        };
        const tf = computeUpperPivotKinematics(propsRef.current.preset, liveKin);
        eng.rig.upperPivot.position.copy(tf.position);
        eng.rig.upperPivot.quaternion.copy(tf.quaternion);
        eng.rig.root.updateMatrixWorld(true);

        // Simultaneously stamp & color occlusal contact points on the exact moving pose
        const curMode = propsRef.current.occlusionMode;
        if (curMode !== 'off') {
          const session = ensureLiveOcclusionSession(eng, loopResetScope);
          if (session) {
            const activeKind: ContactExcursionKind | null =
              protrusionMm >= 0.05
                ? 'protrusion'
                : laterotrusionMm >= 0.05
                  ? 'laterotrusion-left'
                  : laterotrusionMm <= -0.05
                    ? 'laterotrusion-right'
                    : openingDeg < 0.15
                      ? 'static'
                      : null;

            if (
              activeKind !== null &&
              (activeKind !== lastStampedKind ||
                Math.abs(protrusionMm - lastStampedProt) >= 0.08 ||
                Math.abs(laterotrusionMm - lastStampedLat) >= 0.08)
            ) {
              lastStampedKind = activeKind;
              lastStampedProt = protrusionMm;
              lastStampedLat = laterotrusionMm;
              const colors = propsRef.current.archColors;
              stampLiveOcclusionPose(
                session,
                upperMesh.matrixWorld,
                lowerMesh.matrixWorld,
                activeKind,
                {
                  mode: curMode,
                  upperColorHex: colors.upper,
                  lowerColorHex: colors.lower,
                  layers: toContactLayerVisibility(propsRef.current.visibility),
                }
              );
            }

            // Refresh hotspot pins & clinical metrics at ~4fps during playback
            if (now - lastLiveReportMs > 240) {
              lastLiveReportMs = now;
              const liveReport = buildOcclusionReportFromSession(
                session,
                upperMesh.matrixWorld,
                curMode,
                now
              );
              eng.hotspots = liveReport.hotspots;
              updateHotspotMarkers(liveReport.hotspots);
              propsRef.current.onOcclusionReport(liveReport);
            }
          }
        }

        // Throttled UI slider telemetry sync (~12fps, independent of pin projection timer)
        if (now - lastKinematicSyncMs > 80) {
          lastKinematicSyncMs = now;
          propsRef.current.onKinematicTick({
            openingDeg: Number(openingDeg.toFixed(1)),
            protrusionMm: Number(protrusionMm.toFixed(1)),
            laterotrusionMm: Number(laterotrusionMm.toFixed(1)),
          });
        }
        needsAnotherFrame = true;
      } else if (prevWasPlaying) {
        prevWasPlaying = false;
        // Preserve the accumulated live occlusal markings when the user pauses playback
        eng.preserveLiveMarksOnPause = true;
        if (liveSession && propsRef.current.occlusionMode !== 'off' && eng.rig) {
          eng.rig.root.updateMatrixWorld(true);
          const pausedReport = buildOcclusionReportFromSession(
            liveSession,
            upperMesh.matrixWorld,
            propsRef.current.occlusionMode,
            now
          );
          eng.hotspots = pausedReport.hotspots;
          updateHotspotMarkers(pausedReport.hotspots);
          propsRef.current.onOcclusionReport(pausedReport);
        }
      }

      // 3. Smooth damped camera preset transition (works seamlessly in both Perspective and Orthographic modes)
      const activeCam = eng.activeCamera;
      if (eng.cameraGoalPos && eng.cameraGoalTarget) {
        activeCam.position.x = THREE.MathUtils.damp(activeCam.position.x, eng.cameraGoalPos.x, 7.5, delta);
        activeCam.position.y = THREE.MathUtils.damp(activeCam.position.y, eng.cameraGoalPos.y, 7.5, delta);
        activeCam.position.z = THREE.MathUtils.damp(activeCam.position.z, eng.cameraGoalPos.z, 7.5, delta);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, eng.cameraGoalTarget.x, 7.5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, eng.cameraGoalTarget.y, 7.5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, eng.cameraGoalTarget.z, 7.5, delta);

        activeCam.up.x = THREE.MathUtils.damp(activeCam.up.x, 0, 7.5, delta);
        activeCam.up.y = THREE.MathUtils.damp(activeCam.up.y, 1, 7.5, delta);
        activeCam.up.z = THREE.MathUtils.damp(activeCam.up.z, 0, 7.5, delta);
        if (activeCam.up.lengthSq() < 1e-4) {
          activeCam.up.set(0, 1, 0);
        } else {
          activeCam.up.normalize();
        }

        let zoomSettled = true;
        if (activeCam instanceof THREE.OrthographicCamera && eng.cameraGoalOrthoZoom !== null) {
          activeCam.zoom = THREE.MathUtils.damp(activeCam.zoom, eng.cameraGoalOrthoZoom, 7.5, delta);
          activeCam.updateProjectionMatrix();
          zoomSettled = Math.abs(activeCam.zoom - eng.cameraGoalOrthoZoom) < 0.015;
        }

        const distPos = activeCam.position.distanceTo(eng.cameraGoalPos);
        const distTgt = controls.target.distanceTo(eng.cameraGoalTarget);
        const distUp = Math.hypot(activeCam.up.x, activeCam.up.y - 1, activeCam.up.z);
        if (distPos < 0.35 && distTgt < 0.25 && distUp < 0.02 && zoomSettled) {
          activeCam.position.copy(eng.cameraGoalPos);
          controls.target.copy(eng.cameraGoalTarget);
          activeCam.up.set(0, 1, 0);
          if (activeCam instanceof THREE.OrthographicCamera && eng.cameraGoalOrthoZoom !== null) {
            activeCam.zoom = eng.cameraGoalOrthoZoom;
            activeCam.updateProjectionMatrix();
          }
          eng.cameraGoalPos = null;
          eng.cameraGoalTarget = null;
          eng.cameraGoalOrthoZoom = null;
        } else {
          needsAnotherFrame = true;
        }
      }

      if (isControlsDragging) {
        needsAnotherFrame = true;
      }

      controls.update();
      renderer.render(scene, activeCam);

      // Update projected DOM labels at throttled cadence
      if (now - lastProjectionMs > 45 || !needsAnotherFrame) {
        lastProjectionMs = now;
        projectOverlayPins();
      }

      const done = () => {
        if (disposed) return;
        renderBusy = false;
        if (renderDirty || needsAnotherFrame) {
          requestRender();
        }
      };

      if (isSoftwareGl) afterDraw(done);
      else done();
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        renderFrame();
      });
    }

    // Drive unrestricted TrackballControls smoothly on mouse drag, wheel zoom, and inertia decay
    let isControlsDragging = false;
    controls.addEventListener('start', () => {
      isControlsDragging = true;
      if (engineRef.current) {
        engineRef.current.cameraGoalPos = null;
        engineRef.current.cameraGoalTarget = null;
        engineRef.current.cameraGoalOrthoZoom = null;
      }
      requestRender();
    });
    controls.addEventListener('end', () => {
      isControlsDragging = false;
      requestRender();
    });
    controls.addEventListener('change', () => {
      requestRender();
    });
    const onGlobalPointerMoveForControls = () => {
      if (isControlsDragging) requestRender();
    };
    window.addEventListener('pointermove', onGlobalPointerMoveForControls, { passive: true });

    // Helper: read calibrated Bonwill guide offset for current articulator preset
    const getBonwillOffset = () =>
      propsRef.current.preset.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;

    // Helper: read base pivot origin for current articulator preset
    const getBasePivotOrigin = () => {
      const p = propsRef.current.preset;
      const bo = getBonwillOffset();
      return new THREE.Vector3(bo.x, p.occlusalPlaneY + bo.y, p.incisalRefZ - 26 + bo.z);
    };

    const syncBonwillGuideVerticalOffset = () => {
      const eng = engineRef.current;
      if (!eng || !eng.rig) return;
      const bo = getBonwillOffset();
      const origin = getBasePivotOrigin();
      const gb = propsRef.current.gumball;
      const activePivot =
        gb.target === 'lower'
          ? lowerGumballPivot
          : gb.target === 'upper'
            ? upperGumballPivot
            : propsRef.current.alignArch === 'lower'
              ? lowerGumballPivot
              : upperGumballPivot;
      const liveDeltaY = activePivot.position.y - origin.y;
      eng.rig.bonwillGuide.position.set(bo.x, bo.y + liveDeltaY, bo.z);
    };

    const syncGumballPivotsFromState = () => {
      invalidateLiveOcclusionSession();
      const origin = getBasePivotOrigin();
      const gb = propsRef.current.gumball;

      upperGumballInner.position.set(-origin.x, -origin.y, -origin.z);
      lowerGumballInner.position.set(-origin.x, -origin.y, -origin.z);

      upperGumballPivot.position.set(
        origin.x + gb.upper.pos.x,
        origin.y + gb.upper.pos.y,
        origin.z + gb.upper.pos.z
      );
      upperGumballPivot.rotation.set(
        THREE.MathUtils.degToRad(gb.upper.rotDeg.x),
        THREE.MathUtils.degToRad(gb.upper.rotDeg.y),
        THREE.MathUtils.degToRad(gb.upper.rotDeg.z),
        'XYZ'
      );

      lowerGumballPivot.position.set(
        origin.x + gb.lower.pos.x,
        origin.y + gb.lower.pos.y,
        origin.z + gb.lower.pos.z
      );
      lowerGumballPivot.rotation.set(
        THREE.MathUtils.degToRad(gb.lower.rotDeg.x),
        THREE.MathUtils.degToRad(gb.lower.rotDeg.y),
        THREE.MathUtils.degToRad(gb.lower.rotDeg.z),
        'XYZ'
      );

      syncBonwillGuideVerticalOffset();
    };

    // Helpers for Extra Scan Gumball targeting (supports linked bundle vs individual movement)
    const getExtraMovingKeys = (targetKey: ExtraScanKey): ExtraScanKey[] => {
      const scans = propsRef.current.extraScans;
      if (!scans[targetKey].geometry) return [];
      const linkedOn =
        propsRef.current.extraAlign.linkedAlign && scans[targetKey].config.linked;
      if (!linkedOn) return [targetKey];
      return EXTRA_SCAN_KEYS.filter(
        (k) => scans[k].geometry !== null && (k === targetKey || scans[k].config.linked)
      );
    };

    const syncExtraGumballPivot = (): boolean => {
      const targetKey = gumballTargetToExtraKey(propsRef.current.gumball.target);
      if (!targetKey) return false;
      const movingKeys = getExtraMovingKeys(targetKey);
      if (movingKeys.length === 0) return false;

      const unionBox = new THREE.Box3();
      const meshBox = new THREE.Box3();
      let hasBounds = false;

      for (const k of movingKeys) {
        const mesh = extraMeshes[k];
        const grp = extraGroups[k];
        grp.updateMatrixWorld(true);
        if (mesh.geometry) {
          mesh.geometry.computeBoundingBox();
          if (mesh.geometry.boundingBox && !mesh.geometry.boundingBox.isEmpty()) {
            meshBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
            unionBox.union(meshBox);
            hasBounds = true;
          }
        }
      }

      const center = new THREE.Vector3();
      if (hasBounds) {
        unionBox.getCenter(center);
      } else {
        extraGroups[targetKey].getWorldPosition(center);
      }

      extraGumballPivot.position.copy(center);
      extraGumballPivot.quaternion.identity();
      extraGumballPivot.scale.set(1, 1, 1);
      extraGumballPivot.updateMatrixWorld(true);
      return true;
    };

    // Gumball drag state snapshots for synchronized "both arches" & "linked extra scans" dragging
    const dragStartUpperPos = new THREE.Vector3();
    const dragStartLowerPos = new THREE.Vector3();
    const dragStartUpperQuat = new THREE.Quaternion();
    const dragStartLowerQuat = new THREE.Quaternion();
    const dragDeltaPos = new THREE.Vector3();
    const dragDeltaQuat = new THREE.Quaternion();
    const dragInvQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');

    let activeExtraDragKeys: ExtraScanKey[] = [];
    const dragStartExtraPivotPos = new THREE.Vector3();
    const dragStartExtraPivotQuat = new THREE.Quaternion();
    const dragStartExtraLocalMatrices: Partial<Record<ExtraScanKey, THREE.Matrix4>> = {};
    const dragStartExtraParentWorld: Partial<Record<ExtraScanKey, THREE.Matrix4>> = {};
    const dragStartExtraParentWorldInv: Partial<Record<ExtraScanKey, THREE.Matrix4>> = {};
    const dragStartExtraGumballMatrices: Partial<Record<ExtraScanKey, THREE.Matrix4>> = {};
    const extraDeltaWorldMat = new THREE.Matrix4();
    const extraNegPivotMat = new THREE.Matrix4();
    const extraPosPivotMat = new THREE.Matrix4();
    const extraRotMat = new THREE.Matrix4();
    const extraDeltaParentMat = new THREE.Matrix4();
    const extraNextLocalMat = new THREE.Matrix4();
    const extraDecompPos = new THREE.Vector3();
    const extraDecompQuat = new THREE.Quaternion();
    const extraDecompScale = new THREE.Vector3();

    const computeExtraWorldDeltaMatrix = (outMat: THREE.Matrix4) => {
      dragInvQuat.copy(dragStartExtraPivotQuat).invert();
      dragDeltaQuat.multiplyQuaternions(extraGumballPivot.quaternion, dragInvQuat);
      extraNegPivotMat.makeTranslation(
        -dragStartExtraPivotPos.x,
        -dragStartExtraPivotPos.y,
        -dragStartExtraPivotPos.z
      );
      extraRotMat.makeRotationFromQuaternion(dragDeltaQuat);
      extraPosPivotMat.makeTranslation(
        extraGumballPivot.position.x,
        extraGumballPivot.position.y,
        extraGumballPivot.position.z
      );
      outMat
        .copy(extraPosPivotMat)
        .multiply(extraRotMat)
        .multiply(extraNegPivotMat);
    };

    transformControls.addEventListener('dragging-changed', (event) => {
      const isDragging = Boolean(event.value);
      controls.enabled = !isDragging;
      const targetExtraKey = gumballTargetToExtraKey(propsRef.current.gumball.target);

      if (isDragging) {
        if (targetExtraKey) {
          activeExtraDragKeys = getExtraMovingKeys(targetExtraKey);
          dragStartExtraPivotPos.copy(extraGumballPivot.position);
          dragStartExtraPivotQuat.copy(extraGumballPivot.quaternion);
          for (const k of activeExtraDragKeys) {
            const grp = extraGroups[k];
            grp.updateMatrixWorld(true);
            dragStartExtraLocalMatrices[k] = new THREE.Matrix4().compose(
              grp.position,
              grp.quaternion,
              grp.scale
            );
            const pWorld = grp.parent ? grp.parent.matrixWorld.clone() : new THREE.Matrix4();
            dragStartExtraParentWorld[k] = pWorld;
            dragStartExtraParentWorldInv[k] = pWorld.clone().invert();
            const existingGm = propsRef.current.extraScans[k].config.gumballMatrix;
            dragStartExtraGumballMatrices[k] =
              existingGm && existingGm.length === 16
                ? new THREE.Matrix4().fromArray(existingGm)
                : new THREE.Matrix4();
          }
        } else {
          activeExtraDragKeys = [];
          dragStartUpperPos.copy(upperGumballPivot.position);
          dragStartLowerPos.copy(lowerGumballPivot.position);
          dragStartUpperQuat.copy(upperGumballPivot.quaternion);
          dragStartLowerQuat.copy(lowerGumballPivot.quaternion);
        }
      } else {
        if (activeExtraDragKeys.length > 0) {
          computeExtraWorldDeltaMatrix(extraDeltaWorldMat);
          dragDeltaPos.subVectors(extraGumballPivot.position, dragStartExtraPivotPos);
          tmpEuler.setFromQuaternion(dragDeltaQuat, 'XYZ');
          const dPos: Vec3 = {
            x: Number(dragDeltaPos.x.toFixed(2)),
            y: Number(dragDeltaPos.y.toFixed(2)),
            z: Number(dragDeltaPos.z.toFixed(2)),
          };
          const dRot: Vec3 = {
            x: Number(THREE.MathUtils.radToDeg(tmpEuler.x).toFixed(1)),
            y: Number(THREE.MathUtils.radToDeg(tmpEuler.y).toFixed(1)),
            z: Number(THREE.MathUtils.radToDeg(tmpEuler.z).toFixed(1)),
          };

          const updates: Partial<Record<ExtraScanKey, ExtraScanGumballDelta>> = {};
          for (const k of activeExtraDragKeys) {
            const pWorld = dragStartExtraParentWorld[k] ?? new THREE.Matrix4();
            const pInv = dragStartExtraParentWorldInv[k] ?? new THREE.Matrix4();
            const startGm = dragStartExtraGumballMatrices[k] ?? new THREE.Matrix4();
            extraDeltaParentMat
              .copy(pInv)
              .multiply(extraDeltaWorldMat)
              .multiply(pWorld);
            const nextGm = new THREE.Matrix4().multiplyMatrices(extraDeltaParentMat, startGm);
            updates[k] = {
              gumballMatrix: nextGm.elements.slice(),
              deltaPos: dPos,
              deltaRotDeg: dRot,
            };
          }
          activeExtraDragKeys = [];
          propsRef.current.onExtraGumballTransformChange(updates);
          syncExtraGumballPivot();
          updateExtraAlignMarkers();
        } else {
          const origin = getBasePivotOrigin();
          const readOffset = (pivot: THREE.Group): ArchTransformOffset => {
            tmpEuler.setFromQuaternion(pivot.quaternion, 'XYZ');
            return {
              pos: {
                x: Number((pivot.position.x - origin.x).toFixed(2)),
                y: Number((pivot.position.y - origin.y).toFixed(2)),
                z: Number((pivot.position.z - origin.z).toFixed(2)),
              },
              rotDeg: {
                x: Number(THREE.MathUtils.radToDeg(tmpEuler.x).toFixed(1)),
                y: Number(THREE.MathUtils.radToDeg(tmpEuler.y).toFixed(1)),
                z: Number(THREE.MathUtils.radToDeg(tmpEuler.z).toFixed(1)),
              },
            };
          };
          propsRef.current.onGumballTransformChange(
            readOffset(upperGumballPivot),
            readOffset(lowerGumballPivot)
          );
          if (engineRef.current) {
            syncBonwillGuideVerticalOffset();
            engineRef.current.runOcclusionAnalysis();
          }
        }
      }
      requestRender();
    });

    transformControls.addEventListener('objectChange', () => {
      if (activeExtraDragKeys.length > 0) {
        computeExtraWorldDeltaMatrix(extraDeltaWorldMat);
        for (const k of activeExtraDragKeys) {
          const grp = extraGroups[k];
          const pWorld = dragStartExtraParentWorld[k];
          const pInv = dragStartExtraParentWorldInv[k];
          const startLocal = dragStartExtraLocalMatrices[k];
          if (!pWorld || !pInv || !startLocal) continue;

          extraDeltaParentMat
            .copy(pInv)
            .multiply(extraDeltaWorldMat)
            .multiply(pWorld);
          extraNextLocalMat.multiplyMatrices(extraDeltaParentMat, startLocal);
          extraNextLocalMat.decompose(extraDecompPos, extraDecompQuat, extraDecompScale);
          grp.position.copy(extraDecompPos);
          grp.quaternion.copy(extraDecompQuat);
          grp.scale.copy(extraDecompScale);
          grp.updateMatrixWorld(true);
        }
        updateExtraAlignMarkers();
        requestRender();
        return;
      }

      if (propsRef.current.gumball.target === 'both') {
        dragDeltaPos.subVectors(upperGumballPivot.position, dragStartUpperPos);
        lowerGumballPivot.position.copy(dragStartLowerPos).add(dragDeltaPos);

        dragInvQuat.copy(dragStartUpperQuat).invert();
        dragDeltaQuat.multiplyQuaternions(upperGumballPivot.quaternion, dragInvQuat);
        lowerGumballPivot.quaternion.multiplyQuaternions(dragDeltaQuat, dragStartLowerQuat);
      }
      syncBonwillGuideVerticalOffset();
      requestRender();
    });

    transformControls.addEventListener('change', () => {
      requestRender();
    });

    // Raycasting for Maxillary/Mandibular Landmark Picking & OsteoVox Extra Scan 3-Point Registration
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const extraRaycaster = new THREE.Raycaster();
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverCheck = 0;

    const getCanvasNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _mouseNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouseNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const collectExtraAlignTargetMeshes = (
      targetMode: ExtraAlignState['targetMode']
    ): THREE.Object3D[] => {
      const eng = engineRef.current;
      if (!eng) return [];
      const targets: THREE.Object3D[] = [];

      if (targetMode === 'upper') {
        if (eng.upperMesh.visible) targets.push(eng.upperMesh);
        return targets;
      }
      if (targetMode === 'lower') {
        if (eng.lowerMesh.visible) targets.push(eng.lowerMesh);
        return targets;
      }

      const excludeSet = new Set<THREE.Object3D>([
        eng.upperGumballPivot,
        eng.lowerGumballPivot,
        ...EXTRA_SCAN_KEYS.map((k) => eng.extraGroups[k]),
      ]);
      if (eng.rig) {
        excludeSet.add(eng.rig.bonwillGuide);
        const walk = (obj: THREE.Object3D) => {
          if (excludeSet.has(obj) || !obj.visible) return;
          if ((obj as THREE.Mesh).isMesh) {
            targets.push(obj);
          }
          for (const child of obj.children) {
            walk(child);
          }
        };
        walk(eng.rig.root);
      }
      if (targetMode === 'articulator-and-models') {
        if (eng.upperMesh.visible) targets.push(eng.upperMesh);
        if (eng.lowerMesh.visible) targets.push(eng.lowerMesh);
      }
      return targets;
    };

    // Brush ROI vertex coloring helpers (vivid orange #ff7a18 for painted ROI, base color for unpainted)
    const BRUSH_PAINT_COLOR = new THREE.Color('#ff7a18');
    const tmpBaseColor = new THREE.Color();

    const applyExtraScanVertexColors = (key: ExtraScanKey) => {
      const slot = propsRef.current.extraScans[key];
      const geom = slot.geometry;
      if (!geom) return;
      const pos = geom.getAttribute('position');
      if (!pos) return;
      const vertCount = pos.count;

      let colorAttr = geom.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colorAttr || colorAttr.count !== vertCount) {
        colorAttr = new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3);
        geom.setAttribute('color', colorAttr);
      }

      const arr = colorAttr.array as Float32Array;
      tmpBaseColor.set(slot.config.color);
      const br = tmpBaseColor.r;
      const bg = tmpBaseColor.g;
      const bb = tmpBaseColor.b;

      const ea = propsRef.current.extraAlign;
      const devMap = deviationMaps[key];
      const hasValidDevMap = devMap !== null && devMap.length === vertCount;
      const showDeviationCmap = ea.showColormap && hasValidDevMap && ea.brushMode === 'off';

      if (showDeviationCmap) {
        const rangeMm = ea.colormapRangeMm;
        for (let i = 0; i < vertCount; i++) {
          writeSignedDeviationColor(devMap[i], rangeMm, br, bg, bb, arr, i * 3);
        }
        colorAttr.needsUpdate = true;
        return;
      }

      const pr = BRUSH_PAINT_COLOR.r;
      const pg = BRUSH_PAINT_COLOR.g;
      const pb = BRUSH_PAINT_COLOR.b;
      const mask = brushMasks[key];
      const hasValidMask = mask !== null && mask.length === vertCount;

      if (hasValidMask) {
        for (let i = 0; i < vertCount; i++) {
          const off = i * 3;
          if (mask[i] === 1) {
            arr[off] = pr;
            arr[off + 1] = pg;
            arr[off + 2] = pb;
          } else {
            arr[off] = br;
            arr[off + 1] = bg;
            arr[off + 2] = bb;
          }
        }
      } else {
        for (let i = 0; i < vertCount; i++) {
          const off = i * 3;
          arr[off] = br;
          arr[off + 1] = bg;
          arr[off + 2] = bb;
        }
      }
      colorAttr.needsUpdate = true;
    };

    const clearExtraBrushMask = (key: ExtraScanKey) => {
      brushMasks[key] = null;
      applyExtraScanVertexColors(key);
      requestRender();
    };

    const clearExtraDeviationMap = (key?: ExtraScanKey) => {
      if (key) {
        deviationMaps[key] = null;
        applyExtraScanVertexColors(key);
      } else {
        for (const k of EXTRA_SCAN_KEYS) {
          deviationMaps[k] = null;
          applyExtraScanVertexColors(k);
        }
      }
      requestRender();
    };

    const paintExtraScanAtLocalPoint = (
      key: ExtraScanKey,
      localPt: THREE.Vector3,
      radiusMm: number,
      erase: boolean,
      hitFace?: THREE.Face | null
    ): { paintedCount: number; changed: boolean } => {
      const slot = propsRef.current.extraScans[key];
      const geom = slot.geometry;
      if (!geom) return { paintedCount: 0, changed: false };
      const pos = geom.getAttribute('position');
      if (!pos) return { paintedCount: 0, changed: false };
      const vertCount = pos.count;

      let mask = brushMasks[key];
      if (!mask || mask.length !== vertCount) {
        mask = new Uint8Array(vertCount);
        brushMasks[key] = mask;
      }

      let colorAttr = geom.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colorAttr || colorAttr.count !== vertCount) {
        applyExtraScanVertexColors(key);
        colorAttr = geom.getAttribute('color') as THREE.BufferAttribute;
      }

      const posArr = pos.array as Float32Array;
      const colArr = colorAttr.array as Float32Array;
      tmpBaseColor.set(slot.config.color);
      const targetR = erase ? tmpBaseColor.r : BRUSH_PAINT_COLOR.r;
      const targetG = erase ? tmpBaseColor.g : BRUSH_PAINT_COLOR.g;
      const targetB = erase ? tmpBaseColor.b : BRUSH_PAINT_COLOR.b;
      const nextVal = erase ? 0 : 1;

      const hx = localPt.x;
      const hy = localPt.y;
      const hz = localPt.z;
      const rSq = radiusMm * radiusMm;
      let changed = false;
      let hitInRadius = 0;

      for (let i = 0; i < vertCount; i++) {
        const off = i * 3;
        const dx = posArr[off] - hx;
        const dy = posArr[off + 1] - hy;
        const dz = posArr[off + 2] - hz;
        if (dx * dx + dy * dy + dz * dz <= rSq) {
          hitInRadius++;
          if (mask[i] !== nextVal) {
            mask[i] = nextVal;
            colArr[off] = targetR;
            colArr[off + 1] = targetG;
            colArr[off + 2] = targetB;
            changed = true;
          }
        }
      }

      // Ensure fine 1mm brush clicks still paint/erase the hit triangle on coarser meshes
      if (hitInRadius === 0 && hitFace) {
        const triVerts = [hitFace.a, hitFace.b, hitFace.c];
        for (const vi of triVerts) {
          if (vi >= 0 && vi < vertCount && mask[vi] !== nextVal) {
            mask[vi] = nextVal;
            const off = vi * 3;
            colArr[off] = targetR;
            colArr[off + 1] = targetG;
            colArr[off + 2] = targetB;
            changed = true;
          }
        }
      }

      let paintedCount = 0;
      for (let i = 0; i < vertCount; i++) {
        if (mask[i] === 1) paintedCount++;
      }

      if (changed) {
        colorAttr.needsUpdate = true;
      }
      return { paintedCount, changed };
    };

    let isBrushingStroke = false;
    let activeBrushKey: ExtraScanKey | null = null;
    let lastPaintedCount = 0;
    let brushStrokeModified = false;

    const updateBrushCursorFromHit = (hit: THREE.Intersection, erase: boolean, radiusMm: number) => {
      brushCursorRing.position.copy(hit.point);
      if (hit.face) {
        _vA.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
        _vB.copy(hit.point).add(_vA);
        brushCursorRing.lookAt(_vB);
        brushCursorRing.position.addScaledVector(_vA, 0.28);
      }
      brushCursorRing.scale.setScalar(radiusMm);
      const hex = erase ? 0xf43f5e : 0xfb923c;
      brushRingMat.color.setHex(hex);
      brushFillMat.color.setHex(hex);
      brushCursorRing.visible = true;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;

      const ea = propsRef.current.extraAlign;
      if (ea.brushMode !== 'off' && ea.sourceKey && e.button === 0 && !e.shiftKey) {
        const eng = engineRef.current;
        if (!eng) return;
        const srcMesh = eng.extraMeshes[ea.sourceKey];
        if (!srcMesh.visible) return;
        getCanvasNdc(e);
        extraRaycaster.setFromCamera(_mouseNdc, getActiveCamera());
        const hits = extraRaycaster.intersectObject(srcMesh, false);
        if (hits.length > 0) {
          // Intercept before TrackballControls so dragging on mesh paints instead of orbiting
          e.stopPropagation();
          isBrushingStroke = true;
          activeBrushKey = ea.sourceKey;
          brushStrokeModified = false;
          controls.enabled = false;
          const erase = ea.brushMode === 'erase';
          const localPt = srcMesh.worldToLocal(hits[0].point.clone());
          const res = paintExtraScanAtLocalPoint(
            ea.sourceKey,
            localPt,
            ea.brushRadiusMm,
            erase,
            hits[0].face
          );
          lastPaintedCount = res.paintedCount;
          if (res.changed) brushStrokeModified = true;
          updateBrushCursorFromHit(hits[0], erase, ea.brushRadiusMm);
          renderer.domElement.style.cursor = 'crosshair';
          requestRender();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const ea = propsRef.current.extraAlign;
      const eaPick = ea.activePickSlot;
      const pickKey = propsRef.current.activePickLandmark;

      // Priority 0: Active 3D Brush ROI Painting / Hovering on Source Extra Scan
      if (ea.brushMode !== 'off' && ea.sourceKey) {
        if (hoverRing.visible) hoverRing.visible = false;
        const eng = engineRef.current;
        if (!eng) return;
        const srcMesh = eng.extraMeshes[ea.sourceKey];
        if (!srcMesh.visible) {
          if (brushCursorRing.visible) {
            brushCursorRing.visible = false;
            requestRender();
          }
          return;
        }

        const now = performance.now();
        if (!isBrushingStroke && now - lastHoverCheck < 28) return;
        lastHoverCheck = now;

        getCanvasNdc(e);
        extraRaycaster.setFromCamera(_mouseNdc, getActiveCamera());
        const hits = extraRaycaster.intersectObject(srcMesh, false);
        const erase = ea.brushMode === 'erase';

        if (hits.length > 0) {
          updateBrushCursorFromHit(hits[0], erase, ea.brushRadiusMm);
          renderer.domElement.style.cursor = 'crosshair';
          if (isBrushingStroke && activeBrushKey === ea.sourceKey) {
            const localPt = srcMesh.worldToLocal(hits[0].point.clone());
            const res = paintExtraScanAtLocalPoint(
              ea.sourceKey,
              localPt,
              ea.brushRadiusMm,
              erase,
              hits[0].face
            );
            lastPaintedCount = res.paintedCount;
            if (res.changed) brushStrokeModified = true;
          }
          requestRender();
        } else {
          if (brushCursorRing.visible) {
            brushCursorRing.visible = false;
            requestRender();
          }
          if (!isBrushingStroke) {
            renderer.domElement.style.cursor = 'grab';
          }
        }
        return;
      }

      if (brushCursorRing.visible) {
        brushCursorRing.visible = false;
        requestRender();
      }

      if (!eaPick && !pickKey) {
        if (hoverRing.visible) {
          hoverRing.visible = false;
          renderer.domElement.style.cursor = 'grab';
          requestRender();
        }
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 35) return;
      lastHoverCheck = now;

      getCanvasNdc(e);

      // Priority 1: Extra Scan 3-Point Registration Picking
      if (eaPick) {
        const eng = engineRef.current;
        const srcKey = propsRef.current.extraAlign.sourceKey;
        if (!eng || !srcKey) return;
        extraRaycaster.setFromCamera(_mouseNdc, getActiveCamera());
        const candidates: THREE.Object3D[] =
          eaPick.role === 'source'
            ? eng.extraMeshes[srcKey].visible
              ? [eng.extraMeshes[srcKey]]
              : []
            : collectExtraAlignTargetMeshes(propsRef.current.extraAlign.targetMode);
        const hits = extraRaycaster.intersectObjects(candidates, false);
        if (hits.length > 0) {
          const hit = hits[0];
          hoverRing.position.copy(hit.point);
          if (hit.face) {
            _vA.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
            _vB.copy(hit.point).add(_vA);
            hoverRing.lookAt(_vB);
            hoverRing.position.addScaledVector(_vA, 0.25);
          }
          (hoverRing.material as THREE.MeshBasicMaterial).color.setHex(
            EXTRA_ALIGN_PAIR_COLORS[eaPick.index].hex
          );
          hoverRing.visible = true;
          renderer.domElement.style.cursor = 'crosshair';
          requestRender();
        } else {
          if (hoverRing.visible) {
            hoverRing.visible = false;
            requestRender();
          }
          renderer.domElement.style.cursor = 'grab';
        }
        return;
      }

      // Priority 2: Standard Arch Landmark Picking (#16/#26/#11/#21 or #46/#36/#41/#31)
      if (!pickKey) return;
      raycaster.setFromCamera(_mouseNdc, getActiveCamera());
      const curArch = propsRef.current.alignArch;
      const targetMesh = curArch === 'lower' ? lowerMesh : upperMesh;
      const hits = raycaster.intersectObject(targetMesh, false);
      if (hits.length > 0) {
        const hit = hits[0];
        hoverRing.position.copy(hit.point);
        if (hit.face) {
          _vA.copy(hit.face.normal).transformDirection(targetMesh.matrixWorld).normalize();
          _vB.copy(hit.point).add(_vA);
          hoverRing.lookAt(_vB);
          hoverRing.position.addScaledVector(_vA, 0.25);
        }
        (hoverRing.material as THREE.MeshBasicMaterial).color.setHex(
          getLandmarkMeta(pickKey, curArch).hex
        );
        hoverRing.visible = true;
        renderer.domElement.style.cursor = 'crosshair';
        requestRender();
      } else {
        if (hoverRing.visible) {
          hoverRing.visible = false;
          requestRender();
        }
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const finishBrushStroke = () => {
      if (!isBrushingStroke) return;
      const finishedKey = activeBrushKey;
      const didModify = brushStrokeModified;
      const paintedTotal = lastPaintedCount;
      isBrushingStroke = false;
      activeBrushKey = null;
      brushStrokeModified = false;
      controls.enabled = true;
      if (finishedKey) {
        propsRef.current.onExtraBrushCountChange(finishedKey, paintedTotal);
        // Immediately run real-time Brush-ROI ICP whenever painted surface changes
        if (didModify && paintedTotal >= 6) {
          propsRef.current.onLiveBrushIcp();
        }
      }
      requestRender();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isBrushingStroke) {
        finishBrushStroke();
        return;
      }

      const ea = propsRef.current.extraAlign;
      if (ea.brushMode !== 'off') return;

      const eaPick = ea.activePickSlot;
      const pickKey = propsRef.current.activePickLandmark;
      if (!eaPick && !pickKey) return;
      const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (moveDist > 5) return; // Ignore orbit drags

      getCanvasNdc(e);

      if (eaPick) {
        const eng = engineRef.current;
        const srcKey = propsRef.current.extraAlign.sourceKey;
        if (!eng || !srcKey) return;
        extraRaycaster.setFromCamera(_mouseNdc, getActiveCamera());
        if (eaPick.role === 'source') {
          const srcMesh = eng.extraMeshes[srcKey];
          if (!srcMesh.visible) return;
          const hits = extraRaycaster.intersectObject(srcMesh, false);
          if (hits.length > 0) {
            const localPt = srcMesh.worldToLocal(hits[0].point.clone());
            propsRef.current.onPickExtraAlignPoint('source', eaPick.index, {
              x: Number(localPt.x.toFixed(2)),
              y: Number(localPt.y.toFixed(2)),
              z: Number(localPt.z.toFixed(2)),
            });
            hoverRing.visible = false;
            requestRender();
          }
        } else {
          const targets = collectExtraAlignTargetMeshes(
            propsRef.current.extraAlign.targetMode
          );
          const hits = extraRaycaster.intersectObjects(targets, false);
          if (hits.length > 0) {
            const pt = hits[0].point;
            propsRef.current.onPickExtraAlignPoint('target', eaPick.index, {
              x: Number(pt.x.toFixed(2)),
              y: Number(pt.y.toFixed(2)),
              z: Number(pt.z.toFixed(2)),
            });
            hoverRing.visible = false;
            requestRender();
          }
        }
        return;
      }

      if (!pickKey) return;
      raycaster.setFromCamera(_mouseNdc, getActiveCamera());
      const targetMesh = propsRef.current.alignArch === 'lower' ? lowerMesh : upperMesh;
      const hits = raycaster.intersectObject(targetMesh, false);
      if (hits.length > 0) {
        const localPt = targetMesh.worldToLocal(hits[0].point.clone());
        propsRef.current.onPickLandmark(pickKey, {
          x: Number(localPt.x.toFixed(2)),
          y: Number(localPt.y.toFixed(2)),
          z: Number(localPt.z.toFixed(2)),
        });
        hoverRing.visible = false;
        requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown, { capture: true });
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointerup', finishBrushStroke);
    window.addEventListener('pointercancel', finishBrushStroke);

    // Helper: update 3D landmark spheres & stems on active reference arch (upper or lower)
    const pinGeo = new THREE.SphereGeometry(1.55, 16, 14);
    const pinHaloGeo = new THREE.TorusGeometry(2.35, 0.24, 10, 24);
    const hotspotGeo = new THREE.SphereGeometry(1.2, 14, 12);

    function updatePinMarkers() {
      const eng = engineRef.current;
      if (!eng) return;

      const curArch = propsRef.current.alignArch;
      const targetGroup = curArch === 'lower' ? lowerAlignGroup : upperAlignGroup;
      if (landmarkGroup.parent !== targetGroup) {
        landmarkGroup.parent?.remove(landmarkGroup);
        targetGroup.add(landmarkGroup);
      }

      // Clear previous landmark pins
      while (landmarkGroup.children.length > 0) {
        const c = landmarkGroup.children[0] as THREE.Mesh;
        landmarkGroup.remove(c);
        if (c.material && !Array.isArray(c.material)) c.material.dispose();
      }

      const lms = propsRef.current.landmarks;
      const keys: LandmarkKey[] =
        propsRef.current.alignMode === '4-point'
          ? ['molar16', 'molar26', 'incisor11', 'incisor21']
          : ['molar16', 'molar26', 'incisor11'];

      for (const k of keys) {
        const pt = lms[k];
        if (!pt) continue;
        const meta = getLandmarkMeta(k, curArch);
        const sphereMat = new THREE.MeshStandardMaterial({
          color: meta.hex,
          emissive: meta.hex,
          emissiveIntensity: 0.35,
          roughness: 0.2,
          metalness: 0.15,
        });
        const sphere = new THREE.Mesh(pinGeo, sphereMat);
        sphere.position.set(pt.x, pt.y, pt.z);
        landmarkGroup.add(sphere);

        const haloMat = new THREE.MeshBasicMaterial({
          color: meta.hex,
          transparent: true,
          opacity: 0.7,
        });
        const halo = new THREE.Mesh(pinHaloGeo, haloMat);
        halo.position.set(pt.x, pt.y, pt.z);
        halo.rotation.x = Math.PI / 2;
        landmarkGroup.add(halo);
      }

      // Draw fine connecting line between #16 -> #26 -> Incisor Midpoint
      if (lms.molar16 && lms.molar26 && (lms.incisor11 || lms.incisor21)) {
        const p16 = new THREE.Vector3(lms.molar16.x, lms.molar16.y, lms.molar16.z);
        const p26 = new THREE.Vector3(lms.molar26.x, lms.molar26.y, lms.molar26.z);
        const pInc =
          propsRef.current.alignMode === '4-point' && lms.incisor11 && lms.incisor21
            ? new THREE.Vector3(
                (lms.incisor11.x + lms.incisor21.x) * 0.5,
                (lms.incisor11.y + lms.incisor21.y) * 0.5,
                (lms.incisor11.z + lms.incisor21.z) * 0.5
              )
            : new THREE.Vector3(
                (lms.incisor11 ?? lms.incisor21)!.x,
                (lms.incisor11 ?? lms.incisor21)!.y,
                (lms.incisor11 ?? lms.incisor21)!.z
              );
        const lineGeo = new THREE.BufferGeometry().setFromPoints([p16, p26, pInc, p16]);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.85,
        });
        const triLine = new THREE.Line(lineGeo, lineMat);
        landmarkGroup.add(triLine);
      }

      const hostArchVisible =
        curArch === 'lower'
          ? propsRef.current.visibility.showLower
          : propsRef.current.visibility.showUpper;
      landmarkGroup.visible = propsRef.current.visibility.showLandmarks && hostArchVisible;
    }

    function updateExtraAlignMarkers() {
      const eng = engineRef.current;
      if (!eng) return;

      while (extraAlignGroup.children.length > 0) {
        const c = extraAlignGroup.children[0] as THREE.Object3D;
        extraAlignGroup.remove(c);
        if ((c as THREE.Line).isLine) {
          (c as THREE.Line).geometry.dispose();
          const m = (c as THREE.Line).material;
          if (m && !Array.isArray(m)) m.dispose();
        } else if ((c as THREE.Mesh).isMesh) {
          const m = (c as THREE.Mesh).material;
          if (m && !Array.isArray(m)) m.dispose();
        }
      }

      const ea = propsRef.current.extraAlign;
      if (!ea.sourceKey || !propsRef.current.extraScans[ea.sourceKey].geometry) return;
      const srcMesh = eng.extraMeshes[ea.sourceKey];
      srcMesh.updateMatrixWorld(true);

      for (let i = 0; i < 3; i++) {
        const sp = ea.sourcePoints[i];
        const tp = ea.targetPoints[i];
        const hex = EXTRA_ALIGN_PAIR_COLORS[i].hex;
        let sWorld: THREE.Vector3 | null = null;
        let tWorld: THREE.Vector3 | null = null;

        if (sp) {
          sWorld = new THREE.Vector3(sp.x, sp.y, sp.z).applyMatrix4(srcMesh.matrixWorld);
          const sMat = new THREE.MeshBasicMaterial({
            color: hex,
            depthTest: false,
            transparent: true,
            opacity: 0.96,
          });
          const sMarker = new THREE.Mesh(pinGeo, sMat);
          sMarker.position.copy(sWorld);
          sMarker.renderOrder = 18;
          extraAlignGroup.add(sMarker);
        }

        if (tp) {
          tWorld = new THREE.Vector3(tp.x, tp.y, tp.z);
          const tMat = new THREE.MeshBasicMaterial({
            color: hex,
            depthTest: false,
            transparent: true,
            opacity: 0.96,
          });
          const tMarker = new THREE.Mesh(hotspotGeo, tMat);
          tMarker.position.copy(tWorld);
          tMarker.renderOrder = 18;
          extraAlignGroup.add(tMarker);

          const haloMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            depthTest: false,
            transparent: true,
            opacity: 0.9,
          });
          const halo = new THREE.Mesh(pinHaloGeo, haloMat);
          halo.position.copy(tWorld);
          halo.rotation.x = Math.PI / 2;
          halo.renderOrder = 17;
          extraAlignGroup.add(halo);
        }

        if (sWorld && tWorld && sWorld.distanceTo(tWorld) > 0.12) {
          const lineGeo = new THREE.BufferGeometry().setFromPoints([sWorld, tWorld]);
          const lineMat = new THREE.LineDashedMaterial({
            color: hex,
            dashSize: 3.5,
            gapSize: 2.0,
            transparent: true,
            opacity: 0.85,
            depthTest: false,
          });
          const line = new THREE.Line(lineGeo, lineMat);
          line.computeLineDistances();
          line.renderOrder = 16;
          extraAlignGroup.add(line);
        }
      }
    }

    function updateHotspotMarkers(hotspots: InterferenceHotspot[]) {
      while (hotspotGroup.children.length > 0) {
        const c = hotspotGroup.children[0] as THREE.Mesh;
        hotspotGroup.remove(c);
        if (c.material && !Array.isArray(c.material)) c.material.dispose();
      }
      const curVis = propsRef.current.visibility;
      hotspotGroup.visible =
        curVis.showHotspots && propsRef.current.occlusionMode !== 'off';
      if (propsRef.current.occlusionMode === 'off') return;

      for (const hs of hotspots.slice(0, 10)) {
        const cKind: ContactExcursionKind = hs.contactKind ?? 'static';
        const layerState = getContactKindVisibility(curVis, cKind);
        if (!layerState.visible) continue;

        const hex =
          cKind === 'laterotrusion-left'
            ? 0x290778
            : cKind === 'laterotrusion-right'
              ? 0xc48f00
              : cKind === 'protrusion'
                ? 0x0b5d2a
                : hs.severity === 'severe'
                  ? 0xef4444
                  : 0xf97316;
        const mat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.92 * layerState.opacity,
          depthTest: false,
        });
        const marker = new THREE.Mesh(hotspotGeo, mat);
        marker.position.set(hs.position.x, hs.position.y, hs.position.z);
        marker.renderOrder = 15;
        hotspotGroup.add(marker);
      }
    }

    function recomputeAlignment(animateFromZero: boolean) {
      const eng = engineRef.current;
      if (!eng) return;
      invalidateLiveOcclusionSession();

      const curArch = propsRef.current.alignArch;
      const refMesh = curArch === 'lower' ? lowerMesh : upperMesh;

      // Compute local mesh centroid of reference arch to verify superior (+Y) orientation
      refMesh.geometry.computeBoundingBox();
      const refBox = refMesh.geometry.boundingBox;
      const centroidLocal = new THREE.Vector3();
      if (refBox) refBox.getCenter(centroidLocal);

      // Compute centered unmounted floating matrix positioned directly on the calibrated Bonwill guide reference
      const p = propsRef.current.preset;
      const bo = p.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;
      const unmountedCenter = centroidLocal.clone();
      eng.unmountedMatrix.makeTranslation(
        bo.x - unmountedCenter.x,
        p.occlusalPlaneY + bo.y + (curArch === 'lower' ? -8 : 8) - unmountedCenter.y,
        -14 + bo.z - unmountedCenter.z
      );

      const alignMat = computeAutoAlignMatrix(
        propsRef.current.landmarks,
        propsRef.current.alignMode,
        propsRef.current.preset,
        propsRef.current.kinematics.occlusalTiltDeg,
        centroidLocal,
        curArch
      );

      if (alignMat) {
        eng.alignedMatrix.copy(alignMat);
      } else {
        eng.alignedMatrix.copy(eng.unmountedMatrix);
      }

      eng.mountTarget = propsRef.current.isMounted && alignMat ? 1 : 0;
      if (animateFromZero && eng.mountTarget === 1) {
        eng.mountProgress = 0;
      } else if (!animateFromZero && Math.abs(eng.mountProgress - eng.mountTarget) < 0.01) {
        eng.mountProgress = eng.mountTarget;
      }

      applyAlignInterpolation(eng);
      requestRender();
    }

    function runOcclusionAnalysis() {
      const eng = engineRef.current;
      if (!eng || !eng.rig) return;
      invalidateLiveOcclusionSession();

      const mode = propsRef.current.occlusionMode;
      const tol = propsRef.current.occlusionToleranceMm;
      const p = propsRef.current.preset;
      const kin = propsRef.current.kinematics;

      const colors = propsRef.current.archColors;

      if (mode === 'off') {
        clearOcclusionHeatmap(upperMesh.geometry, lowerMesh.geometry, colors.upper, colors.lower);
        eng.hotspots = [];
        updateHotspotMarkers([]);
        propsRef.current.onOcclusionReport({
          maxPenetrationMm: 0,
          minClearanceMm: 0,
          severeCount: 0,
          heavyCount: 0,
          idealCount: 0,
          contactAreaMm2: 0,
          leftBalancePct: 50,
          rightBalancePct: 50,
          hotspots: [],
          mode: 'off',
          computedAtMs: 0,
        });
        requestRender();
        return;
      }

      // Save current pivot transform so dynamic scan doesn't disturb visual pose
      const savedPos = eng.rig.upperPivot.position.clone();
      const savedQuat = eng.rig.upperPivot.quaternion.clone();

      const posePairs: {
        upperWorld: THREE.Matrix4;
        lowerWorld: THREE.Matrix4;
        tag: string;
        contactKind: ContactExcursionKind;
      }[] = [];

      const capturePose = (
        kState: KinematicState,
        tag: string,
        contactKind: ContactExcursionKind
      ) => {
        const tf = computeUpperPivotKinematics(p, kState);
        eng.rig!.upperPivot.position.copy(tf.position);
        eng.rig!.upperPivot.quaternion.copy(tf.quaternion);
        eng.rig!.root.updateMatrixWorld(true);
        posePairs.push({
          upperWorld: upperMesh.matrixWorld.clone(),
          lowerWorld: lowerMesh.matrixWorld.clone(),
          tag,
          contactKind,
        });
      };

      if (mode === 'dynamic-envelope') {
        // Sweep ICP + Protrusive path (Dark Green) + Left Laterotrusive (#290778) + Right Laterotrusive (Dark Yellow)
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: 0 }, 'ICP', 'static');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 1.0, laterotrusionMm: 0 }, '전방 1mm', 'protrusion');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 2.0, laterotrusionMm: 0 }, '전방 2mm', 'protrusion');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 3.0, laterotrusionMm: 0 }, '전방 3mm', 'protrusion');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 4.0, laterotrusionMm: 0 }, '전방 4mm', 'protrusion');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: 1.0 }, '좌측방', 'laterotrusion-left');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: 2.0 }, '좌측방', 'laterotrusion-left');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: 3.0 }, '좌측방', 'laterotrusion-left');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: 4.0 }, '좌측방', 'laterotrusion-left');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: -1.0 }, '우측방', 'laterotrusion-right');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: -2.0 }, '우측방', 'laterotrusion-right');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: -3.0 }, '우측방', 'laterotrusion-right');
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: -4.0 }, '우측방', 'laterotrusion-right');
      } else {
        // Always retain Centric (ICP) baseline so opening the articulator reveals occlusal markings,
        // plus independent Left/Right Laterotrusion & Protrusion paths synced to current sliders
        capturePose({ ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: 0 }, 'ICP', 'static');

        if (Math.abs(kin.laterotrusionMm) >= 0.05) {
          const isLeft = kin.laterotrusionMm > 0;
          const latTag = isLeft ? '좌측방' : '우측방';
          const latKind: ContactExcursionKind = isLeft
            ? 'laterotrusion-left'
            : 'laterotrusion-right';
          const steps = [0.25, 0.5, 0.75, 1.0];
          for (const frac of steps) {
            capturePose(
              { ...kin, openingDeg: 0, protrusionMm: 0, laterotrusionMm: kin.laterotrusionMm * frac },
              latTag,
              latKind
            );
          }
        }

        if (kin.protrusionMm >= 0.05) {
          const steps = [0.25, 0.5, 0.75, 1.0];
          for (const frac of steps) {
            capturePose(
              { ...kin, openingDeg: 0, laterotrusionMm: 0, protrusionMm: kin.protrusionMm * frac },
              '전방',
              'protrusion'
            );
          }
        }
      }

      // Restore live visual pose
      eng.rig.upperPivot.position.copy(savedPos);
      eng.rig.upperPivot.quaternion.copy(savedQuat);
      eng.rig.root.updateMatrixWorld(true);

      const bo = p.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;
      const report = analyzeOcclusalInterference(
        upperMesh.geometry,
        lowerMesh.geometry,
        posePairs,
        tol,
        mode,
        p.occlusalPlaneY + bo.y,
        p.incisalRefZ - 26 + bo.z,
        colors.upper,
        colors.lower,
        toContactLayerVisibility(propsRef.current.visibility)
      );

      eng.hotspots = report.hotspots;
      updateHotspotMarkers(report.hotspots);
      propsRef.current.onOcclusionReport(report);
      requestRender();
    }

    engineRef.current = {
      renderer,
      scene,
      perspCamera,
      orthoCamera,
      activeCamera: perspCamera,
      controls,
      transformControls,
      gumballHelper,
      isSoftwareGl,
      rig: null,
      upperGumballPivot,
      upperGumballInner,
      lowerGumballPivot,
      lowerGumballInner,
      extraGumballPivot,
      upperAlignGroup,
      lowerAlignGroup,
      upperMesh,
      lowerMesh,
      extraGroups,
      extraMeshes,
      brushMasks,
      deviationMaps,
      landmarkGroup,
      extraAlignGroup,
      hotspotGroup,
      hoverRing,
      brushCursorRing,
      alignedMatrix: new THREE.Matrix4(),
      unmountedMatrix: new THREE.Matrix4(),
      mountProgress: propsRef.current.isMounted ? 1 : 0,
      mountTarget: propsRef.current.isMounted ? 1 : 0,
      cameraGoalPos: null,
      cameraGoalTarget: null,
      cameraGoalOrthoZoom: null,
      hotspots: [],
      preserveLiveMarksOnPause: false,
      invalidateLiveOcclusionSession,
      requestRender,
      recomputeAlignment,
      syncGumballPivotsFromState,
      syncExtraGumballPivot,
      getExtraMovingKeys,
      collectExtraAlignTargetMeshes,
      applyExtraScanVertexColors,
      clearExtraBrushMask,
      clearExtraDeviationMap,
      syncBonwillGuideVerticalOffset,
      runOcclusionAnalysis,
      updatePinMarkers,
      updateExtraAlignMarkers,
      updateHotspotMarkers,
    };

    // ResizeObserver for crisp layout transitions across both cameras
    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      const aspect = w / h;
      perspCamera.aspect = aspect;
      perspCamera.updateProjectionMatrix();
      orthoCamera.left = -ORTHO_BASE_HALF_H * aspect;
      orthoCamera.right = ORTHO_BASE_HALF_H * aspect;
      orthoCamera.top = ORTHO_BASE_HALF_H;
      orthoCamera.bottom = -ORTHO_BASE_HALF_H;
      orthoCamera.updateProjectionMatrix();
      renderer.setSize(w, h);
      controls.handleResize();
      requestRender();
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, perspCamera);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onGlobalPointerMoveForControls);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown, { capture: true });
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointerup', finishBrushStroke);
      window.removeEventListener('pointercancel', finishBrushStroke);
      transformControls.detach();
      transformControls.dispose();
      scene.remove(gumballHelper);
      scene.remove(brushCursorRing);
      controls.dispose();
      engineRef.current?.rig?.dispose();
      dentalUpperMat.dispose();
      dentalLowerMat.dispose();
      extraMaterials.forEach((m) => m.dispose());
      emptyExtraGeo.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorTex.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      shadowTex.dispose();
      hoverRingGeo.dispose();
      hoverRingMat.dispose();
      brushRingGeo.dispose();
      brushRingMat.dispose();
      brushFillGeo.dispose();
      brushFillMat.dispose();
      pinGeo.dispose();
      pinHaloGeo.dispose();
      hotspotGeo.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Seamlessly switch between Perspective and Orthographic projection while preserving exact framing & orientation
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const wantOrtho = cameraProjection === 'orthogonal';
    const isCurrentlyOrtho = eng.activeCamera === eng.orthoCamera;
    if (wantOrtho === isCurrentlyOrtho) return;

    const { perspCamera, orthoCamera, controls, transformControls, scene } = eng;
    const target = controls.target;

    // Cancel any running preset glide before handoff
    eng.cameraGoalPos = null;
    eng.cameraGoalTarget = null;
    eng.cameraGoalOrthoZoom = null;

    if (wantOrtho) {
      const dist = Math.max(controls.minDistance, perspCamera.position.distanceTo(target));
      const halfH = dist * PERSP_HALF_TAN;

      _switchDir.subVectors(perspCamera.position, target);
      if (_switchDir.lengthSq() < 1e-6) _switchDir.set(0, 0, 1);
      else _switchDir.normalize();

      orthoCamera.position.copy(target).addScaledVector(_switchDir, ORTHO_EYE_DIST);
      orthoCamera.up.copy(perspCamera.up);
      orthoCamera.lookAt(target);
      orthoCamera.zoom = THREE.MathUtils.clamp(
        ORTHO_BASE_HALF_H / Math.max(1e-3, halfH),
        controls.minZoom,
        controls.maxZoom
      );
      orthoCamera.updateProjectionMatrix();

      eng.activeCamera = orthoCamera;
      controls.object = orthoCamera;
      controls.panSpeed = 2.0;
      transformControls.camera = orthoCamera;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density = 0.0005;
      }
    } else {
      const halfH = ORTHO_BASE_HALF_H / Math.max(0.05, orthoCamera.zoom);
      const dist = THREE.MathUtils.clamp(
        halfH / PERSP_HALF_TAN,
        controls.minDistance,
        controls.maxDistance
      );

      _switchDir.subVectors(orthoCamera.position, target);
      if (_switchDir.lengthSq() < 1e-6) _switchDir.set(0, 0, 1);
      else _switchDir.normalize();

      perspCamera.position.copy(target).addScaledVector(_switchDir, dist);
      perspCamera.up.copy(orthoCamera.up);
      perspCamera.lookAt(target);
      perspCamera.updateProjectionMatrix();

      eng.activeCamera = perspCamera;
      controls.object = perspCamera;
      controls.panSpeed = 0.85;
      transformControls.camera = perspCamera;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.density = 0.00145;
      }
    }

    controls.update();
    eng.requestRender();
  }, [cameraProjection]);

  // Rebuild Articulator Rig whenever preset or custom articulator STL changes
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    if (eng.rig) {
      eng.rig.upperMember.remove(eng.upperGumballPivot);
      eng.rig.lowerMember.remove(eng.lowerGumballPivot);
      eng.scene.remove(eng.rig.root);
      eng.rig.dispose();
    }

    const rig = buildArticulatorRig(
      preset,
      customArticulatorGeometry,
      customArticulatorRotateZUp
    );
    rig.upperMember.add(eng.upperGumballPivot);
    rig.lowerMember.add(eng.lowerGumballPivot);
    eng.scene.add(rig.root);
    eng.rig = rig;

    // Position Gumball pivots cleanly around the new preset's occlusal center
    eng.syncGumballPivotsFromState();

    // Apply current kinematics & alignment immediately onto the new articulator preset
    const tf = computeUpperPivotKinematics(preset, kinematics);
    rig.upperPivot.position.copy(tf.position);
    rig.upperPivot.quaternion.copy(tf.quaternion);

    eng.recomputeAlignment(false);

    // Reapply active visibility state onto newly constructed articulator rig
    const curVis = propsRef.current.visibility;
    const showFrame = curVis.showArticulator && curVis.articulatorOpacity > 0.02;
    rig.frameMaterials.forEach((mat) => {
      mat.opacity = showFrame ? curVis.articulatorOpacity : 0;
      mat.depthWrite = showFrame && curVis.articulatorOpacity > 0.85;
      mat.visible = showFrame;
    });
    rig.bonwillGuide.visible = curVis.showBonwillGuide;

    eng.runOcclusionAnalysis();
  }, [preset.id, customArticulatorGeometry, customArticulatorRotateZUp]);

  // Lightweight sync whenever calibrated Bonwill guide coordinates change (avoids rebuilding heavy articulator STL)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.syncGumballPivotsFromState();
    eng.recomputeAlignment(false);
    eng.requestRender();
  }, [preset.bonwillOffset?.x, preset.bonwillOffset?.y, preset.bonwillOffset?.z]);

  // Sync Gumball Mode, Target Attachment, and Numeric Offsets
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const targetExtraKey = gumballTargetToExtraKey(gumball.target);

    if (!eng.transformControls.dragging) {
      eng.syncGumballPivotsFromState();
    }

    if (gumball.mode === 'off') {
      eng.transformControls.detach();
      eng.gumballHelper.visible = false;
    } else if (targetExtraKey) {
      const hasExtraTarget = !eng.transformControls.dragging
        ? eng.syncExtraGumballPivot()
        : extraScans[targetExtraKey].geometry !== null;

      if (hasExtraTarget) {
        eng.transformControls.attach(eng.extraGumballPivot);
        eng.gumballHelper.visible = true;
      } else {
        eng.transformControls.detach();
        eng.gumballHelper.visible = false;
      }
    } else {
      const targetPivot =
        gumball.target === 'lower' ? eng.lowerGumballPivot : eng.upperGumballPivot;
      eng.transformControls.attach(targetPivot);
      eng.gumballHelper.visible = true;
    }

    if (gumball.mode !== 'off') {
      if (gumball.mode === 'horizontal') {
        eng.transformControls.setMode('translate');
        eng.transformControls.showX = true;
        eng.transformControls.showY = false;
        eng.transformControls.showZ = true;
      } else if (gumball.mode === 'vertical') {
        eng.transformControls.setMode('translate');
        eng.transformControls.showX = false;
        eng.transformControls.showY = true;
        eng.transformControls.showZ = false;
      } else if (gumball.mode === 'translate') {
        eng.transformControls.setMode('translate');
        eng.transformControls.showX = true;
        eng.transformControls.showY = true;
        eng.transformControls.showZ = true;
      } else {
        eng.transformControls.setMode('rotate');
        eng.transformControls.showX = true;
        eng.transformControls.showY = true;
        eng.transformControls.showZ = true;
      }
    }

    if (!eng.transformControls.dragging && !targetExtraKey) {
      eng.runOcclusionAnalysis();
    }
    eng.requestRender();
  }, [gumball, preset, extraScans, extraAlign.linkedAlign]);

  // Swap Dental Arch Geometries when user imports STL or switches clinical case
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.upperMesh.geometry = upperGeometry;
    eng.lowerMesh.geometry = lowerGeometry;
    eng.recomputeAlignment(false);
    eng.runOcclusionAnalysis();
  }, [upperGeometry, lowerGeometry]);

  // Update Landmark markers & Auto-Align matrix when landmarks, alignMode, alignArch, or occlusal tilt change
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.updatePinMarkers();
    eng.recomputeAlignment(false);
    eng.syncBonwillGuideVerticalOffset();
    eng.requestRender();
  }, [landmarks, alignMode, alignArch, kinematics.occlusalTiltDeg, isMounted]);

  // Replay smooth mounting animation when mountAnimToken increments
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || mountAnimToken === 0) return;
    eng.recomputeAlignment(true);
  }, [mountAnimToken]);

  // Apply manual kinematic slider changes (during playback, renderFrame drives upperPivot directly at 60fps)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !eng.rig) return;
    if (!kinematics.isPlaying) {
      const tf = computeUpperPivotKinematics(preset, kinematics);
      eng.rig.upperPivot.position.copy(tf.position);
      eng.rig.upperPivot.quaternion.copy(tf.quaternion);
    }
    eng.requestRender();
  }, [
    preset,
    kinematics.openingDeg,
    kinematics.protrusionMm,
    kinematics.laterotrusionMm,
    kinematics.sciDeg,
    kinematics.bennettDeg,
    kinematics.isPlaying,
    kinematics.excursionMode,
  ]);

  // Apply Visibility & Opacity controls independently per 3D object layer
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || !eng.rig) return;

    const showFrame = visibility.showArticulator && visibility.articulatorOpacity > 0.02;
    eng.rig.frameMaterials.forEach((mat) => {
      mat.opacity = showFrame ? visibility.articulatorOpacity : 0;
      mat.depthWrite = showFrame && visibility.articulatorOpacity > 0.85;
      mat.visible = showFrame;
    });

    eng.rig.bonwillGuide.visible = visibility.showBonwillGuide;
    const hostArchVisible = alignArch === 'lower' ? visibility.showLower : visibility.showUpper;
    eng.landmarkGroup.visible = visibility.showLandmarks && hostArchVisible;
    eng.hotspotGroup.visible = visibility.showHotspots && occlusionMode !== 'off';

    const applyArchOpacity = (
      mesh: THREE.Mesh,
      shown: boolean,
      rawOpacity: number
    ) => {
      const op = THREE.MathUtils.clamp(rawOpacity, 0, 1);
      const isVisible = shown && op > 0.02;
      mesh.visible = isVisible;
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      const nextTransparent = op < 0.99;
      if (mat.transparent !== nextTransparent) {
        mat.transparent = nextTransparent;
        mat.needsUpdate = true;
      }
      mat.opacity = isVisible ? op : 0;
      mat.depthWrite = isVisible && op > 0.85;
    };

    applyArchOpacity(eng.upperMesh, visibility.showUpper, visibility.upperOpacity);
    applyArchOpacity(eng.lowerMesh, visibility.showLower, visibility.lowerOpacity);

    const applyExtraOpacity = (
      mesh: THREE.Mesh,
      hasGeometry: boolean,
      shown: boolean,
      rawOpacity: number
    ) => {
      const op = THREE.MathUtils.clamp(rawOpacity, 0, 1);
      const isVisible = hasGeometry && shown && op > 0.02;
      mesh.visible = isVisible;
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      const nextTransparent = op < 0.99;
      if (mat.transparent !== nextTransparent) {
        mat.transparent = nextTransparent;
        mat.needsUpdate = true;
      }
      mat.opacity = isVisible ? op : 0;
      mat.depthWrite = isVisible && op > 0.85;
    };

    const extraVisMap: Record<ExtraScanKey, { shown: boolean; opacity: number }> = {
      facial: { shown: visibility.showFacialScan, opacity: visibility.facialScanOpacity },
      ct: { shown: visibility.showCtScan, opacity: visibility.ctScanOpacity },
      extraUpper: { shown: visibility.showExtraUpper, opacity: visibility.extraUpperOpacity },
      extraLower: { shown: visibility.showExtraLower, opacity: visibility.extraLowerOpacity },
    };

    for (const k of EXTRA_SCAN_KEYS) {
      applyExtraOpacity(
        eng.extraMeshes[k],
        extraScans[k].geometry !== null,
        extraVisMap[k].shown,
        extraVisMap[k].opacity
      );
    }

    eng.requestRender();
  }, [visibility, preset, occlusionMode, alignArch, extraScans]);

  // Sync Extra Scans (Facial, CT, Extra Upper, Extra Lower) geometry, color, linked placement, and 3-point registration matrices
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const bo = preset.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;
    const extraVisMap: Record<ExtraScanKey, { shown: boolean; opacity: number }> = {
      facial: { shown: visibility.showFacialScan, opacity: visibility.facialScanOpacity },
      ct: { shown: visibility.showCtScan, opacity: visibility.ctScanOpacity },
      extraUpper: { shown: visibility.showExtraUpper, opacity: visibility.extraUpperOpacity },
      extraLower: { shown: visibility.showExtraLower, opacity: visibility.extraLowerOpacity },
    };

    // Compute a shared bounding-box center across all loaded extra scans (independent of link toggle)
    // so toggling the chain/link icon ON/OFF never causes any mesh to jump visually.
    const sharedExtraBox = new THREE.Box3();
    let hasSharedBounds = false;
    const tmpBox = new THREE.Box3();
    const rotMatX = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

    for (const k of EXTRA_SCAN_KEYS) {
      const slot = extraScans[k];
      if (!slot.geometry || slot.config.followUpper) continue;
      slot.geometry.computeBoundingBox();
      if (!slot.geometry.boundingBox) continue;
      tmpBox.copy(slot.geometry.boundingBox);
      if (slot.config.rotateZUp) tmpBox.applyMatrix4(rotMatX);
      sharedExtraBox.union(tmpBox);
      hasSharedBounds = true;
    }
    const sharedExtraCenter = new THREE.Vector3();
    if (hasSharedBounds) {
      sharedExtraBox.getCenter(sharedExtraCenter);
    }

    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();

    for (const k of EXTRA_SCAN_KEYS) {
      const slot = extraScans[k];
      const group = eng.extraGroups[k];
      const mesh = eng.extraMeshes[k];
      const mat = mesh.material as THREE.MeshPhysicalMaterial;

      if (!slot.geometry) {
        mesh.visible = false;
        eng.brushMasks[k] = null;
        eng.deviationMaps[k] = null;
        continue;
      }

      if (mesh.geometry !== slot.geometry) {
        mesh.geometry = slot.geometry;
        eng.brushMasks[k] = null;
        eng.deviationMaps[k] = null;
      }

      eng.applyExtraScanVertexColors(k);

      const useAlignedMatrix =
        Array.isArray(slot.config.alignMatrix) && slot.config.alignMatrix.length === 16;
      const targetParent =
        !useAlignedMatrix && slot.config.followUpper ? eng.upperAlignGroup : eng.scene;

      if (group.parent !== targetParent) {
        group.parent?.remove(group);
        targetParent.add(group);
      }

      mesh.position.set(0, 0, 0);
      mesh.rotation.set(slot.config.rotateZUp ? -Math.PI / 2 : 0, 0, 0);
      mesh.scale.set(1, 1, 1);

      if (useAlignedMatrix) {
        tmpMat.fromArray(slot.config.alignMatrix!);
        tmpMat.decompose(tmpPos, tmpQuat, tmpScale);
        group.position.copy(tmpPos);
        group.quaternion.copy(tmpQuat);
        group.scale.copy(tmpScale);
      } else {
        group.position.set(0, 0, 0);
        group.quaternion.identity();
        group.scale.set(1, 1, 1);

        if (!slot.config.followUpper) {
          const center = new THREE.Vector3();
          if (hasSharedBounds) {
            center.copy(sharedExtraCenter);
          } else {
            slot.geometry.computeBoundingBox();
            if (slot.geometry.boundingBox) {
              slot.geometry.boundingBox.getCenter(center);
              if (slot.config.rotateZUp) {
                center.applyAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
              }
            }
          }
          group.position.set(
            bo.x - center.x,
            preset.occlusalPlaneY + bo.y + 12 - center.y,
            -14 + bo.z - center.z
          );
        }
      }

      if (Array.isArray(slot.config.gumballMatrix) && slot.config.gumballMatrix.length === 16) {
        const baseLocalMat = new THREE.Matrix4().compose(
          group.position,
          group.quaternion,
          group.scale
        );
        tmpMat.fromArray(slot.config.gumballMatrix);
        tmpMat.multiply(baseLocalMat);
        tmpMat.decompose(tmpPos, tmpQuat, tmpScale);
        group.position.copy(tmpPos);
        group.quaternion.copy(tmpQuat);
        group.scale.copy(tmpScale);
      }
      group.updateMatrixWorld(true);

      const op = THREE.MathUtils.clamp(extraVisMap[k].opacity, 0, 1);
      const isVisible = extraVisMap[k].shown && op > 0.02;
      mesh.visible = isVisible;
      const nextTransparent = op < 0.99;
      if (mat.transparent !== nextTransparent) {
        mat.transparent = nextTransparent;
        mat.needsUpdate = true;
      }
      mat.opacity = isVisible ? op : 0;
      mat.depthWrite = isVisible && op > 0.85;
    }

    if (
      !eng.transformControls.dragging &&
      gumballTargetToExtraKey(propsRef.current.gumball.target) !== null
    ) {
      eng.syncExtraGumballPivot();
    }

    if (extraAlign.brushMode === 'off' && eng.brushCursorRing.visible) {
      eng.brushCursorRing.visible = false;
    }

    eng.updateExtraAlignMarkers();
    eng.requestRender();
  }, [
    extraScans,
    extraAlign,
    preset.id,
    preset.bonwillOffset?.x,
    preset.bonwillOffset?.y,
    preset.bonwillOffset?.z,
    visibility.showFacialScan,
    visibility.facialScanOpacity,
    visibility.showCtScan,
    visibility.ctScanOpacity,
    visibility.showExtraUpper,
    visibility.extraUpperOpacity,
    visibility.showExtraLower,
    visibility.extraLowerOpacity,
  ]);

  // Apply custom Upper & Lower dental model colors and per-layer occlusal contact visibility/opacity instantaneously (<1ms)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    recolorArchMeshes(
      eng.upperMesh.geometry,
      eng.lowerMesh.geometry,
      archColors.upper,
      archColors.lower,
      propsRef.current.occlusionMode,
      propsRef.current.occlusionToleranceMm,
      toContactLayerVisibility(visibility)
    );
    eng.updateHotspotMarkers(eng.hotspots);
    eng.requestRender();
  }, [
    archColors.upper,
    archColors.lower,
    visibility.showCentricContacts,
    visibility.centricContactOpacity,
    visibility.showLeftLaterotrusionContacts,
    visibility.leftLaterotrusionContactOpacity,
    visibility.showRightLaterotrusionContacts,
    visibility.rightLaterotrusionContactOpacity,
    visibility.showProtrusionContacts,
    visibility.protrusionContactOpacity,
    visibility.showHotspots,
  ]);

  // Trigger Occlusion Interference Analysis when mode, tolerance, or explicit scan version changes
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.preserveLiveMarksOnPause = false;
    eng.runOcclusionAnalysis();
  }, [occlusionMode, occlusionToleranceMm, analysisVersion]);

  // Trigger Occlusion Interference Analysis on manual slider changes (skip during live playback,
  // where renderFrame stamps contacts directly in real time, and preserve accumulated trail on pause)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (kinematics.isPlaying) return;
    if (eng.preserveLiveMarksOnPause) {
      eng.preserveLiveMarksOnPause = false;
      return;
    }
    eng.runOcclusionAnalysis();
  }, [
    kinematics.openingDeg,
    kinematics.protrusionMm,
    kinematics.laterotrusionMm,
    kinematics.sciDeg,
    kinematics.bennettDeg,
  ]);

  // Expose imperative actions for TopBar & ControlDock
  useImperativeHandle(ref, () => ({
    focusCameraPreset: (camPreset: CameraPreset) => {
      const eng = engineRef.current;
      if (!eng) return;
      const bo = preset.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;
      const xMid = bo.x;
      const yMid = preset.occlusalPlaneY + bo.y;
      const zMid = preset.incisalRefZ - 26 + bo.z;

      let goalPos: THREE.Vector3;
      let goalTarget: THREE.Vector3;

      switch (camPreset) {
        case 'front':
          goalPos = new THREE.Vector3(xMid, yMid + 10, 175 + bo.z);
          goalTarget = new THREE.Vector3(xMid, yMid + 4, zMid);
          break;
        case 'left':
          goalPos = new THREE.Vector3(xMid + 195, yMid + 14, zMid + 8);
          goalTarget = new THREE.Vector3(xMid, yMid + 4, zMid);
          break;
        case 'right':
          goalPos = new THREE.Vector3(xMid - 195, yMid + 14, zMid + 8);
          goalTarget = new THREE.Vector3(xMid, yMid + 4, zMid);
          break;
        case 'upper-occlusal':
          // Look straight upward into maxillary occlusal surfaces
          goalPos = new THREE.Vector3(xMid, yMid - 105, zMid + 22);
          goalTarget = new THREE.Vector3(xMid, yMid + 2, zMid);
          break;
        case 'lower-occlusal':
          // Look straight downward onto mandibular occlusal surfaces
          goalPos = new THREE.Vector3(xMid, yMid + 105, zMid + 22);
          goalTarget = new THREE.Vector3(xMid, yMid - 2, zMid);
          break;
        default:
          goalPos = new THREE.Vector3(145, 118 + bo.y * 0.4, 182 + bo.z * 0.4);
          goalTarget = new THREE.Vector3(xMid, 44 + bo.y * 0.6, -14 + bo.z * 0.6);
          break;
      }

      if (eng.activeCamera instanceof THREE.OrthographicCamera) {
        const goalDist = Math.max(eng.controls.minDistance, goalPos.distanceTo(goalTarget));
        const dir = goalPos.clone().sub(goalTarget).normalize();
        eng.cameraGoalTarget = goalTarget;
        eng.cameraGoalPos = goalTarget.clone().addScaledVector(dir, ORTHO_EYE_DIST);
        eng.cameraGoalOrthoZoom = THREE.MathUtils.clamp(
          ORTHO_BASE_HALF_H / (goalDist * PERSP_HALF_TAN),
          eng.controls.minZoom,
          eng.controls.maxZoom
        );
      } else {
        eng.cameraGoalPos = goalPos;
        eng.cameraGoalTarget = goalTarget;
        eng.cameraGoalOrthoZoom = null;
      }
      eng.requestRender();
    },
    focusWorldPoint: (pt: Vec3) => {
      const eng = engineRef.current;
      if (!eng) return;
      const dirX = pt.x >= 0 ? 1 : -1;
      const goalTarget = new THREE.Vector3(pt.x, pt.y, pt.z);
      const goalPos = new THREE.Vector3(pt.x + dirX * 48, pt.y + 30, pt.z + 58);

      if (eng.activeCamera instanceof THREE.OrthographicCamera) {
        const goalDist = Math.max(eng.controls.minDistance, goalPos.distanceTo(goalTarget));
        const dir = goalPos.clone().sub(goalTarget).normalize();
        eng.cameraGoalTarget = goalTarget;
        eng.cameraGoalPos = goalTarget.clone().addScaledVector(dir, ORTHO_EYE_DIST);
        eng.cameraGoalOrthoZoom = THREE.MathUtils.clamp(
          ORTHO_BASE_HALF_H / (goalDist * PERSP_HALF_TAN),
          eng.controls.minZoom,
          eng.controls.maxZoom
        );
      } else {
        eng.cameraGoalTarget = goalTarget;
        eng.cameraGoalPos = goalPos;
        eng.cameraGoalOrthoZoom = null;
      }
      eng.requestRender();
    },
    replayMountingAnimation: () => {
      engineRef.current?.recomputeAlignment(true);
    },
    exportArticulatorStl: () => {
      const eng = engineRef.current;
      if (!eng || !eng.rig) return;
      const blob = exportObjectToBinaryStl(eng.rig.root, {
        includeHidden: true,
        exclude: [
          eng.upperGumballPivot,
          eng.lowerGumballPivot,
          eng.rig.bonwillGuide,
          ...EXTRA_SCAN_KEYS.map((k) => eng.extraGroups[k]),
        ],
      });
      downloadBlob(blob, preset.stlFilename);
    },
    exportAlignedArchStl: (arch: 'upper' | 'lower') => {
      const eng = engineRef.current;
      if (!eng) return;
      const targetMesh = arch === 'upper' ? eng.upperMesh : eng.lowerMesh;
      const blob = exportObjectToBinaryStl(targetMesh, { includeHidden: true });
      downloadBlob(
        blob,
        arch === 'upper'
          ? `Mounted_Maxilla_${preset.id}.stl`
          : `Mounted_Mandible_${preset.id}.stl`
      );
    },
    computeExtraScan3PointAlignment: (): ExtraScan3PointAlignOutput | null => {
      const eng = engineRef.current;
      if (!eng) return null;
      const ea = propsRef.current.extraAlign;
      const scans = propsRef.current.extraScans;
      if (!ea.sourceKey || !scans[ea.sourceKey].geometry) return null;
      if (
        !ea.sourcePoints[0] ||
        !ea.sourcePoints[1] ||
        !ea.sourcePoints[2] ||
        !ea.targetPoints[0] ||
        !ea.targetPoints[1] ||
        !ea.targetPoints[2]
      ) {
        return null;
      }

      eng.scene.updateMatrixWorld(true);
      const srcMesh = eng.extraMeshes[ea.sourceKey];
      const srcWorld = [0, 1, 2].map((i) => {
        const lp = ea.sourcePoints[i]!;
        const wp = new THREE.Vector3(lp.x, lp.y, lp.z).applyMatrix4(srcMesh.matrixWorld);
        return { x: wp.x, y: wp.y, z: wp.z };
      }) as [Vec3, Vec3, Vec3];
      const tgtWorld = [
        ea.targetPoints[0],
        ea.targetPoints[1],
        ea.targetPoints[2],
      ] as [Vec3, Vec3, Vec3];

      const res = computeRigid3PointAlignment(srcWorld, tgtWorld);
      if (!res) return null;

      const sourceIsLinked = scans[ea.sourceKey].config.linked;
      const movingKeys: ExtraScanKey[] =
        ea.linkedAlign && sourceIsLinked
          ? EXTRA_SCAN_KEYS.filter(
              (k) =>
                scans[k].geometry !== null &&
                (k === ea.sourceKey || scans[k].config.linked)
            )
          : [ea.sourceKey];

      const alignedMatrices: Partial<Record<ExtraScanKey, number[]>> = {};
      for (const k of movingKeys) {
        const grp = eng.extraGroups[k];
        grp.updateMatrixWorld(true);
        const nextGroupWorld = new THREE.Matrix4().multiplyMatrices(
          res.matrix,
          grp.matrixWorld
        );
        alignedMatrices[k] = nextGroupWorld.elements.slice();
        if (k !== ea.sourceKey) {
          eng.deviationMaps[k] = null;
        }
      }

      // Compute post-alignment signed surface deviation colormap for visual verification
      let colormapStats: ExtraAlignColormapStats | null = null;
      const targetMeshes = eng.collectExtraAlignTargetMeshes(ea.targetMode);
      if (targetMeshes.length > 0) {
        srcMesh.updateMatrixWorld(true);
        const postSrcWorld = new THREE.Matrix4().multiplyMatrices(
          res.matrix,
          srcMesh.matrixWorld
        );
        const devRes = computeSurfaceDeviationMap(srcMesh, targetMeshes, {
          overrideSrcWorldMatrix: postSrcWorld,
          maxSearchDistMm: 12,
          toleranceMm: 0.25,
        });
        if (devRes) {
          eng.deviationMaps[ea.sourceKey] = devRes.signedDistances;
          colormapStats = {
            sourceKey: ea.sourceKey,
            rmsMm: devRes.rmsMm,
            meanAbsMm: devRes.meanAbsMm,
            withinTolPct: devRes.withinTolPct,
            overlapPct: devRes.overlapPct,
            maxPosMm: devRes.maxPosMm,
            maxNegMm: devRes.maxNegMm,
          };
        }
      }

      return {
        alignedMatrices,
        rmsErrorMm: res.rmsErrorMm,
        pointErrorsMm: res.pointErrorsMm,
        colormapStats,
      };
    },
    computeExtraScanIcpAlignment: (
      useBrushRoi: boolean,
      liveMode = false
    ): ExtraScanIcpAlignOutput | null => {
      const eng = engineRef.current;
      if (!eng) return null;
      const ea = propsRef.current.extraAlign;
      const scans = propsRef.current.extraScans;
      if (!ea.sourceKey || !scans[ea.sourceKey].geometry) return null;

      const srcMesh = eng.extraMeshes[ea.sourceKey];
      const targetMeshes = eng.collectExtraAlignTargetMeshes(ea.targetMode);
      if (targetMeshes.length === 0) return null;

      const res = runSurfaceIcpRegistration(srcMesh, targetMeshes, {
        brushMask: eng.brushMasks[ea.sourceKey],
        useBrushRoi,
        maxIterations: liveMode ? 24 : 38,
        maxCorrespondenceDistMm: useBrushRoi ? 30 : 24,
        trimRatio: useBrushRoi ? 0.85 : 0.72,
        maxSourceSamples: liveMode ? 1400 : useBrushRoi ? 2000 : 1600,
        maxTargetSamples: liveMode ? 22000 : 28000,
      });
      if (!res) return null;

      const movingKeys = eng.getExtraMovingKeys(ea.sourceKey);
      const alignedMatrices: Partial<Record<ExtraScanKey, number[]>> = {};
      for (const k of movingKeys) {
        const grp = eng.extraGroups[k];
        grp.updateMatrixWorld(true);
        const nextGroupWorld = new THREE.Matrix4().multiplyMatrices(
          res.matrix,
          grp.matrixWorld
        );
        alignedMatrices[k] = nextGroupWorld.elements.slice();
        if (k !== ea.sourceKey) {
          eng.deviationMaps[k] = null;
        }
      }

      // Compute post-ICP signed surface deviation colormap for visual verification
      let colormapStats: ExtraAlignColormapStats | null = null;
      srcMesh.updateMatrixWorld(true);
      const postSrcWorld = new THREE.Matrix4().multiplyMatrices(
        res.matrix,
        srcMesh.matrixWorld
      );
      const devRes = computeSurfaceDeviationMap(srcMesh, targetMeshes, {
        overrideSrcWorldMatrix: postSrcWorld,
        maxSearchDistMm: 12,
        toleranceMm: 0.25,
      });
      if (devRes) {
        eng.deviationMaps[ea.sourceKey] = devRes.signedDistances;
        colormapStats = {
          sourceKey: ea.sourceKey,
          rmsMm: devRes.rmsMm,
          meanAbsMm: devRes.meanAbsMm,
          withinTolPct: devRes.withinTolPct,
          overlapPct: devRes.overlapPct,
          maxPosMm: devRes.maxPosMm,
          maxNegMm: devRes.maxNegMm,
        };
      }

      return {
        alignedMatrices,
        rmsErrorMm: res.rmsErrorMm,
        meanErrorMm: res.meanErrorMm,
        iterations: res.iterations,
        matchedCount: res.matchedCount,
        usedBrushRoi: res.usedBrushRoi,
        colormapStats,
      };
    },
    clearExtraBrushMask: (key: ExtraScanKey) => {
      engineRef.current?.clearExtraBrushMask(key);
    },
    clearExtraDeviationMap: (key?: ExtraScanKey) => {
      engineRef.current?.clearExtraDeviationMap(key);
    },
    captureExtraViewportBuffers: (): ExtraViewportBuffersSnapshot => {
      const eng = engineRef.current;
      const brushMasks: Record<ExtraScanKey, Uint8Array | null> = {
        facial: null,
        ct: null,
        extraUpper: null,
        extraLower: null,
      };
      const deviationMaps: Record<ExtraScanKey, Float32Array | null> = {
        facial: null,
        ct: null,
        extraUpper: null,
        extraLower: null,
      };
      if (eng) {
        for (const k of EXTRA_SCAN_KEYS) {
          brushMasks[k] = eng.brushMasks[k] ? eng.brushMasks[k]!.slice() : null;
          deviationMaps[k] = eng.deviationMaps[k] ? eng.deviationMaps[k]!.slice() : null;
        }
      }
      return { brushMasks, deviationMaps };
    },
    restoreExtraViewportBuffers: (snapshot: ExtraViewportBuffersSnapshot) => {
      const eng = engineRef.current;
      if (!eng) return;
      for (const k of EXTRA_SCAN_KEYS) {
        const geom = propsRef.current.extraScans[k].geometry;
        const vertCount = geom?.getAttribute('position')?.count ?? 0;
        const savedMask = snapshot.brushMasks[k];
        const savedDev = snapshot.deviationMaps[k];
        eng.brushMasks[k] =
          savedMask && vertCount > 0 && savedMask.length === vertCount
            ? savedMask.slice()
            : null;
        eng.deviationMaps[k] =
          savedDev && vertCount > 0 && savedDev.length === vertCount
            ? savedDev.slice()
            : null;
        eng.applyExtraScanVertexColors(k);
      }
      eng.requestRender();
    },
    applyExtraGumballStep: (
      targetKey: ExtraScanKey,
      axis: 'x' | 'y' | 'z',
      kind: 'pos' | 'rotDeg',
      delta: number
    ): Partial<Record<ExtraScanKey, number[]>> | null => {
      const eng = engineRef.current;
      if (!eng || Math.abs(delta) < 1e-6) return null;

      const movingKeys = eng.getExtraMovingKeys(targetKey);
      if (movingKeys.length === 0) return null;

      // Compute current world pivot center for exact rotation around visual center
      eng.syncExtraGumballPivot();
      const pivotPos = eng.extraGumballPivot.position.clone();

      const deltaWorldMat = new THREE.Matrix4();
      if (kind === 'pos') {
        deltaWorldMat.makeTranslation(
          axis === 'x' ? delta : 0,
          axis === 'y' ? delta : 0,
          axis === 'z' ? delta : 0
        );
      } else {
        const axisVec =
          axis === 'x'
            ? new THREE.Vector3(1, 0, 0)
            : axis === 'y'
              ? new THREE.Vector3(0, 1, 0)
              : new THREE.Vector3(0, 0, 1);
        const q = new THREE.Quaternion().setFromAxisAngle(
          axisVec,
          THREE.MathUtils.degToRad(delta)
        );
        deltaWorldMat
          .makeTranslation(pivotPos.x, pivotPos.y, pivotPos.z)
          .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
          .multiply(new THREE.Matrix4().makeTranslation(-pivotPos.x, -pivotPos.y, -pivotPos.z));
      }

      const nextMatrices: Partial<Record<ExtraScanKey, number[]>> = {};
      const scans = propsRef.current.extraScans;
      for (const k of movingKeys) {
        const grp = eng.extraGroups[k];
        grp.updateMatrixWorld(true);
        const pWorld = grp.parent ? grp.parent.matrixWorld.clone() : new THREE.Matrix4();
        const pInv = pWorld.clone().invert();
        const deltaParent = new THREE.Matrix4()
          .copy(pInv)
          .multiply(deltaWorldMat)
          .multiply(pWorld);
        const existingGm = scans[k].config.gumballMatrix;
        const startGm =
          existingGm && existingGm.length === 16
            ? new THREE.Matrix4().fromArray(existingGm)
            : new THREE.Matrix4();
        const nextGm = new THREE.Matrix4().multiplyMatrices(deltaParent, startGm);
        nextMatrices[k] = nextGm.elements.slice();
      }
      return nextMatrices;
    },
    exportSingleStl: (target: ExportItemKey): boolean => {
      const eng = engineRef.current;
      if (!eng || !eng.rig) return false;

      if (target === 'upper') {
        const blob = exportObjectToBinaryStl(eng.upperMesh, { includeHidden: true });
        downloadBlob(blob, `Upper_Arch_${preset.id}.stl`);
        return true;
      }
      if (target === 'lower') {
        const blob = exportObjectToBinaryStl(eng.lowerMesh, { includeHidden: true });
        downloadBlob(blob, `Lower_Arch_${preset.id}.stl`);
        return true;
      }
      if (target === 'articulator') {
        const blob = exportObjectToBinaryStl(eng.rig.root, {
          includeHidden: true,
          exclude: [
            eng.upperGumballPivot,
            eng.lowerGumballPivot,
            eng.rig.bonwillGuide,
            ...EXTRA_SCAN_KEYS.map((k) => eng.extraGroups[k]),
          ],
        });
        downloadBlob(blob, preset.stlFilename);
        return true;
      }
      if (target === 'facial') {
        if (!propsRef.current.extraScans.facial.geometry) return false;
        const blob = exportObjectToBinaryStl(eng.extraMeshes.facial, { includeHidden: true });
        downloadBlob(blob, `Facial_Scan_${preset.id}.stl`);
        return true;
      }
      if (target === 'ct') {
        if (!propsRef.current.extraScans.ct.geometry) return false;
        const blob = exportObjectToBinaryStl(eng.extraMeshes.ct, { includeHidden: true });
        downloadBlob(blob, `CT_Scan_${preset.id}.stl`);
        return true;
      }
      if (target === 'extraUpper') {
        if (!propsRef.current.extraScans.extraUpper.geometry) return false;
        const blob = exportObjectToBinaryStl(eng.extraMeshes.extraUpper, {
          includeHidden: true,
        });
        downloadBlob(blob, `Extra_Upper_Arch_${preset.id}.stl`);
        return true;
      }
      if (target === 'extraLower') {
        if (!propsRef.current.extraScans.extraLower.geometry) return false;
        const blob = exportObjectToBinaryStl(eng.extraMeshes.extraLower, {
          includeHidden: true,
        });
        downloadBlob(blob, `Extra_Lower_Arch_${preset.id}.stl`);
        return true;
      }
      if (target === 'bonwill') {
        eng.rig.bonwillGuide.updateMatrixWorld(true);
        const solid = buildBonwillGuideSolidExportGroup(
          preset,
          eng.rig.bonwillGuide.matrixWorld
        );
        try {
          const blob = exportObjectToBinaryStl(solid.group, { includeHidden: true });
          downloadBlob(blob, `Bonwill_Guide_${preset.id}.stl`);
        } finally {
          solid.dispose();
        }
        return true;
      }
      return false;
    },
    exportAllZip: async (): Promise<number> => {
      const eng = engineRef.current;
      if (!eng || !eng.rig) return 0;

      // Yield a tick so loading UI state renders smoothly before building binary STLs
      await new Promise<void>((resolve) => window.setTimeout(resolve, 16));

      const entries: ZipEntryInput[] = [];

      entries.push({
        name: `Upper_Arch_${preset.id}.stl`,
        data: exportObjectToBinaryStlBytes(eng.upperMesh, { includeHidden: true }),
      });

      entries.push({
        name: `Lower_Arch_${preset.id}.stl`,
        data: exportObjectToBinaryStlBytes(eng.lowerMesh, { includeHidden: true }),
      });

      entries.push({
        name: preset.stlFilename.endsWith('.stl')
          ? preset.stlFilename
          : `${preset.stlFilename}.stl`,
        data: exportObjectToBinaryStlBytes(eng.rig.root, {
          includeHidden: true,
          exclude: [
            eng.upperGumballPivot,
            eng.lowerGumballPivot,
            eng.rig.bonwillGuide,
            ...EXTRA_SCAN_KEYS.map((k) => eng.extraGroups[k]),
          ],
        }),
      });

      const extraFilenames: Record<ExtraScanKey, string> = {
        facial: `Facial_Scan_${preset.id}.stl`,
        ct: `CT_Scan_${preset.id}.stl`,
        extraUpper: `Extra_Upper_Arch_${preset.id}.stl`,
        extraLower: `Extra_Lower_Arch_${preset.id}.stl`,
      };
      for (const k of EXTRA_SCAN_KEYS) {
        if (propsRef.current.extraScans[k].geometry) {
          entries.push({
            name: extraFilenames[k],
            data: exportObjectToBinaryStlBytes(eng.extraMeshes[k], { includeHidden: true }),
          });
        }
      }

      eng.rig.bonwillGuide.updateMatrixWorld(true);
      const solidBonwill = buildBonwillGuideSolidExportGroup(
        preset,
        eng.rig.bonwillGuide.matrixWorld
      );
      try {
        entries.push({
          name: `Bonwill_Guide_${preset.id}.stl`,
          data: exportObjectToBinaryStlBytes(solidBonwill.group, { includeHidden: true }),
        });
      } finally {
        solidBonwill.dispose();
      }

      const zipBlob = createZipBlob(entries);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      downloadBlob(zipBlob, `ArticLab_${preset.id}_All_STLs_${stamp}.zip`);
      return entries.length;
    },
  }));

  return (
    <div className="relative w-full h-full select-none overflow-hidden">
      {/* Isolated WebGL canvas mount container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Projected crisp semantic labels for 3D landmarks, extra-scan 3pt pins & interference hotspots */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {projectedPins.map((pin) =>
          pin.visible ? (
            pin.kind === 'landmark' || pin.kind === 'extra-align' ? (
              <div
                key={pin.id}
                style={{
                  transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -140%)`,
                  borderColor: pin.kind === 'extra-align' ? pin.color : undefined,
                }}
                className="absolute top-0 left-0 px-1.5 py-0.5 rounded bg-[#0e1319]/92 border border-slate-700/80 text-[11px] font-mono-tabular font-semibold tracking-tight whitespace-nowrap shadow-sm"
              >
                <span style={{ color: pin.color }}>{pin.label}</span>
              </div>
            ) : (
              <button
                key={pin.id}
                type="button"
                onClick={() => pin.hotspot && onSelectHotspot(pin.hotspot)}
                style={{
                  transform: `translate3d(${pin.x}px, ${pin.y}px, 0) translate(-50%, -145%)`,
                  opacity: pin.opacity ?? 1,
                }}
                className={`pointer-events-auto absolute top-0 left-0 px-1.5 py-0.5 rounded text-[11px] font-mono-tabular transition-colors whitespace-nowrap shadow-sm cursor-pointer ${
                  pin.contactKind === 'laterotrusion-left'
                    ? 'bg-[#1a093f]/94 border border-violet-400/65 text-violet-100 hover:bg-[#290778]'
                    : pin.contactKind === 'laterotrusion-right'
                      ? 'bg-[#382904]/95 border border-yellow-400/70 text-yellow-100 hover:bg-[#523c06]'
                      : pin.contactKind === 'protrusion'
                        ? 'bg-[#08331a]/95 border border-emerald-500/65 text-emerald-100 hover:bg-[#0b5d2a]'
                        : 'bg-[#140d10]/92 border border-red-500/60 text-red-200 hover:bg-red-950/95'
                }`}
                title={pick('클릭하여 간섭 부위 확대', 'Click to focus interference spot')}
              >
                <span
                  className="font-semibold"
                  style={{ color: pin.color }}
                >
                  {pin.label}
                </span>
                {pin.sublabel && <span className="ml-1 text-slate-200">{pin.sublabel}</span>}
              </button>
            )
          ) : null
        )}
      </div>

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0e1319]/95 z-30">
          <div className="max-w-sm text-center px-6 py-5 rounded-lg border border-slate-700 bg-[#151c26]">
            <p className="text-sm font-semibold text-slate-100">
              {pick(
                'WebGL 3D 렌더링 컨텍스트가 일시 중단되었습니다',
                'WebGL 3D rendering context was temporarily lost'
              )}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              {pick(
                '브라우저 그래픽 장치를 복구하는 중입니다. 잠시 후 화면이 자동 복원됩니다.',
                'Recovering browser graphics context. The 3D viewport will restore automatically.'
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
});

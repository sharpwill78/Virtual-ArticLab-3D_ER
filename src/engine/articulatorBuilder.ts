import * as THREE from 'three';
import { DEFAULT_BONWILL_OFFSET, type ArticulatorPresetConfig } from '../types/dental';

export interface ArticulatorRig {
  root: THREE.Group;
  lowerMember: THREE.Group;
  upperPivot: THREE.Group; // Positioned at condylar hinge axis [0, condyleHeightY, condyleZ]
  upperMember: THREE.Group; // Child of upperPivot, offset back by [-0, -condyleHeightY, -condyleZ]
  bonwillGuide: THREE.Group;
  frameMaterials: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

/**
 * Helper to create a beveled rounded-horseshoe baseplate for an articulator member.
 */
function createHorseshoePlateGeometry(
  width: number,
  depth: number,
  thickness: number,
  bevelSize = 1.6
): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  // Rear-left corner -> Rear-right -> Front taper -> Rounded nose
  shape.moveTo(-hw, -depth * 0.58);
  shape.lineTo(hw, -depth * 0.58);
  shape.quadraticCurveTo(hw + 4, -depth * 0.35, hw * 0.72, depth * 0.25);
  shape.quadraticCurveTo(hw * 0.42, depth * 0.52, 0, depth * 0.56);
  shape.quadraticCurveTo(-hw * 0.42, depth * 0.52, -hw * 0.72, depth * 0.25);
  shape.quadraticCurveTo(-hw - 4, -depth * 0.35, -hw, -depth * 0.58);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 20,
  });
  // Rotate so extrusion goes along +Y and shape lies on XZ plane
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a high-precision, multi-part (15+ parts) virtual dental articulator rig
 * matching the physical geometry and Bonwill/Balkwill kinematics of the selected preset.
 */
export function buildArticulatorRig(
  preset: ArticulatorPresetConfig,
  customStlGeometry?: THREE.BufferGeometry | null,
  rotateZUpToYUp = false
): ArticulatorRig {
  const root = new THREE.Group();
  root.name = `Articulator_${preset.id}`;

  const lowerMember = new THREE.Group();
  lowerMember.name = 'LowerMember';
  root.add(lowerMember);

  // Upper member articulates around the exact intercondylar hinge axis
  const upperPivot = new THREE.Group();
  upperPivot.name = 'UpperCondylarPivot';
  upperPivot.position.set(0, preset.condyleHeightY, preset.condyleZ);
  root.add(upperPivot);

  const upperMember = new THREE.Group();
  upperMember.name = 'UpperMember';
  upperMember.position.set(0, -preset.condyleHeightY, -preset.condyleZ);
  upperPivot.add(upperMember);

  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  const frameMaterials: THREE.MeshStandardMaterial[] = [];

  const registerMat = (mat: THREE.MeshStandardMaterial) => {
    disposables.push(mat);
    frameMaterials.push(mat);
    return mat;
  };
  const registerGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  // Calibrated PBR material suite (roughness delta >= 0.25 between brushed metal, matte body, and chrome pins)
  const primaryFrameMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: preset.frameColor,
      metalness: preset.style === 'artex' ? 0.38 : 0.78,
      roughness: preset.style === 'artex' ? 0.48 : 0.28,
      transparent: true,
      opacity: 1,
    })
  );

  const machinedAlloyMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: preset.accentColor,
      metalness: 0.88,
      roughness: 0.2,
      transparent: true,
      opacity: 1,
    })
  );

  const condyleAccentMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: preset.condyleColor,
      metalness: 0.72,
      roughness: 0.24,
      transparent: true,
      opacity: 1,
    })
  );

  const darkPolymerMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x161b22,
      metalness: 0.12,
      roughness: 0.76,
      transparent: true,
      opacity: 1,
    })
  );

  const magneticPlateMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      metalness: 0.65,
      roughness: 0.34,
      transparent: true,
      opacity: 1,
    })
  );

  const halfCondyle = preset.intercondylarWidthMm * 0.5;
  const incisalPinZ = preset.incisalRefZ + 33;

  if (customStlGeometry) {
    // Render user-uploaded / preset-replaced articulator STL grounded cleanly at y = 0
    const cloned = registerGeo(customStlGeometry.clone());
    if (rotateZUpToYUp) {
      cloned.rotateX(-Math.PI / 2);
    }
    cloned.computeBoundingBox();
    if (cloned.boundingBox) {
      const center = new THREE.Vector3();
      cloned.boundingBox.getCenter(center);
      // Place bottom of uploaded articulator STL flush at y = 0 and centered around occlusal workspace
      cloned.translate(-center.x, -cloned.boundingBox.min.y, -center.z - 22);
    }
    cloned.computeVertexNormals();
    const customMesh = new THREE.Mesh(cloned, primaryFrameMat);
    customMesh.castShadow = true;
    customMesh.receiveShadow = true;
    lowerMember.add(customMesh);
  } else {
    // ========================
    // 1. LOWER MEMBER ASSEMBLY
    // ========================

    // Lower horseshoe baseplate
    const lowerBaseGeo = registerGeo(createHorseshoePlateGeometry(124, 146, 7.5, 1.5));
    const lowerBase = new THREE.Mesh(lowerBaseGeo, primaryFrameMat);
    lowerBase.position.set(0, 7.5, -16);
    lowerBase.castShadow = true;
    lowerBase.receiveShadow = true;
    lowerMember.add(lowerBase);

    // 3 Rubber bench feet for grounded laboratory silhouette
    const footGeo = registerGeo(new THREE.CylinderGeometry(5.5, 6.8, 3.2, 18));
    const footCoords: [number, number][] = [
      [-48, -82],
      [48, -82],
      [0, 52],
    ];
    for (const [fx, fz] of footCoords) {
      const foot = new THREE.Mesh(footGeo, darkPolymerMat);
      foot.position.set(fx, 1.6, fz);
      foot.receiveShadow = true;
      lowerMember.add(foot);
    }

    // Lower magnetic split-cast mounting plate (sits at y = preset.lowerPlateY)
    const plateGeo = registerGeo(new THREE.CylinderGeometry(31, 33, 5.2, 36));
    const lowerPlate = new THREE.Mesh(plateGeo, magneticPlateMat);
    lowerPlate.position.set(0, preset.lowerPlateY + 2.6, -12);
    lowerPlate.castShadow = true;
    lowerPlate.receiveShadow = true;
    lowerMember.add(lowerPlate);

    // Mounting plate registration notches (3 radial keys)
    const notchGeo = registerGeo(new THREE.BoxGeometry(5, 2.2, 8));
    for (let k = 0; k < 3; k++) {
      const ang = (k * Math.PI * 2) / 3 + Math.PI / 6;
      const notch = new THREE.Mesh(notchGeo, darkPolymerMat);
      notch.position.set(
        Math.cos(ang) * 26,
        preset.lowerPlateY + 5.3,
        -12 + Math.sin(ang) * 26
      );
      notch.rotation.y = -ang;
      lowerMember.add(notch);
    }

    // Anterior Incisal Guide Table (adjustable table where incisal pin rests)
    const tableBaseGeo = registerGeo(new THREE.CylinderGeometry(14, 16, 8, 28));
    const tableBase = new THREE.Mesh(tableBaseGeo, machinedAlloyMat);
    tableBase.position.set(0, 12, incisalPinZ);
    tableBase.castShadow = true;
    lowerMember.add(tableBase);

    const tableDishGeo = registerGeo(new THREE.CylinderGeometry(12.5, 11.5, 4.5, 28));
    const tableDish = new THREE.Mesh(tableDishGeo, darkPolymerMat);
    tableDish.position.set(0, 17.5, incisalPinZ);
    lowerMember.add(tableDish);

    // Posterior Condylar Vertical Columns (Left & Right, styled uniquely per preset!)
    const colTopY = preset.condyleHeightY - 5;
    for (const side of [-1, 1] as const) {
      const cx = side * halfCondyle;

      if (preset.style === 'artex') {
        // Swept arched carbon-black twin columns (signature Artex CR silhouette)
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(cx * 0.94, 8, preset.condyleZ - 6),
          new THREE.Vector3(cx * 1.05, colTopY * 0.45, preset.condyleZ - 12),
          new THREE.Vector3(cx, colTopY, preset.condyleZ),
        ]);
        const colGeo = registerGeo(new THREE.TubeGeometry(curve, 18, 6.2, 12, false));
        const colMesh = new THREE.Mesh(colGeo, primaryFrameMat);
        colMesh.castShadow = true;
        lowerMember.add(colMesh);
      } else if (preset.style === 'stratos') {
        // Tapered rectangular ergonomic columns angled forward
        const colGeo = registerGeo(new THREE.BoxGeometry(11, colTopY - 4, 15));
        const colMesh = new THREE.Mesh(colGeo, primaryFrameMat);
        colMesh.position.set(cx, (colTopY + 8) * 0.5, preset.condyleZ - 2);
        colMesh.rotation.x = 0.08;
        colMesh.castShadow = true;
        lowerMember.add(colMesh);
      } else {
        // Precision machined cylindrical pillars (KaVo PROTARevo & SAM 3)
        const colGeo = registerGeo(
          new THREE.CylinderGeometry(
            preset.style === 'sam' ? 6.4 : 7.0,
            preset.style === 'sam' ? 7.6 : 8.5,
            colTopY - 6,
            24
          )
        );
        const colMesh = new THREE.Mesh(colGeo, primaryFrameMat);
        colMesh.position.set(cx, (colTopY + 8) * 0.5, preset.condyleZ);
        colMesh.castShadow = true;
        lowerMember.add(colMesh);
      }

      // Condylar Sphere (Arcon anatomical condyle ball mounted on lower member!)
      const condyleBallGeo = registerGeo(new THREE.SphereGeometry(5.6, 20, 16));
      const condyleBall = new THREE.Mesh(condyleBallGeo, machinedAlloyMat);
      condyleBall.position.set(cx, preset.condyleHeightY, preset.condyleZ);
      condyleBall.castShadow = true;
      lowerMember.add(condyleBall);

      // Condylar Axis Neck Pin
      const neckGeo = registerGeo(new THREE.CylinderGeometry(3.2, 3.2, 10, 16));
      const neck = new THREE.Mesh(neckGeo, machinedAlloyMat);
      neck.rotation.z = Math.PI / 2;
      neck.position.set(cx - side * 4.5, preset.condyleHeightY, preset.condyleZ);
      lowerMember.add(neck);
    }

    // Posterior Cross-Bar stabilizing lower condylar columns
    const rearBarGeo = registerGeo(
      new THREE.CylinderGeometry(4.6, 4.6, preset.intercondylarWidthMm + 6, 16)
    );
    const rearBar = new THREE.Mesh(rearBarGeo, primaryFrameMat);
    rearBar.rotation.z = Math.PI / 2;
    rearBar.position.set(0, 24, preset.condyleZ - 6);
    rearBar.castShadow = true;
    lowerMember.add(rearBar);

    // ========================
    // 2. UPPER MEMBER ASSEMBLY (Articulated!)
    // ========================

    // Upper Condylar Housing Boxes (enclosing the condyle spheres with SCI/Bennett graduation dials)
    for (const side of [-1, 1] as const) {
      const cx = side * halfCondyle;

      const boxGeo = registerGeo(new THREE.BoxGeometry(16, 18, 22));
      const box = new THREE.Mesh(boxGeo, condyleAccentMat);
      box.position.set(cx + side * 2, preset.condyleHeightY + 4, preset.condyleZ);
      box.castShadow = true;
      upperMember.add(box);

      // Graduated SCI adjustment knob on outer side
      const knobGeo = registerGeo(new THREE.CylinderGeometry(6.8, 6.8, 5, 24));
      const knob = new THREE.Mesh(knobGeo, darkPolymerMat);
      knob.rotation.z = Math.PI / 2;
      knob.position.set(cx + side * 12.2, preset.condyleHeightY + 4, preset.condyleZ);
      upperMember.add(knob);

      // Centric Latch Pin
      const latchGeo = registerGeo(new THREE.CylinderGeometry(2.6, 2.6, 11, 14));
      const latch = new THREE.Mesh(latchGeo, machinedAlloyMat);
      latch.position.set(cx + side * 2, preset.condyleHeightY + 16, preset.condyleZ - 3);
      upperMember.add(latch);
    }

    // Upper Intercondylar Axle Shaft
    const upperAxleGeo = registerGeo(
      new THREE.CylinderGeometry(4.8, 4.8, preset.intercondylarWidthMm + 4, 20)
    );
    const upperAxle = new THREE.Mesh(upperAxleGeo, machinedAlloyMat);
    upperAxle.rotation.z = Math.PI / 2;
    upperAxle.position.set(0, preset.condyleHeightY + 12, preset.condyleZ);
    upperAxle.castShadow = true;
    upperMember.add(upperAxle);

    // Sculpted Upper Bow Frame (connecting condylar housings forward to the upper mounting plate & incisal pin)
    const upperFrameY = preset.upperPlateY + 10;
    const upperBowGeo = registerGeo(createHorseshoePlateGeometry(118, 144, 6.8, 1.4));
    const upperBow = new THREE.Mesh(upperBowGeo, primaryFrameMat);
    upperBow.position.set(0, upperFrameY, -16);
    upperBow.castShadow = true;
    upperBow.receiveShadow = true;
    upperMember.add(upperBow);

    // Twin Upper Side Struts linking condyle boxes up to upper bow
    for (const side of [-1, 1] as const) {
      const strutCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * halfCondyle, preset.condyleHeightY + 8, preset.condyleZ),
        new THREE.Vector3(side * (halfCondyle - 4), upperFrameY - 4, preset.condyleZ + 12),
        new THREE.Vector3(side * (halfCondyle - 10), upperFrameY - 3, preset.condyleZ + 32),
      ]);
      const strutGeo = registerGeo(new THREE.TubeGeometry(strutCurve, 14, 5.0, 12, false));
      const strut = new THREE.Mesh(strutGeo, primaryFrameMat);
      strut.castShadow = true;
      upperMember.add(strut);
    }

    // Upper Magnetic Mounting Plate (sits at y = preset.upperPlateY)
    const upperPlate = new THREE.Mesh(plateGeo, magneticPlateMat);
    upperPlate.position.set(0, preset.upperPlateY + 2.6, -12);
    upperPlate.castShadow = true;
    upperPlate.receiveShadow = true;
    upperMember.add(upperPlate);

    // Upper Mounting Screw Knob on top of Upper Bow
    const screwKnobGeo = registerGeo(new THREE.CylinderGeometry(8.5, 9.5, 9, 24));
    const screwKnob = new THREE.Mesh(screwKnobGeo, darkPolymerMat);
    screwKnob.position.set(0, upperFrameY + 6.5, -12);
    upperMember.add(screwKnob);

    // Calibrated Anterior Incisal Guide Pin (vertical stainless rod passing through anterior nose of upper bow)
    const pinHeight = upperFrameY + 16 - 19;
    const incisalPinGeo = registerGeo(new THREE.CylinderGeometry(2.6, 2.2, pinHeight, 18));
    const incisalPin = new THREE.Mesh(incisalPinGeo, machinedAlloyMat);
    incisalPin.position.set(0, 19 + pinHeight * 0.5, incisalPinZ);
    incisalPin.castShadow = true;
    upperMember.add(incisalPin);

    // Rounded Incisal Pin Tip resting on Incisal Table
    const pinTipGeo = registerGeo(new THREE.SphereGeometry(2.4, 14, 12));
    const pinTip = new THREE.Mesh(pinTipGeo, machinedAlloyMat);
    pinTip.position.set(0, 19.5, incisalPinZ);
    upperMember.add(pinTip);

    // Incisal Pin Clamp Collar & Lock Thumb Screw
    const clampGeo = registerGeo(new THREE.CylinderGeometry(6.2, 6.2, 11, 20));
    const clamp = new THREE.Mesh(clampGeo, condyleAccentMat);
    clamp.position.set(0, upperFrameY, incisalPinZ);
    upperMember.add(clamp);

    const thumbScrewGeo = registerGeo(new THREE.CylinderGeometry(4.2, 4.2, 9, 18));
    const thumbScrew = new THREE.Mesh(thumbScrewGeo, darkPolymerMat);
    thumbScrew.rotation.x = Math.PI / 2;
    thumbScrew.position.set(0, upperFrameY, incisalPinZ + 8);
    upperMember.add(thumbScrew);

    // Horizontal Incisal Reference Pointer Pin (points posteriorly directly at the Bonwill incisal reference point!)
    const pointerLen = incisalPinZ - preset.incisalRefZ - 2;
    const pointerGeo = registerGeo(new THREE.CylinderGeometry(1.1, 0.4, pointerLen, 12));
    const pointer = new THREE.Mesh(pointerGeo, condyleAccentMat);
    pointer.rotation.x = Math.PI / 2;
    pointer.position.set(0, preset.occlusalPlaneY, preset.incisalRefZ + pointerLen * 0.5 + 1);
    upperMember.add(pointer);
  }

  // ========================
  // 3. BONWILL TRIANGLE & OCCLUSAL PLANE REFERENCE GUIDE
  // ========================
  const bonwillGuide = new THREE.Group();
  bonwillGuide.name = 'BonwillOcclusalGuide';

  const leftCondyle = new THREE.Vector3(halfCondyle, preset.condyleHeightY, preset.condyleZ);
  const rightCondyle = new THREE.Vector3(-halfCondyle, preset.condyleHeightY, preset.condyleZ);
  const incisalRef = new THREE.Vector3(0, preset.occlusalPlaneY, preset.incisalRefZ);

  const triPoints = [leftCondyle, rightCondyle, incisalRef, leftCondyle];
  const triGeo = registerGeo(new THREE.BufferGeometry().setFromPoints(triPoints));
  const triMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(triMat);
  bonwillGuide.add(new THREE.Line(triGeo, triMat));

  // Translucent Occlusal Plane Reference Grid at y = preset.occlusalPlaneY
  const occPlaneGeo = registerGeo(new THREE.PlaneGeometry(82, 74));
  occPlaneGeo.rotateX(-Math.PI / 2);
  const occPlaneMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.push(occPlaneMat);
  const occPlane = new THREE.Mesh(occPlaneGeo, occPlaneMat);
  occPlane.position.set(0, preset.occlusalPlaneY, -14);
  bonwillGuide.add(occPlane);

  // Occlusal Plane hairline border + sagittal midline
  const borderPts = [
    new THREE.Vector3(-41, preset.occlusalPlaneY, -51),
    new THREE.Vector3(41, preset.occlusalPlaneY, -51),
    new THREE.Vector3(41, preset.occlusalPlaneY, 23),
    new THREE.Vector3(-41, preset.occlusalPlaneY, 23),
    new THREE.Vector3(-41, preset.occlusalPlaneY, -51),
  ];
  const borderGeo = registerGeo(new THREE.BufferGeometry().setFromPoints(borderPts));
  const borderMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.36,
  });
  disposables.push(borderMat);
  bonwillGuide.add(new THREE.Line(borderGeo, borderMat));

  const midlineGeo = registerGeo(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, preset.occlusalPlaneY, -55),
      new THREE.Vector3(0, preset.occlusalPlaneY, 26),
    ])
  );
  bonwillGuide.add(new THREE.Line(midlineGeo, borderMat));

  const bonwillOffset = preset.bonwillOffset ?? DEFAULT_BONWILL_OFFSET;
  bonwillGuide.position.set(bonwillOffset.x, bonwillOffset.y, bonwillOffset.z);
  root.add(bonwillGuide);

  return {
    root,
    lowerMember,
    upperPivot,
    upperMember,
    bonwillGuide,
    frameMaterials,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Builds a solid, CAD-ready 3D mesh representation of the Bonwill Triangle & Occlusal Plane Guide
 * (struts, condyle/incisal reference spheres, occlusal plane slab, border frame, and sagittal midline)
 * transformed into the exact live world coordinate matrix for clean binary STL export.
 */
export function buildBonwillGuideSolidExportGroup(
  preset: ArticulatorPresetConfig,
  bonwillWorldMatrix: THREE.Matrix4
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'BonwillGuideSolidExport';
  group.matrixAutoUpdate = false;
  group.matrix.copy(bonwillWorldMatrix);
  group.matrixWorld.copy(bonwillWorldMatrix);

  const geos: THREE.BufferGeometry[] = [];
  const mat = new THREE.MeshBasicMaterial();

  const addRod = (a: THREE.Vector3, b: THREE.Vector3, radius: number) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-3) return;
    const cyl = new THREE.CylinderGeometry(radius, radius, len, 12);
    geos.push(cyl);
    const mesh = new THREE.Mesh(cyl, mat);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(mesh);
  };

  const halfCondyle = preset.intercondylarWidthMm * 0.5;
  const leftCondyle = new THREE.Vector3(halfCondyle, preset.condyleHeightY, preset.condyleZ);
  const rightCondyle = new THREE.Vector3(-halfCondyle, preset.condyleHeightY, preset.condyleZ);
  const incisalRef = new THREE.Vector3(0, preset.occlusalPlaneY, preset.incisalRefZ);

  // Bonwill triangle struts
  addRod(leftCondyle, rightCondyle, 0.7);
  addRod(rightCondyle, incisalRef, 0.7);
  addRod(incisalRef, leftCondyle, 0.7);

  // Vertex reference spheres at Left Condyle, Right Condyle, and Incisal Point
  const nodeGeo = new THREE.SphereGeometry(1.5, 14, 12);
  geos.push(nodeGeo);
  for (const pt of [leftCondyle, rightCondyle, incisalRef]) {
    const sphere = new THREE.Mesh(nodeGeo, mat);
    sphere.position.copy(pt);
    group.add(sphere);
  }

  // Thin occlusal plane reference plate (82 x 0.35 x 74 mm)
  const plateGeo = new THREE.BoxGeometry(82, 0.35, 74);
  geos.push(plateGeo);
  const plate = new THREE.Mesh(plateGeo, mat);
  plate.position.set(0, preset.occlusalPlaneY, -14);
  group.add(plate);

  // Occlusal plane perimeter frame rails
  const p0 = new THREE.Vector3(-41, preset.occlusalPlaneY, -51);
  const p1 = new THREE.Vector3(41, preset.occlusalPlaneY, -51);
  const p2 = new THREE.Vector3(41, preset.occlusalPlaneY, 23);
  const p3 = new THREE.Vector3(-41, preset.occlusalPlaneY, 23);
  addRod(p0, p1, 0.45);
  addRod(p1, p2, 0.45);
  addRod(p2, p3, 0.45);
  addRod(p3, p0, 0.45);

  // Sagittal midline bar
  addRod(
    new THREE.Vector3(0, preset.occlusalPlaneY, -55),
    new THREE.Vector3(0, preset.occlusalPlaneY, 26),
    0.45
  );

  group.updateMatrixWorld(true);

  return {
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mat.dispose();
    },
  };
}

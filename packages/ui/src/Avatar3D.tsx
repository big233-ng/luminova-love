'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AnimationType, Character, EmoteType } from '@luminova/types';

export interface Avatar3DProps {
  character: Character | null;
  animation?: AnimationType;
  emote?: EmoteType;
  intensity?: number;
  size?: number;
  label?: string;
  online?: boolean;
  /** Drive the avatar live from the webcam (MediaPipe blendshapes). */
  liveFace?: boolean;
  onLiveFaceError?: (message: string) => void;
  /** Incoming live weights (e.g. partner's face streamed over the socket). */
  liveWeights?: LiveWeights | null;
  /** Outgoing live weights from the local webcam, throttled by the tracker. */
  onLiveWeights?: (weights: LiveWeights) => void;
}

export interface LiveWeights {
  active: boolean;
  jaw: number;
  smile: number;
  blink: number;
  brow: number;
  rotX: number;
  rotY: number;
}

function shade(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (num & 255) + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function animToEmote(animation: AnimationType): EmoteType | null {
  switch (animation) {
    case 'heart_pop': case 'heart_bloom': case 'heartbeat_pulse': return 'love';
    case 'giggle_bounce': case 'laugh_shake': case 'jump': case 'beat_bounce': return 'laugh';
    case 'shy_blush': case 'shy_peek': case 'hesitate_peek': return 'blush';
    case 'sleep_curl': return 'sleep';
    case 'spin': case 'grow_pop': case 'tap_spark': return 'celebrate';
    case 'wave_goodbye': return 'wave';
    case 'dance': return 'dance';
    case 'cuddle_snug': case 'cuddle_nuzzle': return 'hug';
    default: return null;
  }
}

interface Rig {
  root: THREE.Group;
  headGroup: THREE.Group;
  eyeL: THREE.Group;
  eyeR: THREE.Group;
  irisL: THREE.Mesh;
  irisR: THREE.Mesh;
  irisMatL: THREE.MeshStandardMaterial;
  irisMatR: THREE.MeshStandardMaterial;
  browL: THREE.Mesh;
  browR: THREE.Mesh;
  mouthSmile: THREE.Mesh;
  mouthO: THREE.Mesh;
  mouthCavity: THREE.Mesh;
  mouthTeeth: THREE.Mesh;
  mouthTongue: THREE.Mesh;
  armL: THREE.Group;
  armR: THREE.Group;
  torso: THREE.Mesh;
  cheekMatL: THREE.MeshStandardMaterial;
  cheekMatR: THREE.MeshStandardMaterial;
  hearts: THREE.Sprite[];
  sparkles: THREE.Sprite[];
  tears: THREE.Sprite[];
  steam: THREE.Sprite[];
  notes: THREE.Sprite[];
  headY: number;
  headR: number;
  baseScale: number;
}

function shadowTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    grad.addColorStop(0, 'rgba(0,0,0,0.5)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(canvas);
}

function heartTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = '96px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('❤️', 64, 70);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/** Four-point star with a soft glow — used for sparkle bursts. */
function sparkleTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const glow = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.35, 'rgba(255,214,238,0.55)');
    glow.addColorStop(1, 'rgba(255,150,205,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const radius = i % 2 === 0 ? 56 : 12;
      const x = 64 + Math.cos(angle) * radius;
      const y = 64 + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

/** Teardrop with a highlight, for cry / pout. */
function tearTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 8, 0, 120);
    grad.addColorStop(0, '#EAF7FF');
    grad.addColorStop(0.55, '#9BD8FF');
    grad.addColorStop(1, '#5BB0E8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(64, 8);
    ctx.bezierCurveTo(104, 58, 108, 98, 64, 120);
    ctx.bezierCurveTo(20, 98, 24, 58, 64, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(50, 74, 9, 16, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

/** Soft round puff for frustrated/steamy pouts. */
function steamTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.4)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

/** Music note for cheer / dance. */
function noteTexture(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = 'bold 92px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFD7EC';
    ctx.shadowColor = 'rgba(255,110,190,0.9)';
    ctx.shadowBlur = 14;
    ctx.fillText('♪', 64, 68);
  }
  return new THREE.CanvasTexture(canvas);
}

function buildRig(character: Character): Rig {
  const skin = character.skinTone ?? '#FFD9BE';
  const skinDark = shade(skin, -18);
  const hairColor = character.hairColor ?? '#5B3148';
  const outfitColor = character.outfitColor ?? '#5A2A4A';
  const shoeColor = character.shoeColor ?? '#2A1622';
  const eyeColor = character.eyeColor ?? '#6A3B4C';
  const accent = character.accent ?? '#FF4D67';
  const bodyShape = character.bodyShape ?? 'chibi';
  const headR = bodyShape === 'classic' ? 0.5 : bodyShape === 'tall' ? 0.44 : 0.56;
  const headY = bodyShape === 'classic' ? 1.68 : bodyShape === 'tall' ? 1.74 : 1.62;
  const widthScale = bodyShape === 'tall' ? 0.9 : bodyShape === 'classic' ? 1.0 : 1.06;
  const hairStyle = character.hairStyle === 'wave' ? 'long-wave' : character.hairStyle ?? 'long-wave';
  const outfit = character.outfit ?? 'cozy-hoodie';

  const mat = (color: string, roughness = 0.6, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, ...extra });
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skin, roughness: 0.62, metalness: 0, sheen: 0.55,
    sheenColor: new THREE.Color('#FFD9C0'), sheenRoughness: 0.65, clearcoat: 0,
  });
  const skinDarkMat = mat(skinDark, 0.62);
  const earMat = new THREE.MeshPhysicalMaterial({
    color: skin, roughness: 0.6, sheen: 0.5, sheenColor: new THREE.Color('#FFC9B0'),
    emissive: new THREE.Color(shade(skin, -6)), emissiveIntensity: 0.16,
  });
  const hairMat = mat(hairColor, 0.82);
  const outfitMat = mat(outfitColor, 0.78);
  const pantsMat = mat(outfit === 'dress' ? skin : shade(outfitColor, -36), 0.75);
  const shoeMat = mat(shoeColor, 0.42);

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const groundShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  groundShadow.rotation.x = -Math.PI / 2;
  groundShadow.position.y = 0.015;
  root.add(groundShadow);

  for (const side of [-1, 1]) {
    // Rounded capsule legs, chibi proportions.
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.34, 6, 12), pantsMat);
    leg.position.set(side * 0.14 * widthScale, 0.26, 0);
    body.add(leg);
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 12), shoeMat);
    shoe.scale.set(1, 0.5, 1.8);
    shoe.position.set(side * 0.14 * widthScale, 0.1, 0.06);
    body.add(shoe);
  }

  // Rounded torso: broad shoulders, soft waist, chest (lathe profile).
  const torsoProfile: Array<[number, number]> = [
    [0.3, 0.45], [0.34, 0.58], [0.33, 0.78], [0.27, 0.95], [0.25, 1.02], [0.17, 1.08],
  ];
  const torso = new THREE.Mesh(
    new THREE.LatheGeometry(torsoProfile.map(([r, y]) => new THREE.Vector2(r * widthScale, y)), 28),
    outfitMat,
  );
  body.add(torso);
  if (outfit === 'dress') {
    const skirtGeo = new THREE.LatheGeometry([
      [0.28, 0.5], [0.4, 0.72], [0.46, 0.98],
    ].map(([r, y]) => new THREE.Vector2(r, y)), 24);
    const skirt = new THREE.Mesh(skirtGeo, outfitMat);
    body.add(skirt);
  } else {
    if (outfit === 'boss-suit' || outfit === 'shirt' || character.accessory === 'tie') {
      const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.3, 0.03), mat('#FFF8FB', 0.7));
      shirt.position.set(0, 0.95, 0.25);
      shirt.rotation.x = -0.12;
      body.add(shirt);
    }
    if (outfit === 'boss-suit' || character.accessory === 'tie') {
      const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.012, 0.24, 10), mat('#FF4D67', 0.5));
      tie.position.set(0, 0.92, 0.28);
      tie.scale.z = 0.45;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), mat('#FF4D67', 0.5));
      knot.position.set(0, 1.06, 0.27);
      body.add(tie, knot);
    }
  }
  // Neck: soft column joining torso and head.
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * widthScale, 0.13 * widthScale, 0.45, 14), skinMat);
  neck.position.set(0, 1.28, 0);
  body.add(neck);

  const makeArm = (side: 1 | -1) => {
    const group = new THREE.Group();
    // Shoulder sits on top of the torso.
    group.position.set(side * 0.3 * widthScale, 1.02, 0);
    const sleeveMat = outfit === 'dress' ? skinMat : outfitMat;
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), sleeveMat);
    shoulderCap.position.y = 0;
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.2, 6, 12), sleeveMat);
    upper.position.y = -0.16;
    const elbow = new THREE.Group();
    elbow.position.y = -0.3;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.16, 6, 12), outfit === 'dress' ? skinMat : sleeveMat);
    forearm.position.y = -0.12;
    const hand = new THREE.Group();
    hand.position.y = -0.3;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), skinMat);
    palm.scale.set(1, 0.9, 1);
    hand.add(palm);
    for (let f = -1; f <= 1; f++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.03, 4, 8), skinMat);
      finger.position.set(f * 0.032, -0.05, 0.012);
      finger.rotation.x = 0.5;
      finger.rotation.z = f * 0.18;
      hand.add(finger);
    }
    elbow.add(forearm, hand);
    group.add(shoulderCap, upper, elbow);
    group.rotation.z = side * 0.15;
    body.add(group);
    return group;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const headGroup = new THREE.Group();
  // Chin sits just above the neck so the neck reads between torso and head.
  headGroup.position.set(0, 1.36, 0);
  body.add(headGroup);
  const hy = headR * 0.85;

  // Pear-shaped cranium: wide chubby cheeks low, narrower dome, soft chin.
  const profile: Array<[number, number]> = [
    [0.03, -0.92], [0.42, -0.8], [0.68, -0.52], [0.86, -0.18], [0.9, 0.08],
    [0.82, 0.34], [0.62, 0.58], [0.34, 0.76], [0.03, 0.84],
  ];
  const headGeo = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r * headR), y * headR)),
    40,
  );
  const head = new THREE.Mesh(headGeo, skinMat);
  head.scale.set(1, 1, 0.94);
  head.position.y = hy;
  headGroup.add(head);

  // Chin dimple
  const dimple = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.07, 12, 8), mat(shade(skin, -26), 0.7, { transparent: true, opacity: 0.4 }));
  dimple.scale.set(1, 0.5, 0.4);
  dimple.position.set(0, hy - headR * 0.8, headR * 0.52);
  headGroup.add(dimple);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.2, 14, 10), earMat);
    ear.position.set(side * headR * 0.9, hy - headR * 0.05, 0);
    ear.scale.set(0.5, 1, 0.75);
    headGroup.add(ear);
  }

  // Soft embedded blush (subsurface fake: translucent, slightly proud of the surface)
  const cheekMatL = new THREE.MeshPhysicalMaterial({ color: '#FF9EB0', roughness: 0.8, transparent: true, opacity: 0.34, sheen: 0.6, sheenColor: new THREE.Color('#FFB3C2') });
  const cheekMatR = cheekMatL.clone();
  for (const [side, cheekMat] of [[-1, cheekMatL], [1, cheekMatR]] as const) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.26, 20, 14), cheekMat);
    cheek.scale.set(1, 0.72, 0.42);
    cheek.position.set(side * headR * 0.5, hy - headR * 0.21, headR * 0.68);
    headGroup.add(cheek);
  }

  // Oversized glossy eyes with lids + lashes (~31% of face width each)
  const makeEye = (side: 1 | -1) => {
    const group = new THREE.Group();
    group.position.set(side * headR * 0.37, hy + headR * 0.11, headR * 0.82);
    // Flattened eyeball so the iris can sit proud of it like a printed lens.
    const white = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.28, 26, 18), mat('#FFF9FC', 0.14));
    white.scale.set(1, 1.18, 0.5);
    const irisMat = new THREE.MeshPhysicalMaterial({ color: eyeColor, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.18 });
    const iris = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.17, 22, 16), irisMat);
    iris.scale.set(1, 1, 0.5);
    iris.position.z = headR * 0.13;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.08, 16, 12), mat('#1d0f18', 0.15));
    pupil.scale.set(1, 1, 0.3);
    pupil.position.z = headR * 0.165;
    // Big primary catchlight plus two smaller glints = the classic "doll eye" shine.
    const glint = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.05, 12, 10), mat('#FFFFFF', 0.1, { emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: 1.1 }));
    glint.scale.set(1, 1.15, 0.25);
    glint.position.set(-headR * 0.055, headR * 0.07, headR * 0.192);
    const glint2 = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.025, 10, 8), mat('#FFFFFF', 0.1, { emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: 0.8 }));
    glint2.scale.set(1, 1, 0.25);
    glint2.position.set(headR * 0.052, -headR * 0.05, headR * 0.188);
    const glint3 = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.014, 8, 6), mat('#FFFFFF', 0.1, { emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: 0.55 }));
    glint3.scale.set(1, 1, 0.25);
    glint3.position.set(headR * 0.032, headR * 0.105, headR * 0.186);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.29, 22, 14, 0, Math.PI * 2, 0, 1.18), skinMat);
    lid.scale.set(1, 1.18, 0.54);
    lid.position.set(0, headR * 0.02, headR * 0.012);
    lid.rotation.x = -0.5;
    const lash = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.24, headR * 0.019, 8, 22, Math.PI * 0.92), mat('#33202E', 0.45));
    lash.scale.set(1, 1.18, 0.55);
    lash.position.z = headR * 0.03;
    lash.rotation.z = Math.PI * 0.55;
    group.add(white, iris, pupil, glint, glint2, glint3, lid, lash);
    headGroup.add(group);
    return { group, iris, irisMat, lid };
  };
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);

  const browMat = mat(shade(hairColor, -14), 0.55);
  const makeBrow = (side: 1 | -1) => {
    // Soft vertical brow arcs sitting just above each eye.
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.03, headR * 0.2, 4, 10), browMat);
    brow.rotation.z = 0;
    brow.position.set(side * headR * 0.37, hy + headR * 0.5, headR * 0.82);
    headGroup.add(brow);
    return brow;
  };
  const browL = makeBrow(-1);
  const browR = makeBrow(1);

  // Button nose with nostrils
  const nose = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.11, 16, 12), skinMat);
  nose.scale.set(0.95, 0.8, 0.7);
  nose.position.set(0, hy - headR * 0.1, headR * 0.94);
  headGroup.add(nose);
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.022, 8, 6), mat(shade(skin, -42), 0.7));
    nostril.position.set(side * headR * 0.045, hy - headR * 0.17, headR * 1.0);
    headGroup.add(nostril);
  }

  // Volumetric mouth: cavity + teeth + tongue + smile arc + O ring
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, hy - headR * 0.34, headR * 0.88);
  headGroup.add(mouthGroup);
  const mouthCavity = new THREE.Mesh(new THREE.CircleGeometry(headR * 0.16, 24), mat('#5E1F2E', 0.7));
  mouthCavity.scale.set(1, 1.15, 1);
  mouthGroup.add(mouthCavity);
  const mouthTeeth = new THREE.Mesh(new THREE.BoxGeometry(headR * 0.2, headR * 0.07, 0.01), mat('#FFFFFF', 0.35));
  mouthTeeth.position.set(0, headR * 0.1, 0.012);
  mouthGroup.add(mouthTeeth);
  const mouthTongue = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.1, 16, 10), mat('#E56B8A', 0.45));
  mouthTongue.scale.set(1.15, 0.5, 0.4);
  mouthTongue.position.set(0, -headR * 0.08, 0.014);
  mouthGroup.add(mouthTongue);
  const mouthSmile = new THREE.Mesh(
    new THREE.TorusGeometry(headR * 0.17, headR * 0.032, 10, 24, Math.PI),
    mat('#9B3550', 0.45),
  );
  mouthSmile.position.z = 0.02;
  mouthSmile.rotation.z = Math.PI;
  mouthSmile.rotation.x = -0.15;
  mouthGroup.add(mouthSmile);
  const mouthO = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.085, headR * 0.032, 10, 20), mat('#9B3550', 0.45));
  mouthO.position.z = 0.02;
  mouthO.visible = false;
  mouthGroup.add(mouthO);
  mouthCavity.visible = false;
  mouthTeeth.visible = false;
  mouthTongue.visible = false;

  // Hair: soft dome + groomed bangs + side locks (no hard cap rim, no blob fringe).
  const hairGroup = new THREE.Group();
  headGroup.add(hairGroup);
  const cap = (thetaLength: number, tilt = -0.35, yOff = 0.04) => {
    const capMesh = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 1.05, 36, 22, 0, Math.PI * 2, 0, thetaLength),
      hairMat,
    );
    capMesh.position.y = hy + yOff;
    capMesh.rotation.x = tilt;
    capMesh.scale.set(1, 0.98, 0.98);
    hairGroup.add(capMesh);
    return capMesh;
  };
  switch (hairStyle) {
    case 'bun': {
      cap(1.5);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.3, 18, 14), hairMat);
      bun.position.set(0, hy + headR * 1.0, -headR * 0.2);
      hairGroup.add(bun);
      break;
    }
    case 'ponytail': {
      cap(1.55);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.13, headR * 0.65, 6, 12), hairMat);
      tail.position.set(0, hy + headR * 0.3, -headR * 0.95);
      tail.rotation.x = 0.5;
      hairGroup.add(tail);
      break;
    }
    case 'braids': {
      cap(1.6);
      for (const side of [-1, 1]) {
        const braid = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.11, headR * 0.6, 6, 12), hairMat);
        braid.position.set(side * headR * 0.8, hy - headR * 0.1, headR * 0.25);
        braid.rotation.z = side * -0.14;
        hairGroup.add(braid);
      }
      break;
    }
    case 'curly': {
      cap(1.7, -0.2, 0.06);
      for (let i = 0; i < 9; i++) {
        const angle = (i / 9) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(headR * (0.2 + (i % 3) * 0.03), 14, 10), hairMat);
        puff.position.set(Math.cos(angle) * headR * 0.72, hy + headR * (0.62 + (i % 2) * 0.22), Math.sin(angle) * headR * 0.72 - headR * 0.1);
        hairGroup.add(puff);
      }
      break;
    }
    case 'bob': {
      const bob = cap(1.9, -0.18, -0.02);
      bob.scale.set(1.04, 1.12, 1.04);
      break;
    }
    case 'pixie': case 'short': case 'side-part': {
      const m = cap(hairStyle === 'side-part' ? 1.4 : 1.3, -0.42, 0.04);
      if (hairStyle === 'side-part') m.rotation.z = 0.16;
      break;
    }
    default: {
      cap(1.7, -0.25, 0.02);
    }
  }
  // Bangs: soft fringe across the forehead.
  for (let i = -2; i <= 2; i++) {
    const x = i * headR * 0.26;
    const bang = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.3, 16, 12), hairMat);
    bang.scale.set(1, 0.72, 0.45);
    bang.position.set(x, hy + headR * 0.18, headR * 0.78);
    hairGroup.add(bang);
  }
  // Side locks framing the face.
  for (const side of [-1, 1]) {
    const lock = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.13, headR * 0.5, 6, 12), hairMat);
    lock.position.set(side * headR * 0.85, hy - headR * 0.1, headR * 0.3);
    lock.rotation.z = side * -0.12;
    hairGroup.add(lock);
  }
  // (Strand tubes and the scallop ring were replaced by groomed bangs + side locks above.)

  const accessory = character.accessory ?? 'none';
  if (accessory === 'glasses') {
    const frameMat = mat('#2A1A24', 0.35);
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.26, headR * 0.025, 10, 24), frameMat);
      lens.position.set(side * headR * 0.37, hy + headR * 0.1, headR * 1.02);
      headGroup.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(headR * 0.24, headR * 0.03, headR * 0.03), frameMat);
    bridge.position.set(0, hy + headR * 0.13, headR * 1.02);
    headGroup.add(bridge);
  } else if (accessory === 'bow') {
    const bowMat = mat(accent, 0.5);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(headR * 0.14, headR * 0.3, 14), bowMat);
      wing.position.set(headR * 0.72 + side * headR * 0.14, hy + headR * 0.92, headR * 0.35);
      wing.rotation.z = side * Math.PI * 0.55;
      wing.scale.z = 0.45;
      headGroup.add(wing);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.07, 12, 10), mat(shade(accent, -30), 0.5));
    knot.position.set(headR * 0.72, hy + headR * 0.92, headR * 0.35);
    headGroup.add(knot);
  } else if (accessory === 'flower') {
    const center = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.07, 12, 10), mat('#FFC94D', 0.5));
    center.position.set(-headR * 0.68, hy + headR * 0.72, headR * 0.55);
    headGroup.add(center);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.075, 12, 10), mat('#FFE1EC', 0.55));
      petal.scale.set(1, 1, 0.5);
      petal.position.set(-headR * 0.68 + Math.cos(a) * headR * 0.13, hy + headR * 0.72 + Math.sin(a) * headR * 0.13, headR * 0.55);
      headGroup.add(petal);
    }
  } else if (accessory === 'cap') {
    const capMesh = new THREE.Mesh(new THREE.SphereGeometry(headR * 1.12, 28, 14, 0, Math.PI * 2, 0, 1.25), mat(accent, 0.6));
    capMesh.position.y = hy + headR * 0.08;
    capMesh.rotation.x = -0.18;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.62, headR * 0.62, headR * 0.05, 24), mat(shade(accent, -28), 0.6));
    brim.scale.set(1, 1, 0.62);
    brim.position.set(0, hy + headR * 0.62, headR * 0.78);
    headGroup.add(capMesh, brim);
  } else if (accessory === 'headphones') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(headR * 1.08, headR * 0.07, 12, 28, Math.PI), mat('#2C2233', 0.45));
    band.position.y = hy;
    headGroup.add(band);
    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.2, headR * 0.2, headR * 0.12, 18), mat('#2C2233', 0.45));
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * headR * 1.05, hy, 0);
      headGroup.add(cup);
    }
  } else if (accessory === 'pacifier') {
    const paci = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.11, headR * 0.035, 10, 20), mat('#FF8FAB', 0.4));
    paci.position.set(0, hy - headR * 0.3, headR * 1.02);
    const shield = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.055, 12, 10), mat('#FFE1EC', 0.4));
    shield.scale.set(1, 1, 0.5);
    shield.position.set(0, hy - headR * 0.3, headR * 1.06);
    headGroup.add(paci, shield);
  }

  const tex = heartTexture();
  const makePool = (texture: THREE.Texture, count: number, scaleAt: number, z: number) => {
    const pool: THREE.Sprite[] = [];
    for (let i = 0; i < count; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false }));
      sprite.scale.set(scaleAt, scaleAt, 1);
      sprite.position.set(0, headY + 0.5, z);
      sprite.visible = false;
      body.add(sprite);
      pool.push(sprite);
    }
    return pool;
  };
  const hearts = makePool(tex, 6, 0.22, 0.3);
  const sparkles = makePool(sparkleTexture(), 10, 0.16, 0.34);
  const tears = makePool(tearTexture(), 6, 0.11, 0.42);
  const steam = makePool(steamTexture(), 6, 0.16, 0.3);
  const notes = makePool(noteTexture(), 6, 0.15, 0.36);

  root.scale.setScalar(bodyShape === 'tall' ? 1.04 : 1);
  return {
    root, headGroup,
    eyeL: eyeL.group, eyeR: eyeR.group,
    irisL: eyeL.iris, irisR: eyeR.iris,
    irisMatL: eyeL.irisMat, irisMatR: eyeR.irisMat,
    browL, browR, mouthSmile, mouthO, mouthCavity, mouthTeeth, mouthTongue, armL, armR, torso,
    cheekMatL, cheekMatR, hearts, sparkles, tears, steam, notes, headY, headR,
    baseScale: bodyShape === 'tall' ? 1.04 : 1,
  };
}

function disposeGroup(group: THREE.Group) {
  group.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Sprite) {
      node.geometry?.dispose();
      const material = (node as THREE.Mesh).material;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    }
  });
}

export function Avatar3D({
  character,
  animation = 'idle_breathe',
  emote,
  intensity = 1,
  size = 150,
  label,
  online = false,
  liveFace = false,
  onLiveFaceError,
  liveWeights,
  onLiveWeights,
}: Avatar3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<Rig | null>(null);
  const emoteRef = useRef<EmoteType | null>(null);
  const animRef = useRef<AnimationType>(animation);
  const liveRef = useRef<LiveWeights>({ active: false, jaw: 0, smile: 0, blink: 0, brow: 0, rotX: 0, rotY: 0 });
  const incomingLiveRef = useRef<LiveWeights | null>(null);
  const onLiveWeightsRef = useRef(onLiveWeights);
  onLiveWeightsRef.current = onLiveWeights;
  incomingLiveRef.current = liveWeights ? { ...liveWeights, active: true } : null;
  const pointerRef = useRef({ x: 0, y: 0 });
  const intensityRef = useRef(intensity);
  const characterRef = useRef<Character | null>(character ?? null);
  const characterEyeColorRef = useRef<string | undefined>(character?.eyeColor);
  const sceneRef = useRef<((character: Character | null) => void) | null>(null);
  characterRef.current = character ?? null;
  characterEyeColorRef.current = character?.eyeColor;
  emoteRef.current = emote ?? null;
  animRef.current = animation;
  intensityRef.current = intensity;

  const characterKey = JSON.stringify(character ?? {});

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 0.78, 0.1, 50);
    camera.position.set(0, 1.35, 4.6);
    camera.lookAt(0, 1.15, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xfff4ea, 0x2a2538, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.65);
    key.position.set(1.6, 2.6, 2.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffc2dd, 1.7);
    rim.position.set(-1.8, 1.9, -1.6);
    scene.add(rim);
    const fill = new THREE.PointLight(0xffe9f4, 2.2, 9);
    fill.position.set(-1.2, 0.8, 2.2);
    scene.add(fill);

    const buildFor = (next: Character | null) => {
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        disposeGroup(rigRef.current.root);
      }
      const fallback: Character = { id: 'p', userId: 'p', name: 'Partner', skinTone: '#FFD9BE', hairStyle: 'long-wave', outfit: 'cozy-hoodie', stylePack: 'cute', accent: '#FF4D67' };
      rigRef.current = buildRig(next ?? fallback);
      scene.add(rigRef.current.root);
    };
    sceneRef.current = buildFor;
    buildFor(characterRef.current);

    const resize = () => {
      const w = container.clientWidth || size;
      const h = container.clientHeight || size * 1.28;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const onPointer = (event: PointerEvent) => {
      pointerRef.current = {
        x: (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
        y: (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1,
      };
    };
    window.addEventListener('pointermove', onPointer);

    const clock = new THREE.Clock();
    let nextBlink = 1.8;
    let blinkStart = -1;
    const weights = { headX: 0, headY: 0, headZ: 0, browL: 0, browR: 0, armLz: -0.18, armRz: 0.18, armLx: 0, armRx: 0, bounce: 0, shake: 0, eyeSY: 1, cheek: 0.5, squash: 0 };
    let emoteKey = '';
    let emoteStart = 0;
    let raf = 0;

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const rig = rigRef.current;
      const blinkFactor = (() => {
        if (blinkStart < 0 && t >= nextBlink) blinkStart = t;
        if (blinkStart >= 0) {
          const p = (t - blinkStart) / 0.16;
          if (p >= 1) { blinkStart = -1; nextBlink = t + 2.4 + Math.random() * 3; return 1; }
          return Math.max(0.08, 1 - Math.sin(p * Math.PI) * 0.92);
        }
        return 1;
      })();

      if (rig) {
        const e = emoteRef.current ?? animToEmote(animRef.current);
        const eKey = e ?? 'none';
        if (eKey !== emoteKey) { emoteKey = eKey; emoteStart = t; }
        const emotePhase = t - emoteStart;
        const k = Math.max(0.3, Math.min(1.6, intensityRef.current));
        let headX = 0, headZ = 0, browL = 0, browR = 0, armLz = -0.18, armRz = 0.18, armLx = 0, armRx = 0, bounce = 0, shake = 0, eyeSY = 1, cheek = 0.5;
        let squash = 0;
        let mouthMode: 'smile' | 'o' | 'open' = 'smile';
        let mouthRotZ = Math.PI;
        let mouthScale = 1;
        switch (e) {
          case 'laugh': headX = -0.14 + (emotePhase < 1.4 ? Math.sin(emotePhase * 9) * 0.045 : 0); shake = Math.sin(t * 26) * 0.012 * k; bounce = Math.abs(Math.sin(t * 7)) * 0.05 * k; squash = Math.sin(t * 7) * 0.03; eyeSY = 0.55; cheek = 0.75; mouthMode = 'open'; break;
          case 'cry': headZ = 0.2; browL = 0.45; browR = 0.45; mouthScale = 0.6; mouthRotZ = 0; break;
          case 'kiss': headZ = -0.16; eyeSY = 0.6; mouthMode = 'o'; bounce = Math.abs(Math.sin(t * 4)) * 0.015; break;
          case 'blush': headZ = 0.12; eyeSY = 0.78; cheek = 0.95; mouthScale = 0.85; break;
          case 'sleep': headX = 0.42; headZ = -0.08; eyeSY = 0.12; armLz = -0.3; armRz = 0.3; break;
          case 'wave': armRz = 2.5 + Math.sin(t * 9) * 0.35; headZ = 0.08; cheek = 0.6; break;
          case 'dance': bounce = Math.abs(Math.sin(t * 6.5)) * 0.07 * k; squash = Math.sin(t * 6.5) * 0.05; armLz = -0.18 + Math.sin(t * 6.5) * 0.5; armRz = 0.18 - Math.sin(t * 6.5) * 0.5; headZ = Math.sin(t * 3.25) * 0.09; cheek = 0.7; break;
          case 'surprise': headX = -0.1; browL = -0.3; browR = -0.3; eyeSY = 1.18; mouthMode = 'o'; break;
          case 'hug': armLx = -1.15; armRx = -1.15; headZ = 0.06; cheek = 0.85; break;
          case 'wink': eyeSY = 1; browR = -0.2; mouthRotZ = Math.PI * 0.8; break;
          case 'love': eyeSY = 1.1; cheek = 0.95; bounce = Math.abs(Math.sin(t * 5)) * 0.03; squash = Math.sin(t * 5) * 0.02; break;
          case 'angry': shake = Math.sin(t * 34) * 0.014 * k; browL = 0.55; browR = 0.55; mouthScale = 0.65; mouthRotZ = 0; headX = 0.08; break;
          case 'think': headZ = -0.2; headX = 0.1; browR = -0.25; mouthRotZ = Math.PI * 0.82; break;
          case 'celebrate': bounce = Math.max(0, Math.sin(t * 7)) * 0.13 * k; squash = -Math.sin(t * 7) * 0.05; armLz = -2.6 + Math.sin(t * 7) * 0.25; armRz = 2.6 - Math.sin(t * 7) * 0.25; eyeSY = 1.1; mouthMode = 'open'; break;
          case 'flirt':
            headZ = -0.2; cheek = 0.95;
            if (emotePhase < 0.9) { /* wink + tilt first */ }
            else { mouthMode = 'o'; armRx = -1.25; armRz = 0.4; }
            bounce = Math.abs(Math.sin(t * 4)) * 0.025; break;
          case 'smug': headX = -0.09; headZ = -0.13; browL = 0.45; browR = -0.25; eyeSY = 0.85; mouthRotZ = Math.PI * 0.8; break;
          case 'excited': bounce = Math.abs(Math.sin(t * 8)) * 0.09 * k; squash = -Math.sin(t * 8) * 0.05; armLz = -2.0 + Math.sin(t * 8) * 0.3; armRz = 2.0 - Math.sin(t * 8) * 0.3; eyeSY = 1.15; mouthMode = 'open'; cheek = 0.8; break;
          // Dab: right arm sweeps up across the face, head dips into the crook.
          case 'dab': {
            const dabbing = emotePhase < 1.25;
            headZ = 0.3; headX = 0.12; cheek = 0.65;
            armRz = dabbing ? 1.55 : 0.3;
            armRx = dabbing ? -2.05 : 0;
            armLz = 0.45; armLx = 0.3;
            bounce = Math.abs(Math.sin(t * 6)) * 0.02;
            break;
          }
          // Shy: both hands creep up to the cheeks, knees-together head tilt.
          case 'shy': headX = 0.28; headZ = 0.16; eyeSY = 0.82; cheek = 1; mouthScale = 0.78;
            armLz = -1.75; armRz = 1.75; armLx = -1.2; armRx = -1.2;
            bounce = -0.015; break;
          // Pout: crossed arms, frown, steam rising.
          case 'pout': headX = 0.2; browL = 0.42; browR = 0.42; cheek = 0.85; mouthScale = 0.55; mouthRotZ = 0;
            armLz = 0.55; armRz = -0.55; armLx = -0.7; armRx = -0.7;
            shake = Math.sin(t * 16) * 0.005; break;
          // Cheer: both arms punched up with an ecstatic hop.
          case 'cheer': armLz = -2.8 + Math.sin(t * 9) * 0.2; armRz = 2.8 - Math.sin(t * 9) * 0.2;
            bounce = Math.max(0, Math.sin(t * 8)) * 0.12 * k; squash = -Math.sin(t * 8) * 0.06;
            eyeSY = 1.08; cheek = 0.95; mouthMode = 'open'; break;
          default: break;
        }
        const live = liveRef.current.active ? liveRef.current : (incomingLiveRef.current ?? liveRef.current);
        if (live.active) {
          browL += live.brow * 0.6;
          browR += live.brow * 0.6;
          if (live.jaw > 0.3) mouthMode = 'open';
          else if (live.smile > 0.45) { mouthMode = 'smile'; mouthScale = Math.max(mouthScale, 1 + live.smile * 0.3); }
        }

        const s = 1 - Math.exp(-14 * dt);
        weights.headX += (headX - weights.headX) * s;
        weights.headZ += (headZ - weights.headZ) * s;
        weights.browL += (browL - weights.browL) * s;
        weights.browR += (browR - weights.browR) * s;
        weights.armLz += (armLz - weights.armLz) * s;
        weights.armRz += (armRz - weights.armRz) * s;
        weights.armLx += (armLx - weights.armLx) * s;
        weights.armRx += (armRx - weights.armRx) * s;
        weights.bounce += (bounce - weights.bounce) * s;
        weights.shake = shake;
        weights.eyeSY += (eyeSY - weights.eyeSY) * s;
        weights.cheek += (cheek - weights.cheek) * s;

        const breathe = Math.sin(t * 1.5) * 0.012;
        rig.torso.scale.set(1, 1 + breathe, 1);
        weights.squash = (weights.squash ?? 0) + (squash - (weights.squash ?? 0)) * s;
        const sq = weights.squash;
        const base = rig.baseScale;
        // Squash & stretch: squash widens and shortens, negative stretch narrows and lifts.
        rig.root.scale.set(base * (1 + sq * 0.6), base * (1 - sq), base * (1 + sq * 0.6));
        rig.root.position.y = weights.bounce;
        rig.root.position.x = weights.shake;
        rig.root.rotation.z = Math.sin(t * 0.7) * 0.012 + Math.sin(t * 0.45) * 0.008;

        const px = pointerRef.current.x;
        const py = pointerRef.current.y;
        rig.headGroup.rotation.y += ((px * 0.38 + (live.active ? live.rotY * 0.6 : 0)) - rig.headGroup.rotation.y) * s;
        rig.headGroup.rotation.x += ((py * 0.2 + weights.headX + Math.sin(t * 0.8) * 0.02 + (live.active ? live.rotX * 0.5 : 0)) - rig.headGroup.rotation.x) * s;
        rig.headGroup.rotation.z += ((weights.headZ + Math.sin(t * 0.55) * 0.02) - rig.headGroup.rotation.z) * s;

        const liveBlinkMul = live.active ? Math.max(0.08, 1 - live.blink * 0.92) : 1;
        const finalEyeSY = Math.max(0.06, weights.eyeSY * blinkFactor * liveBlinkMul);
        rig.eyeL.scale.y = e === 'wink' ? weights.eyeSY * blinkFactor : finalEyeSY;
        rig.eyeR.scale.y = e === 'wink' || (e === 'flirt' && emotePhase < 0.9) ? 0.1 : finalEyeSY;
        rig.irisL.position.x = px * 0.02;
        rig.irisR.position.x = px * 0.02;
        rig.irisL.position.y = -py * 0.014;
        rig.irisR.position.y = -py * 0.014;
        const isLove = e === 'love';
        const irisColor = new THREE.Color(isLove ? '#FF4D67' : (characterEyeColorRef.current ?? '#6A3B4C'));
        rig.irisMatL.color.lerp(irisColor, s);
        rig.irisMatR.color.lerp(irisColor, s);

        rig.browL.rotation.z = -0.08 + weights.browL * 0.55;
        rig.browR.rotation.z = 0.08 - weights.browR * 0.55;

        rig.mouthSmile.visible = mouthMode === 'smile';
        rig.mouthO.visible = mouthMode === 'o';
        rig.mouthCavity.visible = mouthMode === 'open';
        rig.mouthTeeth.visible = mouthMode === 'open';
        rig.mouthTongue.visible = mouthMode === 'open';
        rig.mouthSmile.rotation.z += (mouthRotZ - rig.mouthSmile.rotation.z) * s;
        rig.mouthSmile.scale.setScalar(mouthScale);
        rig.mouthO.scale.set(1, 1.25, 1);

        rig.armL.rotation.z = weights.armLz;
        rig.armR.rotation.z = weights.armRz;
        rig.armL.rotation.x = weights.armLx;
        rig.armR.rotation.x = weights.armRx;

        // Heartbeat blush: strong blushes throb gently instead of sitting flat.
        const blushPulse = weights.cheek > 0.72 ? Math.sin(t * 6.2) * 0.09 : 0;
        const blush = Math.max(0, Math.min(1, weights.cheek + blushPulse));
        rig.cheekMatL.opacity = blush;
        rig.cheekMatR.opacity = blush;

        const showHearts = e === 'love' || e === 'kiss' || e === 'hug' || e === 'celebrate' || e === 'flirt' || e === 'shy';
        rig.hearts.forEach((sprite, i) => {
          if (!showHearts) { sprite.visible = false; return; }
          sprite.visible = true;
          const frac = (t * 0.45 + i / rig.hearts.length) % 1;
          sprite.position.set(Math.sin((t + i) * 1.7) * 0.3, rig.headY + 0.35 + frac * 0.85, 0.35);
          (sprite.material as THREE.SpriteMaterial).opacity = (1 - frac) * 0.95;
          const sc = 0.16 + frac * 0.12;
          sprite.scale.set(sc, sc, 1);
        });

        // Rising sparkles: celebrate / cheer / excited / dab / love.
        const showSparkles = e === 'celebrate' || e === 'cheer' || e === 'excited' || e === 'dab' || e === 'love';
        rig.sparkles.forEach((sprite, i) => {
          if (!showSparkles) { sprite.visible = false; return; }
          sprite.visible = true;
          const frac = (t * 0.55 + i / rig.sparkles.length) % 1;
          const angle = (i / rig.sparkles.length) * Math.PI * 2 + t * 0.6;
          sprite.position.set(
            Math.cos(angle) * (rig.headR * 0.75 + frac * 0.2),
            rig.headY + 0.2 + frac * 0.9,
            Math.sin(angle) * 0.25 + 0.22,
          );
          (sprite.material as THREE.SpriteMaterial).opacity = (1 - frac) * 0.9;
          const twinkle = 0.1 + Math.sin(t * 8 + i) * 0.035 + frac * 0.06;
          sprite.scale.set(twinkle, twinkle, 1);
        });

        // Tears drip from the outer corners of the eyes.
        const showTears = e === 'cry' || e === 'pout';
        rig.tears.forEach((sprite, i) => {
          if (!showTears) { sprite.visible = false; return; }
          sprite.visible = true;
          const frac = (t * 0.7 + i / rig.tears.length) % 1;
          const side = i % 2 === 0 ? -1 : 1;
          sprite.position.set(
            side * rig.headR * 0.42,
            rig.headY + 0.28 - frac * 0.5,
            rig.headR * 0.95,
          );
          (sprite.material as THREE.SpriteMaterial).opacity = (1 - frac) * 0.9;
          const sc = 0.09 + (1 - frac) * 0.04;
          sprite.scale.set(sc, sc * 1.25, 1);
        });

        // Steamy little puffs above the head when flustered.
        const showSteam = e === 'angry' || e === 'pout';
        rig.steam.forEach((sprite, i) => {
          if (!showSteam) { sprite.visible = false; return; }
          sprite.visible = true;
          const frac = (t * 0.5 + i / rig.steam.length) % 1;
          const side = i % 2 === 0 ? -1 : 1;
          sprite.position.set(
            side * (rig.headR * 0.5 + frac * 0.18),
            rig.headY + 0.75 + frac * 0.45,
            rig.headR * 0.4,
          );
          (sprite.material as THREE.SpriteMaterial).opacity = (1 - frac) * 0.4;
          const sc = 0.12 + frac * 0.2;
          sprite.scale.set(sc, sc * 0.85, 1);
        });

        // Music notes for dance / cheer / excited.
        const showNotes = e === 'dance' || e === 'cheer' || e === 'excited';
        rig.notes.forEach((sprite, i) => {
          if (!showNotes) { sprite.visible = false; return; }
          sprite.visible = true;
          const frac = (t * 0.4 + i / rig.notes.length) % 1;
          const side = i % 2 === 0 ? -1 : 1;
          sprite.position.set(
            side * (rig.headR * 0.8 + Math.sin(t * 2 + i) * 0.12),
            rig.headY + 0.45 + frac * 0.85,
            0.3,
          );
          (sprite.material as THREE.SpriteMaterial).opacity = (1 - frac) * 0.85;
          const sc = 0.11 + frac * 0.07;
          sprite.scale.set(sc, sc, 1);
        });
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('pointermove', onPointer);
      if (rigRef.current) { scene.remove(rigRef.current.root); disposeGroup(rigRef.current.root); rigRef.current = null; }
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.(character ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterKey]);

  // Live webcam face tracking (MediaPipe Face Landmarker, loaded lazily from CDN).
  useEffect(() => {
    if (!liveFace) {
      liveRef.current.active = false;
      return;
    }
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let landmarker: { detectForVideo: (video: HTMLVideoElement, ts: number) => unknown; close?: () => void } | null = null;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.style.display = 'none';
    document.body.appendChild(video);

    const start = async () => {
      try {
        const importEsm = new Function('u', 'return import(u)') as (u: string) => Promise<Record<string, unknown>>;
        const vision = (await importEsm('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/+esm')) as {
          FaceLandmarker: { createFromOptions: (fileset: unknown, options: Record<string, unknown>) => Promise<typeof landmarker> };
          FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
        };
        const fileset = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm');
        const make = (delegate: string) => vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate,
          },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          runningMode: 'VIDEO',
          numFaces: 1,
        });
        try {
          landmarker = await make('GPU');
        } catch {
          landmarker = await make('CPU');
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (cancelled) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        liveRef.current.active = true;

        const pick = (cats: Array<{ categoryName?: string; score?: number }> | undefined, ...names: string[]) => {
          if (!cats) return 0;
          let best = 0;
          for (const c of cats) if (c.categoryName && names.includes(c.categoryName)) best = Math.max(best, c.score ?? 0);
          return best;
        };
        let frameCount = 0;
        const detect = () => {
          if (cancelled) return;
          raf = requestAnimationFrame(detect);
          if (!landmarker || video.readyState < 2) return;
          try {
            const result = landmarker.detectForVideo(video, performance.now()) as {
              faceBlendshapes?: Array<{ categories?: Array<{ categoryName?: string; score?: number }> }>;
              facialTransformationMatrixes?: Array<{ data?: number[] }>;
            };
            const cats = result.faceBlendshapes?.[0]?.categories;
            const live = liveRef.current;
            live.jaw = pick(cats, 'jawOpen');
            live.smile = Math.max(pick(cats, 'mouthSmileLeft'), pick(cats, 'mouthSmileRight'));
            live.blink = Math.max(pick(cats, 'eyeBlinkLeft'), pick(cats, 'eyeBlinkRight'));
            live.brow = pick(cats, 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight');
            frameCount++;
            if (frameCount % 6 === 0) {
              onLiveWeightsRef.current?.({ active: true, jaw: live.jaw, smile: live.smile, blink: live.blink, brow: live.brow, rotX: live.rotX, rotY: live.rotY });
            }
            const matrix = result.facialTransformationMatrixes?.[0]?.data;
            if (matrix && matrix.length >= 16) {
              const m = new THREE.Matrix4().fromArray(matrix);
              const euler = new THREE.Euler().setFromRotationMatrix(m);
              live.rotX = THREE.MathUtils.clamp(euler.x, -0.45, 0.45);
              live.rotY = THREE.MathUtils.clamp(euler.y, -0.55, 0.55);
            }
          } catch {
            /* detection hiccup — keep last weights */
          }
        };
        detect();
      } catch {
        if (!cancelled) {
          liveRef.current.active = false;
          onLiveFaceError?.('Live face tracking could not start here (camera or model blocked).');
        }
      }
    };
    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      landmarker?.close?.();
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      video.remove();
      liveRef.current.active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveFace]);

  return (
    <div className="relative flex flex-col items-center" style={{ width: size }}>
      <div ref={containerRef} style={{ width: size, height: size * 1.28 }} aria-label={`${character?.name ?? 'Partner'} 3D avatar`} />
      <span className="mt-1 text-center text-sm font-medium text-[#FFF6FA]">
        {label ?? character?.name ?? 'Partner'}
        {online && <span className="ml-1 text-[#7FFFD4]">●</span>}
      </span>
    </div>
  );
}

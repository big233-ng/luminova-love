'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export interface RigPose {
  head: number;
  arm: number;
  glow: number;
}

export function RigPanel({ onPose }: { onPose: (pose: Record<string, unknown>) => void }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [head, setHead] = useState(0);
  const [arm, setArm] = useState(0);
  const [glow, setGlow] = useState(0.65);
  const poseRef = useRef<RigPose>({ head: 0, arm: 0, glow: 0.65 });
  const onPoseRef = useRef(onPose);

  useEffect(() => {
    onPoseRef.current = onPose;
  }, [onPose]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.set(0, 1.35, 4.4);
    camera.lookAt(0, 1.05, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, Math.max(1, mount.clientHeight));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.touchAction = 'none';
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xfff2ea, 0x2a2233, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(1.8, 2.8, 2.4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffc2dd, 1.5);
    rim.position.set(-2, 2, -1.6);
    scene.add(rim);

    const root = new THREE.Group();
    scene.add(root);
    const body = new THREE.Group();
    root.add(body);

    const mat = (color: string, roughness = 0.6) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
    const outfitMat = mat('#123468', 0.78);
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: '#FFD9BE', roughness: 0.62, metalness: 0, sheen: 0.5,
      sheenColor: new THREE.Color('#FFD9C0'),
    });
    const hairMat = mat('#123468', 0.82);
    const darkMat = mat('#331E2B', 0.45);

    // soft ground shadow
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = shadowCanvas.height = 128;
    const sctx = shadowCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(64, 64, 6, 64, 64, 62);
      grad.addColorStop(0, 'rgba(0,0,0,0.5)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 128, 128);
    }
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(shadowCanvas),
        transparent: true,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    root.add(shadow);

    // legs + shoes
    const pantsMat = mat('#2E1836', 0.75);
    for (const side of [-1, 1] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.42, 14), pantsMat);
      leg.position.set(side * 0.13, 0.42, 0);
      body.add(leg);
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), mat('#0a2148', 0.42));
      shoe.scale.set(1, 0.5, 1.7);
      shoe.position.set(side * 0.13, 0.07, 0.05);
      body.add(shoe);
    }

    // torso
    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.3, 0.56, 24),
      outfitMat,
    );
    torso.position.set(0, 0.98, 0);
    body.add(torso);

    // arms pivot at the shoulder so the "arm" slider reads as a real raise
    const makeArm = (side: 1 | -1) => {
      const group = new THREE.Group();
      group.position.set(side * 0.31, 1.22, 0);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), outfitMat);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.2, 14), outfitMat);
      upper.position.y = -0.11;
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.17, 12), skinMat);
      forearm.position.y = -0.3;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 10), skinMat);
      hand.position.y = -0.4;
      group.add(cap, upper, forearm, hand);
      group.rotation.z = side * 0.2;
      body.add(group);
      return group;
    };
    const armL = makeArm(-1);
    const armR = makeArm(1);

    // head group (pivot at the neck)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.38, 0);
    body.add(headGroup);
    const headR = 0.56;
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(headR, 36, 26), skinMat);
    headMesh.scale.set(1, 1.05, 0.94);
    headMesh.position.y = headR * 0.9;
    headGroup.add(headMesh);

    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 1.08, 32, 20, 0, Math.PI * 2, 0, 1.6),
      hairMat,
    );
    hairCap.position.y = headR * 0.96;
    hairCap.rotation.x = -0.2;
    headGroup.add(hairCap);
    for (const side of [-1, 1] as const) {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.14, headR * 0.5, 6, 12), hairMat);
      lock.position.set(side * headR * 0.86, headR * 0.55, headR * 0.15);
      lock.rotation.z = side * -0.1;
      headGroup.add(lock);
    }

    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: '#6A3B4C', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.2,
    });
    const eyes: THREE.Mesh[] = [];
    for (const side of [-1, 1] as const) {
      const eye = new THREE.Group() as unknown as THREE.Mesh;
      const white = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.26, 20, 14), mat('#ffffffFC', 0.14));
      white.scale.set(1, 1.15, 0.5);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.16, 18, 12), eyeMat);
      iris.scale.set(1, 1, 0.5);
      iris.position.z = headR * 0.12;
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.075, 14, 10), darkMat);
      pupil.scale.set(1, 1, 0.3);
      pupil.position.z = headR * 0.155;
      const glint = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 0.045, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      glint.position.set(-headR * 0.05, headR * 0.06, headR * 0.18);
      eye.add(white, iris, pupil, glint);
      eye.position.set(side * headR * 0.36, headR * 1.0, headR * 0.78);
      headGroup.add(eye);
      eyes.push(eye as unknown as THREE.Mesh);
    }

    for (const side of [-1, 1] as const) {
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.028, headR * 0.22, 4, 8), hairMat);
      brow.rotation.z = Math.PI / 2 + side * 0.12;
      brow.position.set(side * headR * 0.36, headR * 1.32, headR * 0.78);
      headGroup.add(brow);
      const cheek = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 0.24, 18, 12),
        new THREE.MeshPhysicalMaterial({
          color: '#FF9EB0', roughness: 0.8, transparent: true, opacity: 0.35,
        }),
      );
      cheek.scale.set(1, 0.7, 0.4);
      cheek.position.set(side * headR * 0.5, headR * 0.72, headR * 0.66);
      headGroup.add(cheek);
    }

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(headR * 0.17, headR * 0.032, 10, 22, Math.PI),
      mat('#9B3550', 0.45),
    );
    smile.position.set(0, headR * 0.62, headR * 0.86);
    smile.rotation.z = Math.PI;
    smile.rotation.x = -0.15;
    headGroup.add(smile);

    outfitMat.emissive = new THREE.Color('#ff2d55');

    // drag-to-orbit so the rig can be inspected from any side
    let targetYaw = 0;
    let yaw = 0;
    let dragging = false;
    let lastX = 0;
    const dom = renderer.domElement;
    const onDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      dom.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      targetYaw += (event.clientX - lastX) * 0.01;
      lastX = event.clientX;
    };
    const onUp = (event: PointerEvent) => {
      dragging = false;
      if (dom.hasPointerCapture(event.pointerId)) dom.releasePointerCapture(event.pointerId);
    };
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointercancel', onUp);

    const resize = () => {
      const width = mount.clientWidth;
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const pose = poseRef.current;
      const t = Date.now() * 0.001;
      headGroup.rotation.z = THREE.MathUtils.degToRad(pose.head);
      headGroup.rotation.y = Math.sin(t * 0.6) * 0.08;
      armL.rotation.z = THREE.MathUtils.degToRad(12 + pose.arm);
      armR.rotation.z = THREE.MathUtils.degToRad(-12 - pose.arm);
      outfitMat.emissiveIntensity = pose.glow * 0.5;
      yaw += (targetYaw - yaw) * 0.12;
      root.rotation.y = yaw + Math.sin(t * 0.5) * 0.1;
      root.position.y = Math.sin(t * 1.4) * 0.03;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('pointercancel', onUp);
      renderer.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      });
      if (dom.parentElement === mount) mount.removeChild(dom);
    };
  }, []);

  useEffect(() => {
    poseRef.current = { head, arm, glow };
    onPoseRef.current({ head, arm, glow, rig: 'procedural-3d' });
  }, [arm, glow, head]);

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-black/30 p-3">
      <div
        ref={mountRef}
        className="h-56 w-full touch-none sm:h-72"
        aria-label="Procedural 3D couple character rig — drag to orbit"
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-white/55">
          Head
          <input
            type="range"
            min="-45"
            max="45"
            value={head}
            onChange={(event) => setHead(Number(event.target.value))}
            className="mt-1 w-full accent-[#ff2d55]"
            aria-label="Head tilt"
          />
        </label>
        <label className="text-xs text-white/55">
          Arm
          <input
            type="range"
            min="-80"
            max="80"
            value={arm}
            onChange={(event) => setArm(Number(event.target.value))}
            className="mt-1 w-full accent-[#ff2d55]"
            aria-label="Arm raise"
          />
        </label>
        <label className="text-xs text-white/55">
          Glow
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={glow}
            onChange={(event) => setGlow(Number(event.target.value))}
            className="mt-1 w-full accent-[#ff2d55]"
            aria-label="Glow intensity"
          />
        </label>
      </div>
    </div>
  );
}

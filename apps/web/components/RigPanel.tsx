'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export function RigPanel({
  onPose,
}: {
  onPose: (pose: Record<string, unknown>) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [head, setHead] = useState(0);
  const [arm, setArm] = useState(0);
  const [glow, setGlow] = useState(0.65);
  const poseRef = useRef({ head: 0, arm: 0, glow: 0.65 });
  const onPoseRef = useRef(onPose);

  useEffect(() => {
    onPoseRef.current = onPose;
  }, [onPose]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 1.1, 7);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const root = new THREE.Group();
    scene.add(root);
    const material = new THREE.MeshStandardMaterial({
      color: 0xff4d67,
      roughness: 0.28,
      metalness: 0.12,
    });
    const skin = new THREE.MeshStandardMaterial({ color: 0xffd9be, roughness: 0.62 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b1b2e, roughness: 0.5 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.05, 1.4, 8, 24), material);
    body.position.y = -0.7;
    root.add(body);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(1.18, 32, 32), skin);
    headMesh.position.y = 1.15;
    root.add(headMesh);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(1.22, 32, 32, 0, Math.PI * 2, 0, Math.PI * 0.55), dark);
    hair.position.y = 1.45;
    root.add(hair);

    const eyeGeometry = new THREE.SphereGeometry(0.09, 16, 16);
    const leftEye = new THREE.Mesh(eyeGeometry, dark);
    leftEye.position.set(-0.38, 1.28, 1.08);
    root.add(leftEye);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.38;
    root.add(rightEye);

    const armGeometry = new THREE.CapsuleGeometry(0.16, 1.1, 8, 16);
    const leftArm = new THREE.Mesh(armGeometry, material);
    leftArm.position.set(-1.25, -0.35, 0);
    leftArm.rotation.z = -0.45;
    root.add(leftArm);
    const rightArm = leftArm.clone();
    rightArm.position.x = 1.25;
    rightArm.rotation.z = 0.45;
    root.add(rightArm);

    const light = new THREE.PointLight(0xff5cf0, 18, 20);
    light.position.set(2.5, 3.5, 5);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0xffffff, 1.8));

    const resize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const pose = poseRef.current;
      headMesh.rotation.z = THREE.MathUtils.degToRad(pose.head);
      leftArm.rotation.z = THREE.MathUtils.degToRad(-45 + pose.arm);
      rightArm.rotation.z = THREE.MathUtils.degToRad(45 - pose.arm);
      material.emissive.setHex(0xff4d67);
      material.emissiveIntensity = pose.glow * 0.45;
      root.rotation.y = Math.sin(Date.now() * 0.0005) * 0.18;
      root.position.y = Math.sin(Date.now() * 0.0014) * 0.08;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose());
          else object.material.dispose();
        }
      });
      mount.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    poseRef.current = { head, arm, glow };
    onPoseRef.current({ head, arm, glow, rig: 'procedural-3d' });
  }, [arm, glow, head]);

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-black/30 p-3">
      <div ref={mountRef} className="h-72 w-full" aria-label="Procedural 3D couple character rig" />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-white/55">
          Head
          <input
            type="range"
            min="-45"
            max="45"
            value={head}
            onChange={(event) => setHead(Number(event.target.value))}
            className="mt-1 w-full accent-[#FF4D67]"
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
            className="mt-1 w-full accent-[#FF4D67]"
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
            className="mt-1 w-full accent-[#FF4D67]"
          />
        </label>
      </div>
    </div>
  );
}

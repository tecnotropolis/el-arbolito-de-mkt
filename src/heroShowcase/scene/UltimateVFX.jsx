import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Sistema de partículas, estela de ataque y onda expansiva 3D (emissive > 1 para Bloom AAA)
 * sincronizado con el frame de impacto de Basic_Attack, Skill_01 y Ultimate.
 */
export function UltimateVFX({ impactEvent }) {
  const [burst, setBurst] = useState(null);
  const ringRef = useRef(null);
  const slashRef = useRef(null);
  const pillarRef = useRef(null);
  const pointsRef = useRef(null);
  const ageRef = useRef(0);

  // Pre-allocated burst particle velocities & initial positions
  const particleData = useMemo(() => {
    const count = 48;
    const baseDirs = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 1.35;
      const spd = 1.4 + Math.random() * 2.6;
      baseDirs[i * 3] = Math.cos(theta) * spd;
      baseDirs[i * 3 + 1] = up * spd * 0.75;
      baseDirs[i * 3 + 2] = Math.sin(theta) * spd;
    }
    return { count, baseDirs };
  }, []);

  const particleGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(particleData.count * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return geo;
  }, [particleData.count]);

  useEffect(() => {
    if (!impactEvent?.token) return;
    ageRef.current = 0;
    const col = new THREE.Color(impactEvent.color || '#ff7626').multiplyScalar(2.2);
    setBurst({
      token: impactEvent.token,
      isUltimate: Boolean(impactEvent.isUltimate),
      maxAge: impactEvent.isUltimate ? 1.15 : 0.62,
      color: col,
    });
  }, [impactEvent]);

  useFrame((_, delta) => {
    if (!burst) return;
    ageRef.current += delta;
    const p = ageRef.current / burst.maxAge;
    if (p >= 1) {
      setBurst(null);
      return;
    }

    const fade = Math.max(0, 1 - p);

    // Expanding shockwave ring on platform
    if (ringRef.current) {
      const sc = 0.6 + p * (burst.isUltimate ? 4.8 : 2.8);
      ringRef.current.scale.set(sc, sc, 1);
      ringRef.current.material.opacity = fade * 0.95;
    }

    // Sweeping luminous weapon slash trail arc
    if (slashRef.current) {
      slashRef.current.rotation.z = -1.2 + p * 3.4;
      const sc = 0.95 + p * (burst.isUltimate ? 0.9 : 0.45);
      slashRef.current.scale.set(sc, sc, sc);
      slashRef.current.material.opacity = fade * 0.92;
    }

    // Ultimate vertical energy beam pillar
    if (pillarRef.current) {
      pillarRef.current.rotation.y += delta * 5.2;
      const rad = 1 + p * 0.85;
      pillarRef.current.scale.set(rad, 1, rad);
      pillarRef.current.material.opacity = fade * 0.52;
    }

    // Explosive burst particles radiating from attack impact zone
    if (pointsRef.current) {
      const posAttr = pointsRef.current.geometry.attributes.position;
      const dirs = particleData.baseDirs;
      const t = ageRef.current;
      const mult = burst.isUltimate ? 1.15 : 0.68;
      for (let i = 0; i < particleData.count; i++) {
        const vx = dirs[i * 3] * mult;
        const vy = dirs[i * 3 + 1] * mult;
        const vz = dirs[i * 3 + 2] * mult;
        posAttr.setXYZ(i, vx * t, Math.max(0.05, 0.85 + vy * t - 2.6 * t * t), 0.35 + vz * t);
      }
      posAttr.needsUpdate = true;
      pointsRef.current.material.opacity = fade;
    }
  });

  if (!burst) return null;

  return (
    <group>
      {/* Ground shockwave ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0.32]}>
        <ringGeometry args={[0.35, 0.58, 42]} />
        <meshBasicMaterial
          color={burst.color}
          toneMapped={false}
          transparent
          opacity={0.95}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Luminous curved slash trail at attack position */}
      <mesh ref={slashRef} position={[0, 1.05, 0.48]} rotation={[0.45, 0.15, 0]}>
        <torusGeometry args={[1.05, burst.isUltimate ? 0.095 : 0.055, 8, 36, Math.PI * 1.15]} />
        <meshBasicMaterial
          color={burst.color}
          toneMapped={false}
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Ultimate vertical energy column */}
      {burst.isUltimate && (
        <mesh ref={pillarRef} position={[0, 1.85, 0.25]}>
          <cylinderGeometry args={[0.42, 1.18, 3.8, 22, 1, true]} />
          <meshBasicMaterial
            color={burst.color}
            toneMapped={false}
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Explosive glowing ember burst */}
      <points ref={pointsRef} geometry={particleGeo}>
        <pointsMaterial
          color={burst.color}
          size={burst.isUltimate ? 0.15 : 0.1}
          toneMapped={false}
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}

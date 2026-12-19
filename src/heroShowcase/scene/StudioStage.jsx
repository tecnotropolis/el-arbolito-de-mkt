import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer, MeshReflectorMaterial, Sparkles } from '@react-three/drei';
import * as THREE from 'three';

/**
 * 1. Escenario y Luces de Estudio AAA:
 * - Fondo oscuro degradado + niebla atmosférica
 * - Plataforma circular reflectante sutil (MeshReflectorMaterial) + anillos rúnicos emisivos
 * - Mapa HDRI de estudio PBR con Lightformers (sin depender de CDNs externos)
 * - Key Light direccional con sombras suaves + Rim Light trasera intensa del color del héroe
 */
export function StudioStage({ accentHex = '#ff7626', isMobile = false }) {
  const outerRingRef = useRef(null);
  const innerRingRef = useRef(null);
  const rimColor = useMemo(() => new THREE.Color(accentHex), [accentHex]);
  const emissiveRingColor = useMemo(() => new THREE.Color(accentHex).multiplyScalar(1.85), [accentHex]);

  useFrame((_, delta) => {
    if (outerRingRef.current) outerRingRef.current.rotation.z += delta * 0.35;
    if (innerRingRef.current) innerRingRef.current.rotation.z -= delta * 0.55;
  });

  return (
    <group>
      <color attach="background" args={['#080c18']} />
      <fog attach="fog" args={['#080c18', 7.5, 19]} />

      {/* Studio HDRI Environment Map for crisp metallic PBR armor reflections */}
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#fff4e4"
          scale={[8, 4, 1]}
          position={[0, 6, 3]}
          rotation={[Math.PI / 2.6, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#7cc4ff"
          scale={[6, 5, 1]}
          position={[-6, 3, 2]}
          rotation={[0, Math.PI / 2.2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.0}
          color="#ffcf9e"
          scale={[6, 5, 1]}
          position={[6, 3, 2]}
          rotation={[0, -Math.PI / 2.2, 0]}
        />
        <Lightformer
          form="ring"
          intensity={3.0}
          color={accentHex}
          scale={5}
          position={[0, 3.2, -5]}
          target={[0, 1, 0]}
        />
      </Environment>

      {/* Subtle ambient fill */}
      <hemisphereLight args={['#a9c8ff', '#101424', 0.65]} />

      {/* Key Light — warm directional with soft shadows */}
      <directionalLight
        position={[3.4, 5.8, 4.2]}
        intensity={2.45}
        color="#fff0dc"
        castShadow
        shadow-mapSize-width={isMobile ? 512 : 1024}
        shadow-mapSize-height={isMobile ? 512 : 1024}
        shadow-camera-near={0.5}
        shadow-camera-far={16}
        shadow-camera-left={-3.2}
        shadow-camera-right={3.2}
        shadow-camera-top={3.6}
        shadow-camera-bottom={-1.2}
        shadow-bias={-0.0004}
        shadow-radius={4}
      />

      {/* Intense Back Rim Light — carves the Mobile Legends hero silhouette */}
      <spotLight
        position={[-2.6, 3.6, -4.1]}
        intensity={28}
        distance={14}
        angle={0.68}
        penumbra={0.75}
        color={rimColor}
      />
      <directionalLight position={[2.2, 2.8, -4.4]} intensity={2.6} color={rimColor} />

      {/* Subtle hero bounce light from pedestal core */}
      <pointLight position={[0, 0.45, 0.85]} intensity={2.4} distance={6} color={rimColor} />

      {/* Reflective circular studio floor using MeshReflectorMaterial */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[3.6, 64]} />
        <MeshReflectorMaterial
          blur={isMobile ? [160, 60] : [280, 100]}
          resolution={isMobile ? 256 : 512}
          mixBlur={0.95}
          mixStrength={18}
          roughness={0.72}
          depthScale={0.8}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#11182c"
          metalness={0.55}
          mirror={0.38}
        />
      </mesh>

      {/* Sculpted dark metallic hexagonal plinth trim */}
      <mesh position={[0, -0.14, 0]} receiveShadow>
        <cylinderGeometry args={[1.42, 1.64, 0.24, 6]} />
        <meshStandardMaterial color="#101729" metalness={0.82} roughness={0.28} />
      </mesh>

      {/* Luminous rotating outer energy ring (emissive > 1 for selective Bloom) */}
      <mesh ref={outerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <ringGeometry args={[1.32, 1.41, 64]} />
        <meshBasicMaterial
          color={emissiveRingColor}
          toneMapped={false}
          transparent
          opacity={0.92}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Inner rotating geometric rune ring */}
      <mesh ref={innerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
        <ringGeometry args={[0.84, 0.89, 6]} />
        <meshBasicMaterial
          color={emissiveRingColor}
          toneMapped={false}
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Ambient floating hero embers */}
      <Sparkles
        count={isMobile ? 24 : 44}
        scale={[3.8, 2.8, 3.8]}
        position={[0, 1.35, 0]}
        size={2.6}
        speed={0.45}
        opacity={0.75}
        color={accentHex}
      />
    </group>
  );
}

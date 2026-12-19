import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as THREE from 'three';

/**
 * 3. Controlador de Animaciones (AnimationMixer / useAnimations):
 * - Carga el .glb (por defecto public/models/heroes/guerrero.glb) con useGLTF
 * - Reproduce "Idle" en bucle al cargar
 * - Al recibir actionRequest ({ clipName, token }), hace crossFadeTo(0.2s) hacia
 *   "Basic_Attack", "Skill_01" o "Ultimate" (LoopOnce + clampWhenFinished)
 * - Escucha el evento 'finished' del AnimationMixer para volver suavemente a "Idle"
 * - Dispara onImpact() exactamente en el frame de impacto del ataque/Ultimate
 */
export function HeroModel({ hero, actionRequest, onImpact, onActionComplete }) {
  const groupRef = useRef(null);
  const { scene, animations } = useGLTF(hero.modelUrl);

  // Clone skeleton cleanly so switching heroes never corrupts cached GLTF scenes
  const clonedScene = useMemo(() => {
    const clone = cloneSkeleton(scene);
    const rimColor = new THREE.Color(hero.rimHex || 0xff7626);
    clone.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      child.frustumCulled = false;

      if (child.material) {
        const mat = child.material.clone();
        mat.envMapIntensity = 1.55;
        if (mat.emissiveMap) {
          mat.emissive = new THREE.Color(0xffffff);
          // Boost selective emissive > 1.0 so selective Bloom catches glowing runes & eyes!
          mat.emissiveIntensity = 1.85;
          mat.toneMapped = false;
        }
        // Subtle Fresnel Rim highlight injected cleanly on top of PBR
        mat.customProgramCacheKey = () => `r3f_mlbb_rim_${rimColor.getHexString()}`;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uRimCol = { value: rimColor };
          shader.fragmentShader =
            `uniform vec3 uRimCol;\n` +
            shader.fragmentShader.replace(
              '#include <dithering_fragment>',
              `
              vec3 rN = normalize(normal);
              vec3 rV = normalize(vViewPosition);
              float rF = pow(1.0 - clamp(abs(dot(rN, rV)), 0.0, 1.0), 2.5);
              gl_FragColor.rgb += uRimCol * (rF * 0.78);
              #include <dithering_fragment>
              `
            );
        };
        mat.needsUpdate = true;
        child.material = mat;
      }
    });
    return clone;
  }, [scene, hero.rimHex]);

  const { actions, mixer } = useAnimations(animations, groupRef);
  const activeActionRef = useRef(null);
  const currentOneShotRef = useRef(null);
  const impactFiredRef = useRef(false);

  // Start "Idle" loop immediately upon load or hero switch
  useEffect(() => {
    const idleAction = actions?.Idle || Object.values(actions || {})[0];
    if (!idleAction) return;

    Object.values(actions).forEach((a) => a?.stop?.());
    idleAction.reset();
    idleAction.setLoop(THREE.LoopRepeat, Infinity);
    idleAction.fadeIn(0.25).play();
    activeActionRef.current = idleAction;
    currentOneShotRef.current = null;

    return () => {
      Object.values(actions || {}).forEach((a) => a?.stop?.());
    };
  }, [actions, hero.id]);

  // Listen to AnimationMixer 'finished' event to smoothly crossFadeTo back to "Idle"
  useEffect(() => {
    if (!mixer) return;
    const handleFinished = (e) => {
      const finishedAction = e.action;
      const idleAction = actions?.Idle || Object.values(actions || {})[0];
      if (!idleAction || finishedAction === idleAction) return;

      idleAction.reset();
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.enabled = true;
      idleAction.play();
      finishedAction.crossFadeTo(idleAction, 0.22, true);
      activeActionRef.current = idleAction;
      currentOneShotRef.current = null;
      onActionComplete?.();
    };

    mixer.addEventListener('finished', handleFinished);
    return () => mixer.removeEventListener('finished', handleFinished);
  }, [mixer, actions, onActionComplete]);

  // Trigger crossFadeTo(0.2s) toward Basic_Attack, Skill_01, or Ultimate
  useEffect(() => {
    if (!actionRequest?.token || !actions) return;
    const targetName = actionRequest.clipName;
    const nextAction =
      actions[targetName] ||
      actions.Ultimate ||
      actions.Skill_01 ||
      actions.Basic_Attack ||
      actions.Idle;
    if (!nextAction) return;

    const prevAction = activeActionRef.current;
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setLoop(THREE.LoopOnce, 1);
    nextAction.clampWhenFinished = true;
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, 0.2, true);
    }

    activeActionRef.current = nextAction;
    currentOneShotRef.current = {
      action: nextAction,
      clipName: targetName,
      isUltimate: Boolean(actionRequest.isUltimate),
      color: actionRequest.color || hero.accentHex,
      impactFrac: targetName === 'Ultimate' ? 0.43 : 0.40,
    };
    impactFiredRef.current = false;
  }, [actionRequest, actions, hero.accentHex]);

  // Monitor exact playback frame to fire onImpact() at the strike apex
  useFrame(() => {
    const shot = currentOneShotRef.current;
    if (!shot || impactFiredRef.current) return;
    const clip = shot.action.getClip?.();
    const dur = clip?.duration || 0.8;
    if (shot.action.time / dur >= shot.impactFrac) {
      impactFiredRef.current = true;
      onImpact?.({
        clipName: shot.clipName,
        isUltimate: shot.isUltimate,
        color: shot.color,
      });
    }
  });

  return (
    <group ref={groupRef} scale={hero.scale || 1.92} position={[0, 0.02, 0]}>
      <primitive object={clonedScene} />
    </group>
  );
}

// Preload default Warrior hero immediately when showcase module mounts
useGLTF.preload('./models/heroes/guerrero.glb');

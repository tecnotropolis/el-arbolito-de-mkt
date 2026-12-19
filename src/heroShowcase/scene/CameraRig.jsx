import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';

const BASE_CAM_POS = [0, 1.56, 4.45];
const BASE_TARGET = [0, 1.04, 0];

/**
 * 4. Game Feel y Cámara (CameraControls):
 * - Rotación orbital limitada (maxPolarAngle < PI/2 para jamás atravesar el suelo)
 * - Al disparar "Ultimate", ejecuta dolly/zoom cinematográfico rápido hacia el héroe
 * - En el frame de impacto (impactEvent.token), aplica micro camera-shake amortiguado
 * - Al finalizar la acción, regresa suavemente al encuadre de estudio
 */
export function CameraRig({ heroId, actionRequest, impactEvent, actionDoneToken }) {
  const controlsRef = useRef(null);
  const { camera } = useThree();
  const shakeRef = useRef({ timeLeft: 0, duration: 0.3, amplitude: 0.14 });
  const zoomTimeoutRef = useRef(null);

  // Set crisp studio framing on mount & hero switch
  useEffect(() => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    ctrl.setLookAt(...BASE_CAM_POS, ...BASE_TARGET, true);
  }, [heroId]);

  // Rapid cinematic dolly/zoom when Ultimate fires
  useEffect(() => {
    if (!actionRequest?.token || !controlsRef.current) return;
    clearTimeout(zoomTimeoutRef.current);

    if (actionRequest.isUltimate) {
      const ctrl = controlsRef.current;
      ctrl.smoothTime = 0.24;
      // Dramatic low-angle dolly-in towards hero weapon & torso
      ctrl.setLookAt(0.68, 1.24, 2.62, 0, 1.15, 0.1, true);

      // Safety auto-return in case actionDoneToken doesn't fire
      zoomTimeoutRef.current = setTimeout(() => {
        if (!controlsRef.current) return;
        controlsRef.current.smoothTime = 0.45;
        controlsRef.current.setLookAt(...BASE_CAM_POS, ...BASE_TARGET, true);
      }, 1850);
    }

    return () => clearTimeout(zoomTimeoutRef.current);
  }, [actionRequest]);

  // Smoothly return camera to studio framing when action finishes
  useEffect(() => {
    if (!actionDoneToken || !controlsRef.current) return;
    clearTimeout(zoomTimeoutRef.current);
    controlsRef.current.smoothTime = 0.45;
    controlsRef.current.setLookAt(...BASE_CAM_POS, ...BASE_TARGET, true);
  }, [actionDoneToken]);

  // Trigger micro camera-shake right on impact frame
  useEffect(() => {
    if (!impactEvent?.token) return;
    shakeRef.current = {
      timeLeft: impactEvent.isUltimate ? 0.34 : 0.18,
      duration: impactEvent.isUltimate ? 0.34 : 0.18,
      amplitude: impactEvent.isUltimate ? 0.16 : 0.065,
    };
  }, [impactEvent]);

  useFrame((_, delta) => {
    const s = shakeRef.current;
    if (s.timeLeft <= 0) return;
    s.timeLeft = Math.max(0, s.timeLeft - delta);
    const decay = s.timeLeft / Math.max(0.01, s.duration);
    const amp = s.amplitude * decay * decay;
    const freq = performance.now() * 0.065;
    camera.position.x += Math.sin(freq * 1.3) * amp;
    camera.position.y += Math.cos(freq * 1.7) * amp * 0.72;
  });

  return (
    <CameraControls
      ref={controlsRef}
      makeDefault
      minPolarAngle={Math.PI * 0.22}
      maxPolarAngle={Math.PI * 0.482}
      minDistance={2.5}
      maxDistance={6.6}
      truckSpeed={0}
      dollySpeed={0.65}
      azimuthRotateSpeed={0.85}
      polarRotateSpeed={0.65}
      smoothTime={0.35}
    />
  );
}

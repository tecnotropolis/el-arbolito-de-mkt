import * as THREE from 'three';

const BLEND_DURATION = 0.18;

const STATE_DURATIONS = {
  Attack_01: 0.56,
  Skill_01: 0.76,
  Skill_02: 0.78,
  Ultimate: 1.38,
};

const CANONICAL_CLIP_RULES = [
  { state: 'Ultimate', re: /ultimate|\bult\b|special|super|finisher|slam|meteor|supernova|avalanche|eclipse|blizzard|combo_?3/i },
  { state: 'Skill_02', re: /skill[._\-\s]?0?2|ability[._\-\s]?0?2|cast[._\-\s]?0?2|shield|block|guard|roar|buff|barrier|heal|turret|backflip|jump|combo_?2/i },
  { state: 'Skill_01', re: /skill[._\-\s]?0?1|ability[._\-\s]?0?1|cast[._\-\s]?0?1|dash|lunge|thrust|spin|whirlwind|hook|heavy|charge|blink|triple/i },
  { state: 'Attack_01', re: /attack[._\-\s]?0?1|basic[._\-\s]?attack|slash|punch|swing|strike|jab|shoot|fire|melee|hit|stab|attack|combo_?1/i },
  { state: 'Run', re: /\brun\b|running|walk|walking|jog|sprint|locomotion|move|strafe/i },
  { state: 'Idle', re: /idle|stand|standing|breath|breathing|combat_wait|wait|pose/i },
];

/**
 * Maps canonical NLA track names OR common Meshy/Mixamo/Rigify clip names
 * (e.g. "Walking", "Running", "Slash", "Punch", "mixamo.com") to our 6 MOBA states.
 */
export function resolveCanonicalClipName(rawName = '') {
  const clean = String(rawName || '').trim();
  if (!clean) return null;
  if (['Idle', 'Run', 'Attack_01', 'Skill_01', 'Skill_02', 'Ultimate'].includes(clean)) {
    return clean;
  }
  for (const rule of CANONICAL_CLIP_RULES) {
    if (rule.re.test(clean)) return rule.state;
  }
  return null;
}

function lerpAngle(a, b, alpha) {
  return a + (b - a) * alpha;
}

/**
 * Unified Hero Animation Controller:
 * - Drives THREE.AnimationMixer when an external .glb provides embedded NLA tracks OR merged per-action .glb clips
 *   with automatic Meshy/Mixamo clip name mapping ("Walking"/"Running" -> "Run", "Slash"/"Punch" -> "Attack_01", etc.)
 * - Drives ProceduralBoneAnimator at 60 FPS over the 14-pivot articulated skeleton with 0.18s smooth blending
 *   and 3-phase anatomical choreography (anticipation -> explosive strike -> smooth recovery).
 */
export class HeroAnimator {
  constructor(heroBundle, { onImpact = null, onActionEnd = null } = {}) {
    this.bundle = heroBundle;
    this.spec = heroBundle.spec;
    this.pivots = heroBundle.pivots;
    this.animParts = heroBundle.animParts;
    this.isVolumetricPhotoRig = !!heroBundle.isVolumetricPhotoRig;
    this.restPelvisY = typeof heroBundle.restPelvisY === 'number' ? heroBundle.restPelvisY : 0.94;
    this.weaponPivotR = heroBundle.weaponPivotR || null;
    this.weaponPivotL = heroBundle.weaponPivotL || null;
    this.onImpact = onImpact;
    this.onActionEnd = onActionEnd;

    this.state = 'Idle';
    this.prevState = 'Idle';
    this.time = 0;
    this.stateTime = 0;
    this.blendAlpha = 1;
    this.impactFired = false;
    this.pendingActionMeta = null;

    // External .glb AnimationMixer support (single multi-NLA .glb OR multi-clip merged clips)
    this.mixer = null;
    this.actions = {};
    this.canonicalActions = {};
    this.currentGlbAction = null;

    if (heroBundle.isGlb && heroBundle.animations?.length) {
      this.mixer = new THREE.AnimationMixer(heroBundle.object);
      for (const clip of heroBundle.animations) {
        this.registerClip(clip);
      }
      const idle = this.canonicalActions.Idle || this.actions.Idle || Object.values(this.actions)[0];
      if (idle) {
        idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
        this.currentGlbAction = idle;
      }
      this.mixer.addEventListener('finished', (ev) => {
        const idleAct = this.canonicalActions.Idle || this.actions.Idle || Object.values(this.actions)[0];
        if (idleAct && ev.action !== idleAct) {
          idleAct.reset().setLoop(THREE.LoopRepeat, Infinity).play();
          ev.action.crossFadeTo(idleAct, BLEND_DURATION, true);
          this.currentGlbAction = idleAct;
          this.state = 'Idle';
          this.onActionEnd?.();
        }
      });
    }
  }

  registerClip(clip, forcedStateName = null) {
    if (!this.mixer || !clip) return null;
    const action = this.mixer.clipAction(clip);
    if (clip.name) this.actions[clip.name] = action;
    const canonical = forcedStateName || resolveCanonicalClipName(clip.name);
    if (canonical && !this.canonicalActions[canonical]) {
      this.canonicalActions[canonical] = action;
    }
    return action;
  }

  /**
   * Allows dynamically attaching an extra lazy-loaded AnimationClip after initialization.
   */
  attachExtraClip(stateName, clip) {
    if (!this.mixer && this.bundle?.object) {
      this.mixer = new THREE.AnimationMixer(this.bundle.object);
    }
    return this.registerClip(clip, stateName);
  }

  setMovementState(isRunning) {
    if (this.isOneShot(this.state)) return;
    const next = isRunning ? 'Run' : 'Idle';
    if (next === this.state) return;
    this.transitionTo(next);
  }

  isOneShot(st) {
    return st === 'Attack_01' || st === 'Skill_01' || st === 'Skill_02' || st === 'Ultimate';
  }

  playAction(stateName, meta = {}) {
    const valid = STATE_DURATIONS[stateName] ? stateName : 'Attack_01';
    this.pendingActionMeta = { stateName: valid, ...meta };
    this.impactFired = false;
    this.transitionTo(valid);
  }

  resolveActionForState(nextState) {
    if (this.canonicalActions[nextState]) return this.canonicalActions[nextState];
    if (this.actions[nextState]) return this.actions[nextState];

    const fallbackOrder = {
      Attack_01: ['Attack_01', 'Basic_Attack', 'Skill_01'],
      Skill_01: ['Skill_01', 'Attack_01'],
      Skill_02: ['Skill_02', 'Skill_01', 'Attack_01'],
      Ultimate: ['Ultimate', 'Skill_02', 'Skill_01', 'Attack_01'],
      Run: ['Run', 'Idle'],
      Idle: ['Idle'],
    };
    for (const candidate of fallbackOrder[nextState] || [nextState]) {
      if (this.canonicalActions[candidate]) return this.canonicalActions[candidate];
      if (this.actions[candidate]) return this.actions[candidate];
    }
    return null;
  }

  transitionTo(nextState) {
    this.prevState = this.state;
    this.state = nextState;
    this.stateTime = 0;
    this.blendAlpha = 0;

    if (this.mixer && this.currentGlbAction) {
      const target = this.resolveActionForState(nextState);
      if (target) {
        if (target === this.currentGlbAction && this.isOneShot(nextState)) {
          target.reset().setLoop(THREE.LoopOnce, 1);
          target.clampWhenFinished = true;
          target.play();
        } else if (target !== this.currentGlbAction) {
          target.reset();
          target.enabled = true;
          if (this.isOneShot(nextState)) {
            target.setLoop(THREE.LoopOnce, 1);
            target.clampWhenFinished = true;
          } else {
            target.setLoop(THREE.LoopRepeat, Infinity);
          }
          target.play();
          this.currentGlbAction.crossFadeTo(target, BLEND_DURATION, true);
          this.currentGlbAction = target;
        }
      }
    }
  }

  update(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.time += clampedDt;
    this.stateTime += clampedDt;
    this.blendAlpha = Math.min(1, this.blendAlpha + clampedDt / BLEND_DURATION);

    if (this.mixer) {
      this.mixer.update(clampedDt);
      if (this.isOneShot(this.state)) {
        const clipDur = this.currentGlbAction?.getClip?.()?.duration;
        const dur = clipDur && clipDur > 0.15 ? clipDur : STATE_DURATIONS[this.state] || 0.7;
        if (!this.impactFired && this.stateTime / dur >= 0.4) {
          this.impactFired = true;
          this.onImpact?.(this.pendingActionMeta || { stateName: this.state });
        }
      }
      return;
    }

    if (!this.pivots) return;

    // One-shot progress & impact apex callback
    let p = 0;
    if (this.isOneShot(this.state)) {
      const dur = STATE_DURATIONS[this.state] || 0.7;
      p = Math.min(1, this.stateTime / dur);
      const impactFrac = this.state === 'Ultimate' ? 0.44 : 0.38;
      if (!this.impactFired && p >= impactFrac) {
        this.impactFired = true;
        this.onImpact?.(this.pendingActionMeta || { stateName: this.state });
      }
      if (p >= 1) {
        this.transitionTo('Idle');
        this.onActionEnd?.();
      }
    }

    const targetPose = this.computeTargetPose(this.state, this.time, p);
    const alpha = Math.min(1, clampedDt * 16 * (0.45 + 0.55 * this.blendAlpha));

    const isVol = this.isVolumetricPhotoRig;
    for (const [name, rot] of Object.entries(targetPose.rot)) {
      const bone = this.pivots[name];
      if (!bone) continue;
      let damp = 1.0;
      if (isVol) {
        if (name === 'pelvis' || name === 'spine' || name === 'chest' || name === 'head') {
          damp = 0.52;
        } else if (name.startsWith('hip') || name.startsWith('knee') || name.startsWith('ankle')) {
          damp = 0.42;
        } else {
          damp = 0.34;
        }
      }
      bone.rotation.x = lerpAngle(bone.rotation.x, rot[0] * damp, alpha);
      bone.rotation.y = lerpAngle(bone.rotation.y, rot[1] * damp, alpha);
      bone.rotation.z = lerpAngle(bone.rotation.z, rot[2] * damp, alpha);
    }

    const targetPelvisY = this.restPelvisY + (targetPose.pelvisY - 0.94);
    this.pivots.pelvis.position.y = lerpAngle(this.pivots.pelvis.position.y, targetPelvisY, alpha);
    this.pivots.pelvis.position.z = lerpAngle(this.pivots.pelvis.position.z, targetPose.pelvisZ, alpha);

    // Explosive weapon swing choreography on volumetric 3D rigged heroes
    if (isVol && (this.weaponPivotR || this.weaponPivotL)) {
      let wx = 0;
      let wy = 0;
      let wz = 0;
      if (this.isOneShot(this.state)) {
        const wind = p < 0.28 ? Math.sin((p / 0.28) * Math.PI * 0.5) : p < 0.58 ? 1 - (p - 0.28) / 0.30 : 0;
        const strike = p < 0.28 ? 0 : p < 0.58 ? Math.sin(((p - 0.28) / 0.30) * Math.PI * 0.5) : Math.pow(1 - (p - 0.58) / 0.42, 2);
        const mult = this.state === 'Ultimate' ? 1.35 : 1.0;
        wx = (-1.15 * wind + 1.35 * strike) * mult;
        wy = (-0.45 * wind + 0.85 * strike) * mult;
        wz = (-0.55 * wind + 0.72 * strike) * mult;
      } else if (this.state === 'Run') {
        wx = 0.25 + Math.sin(this.time * 10.5) * 0.22;
        wz = Math.cos(this.time * 10.5) * 0.14;
      } else {
        wx = Math.sin(this.time * 2.4) * 0.08;
        wz = Math.cos(this.time * 1.4) * 0.06;
      }
      if (this.weaponPivotR) {
        this.weaponPivotR.rotation.x = lerpAngle(this.weaponPivotR.rotation.x, wx, alpha);
        this.weaponPivotR.rotation.y = lerpAngle(this.weaponPivotR.rotation.y, wy, alpha);
        this.weaponPivotR.rotation.z = lerpAngle(this.weaponPivotR.rotation.z, wz, alpha);
      }
      if (this.weaponPivotL) {
        this.weaponPivotL.rotation.x = lerpAngle(this.weaponPivotL.rotation.x, wx * 0.8, alpha);
        this.weaponPivotL.rotation.y = lerpAngle(this.weaponPivotL.rotation.y, -wy * 0.8, alpha);
        this.weaponPivotL.rotation.z = lerpAngle(this.weaponPivotL.rotation.z, -wz * 0.8, alpha);
      }
    }

    // Secondary mechanical/elemental animations (gears, crystal wings, orbiting orbs, capes, drones)
    this.updateSecondaryParts(clampedDt);
  }

  updateSecondaryParts(dt) {
    if (!this.animParts) return;
    const t = this.time;
    const boost = this.isOneShot(this.state) ? 2.6 : 1.0;

    for (const g of this.animParts.gears) {
      g.obj.rotation.z += dt * 1.4 * g.dir * boost;
    }
    for (const w of this.animParts.wings) {
      w.obj.rotation.y = w.side * (0.28 + Math.sin(t * 5.2 * boost) * 0.24);
    }
    for (const orb of this.animParts.orbiters) {
      orb.rotation.y += dt * 1.65 * boost;
      orb.position.y = 0.12 + Math.sin(t * 2.8) * 0.06;
    }
    for (const c of this.animParts.capes) {
      c.rotation.x = (this.state === 'Run' ? 0.36 : 0.14) + Math.sin(t * 3.8) * 0.06;
    }
    for (const d of this.animParts.drones) {
      d.position.y = 0.46 + Math.sin(t * 4.2) * 0.08;
      d.rotation.y += dt * 2.1;
    }
  }

  computeTargetPose(st, t, p) {
    const style = this.spec?.combat?.style || 'melee_slash';
    const rot = {
      pelvis: [0, 0, 0],
      spine: [0, 0, 0],
      chest: [0, 0, 0],
      head: [0, 0, 0],
      shoulderL: [0.1, 0, 0.14],
      elbowL: [-0.35, 0, 0],
      handL: [0, 0, 0],
      shoulderR: [0.1, 0, -0.14],
      elbowR: [-0.35, 0, 0],
      handR: [0, 0, 0],
      hipL: [0, 0, 0.04],
      kneeL: [0.05, 0, 0],
      ankleL: [0, 0, 0],
      hipR: [0, 0, -0.04],
      kneeR: [0.05, 0, 0],
      ankleR: [0, 0, 0],
    };
    let pelvisY = 0.94;
    let pelvisZ = 0;

    if (st === 'Idle') {
      const b = Math.sin(t * 2.4);
      const sw = Math.sin(t * 1.2);
      pelvisY = 0.94 + b * 0.018;
      rot.spine = [b * 0.035, sw * 0.08, 0];
      rot.chest = [b * 0.04, sw * 0.06, 0];
      rot.head = [-b * 0.03, -sw * 0.12, Math.sin(t * 1.6) * 0.03];
      rot.shoulderR = [-0.28 + b * 0.05, 0.1, -0.22];
      rot.elbowR = [-0.62, 0, 0];
      rot.shoulderL = [0.08 - b * 0.04, -0.1, 0.22];
      rot.elbowL = [-0.48, 0, 0];

      if (style === 'ranged_rifle') {
        rot.shoulderR = [-0.85, 0.22, -0.12];
        rot.elbowR = [-0.55, 0, 0];
        rot.shoulderL = [-0.75, -0.35, 0.15];
        rot.elbowL = [-0.65, 0, 0];
      } else if (style === 'ranged_bow') {
        rot.spine = [0, 0.35, 0];
        rot.head = [0, -0.32, 0];
        rot.shoulderL = [-1.15, 0.2, 0.18];
        rot.elbowL = [-0.2, 0, 0];
        rot.shoulderR = [-0.8, -0.2, -0.18];
        rot.elbowR = [-0.95, 0, 0];
      }
      return { rot, pelvisY, pelvisZ };
    }

    if (st === 'Run') {
      const cyc = t * 10.5;
      const s = Math.sin(cyc);
      const c = Math.cos(cyc);
      pelvisY = 0.91 + Math.abs(c) * 0.065;
      rot.pelvis = [0.12, s * 0.16, 0];
      rot.spine = [0.16, -s * 0.18, 0];
      rot.chest = [0.08, -s * 0.14, 0];
      rot.head = [-0.18, s * 0.1, 0];
      rot.hipL = [s * 0.68, 0, 0.04];
      rot.kneeL = [Math.max(0.08, -c * 0.72), 0, 0];
      rot.hipR = [-s * 0.68, 0, -0.04];
      rot.kneeR = [Math.max(0.08, c * 0.72), 0, 0];
      rot.shoulderL = [-s * 0.58, 0, 0.22];
      rot.elbowL = [-0.72, 0, 0];
      rot.shoulderR = [s * 0.58 - 0.18, 0, -0.22];
      rot.elbowR = [-0.72, 0, 0];
      return { rot, pelvisY, pelvisZ };
    }

    // 3-PHASE ANATOMICAL COMBAT CHOREOGRAPHY:
    // Phase 1 (0.00..0.28): Anticipation (coil hips/shoulders back)
    // Phase 2 (0.28..0.58): Explosive Strike (snap forward, extend arm/weapon)
    // Phase 3 (0.58..1.00): Smooth Recovery
    let phaseWind = 0;
    let phaseStrike = 0;
    if (p < 0.28) {
      phaseWind = Math.sin((p / 0.28) * Math.PI * 0.5);
    } else if (p < 0.58) {
      const k = (p - 0.28) / 0.30;
      phaseWind = 1 - k;
      phaseStrike = Math.sin(k * Math.PI * 0.5);
    } else {
      const k = 1 - (p - 0.58) / 0.42;
      phaseStrike = k * k;
    }

    const isUlt = st === 'Ultimate';
    const isS2 = st === 'Skill_02';
    const amp = isUlt ? 1.42 : st === 'Skill_01' || isS2 ? 1.18 : 1.0;

    if (style === 'caster_staff') {
      // Raise staff skyward -> unleash magical pulse forward
      pelvisY = 0.94 + (isUlt ? Math.sin(p * Math.PI) * 0.28 : phaseStrike * 0.06);
      rot.spine = [-0.18 * phaseWind + 0.22 * phaseStrike, -0.3 * phaseWind + 0.35 * phaseStrike, 0];
      rot.shoulderR = [-2.1 * phaseWind - 1.25 * phaseStrike, 0.15, -0.25 * amp];
      rot.elbowR = [-0.25, 0, 0];
      rot.shoulderL = [-1.45 * phaseWind - 0.9 * phaseStrike, -0.2, 0.35];
      rot.elbowL = [-0.45, 0, 0];
      return { rot, pelvisY, pelvisZ };
    }

    if (style === 'ranged_rifle' || style === 'ranged_bow') {
      // Aim steady -> crisp shoulder kickback recoil / bow release
      pelvisZ = -0.14 * phaseStrike;
      rot.spine = [0.06 * phaseWind - 0.18 * phaseStrike, style === 'ranged_bow' ? 0.42 : 0.18, 0];
      rot.head = [0.04, style === 'ranged_bow' ? -0.38 : -0.15, 0];
      rot.shoulderL = [-1.35 - 0.22 * phaseStrike, 0.15, 0.15];
      rot.elbowL = [-0.15, 0, 0];
      rot.shoulderR = [-1.2 - 0.32 * phaseStrike, -0.18, -0.15];
      rot.elbowR = [style === 'ranged_bow' ? -1.45 * phaseWind - 0.35 * phaseStrike : -0.55, 0, 0];
      return { rot, pelvisY, pelvisZ };
    }

    // Melee / Dual-wield / Heavy slam choreography
    if (isUlt) {
      // Heroic high leap + earth-shattering slam!
      const leap = p < 0.46 ? Math.sin((p / 0.46) * Math.PI * 0.85) : 0;
      pelvisY = 0.94 + leap * 0.62 - phaseStrike * 0.16;
      pelvisZ = phaseStrike * 0.26;
      rot.pelvis = [0.22 * phaseStrike, -0.45 * phaseWind + 0.55 * phaseStrike, 0];
      rot.spine = [-0.35 * phaseWind + 0.52 * phaseStrike, -0.4 * phaseWind + 0.5 * phaseStrike, 0];
      rot.chest = [-0.22 * phaseWind + 0.32 * phaseStrike, -0.25 * phaseWind + 0.3 * phaseStrike, 0];
      rot.shoulderR = [-2.55 * phaseWind + 0.55 * phaseStrike, 0.35 * phaseStrike, -0.42];
      rot.elbowR = [-0.35 * phaseWind - 0.15 * phaseStrike, 0, 0];
      rot.shoulderL = [-2.1 * phaseWind + 0.45 * phaseStrike, -0.3, 0.45];
      rot.elbowL = [-0.45, 0, 0];
      rot.hipL = [-0.45 * leap + 0.35 * phaseStrike, 0, 0.08];
      rot.kneeL = [0.65 * leap + 0.45 * phaseStrike, 0, 0];
      rot.hipR = [0.3 * leap - 0.38 * phaseStrike, 0, -0.08];
      rot.kneeR = [0.4 * leap + 0.45 * phaseStrike, 0, 0];
    } else {
      // Crisp horizontal / diagonal cleave or thrust
      pelvisY = 0.94 - 0.05 * phaseWind + 0.04 * phaseStrike;
      pelvisZ = -0.08 * phaseWind + 0.18 * phaseStrike;
      rot.pelvis = [0.06 * phaseStrike, -0.52 * phaseWind + 0.68 * phaseStrike, 0];
      rot.spine = [-0.14 * phaseWind + 0.28 * phaseStrike, -0.42 * phaseWind + 0.55 * phaseStrike, 0];
      rot.head = [-0.08 * phaseStrike, -0.35 * phaseStrike, 0];
      rot.shoulderR = [-1.85 * phaseWind - 0.15 * phaseStrike, -0.5 * phaseWind + 1.15 * phaseStrike, -0.42 * amp];
      rot.elbowR = [-0.85 * phaseWind - 0.15 * phaseStrike, 0, 0];
      rot.handR = [0.35 * phaseStrike, 0, 0];
      if (style === 'dual_melee' || isS2) {
        rot.shoulderL = [-1.65 * phaseWind + 0.15 * phaseStrike, 0.5 * phaseWind - 1.05 * phaseStrike, 0.42 * amp];
        rot.elbowL = [-0.65 * phaseWind - 0.15 * phaseStrike, 0, 0];
      } else {
        rot.shoulderL = [0.22 * phaseWind - 0.42 * phaseStrike, -0.25, 0.32];
        rot.elbowL = [-0.75, 0, 0];
      }
      rot.hipL = [-0.28 * phaseStrike, 0, 0.06];
      rot.hipR = [0.34 * phaseStrike, 0, -0.06];
    }

    return { rot, pelvisY, pelvisZ };
  }
}

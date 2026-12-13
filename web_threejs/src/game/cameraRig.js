import * as THREE from 'three';
import { MatchPhase } from './constants.js';

// Sunlit Tabletop Diorama Camera Rig:
// Subtle telephoto FOV (36 deg) tilted at ~50 deg for an unmistakable physical papercraft miniature look,
// with smooth aim & velocity look-ahead, trauma shake, title showcase orbit, and debug overview pose!

const CAM_OFFSET = new THREE.Vector3(0.0, 23.5, 18.8);

export class CameraRig {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(36, aspect, 0.5, 160);
    this.camera.name = 'DioramaCamera';
    this.targetFighter = null;

    this._trauma = 0;
    this._shakeTime = 0;
    this._orbitTime = 0;
    this._focusPos = new THREE.Vector3();
    this._aimLead = new THREE.Vector3();
    this._velLead = new THREE.Vector3();
    this._overviewOverride = false;

    this._applyShowcasePose(0);
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  addTrauma(amount) {
    this._trauma = Math.max(0, Math.min(1, this._trauma + amount));
  }

  setOverviewMode(enabled) {
    this._overviewOverride = Boolean(enabled);
    if (this._overviewOverride) {
      this.camera.position.set(0, 43.0, 43.0);
      this.camera.lookAt(0, 0.0, 2.4);
    }
  }

  snapToPlayer() {
    this._overviewOverride = false;
    if (!this.targetFighter) return;
    this._aimLead.set(0, 0, 0);
    this._velLead.set(0, 0, 0);
    this._clampedFocus(this.targetFighter.position, this._focusPos);
    this.camera.position.copy(this._focusPos).add(CAM_OFFSET);
    this.camera.lookAt(this._focusPos);
  }

  _clampedFocus(p, out) {
    out.set(
      Math.max(-10.8, Math.min(10.8, p.x)),
      0,
      Math.max(-5.2, Math.min(5.2, p.z))
    );
    return out;
  }

  _applyShowcasePose(t) {
    const ang = Math.sin(t * 0.16) * 0.42;
    const camX = Math.sin(ang) * 12.0;
    const camY = 25.0 + Math.cos(t * 0.25) * 1.4;
    const camZ = 24.5 * Math.cos(ang);
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(0, 0.5, 0);
  }

  update(dt, phase) {
    this._trauma = Math.max(0, this._trauma - dt * 2.5);
    this._shakeTime += dt;

    if (this._overviewOverride) {
      this.camera.position.set(0, 43.0, 43.0);
      this.camera.lookAt(0, 0.0, 2.4);
      return;
    }

    if (phase === MatchPhase.TITLE) {
      this._orbitTime += dt;
      this._applyShowcasePose(this._orbitTime);
      return;
    }

    if (this.targetFighter) {
      const f = this.targetFighter;
      const desiredAim = new THREE.Vector3();
      const aLen = Math.hypot(f.aimDir.x, f.aimDir.z);
      if (aLen > 0.01) {
        desiredAim.set((f.aimDir.x / aLen) * 1.55, 0, (f.aimDir.z / aLen) * 1.55);
      }
      const desiredVel = new THREE.Vector3(f.velocity.x * 0.16, 0, f.velocity.z * 0.16);

      this._aimLead.lerp(desiredAim, 1 - Math.exp(-5.2 * dt));
      this._velLead.lerp(desiredVel, 1 - Math.exp(-4.5 * dt));

      const rawDesired = new THREE.Vector3(
        f.position.x + this._aimLead.x + this._velLead.x,
        0,
        f.position.z + this._aimLead.z + this._velLead.z
      );
      const clamped = this._clampedFocus(rawDesired, new THREE.Vector3());
      this._focusPos.lerp(clamped, 1 - Math.exp(-8.5 * dt));
    }

    const shakeVal = this._trauma * this._trauma * 0.55;
    const sx = (Math.sin(this._shakeTime * 47.0) * 0.65 + Math.cos(this._shakeTime * 73.0) * 0.35) * shakeVal;
    const sy = Math.sin(this._shakeTime * 59.0) * shakeVal * 0.35;
    const sz = (Math.cos(this._shakeTime * 41.0) * 0.65 + Math.sin(this._shakeTime * 67.0) * 0.35) * shakeVal;

    this.camera.position.set(
      this._focusPos.x + CAM_OFFSET.x + sx,
      this._focusPos.y + CAM_OFFSET.y + sy,
      this._focusPos.z + CAM_OFFSET.z + sz
    );
    this.camera.lookAt(this._focusPos);
  }
}

import { PALETTE } from '../game/constants.js';

// HUGE, super-comfortable Multi-Touch Paper-Craft Virtual Wheel (Move & Manual Aim/Fire).
// Tracks pointerId globally on window so thumbs NEVER stick or collide!
// On the Aim wheel: measures displacement from exact _touchOrigin so touching anywhere never jumps,
// with adaptive angular low-pass damping for ultra-steady manual aim!

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class PaperWheelJoystick {
  constructor(opts) {
    this.isAimStick = Boolean(opts.isAimStick);
    this.accentColor = opts.accentColor || (this.isAimStick ? PALETTE.GOLD : PALETTE.RED_PRIMARY);
    this.deadzone = opts.deadzone ?? (this.isAimStick ? 0.06 : 0.08);
    this.manualDragThresholdPx = opts.manualDragThresholdPx ?? 10.0;
    this.followThumb = opts.followThumb ?? !this.isAimStick;
    this.aimSensitivity = Number.isFinite(Number(opts.aimSensitivity)) ? Number(opts.aimSensitivity) : 1.0;
    this.onChange = opts.onChange || (() => {});
    this.onPress = opts.onPress || (() => {});

    this.pointerId = null;
    this.isPressed = false;
    this.isManualAiming = false;
    this.isOnTarget = false;
    this.outputX = 0;
    this.outputY = 0;

    this._touchOrigin = { x: 0, y: 0 };
    this._baseOffset = { x: 0, y: 0 };
    this._knobOffset = { x: 0, y: 0 };
    this._smoothedDir = { x: 0, y: 0 };
    this._rawDir = { x: 0, y: 0 };
    this._rawDist = 0;
    this._pulseTime = 0;

    this.zoneEl = document.createElement('div');
    this.zoneEl.className = `wheel-zone ${this.isAimStick ? 'wheel-zone--right' : 'wheel-zone--left'}`;
    this.zoneEl.dataset.wheelZone = this.isAimStick ? 'aim' : 'move';

    this.visualEl = document.createElement('div');
    this.visualEl.className = 'wheel-visual';
    this.visualEl.dataset.role = this.isAimStick ? 'aim-wheel' : 'move-wheel';
    this.zoneEl.appendChild(this.visualEl);

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'wheel-canvas';
    this.visualEl.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onWindowPointerMove = this._onWindowPointerMove.bind(this);
    this._onWindowPointerUp = this._onWindowPointerUp.bind(this);
    this._onResize = this._onResize.bind(this);

    this.zoneEl.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onWindowPointerMove);
    window.addEventListener('pointerup', this._onWindowPointerUp);
    window.addEventListener('pointercancel', this._onWindowPointerUp);
    window.addEventListener('resize', this._onResize);

    this._cachedSize = 176;
    this._syncCanvasSize();
    this.draw();
  }

  get element() {
    return this.zoneEl;
  }

  getDiameterPx() {
    const rect = this.visualEl.getBoundingClientRect();
    return rect.width > 10 ? rect.width : this._cachedSize;
  }

  setAimSensitivity(val) {
    const n = Number(val);
    if (Number.isFinite(n) && n > 0) {
      this.aimSensitivity = Math.max(0.5, Math.min(2.0, n));
    }
  }

  refreshLayout() {
    this._syncCanvasSize();
    this.draw();
  }

  setAimFeedback(onTarget) {
    if (this.isOnTarget !== onTarget) {
      this.isOnTarget = onTarget;
      this.draw();
    }
  }

  reset() {
    this.pointerId = null;
    this.isPressed = false;
    this.isManualAiming = false;
    this.outputX = 0;
    this.outputY = 0;
    this._baseOffset.x = 0;
    this._baseOffset.y = 0;
    this._knobOffset.x = 0;
    this._knobOffset.y = 0;
    this._smoothedDir.x = 0;
    this._smoothedDir.y = 0;
    this._rawDir.x = 0;
    this._rawDir.y = 0;
    this._rawDist = 0;
    this.onChange(0, 0, false);
    this.draw();
  }

  _syncCanvasSize() {
    const rect = this.visualEl.getBoundingClientRect();
    const size = rect.width > 10 ? rect.width : 176;
    this._cachedSize = size;
    const totalCss = Math.round(size + 40);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(totalCss * dpr);
    if (this.canvas.width !== w || this.canvas.height !== w) {
      this.canvas.width = w;
      this.canvas.height = w;
    }
  }

  _onResize() {
    this._syncCanvasSize();
    this.draw();
  }

  _getCenterClient() {
    const rect = this.visualEl.getBoundingClientRect();
    return {
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
      radius: Math.max(68, rect.width * 0.5 - 4),
    };
  }

  _onPointerDown(e) {
    if (this.pointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    this._syncCanvasSize();
    this.pointerId = e.pointerId;
    this.isPressed = true;
    this.isManualAiming = false;
    this._touchOrigin.x = e.clientX;
    this._touchOrigin.y = e.clientY;
    this._knobOffset.x = 0;
    this._knobOffset.y = 0;
    this._smoothedDir.x = 0;
    this._smoothedDir.y = 0;
    this._rawDir.x = 0;
    this._rawDir.y = 0;
    this._rawDist = 0;
    this.outputX = 0;
    this.outputY = 0;

    const { cx, cy } = this._getCenterClient();
    const maxShift = 18;
    this._baseOffset.x = Math.max(-maxShift, Math.min(maxShift, e.clientX - cx));
    this._baseOffset.y = Math.max(-maxShift, Math.min(maxShift, e.clientY - cy));

    this.onPress();
    this._updateDrag(e.clientX, e.clientY);
  }

  _onWindowPointerMove(e) {
    if (this.pointerId === null || e.pointerId !== this.pointerId) return;
    e.preventDefault();
    this._updateDrag(e.clientX, e.clientY);
  }

  _onWindowPointerUp(e) {
    if (this.pointerId === null || e.pointerId !== this.pointerId) return;
    e.preventDefault();
    this.reset();
  }

  _updateDrag(clientX, clientY) {
    const { cx, cy, radius } = this._getCenterClient();
    const maxR = radius;

    if (this.isAimStick) {
      // Measure displacement strictly from initial touch origin so touching edge never snaps aim!
      const rawX = clientX - this._touchOrigin.x;
      const rawY = clientY - this._touchOrigin.y;
      const rawDist = Math.hypot(rawX, rawY);
      this._rawDist = rawDist;
      const sens = Math.max(0.5, Math.min(2.0, this.aimSensitivity || 1.0));
      const effDist = rawDist * sens;
      const thresh = this.manualDragThresholdPx;

      if (!this.isManualAiming && effDist >= thresh) {
        this.isManualAiming = true;
      } else if (this.isManualAiming && effDist < thresh * 0.60) {
        this.isManualAiming = false;
      }

      if (!this.isManualAiming) {
        this._knobOffset.x = rawX * 0.55;
        this._knobOffset.y = rawY * 0.55;
        this._smoothedDir.x = 0;
        this._smoothedDir.y = 0;
        this._rawDir.x = 0;
        this._rawDir.y = 0;
        this.outputX = 0;
        this.outputY = 0;
      } else {
        const tx = rawX / Math.max(rawDist, 0.001);
        const ty = rawY / Math.max(rawDist, 0.001);
        this._rawDir.x = tx;
        this._rawDir.y = ty;

        if (this._smoothedDir.x * this._smoothedDir.x + this._smoothedDir.y * this._smoothedDir.y < 0.01) {
          this._smoothedDir.x = tx;
          this._smoothedDir.y = ty;
        } else {
          const curAng = Math.atan2(this._smoothedDir.y, this._smoothedDir.x);
          const tgtAng = Math.atan2(ty, tx);
          let angDiff = Math.abs(((tgtAng - curAng + Math.PI) % (Math.PI * 2)) - Math.PI);
          if (angDiff > Math.PI) angDiff = Math.PI * 2 - angDiff;
          const tNorm = Math.max(0, Math.min(1, (angDiff - 0.04) / (0.42 - 0.04)));
          const blendBase = 0.34 + (0.86 - 0.34) * tNorm;
          const blend = Math.max(0.20, Math.min(0.96, blendBase * (0.70 + 0.30 * sens)));
          const newAng = lerpAngle(curAng, tgtAng, blend);
          this._smoothedDir.x = Math.cos(newAng);
          this._smoothedDir.y = Math.sin(newAng);
        }

        const clampedLen = Math.min(rawDist, maxR);
        this._knobOffset.x = this._smoothedDir.x * clampedLen;
        this._knobOffset.y = this._smoothedDir.y * clampedLen;

        const mag = Math.max(
          0.32,
          Math.min(1.0, (effDist - thresh * 0.45) / Math.max(1.0, maxR - thresh * 0.45))
        );
        this.outputX = this._smoothedDir.x * mag;
        this.outputY = this._smoothedDir.y * mag;
      }

      this.onChange(this.outputX, this.outputY, this.isPressed);
      this.draw();
      return;
    }

    // Left movement wheel with gentle thumb-follow recentering
    let baseX = cx + this._baseOffset.x;
    let baseY = cy + this._baseOffset.y;
    let dx = clientX - baseX;
    let dy = clientY - baseY;
    let dist = Math.hypot(dx, dy);

    const followLimit = maxR * 1.12;
    if (this.followThumb && dist > followLimit && dist > 0.001) {
      const nx = dx / dist;
      const ny = dy / dist;
      const newBaseX = clientX - nx * followLimit;
      const newBaseY = clientY - ny * followLimit;
      const maxShift = 20;
      this._baseOffset.x = Math.max(-maxShift, Math.min(maxShift, newBaseX - cx));
      this._baseOffset.y = Math.max(-maxShift, Math.min(maxShift, newBaseY - cy));
      baseX = cx + this._baseOffset.x;
      baseY = cy + this._baseOffset.y;
      dx = clientX - baseX;
      dy = clientY - baseY;
      dist = Math.hypot(dx, dy);
    }

    if (dist > maxR && dist > 0.001) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
      dist = maxR;
    }
    this._knobOffset.x = dx;
    this._knobOffset.y = dy;

    const norm = dist / maxR;
    if (norm < this.deadzone) {
      this.outputX = 0;
      this.outputY = 0;
    } else {
      const scaled = Math.min(1.0, (norm - this.deadzone) / (1.0 - this.deadzone));
      this.outputX = (dx / Math.max(dist, 0.001)) * scaled;
      this.outputY = (dy / Math.max(dist, 0.001)) * scaled;
    }

    this.onChange(this.outputX, this.outputY, this.isPressed);
    this.draw();
  }

  update(dt) {
    if (!this.isAimStick) return;
    if (this.isPressed && this.isManualAiming) {
      const rawSq = this._rawDir.x * this._rawDir.x + this._rawDir.y * this._rawDir.y;
      const smSq = this._smoothedDir.x * this._smoothedDir.x + this._smoothedDir.y * this._smoothedDir.y;
      if (rawSq > 0.5 && smSq > 0.5) {
        const curAng = Math.atan2(this._smoothedDir.y, this._smoothedDir.x);
        const tgtAng = Math.atan2(this._rawDir.y, this._rawDir.x);
        const sens = Math.max(0.5, Math.min(2.0, this.aimSensitivity || 1.0));
        const settle = 1 - Math.exp(-22.0 * sens * dt);
        const newAng = lerpAngle(curAng, tgtAng, settle);
        this._smoothedDir.x = Math.cos(newAng);
        this._smoothedDir.y = Math.sin(newAng);

        const maxR = Math.max(68, this._cachedSize * 0.5 - 4);
        const clampedLen = Math.min(this._rawDist, maxR);
        this._knobOffset.x = this._smoothedDir.x * clampedLen;
        this._knobOffset.y = this._smoothedDir.y * clampedLen;
        const thresh = this.manualDragThresholdPx;
        const effDist = this._rawDist * sens;
        const mag = Math.max(
          0.32,
          Math.min(1.0, (effDist - thresh * 0.45) / Math.max(1.0, maxR - thresh * 0.45))
        );
        this.outputX = this._smoothedDir.x * mag;
        this.outputY = this._smoothedDir.y * mag;
        this.onChange(this.outputX, this.outputY, this.isPressed);
      }
    }
    if (this.isPressed || this.isOnTarget) {
      this._pulseTime += dt;
      this.draw();
    }
  }

  draw() {
    this._syncCanvasSize();
    const ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = this._cachedSize;
    const pad = 20;
    const totalCss = cssSize + pad * 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, totalCss, totalCss);

    const cx = pad + cssSize * 0.5 + (this.isPressed ? this._baseOffset.x : 0);
    const cy = pad + cssSize * 0.5 + (this.isPressed ? this._baseOffset.y : 0);
    const maxR = cssSize * 0.5 - 4;
    const knobR = Math.max(30, Math.min(38, cssSize * 0.215)); // Big tactile ~66–74px thumb puck!
    const baseAlpha = this.isPressed ? 0.96 : 0.78;
    const ringCol = this.isAimStick && this.isOnTarget ? PALETTE.RED_PRIMARY : this.accentColor;

    // 1. Soft warm tabletop shadow under cardstock ring
    ctx.beginPath();
    ctx.arc(cx, cy + 5, maxR + 3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(28, 18, 10, ${0.24 * baseAlpha})`;
    ctx.fill();

    // 2. Outer die-cut white paper ring + warm translucent cream core
    ctx.beginPath();
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(246, 239, 224, ${0.38 * baseAlpha})`;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = `rgba(252, 249, 242, ${0.95 * baseAlpha})`;
    ctx.stroke();

    if (this.isAimStick) {
      // Glowing active fire halo when pressed / aiming / on target
      if (this.isPressed || this.isOnTarget) {
        const pulse = 0.5 + 0.5 * Math.sin(this._pulseTime * (this.isOnTarget ? 9.5 : 6.0));
        const haloR = maxR + (this.isOnTarget || this.isManualAiming ? 5.5 + pulse * 3.0 : 3.5);
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.lineWidth = this.isOnTarget || this.isManualAiming ? 4.2 : 3.0;
        ctx.strokeStyle = this.isOnTarget
          ? `rgba(232, 74, 67, ${0.84 + 0.14 * pulse})`
          : `rgba(242, 183, 56, ${0.74 + 0.18 * pulse})`;
        ctx.stroke();
      }

      // Dashed inner fire-threshold ring
      const fireR = maxR * 0.52;
      ctx.save();
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, fireR, 0, Math.PI * 2);
      ctx.lineWidth = this.isManualAiming ? 2.8 : 2.1;
      ctx.strokeStyle = this.isOnTarget
        ? 'rgba(232, 74, 67, 0.92)'
        : this.isManualAiming
          ? 'rgba(242, 183, 56, 0.90)'
          : `rgba(242, 183, 56, ${0.52 * baseAlpha})`;
      ctx.stroke();
      ctx.restore();

      // 8-way compass tick marks
      for (let k = 0; k < 8; k++) {
        const ang = k * Math.PI * 0.25;
        const isCard = k % 2 === 0;
        const r0 = maxR - (isCard ? 14 : 9);
        const r1 = maxR - 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.lineWidth = isCard ? 3.2 : 2.0;
        ctx.strokeStyle = ringCol;
        ctx.globalAlpha = (isCard ? 0.85 : 0.54) * baseAlpha;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Directional manual aim line, arc highlight & outer pointer triangle
      const outLen = Math.hypot(this.outputX, this.outputY);
      if (this.isPressed && outLen > 0.08) {
        const ang = Math.atan2(this.outputY, this.outputX);
        const dialCol = this.isOnTarget ? PALETTE.RED_PRIMARY : '#EE6B38';

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * (maxR - 2), cy + Math.sin(ang) * (maxR - 2));
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = dialCol;
        ctx.globalAlpha = 0.5;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.beginPath();
        ctx.arc(cx, cy, maxR, ang - 0.30, ang + 0.30);
        ctx.lineWidth = 5.5;
        ctx.strokeStyle = dialCol;
        ctx.stroke();

        const tipX = cx + Math.cos(ang) * (maxR + 14);
        const tipY = cy + Math.sin(ang) * (maxR + 14);
        const lX = cx + Math.cos(ang - 0.16) * (maxR - 2);
        const lY = cy + Math.sin(ang - 0.16) * (maxR - 2);
        const rX = cx + Math.cos(ang + 0.16) * (maxR - 2);
        const rY = cy + Math.sin(ang + 0.16) * (maxR - 2);
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(lX, lY);
        ctx.lineTo(rX, rY);
        ctx.closePath();
        ctx.fillStyle = dialCol;
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = PALETTE.PAPER_WHITE;
        ctx.stroke();
      }
    } else {
      // Movement wheel stitched inner guide ring + 4 cardinal notches
      ctx.save();
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.66, 0, Math.PI * 2);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = `rgba(232, 74, 67, ${0.56 * baseAlpha})`;
      ctx.stroke();
      ctx.restore();

      for (let k = 0; k < 4; k++) {
        const ang = k * Math.PI * 0.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * (maxR - 13), cy + Math.sin(ang) * (maxR - 13));
        ctx.lineTo(cx + Math.cos(ang) * (maxR - 3), cy + Math.sin(ang) * (maxR - 3));
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = `rgba(232, 74, 67, ${0.78 * baseAlpha})`;
        ctx.stroke();
      }
    }

    // 3. Raised tactile cream cardstock thumb puck!
    const kx = cx + this._knobOffset.x;
    const ky = cy + this._knobOffset.y;
    ctx.beginPath();
    ctx.arc(kx, ky + 4, knobR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(28, 18, 10, 0.32)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(kx, ky, knobR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(246, 239, 224, 0.97)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = ringCol;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(kx, ky, knobR * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = ringCol;
    ctx.globalAlpha = this.isPressed ? 1.0 : 0.82;
    ctx.fill();
    ctx.globalAlpha = 1;

    if (this.isAimStick) {
      const cr = knobR * 0.28;
      ctx.beginPath();
      ctx.moveTo(kx - cr, ky);
      ctx.lineTo(kx + cr, ky);
      ctx.moveTo(kx, ky - cr);
      ctx.lineTo(kx, ky + cr);
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = PALETTE.PAPER_WHITE;
      ctx.stroke();

      if (this.isManualAiming || this.isOnTarget) {
        ctx.beginPath();
        ctx.arc(kx, ky, knobR * 0.68, 0, Math.PI * 2);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = ringCol;
        ctx.globalAlpha = this.isOnTarget ? 0.9 : 0.6;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.beginPath();
      ctx.arc(kx, ky, 6, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.PAPER_WHITE;
      ctx.fill();
    }
  }
}

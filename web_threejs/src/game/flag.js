import * as THREE from 'three';
import {
  ARENA_HALF_W,
  ARENA_HALF_D,
  FLAG_AUTO_RETURN_TIME,
  FlagState,
  PALETTE,
  Team,
  getTeamColor,
  getTeamName,
} from './constants.js';
import { audioEngine } from './audio.js';

// Interactive Paper-Craft CTF Flag loading Blender flag_entity.glb with
// custom onBeforeCompile vertex-wave flutter + stitched chevron stripe on FlagPennant!

export class FlagEntity {
  constructor(scene, assets, team, homePos, callbacks) {
    this.scene = scene;
    this.assets = assets;
    this.team = team;
    this.homePosition = new THREE.Vector3(homePos[0], homePos[1], homePos[2]);
    this.callbacks = callbacks || {};

    this.state = FlagState.AT_BASE;
    this.carrier = null;
    this.dropTimer = 0;
    this._bobTime = 0;
    this._shaderUniforms = { uTime: { value: 0 } };

    this.group = new THREE.Group();
    this.group.name = team === Team.RED ? 'CoralFlag' : 'CobaltFlag';
    this.group.position.copy(this.homePosition);
    this.scene.add(this.group);

    this._visualRoot = null;
    this._beaconRing = null;
    this._buildVisual();
    this.resetToBase(false);
  }

  _buildVisual() {
    const model = this.assets.cloneModel('flag_entity.glb');
    if (model) {
      this._visualRoot = model;
      this.group.add(model);
      this.assets.applyPaperMaterials(model, this.team, false);

      // Upgrade FlagPennant with animated vertex-wave flutter + crisp team chevron!
      const pennant = model.getObjectByName('FlagPennant');
      if (pennant && pennant.isMesh) {
        const flagCol = new THREE.Color(getTeamColor(this.team));
        const stripeCol = new THREE.Color(PALETTE.PAPER_WHITE);
        const paperTex = this.assets.getTexture('paper_grain_albedo.png');
        const paperNorm = this.assets.getTexture('paper_grain_normal.png');
        const fmat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: paperTex,
          normalMap: paperNorm,
          normalScale: new THREE.Vector2(0.42, 0.42),
          roughness: 0.84,
          metalness: 0.0,
          side: THREE.DoubleSide,
          envMapIntensity: 0.40,
        });

        const uTime = this._shaderUniforms.uTime;
        fmat.onBeforeCompile = (shader) => {
          shader.uniforms.uTime = uTime;
          shader.uniforms.uFlagColor = { value: flagCol };
          shader.uniforms.uStripeColor = { value: stripeCol };

          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
              uniform float uTime;
              varying vec2 vFlagUv;`
            )
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>
              vFlagUv = uv;
              float pin = clamp(uv.x, 0.0, 1.0);
              float w1 = sin(uTime * 4.8 - pin * 6.2 + uv.y * 1.4);
              float w2 = cos(uTime * 7.9 - pin * 9.5) * 0.35;
              transformed.z += (w1 + w2) * 0.14 * pow(pin, 1.35);
              transformed.y += sin(uTime * 3.8 - pin * 4.0) * 0.03 * pin;`
            );

          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
              uniform vec3 uFlagColor;
              uniform vec3 uStripeColor;
              varying vec2 vFlagUv;`
            )
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              float fBorder = step(0.90, vFlagUv.y) + step(vFlagUv.y, 0.10) + step(vFlagUv.x, 0.06);
              float fChev = smoothstep(0.06, 0.04, abs(vFlagUv.x - 0.36 - abs(vFlagUv.y - 0.5) * 0.28));
              float fPat = clamp(fBorder + fChev, 0.0, 1.0);
              vec3 fCol = mix(uFlagColor, uStripeColor, fPat * 0.92);
              diffuseColor.rgb *= fCol;`
            );
        };
        fmat.customProgramCacheKey = () => `ctf_flag_flutter_${this.team}`;
        pennant.material = fmat;
      }
    }

    // Ground highlight beacon ring
    const tor = new THREE.TorusGeometry(1.06, 0.11, 10, 30);
    tor.rotateX(Math.PI * 0.5);
    const col = new THREE.Color(getTeamColor(this.team)).lerp(new THREE.Color(PALETTE.GOLD), 0.5);
    const bmat = new THREE.MeshStandardMaterial({
      color: PALETTE.GOLD,
      emissive: col,
      emissiveIntensity: 0.95,
      roughness: 0.45,
    });
    this._beaconRing = new THREE.Mesh(tor, bmat);
    this._beaconRing.position.set(0, 0.08, 0);
    this._beaconRing.scale.set(1, 0.18, 1);
    this._beaconRing.castShadow = false;
    this.group.add(this._beaconRing);
  }

  get position() {
    return this.group.position;
  }

  pickupBy(fighter) {
    this.state = FlagState.CARRIED;
    this.carrier = fighter;
    fighter.carriedFlag = this;
    audioEngine.playSfx('flag_pickup', -4.0, 0.04);
    if (this.callbacks.onStatusChanged) {
      this.callbacks.onStatusChanged(this.team, 'CARRIED', fighter.displayName);
    }
    if (this.callbacks.onFeed) {
      this.callbacks.onFeed(
        `${fighter.displayName} GRABBED THE ${getTeamName(this.team)} FLAG!`,
        getTeamColor(fighter.team)
      );
    }
  }

  dropAt(worldPos) {
    if (this.carrier) {
      this.carrier.carriedFlag = null;
    }
    this.carrier = null;
    this.state = FlagState.DROPPED;
    this.dropTimer = FLAG_AUTO_RETURN_TIME;
    this.group.position.set(
      Math.max(-ARENA_HALF_W + 1.5, Math.min(ARENA_HALF_W - 1.5, worldPos.x)),
      0,
      Math.max(-ARENA_HALF_D + 1.5, Math.min(ARENA_HALF_D - 1.5, worldPos.z))
    );
    this.group.rotation.set(0, 0, 0);
    if (this.callbacks.onStatusChanged) {
      this.callbacks.onStatusChanged(this.team, 'DROPPED', '');
    }
    if (this.callbacks.onFeed) {
      this.callbacks.onFeed(`${getTeamName(this.team)} FLAG DROPPED!`, PALETTE.GOLD);
    }
  }

  resetToBase(playSound = true) {
    if (this.carrier) {
      this.carrier.carriedFlag = null;
    }
    this.carrier = null;
    this.state = FlagState.AT_BASE;
    this.dropTimer = 0;
    this.group.position.copy(this.homePosition);
    this.group.rotation.set(0, 0, 0);
    if (playSound) {
      audioEngine.playSfx('flag_return', -5.0, 0.05);
    }
    if (this.callbacks.onStatusChanged) {
      this.callbacks.onStatusChanged(this.team, 'AT_BASE', '');
    }
  }

  update(dt) {
    this._bobTime += dt;
    this._shaderUniforms.uTime.value = this._bobTime;

    if (this.state === FlagState.CARRIED && this.carrier && this.carrier.isAlive) {
      const mountPos = this.carrier.getFlagMountWorldPos();
      this.group.position.copy(mountPos);
      this.group.rotation.set(-0.28, this.carrier.visualYaw + Math.PI, 0);
      this.group.scale.setScalar(0.84);
      if (this._visualRoot) {
        this._visualRoot.position.y = 0;
        this._visualRoot.rotation.y = 0;
      }
      if (this._beaconRing) this._beaconRing.visible = false;
    } else {
      this.group.scale.setScalar(1.0);
      this.group.rotation.set(0, 0, 0);
      if (this._visualRoot) {
        const baseY = this.state === FlagState.AT_BASE ? 0.48 : 0.08;
        this._visualRoot.position.y = baseY + Math.sin(this._bobTime * 3.0) * 0.07;
        this._visualRoot.rotation.y = Math.sin(this._bobTime * 0.85) * 0.14 + (this.team === Team.RED ? 0 : Math.PI);
      }
      if (this._beaconRing) {
        this._beaconRing.visible = true;
        const pulse = 1.0 + Math.sin(this._bobTime * (this.state === FlagState.DROPPED ? 6.0 : 2.5)) * 0.12;
        this._beaconRing.scale.set(pulse, 0.18, pulse);
      }
    }

    if (this.state === FlagState.DROPPED) {
      this.dropTimer -= dt;
      if (this.dropTimer <= 0) {
        this.resetToBase(true);
        if (this.callbacks.onFeed) {
          this.callbacks.onFeed(`${getTeamName(this.team)} FLAG AUTO-RETURNED!`, getTeamColor(this.team));
        }
      }
    }
  }
}

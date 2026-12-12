// Turn-start board effects (standalone only): when a player's turn begins, a light in their colour
// runs once around the board's outer neon rail, starting next to their pawn and going the way the
// pawns move, then the rail goes back to normal; every property they own blinks once.
//
// Kept out of games/megacity/renderer.js on purpose: that file is ported from the stream version
// by the daily rule sync (docs/upstream-sync.md). This module only reads the board geometry from
// board.js and draws its own meshes on top, so upstream renderer changes don't touch it.
//
// Runs on the shared Stage's animation loop, so it obeys the frame rate limit, and the stage goes
// back to drawing nothing once it ends. Nothing here waits for the effect: the game carries on
// (a bot thinking, the human clicking Roll) while it plays.
//
//   const fx = createBoardFx(stage);
//   fx.turnStart({ seat, color, owned: [squares], pos, fast })   // play it (replaces one running)
//   fx.cancel()                                                   // hide it now (rules opened, menu)
//   fx.dispose()

import * as THREE from 'three';
import { octagon, squarePolygon, squareFrame, R_BOARD } from '../../games/megacity/board.js';

const TOP = 0.402;                 // the board's top face (renderer: THICK + BEVEL + 0.002)
const RAIL_R = R_BOARD - 0.06;     // the renderer's outer neon rail
const RAIL_Y = TOP + 0.06;
const V0 = Math.PI / 2 - Math.PI / 8; // angle of octagon vertex 0 (board.js vAngle(0))

// Where along the rail (0..1, the way the squares count up) a board point lies.
function railU([x, z]) {
  const a = Math.atan2(z, x) - V0;
  return (((a / (Math.PI * 2)) % 1) + 1) % 1;
}

const RAIL_VERT = /* glsl */`
  varying float vU;
  void main() {
    vU = uv.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

// The rail first dims (uDim), so the light shows even in a colour close to the rail's own cyan.
// uHead: how far the light has run from uStart, in laps (0 → 1, then on to 1 + uTrail as the
// tail leaves). Behind the head the rail stays lit in the player's colour (uWake); at the end
// uDim and uWake fade together and the normal rail shows again.
const RAIL_FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uStart, uHead, uTrail, uWake, uDim;
  varying float vU;
  void main() {
    const vec3 dark = vec3(0.05, 0.04, 0.09);
    float d = fract(vU - uStart);          // distance from the start, in laps
    float glow = 0.0;
    float hot = 0.0;
    if (d <= uHead) {                      // the light has been here
      float behind = uHead - d;            // how far behind the head this point is
      float tail = clamp(1.0 - behind / uTrail, 0.0, 1.0);
      tail *= tail;
      glow = max(tail, uWake * 0.7);
      hot = smoothstep(0.85, 1.0, tail);   // the head itself burns white-hot
    }
    float a = max(uDim * 0.9, glow);
    if (a < 0.01) discard;
    vec3 lit = mix(uColor, vec3(1.0), hot * 0.65);
    gl_FragColor = vec4(mix(dark, lit, glow / a), a);
  }`;

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function squareMesh(i, material) {
  const s = new THREE.Shape();
  squarePolygon(i).forEach(([x, z], n) => (n ? s.lineTo(x, z) : s.moveTo(x, z)));
  s.closePath();
  const geo = new THREE.ShapeGeometry(s);
  geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, material);
  m.position.y = TOP + 0.022;
  m.renderOrder = 4;
  return m;
}

export function createBoardFx(stage) {
  const group = new THREE.Group();
  group.visible = false;

  // The light: a tube over the renderer's rail, a little fatter so it covers it while lit.
  const curve = new THREE.CatmullRomCurve3(octagon(RAIL_R).map(([x, z]) => new THREE.Vector3(x, RAIL_Y, z)), true, 'catmullrom', 0.02);
  const uniforms = {
    uColor: { value: new THREE.Color('#ffffff') },
    uStart: { value: 0 }, uHead: { value: 0 }, uTrail: { value: 0.3 }, uWake: { value: 0 }, uDim: { value: 0 },
  };
  const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 320, 0.09, 8, true), new THREE.ShaderMaterial({
    uniforms, vertexShader: RAIL_VERT, fragmentShader: RAIL_FRAG, transparent: true, depthWrite: false,
  }));
  rail.renderOrder = 6;

  // A glow sprite riding the head, and a point light under it that lights the board as it passes.
  const glowTex = glowTexture();
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  spark.scale.setScalar(1.6);
  spark.renderOrder = 7;
  group.add(rail, spark);
  stage.scene.add(group);

  // The light stays in the scene at intensity 0: adding or removing a light makes three.js rebuild
  // every lit material's shader, which would stutter at each turn.
  const light = new THREE.PointLight('#ffffff', 0, 7, 1.6);
  stage.scene.add(light);

  const blinkMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  let blinks = [];
  let token = 0;

  function clearBlinks() {
    for (const m of blinks) { m.removeFromParent(); m.geometry.dispose(); }
    blinks = [];
  }

  function hide() {
    group.visible = false;
    light.intensity = 0;
    blinkMat.opacity = 0;
    clearBlinks();
    stage.invalidate();
  }

  const at = new THREE.Vector3();
  function headAt(u) { curve.getPointAt(((u % 1) + 1) % 1, at); return at; }

  return {
    // seat's turn starts. owned: squares they own. pos: their pawn's square (the light starts
    // there). isCancelled: checked every frame, e.g. () => rulesOpen().
    turnStart({ color, owned = [], pos = 0, fast = false, isCancelled = () => false }) {
      const my = ++token;
      clearBlinks();
      // False once a newer turn took over or the effect was cancelled (the rules opened): then
      // it hides at once and the remaining frames of its animations do nothing.
      let dead = false;
      const live = () => {
        if (!dead && my === token && !isCancelled()) return true;
        if (!dead && my === token) hide();
        dead = true;
        return false;
      };
      const c = new THREE.Color(color);
      uniforms.uColor.value.copy(c);
      uniforms.uStart.value = railU(squareFrame(pos).center);
      uniforms.uHead.value = 0;
      uniforms.uWake.value = 0;
      uniforms.uDim.value = 0;
      spark.material.color.copy(c);
      light.color.copy(c);
      blinkMat.color.copy(c);
      blinkMat.opacity = 0;
      for (const i of owned) {
        const m = squareMesh(i, blinkMat);
        group.add(m);
        blinks.push(m);
      }
      group.visible = true;

      const lap = fast ? 750 : 1100;
      const trail = uniforms.uTrail.value;
      const run = stage.animate(lap, (k) => {
        if (!live()) return;
        const head = k * (1 + trail);
        uniforms.uHead.value = head;
        uniforms.uWake.value = Math.min(1, head * 4);
        uniforms.uDim.value = Math.min(1, k * 10);
        const p = headAt(uniforms.uStart.value + Math.min(head, 1));
        const on = head <= 1 ? 1 : Math.max(0, 1 - (head - 1) / trail);
        spark.position.copy(p);
        spark.material.opacity = on;
        light.position.set(p.x * 0.9, p.y + 1.1, p.z * 0.9);
        light.intensity = 26 * on;
      }, (t) => t).then(() => live() && stage.animate(fast ? 200 : 320, (k) => {
        if (!live()) return;
        uniforms.uWake.value = 1 - k;
        uniforms.uDim.value = 1 - k;
      }, (t) => t));
      // Owned properties blink once, a moment after the light sets off.
      const blink = owned.length ? stage.wait(fast ? 60 : 150).then(() => live() && stage.animate(fast ? 450 : 650, (k) => {
        if (!live()) return;
        blinkMat.opacity = Math.sin(k * Math.PI) * 0.6;
      }, (t) => t)) : Promise.resolve();

      return Promise.all([run, blink]).then(() => { if (my === token) hide(); });
    },

    cancel() { token++; hide(); },

    dispose() {
      token++;
      clearBlinks();
      group.removeFromParent();
      light.removeFromParent();
      rail.geometry.dispose();
      rail.material.dispose();
      spark.material.dispose();
      glowTex.dispose();
      blinkMat.dispose();
      stage.invalidate();
    },
  };
}

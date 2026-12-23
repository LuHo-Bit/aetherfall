import * as THREE from 'three';
import { getSoftTexture, getRingTexture, getWellTexture, makeCanvas, texFromCanvas } from '../world/textures';

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  size: number;
  r: number; g: number; b: number;
  gravity: number;
  drag: number;
  fadeIn: number;
}

export interface BurstOptions {
  count?: number;
  colors?: string | string[];
  speed?: number;
  speedMin?: number;
  life?: number;
  lifeJitter?: number;
  size?: number;
  sizeJitter?: number;
  gravity?: number;
  drag?: number;
  angle?: number;
  spread?: number;
  z?: number;
  fadeIn?: number;
}

interface RingEffect {
  sprite: THREE.Sprite;
  active: boolean;
  age: number;
  dur: number;
  r0: number;
  r1: number;
  alpha: number;
}

interface BeamEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  dur: number;
  width: number;
}

interface NumberEffect {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  tex: THREE.CanvasTexture;
  active: boolean;
  age: number;
  dur: number;
  baseY: number;
  baseX: number;
  size: number;
  driftX: number;
}

const MAX_PARTICLES = 800;

export class Effects {
  readonly group = new THREE.Group();
  private points: THREE.Points;
  private positions = new Float32Array(MAX_PARTICLES * 3);
  private colors = new Float32Array(MAX_PARTICLES * 3);
  private sizes = new Float32Array(MAX_PARTICLES);
  private alphas = new Float32Array(MAX_PARTICLES);
  private particles: Particle[] = [];
  private material: THREE.ShaderMaterial;
  private rings: RingEffect[] = [];
  private beams: BeamEffect[] = [];
  private numbers: NumberEffect[] = [];
  private pxPerUnit = 50;
  private tmpColor = new THREE.Color();
  private wellGroup = new THREE.Group();
  private wellCore!: THREE.Sprite;
  private wellRingOuter!: THREE.Sprite;
  private wellRingInner!: THREE.Sprite;
  private wellTime = 0;
  private wellMoteTimer = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(56, 24, 0), 120);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: getSoftTexture() },
        uPxPerUnit: { value: this.pxPerUnit },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPxPerUnit;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = max(1.0, aSize * uPxPerUnit);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(vColor * a * vAlpha, a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    this.group.add(this.points);

    // Pool of expanding shockwave rings.
    const ringTex = getRingTexture();
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.SpriteMaterial({
        map: ringTex, color: '#ffffff', transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.position.z = 1.9;
      this.group.add(sprite);
      this.rings.push({ sprite, active: false, age: 0, dur: 0.4, r0: 0, r1: 2, alpha: 1 });
    }
    // Pool of straight beams (Tesla Elixir chains, arcs).
    const beamGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, depthTest: false, toneMapped: false,
      });
      const mesh = new THREE.Mesh(beamGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 19;
      this.group.add(mesh);
      this.beams.push({ mesh, mat, active: false, age: 0, dur: 0.18, width: 0.1 });
    }
    // Gravity Well hazard (Astral Scar): a dark orb with two pulsing magenta rings.
    // The orb sits just behind the player (z 1.05) and the rings in front, so a dragged player
    // reads as a silhouette against the well.
    const wellCoreMat = new THREE.SpriteMaterial({
      map: getWellTexture(), transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
    });
    this.wellCore = new THREE.Sprite(wellCoreMat);
    this.wellCore.position.z = 0.9;
    this.wellGroup.add(this.wellCore);
    const makeWellRing = (color: string, opacity: number, z: number): THREE.Sprite => {
      const mat = new THREE.SpriteMaterial({
        map: ringTex, color, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.z = z;
      this.wellGroup.add(sprite);
      return sprite;
    };
    this.wellRingOuter = makeWellRing('#ff8cec', 0.6, 1.8);
    this.wellRingInner = makeWellRing('#ffc4f6', 0.7, 2.0);
    this.wellGroup.visible = false;
    scene.add(this.wellGroup);
    scene.add(this.group);
  }

  // Shows and animates the gravity well while the Astral Scar hazard is open.
  showGravityWell(x: number, y: number, dt: number): void {
    if (!this.wellGroup.visible) {
      this.wellGroup.visible = true;
      this.wellTime = 0;
      this.wellMoteTimer = 0;
    }
    this.wellTime += dt;
    const t = this.wellTime;
    this.wellGroup.position.set(x, y, 0);
    const core = 2.15 + Math.sin(t * 6.0) * 0.12;
    this.wellCore.scale.set(core, core, 1);
    const outer = 2.9 + Math.sin(t * 3.3) * 0.4;
    this.wellRingOuter.scale.set(outer, outer, 1);
    this.wellRingOuter.material.opacity = 0.55 + Math.sin(t * 3.3 + 0.8) * 0.2;
    const inner = 1.55 + Math.sin(t * 4.6 + 1.3) * 0.22;
    this.wellRingInner.scale.set(inner, inner, 1);
    this.wellRingInner.material.opacity = 0.62 + Math.sin(t * 4.6) * 0.2;
    // Motes spiral inward so the pull has a visible direction.
    this.wellMoteTimer -= dt;
    if (this.wellMoteTimer <= 0) {
      this.wellMoteTimer = 0.06;
      const a = Math.random() * Math.PI * 2;
      const r = 2.4 + Math.random() * 1.4;
      this.burst(x + Math.cos(a) * r, y + Math.sin(a) * r, {
        count: 1, colors: ['#ff8cec', '#ffd0f6', '#b06aff'], speed: 2.4, speedMin: 1.8,
        angle: a + Math.PI, spread: 0.3, life: 0.7, size: 0.2, drag: 0.15, z: 1.85,
      });
    }
  }

  hideGravityWell(): void {
    if (this.wellGroup.visible) this.wellGroup.visible = false;
  }

  setPxPerUnit(px: number): void {
    this.pxPerUnit = px;
    this.material.uniforms.uPxPerUnit.value = px;
  }

  burst(x: number, y: number, opts: BurstOptions = {}): void {
    const count = opts.count ?? 10;
    const colors = opts.colors ?? '#8ff7ff';
    const colorList = Array.isArray(colors) ? colors : [colors];
    const speed = opts.speed ?? 4;
    const speedMin = opts.speedMin ?? speed * 0.25;
    const life = opts.life ?? 0.6;
    const lifeJitter = opts.lifeJitter ?? 0.35;
    const size = opts.size ?? 0.16;
    const sizeJitter = opts.sizeJitter ?? 0.5;
    const angle = opts.angle ?? 0;
    const spread = opts.spread ?? Math.PI * 2;
    const z = opts.z ?? 1.7;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = angle + (Math.random() - 0.5) * spread;
      const sp = speedMin + Math.random() * Math.max(0, speed - speedMin);
      this.tmpColor.set(colorList[Math.floor(Math.random() * colorList.length)]);
      const l = life * (1 - lifeJitter * 0.5 + Math.random() * lifeJitter);
      const s = size * (1 - sizeJitter * 0.5 + Math.random() * sizeJitter);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.2,
        y: y + (Math.random() - 0.5) * 0.2,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        vz: (Math.random() - 0.5) * 0.8,
        life: l, maxLife: l,
        size: s,
        r: this.tmpColor.r * 1.35, g: this.tmpColor.g * 1.35, b: this.tmpColor.b * 1.35,
        gravity: opts.gravity ?? 0,
        drag: opts.drag ?? 1.2,
        fadeIn: opts.fadeIn ?? 0,
      });
    }
  }

  trail(x: number, y: number, color: string, size = 0.16, life = 0.35): void {
    this.burst(x, y, { count: 1, colors: color, speed: 0.4, life, size, gravity: -0.2, z: 1.8 });
  }

  ring(x: number, y: number, color: string, maxRadius = 2, duration = 0.45, alpha = 0.9): void {
    let slot = this.rings.find((r) => !r.active);
    if (!slot) slot = this.rings[0];
    slot.active = true;
    slot.age = 0;
    slot.dur = duration;
    slot.r0 = Math.max(0.1, maxRadius * 0.18);
    slot.r1 = maxRadius;
    slot.alpha = alpha;
    slot.sprite.position.set(x, y, 1.9);
    slot.sprite.visible = true;
    (slot.sprite.material as THREE.SpriteMaterial).color.set(color);
  }

  // A straight glowing line between two world points, fading out over `dur` seconds.
  beam(x0: number, y0: number, x1: number, y1: number, color: string, dur = 0.18, width = 0.11): void {
    let slot = this.beams.find((b) => !b.active);
    if (!slot) slot = this.beams[0];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;
    slot.active = true;
    slot.age = 0;
    slot.dur = dur;
    slot.width = width;
    slot.mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, 2.0);
    slot.mesh.rotation.z = Math.atan2(dy, dx);
    slot.mesh.scale.set(len, width, 1);
    slot.mesh.visible = true;
    slot.mat.color.set(color);
    slot.mat.opacity = 1;
  }

  number(x: number, y: number, text: string, color = '#ffffff', size = 0.55, crit = false): void {
    // Bound the number of active text sprites.
    const activeCount = this.numbers.filter((n) => n.active).length;
    if (activeCount > 26) {
      const oldest = this.numbers.find((n) => n.active);
      if (oldest) { oldest.active = false; oldest.sprite.visible = false; }
    }
    const { canvas, ctx } = makeCanvas(8, 8);
    const fontSize = crit ? 64 : 54;
    ctx.font = `800 ${fontSize}px Outfit, Segoe UI, sans-serif`;
    const tw = ctx.measureText(text).width;
    canvas.width = Math.ceil(tw + 56);
    canvas.height = 96;
    const c = canvas.getContext('2d')!;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.font = `800 ${fontSize}px Outfit, Segoe UI, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 10;
    c.strokeStyle = 'rgba(4, 9, 18, 0.92)';
    c.strokeText(text, canvas.width / 2, 50);
    c.fillStyle = color;
    c.fillText(text, canvas.width / 2, 50);
    const tex = texFromCanvas(canvas, { mipmaps: false });
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const sprite = new THREE.Sprite(mat);
    const aspect = canvas.width / canvas.height;
    const h = (crit ? 0.82 : 0.62) * (size / 0.55);
    sprite.scale.set(h * aspect, h, 1);
    sprite.position.set(x + (Math.random() - 0.5) * 0.35, y, 5);
    sprite.renderOrder = 30;
    this.group.add(sprite);
    let slot = this.numbers.find((n) => !n.active);
    if (!slot) {
      slot = { sprite, mat, tex, active: true, age: 0, dur: 0, baseX: 0, baseY: 0, size: 0, driftX: 0 };
      this.numbers.push(slot);
    }
    slot.sprite = sprite; slot.mat = mat; slot.tex = tex; slot.active = true; slot.age = 0;
    slot.dur = crit ? 1.0 : 0.82;
    slot.baseX = sprite.position.x; slot.baseY = y; slot.baseX = sprite.position.x;
    slot.size = h; slot.driftX = (Math.random() - 0.5) * 0.8;
  }

  update(dt: number): void {
    // Particles
    const ps = this.particles;
    let write = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      const dragK = Math.exp(-p.drag * dt);
      p.vx *= dragK; p.vy *= dragK; p.vz *= dragK;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      ps[write++] = p;
    }
    ps.length = write;
    for (let i = 0; i < write; i++) {
      const p = ps[i];
      const t = p.life / p.maxLife;
      const fade = p.fadeIn > 0 ? Math.min(1, (1 - t) / p.fadeIn) : 1;
      const alpha = Math.min(1, t * 1.6) * fade;
      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r; this.colors[i * 3 + 1] = p.g; this.colors[i * 3 + 2] = p.b;
      this.sizes[i] = p.size * (0.65 + 0.35 * t);
      this.alphas[i] = alpha;
    }
    const geo = this.points.geometry;
    geo.setDrawRange(0, write);
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

    // Rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      const t = r.age / r.dur;
      if (t >= 1) {
        r.active = false; r.sprite.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - t, 2.2);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      r.sprite.scale.set(rad * 2, rad * 2, 1);
      (r.sprite.material as THREE.SpriteMaterial).opacity = r.alpha * (1 - t) * (1 - t * 0.3);
    }

    // Beams
    for (const b of this.beams) {
      if (!b.active) continue;
      b.age += dt;
      const t = b.age / b.dur;
      if (t >= 1) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      b.mat.opacity = (1 - t) * (0.75 + 0.25 * Math.sin(t * 40));
      b.mesh.scale.y = b.width * (1 - t * 0.55);
    }

    // Floating numbers
    for (const n of this.numbers) {
      if (!n.active) continue;
      n.age += dt;
      const t = n.age / n.dur;
      if (t >= 1) {
        n.active = false;
        n.sprite.visible = false;
        this.group.remove(n.sprite);
        n.mat.dispose();
        n.tex.dispose();
        continue;
      }
      const rise = 1 - Math.pow(1 - t, 2.4);
      n.sprite.position.y = n.baseY + rise * 1.25;
      n.sprite.position.x = n.baseX + n.driftX * t;
      const pop = t < 0.16 ? 1 + (1 - t / 0.16) * 0.45 : 1;
      n.sprite.scale.set(n.size * pop * (n.sprite.scale.x / n.sprite.scale.y || 1), n.size * pop, 1);
      n.mat.opacity = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
    }
  }

  clear(): void {
    this.hideGravityWell();
    this.particles.length = 0;
    for (const r of this.rings) { r.active = false; r.sprite.visible = false; }
    for (const b of this.beams) { b.active = false; b.mesh.visible = false; }
    for (const n of this.numbers) {
      if (n.active) { n.active = false; n.sprite.visible = false; this.group.remove(n.sprite); n.mat.dispose(); n.tex.dispose(); }
    }
  }
}

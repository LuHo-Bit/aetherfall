import * as THREE from 'three';
import { getBackgroundTextures, getStarTexture } from './textures';
import { mulberry32 } from './noise';
import { SKY_PALETTES, type SkyKey, type SkyPalette } from './biomes';

// Multi-layer parallax backdrop: nebula sky, ringed planet, mountain ridges, forest silhouettes, mist and motes.
// Every layer follows the camera with a fixed offset, so the backdrop is correct in the Zenith sky and the Core.
// Per-biome palettes tint the layers; depth (0 = surface, 1 = deep) dims them. The Bloom mood shifts everything to warm pinks.
export class Background {
  readonly group = new THREE.Group();
  private skyMat: THREE.MeshBasicMaterial;
  private planetMat: THREE.MeshBasicMaterial;
  private mountainMat: THREE.MeshBasicMaterial;
  private forestMat: THREE.MeshBasicMaterial;
  private mistMatA: THREE.MeshBasicMaterial;
  private mistMatB: THREE.MeshBasicMaterial;
  private sky: THREE.Mesh;
  private planet: THREE.Mesh;
  private mountains: THREE.Mesh;
  private forest: THREE.Mesh;
  private mistA: THREE.Mesh;
  private mistB: THREE.Mesh;
  private tintMat: THREE.MeshBasicMaterial;
  private tint: THREE.Mesh;
  // Additive haze strength per palette: warms or cools the sunny backdrop without hiding the art.
  private static readonly TINT_ALPHA: Record<SkyKey, number> = {
    verdant: 0, verdantBloom: 0.08, desert: 0.26, desertGlass: 0.2, snow: 0.14, mire: 0.17, astral: 0.24, ocean: 0.12, zenith: 0.16, core: 0.2,
    shattering: 0.3,
  };
  private tintCur = new THREE.Color();
  private tintTgt = new THREE.Color();
  private tintAlphaCur = 0;
  private tintAlphaTgt = 0;

  private moteGeo: THREE.BufferGeometry;
  private moteBase: { x: number; y: number; speed: number; phase: number; r: number; g: number; b: number }[] = [];
  private moteMat: THREE.PointsMaterial;
  private motes: THREE.Points;

  private mood = 0;
  private moodTarget = 0;
  private depth = 0;
  private depthTarget = 0;
  // Night blend (0 = day, 1 = full night). Eased toward nightTarget.
  private night = 0;
  private nightTarget = 0;
  private static readonly NIGHT_COLOR = new THREE.Color('#12224e');

  // Current and target tint for each layer (sky, planet, mountain, forest, mistA, mistB).
  private cur: THREE.Color[];
  private tgt: THREE.Color[];
  private bloomColors: THREE.Color[];
  private tmp = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const tex = getBackgroundTextures();
    const v = SKY_PALETTES.verdant;
    this.cur = [
      new THREE.Color(v.sky), new THREE.Color(v.planet), new THREE.Color(v.mountain),
      new THREE.Color(v.forest), new THREE.Color(v.mistA), new THREE.Color(v.mistB),
    ];
    this.tgt = this.cur.map((c) => c.clone());
    const b = SKY_PALETTES.verdantBloom;
    this.bloomColors = [
      new THREE.Color(b.sky), new THREE.Color(b.planet), new THREE.Color(b.mountain),
      new THREE.Color(b.forest), new THREE.Color(b.mistA), new THREE.Color(b.mistB),
    ];

    this.skyMat = new THREE.MeshBasicMaterial({ map: tex.sky, depthWrite: false, toneMapped: false });
    this.sky = new THREE.Mesh(new THREE.PlaneGeometry(160, 64), this.skyMat);
    this.sky.renderOrder = -100;
    this.group.add(this.sky);

    this.planetMat = new THREE.MeshBasicMaterial({
      map: tex.planet, transparent: true, depthWrite: false, toneMapped: false,
    });
    this.planet = new THREE.Mesh(new THREE.PlaneGeometry(19, 19), this.planetMat);
    this.planet.renderOrder = -95;
    this.group.add(this.planet);

    this.mountainMat = new THREE.MeshBasicMaterial({
      map: tex.mountains, transparent: true, depthWrite: false, toneMapped: false,
    });
    this.mountains = new THREE.Mesh(new THREE.PlaneGeometry(190, 18), this.mountainMat);
    this.mountains.renderOrder = -90;
    this.group.add(this.mountains);

    this.forestMat = new THREE.MeshBasicMaterial({
      map: tex.forest, transparent: true, depthWrite: false, toneMapped: false,
    });
    this.forest = new THREE.Mesh(new THREE.PlaneGeometry(190, 16), this.forestMat);
    this.forest.renderOrder = -80;
    this.group.add(this.forest);

    this.mistMatA = new THREE.MeshBasicMaterial({
      map: tex.mist, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false,
      blending: THREE.AdditiveBlending,
    });
    this.mistA = new THREE.Mesh(new THREE.PlaneGeometry(86, 11), this.mistMatA);
    this.mistA.renderOrder = -70;
    this.group.add(this.mistA);

    this.mistMatB = new THREE.MeshBasicMaterial({
      map: tex.mist, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false,
      blending: THREE.AdditiveBlending,
    });
    this.mistB = new THREE.Mesh(new THREE.PlaneGeometry(74, 9), this.mistMatB);
    this.mistB.renderOrder = -69;
    this.group.add(this.mistB);

    // Per-biome haze: an additive plane behind the terrain that tints sky, planet, mountains and forest.
    this.tintMat = new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.tint = new THREE.Mesh(new THREE.PlaneGeometry(200, 72), this.tintMat);
    this.tint.renderOrder = -78;
    this.group.add(this.tint);

    // Drifting motes around the camera (local space: they wrap in a box that travels with the view).
    const count = 110;
    const rng = mulberry32(9191);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = (rng() * 2 - 1) * 42;
      const y = (rng() * 2 - 1) * 22;
      const cyan = rng() > 0.35;
      this.moteBase.push({
        x, y,
        speed: 0.18 + rng() * 0.5,
        phase: rng() * Math.PI * 2,
        r: cyan ? 0.35 : 0.95,
        g: cyan ? 0.86 : 0.74,
        b: cyan ? 0.84 : 0.38,
      });
      positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = -2.4;
      colors[i * 3] = 0.5; colors[i * 3 + 1] = 0.8; colors[i * 3 + 2] = 0.8;
    }
    this.moteGeo = new THREE.BufferGeometry();
    this.moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.moteGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.moteMat = new THREE.PointsMaterial({
      map: getStarTexture(), size: 9, sizeAttenuation: false, transparent: true, opacity: 0.85,
      vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.motes = new THREE.Points(this.moteGeo, this.moteMat);
    this.motes.frustumCulled = false;
    this.motes.renderOrder = -60;
    this.group.add(this.motes);

    scene.add(this.group);
  }

  // Pick the palette for the current area. depth 0 = surface/sky, 1 = deepest strata.
  setBiome(key: SkyKey, depth = 0, instant = false): void {
    const p: SkyPalette = SKY_PALETTES[key] ?? SKY_PALETTES.verdant;
    this.tgt[0].set(p.sky);
    this.tgt[1].set(p.planet);
    this.tgt[2].set(p.mountain);
    this.tgt[3].set(p.forest);
    this.tgt[4].set(p.mistA);
    this.tgt[5].set(p.mistB);
    this.tintTgt.set(p.sky);
    this.tintAlphaTgt = Background.TINT_ALPHA[key] ?? 0;
    this.depthTarget = depth;
    if (instant) {
      for (let i = 0; i < 6; i++) this.cur[i].copy(this.tgt[i]);
      this.tintCur.copy(this.tintTgt);
      this.tintAlphaCur = this.tintAlphaTgt;
      this.depth = depth;
    }
  }

  setMood(bloom: boolean): void {
    this.moodTarget = bloom ? 1 : 0;
  }

  // 0 = day sky, 1 = night sky. Only the open sky (surface and Zenith) is darkened.
  setNight(amount: number): void {
    this.nightTarget = Math.max(0, Math.min(1, amount));
  }

  update(camX: number, camY: number, time: number, dt: number): void {
    // Camera-relative layers with fixed offsets.
    this.sky.position.set(camX, camY, -46);
    this.planet.position.set(camX + 9.5, camY + 6.2, -43);
    this.mountains.position.set(camX - 5.5, camY - 3.0, -34);
    this.forest.position.set(camX - 8.0, camY - 6.0, -22);
    this.mistA.position.set(camX + Math.sin(time * 0.04) * 4, camY - 2.8, -14);
    this.mistB.position.set(camX - 8 + Math.cos(time * 0.032) * 5, camY - 2.2, -12);
    this.tint.position.set(camX, camY, -20);
    this.skyMat.map!.offset.x = Math.sin(time * 0.008) * 0.004;
    this.planet.rotation.z = Math.sin(time * 0.05) * 0.02;

    // Motes drift upward and twinkle in a box that travels with the camera.
    this.motes.position.set(camX, camY, 0);
    const pos = this.moteGeo.attributes.position.array as Float32Array;
    const col = this.moteGeo.attributes.color.array as Float32Array;
    for (let i = 0; i < this.moteBase.length; i++) {
      const m = this.moteBase[i];
      let y = m.y + ((time * m.speed) % 44);
      if (y > 22) y -= 44;
      let x = m.x + Math.sin(time * 0.35 + m.phase) * 1.4;
      if (x > 42) x -= 84;
      if (x < -42) x += 84;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      const tw = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(time * 1.6 + m.phase * 3.1), 2);
      col[i * 3] = m.r * tw; col[i * 3 + 1] = m.g * tw; col[i * 3 + 2] = m.b * tw;
    }
    this.moteGeo.attributes.position.needsUpdate = true;
    this.moteGeo.attributes.color.needsUpdate = true;

    // Ease palette and depth, then apply the Bloom mood on top.
    const k = Math.min(1, dt * 1.6);
    for (let i = 0; i < 6; i++) this.cur[i].lerp(this.tgt[i], k);
    this.depth += (this.depthTarget - this.depth) * k;
    this.mood += (this.moodTarget - this.mood) * Math.min(1, dt * 1.5);
    const m = Math.max(0, Math.min(1, this.mood));
    this.night += (this.nightTarget - this.night) * Math.min(1, dt * 1.2);
    const nt = Math.max(0, Math.min(1, this.night));
    const dim = (1 - 0.5 * this.depth) * (1 - 0.42 * nt);
    const mats = [this.skyMat, this.planetMat, this.mountainMat, this.forestMat, this.mistMatA, this.mistMatB];
    for (let i = 0; i < 6; i++) {
      this.tmp.copy(this.cur[i]).lerp(this.bloomColors[i], m).multiplyScalar(dim).lerp(Background.NIGHT_COLOR, nt * 0.5);
      mats[i].color.copy(this.tmp);
    }
    // Biome haze eases in and fades with depth (deep strata keep a faint glow only).
    this.tintCur.lerp(this.tintTgt, k);
    this.tintAlphaCur += (this.tintAlphaTgt * (1 - 0.45 * this.depth) - this.tintAlphaCur) * k;
    this.tintMat.color.copy(this.tintCur);
    this.tintMat.opacity = this.tintAlphaCur * (1 - 0.6 * nt);
    // Deep areas show less planet and more mist glow; the Zenith keeps the mist thin.
    this.planetMat.opacity = (1 - 0.35 * this.depth) * (1 - 0.5 * nt);
    this.mistMatA.opacity = (0.42 + 0.22 * this.depth) * (1 - 0.35 * nt);
    this.mistMatB.opacity = (0.3 + 0.2 * this.depth) * (1 - 0.35 * nt);
    this.moteMat.opacity = 0.85 - 0.3 * this.depth + 0.12 * nt;
  }
}

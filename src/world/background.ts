import * as THREE from 'three';
import { WORLD_W } from '../core/types';
import { getBackgroundTextures, getStarTexture } from './textures';
import { mulberry32 } from './noise';

// Multi-layer parallax backdrop: nebula sky, ringed planet, mountain ridges, forest silhouettes, mist and motes.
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

  private moteGeo: THREE.BufferGeometry;
  private moteBase: { x: number; y: number; speed: number; phase: number; r: number; g: number; b: number }[] = [];
  private moteMat: THREE.PointsMaterial;
  private motes: THREE.Points;

  private mood = 0;
  private moodTarget = 0;
  private tmpA = new THREE.Color();
  private tmpB = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const tex = getBackgroundTextures();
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
      blending: THREE.AdditiveBlending, color: '#b8f2f2',
    });
    this.mistA = new THREE.Mesh(new THREE.PlaneGeometry(86, 11), this.mistMatA);
    this.mistA.renderOrder = -70;
    this.group.add(this.mistA);

    this.mistMatB = new THREE.MeshBasicMaterial({
      map: tex.mist, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false,
      blending: THREE.AdditiveBlending, color: '#c4b2ff',
    });
    this.mistB = new THREE.Mesh(new THREE.PlaneGeometry(74, 9), this.mistMatB);
    this.mistB.renderOrder = -69;
    this.group.add(this.mistB);

    // Drifting motes behind the terrain.
    const count = 110;
    const rng = mulberry32(9191);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = rng() * WORLD_W;
      const y = 21 + rng() * 18;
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

  setMood(bloom: boolean): void {
    this.moodTarget = bloom ? 1 : 0;
  }

  update(camX: number, camY: number, time: number, dt: number): void {
    this.sky.position.set(camX, 26, -46);
    this.planet.position.set(camX * 0.94 + 15.3, camY * 0.94 + 8.2, -43);
    this.mountains.position.set(camX * 0.84, camY * 0.6 + 6.5, -34);
    this.forest.position.set(camX * 0.62, camY * 0.45 + 8.5, -22);
    this.mistA.position.set(camX * 0.55 + Math.sin(time * 0.04) * 4, 23.2 + camY * 0.15, -14);
    this.mistB.position.set(camX * 0.4 - 8 + Math.cos(time * 0.032) * 5, 23.8 + camY * 0.13, -12);
    this.skyMat.map!.offset.x = Math.sin(time * 0.008) * 0.004;
    this.planet.rotation.z = Math.sin(time * 0.05) * 0.02;

    // Motes drift upward and twinkle.
    const pos = this.moteGeo.attributes.position.array as Float32Array;
    const col = this.moteGeo.attributes.color.array as Float32Array;
    for (let i = 0; i < this.moteBase.length; i++) {
      const m = this.moteBase[i];
      let y = m.y + ((time * m.speed) % 6);
      if (y > 39) y -= 18;
      pos[i * 3] = m.x + Math.sin(time * 0.35 + m.phase) * 0.9;
      pos[i * 3 + 1] = y;
      const tw = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(time * 1.6 + m.phase * 3.1), 2);
      col[i * 3] = m.r * tw; col[i * 3 + 1] = m.g * tw; col[i * 3 + 2] = m.b * tw;
    }
    this.moteGeo.attributes.position.needsUpdate = true;
    this.moteGeo.attributes.color.needsUpdate = true;

    // Mood shift (The Bloom): lerp layer tints toward warm pinks and violets.
    this.mood += (this.moodTarget - this.mood) * Math.min(1, dt * 1.5);
    const m = this.mood;
    this.planetMat.color.lerpColors(this.tmpA.set('#ffffff'), this.tmpB.set('#ffd6ef'), m);
    this.mountainMat.color.lerpColors(this.tmpA.set('#ffffff'), this.tmpB.set('#dfcdff'), m);
    this.forestMat.color.lerpColors(this.tmpA.set('#ffffff'), this.tmpB.set('#ffdcf1'), m);
    this.skyMat.color.lerpColors(this.tmpA.set('#ffffff'), this.tmpB.set('#f6e4ff'), m);
    this.mistMatA.color.lerpColors(this.tmpA.set('#b8f2f2'), this.tmpB.set('#ffbfe6'), m);
    this.mistMatB.color.lerpColors(this.tmpA.set('#c4b2ff'), this.tmpB.set('#ffd6a8'), m);
  }
}

// Пост-обработка: зернистость, VHS, виньетка, искажения при низком рассудке
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const HorrorShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    grain: { value: 0.07 },
    vhs: { value: 1.0 },
    vignette: { value: 1.15 },
    sanity: { value: 1.0 },     // 1 — здравый ум, 0 — безумие
    damage: { value: 0.0 },     // вспышка урона
    darkness: { value: 0.0 },   // фаза охоты
    warp: { value: 0.0 },       // событийные искажения
    palette: { value: 1.0 },    // зеленовато-жёлтый грейд
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float time, grain, vhs, vignette, sanity, damage, darkness, warp, palette;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      // --- искажение геометрии при безумии / событиях ---
      float madness = (1.0 - sanity) + warp;
      if (madness > 0.001) {
        uv.x += sin(uv.y * 40.0 + time * 3.0) * 0.0025 * madness;
        uv.y += sin(uv.x * 30.0 - time * 2.0) * 0.0018 * madness;
        // редкие горизонтальные сбои VHS
        float band = step(0.985 - madness * 0.04, rand(vec2(floor(uv.y * 60.0), floor(time * 8.0))));
        uv.x += band * (rand(vec2(time, uv.y)) - 0.5) * 0.06 * vhs;
      }

      // --- хроматические аберрации ---
      float ca = 0.0012 + madness * 0.004 + vhs * 0.0015;
      vec2 dir = uv - 0.5;
      float r = texture2D(tDiffuse, uv + dir * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - dir * ca).b;
      vec3 col = vec3(r, g, b);

      // --- зернистость ---
      float n = rand(uv * vec2(1920.0, 1080.0) + fract(time) * 7.0);
      col += (n - 0.5) * grain;

      // --- VHS-полосы сканирования ---
      if (vhs > 0.01) {
        float scan = sin(uv.y * 900.0) * 0.5 + 0.5;
        col *= 1.0 - scan * 0.05 * vhs;
        col += (rand(vec2(floor(uv.y * 240.0), floor(time * 30.0))) - 0.5) * 0.03 * vhs;
      }

      // --- цветовая палитра: грязный зелёно-жёлтый грейд ---
      if (palette > 0.01) {
        vec3 graded = col;
        graded.r *= 0.92;
        graded.g *= 1.04;
        graded.b *= 0.80;
        graded = mix(col, graded, palette);
        // подъём теней в зелень
        graded += vec3(0.012, 0.02, 0.006) * palette;
        col = graded;
      }

      // --- виньетка ---
      float d = length(dir);
      col *= smoothstep(0.95, 0.28 * vignette, d);

      // --- урон: красная вспышка по краям ---
      col = mix(col, vec3(0.55, 0.06, 0.04), damage * smoothstep(0.2, 0.75, d));

      // --- фаза охоты: почти полная темнота ---
      col *= 1.0 - darkness * 0.55;

      // --- лёгкое свечение светящихся участков (мягкий bloom-имитация) ---
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col += col * smoothstep(0.62, 1.0, lum) * 0.22;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFX {
  constructor(renderer, scene, camera, settings) {
    this.settings = settings;
    this.renderer = renderer;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    this.shaderPass = new ShaderPass(HorrorShader);
    this.shaderPass.renderToScreen = true;
    this.composer.addPass(this.shaderPass);

    this.damageFlash = 0;
    this.warpPulse = 0;
    this.darkness = 0;
    this.time = 0;
    this.applySettings();
  }

  applySettings() {
    const s = this.settings;
    const u = this.shaderPass.uniforms;
    u.grain.value = s.get('grain') ? 0.075 : 0.0;
    u.vhs.value = s.get('vhs') ? 1.0 : 0.0;
    const q = s.get('quality');
    const ratio = q === 'low' ? 0.7 : q === 'medium' ? 0.85 : Math.min(window.devicePixelRatio, 1.5);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(window.innerWidth, window.innerHeight);
  }

  onResize(w, h) { this.composer.setSize(w, h); }

  flashDamage(v = 0.7) { this.damageFlash = Math.min(1, this.damageFlash + v); }
  pulseWarp(v = 0.6) { this.warpPulse = Math.min(1.5, this.warpPulse + v); }
  setDarkness(v) { this.darkness = v; }

  update(dt, sanity01) {
    this.time += dt;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.6);
    this.warpPulse = Math.max(0, this.warpPulse - dt * 0.8);
    const u = this.shaderPass.uniforms;
    u.time.value = this.time;
    u.sanity.value = sanity01;
    u.damage.value = this.damageFlash;
    u.warp.value = this.warpPulse;
    u.darkness.value = this.darkness;
  }

  render() { this.composer.render(); }
}

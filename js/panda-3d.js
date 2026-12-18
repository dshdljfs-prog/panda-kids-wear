/* باندا 3D حقيقية بـthree.js — ريج فعلي: راس، عينين، حواجب، دراعات، فك.
   بتتحمّل بس لما الشات يتفتح (lazy)، وبتحترم prefers-reduced-motion. */
import * as THREE from "../assets/vendor/three.module.min.js";

const RM = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer, scene, camera, root, parts = {}, clock, raf = 0, running = false;
let state = { blinkAt: 0, waveUntil: 0, thinkUntil: 0, hopAt: 0, jawUntil: 0 };
let fps = { frames: 0, last: 0, value: 0 };


function furTexture(size = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = "#808080";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const a = 0.05 + Math.random() * 0.16;
    const w = 1 + Math.random() * 2.2;
    g.strokeStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 2, y + 2 + Math.random() * 3);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

let FUR = null;
function mat(color, rough = 0.75, metal = 0.05) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  if (!FUR) FUR = furTexture();
  m.roughnessMap = FUR;
  m.bumpMap = FUR;
  m.bumpScale = 0.012;
  return m;
}
const WHITE = () => mat(0xfdfaf4, 0.92);
const BLACK = () => mat(0x1b1916, 0.62);
const GOLD = () => mat(0xc9a227, 0.35, 0.65);

function sphere(r, seg = 24, matr = WHITE()) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(12, seg - 6)), matr);
}

function build() {
  root = new THREE.Group();

  // الجسم
  const body = sphere(0.78, 36, BLACK());
  body.scale.set(1, 0.95, 0.85);
  body.position.y = -0.85;
  root.add(body);
  const belly = sphere(0.5, 20, WHITE());
  belly.scale.set(1, 1.05, 0.5);
  belly.position.set(0, -0.9, 0.45);
  root.add(belly);

  // الراس
  const head = new THREE.Group();
  head.position.y = 0.25;
  root.add(head);
  const skull = sphere(0.72, 56, WHITE());
  skull.scale.set(1, 0.94, 0.92);
  head.add(skull);

  // الودان
  [-1, 1].forEach((s) => {
    const ear = sphere(0.26, 18, BLACK());
    ear.position.set(0.5 * s, 0.55, -0.05);
    ear.scale.set(1, 1, 0.55);
    head.add(ear);
  });

  // بقع العين
  [-1, 1].forEach((s) => {
    const patch = sphere(0.25, 22, BLACK());
    patch.position.set(0.26 * s, 0.06, 0.6);
    patch.scale.set(0.85, 1.15, 0.35);
    patch.rotation.z = 0.35 * s;
    head.add(patch);
  });

  // العينين (المجموعة بتتصغّر للرمشة)
  const eyes = new THREE.Group();
  head.add(eyes);
  [-1, 1].forEach((s) => {
    const white = sphere(0.084, 24, new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.18, metalness: 0.0 }));
    white.position.set(0.26 * s, 0.08, 0.7);
    eyes.add(white);
    const iris = sphere(0.052, 22, new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.12, metalness: 0.15 }));
    iris.position.set(0.26 * s, 0.082, 0.762);
    eyes.add(iris);
    const pupil = sphere(0.03, 18, new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.06 }));
    pupil.position.set(0.26 * s, 0.082, 0.792);
    eyes.add(pupil);
    const wet = sphere(0.016, 12, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0.0 }));
    wet.position.set(0.243 * s, 0.104, 0.812);
    eyes.add(wet);
    const wet2 = sphere(0.008, 10, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02 }));
    wet2.position.set(0.281 * s, 0.062, 0.808);
    eyes.add(wet2);
  });

  // الحواجب
  const brows = new THREE.Group();
  head.add(brows);
  [-1, 1].forEach((s) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.05), BLACK());
    b.position.set(0.26 * s, 0.26, 0.66);
    b.rotation.z = -0.12 * s;
    brows.add(b);
  });

  // الفك (بيتحرك مع الكلام)
  const snout = sphere(0.26, 22, WHITE());
  snout.scale.set(1.05, 0.66, 0.6);
  snout.position.set(0, -0.2, 0.6);
  head.add(snout);
  const nose = sphere(0.085, 14, BLACK());
  nose.scale.set(1.2, 0.8, 0.8);
  nose.position.set(0, -0.1, 0.83);
  head.add(nose);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.28, 0.56);
  head.add(jaw);
  const jawMesh = sphere(0.22, 18, mat(0xe8e0d2, 0.8));
  jawMesh.scale.set(1.0, 0.45, 0.7);
  jawMesh.position.set(0, -0.06, 0.04);
  jaw.add(jawMesh);
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), mat(0x3a1f22, 0.9));
  mouth.scale.set(1.2, 0.7, 0.5);
  mouth.position.set(0, -0.02, 0.14);
  jaw.add(mouth);

  // الدراعات (المفصل عند الكتف)
  const arms = {};
  [-1, 1].forEach((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.72 * s, -0.55, 0.1);
    const upper = sphere(0.22, 16, BLACK());
    upper.scale.set(0.8, 1.5, 0.8);
    upper.position.y = -0.22;
    pivot.add(upper);
    const paw = sphere(0.16, 14, BLACK());
    paw.position.y = -0.46;
    pivot.add(paw);
    pivot.rotation.z = 0.18 * s;
    root.add(pivot);
    arms[s] = pivot;
  });

  // لمسة الهوية: طوق ذهبي رفيع
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 10, 40), GOLD());
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.36;
  root.add(ring);

  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const rg = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, "rgba(20,18,14,.34)");
  rg.addColorStop(0.55, "rgba(20,18,14,.14)");
  rg.addColorStop(1, "rgba(20,18,14,0)");
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.78;
  root.add(shadow);

  parts = { head, eyes, brows, jaw, arms, body };
  buildWord();
  return root;
}


/* الكلمة جوّه المشهد: بتترسم على كانفس بدقة عالية وبتتكشف من ناحية القلم */
const WORD_W = 2048, WORD_H = 512;
let wordFull = null, wordCanvas = null, wordCtx = null, wordTex = null, wordPlane = null;
let wordCfg = { text: "باندا كيدز وير", size: 150 };

function buildWord() {
  wordFull = document.createElement("canvas");
  wordFull.width = WORD_W; wordFull.height = WORD_H;
  const g = wordFull.getContext("2d");
  g.clearRect(0, 0, WORD_W, WORD_H);
  g.direction = "rtl";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "800 " + wordCfg.size + 'px "Playfair Display", "Cairo", "Segoe UI", serif';
  const grad = g.createLinearGradient(0, 0, WORD_W, 0);
  grad.addColorStop(0, "#8a6a12");
  grad.addColorStop(0.35, "#c9a227");
  grad.addColorStop(0.55, "#f3dfa0");
  grad.addColorStop(0.78, "#c9a227");
  grad.addColorStop(1, "#8a6a12");
  g.fillStyle = grad;
  g.fillText(wordCfg.text, WORD_W / 2, WORD_H / 2 + 8);

  wordCanvas = document.createElement("canvas");
  wordCanvas.width = WORD_W; wordCanvas.height = WORD_H;
  wordCtx = wordCanvas.getContext("2d");
  wordTex = new THREE.CanvasTexture(wordCanvas);
  wordTex.anisotropy = 4;

  const mat = new THREE.MeshBasicMaterial({ map: wordTex, transparent: true, depthWrite: false });
  const h = 0.62, w = h * (WORD_W / WORD_H);
  wordPlane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  wordPlane.position.set(-0.95, 0.05, 0.35);
  wordPlane.userData = { w: w, h: h };
  root.add(wordPlane);
}

function drawWordProgress(p) {
  if (!wordCtx) return;
  const cut = Math.max(0, Math.min(1, p));
  const w = Math.round(WORD_W * cut);
  wordCtx.clearRect(0, 0, WORD_W, WORD_H);
  if (w > 0) wordCtx.drawImage(wordFull, WORD_W - w, 0, w, WORD_H, WORD_W - w, 0, w, WORD_H);
  wordTex.needsUpdate = true;
}

function aimPaw(p) {
  if (!parts.arms || !wordPlane) return;
  const arm = parts.arms[-1];
  if (!arm) return;
  const cut = Math.max(0, Math.min(1, p));
  const w = wordPlane.userData.w, h = wordPlane.userData.h;
  const edgeX = wordPlane.position.x + (w / 2) - w * cut;
  const target = new THREE.Vector3(edgeX, wordPlane.position.y - h * 0.1, wordPlane.position.z + 0.12);
  const shoulder = arm.position.clone();
  const dir = target.clone().sub(shoulder);
  const dist = Math.max(0.2, dir.length());
  arm.scale.y = Math.max(0.7, Math.min(2.1, dist / 0.5));
  arm.rotation.z = Math.atan2(dir.x, -dir.y);
  arm.rotation.x = -Math.atan2(dir.z, Math.hypot(dir.x, dir.y));
  if (parts.head) { parts.head.rotation.y = -0.18 - cut * 0.12; parts.head.rotation.x = 0.08; }
}

function loop() {
  if (!running) return;
  raf = requestAnimationFrame(loop);
  const t = clock.getElapsedTime();
  const now = performance.now();

  // عدّاد الإطارات الحقيقي
  fps.frames++;
  if (now - fps.last >= 1000) { fps.value = Math.round((fps.frames * 1000) / (now - fps.last)); fps.frames = 0; fps.last = now; }

  if (!RM) {
    root.position.y = Math.sin(t * 1.6) * 0.03;          // تنفّس
    parts.head.rotation.z = Math.sin(t * 0.9) * 0.03;
    parts.head.rotation.y = Math.sin(t * 0.5) * 0.08;

    if (now > state.blinkAt) {                             // رمشة
      const k = (now - state.blinkAt) / 140;
      if (k < 1) parts.eyes.scale.y = 1 - Math.sin(k * Math.PI) * 0.9;
      else { parts.eyes.scale.y = 1; state.blinkAt = now + 2600 + Math.random() * 2600; }
    }

    const waving = now < state.waveUntil;
    const thinking = now < state.thinkUntil;
    const happy = now - state.hopAt < 420;

    // دراع الترحيب
    const armL = parts.arms[1];
    if (waving) armL.rotation.z = -0.18 + Math.sin(t * 9) * 0.55;
    else if (thinking) armL.rotation.z = -1.25;           // إيد على الدقن
    else armL.rotation.z = -0.18 + Math.sin(t * 1.2) * 0.04;

    // الفك بيتحرك مع الكتابة
    const talking = now < state.jawUntil;
    parts.jaw.rotation.x = talking ? Math.abs(Math.sin(t * 18)) * 0.34 : Math.max(0, parts.jaw.rotation.x - 0.05);

    // نطة صغيرة لما يرد
    if (happy) {
      const k = (now - state.hopAt) / 420;
      root.position.y += Math.sin(k * Math.PI) * 0.14;
      parts.brows.position.y = Math.sin(k * Math.PI) * 0.05;
    } else parts.brows.position.y = 0;
  }

  renderer.render(scene, camera);
}

export function mount(el) {
  if (running || !el) return;
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const w = el.clientWidth || 120, h = el.clientHeight || 120;
  renderer.setSize(w, h, false);
  el.appendChild(renderer.domElement);
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 20);
  camera.position.set(-0.35, 0.0, 4.6);
  camera.lookAt(-0.4, -0.12, 0);

  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x3a342a, 1.45));
  const key = new THREE.DirectionalLight(0xfff3dd, 1.7);
  key.position.set(2.4, 3.2, 3.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc9a227, 1.25);
  rim.position.set(-2.6, 1.4, -2.2);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, 0.45);
  fill.position.set(-1.2, -0.6, 2.6);
  scene.add(fill);
  const kick = new THREE.DirectionalLight(0xfff0d0, 0.55);
  kick.position.set(0.6, 2.2, -3.2);
  scene.add(kick);

  scene.add(build());
  clock = new THREE.Clock();
  state.blinkAt = performance.now() + 1200;
  state.waveUntil = performance.now() + 2600;   // ترحيب
  fps.last = performance.now();
  running = true;
  loop();

  const fit = () => {
    if (!renderer || !el.clientWidth) return;
    const W = el.clientWidth, H = el.clientHeight || el.clientWidth;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  };
  fit();
  requestAnimationFrame(fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(el);
  window.addEventListener("resize", fit);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { running = false; cancelAnimationFrame(raf); }
    else if (renderer) { running = true; clock.getDelta(); loop(); }
  });
}

export function writeTo(p) {
  const t = Math.max(0, Math.min(1, p));
  drawWordProgress(t);
  aimPaw(t);
  if (parts.jaw) parts.jaw.rotation.x = Math.abs(Math.sin(t * 24)) * 0.06;
}

export function endWrite() {
  if (!parts.arms) return;
  Object.keys(parts.arms).forEach(function (k) {
    var a = parts.arms[k];
    a.scale.y = 1;
    a.rotation.z = 0.18 * Number(k);
    a.rotation.x = 0;
  });
  if (parts.head) { parts.head.rotation.y = 0; parts.head.rotation.x = 0; }
  if (parts.jaw) parts.jaw.rotation.x = 0;
}

export function setWord(text) {
  if (text) wordCfg.text = text;
  if (wordFull) { buildWord(); drawWordProgress(0); }
}

export function react(name) {
  const now = performance.now();
  if (name === "speak") state.jawUntil = now + 260;
  else if (name === "think") state.thinkUntil = now + 60000;
  else if (name === "done") { state.thinkUntil = 0; state.hopAt = now; }
  else if (name === "wave") state.waveUntil = now + 2400;
  else if (name === "blink") state.blinkAt = now;
}

export function unmount() {
  running = false;
  cancelAnimationFrame(raf);
  if (renderer) { renderer.dispose(); renderer.domElement.remove(); renderer = null; }
}

export function stats() { return { fps: fps.value, triangles: renderer ? renderer.info.render.triangles : 0, calls: renderer ? renderer.info.render.calls : 0 }; }

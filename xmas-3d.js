// Winter-Special in 3D: Weihnachtsmützen für die Avatare und ein Schneemann, der Schneebälle wirft.
import * as THREE from "./three.module.min.js";

const PI = Math.PI;
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

// Mütze auf einen Avatar-Kopf (Kopf-Scheibe hat Radius 0.66 und zeigt zur Kamera)
export function addSantaHat(head) {
  const hat = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.95, 24, 1, true), mat("#c8102e", { side: THREE.DoubleSide }));
  cone.position.set(0.08, 0.5, 0); cone.rotation.z = -0.35;
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.12, 12, 32), mat("#f7f7f7", { roughness: 1 }));
  brim.rotation.x = PI / 2; brim.scale.set(1, 1, 0.8);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat("#ffffff", { roughness: 1 }));
  pom.position.set(0.32, 0.93, 0);
  hat.add(cone, brim, pom);
  hat.position.set(0, 0.6, 0.02);
  hat.rotation.z = 0.18;
  head.add(hat);
  return hat;
}

// Schneemann auf dem Tisch. pos: Platz auf dem Tisch, face: Punkt, zu dem er schaut
export function createSnowman(scene, { pos, face, scale = 1 }) {
  const g = new THREE.Group();
  const snow = mat("#ffffff", { roughness: 0.95, emissive: "#9fb6d6", emissiveIntensity: 0.12 });
  const ball = (r, y) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), snow); m.position.y = y; m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  ball(0.46, 0.4); ball(0.34, 1.0);
  const head = new THREE.Group(); head.position.y = 1.5; g.add(head);
  const hm = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 18), snow); hm.castShadow = true; head.add(hm);
  const coal = mat("#1d1a1c", { roughness: 0.5 });
  for (const x of [-0.09, 0.09]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), coal); e.position.set(x, 0.06, 0.22); head.add(e); }
  for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), coal); m.position.set(Math.sin(a) * 0.16, -0.1 - Math.cos(a) * 0.04 + 0.04, 0.2); head.add(m); }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.28, 12), mat("#f08a24"));
  nose.rotation.x = PI / 2; nose.position.set(0, -0.01, 0.36); head.add(nose);
  for (const y of [0.88, 1.08]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), coal); b.position.set(0, y, 0.33); g.add(b); }
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 10, 28), mat("#c8102e"));
  scarf.rotation.x = PI / 2; scarf.position.y = 1.3; g.add(scarf);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.05), mat("#a50d26"));
  tail.position.set(0.14, 1.12, 0.22); tail.rotation.z = 0.25; g.add(tail);
  addSantaHat(head).scale.setScalar(0.42);
  head.children.at(-1).position.set(0, 0.2, 0);
  // Arme: Äste. Der rechte (vom Schneemann aus) wirft
  const wood = mat("#5b3a1e");
  const arm = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(0.3 * side, 1.05, 0);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.7, 6), wood);
    stick.position.set(0.32 * side, 0, 0); stick.rotation.z = (PI / 2) * side; stick.castShadow = true;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.2, 5), wood);
    twig.position.set(0.55 * side, 0.08, 0); twig.rotation.z = 0.6 * side;
    pivot.add(stick, twig);
    pivot.rotation.z = 0.45 * side;
    g.add(pivot);
    return pivot;
  };
  arm(1);
  const throwArm = arm(-1);
  g.scale.setScalar(scale);
  g.position.copy(pos);
  g.lookAt(face.x, pos.y, face.z);
  scene.add(g);

  const flying = [];
  let throwT = -1, clock = 0;
  const handWorld = () => { const p = new THREE.Vector3(-0.68, 0, 0); return throwArm.localToWorld(p); };
  const puff = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, emissive: "#ffffff", emissiveIntensity: 0.6 });
  return {
    group: g,
    // Wirft auf target (Vector3 oder Funktion, die ihn liefert). onHit wird beim Aufprall gerufen.
    throwAt(target, onHit) {
      throwT = clock;
      setTimeout(() => {
        const from = handWorld();
        const to = typeof target === "function" ? target() : target.clone();
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), puff);
        m.position.copy(from); m.castShadow = true;
        scene.add(m);
        flying.push({ m, from, to, t0: clock, dur: 0.75, onHit, target });
      }, 260);
    },
    step(dt) {
      clock += dt;
      // Wurfbewegung: ausholen, schleudern
      const k = throwT < 0 ? 1 : (clock - throwT) / 0.55;
      throwArm.rotation.z = -0.45 + (k < 1 ? (k < 0.45 ? -1.4 * (k / 0.45) : -1.4 + 2.6 * ((k - 0.45) / 0.55)) * Math.sin(Math.min(1, k) * PI) : 0);
      g.children[1].position.y = 1.0 + Math.sin(clock * 2) * 0.01;
      head.rotation.z = Math.sin(clock * 1.3) * 0.05;
      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i];
        if (typeof f.target === "function") f.to = f.target();
        const t = Math.min(1, (clock - f.t0) / f.dur);
        f.m.position.lerpVectors(f.from, f.to, t);
        f.m.position.y += Math.sin(PI * t) * 1.6;
        f.m.rotation.x += dt * 9;
        if (t >= 1) { scene.remove(f.m); f.m.geometry.dispose(); flying.splice(i, 1); f.onHit?.(f.to); }
      }
    },
  };
}

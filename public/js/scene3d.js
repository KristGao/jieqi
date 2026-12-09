import * as THREE from '/vendor/three.module.js';

const RADIUS = 2.62;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function makeGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,246,220,0.95)');
  glow.addColorStop(0.25, 'rgba(255,196,110,0.55)');
  glow.addColorStop(0.55, 'rgba(255,160,70,0.16)');
  glow.addColorStop(1, 'rgba(255,160,70,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeLacquer() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const wash = ctx.createLinearGradient(0, 0, 0, 256);
  wash.addColorStop(0, '#243246');
  wash.addColorStop(0.5, '#101820');
  wash.addColorStop(1, '#2a2118');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = 'rgba(212, 180, 120, 0.45)';
  ctx.lineWidth = 1.2;
  for (let i = 1; i < 8; i += 1) {
    const y = (i / 8) * 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i += 1) {
    const x = (i / 12) * 512;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244, 236, 220, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(512, 128);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeLabel(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);
  ctx.font = '600 48px "Noto Serif SC", "Songti SC", serif';
  ctx.fillStyle = 'rgba(244, 236, 220, 0.94)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.86, 0.32, 1);
  return sprite;
}

const SEASON_TINT = {
  spring: { fog: 0x1a3330, particle: 0xf0c4cc, ambient: 0xd5efe4, sun: 0xfff0c8 },
  summer: { fog: 0x12312e, particle: 0xf2d48a, ambient: 0xffe2c4, sun: 0xfff6d8 },
  autumn: { fog: 0x3a2414, particle: 0xe39a4a, ambient: 0xf0d2b0, sun: 0xffe0b0 },
  winter: { fog: 0x172033, particle: 0xe7eef8, ambient: 0xd5e2f4, sun: 0xfff4dd },
};

export function createArmillary(canvas, options) {
  const onSelect = options.onSelect;
  const onHover = options.onHover || function () {};
  const terms = options.terms;
  const mobile = window.matchMedia('(max-width: 768px)').matches;
  let reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || options.reducedMotion;

  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.35 : 1.7));

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x172033, 0.035);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);

  const ambient = new THREE.AmbientLight(0xd5e2f4, 0.72);
  const key = new THREE.DirectionalLight(0xfff1d6, 1.35);
  key.position.set(4.5, 6.2, 3.4);
  scene.add(ambient, key);

  const root = new THREE.Group();
  scene.add(root);

  const lacquer = new THREE.Mesh(
    new THREE.SphereGeometry(0.78, 48, 48),
    new THREE.MeshStandardMaterial({ map: makeLacquer(), roughness: 0.72, metalness: 0.18 })
  );
  root.add(lacquer);

  const gold = new THREE.MeshStandardMaterial({
    color: 0xd7b56d,
    metalness: 0.82,
    roughness: 0.28,
    emissive: 0x4a3414,
    emissiveIntensity: 0.35,
  });
  const pale = new THREE.MeshStandardMaterial({
    color: 0xb7d8d0,
    metalness: 0.45,
    roughness: 0.35,
    emissive: 0x12312c,
    emissiveIntensity: 0.25,
  });

  const equator = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.012, 12, 120), pale);
  equator.rotation.x = Math.PI / 2;
  root.add(equator);

  const meridian = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.012, 12, 140), pale);
  root.add(meridian);

  const axis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 2.7, 10),
    new THREE.MeshBasicMaterial({ color: 0xe6d3a4 })
  );
  root.add(axis);

  const ecliptic = new THREE.Group();
  ecliptic.rotation.x = THREE.MathUtils.degToRad(23.44);
  root.add(ecliptic);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.028, 16, 180), gold);
  ring.rotation.x = Math.PI / 2;
  ecliptic.add(ring);

  const beads = [];
  terms.forEach((term) => {
    const bead = new THREE.Mesh(
      new THREE.SphereGeometry(term.lon % 90 === 0 ? 0.085 : 0.058, 20, 20),
      new THREE.MeshStandardMaterial({
        color: 0xf0d7a2,
        emissive: 0x3a2812,
        emissiveIntensity: 0.6,
        roughness: 0.35,
        metalness: 0.4,
      })
    );
    bead.userData.key = term.key;
    bead.userData.name = term.name;
    place(bead, term.lon, RADIUS);
    ecliptic.add(bead);
    beads.push(bead);
    if (term.lon % 90 === 0) {
      const label = makeLabel(term.name);
      label.userData.label = term.name;
      place(label, term.lon, RADIUS + 0.42);
      ecliptic.add(label);
    }
  });

  const sun = new THREE.Group();
  const sunBody = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 28, 28),
    new THREE.MeshBasicMaterial({ color: 0xfff4d2 })
  );
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlow(),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  sunGlow.scale.set(1.35, 1.35, 1);
  sun.add(sunBody, sunGlow);
  const sunLight = new THREE.PointLight(0xffd7a2, 6, 14, 2);
  sun.add(sunLight);
  ecliptic.add(sun);

  const count = reduced ? 0 : (mobile ? 280 : 680);
  const positions = new Float32Array(Math.max(count, 1) * 3);
  const speeds = new Float32Array(Math.max(count, 1));
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 16;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 10;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 12;
    speeds[i] = 0.25 + Math.random() * 0.75;
  }
  const particlesGeo = new THREE.BufferGeometry();
  particlesGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particlesMat = new THREE.PointsMaterial({
    color: 0xe7eef8,
    size: mobile ? 0.07 : 0.09,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const particles = new THREE.Points(particlesGeo, particlesMat);
  if (count > 0) scene.add(particles);

  const homeDist = mobile ? 9.6 : 9.1;
  let yaw = 0.62;
  let pitch = 0.36;
  let dist = homeDist;
  let selected = '';
  let season = 'winter';
  let auto = !reduced;
  let dragging = false;
  let pointer = null;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function place(object, lonDeg, radius) {
    const rad = lonDeg * Math.PI / 180;
    object.position.set(Math.cos(rad) * radius, 0, -Math.sin(rad) * radius);
  }

  function look() {
    const cp = Math.cos(pitch);
    camera.position.set(dist * cp * Math.sin(yaw), dist * Math.sin(pitch), dist * cp * Math.cos(yaw));
    camera.lookAt(0, 0.05, 0);
  }

  function resize() {
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    if (width < 2 || height < 2) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 800 ? 1.35 : 1.7));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function ndcFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pick(event) {
    ndcFromEvent(event);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(beads, false);
    return hits[0] ? hits[0].object : null;
  }

  function hover(event) {
    if (dragging) return;
    const hit = pick(event);
    if (!hit) {
      onHover(null);
      canvas.style.cursor = 'grab';
      return;
    }
    const rect = canvas.getBoundingClientRect();
    canvas.style.cursor = 'pointer';
    onHover({
      key: hit.userData.key,
      name: hit.userData.name,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  }

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    auto = false;
    pointer = { x: event.clientX, y: event.clientY, yaw: yaw, pitch: pitch };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging || !pointer) {
      hover(event);
      return;
    }
    yaw = pointer.yaw + (event.clientX - pointer.x) * 0.005;
    pitch = clamp(pointer.pitch + (event.clientY - pointer.y) * 0.004, 0.08, 1.15);
  });
  function endDrag(event) {
    if (!pointer) return;
    const moved = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
    dragging = false;
    pointer = null;
    canvas.style.cursor = 'grab';
    if (moved < 6) {
      const hit = pick(event);
      if (hit && onSelect) onSelect(hit.userData.key);
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => {
    dragging = false;
    pointer = null;
  });
  canvas.addEventListener('pointerleave', () => onHover(null));
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    dist = clamp(dist + event.deltaY * 0.0045, 5.4, 12);
  }, { passive: false });

  let frame = 0;
  const clock = new THREE.Clock();
  function animate() {
    frame = requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    if (auto && !reduced) yaw += 0.00085;
    if (!reduced) lacquer.rotation.y += 0.0018;
    sunGlow.scale.setScalar(1.25 + Math.sin(t * 2.2) * 0.06);
    beads.forEach((bead) => {
      const target = bead.userData.key === selected ? 1.7 : 1;
      const next = bead.scale.x + (target - bead.scale.x) * 0.14;
      bead.scale.setScalar(next);
    });
    if (count > 0 && !reduced) {
      const fall = season === 'spring' ? 0.55 : (season === 'summer' ? 0.08 : -1);
      const arr = particlesGeo.attributes.position.array;
      for (let i = 0; i < count; i += 1) {
        arr[i * 3 + 1] += speeds[i] * 0.012 * fall;
        arr[i * 3] += Math.sin(t * 0.4 + i) * 0.002;
        if (arr[i * 3 + 1] > 5.4) arr[i * 3 + 1] = -5.4;
        if (arr[i * 3 + 1] < -5.4) arr[i * 3 + 1] = 5.4;
      }
      particlesGeo.attributes.position.needsUpdate = true;
    }
    look();
    renderer.render(scene, camera);
  }

  resize();
  look();
  animate();

  function repaintLabels() {
    ecliptic.children.forEach((child) => {
      if (!child.isSprite || !child.userData.label) return;
      const canvas = child.material.map.image;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 48px "Noto Serif SC", "Songti SC", serif';
      ctx.fillStyle = 'rgba(244, 236, 220, 0.94)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(child.userData.label, 128, 50);
      child.material.map.needsUpdate = true;
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(repaintLabels);

  return {
    resize: resize,
    setLongitude(lon) {
      place(sun, lon, RADIUS);
    },
    highlight(key) {
      selected = key;
      beads.forEach((bead) => {
        const on = bead.userData.key === key;
        bead.material.emissive.set(on ? 0xffb45a : 0x3a2812);
        bead.material.color.set(on ? 0xfff1cf : 0xf0d7a2);
      });
    },
    setSeason(name) {
      season = SEASON_TINT[name] ? name : 'winter';
      const tint = SEASON_TINT[season];
      scene.fog.color.setHex(tint.fog);
      particlesMat.color.setHex(tint.particle);
      ambient.color.setHex(tint.ambient);
      sunBody.material.color.setHex(tint.sun);
    },
    setReducedMotion(flag) {
      reduced = Boolean(flag);
      if (reduced) auto = false;
    },
    resetView() {
      yaw = 0.62;
      pitch = 0.36;
      dist = homeDist;
      auto = !reduced;
    },
    dispose() {
      cancelAnimationFrame(frame);
      renderer.dispose();
    },
  };
}

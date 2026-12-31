import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import type { RouteId, SeasonType } from '../../types/universe';

export type ForestZoneId = 'overview' | 'tree' | 'garden' | 'lake' | 'grove' | 'meadow';

interface ZoneMeta {
  id: ForestZoneId;
  label: string;
  description: string;
  route?: RouteId;
  camera: [number, number, number];
  target: [number, number, number];
}

export const FOREST_ZONES: ZoneMeta[] = [
  {
    id: 'overview',
    label: 'Overview',
    description: 'Orbit your floating sanctuary suspended above the clouds.',
    camera: [20.5, 10.6, 22.8],
    target: [0, 0.8, 0],
  },
  {
    id: 'tree',
    label: 'Great Tree',
    description: 'Grows fuller and brighter with every level you reach.',
    route: 'growth',
    camera: [6.8, 5.4, 9.2],
    target: [0, 3.2, 0],
  },
  {
    id: 'garden',
    label: 'Garden',
    description: 'Each glowing bloom mirrors a habit inside My Garden.',
    route: 'garden',
    camera: [-9.2, 3.8, 9.4],
    target: [-5.2, 0.7, 3.8],
  },
  {
    id: 'lake',
    label: 'Quiet Lake',
    description: 'Mirror-calm water reflecting the moon and your breath.',
    route: 'peace',
    camera: [11.2, 4.0, 10.0],
    target: [5.4, 0.4, 3.6],
  },
  {
    id: 'grove',
    label: 'Memory Grove',
    description: 'Pale silver birches holding your preserved memories.',
    route: 'memories',
    camera: [-10.5, 4.6, -2.5],
    target: [-5.5, 1.2, -5.2],
  },
  {
    id: 'meadow',
    label: 'Meadow',
    description: 'Misty overlook gazing toward floating vision islands.',
    route: 'vision',
    camera: [10.4, 4.6, -2.8],
    target: [5.4, 1.0, -5.4],
  },
];

interface SeasonPalette {
  sky: number;
  fog: number;
  ground: number;
  hill: number;
  rock: number;
  cloud: number;
  canopy: number[];
  water: number;
  moon: number;
  sun: number;
  hemiSky: number;
  hemiGround: number;
  starsOpacity: number;
  moteColor: number;
  lantern: number;
}

const SEASON_PALETTES: Record<SeasonType, SeasonPalette> = {
  spring: {
    sky: 0x2e2b4b,
    fog: 0x353156,
    ground: 0x4b706d,
    hill: 0x3c5b5c,
    rock: 0x292440,
    cloud: 0x6c6089,
    canopy: [0xa8c7b7, 0xb8a5dc, 0x9dbcd0, 0xd8a9bd],
    water: 0x6995b5,
    moon: 0xf6f3fc,
    sun: 0xffeef6,
    hemiSky: 0xc2b9e6,
    hemiGround: 0x1b1930,
    starsOpacity: 0.78,
    moteColor: 0xf0edf6,
    lantern: 0xfce6cc,
  },
  summer: {
    sky: 0x1e1d36,
    fog: 0x22203e,
    ground: 0x354958,
    hill: 0x2a3b4b,
    rock: 0x2c2845,
    cloud: 0x493b5d,
    canopy: [0x6f92a3, 0x8e7eb8, 0x5c807a, 0xc996ae],
    water: 0x537a9c,
    moon: 0xf4f2fc,
    sun: 0xc9daf0,
    hemiSky: 0x8d89c2,
    hemiGround: 0x19182c,
    starsOpacity: 0.9,
    moteColor: 0x9dbcd0,
    lantern: 0xf3d4b8,
  },
  autumn: {
    sky: 0x483854,
    fog: 0x4d3c59,
    ground: 0x5b4a5e,
    hill: 0x4c3c50,
    rock: 0x31263d,
    cloud: 0x8c6d84,
    canopy: [0xd8a9bd, 0xb896bd, 0xc78f98, 0x9685b0],
    water: 0x7882a6,
    moon: 0xf7e6ee,
    sun: 0xf2c9d4,
    hemiSky: 0xcfaab8,
    hemiGround: 0x281e30,
    starsOpacity: 0.78,
    moteColor: 0xd8a9bd,
    lantern: 0xffe0be,
  },
  winter: {
    sky: 0x262c44,
    fog: 0x2d3550,
    ground: 0xc7d2e0,
    hill: 0xaab8cc,
    rock: 0x3a405c,
    cloud: 0xd5deeb,
    canopy: [0x9dbcd0, 0xd8e0ee, 0x8498b8, 0xb8b2d6],
    water: 0x6f93b0,
    moon: 0xf7f9ff,
    sun: 0xdce8fa,
    hemiSky: 0xbdd0e8,
    hemiGround: 0x2a2f47,
    starsOpacity: 0.88,
    moteColor: 0xe6f0ff,
    lantern: 0xe8d9ff,
  },
};

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function createBarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#5a5068';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(34,29,48,0.38)' : 'rgba(182,170,204,0.22)';
      const x = (i * 19) % 128;
      ctx.fillRect(x, 0, 3 + (i % 4), 128);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function ForestScene3D({
  season,
  level,
  activeZone,
  onSelectZone,
  onSeasonChange,
  onNavigate,
}: {
  season: SeasonType;
  level: number;
  activeZone: ForestZoneId;
  onSelectZone: (zone: ForestZoneId) => void;
  onSeasonChange: (season: SeasonType) => void;
  onNavigate: (route: RouteId) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [dockOpen, setDockOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 640 : true));

  const callbacksRef = useRef({ onSelectZone });
  callbacksRef.current = { onSelectZone };

  const sceneStateRef = useRef<{
    applySeason?: (s: SeasonType) => void;
    focusZone?: (z: ForestZoneId) => void;
    updateTreeScale?: (lvl: number) => void;
  }>({});

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 480;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    // Scene + environment map
    const scene = new THREE.Scene();
    const initialPalette = SEASON_PALETTES[season];
    scene.background = new THREE.Color(initialPalette.sky);
    scene.fog = new THREE.FogExp2(initialPalette.fog, 0.014);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.42;
    }
    pmrem.dispose();

    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(aspect < 0.85 ? 54 : 42, aspect, 0.2, 160);
    camera.position.set(20.5, 10.6, 22.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.8, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 + 0.12;
    controls.minDistance = 5.5;
    controls.maxDistance = 38;
    controls.update();

    // Atmospheric three-point moonlight rig
    const hemi = new THREE.HemisphereLight(initialPalette.hemiSky, initialPalette.hemiGround, 0.68);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(initialPalette.sun, 1.25);
    sun.position.set(14, 18, 12);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      const d = 18;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0xa99acd, 0.65);
    rim.position.set(-16, 10, -14);
    scene.add(rim);

    // Shared dreamscape materials
    const barkTex = createBarkTexture();
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barkTex,
      roughness: 0.9,
      metalness: 0.04,
    });
    const groundMat = new THREE.MeshStandardMaterial({
      color: initialPalette.ground,
      roughness: 0.92,
      metalness: 0,
    });
    const hillMat = new THREE.MeshStandardMaterial({
      color: initialPalette.hill,
      roughness: 0.92,
      metalness: 0,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: initialPalette.rock,
      roughness: 0.88,
      metalness: 0.06,
      flatShading: true,
    });
    const cloudMat = new THREE.MeshStandardMaterial({
      color: initialPalette.cloud,
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: 0.52,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xd9d4e6,
      roughness: 0.8,
      metalness: 0.08,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x7c6f8c,
      roughness: 0.76,
      metalness: 0.06,
    });
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfff5e8,
      emissive: initialPalette.lantern,
      emissiveIntensity: 1.05,
      roughness: 0.2,
      metalness: 0.1,
    });
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: initialPalette.water,
      roughness: 0.1,
      metalness: 0.22,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.9,
    });
    const canopyMats = initialPalette.canopy.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.78,
          metalness: 0.02,
        })
    );

    // ---------------------------------------------------------
    // FLOATING SANCTUARY SKY ISLAND + TAPERED ROCK UNDERSIDE
    // ---------------------------------------------------------
    const islandTopGeo = new THREE.CylinderGeometry(12.2, 11.4, 0.9, 28);
    const islandTop = new THREE.Mesh(islandTopGeo, groundMat);
    islandTop.position.y = -0.45;
    islandTop.receiveShadow = true;
    scene.add(islandTop);

    const undersideGeo = new THREE.ConeGeometry(11.3, 8.2, 13, 2);
    undersideGeo.rotateX(Math.PI);
    const undersidePos = undersideGeo.attributes.position;
    for (let i = 0; i < undersidePos.count; i++) {
      const y = undersidePos.getY(i);
      if (y < 3.6 && y > -3.8) {
        const j = 0.86 + Math.sin(i * 3.17) * 0.16;
        undersidePos.setX(i, undersidePos.getX(i) * j);
        undersidePos.setZ(i, undersidePos.getZ(i) * j);
      }
    }
    undersideGeo.computeVertexNormals();
    const underside = new THREE.Mesh(undersideGeo, rockMat);
    underside.position.y = -4.9;
    scene.add(underside);

    // Gentle rolling mounds on the island top
    const moundGeo = new THREE.SphereGeometry(1, 18, 12);
    [
      { x: -5.4, z: -5.0, sx: 4.5, sy: 0.95, sz: 4.0 },
      { x: 5.2, z: -5.2, sx: 4.8, sy: 1.05, sz: 4.2 },
      { x: -7.5, z: 3.8, sx: 3.5, sy: 0.75, sz: 3.5 },
    ].forEach((m) => {
      const mesh = new THREE.Mesh(moundGeo, hillMat);
      mesh.position.set(m.x, -0.18, m.z);
      mesh.scale.set(m.sx, m.sy, m.sz);
      mesh.receiveShadow = true;
      scene.add(mesh);
    });

    // ---------------------------------------------------------
    // 3 SATELLITE FLOATING ISLANDS IN THE SURREAL HORIZON
    // ---------------------------------------------------------
    const isletSpecs: { x: number; y: number; z: number; r: number; h: number; treeScale: number }[] = [
      { x: -16.5, y: 2.2, z: -10.5, r: 2.8, h: 4.2, treeScale: 0.95 },
      { x: 17.2, y: 3.4, z: -9.0, r: 3.2, h: 4.8, treeScale: 1.08 },
      { x: 11.8, y: -1.8, z: -18.0, r: 2.2, h: 3.4, treeScale: 0.78 },
    ];
    isletSpecs.forEach((iso, idx) => {
      const g = new THREE.Group();
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(iso.r, iso.r * 0.88, 0.5, 12), groundMat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(iso.r * 0.86, iso.h, 8), rockMat);
      cone.rotation.x = Math.PI;
      cone.position.y = -iso.h / 2 - 0.2;
      g.add(cap, cone);

      const miniTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 2.1, 7), barkMat);
      miniTrunk.position.y = 1.25;
      const miniCrown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), canopyMats[idx % canopyMats.length]);
      miniCrown.position.y = 2.65;
      miniCrown.scale.set(1.1, 0.9, 1.1);
      g.add(miniTrunk, miniCrown);

      g.scale.setScalar(iso.treeScale);
      g.position.set(iso.x, iso.y, iso.z);
      scene.add(g);
    });

    // ---------------------------------------------------------
    // DRIFTING CLOUD SEA LAYERS BENEATH THE ISLAND
    // ---------------------------------------------------------
    const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
    const cloudPositions = [
      [-14, -4.6, -6, 6.2, 1.1, 4.5],
      [12, -5.2, 8, 6.8, 1.2, 4.8],
      [-6, -6.2, 14, 7.5, 1.3, 5.2],
      [4, -7.0, -14, 8.2, 1.3, 5.5],
      [-20, -2.8, 8, 5.4, 1.0, 4.0],
      [20, -3.5, -2, 5.8, 1.1, 4.2],
      [0, -8.5, 0, 14, 1.4, 12],
    ];
    cloudPositions.forEach(([x, y, z, sx, sy, sz]) => {
      const c = new THREE.Mesh(cloudGeo, cloudMat);
      c.position.set(x, y, z);
      c.scale.set(sx, sy, sz);
      scene.add(c);
    });

    // ---------------------------------------------------------
    // CELESTIAL MOON + STARFIELD / LUMINOUS MOTES
    // ---------------------------------------------------------
    const moonMat = new THREE.MeshBasicMaterial({ color: initialPalette.moon });
    const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 24), moonMat);
    moonMesh.position.set(-22, 18, -32);
    scene.add(moonMesh);

    const moonHaloMat = new THREE.MeshBasicMaterial({
      color: initialPalette.moon,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const moonHalo = new THREE.Mesh(new THREE.CircleGeometry(6.8, 32), moonHaloMat);
    moonHalo.position.set(-22, 18, -32.2);
    moonHalo.lookAt(camera.position);
    scene.add(moonHalo);

    const starCount = 180;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = (i * 2.39996) % (Math.PI * 2);
      const phi = Math.acos(1 - ((i + 0.5) / starCount) * 1.15);
      const radius = 36 + (i % 7) * 2.4;
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = 6 + radius * Math.cos(phi) * 0.55;
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: initialPalette.moteColor,
      size: 0.28,
      transparent: true,
      opacity: initialPalette.starsOpacity,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Subtle soft radial contact shadow disc under the Great Tree
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.5, 32),
      new THREE.MeshBasicMaterial({
        color: 0x161428,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.025;
    scene.add(shadowDisc);

    // Interactable proxy array
    const clickProxies: THREE.Mesh[] = [];
    const registerZoneProxy = (zone: ForestZoneId, x: number, y: number, z: number, radius: number) => {
      const proxy = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      proxy.position.set(x, y, z);
      proxy.userData.zone = zone;
      clickProxies.push(proxy);
      scene.add(proxy);
    };

    // ---------------------------------------------------------
    // ZONE 1: THE GREAT DREAM TREE (Composite 12+ parts)
    // ---------------------------------------------------------
    const greatTree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.08, 4.4, 14), barkMat);
    trunk.position.y = 2.15;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    greatTree.add(trunk);

    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const root = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.6, 8), barkMat);
      root.position.set(Math.cos(angle) * 0.92, 0.32, Math.sin(angle) * 0.92);
      root.rotation.z = -Math.cos(angle) * 0.85;
      root.rotation.x = Math.sin(angle) * 0.85;
      greatTree.add(root);
    }

    const branchSpecs = [
      { pos: [-1.05, 3.85, 0.4], rot: [0.35, 0, 0.78], len: 2.2 },
      { pos: [1.0, 3.7, -0.35], rot: [-0.25, 0, -0.72], len: 2.1 },
      { pos: [0.1, 4.1, 0.95], rot: [0.72, 0, 0.1], len: 1.9 },
    ];
    branchSpecs.forEach((b) => {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, b.len, 8), barkMat);
      br.position.set(b.pos[0], b.pos[1], b.pos[2]);
      br.rotation.set(b.rot[0], b.rot[1], b.rot[2]);
      greatTree.add(br);
    });

    const canopyGroup = new THREE.Group();
    const clusterGeo = new THREE.IcosahedronGeometry(1, 2);
    const clusters: { pos: [number, number, number]; s: [number, number, number]; mat: number }[] = [
      { pos: [0, 5.4, 0], s: [2.7, 1.9, 2.5], mat: 0 },
      { pos: [-1.9, 4.65, 0.7], s: [1.85, 1.35, 1.7], mat: 1 },
      { pos: [1.9, 4.6, -0.55], s: [1.9, 1.4, 1.75], mat: 2 },
      { pos: [0.35, 4.85, 1.6], s: [1.65, 1.2, 1.5], mat: 3 },
      { pos: [-0.8, 5.9, -1.1], s: [1.75, 1.35, 1.65], mat: 2 },
      { pos: [1.1, 5.85, 0.95], s: [1.5, 1.15, 1.4], mat: 1 },
      { pos: [0, 6.7, -0.1], s: [1.45, 1.05, 1.35], mat: 0 },
    ];
    clusters.forEach((c) => {
      const puff = new THREE.Mesh(clusterGeo, canopyMats[c.mat]);
      puff.position.set(c.pos[0], c.pos[1], c.pos[2]);
      puff.scale.set(c.s[0], c.s[1], c.s[2]);
      puff.castShadow = true;
      canopyGroup.add(puff);
    });
    greatTree.add(canopyGroup);

    // Dew-drop glowing lanterns hanging beneath the canopy
    [
      [1.65, 3.3, 0.4],
      [-1.55, 3.45, 0.95],
      [0.35, 3.6, 1.8],
    ].forEach(([lx, ly, lz]) => {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6), stoneMat);
      chain.position.set(lx, ly + 0.45, lz);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), lanternGlassMat);
      orb.position.set(lx, ly, lz);
      greatTree.add(chain, orb);
    });

    // Dream stone bench
    const bench = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.56), stoneMat);
    seat.position.y = 0.45;
    bench.add(seat);
    [-0.65, 0.65].forEach((bx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.44), woodMat);
      leg.position.set(bx, 0.225, 0);
      bench.add(leg);
    });
    bench.position.set(0.2, 0, 1.95);
    bench.rotation.y = -0.12;
    greatTree.add(bench);

    scene.add(greatTree);
    registerZoneProxy('tree', 0, 3.5, 0, 3.2);

    // ---------------------------------------------------------
    // ZONE 2: LUMINOUS GARDEN (front-left)
    // ---------------------------------------------------------
    const gardenGroup = new THREE.Group();
    const stoneGeo = new THREE.CylinderGeometry(0.45, 0.5, 0.1, 10);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(stoneGeo, stoneMat);
      s.position.set(-1.6 - i * 0.72, 0.04, 1.8 + Math.sin(i * 0.8) * 0.75);
      s.scale.set(1, 1, 0.8 + (i % 2) * 0.2);
      gardenGroup.add(s);
    }

    const flowerCount = 54;
    const stemGeo = new THREE.CylinderGeometry(0.025, 0.032, 0.48, 5);
    const headGeo = new THREE.DodecahedronGeometry(0.15, 0);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x6f988d, roughness: 0.85 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 });
    const stems = new THREE.InstancedMesh(stemGeo, stemMat, flowerCount);
    const heads = new THREE.InstancedMesh(headGeo, headMat, flowerCount);
    const flowerColors = [0xd8a9bd, 0xa99acd, 0xf0edf6, 0x9dbcd0, 0xa8c7b7];
    for (let i = 0; i < flowerCount; i++) {
      const angle = (i / flowerCount) * Math.PI * 2 * 3;
      const radius = 0.8 + ((i * 37) % 100) / 36;
      const fx = -5.2 + Math.cos(angle) * radius;
      const fz = 3.8 + Math.sin(angle) * radius;
      const scale = 0.8 + ((i * 19) % 30) / 100;
      _dummy.position.set(fx, 0.24 * scale, fz);
      _dummy.scale.setScalar(scale);
      _dummy.rotation.set(0, angle, 0);
      _dummy.updateMatrix();
      stems.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(fx, 0.5 * scale, fz);
      _dummy.updateMatrix();
      heads.setMatrixAt(i, _dummy.matrix);
      _color.setHex(flowerColors[i % flowerColors.length]);
      heads.setColorAt(i, _color);
    }
    stems.computeBoundingSphere();
    heads.computeBoundingSphere();
    gardenGroup.add(stems, heads);
    scene.add(gardenGroup);
    registerZoneProxy('garden', -5.2, 0.8, 3.8, 2.8);

    // ---------------------------------------------------------
    // ZONE 3: MIRROR MOONLIT LAKE (front-right)
    // ---------------------------------------------------------
    const lakeGroup = new THREE.Group();
    const waterGeo = new THREE.CircleGeometry(3.4, 32);
    waterGeo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(5.4, 0.05, 3.6);
    water.scale.set(1.25, 1, 0.92);
    lakeGroup.add(water);

    // Curved alabaster pier
    const pier = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.05), stoneMat);
    deck.position.y = 0.28;
    pier.add(deck);
    [-1.05, 1.05].forEach((px) => {
      [-0.4, 0.4].forEach((pz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.72, 8), woodMat);
        post.position.set(px, 0.26, pz);
        pier.add(post);
      });
    });
    pier.position.set(2.9, 0, 3.6);
    lakeGroup.add(pier);

    // Floating moon lantern beside pier
    const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.65, 6), stoneMat);
    lBase.position.set(3.1, 0.32, 2.4);
    const lGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), lanternGlassMat);
    lGlow.position.set(3.1, 0.84, 2.4);
    lakeGroup.add(lBase, lGlow);

    const rockGeo = new THREE.DodecahedronGeometry(0.38, 1);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 1.65 + 0.5;
      const rk = new THREE.Mesh(rockGeo, stoneMat);
      rk.position.set(5.4 + Math.cos(ang) * 4.2, 0.12, 3.6 + Math.sin(ang) * 3.1);
      rk.scale.set(1.2, 0.55 + (i % 3) * 0.15, 0.9);
      lakeGroup.add(rk);
    }
    scene.add(lakeGroup);
    registerZoneProxy('lake', 5.4, 0.6, 3.6, 3.2);

    // ---------------------------------------------------------
    // ZONE 4: MEMORY GROVE (back-left)
    // ---------------------------------------------------------
    const groveGroup = new THREE.Group();
    const birchMat = new THREE.MeshStandardMaterial({ color: 0xe6e2f2, roughness: 0.75 });
    const archLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.6, 8), stoneMat);
    archLeft.position.set(-4.6, 1.3, -3.2);
    const archRight = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.6, 8), stoneMat);
    archRight.position.set(-6.4, 1.3, -3.2);
    const archTop = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.09, 8, 24, Math.PI), stoneMat);
    archTop.position.set(-5.5, 2.55, -3.2);
    groveGroup.add(archLeft, archRight, archTop);

    [
      [-5.6, -5.6, 1.05],
      [-7.2, -4.8, 0.9],
      [-4.2, -6.2, 0.95],
      [-6.8, -6.9, 1.12],
    ].forEach(([tx, tz, sc], idx) => {
      const t = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 3.1, 8), birchMat);
      tr.position.y = 1.55;
      const cn = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), canopyMats[idx % canopyMats.length]);
      cn.position.y = 3.2;
      cn.scale.set(1, 1.2, 1);
      t.add(tr, cn);
      t.position.set(tx, 0.2, tz);
      t.scale.setScalar(sc);
      groveGroup.add(t);
    });
    scene.add(groveGroup);
    registerZoneProxy('grove', -5.5, 1.5, -5.2, 3.0);

    // ---------------------------------------------------------
    // ZONE 5: DREAM MEADOW OVERLOOK (back-right)
    // ---------------------------------------------------------
    const meadowGroup = new THREE.Group();
    const fencePosts = [3.6, 5.2, 6.8, 8.4];
    fencePosts.forEach((fx) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.85, 8), stoneMat);
      post.position.set(fx, 0.48, -3.6);
      meadowGroup.add(post);
    });
    const rail = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.08, 0.08), stoneMat);
    rail.position.set(6, 0.72, -3.6);
    meadowGroup.add(rail);
    scene.add(meadowGroup);
    registerZoneProxy('meadow', 5.4, 1.2, -5.4, 3.0);

    // On-Demand Render Scheduler + Software-WebGL Pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let transitioning = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        renderDirty = false;
        const dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        if (transitioning) {
          if (isSoftwareGl) {
            camera.position.copy(_targetPos);
            controls.target.copy(_targetLook);
            transitioning = false;
          } else {
            camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 4.5, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 4.5, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 4.5, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 4.5, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 4.5, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 4.5, dt);
            if (
              camera.position.distanceTo(_targetPos) < 0.08 &&
              controls.target.distanceTo(_targetLook) < 0.05
            ) {
              transitioning = false;
            }
          }
        }

        moonHalo.lookAt(camera.position);
        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || transitioning) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      transitioning = false;
    });

    const onPointerClick = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickProxies, false);
      if (hits.length > 0) {
        const z = hits[0].object.userData.zone as ForestZoneId;
        callbacksRef.current.onSelectZone(z);
      }
    };
    renderer.domElement.addEventListener('click', onPointerClick);

    const onResize = () => {
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 480;
      const nextAspect = w / h;
      camera.aspect = nextAspect;
      camera.fov = nextAspect < 0.85 ? 54 : 42;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    sceneStateRef.current = {
      applySeason: (s: SeasonType) => {
        const p = SEASON_PALETTES[s];
        scene.background = new THREE.Color(p.sky);
        (scene.fog as THREE.FogExp2).color.setHex(p.fog);
        groundMat.color.setHex(p.ground);
        hillMat.color.setHex(p.hill);
        rockMat.color.setHex(p.rock);
        cloudMat.color.setHex(p.cloud);
        waterMat.color.setHex(p.water);
        moonMat.color.setHex(p.moon);
        moonHaloMat.color.setHex(p.moon);
        starMat.color.setHex(p.moteColor);
        starMat.opacity = p.starsOpacity;
        lanternGlassMat.emissive.setHex(p.lantern);
        sun.color.setHex(p.sun);
        hemi.color.setHex(p.hemiSky);
        hemi.groundColor.setHex(p.hemiGround);
        canopyMats.forEach((m, i) => m.color.setHex(p.canopy[i % p.canopy.length]));
        requestRender();
      },
      focusZone: (z: ForestZoneId) => {
        const meta = FOREST_ZONES.find((f) => f.id === z) ?? FOREST_ZONES[0];
        _targetPos.set(meta.camera[0], meta.camera[1], meta.camera[2]);
        _targetLook.set(meta.target[0], meta.target[1], meta.target[2]);
        transitioning = true;
        requestRender();
      },
      updateTreeScale: (lvl: number) => {
        const grow = Math.min(1.22, 0.85 + lvl * 0.02);
        canopyGroup.scale.setScalar(grow);
        requestRender();
      },
    };

    sceneStateRef.current.updateTreeScale?.(level);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('click', onPointerClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      envTex.dispose();
      barkTex.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    sceneStateRef.current.applySeason?.(season);
  }, [season]);

  useEffect(() => {
    sceneStateRef.current.focusZone?.(activeZone);
  }, [activeZone]);

  useEffect(() => {
    sceneStateRef.current.updateTreeScale?.(level);
  }, [level]);

  const currentMeta = FOREST_ZONES.find((z) => z.id === activeZone) ?? FOREST_ZONES[0];

  if (webglFailed) {
    return (
      <div className="rounded-2xl p-12 bg-cloud-surface dark:bg-[#1F1E37] border border-midnight/12 dark:border-[#F0EDF6]/15 text-center space-y-4">
        <Sparkles className="w-8 h-8 mx-auto text-dream-lavender-deep dark:text-[#9DBCD0]" />
        <h3 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6]">
          Sky Sanctuary overview
        </h3>
        <p className="text-sm text-plum/85 dark:text-[#C3BFD4] max-w-md mx-auto">
          The interactive 3D view is resting on this device. Visit any realm directly below.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          {FOREST_ZONES.filter((z) => z.route).map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => z.route && onNavigate(z.route)}
              className="px-4 py-2 rounded-lg border border-midnight/18 bg-cloud text-midnight text-xs font-medium dark:bg-[#17162A] dark:border-[#9DBCD0]/35 dark:text-[#F0EDF6] cursor-pointer"
            >
              {z.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="forest-3d-viewport"
      data-season={season}
      data-zone={activeZone}
      className="relative w-full h-[460px] sm:h-[560px] rounded-2xl overflow-hidden border border-midnight/15 dark:border-[#F0EDF6]/18 bg-[#1E1D36]"
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal translucent caption overlay (no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4 max-w-[185px] sm:max-w-xs rounded-xl px-3 py-2 sm:px-4 sm:py-3 bg-[#141326]/78 text-[#F0EDF6] border border-[#F0EDF6]/18">
        <span className="block font-mono text-[9px] sm:text-[9.5px] tracking-[0.16em] uppercase text-[#C6DAE8]">
          Sky Island · {season}
        </span>
        <p className="font-serif-display text-lg sm:text-xl leading-tight mt-0.5">{currentMeta.label}</p>
        <p className="hidden sm:block text-xs text-[#CFCBE0] mt-0.5 leading-snug">{currentMeta.description}</p>
        {currentMeta.route && (
          <button
            type="button"
            onClick={() => currentMeta.route && onNavigate(currentMeta.route)}
            className="pointer-events-auto mt-1.5 sm:mt-2 font-mono text-[9.5px] sm:text-[10px] tracking-[0.12em] uppercase text-[#9DBCD0] hover:text-white underline underline-offset-4 cursor-pointer"
          >
            Open realm
          </button>
        )}
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(940px,calc(100%-24px))] flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#141326]/86 text-[#F0EDF6] font-mono text-[10px] tracking-[0.12em] uppercase border border-[#F0EDF6]/20 cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          {dockOpen ? 'Hide controls' : 'Show controls'}
        </button>

        {dockOpen && (
          <div className="w-full rounded-xl px-3 py-2 bg-[#141326]/88 border border-[#F0EDF6]/18 flex flex-col md:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto max-w-full">
              {FOREST_ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => onSelectZone(z.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    activeZone === z.id
                      ? 'bg-[#F0EDF6] text-[#141326]'
                      : 'text-[#C3BFD4] hover:bg-[#2A2847] hover:text-white'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 shrink-0 md:pl-3 md:border-l border-[#F0EDF6]/16">
              {(['spring', 'summer', 'autumn', 'winter'] as SeasonType[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSeasonChange(s)}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[10px] tracking-[0.08em] uppercase transition-colors cursor-pointer ${
                    season === s
                      ? 'bg-[#9DBCD0]/25 text-[#F0EDF6] font-medium border border-[#9DBCD0]/50'
                      : 'text-[#A8A3BD] hover:text-[#F0EDF6] border border-transparent'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

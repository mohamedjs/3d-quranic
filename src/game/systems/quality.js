// Quality presets. Everything expensive reads from here. The game always starts on Lite,
// and only the player changes the quality level in Settings.
export const LEVELS = ['lite', 'low', 'medium', 'high', 'ultra'];

// dpr: resolution scale (capped by the screen, and at 1.5 on phones)
// shadowEvery: re-render the shadow map every N frames (1 = every frame)
// post: post-processing at all (off on LOW: tone mapping is then done by the renderer)
// grass / grassDist: tufts built / drawn · cropDist, bushDist: chunk draw distances (thinned
// toward the edge) · outlineDist: crop ink hulls · npcDist: cast drawn/animated within
// terrainSeg: terrain grid resolution (built once)
// LITE (خفيف جدًا) — for ~5-year-old phones: 30 fps cap, DPR ≤ 1, the sun shadow map is
// rendered once for the static world (re-baked only when the child walks far) and the cast
// get soft blob shadows; env models are merged per chunk × material (no per-model instancing,
// no wind on trees, no ink hulls); grass/crops only round the child; NPCs within 30 m; no
// birds/motes/post; simplest water; shorter fog. See README "Quality levels".
export const PRESETS = {
  lite:   { dpr: 1,    shadowMap: 2048, shadowRange: 70, shadowEvery: Infinity, staticShadow: true, post: false, grass: 2600,  grassDist: 26, cropDist: 16, bushDist: 30, bushLodDist: 16, propDist: 28, outlineDist: 0,  npcDist: 30,  terrainSeg: 208, trees: 0.45, outlines: false, bloom: false, dof: false, particles: 0,    birds: 0, lite: true, fps: 30, fog: [55, 220],  envDist: 86, rocks: 110, heroAccents: 0,  litter: false, cropThin: 0.84, coinSeg: 10, shading: 'toon', texRes: 512,  waterMode: 'lite',   ssao: false,  godRays: false, pointLights: 0, lodDist: 14, treeLodDist: 14, skyOct: 2 },
  low:    { dpr: 0.8,  shadowMap: 1024, shadowRange: 32, shadowEvery: 3,        post: false, grass: 8000,  grassDist: 36, cropDist: 28, bushDist: 56, bushLodDist: 20, propDist: 36, outlineDist: 0,  npcDist: 60,  terrainSeg: 184, trees: 0.5,  outlines: false, bloom: false, dof: false, particles: 0.35, fog: [65, 360],  rocks: 150, heroAccents: 24, cropThin: 0.65, shading: 'toon', texRes: 512,  waterMode: 'low',    ssao: false,  godRays: false, pointLights: 0, lodDist: 28, treeLodDist: 20, skyOct: 3 },
  medium: { dpr: 1,    shadowMap: 2048, shadowRange: 40, shadowEvery: 2,        post: true,  grass: 12000, grassDist: 36, cropDist: 28, bushDist: 64, bushLodDist: 20, propDist: 32, outlineDist: 20, npcDist: 68,  terrainSeg: 160, trees: 0.78, outlines: true,  bloom: true,  dof: true,  particles: 0.7,  fog: [85, 520],  rocks: 200, heroAccents: 40, cropThin: 0.68, shading: 'pbr',  texRes: 1024, waterMode: 'medium', ssao: false,  godRays: false, pointLights: 0, lodDist: 24, treeLodDist: 18, skyOct: 4 },
  high:   { dpr: 1.25, shadowMap: 2048, shadowRange: 50, shadowEvery: 1,        post: true,  grass: 22000, grassDist: 54, cropDist: 44, bushDist: 86, bushLodDist: 30, propDist: 54, outlineDist: 28, npcDist: 75,  terrainSeg: 208, trees: 0.96, outlines: true,  bloom: true,  dof: true,  particles: 1,    fog: [95, 600],  rocks: 300, heroAccents: 58, cropThin: 0.44, shading: 'pbr',  texRes: 2048, waterMode: 'high',   ssao: 'half', godRays: true,  pointLights: 2, lodDist: 40, treeLodDist: 30, skyOct: 4 },
  ultra:  { dpr: 1.75, shadowMap: 4096, shadowRange: 75, shadowEvery: 1,        post: true,  grass: 50000, grassDist: 92, cropDist: 72, bushDist: 150, bushLodDist: 52, propDist: 85, outlineDist: 38, npcDist: 160, terrainSeg: 320, trees: 1,    outlines: true,  bloom: true,  dof: true,  particles: 1,    fog: [110, 680], rocks: 400, heroAccents: 60, cropThin: 0.20, shading: 'pbr',  texRes: 2048, waterMode: 'ultra',  ssao: 'full', godRays: true,  pointLights: 3, lodDist: 80, treeLodDist: 62, skyOct: 4 },
};

export const isMobile = () => typeof navigator !== 'undefined' && (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));   // iPadOS reports as a Mac

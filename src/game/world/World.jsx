import { fetchRetry } from './loaders.js';
import { trackReady } from '../../telemetry.js';
import { perfFrame } from '../../perf.js';
// The scene graph. Suspends until the Blender models and story data are loaded, then
// builds everything once; the game loop starts when it mounts.
import { use, useMemo, useEffect, useLayoutEffect, useRef, useState, lazy, Suspense } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
import { Lighting } from '../lighting/Lighting.jsx';
import { loadEnvironment } from '../lighting/environmentMap.js';
import { Terrain } from '../terrain/Terrain.jsx';
import { buildTerrainGeometryAsync } from '../terrain/terrainGeometry.js';
import { Water } from '../water/Water.jsx';
import { buildWaterBankAsync } from '../water/waterBank.js';
import { Vegetation } from '../vegetation/Vegetation.jsx';
import { Built } from '../buildings/Buildings.jsx';
import { buildVillage } from '../buildings/village.js';
import { buildCanalScene } from './details.js';
import { buildStorySets } from './storySets.js';
import { loadEnvModels, loadAllEnvModels } from './envAssets.js';
import { syncBuildingShading } from '../shaders/buildingMaterial.js';
import { syncPropShading } from '../shaders/propMaterial.js';
import { Props } from './Props.jsx';
import { Environment } from '../environment/Environment.jsx';
import { Player } from '../characters/Player.jsx';
import { Blobs } from '../characters/Blobs.jsx';
import { NPC } from '../npc/NPC.jsx';
import { DialogueSystem } from '../components/DialogueSystem.jsx';
import { clearBootMarker } from '../systems/qualityGuard.js';
import { isIntroActive, notifyIntroGameReady } from '../systems/intro.js';
import { usePreset, useGame, useDetail, qualityReloadState, clearQualityReloadFlag } from '../systems/store.js';
import { createGame } from '../systems/game.js';
import { refs } from '../systems/refs.js';
import { normalizeEncounters } from '../systems/cast.js';
import { height, SPAWN } from '../terrain/heightfield.js';
import { makeLantern } from './lantern.js';
import { PRESETS } from '../systems/quality.js';
import { LAYER_NO_REFLECT } from '../systems/layers.js';
import { yieldToMain, scheduleIdle } from '../systems/yield.js';

// Small non-blocker village dressing props merged per chunk × material on every tier
const VILLAGE_DRESSING = new Set(['pot_plant', 'jar', 'jar_b', 'hay']);

// Post-processing is its own chunk, fetched only on levels that use it. Without it (LOW) the
// renderer does the neutral tone mapping itself, so colours stay the same.
let effectsPromise = null;
const loadEffects = () => (effectsPromise ??= import('../effects/Effects.jsx').then(m => ({ default: m.Effects })));
const Effects = lazy(loadEffects);
function PostFX() {
  const post = usePreset().post, gl = useThree(s => s.gl);
  useLayoutEffect(() => { gl.toneMapping = post ? THREE.NoToneMapping : THREE.CustomToneMapping; }, [gl, post]);   // before the first frame (else every shader compiles twice)
  return post ? <Suspense fallback={null}><Effects /></Suspense> : null;
}

let dataPromise;
const loadData = () => (dataPromise ??= fetchRetry('./data/encounters.json').then(r => {
  if (!r.ok) throw new Error('encounters.json: HTTP ' + r.status);
  return r.json();
}).then(normalizeEncounters));

// Start every download AND cooperative async terrain/water-bank builds the moment this module
// loads, yielding every ~8 ms so the loading spinner and taps stay completely responsive.
const terrainPromises = new Map();
const loadTerrain = detail => {
  if (!terrainPromises.has(detail)) {
    terrainPromises.set(detail, buildTerrainGeometryAsync(PRESETS[detail].terrainSeg));
  }
  return terrainPromises.get(detail);
};
const eagerVeg = qualityReloadState.active && !qualityReloadState.fromTitle;
if (typeof window !== 'undefined') {
  loadEnvironment(); loadData(); loadEnvModels();
  const detail = useGame.getState().detail;
  if (PRESETS[detail]?.post) loadEffects();
  if (eagerVeg) {
    loadAllEnvModels();
    refs.vegReady = new Promise(r => { refs.resolveVeg = r; });
  }
  loadTerrain(detail);
  buildWaterBankAsync(1024);
}

export function World() {
  const detail = useGame(s => s.detail);
  const env = use(loadEnvironment());
  const data = use(loadData());
  const core = use(loadEnvModels());
  const terrain = use(loadTerrain(detail));
  use(buildWaterBankAsync(1024));
  // the plants' models arrive a moment later (<LateVegetation/> waits for them); from then on
  // every consumer gets the full set
  const [all, setAll] = useState(null);
  // quality reload: the plants mount right after the world has committed (mounting them in the very
  // first render made React throw that render away and build the whole village twice)
  const [vegNow, setVegNow] = useState(false);
  useEffect(() => { if (eagerVeg) setVegNow(true); }, []);
  const revealed = useGame(s => s.revealed);   // the title is on screen: now fetch and grow the plants
  const assets = all ?? core;
  refs.sunDir = env.sunDir;
  const scene = useThree(s => s.scene);
  const bldShading = usePreset().shading ?? 'toon';
  const lite = !!useDetail().lite;
  useEffect(() => {
    syncBuildingShading(assets, scene, bldShading);
    syncPropShading(assets, scene, bldShading);
  }, [assets, scene, bldShading, lite, detail]);

  const world = useMemo(() => {
    (window.__builds ??= []).push('world:' + useGame.getState().detail);   // test probe: the world must be built exactly once
    const village = buildVillage();
    const first = data.encounters[0], farmer = (first.characters.find(c => c.pose !== 'sit') ?? first.character).position;
    const canal = buildCanalScene(farmer, first.characters.some(c => c.pose === 'sit') ? village.home : null);
    const colliders = [...village.colliders, ...canal.colliders];
    const clearings = [...canal.clearings];
    for (const e of data.encounters) for (const c of e.characters) {
      const [x, z] = c.position;
      colliders.push({ x0: x - 0.35, x1: x + 0.35, z0: z - 0.35, z1: z + 0.35 });
      clearings.push([x, z, 2.2]);
      if (c.camel) { const [cx, cz] = c.camel; colliders.push({ x0: cx - 1.1, x1: cx + 1.1, z0: cz - 1.1, z1: cz + 1.1 }); clearings.push([cx, cz, 2]); }
    }
    clearings.push([village.home.x + 2.5, village.home.z, 5.5]);   // grandma's yard: no bushes on the stage
    // encounter set dressing: `props: [{ model, position:[x,z], rot, scale, tilt, dy, collide }]`,
    // `model` is an env GLB (models/env) or "lantern" (procedural, hung at `y` m above ground)
    const props = [], lanterns = [];
    for (const e of data.encounters) {                              // stage.clear: an open patch (no bushes/grass) round the cast
      const r = e.stage?.clear; if (!r) continue;
      const cx = e.characters.reduce((a, c) => a + c.position[0], 0) / e.characters.length, cz = e.characters.reduce((a, c) => a + c.position[1], 0) / e.characters.length;
      clearings.push([cx, cz, r]);
    }
    for (const e of data.encounters) for (const p of e.props ?? []) {
      const [x, z] = p.position, s = p.scale ?? 1;
      if (p.model === 'lantern') {
        const lan = makeLantern({ x, z, y: height(x, z) + (p.y ?? 1.9), rot: p.rot ?? 0 });
        lan.traverse(o => o.layers.set(LAYER_NO_REFLECT));
        lanterns.push(lan);
        continue;
      }
      props.push({ model: p.model, x, y: height(x, z) + (p.dy ?? -0.03), z, rot: p.rot ?? 0, tilt: p.tilt, sx: s, sy: s, sz: s });
      if (p.collide) colliders.push({ x0: x - p.collide, x1: x + p.collide, z0: z - p.collide, z1: z + p.collide });
      clearings.push([x, z, 0.8]);
    }
    canal.overlays.traverse(o => o.layers.set(LAYER_NO_REFLECT));
    // v4 Poly Haven story-spot dressing for all 22 encounters (safe clearance + large-prop colliders)
    const storySets = buildStorySets(data.encounters, colliders);
    colliders.push(...storySets.colliders);
    clearings.push(...storySets.clearings);
    return { terrain, village, canal, storySets, colliders, clearings, props, lanterns };
  }, [data, terrain]);

  // LITE: every placed model (village, canal, story props and the trees from <Vegetation/>) goes
  // into ONE merged-chunk set, so a 24 m cell costs minimal draw calls whatever it holds
  const [treePl, setTreePl] = useState(null);
  // (until the late models arrive, only what the core set can draw)
  const litePl = useMemo(() => (lite ? [
    ...world.village.placements.map(p => ({ ...p, blocker: !VILLAGE_DRESSING.has(p.model) })),
    ...world.canal.placements, ...world.props, ...world.storySets.placements, ...(treePl ?? []),
  ].filter(p => all || core[p.model]) : null), [lite, world, treePl, all, core]);

  // Non-Lite: split major village architecture (camera blockers) from dressing props, which are
  // merged per chunk × material on EVERY tier to keep draw calls down.
  const villageMajor = useMemo(() => (!lite ? world.village.placements.filter(p => !VILLAGE_DRESSING.has(p.model)) : null), [lite, world]);
  const dressingPl = useMemo(() => (!lite ? [
    ...world.village.placements.filter(p => VILLAGE_DRESSING.has(p.model)),
    ...world.canal.placements, ...world.props, ...world.storySets.placements,
  ] : null), [lite, world]);

  // order matters: meshes the player needs (terrain, walls) mount first; <Player/> updates
  // the camera before <Water/> renders its passes; <GameSystem/> starts once all exist
  return (
    <>
      <Environment env={env} />
      <Lighting env={env} />
      <Terrain data={world.terrain} />
      <Built geometries={world.village.geometries} blocker />
      {!lite && <Props assets={core} placements={villageMajor} blocker lodDistance={40} />}
      <Built geometries={world.canal.geometries} />
      {!lite && dressingPl.length > 0 && <Props assets={core} placements={dressingPl} mergeDressing trackReady />}
      {!lite && <primitive object={world.canal.overlays} />}{/* puddles + footprints: not on LITE */}
      {lite && <Props assets={assets} placements={litePl} trackReady />}
      {world.lanterns.map((l, i) => <primitive key={'lantern' + i} object={l} />)}
      {(revealed || vegNow) && <Suspense fallback={null}>
        <LateVegetation colliders={world.colliders} clearings={world.clearings} gardens={world.village.gardens} onTrees={lite ? setTreePl : null} onAssets={setAll} onDone={refs.resolveVeg} />
      </Suspense>}
      <Player colliders={world.colliders} />
      <Blobs />
      {data.encounters.map(e => <NPC key={e.id} encounter={e} />)}
      <DialogueSystem />
      <GameSystem world={world} data={data} />
      <Water clock={refs.clock} />
      <PostFX />
    </>
  );
}

// Trees, crops and grass: suspends on the late model set (its own Suspense boundary, so the
// village and the title never wait for it), then hands the full set back to <World/>.
// It mounts hidden, its shaders compile in parallel (compileAsync), and only then is it shown,
// so the plants appearing never stall a frame.
function LateVegetation({ onAssets, onDone, ...props }) {
  const all = use(loadAllEnvModels());
  const gl = useThree(s => s.gl), camera = useThree(s => s.camera), scene = useThree(s => s.scene);
  const group = useRef(null), [shown, setShown] = useState(false), [vegReady, setVegReady] = useState(false);
  useLayoutEffect(() => { if (all) onAssets(all); }, [all, onAssets]);
  useEffect(() => {
    if (!all) { onDone?.(); return; }
    if (!vegReady) return;
    let alive = true;
    const frame = () => new Promise(r => requestAnimationFrame(r));
    (async () => {
      await frame();
      try { if (gl.compileAsync && group.current) await gl.compileAsync(group.current, camera, scene); } catch (e) { console.warn('[vegetation] compile', e); }
      if (alive) { setShown(true); onDone?.(); }
    })();
    return () => { alive = false; };
  }, [gl, camera, scene, all, vegReady, onDone]);
  if (!all) return null;
  return <group ref={group} visible={shown}><Vegetation {...props} assets={all} onReady={() => setVegReady(true)} /></group>;
}

// Starts the imperative game (player, NPCs, story, UI) once the scene exists.
function GameSystem({ world, data }) {
  const camera = useThree(s => s.camera), gl = useThree(s => s.gl), scene = useThree(s => s.scene);
  const game = useRef(null);
  useEffect(() => {
    game.current = createGame({ camera, mapCanvas: world.terrain.mapCanvas, data, scene, colliders: world.colliders });
    if (window.__game) { window.__game.renderer = gl; window.__game.scene = scene; window.__game.store = useGame; }   // debug/perf probes (renderer.info)
    // Keep the loading screen up until the world is really ready: initial chunks merged, every
    // shader compiled and the first frames drawn and settled — yielding between steps so taps
    // on #loading stay responsive.
    let alive = true;
    (async () => {
      const l = document.getElementById('loading'), msg = l?.querySelector('p');
      if (msg && !qualityReloadState.active) msg.textContent = 'نجهّز كل شيء… · Getting everything ready…';
      await yieldToMain();
      if (!alive) return;
      try { await refs.propsReady; } catch { /* ignore */ }
      if (!alive) return;
      if (PRESETS[useGame.getState().quality]?.post) {
        try { await loadEffects(); } catch { /* ignore */ }
        if (!alive) return;
      }
      const resumingExplore = qualityReloadState.active && !qualityReloadState.fromTitle;
      if (resumingExplore) {
        if (refs.vegReady) {
          try { await Promise.race([refs.vegReady, new Promise(r => setTimeout(r, 8000))]); } catch { /* ignore */ }
          if (!alive) return;
          // Let React commit shown vegetation and (on Lite) merged tree chunks before final propsReady/compile
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          if (!alive) return;
          try { await refs.propsReady; } catch { /* ignore */ }
          if (!alive) return;
        }
        const pos = window.__game?.save?.()?.pos;
        const sx = pos ? pos[0] : SPAWN.x, sz = pos ? pos[1] : SPAWN.z;
        try { await refs.prewarmProps?.(sx, sz, { budgetMs: 8 }); } catch { /* ignore */ }
        if (!alive) return;
      }
      await yieldToMain();
      // compile every shader BEFORE the first frame. compileAsync uses KHR_parallel_shader_compile
      // where the driver has it, so the main thread (spinner, input) stays free meanwhile.
      const tc = performance.now();
      try {
        if (gl.compileAsync) {
          await gl.compileAsync(scene, camera);
          if (['high', 'ultra'].includes(PRESETS[useGame.getState().quality].waterMode)) {   // planar water reflection (High/Ultra) renders the scene into a target
            const rt = new THREE.WebGLRenderTarget(4, 4), prev = gl.getRenderTarget();
            gl.setRenderTarget(rt); try { await gl.compileAsync(scene, camera); } finally { gl.setRenderTarget(prev); rt.dispose(); }
          }
        } else gl.compile(scene, camera);
      } catch (e) { console.warn('[warm-up] compile', e); }
      if (window.__game) window.__game.compileMs = +(performance.now() - tc).toFixed(0);
      useGame.setState({ warm: true });
      const t0 = performance.now();
      await new Promise(done => {
        const check = () => {
          if (!alive) return done();
          const f = frames.current, recent = f.dts.slice(-10), avg = recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
          if ((f.n >= 12 && recent.length === 10 && avg < 0.07) || performance.now() - t0 > 5000) return done();
          requestAnimationFrame(check);
        };
        check();
      });
      if (window.__game) window.__game.warmup = +(performance.now() - t0).toFixed(0);
      if (qualityReloadState.active) {
        if (resumingExplore) game.current?.resumeAfterQualityReload?.();
        clearQualityReloadFlag();
      }
      clearBootMarker();   // this boot reached «ready»: not a crash
      if (isIntroActive()) {
        l.style.transition = 'none';
        l.classList.add('gone');
        l.hidden = true;
        notifyIntroGameReady();
      } else {
        l.style.transition = '';
        l.classList.add('gone'); setTimeout(() => { l.hidden = true; }, 900);
      }
      trackReady();
      useGame.setState({ revealed: true });
      game.current?.notifyReady?.();
      // Prewarm SPAWN village chunks asynchronously during idle on #title so pressing
      // Continue / Easy never triggers a 140 ms chunk-merge spike on the first explore frame.
      if (!resumingExplore) {
        scheduleIdle(() => {
          if (!alive) return;
          const pos = window.__game?.save?.()?.pos;
          const sx = pos ? pos[0] : SPAWN.x, sz = pos ? pos[1] : SPAWN.z;
          refs.prewarmProps?.(sx, sz, { budgetMs: 6 });
        }, 1500);
      }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const frames = useRef({ n: 0, dts: [] });
  useFrame((state, dt) => { const f = frames.current; f.n++; f.dts.push(dt); if (f.dts.length > 20) f.dts.shift(); game.current?.tick(dt); perfFrame(dt, state.gl); });
  return null;
}

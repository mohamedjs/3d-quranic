// Canvas + frame governor. WebGL2 renderer (see README for why not WebGPU yet).
import { Suspense, Component, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { World } from '../world/World.jsx';
import { stepDownSaved, clearBootMarker, mayReloadForContext } from '../systems/qualityGuard.js';
import { dismissIntroImmediate } from '../systems/intro.js';
import { useGame, usePreset, queryQuality, qualityReloadState, savedInitialPos, clearQualityReloadFlag } from '../systems/store.js';
import { SPAWN } from '../terrain/heightfield.js';
import { PRESETS, isMobile } from '../systems/quality.js';
import { reportCrash, isForeignError } from '../../telemetry.js';
import { closeFirstChoice } from '../ui/firstChoice.js';

// Any load/build failure is written, verbatim, on the loading screen — never a silent spinner.
export function showError(msg) {
  clearQualityReloadFlag();
  dismissIntroImmediate();
  closeFirstChoice();
  const l = document.getElementById('loading'); if (!l) return;
  l.hidden = false; l.classList.remove('gone');
  l.querySelector('.spin').hidden = true;
  // no WebGL (old phone, GPU blocked, some in-app browsers): say what to do instead of a raw error
  l.querySelector('p').textContent = /WebGL context|WebGL.*(not|un)supported|creating WebGL/i.test(String(msg))
    ? 'الجهاز أو المتصفح ده مش قادر يشغّل رسومات اللعبة 3D.\nافتح اللينك في Chrome أو Safari، ولو لسه مش شغالة جرّب من جهاز تاني.\n\nThis browser can\'t run 3D graphics (WebGL). Open the link in Chrome or Safari.'
    : 'Something went wrong while loading — تعذّر تحميل اللعبة:\n' + msg;
  l.querySelector('p').style.whiteSpace = 'pre-line';
}
class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e) { console.error(e); reportCrash(e, 'react'); showError(e?.message || String(e)); }
  render() { return this.state.failed ? null : this.props.children; }
}
const isLoadingScreen = () => { const l = document.getElementById('loading'); return !!l && !l.hidden && !l.classList.contains('gone'); };
addEventListener('error', e => { if (!isForeignError(e) && isLoadingScreen()) showError(e.message); });
addEventListener('unhandledrejection', e => { if (isLoadingScreen()) showError(e.reason?.message || String(e.reason)); });

// Resolution: the chosen preset's scale, capped by the screen (and at 1.5 on phones).
// On first launch only (default Lite, before the player picks a level in Settings), weak phones
// (<=4 CPU cores or <=4 GB RAM) cap the starting DPR at 0.85 without changing the quality level.
const DPR_CAP = isMobile() ? 1.5 : 2;
const WEAK_DEVICE = typeof navigator !== 'undefined' && (
  (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) ||
  (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4)
);
function useDpr() {
  const preset = usePreset();
  const quality = useGame(s => s.quality);
  const qualityPicked = useGame(s => s.qualityPicked);
  const startCap = (!qualityPicked && quality === 'lite' && WEAK_DEVICE) ? Math.min(preset.dpr, 0.85) : preset.dpr;
  return Math.max(0.5, Math.min(window.devicePixelRatio || 1, startCap, DPR_CAP));
}

// Menus and hidden tabs don't need full frame rate: while a full-screen overlay (title,
// difficulty, Quran screen, panel) covers the world, render at ~8–10 fps across every tier
// so the main thread stays free for taps. Nothing renders while hidden or before shader warm-up.
function FrameGovernor() {
  const setFrameloop = useThree(s => s.setFrameloop), invalidate = useThree(s => s.invalidate);
  const mode = useGame(s => s.mode), fps = usePreset().fps, warm = useGame(s => s.warm), revealed = useGame(s => s.revealed);
  useEffect(() => {
    let raf = 0;
    const capped = (hz, deferFirst = false) => {
      setFrameloop('demand');
      let last = deferFirst ? performance.now() : 0;
      const gap = 1000 / hz - 3;          // a little slack: a 60 Hz rAF lands every 16.7 ms
      const loop = t => { raf = requestAnimationFrame(loop); if (t - last >= gap) { last = t; invalidate(); } };
      raf = requestAnimationFrame(loop);
    };
    const apply = () => {
      cancelAnimationFrame(raf);
      // until every shader is compiled (World → GameSystem), draw nothing: a frame drawn earlier
      // would link ~70 programs synchronously and freeze a phone for seconds
      if (document.hidden || !warm) { setFrameloop('never'); return; }
      if (mode === 'panel' || mode === 'quran') { capped(8, true); return; }
      if (mode === 'title' && revealed) { capped(10, true); return; }
      if (fps) { capped(fps, false); return; }
      setFrameloop('always');
    };
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', apply); };
  }, [mode, fps, warm, revealed, setFrameloop, invalidate]);
  return null;
}

const INITIAL_CAMERA_POS = (qualityReloadState.active && !qualityReloadState.fromTitle)
  ? [savedInitialPos?.[0] ?? SPAWN.x, 3, savedInitialPos?.[1] ?? SPAWN.z]
  : [0, 3, -64];

export function Game() {
  const dpr = useDpr();
  return (
    <Canvas
      shadows="percentage"
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 50, near: 0.1, far: 1600, position: INITIAL_CAMERA_POS }}
      onCreated={({ gl }) => {
        if (!import.meta.env.DEV) gl.debug.checkShaderErrors = false;
        gl.domElement.addEventListener('webglcontextlost', e => {
          e.preventDefault();
          if (window.__gameContextLost) { window.__gameContextLost(); return; }
          // lost before the game object exists: step the saved level down and reload once
          if (queryQuality || !mayReloadForContext()) return;
          stepDownSaved(useGame.getState().quality); clearBootMarker(); location.reload();
        });
        gl.toneMapping = PRESETS[useGame.getState().quality]?.post === false ? THREE.CustomToneMapping : THREE.NoToneMapping;
      }}
      fallback={<p className="nogl">This game needs WebGL 2 (3D graphics). Try Chrome, Edge, Firefox or Safari with hardware acceleration on. — تحتاج اللعبة إلى WebGL.</p>}
    >
      <FrameGovernor />
      <Boundary>
        <Suspense fallback={null}>
          <World />
        </Suspense>
      </Boundary>
    </Canvas>
  );
}

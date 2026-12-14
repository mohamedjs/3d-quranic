// Canvas + frame governor. WebGL2 renderer (see README for why not WebGPU yet).
import { Suspense, Component, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { World } from '../world/World.jsx';
import { useGame, usePreset } from '../systems/store.js';
import { PRESETS, isMobile } from '../systems/quality.js';
import { reportCrash, isForeignError } from '../../telemetry.js';

// Any load/build failure is written, verbatim, on the loading screen — never a silent spinner.
export function showError(msg) {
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
addEventListener('error', e => { if (!isForeignError(e) && document.getElementById('loading')?.hidden === false) showError(e.message); });
addEventListener('unhandledrejection', e => { if (document.getElementById('loading')?.hidden === false) showError(e.reason?.message || String(e.reason)); });

// Resolution: the chosen preset's scale, capped by the screen (and at 1.5 on phones).
const DPR_CAP = isMobile() ? 1.5 : 2;
function useDpr() {
  const preset = usePreset();
  return Math.max(0.5, Math.min(window.devicePixelRatio || 1, preset.dpr, DPR_CAP));
}

// Menus and hidden tabs don't need 60 fps: while a panel covers the world the scene is only
// redrawn ~12 times a second, and not at all in a background tab.
// LITE caps the frame rate (preset.fps, 30): the scene renders on every other refresh of a
// 60 Hz screen, which halves GPU + CPU work and keeps the phone cool; under the Quran overlay
// (which covers the world) it drops to ~8 fps.
function FrameGovernor() {
  const setFrameloop = useThree(s => s.setFrameloop), invalidate = useThree(s => s.invalidate);
  const mode = useGame(s => s.mode), fps = usePreset().fps, warm = useGame(s => s.warm);
  useEffect(() => {
    let timer = 0, raf = 0;
    const capped = hz => {
      setFrameloop('demand');
      let last = 0; const gap = 1000 / hz - 3;          // a little slack: a 60 Hz rAF lands every 16.7 ms
      const loop = t => { raf = requestAnimationFrame(loop); if (t - last >= gap) { last = t; invalidate(); } };
      raf = requestAnimationFrame(loop);
    };
    const apply = () => {
      clearInterval(timer); cancelAnimationFrame(raf);
      // until every shader is compiled (World → GameSystem), draw nothing: a frame drawn earlier
      // would link ~70 programs synchronously and freeze a phone for seconds
      if (document.hidden || !warm) { setFrameloop('never'); return; }
      if (mode === 'panel') { setFrameloop('demand'); timer = setInterval(invalidate, fps ? 125 : 80); return; }
      if (fps && mode === 'quran') { capped(8); return; }
      if (fps) { capped(fps); return; }
      setFrameloop('always');
    };
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => { clearInterval(timer); cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', apply); };
  }, [mode, fps, warm, setFrameloop, invalidate]);
  return null;
}

export function Game() {
  const dpr = useDpr();
  return (
    <Canvas
      shadows="percentage"
      dpr={dpr}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: 50, near: 0.1, far: 1600, position: [0, 3, -64] }}
      onCreated={({ gl }) => {
        if (!import.meta.env.DEV) gl.debug.checkShaderErrors = false;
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

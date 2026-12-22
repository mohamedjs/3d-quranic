// <Player/>: the child you play, a boy or a girl. Procedural rig until the GLB
// (models/player.glb or models/player_girl.glb) has loaded, then the GLB (with idle/walk/run blending). Owns the movement controller and the camera rig.
import { useMemo, useState, useLayoutEffect, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { makeChild } from './procedural.js';
import { loadGlbRig } from './glbRig.js';
import { PlayerController } from './PlayerController.js';
import { CameraRig } from '../camera/CameraRig.js';
import { refs } from '../systems/refs.js';
import { firstChoice, choosing } from '../ui/firstChoice.js';
import { LAYER_NO_REFLECT } from '../systems/layers.js';

const HERO_MODEL = { boy: 'models/player.glb', girl: 'models/player_girl.glb' };
const savedHero = () => { try { return JSON.parse(localStorage.getItem('quran-journey-v1'))?.settings?.hero; } catch { return null; } };

export function Player({ colliders }) {
  const { scene, camera, gl } = useThree();
  const [rig, setRig] = useState(makeChild);
  const sys = useMemo(() => {
    const ctl = new PlayerController(rig, camera, gl.domElement, colliders, null, scene);
    return { ctl, cam: new CameraRig(camera, ctl), t: 0 };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    sys.ctl.terrain = scene.getObjectByName('terrain');
    const blockers = []; scene.traverse(o => { if (o.userData.blocker) blockers.push(o); });
    sys.cam.blockers = blockers;
    camera.layers.enable(LAYER_NO_REFLECT);
    refs.player = sys.ctl; refs.cameraRig = sys.cam;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Boy or girl (save.settings.hero): load the saved choice straight away, and swap the model
  // in place when the game calls refs.setHero() (first-start picker, Settings). Both GLBs share
  // the skeleton, height and clips, so the controller and camera keep working unchanged.
  useEffect(() => {
    let alive = true;
    const cache = new Map();
    let want = null;
    const load = h => {
      if (!cache.has(h)) cache.set(h, loadGlbRig(HERO_MODEL[h], 1.25).catch(e => { console.error(HERO_MODEL[h], e); return null; }));
      return cache.get(h);
    };
    refs.setHero = h => {
      h = h === 'girl' ? 'girl' : 'boy';
      if (h === want) return;
      want = h;
      load(h).then(async g => {
        if (!g || !alive || want !== h || sys.ctl.rig === g) return;
        // Pre-compile skinned character shaders off-thread before swapping into the visible scene
        try { if (gl.compileAsync) await gl.compileAsync(g.root, camera, scene); } catch { /* ignore */ }
        if (!alive || want !== h) return;
        const old = sys.ctl.rig;
        g.root.position.copy(old.root.position); g.root.rotation.copy(old.root.rotation);
        g.root.visible = old.root.visible; g.talking = old.talking;
        sys.ctl.rig = g; setRig(g);
      });
    };
    // first visit, still choosing: wait, so only the chosen child's model is downloaded
    if (choosing()) firstChoice.then(c => { if (alive) refs.setHero(c.hero); });
    else refs.setHero(savedHero());
    return () => { alive = false; refs.setHero = null; };
  }, [sys, gl, camera, scene]);

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.05); sys.t += dt;
    sys.ctl.update(dt, sys.t);
    sys.cam.update(dt);
  });
  return <primitive object={rig.root} />;
}

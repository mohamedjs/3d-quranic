// Blender models placed around the world (houses, well, stalls, canal & story-spot props).
import { useMemo, useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { instanceModels } from './instancing.js';
import { useDetail } from '../systems/store.js';
import { refs } from '../systems/refs.js';

export function Props({ assets, placements, blocker = false, lodDistance = 45, mergeDressing = false, trackReady = false }) {
  const camera = useThree(s => s.camera);
  const { outlines, lite, envDist, lodDist, propDist } = useDetail();
  const dist = lodDist ?? lodDistance;
  const mergeCfg = lite
    ? { chunk: 24, near: lodDist ?? 14, mid: 36, far: envDist ?? 86, lite: true, dressing: false }
    : mergeDressing
      ? { chunk: 48, near: propDist ?? 42, mid: (propDist ?? 42) + 22, far: (propDist ?? 42) + 44, lite: false, dressing: true }
      : null;
  const inst = useMemo(
    () => instanceModels(assets, placements, { blocker, lodDistance: dist, outlines, merge: mergeCfg }),
    [assets, placements, blocker, dist, outlines, lite, envDist, lodDist, propDist, mergeDressing] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Keep the previously visible instance group mounted while a rebuilt one (e.g. when late trees
  // arrive on Lite) prewarms asynchronously in <=8 ms chunks — zero flicker, zero long task.
  const [shown, setShown] = useState(inst);
  const prevShown = useRef(inst);
  const tRef = useRef(0);
  useFrame((_, dt) => { if ((tRef.current += dt) > 0.35) { tRef.current = 0; shown?.update(camera.position); } });
  useEffect(() => {
    const ctrl = new AbortController();
    let swapped = false;
    const p = (inst.merged
      ? inst.prewarm(camera.position, { signal: ctrl.signal, budgetMs: 8, showResult: true })
      : Promise.resolve(inst.update(camera.position))
    ).then(() => {
      if (ctrl.signal.aborted) return;
      swapped = true;
      const old = prevShown.current;
      prevShown.current = inst;
      setShown(inst);
      if (old && old !== inst) old.dispose?.();
    });
    if (trackReady) {
      refs.propsReady = p;
      refs.prewarmProps = inst.merged
        ? (x, z, opts) => inst.prewarm(new THREE.Vector3(x, 2, z), { showResult: false, ...opts })
        : null;
    }
    return () => {
      ctrl.abort();
      if (!swapped && prevShown.current !== inst) inst.dispose?.();
    };
  }, [inst, camera, trackReady]);
  useEffect(() => () => { prevShown.current?.dispose?.(); }, []);
  return shown ? <primitive object={shown.group} /> : null;
}

"""Stylized v4 zero-clip garment & accessory builders with real sculpted cloth folds, metric UVs & linear COLOR_0."""
import math
import bmesh
from mathutils import Vector

from lib import (
    add_ring_torus,
    add_tube,
    bm_to_obj,
    lin,
    loft_rings,
    smoothstep,
)
from body import torso_radii, _limb_frame
from head import head_shape, head_front_y
import rig as R


def _skin_robe_body(obj, rig_obj, lm, hem_z, calf_follow=0.68, seated_mode=False, pelvis_lag=0.10):
    z_hip = lm['hip_z']
    z_wst = lm['waist_z']
    z_chs = lm['chest_z']
    z_nb = lm['neck_bot'].z
    z_knee = lm['knee_z']
    hip_x = lm['hip_x']
    wmap = {}

    for v in obj.data.vertices:
        p = v.co
        z = p.z
        if z >= z_wst:
            if z <= z_chs:
                t = smoothstep(z_wst, z_chs, z)
                bw = {'spine_01': 1.0 - t, 'spine_02': t}
            elif z <= z_nb:
                bw = {'spine_02': 1.0}
            else:
                t = smoothstep(z_nb, z_nb + 0.045, z)
                bw = {'spine_02': 1.0 - t, 'neck': t}
        elif z >= z_hip + 0.04:
            t = smoothstep(z_hip + 0.04, z_wst, z)
            bw = {'pelvis': 1.0 - t, 'spine_01': t}
        else:
            lr_span = hip_x * (1.05 if seated_mode else (1.12 if pelvis_lag < 0.05 else 1.32))
            w_l = smoothstep(-lr_span, lr_span, p.x)
            w_r = 1.0 - w_l
            if seated_mode:
                if z > z_knee + 0.07:
                    t_th = smoothstep(z_hip + 0.04, z_hip - 0.08, z)
                    bw = {
                        'pelvis': max(0.0, 1.0 - t_th),
                        'thigh_l': t_th * w_l,
                        'thigh_r': t_th * w_r,
                    }
                else:
                    t_cf = smoothstep(z_knee + 0.07, z_knee - 0.08, z)
                    bw = {
                        'thigh_l': (1.0 - t_cf) * w_l,
                        'thigh_r': (1.0 - t_cf) * w_r,
                        'calf_l': t_cf * w_l,
                        'calf_r': t_cf * w_r,
                    }
            else:
                t_leg = smoothstep(z_hip + 0.04, z_hip - 0.13, z)
                t_calf = smoothstep(z_knee + 0.09, z_knee - 0.10, z) * calf_follow
                w_pel = 1.0 - t_leg * (1.0 - pelvis_lag)
                w_legs = 1.0 - w_pel
                w_th = w_legs * (1.0 - t_calf)
                w_cf = w_legs * t_calf
                bw = {
                    'pelvis': w_pel,
                    'thigh_l': w_th * w_l,
                    'thigh_r': w_th * w_r,
                    'calf_l': w_cf * w_l,
                    'calf_r': w_cf * w_r,
                }
        wmap[v.index] = bw
    return R._set_weights(obj, rig_obj, wmap)


def _skin_sleeve(obj, rig_obj, lm, sd):
    sh = lm[f'sh_{sd}']
    elb = lm[f'elb_{sd}']
    wri = lm[f'wri_{sd}']
    ua_dir = (elb - sh).normalized()
    ua_len = (elb - sh).length
    la_dir = (wri - elb).normalized()
    la_len = (wri - elb).length
    wmap = {}

    for v in obj.data.vertices:
        p = v.co
        t_ua = (p - sh).dot(ua_dir) / max(ua_len, 1e-4)
        t_la = (p - elb).dot(la_dir) / max(la_len, 1e-4)
        if t_ua <= 0.22:
            f = smoothstep(-0.18, 0.24, t_ua)
            top_anchor = smoothstep(sh.z - 0.01, sh.z + 0.045, p.z)
            f *= (1.0 - 0.55 * top_anchor)
            bw = {
                'spine_02': (1.0 - f) * 0.72,
                f'clavicle_{sd}': (1.0 - f) * 0.28,
                f'upperarm_{sd}': f,
            }
        elif t_ua < 0.78:
            bw = {f'upperarm_{sd}': 1.0}
        elif t_la < 0.24:
            f = smoothstep(-0.18, 0.24, t_la)
            bw = {f'upperarm_{sd}': 1.0 - f, f'lowerarm_{sd}': f}
        else:
            bw = {f'lowerarm_{sd}': 1.0}
        wmap[v.index] = bw
    return R._set_weights(obj, rig_obj, wmap)


# ------------------------------------------------------------------ galabiya / thobe / dress
def build_galabiya(
    name,
    col,
    lm,
    p,
    mat,
    color,
    rig_obj,
    hem_z=0.05,
    ease=0.022,
    skirt_flare=0.26,
    folds=0.040,
    waist_cinch=0.0,
    sleeve_end=0.80,
    sleeve_r=0.050,
    sleeve_flare=0.018,
    collar_h=0.024,
    seated_mode=False,
    trim_mat=None,
    trim_color=None,
    trim_style=None,
    calf_follow=0.72,
    stride_ease=0.026,
    pelvis_lag=0.10,
    inner_lining=False,
):
    """Build a galabiya/thobe/dress with real sculpted waist/elbow/hem folds & metric UVs."""
    parts = []
    h = lm['height']
    scale = h / 1.60
    z_top = lm['neck_bot'].z + collar_h * scale
    z_sh = lm['sh_z']
    z_hip = lm['hip_z']
    z_wst = lm['waist_z']

    # --- 1) Continuous torso + flared skirt mesh with sculpted waist gathers & gravity hem pleats
    segs = 22
    zs = [
        z_top,
        lm['neck_bot'].z + 0.004 * scale,
        z_sh + 0.025 * scale,
        z_sh - 0.020 * scale,
        lm['chest_z'],
        z_wst + 0.032 * scale,
        z_wst,
        z_wst - 0.032 * scale,
        z_hip + 0.04 * scale,
        z_hip - 0.04 * scale,
    ]
    n_skirt = 9 if seated_mode else 7
    z_start = z_hip - 0.08 * scale
    for i in range(n_skirt):
        t = (i + 1) / n_skirt
        zs.append(z_start + (hem_z - z_start) * t)

    bm = bmesh.new()
    rings = []
    prev_rx, prev_ry = 0.0, 0.0
    for idx, z in enumerate(zs):
        bx, by, cy = torso_radii(lm, p, max(z, z_hip))
        if z >= z_sh + 0.01 * scale:
            t_col = smoothstep(z_sh + 0.01 * scale, z_top, z)
            rx = (bx + 0.018 * scale * (1.0 - t_col)) + ease * (1.0 - 0.45 * t_col)
            ry = by + ease * (1.0 - 0.45 * t_col)
        elif z >= z_hip:
            t_b = smoothstep(z_sh, z_hip, z)
            rx = bx + ease * (1.0 + 0.32 * t_b)
            ry = by + ease * (1.08 + 0.32 * t_b)
            if waist_cinch > 0.0:
                cw = math.exp(-((z - (z_wst - 0.012 * scale)) / (0.055 * scale)) ** 2)
                rx *= 1.0 - waist_cinch * 0.07 * cw
                ry *= 1.0 - waist_cinch * 0.06 * cw
        else:
            t_sk = smoothstep(z_hip, hem_z, z)
            base_rx = max(bx + ease * 1.32, lm['hip_x'] * 1.72 + ease)
            base_ry = max(by + ease * 1.42, lm['pelvis_d'] + ease * 1.45)
            stride_extra = (0.045 if seated_mode else stride_ease) * scale * (t_sk ** 1.1)
            rx = base_rx * (1.0 + skirt_flare * (t_sk ** 1.35))
            ry = base_ry * (1.0 + skirt_flare * 0.92 * (t_sk ** 1.35)) + stride_extra
            rx = max(rx, prev_rx)
            ry = max(ry, prev_ry)
        if z < z_hip:
            prev_rx, prev_ry = rx, ry

        # Multi-harmonic gravity pleats deepening toward hem + radial waist gathers near sash
        t_sk_fold = smoothstep(z_hip + 0.08 * scale, hem_z, z)
        k_hem = folds * 1.28 * (t_sk_fold ** 1.12)
        k_wst = (0.022 + 0.030 * waist_cinch) * math.exp(-((z - (z_wst - 0.015 * scale)) / (0.105 * scale)) ** 2)
        ring = []
        for k in range(segs):
            th = k / segs * math.tau
            hem_wave = (
                0.52 * math.sin(6.0 * th + 0.45)
                + 0.32 * math.sin(10.0 * th + 1.65)
                + 0.16 * math.cos(14.0 * th - 0.7)
            )
            wst_wave = 0.65 * math.sin(9.0 * th + 0.3) + 0.35 * math.cos(13.0 * th)
            f = 1.0 + k_hem * hem_wave + k_wst * wst_wave
            z_mod = z
            if idx == 0:
                z_mod -= 0.016 * scale * max(0.0, -math.sin(th)) ** 1.6
            elif idx == len(zs) - 1:
                # Subtle organic hem ripple
                z_mod += 0.004 * scale * math.sin(6.0 * th + 0.45)
            py = ry * f * math.sin(th)
            if seated_mode and py > 0.0 and z < z_hip + 0.05 * scale:
                t_seat = smoothstep(z_hip + 0.05 * scale, z_hip - 0.10 * scale, z)
                t_low = smoothstep(lm['knee_z'] + 0.06 * scale, hem_z, z)
                py *= 1.0 - 0.48 * t_seat - 0.16 * t_low
            ring.append(bm.verts.new((rx * f * math.cos(th), cy + py, z_mod)))
        rings.append(ring)

    lining_pairs = {}
    if inner_lining:
        # True thin cloth backing (0.97x) mirroring consecutive lower skirt rings 1-for-1 with copied bone weights -> zero chord-cutting or cross-leg poke-through!
        hem_outer = rings[-1]
        in_ring_lip = [bm.verts.new((v.co.x * 0.985, v.co.y * 0.985, v.co.z + 0.003 * scale)) for v in hem_outer]
        in_ring_specs = [(hem_outer, in_ring_lip)]
        for ref_ring, sc_in in ((rings[-2], 0.965), (rings[-3], 0.965), (rings[-4], 0.965)):
            ir = [bm.verts.new((v.co.x * sc_in, v.co.y * sc_in, v.co.z)) for v in ref_ring]
            in_ring_specs.append((ref_ring, ir))
        in_rings = [ir for _, ir in in_ring_specs]
        rings.extend(in_rings)
        lining_verts = set(v for r in in_rings for v in r)
    else:
        hem_inner = [bm.verts.new((v.co.x * 0.92, v.co.y * 0.92, v.co.z + 0.022 * scale)) for v in rings[-1]]
        rings.append(hem_inner)
        lining_verts = set()
    collar_inner = [bm.verts.new((v.co.x * 0.88, v.co.y * 0.88, v.co.z - 0.014 * scale)) for v in rings[0]]
    rings.insert(0, collar_inner)

    loft_rings(bm, rings, closed_u=True, cap_start=False, cap_end=False, metric_uv=True)
    if inner_lining:
        bm.verts.index_update()
        for ref_ring, ir in in_ring_specs:
            for v_out, v_in in zip(ref_ring, ir):
                lining_pairs[v_in.index] = v_out.index
        col_b = bm.loops.layers.float_color.new('Color')
        c_out = (*lin(color), 1.0)
        c_in = tuple(c_out[j] * 0.68 for j in range(3)) + (1.0,)
        for f in bm.faces:
            is_lin = sum(1 for v in f.verts if v in lining_verts) >= 3
            for lp in f.loops:
                lp[col_b] = c_in if is_lin else c_out
        body_obj = bm_to_obj(bm, name + '_body', col, mat, ensure_uv=False)
    else:
        body_obj = bm_to_obj(bm, name + '_body', col, mat, color=color, ensure_uv=False)
    _skin_robe_body(body_obj, rig_obj, lm, hem_z, calf_follow=calf_follow, seated_mode=seated_mode, pelvis_lag=pelvis_lag)
    if lining_pairs:
        vgs = list(body_obj.vertex_groups)
        for vi_in, vi_out in lining_pairs.items():
            for vg in vgs:
                vg.remove([vi_in])
            for g in body_obj.data.vertices[vi_out].groups:
                body_obj.vertex_groups[g.group].add([vi_in], g.weight, 'REPLACE')
    parts.append(body_obj)

    # --- 2) Natural downward-sloping sleeves with sculpted elbow compression creases & cuff drape
    sl_r = sleeve_r * scale * p.get('arm_thick', 1.0)
    sl_fl = sleeve_flare * scale
    z_roof_base = lm['neck_bot'].z - 0.014 * scale
    for sd, s in (('l', 1.0), ('r', -1.0)):
        sh = lm[f'sh_{sd}']
        elb = lm[f'elb_{sd}']
        wri = lm[f'wri_{sd}']
        la_dir = (wri - elb).normalized()

        pts = [
            sh + Vector((-s * 0.045 * scale, 0.0, -0.008 * scale)),
            sh + Vector((-s * 0.015 * scale, 0.0, -0.010 * scale)),
            sh.lerp(elb, 0.18),
            sh.lerp(elb, 0.45),
            sh.lerp(elb, 0.72),
            sh.lerp(elb, 0.90),
            elb.lerp(wri, 0.08),
            elb.lerp(wri, 0.24),
            elb.lerp(wri, sleeve_end * 0.56),
            elb.lerp(wri, sleeve_end * 0.82),
            elb.lerp(wri, sleeve_end),
        ]
        # Subtle elbow compression ripples (indices 4..7) + forearm drape toward cuff
        rad_prof = [
            sl_r * 0.62,
            sl_r * 0.82,
            sl_r * 0.90,
            sl_r * 0.93,
            sl_r * 0.96,
            sl_r * 0.90,
            sl_r * 0.99,
            sl_r * 0.94 + sl_fl * 0.24,
            sl_r * 1.01 + sl_fl * 0.56,
            sl_r * 1.05 + sl_fl * 0.82,
            sl_r * 1.08 + sl_fl * 1.00,
        ]
        elbow_ripple = [0.0, 0.0, 0.0, 0.015, 0.055, -0.050, 0.060, -0.038, 0.022, 0.018, 0.024]

        bm_s = bmesh.new()
        sl_segs = 11
        sl_rings = []
        for i, (pt, rad, erip) in enumerate(zip(pts, rad_prof, elbow_ripple)):
            t_dir = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            _, lat, fwd = _limb_frame(sh if i < 6 else elb, elb if i < 6 else wri, s)
            up_v = t_dir.cross(fwd)
            up_v = lat if up_v.length < 1e-4 else up_v.normalized()
            fwd_v = up_v.cross(t_dir).normalized()
            ring = []
            for k in range(sl_segs):
                a = k / sl_segs * math.tau
                # Elbow fold creases concentrate on the forward/inner crook (sin(a) > 0) + soft lengthwise flute at cuff
                cuff_f = 0.032 * smoothstep(7, 10, i) * math.sin(4.0 * a + 0.6)
                elb_f = erip * (0.55 + 0.45 * math.sin(a + 0.4))
                r_loc = rad * (1.0 + elb_f + cuff_f)
                pos = pt + up_v * (math.cos(a) * r_loc) + fwd_v * (math.sin(a) * r_loc)
                if i <= 3:
                    dist_out = max(0.0, abs(pos.x) - lm['sh_x'] * 0.45)
                    max_z = z_roof_base - 0.34 * dist_out
                    if pos.z > max_z:
                        pos.z = max_z
                ring.append(bm_s.verts.new(pos))
            sl_rings.append(ring)

        # Close the sleeve cuff cleanly inside the forearm (dark shaded sleeve opening -> ZERO hollow see-through!)
        cuff_lip = [bm_s.verts.new(pts[-1] + (v.co - pts[-1]) * 0.90) for v in sl_rings[-1]]
        cuff_pt = pts[-1] - la_dir * (0.048 * scale)
        cuff_in = [bm_s.verts.new(cuff_pt + (v.co - pts[-1]) * 0.42) for v in sl_rings[-1]]
        sl_rings.append(cuff_lip)
        sl_rings.append(cuff_in)
        loft_rings(bm_s, sl_rings, closed_u=True, cap_start=True, cap_end=True, metric_uv=True)

        # Darken recessed inner sleeve cavity so cuffs read with rich natural cloth depth
        col_s = bm_s.loops.layers.float_color.new('Color')
        c_main = (*lin(color), 1.0)
        c_deep = tuple(c_main[j] * 0.32 for j in range(3)) + (1.0,)
        inner_vs = set(cuff_in)
        for f in bm_s.faces:
            is_in = any(v in inner_vs for v in f.verts)
            for lp in f.loops:
                lp[col_s] = c_deep if is_in else c_main

        sl_obj = bm_to_obj(bm_s, f'{name}_sleeve_{sd}', col, mat, ensure_uv=False)
        _skin_sleeve(sl_obj, rig_obj, lm, sd)
        parts.append(sl_obj)

        if trim_mat is not None and trim_style in ('placket_cuff', 'cuff_hem', 'full'):
            bm_tc = bmesh.new()
            c_pts = [elb.lerp(wri, max(0.2, sleeve_end - 0.14)), elb.lerp(wri, sleeve_end + 0.006)]
            tc_rings = []
            for ci, cpt in enumerate(c_pts):
                r_tc = (sl_r * 1.05 + sl_fl * (0.86 + 0.16 * ci)) + 0.0045 * scale
                _, _, fwd_c = _limb_frame(elb, wri, s)
                up_c = la_dir.cross(fwd_c).normalized()
                fw_c = up_c.cross(la_dir).normalized()
                tc_rings.append([
                    bm_tc.verts.new(cpt + (up_c * math.cos(a) + fw_c * math.sin(a)) * r_tc)
                    for a in (k / sl_segs * math.tau for k in range(sl_segs))
                ])
            loft_rings(bm_tc, tc_rings, closed_u=True, cap_start=False, cap_end=False, metric_uv=True)
            tc_obj = bm_to_obj(bm_tc, f'{name}_cufftrim_{sd}', col, trim_mat, color=trim_color, ensure_uv=False)
            _skin_sleeve(tc_obj, rig_obj, lm, sd)
            parts.append(tc_obj)

    # --- 3) Optional neckline embroidery / placket trim
    if trim_mat is not None and trim_style in ('placket_cuff', 'placket', 'full'):
        bm_tr = bmesh.new()
        tr_rings = []
        for z_off, dr in ((0.005 * scale, 0.0045 * scale), (-0.020 * scale, 0.0045 * scale)):
            z_c = z_top - 0.004 * scale + z_off
            bx, by, cy = torso_radii(lm, p, z_c)
            rx = bx + ease * 0.62 + dr
            ry = by + ease * 0.62 + dr
            tr_rings.append([
                bm_tr.verts.new((
                    rx * math.cos(th),
                    cy + ry * math.sin(th),
                    z_c - 0.016 * scale * max(0.0, -math.sin(th)) ** 1.6,
                ))
                for th in (k / 24 * math.tau for k in range(24))
            ])
        loft_rings(bm_tr, tr_rings, closed_u=True, metric_uv=True)

        pl_w = 0.020 * scale
        z_pl_top = z_top - 0.018 * scale
        z_pl_bot = lm['chest_z'] - 0.060 * scale
        pl_pts = []
        for i in range(6):
            u = i / 5.0
            zp = z_pl_top + (z_pl_bot - z_pl_top) * u
            bx, by, cy = torso_radii(lm, p, zp)
            ry = by + ease * (1.02 + 0.14 * u) + 0.0045 * scale
            pl_pts.append(Vector((0.0, cy - ry, zp)))
        add_tube(bm_tr, pl_pts, radius=(pl_w, 0.0045 * scale), segs=6, closed_caps=True, ref_up=Vector((0.0, -1.0, 0.0)), metric_uv=True)
        tr_obj = bm_to_obj(bm_tr, name + '_placket', col, trim_mat, color=trim_color, ensure_uv=False)
        R.skin_spine_mesh(tr_obj, rig_obj, lm, allow_neck=True)
        parts.append(tr_obj)

    return parts


# ------------------------------------------------------------------ sirwal trousers (player)
def build_trousers(name, col, lm, p, mat, color, rig_obj, hem_up=0.042, loose=0.026):
    """Build comfy two-legged sirwal trousers with soft knee/ankle gathers & metric UVs."""
    scale = lm['height'] / 1.60
    z_top = lm['hip_z'] + 0.06 * scale
    z_bot = lm['ankle_z'] + hem_up * scale
    hip_x = lm['hip_x']
    leg_r = 0.048 * scale * p.get('leg_thick', 1.0) + loose * scale

    parts = []
    for sd, s in (('l', 1.0), ('r', -1.0)):
        bm = bmesh.new()
        segs = 14
        rings = []
        levels = 8
        for i in range(levels):
            u = i / (levels - 1)
            z = z_top + (z_bot - z_top) * u
            cx = s * hip_x * (0.98 - 0.04 * u)
            cy = -0.005 * math.sin(u * math.pi)
            r = leg_r * (1.16 - 0.32 * (u ** 1.15))
            # Soft knee/cuff drape gathers
            gather = 1.0 + 0.045 * math.sin(u * 3.0 * math.pi)
            rings.append([
                bm.verts.new((
                    cx + r * gather * (1.0 + 0.03 * math.sin(4.0 * a + u * 3.0)) * math.cos(a),
                    cy + r * gather * 1.06 * math.sin(a),
                    z,
                ))
                for a in (k / segs * math.tau for k in range(segs))
            ])
        in_ring = [bm.verts.new((cx + (v.co.x - cx) * 0.78, cy + (v.co.y - cy) * 0.78, z_bot + 0.016 * scale)) for v in rings[-1]]
        rings.append(in_ring)
        loft_rings(bm, rings, closed_u=True, cap_start=True, cap_end=False, metric_uv=True)
        obj = bm_to_obj(bm, f'{name}_{sd}', col, mat, color=color, ensure_uv=False)
        R.skin_trousers(obj, rig_obj, lm)
        parts.append(obj)
    return parts


# ------------------------------------------------------------------ waist sash / belt
def build_sash(name, col, lm, p, mat, color, rig_obj, ease=0.032, height=0.075, tails=True, tail_side=1.0):
    """Build wrapped cloth waist sash with sculpted twist folds, hanging tails & metric UVs."""
    scale = lm['height'] / 1.60
    z_c = lm['waist_z'] - 0.015 * scale
    hh = height * 0.5 * scale
    segs = 26

    bm = bmesh.new()
    rings = []
    for i in range(6):
        u = i / 5.0
        z = z_c + hh - 2.0 * hh * u
        bx, by, cy = torso_radii(lm, p, z)
        # Wrapped fabric overlap crease across the middle of the sash
        wrap_fold = 0.0035 * scale * math.sin(u * 3.0 * math.pi)
        puff = ease + 0.009 * scale * math.sin(u * math.pi) + wrap_fold
        rx = bx + puff
        ry = by + puff * 1.08
        rings.append([
            bm.verts.new((
                rx * (1.0 + 0.016 * math.sin(5.0 * th + u * 2.5)) * math.cos(th),
                cy + ry * (1.0 + 0.016 * math.sin(5.0 * th + u * 2.5)) * math.sin(th),
                z + 0.003 * scale * math.sin(2.0 * th + u * 1.5),
            ))
            for th in (k / segs * math.tau for k in range(segs))
        ])
    loft_rings(bm, rings, closed_u=True, metric_uv=True)
    parts = [R.skin_spine_mesh(bm_to_obj(bm, name + '_band', col, mat, color=color, ensure_uv=False), rig_obj, lm)]

    if tails:
        bm_t = bmesh.new()
        bx, by, cy = torso_radii(lm, p, z_c)
        kx = tail_side * (bx + ease + 0.014 * scale) * 0.80
        ky = cy - (by + ease + 0.015 * scale) * 0.72
        ret = bmesh.ops.create_uvsphere(bm_t, u_segments=10, v_segments=7, radius=0.023 * scale)
        uv_t = bm_t.loops.layers.uv.new('UVMap')
        for v in ret['verts']:
            v.co = Vector((kx + v.co.x * 1.14, ky + v.co.y * 0.84, z_c + v.co.z * 0.94))
        for f in bm_t.faces:
            for lp in f.loops:
                lp[uv_t].uv = (lp.vert.co.x, lp.vert.co.z)
        for off_x, length, spread in ((-0.014, 0.22, -0.018), (0.014, 0.27, 0.024)):
            pts = []
            for i in range(6):
                u = i / 5.0
                zt = z_c - length * scale * u
                bx_t, by_t, cy_t = torso_radii(lm, p, max(zt, lm['hip_z']))
                flare = 1.0 + 0.24 * (u ** 1.2)
                px = kx + (off_x + spread * u + 0.006 * math.sin(u * math.pi)) * scale * (1.0 + 0.18 * u)
                py = min(ky - 0.010 * scale * u, cy_t - (by_t + ease + 0.022 * scale) * flare * 0.78)
                pts.append(Vector((px, py, zt)))
            add_tube(
                bm_t,
                pts,
                radius=lambda u: (0.019 * scale * (0.75 + 0.42 * u), 0.007 * scale),
                segs=7,
                closed_caps=True,
                ref_up=Vector((0.0, -1.0, 0.0)),
                metric_uv=True,
            )
        t_obj = bm_to_obj(bm_t, name + '_tails', col, mat, color=color, ensure_uv=False)
        R.skin_skirt(t_obj, rig_obj, lm, z_c + 0.04, z_c - 0.30 * scale, calf_follow=0.15)
        parts.append(t_obj)

    return parts


# ------------------------------------------------------------------ vest / waistcoat (farmer)
def build_vest(name, col, lm, p, mat, color, rig_obj, ease=0.048, button_mat=None, button_color=None):
    """Build open-V wool Egyptian waistcoat (sadiri) with soft waist drape, metric UVs & brass buttons."""
    scale = lm['height'] / 1.60
    z_top = lm['neck_bot'].z + 0.008 * scale
    z_bot = lm['hip_z'] - 0.02 * scale
    segs = 18

    bm = bmesh.new()
    rings = []
    levels = 7
    for i in range(levels):
        u = i / (levels - 1)
        z = z_top + (z_bot - z_top) * u
        bx, by, cy = torso_radii(lm, p, max(z, lm['hip_z']))
        rx = bx + ease * (0.95 + 0.35 * u)
        ry = by + ease * (1.05 + 0.38 * u)
        gap = 0.54 * (1.0 - smoothstep(0.0, 0.50, u)) + 0.08
        a0 = -math.pi * 0.5 + gap
        a1 = -math.pi * 0.5 + math.tau - gap
        ring = []
        for k in range(segs + 1):
            th = a0 + (a1 - a0) * (k / segs)
            drape = 1.0 + 0.018 * (u ** 1.3) * math.sin(6.0 * th + 0.5)
            ring.append(bm.verts.new((rx * drape * math.cos(th), cy + ry * drape * math.sin(th), z)))
        rings.append(ring)

    rings_in = [[bm.verts.new((v.co.x * 0.94, v.co.y * 0.94, v.co.z)) for v in ring] for ring in rings]

    loft_rings(bm, rings, closed_u=False, metric_uv=True)
    uv_l = bm.loops.layers.uv.active
    n = segs + 1
    for r0, r1 in zip(rings_in, rings_in[1:]):
        for k in range(n - 1):
            f = bm.faces.new((r0[k + 1], r0[k], r1[k], r1[k + 1]))
            for lp in f.loops:
                lp[uv_l].uv = (lp.vert.co.x, lp.vert.co.z)
    for i in range(levels - 1):
        for vs in (
            (rings[i][0], rings_in[i][0], rings_in[i + 1][0], rings[i + 1][0]),
            (rings[i][-1], rings[i + 1][-1], rings_in[i + 1][-1], rings_in[i][-1]),
        ):
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_l].uv = (lp.vert.co.y, lp.vert.co.z)
    for k in range(n - 1):
        for vs in (
            (rings[0][k], rings[0][k + 1], rings_in[0][k + 1], rings_in[0][k]),
            (rings[-1][k + 1], rings[-1][k], rings_in[-1][k], rings_in[-1][k + 1]),
        ):
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_l].uv = (lp.vert.co.x, lp.vert.co.y)

    vest_obj = bm_to_obj(bm, name, col, mat, color=color, ensure_uv=False)
    R.skin_spine_mesh(vest_obj, rig_obj, lm, allow_neck=False)
    parts = [vest_obj]

    if button_mat is not None:
        bm_b = bmesh.new()
        for u in (0.54, 0.69, 0.84):
            zb = z_top + (z_bot - z_top) * u
            bx, by, cy = torso_radii(lm, p, max(zb, lm['hip_z']))
            yb = cy - (by + ease * (1.05 + 0.38 * u)) - 0.005 * scale
            for s in (1.0, -1.0):
                ret = bmesh.ops.create_uvsphere(bm_b, u_segments=6, v_segments=4, radius=0.009 * scale)
                for v in ret['verts']:
                    v.co = Vector((s * 0.022 * scale + v.co.x, yb + v.co.y * 0.55, zb + v.co.z))
        b_obj = bm_to_obj(bm_b, name + '_buttons', col, button_mat, color=button_color, uv_mode='zero')
        R.skin_spine_mesh(b_obj, rig_obj, lm)
        parts.append(b_obj)
    return parts


def build_shoulder_scarf(name, col, lm, p, mat, rig_obj, side=-1.0, ease=0.062):
    """Build flat folded woven village scarf over shoulder with striped COLOR_0 weave & metric UVs."""
    scale = lm['height'] / 1.60
    sh_z = lm['sh_z']
    sh_x = lm['sh_x']
    sx = side * sh_x * 0.58
    bx_s, by_s, cy_s = torso_radii(lm, p, sh_z)
    bx_c, by_c, cy_c = torso_radii(lm, p, lm['chest_z'])
    bx_w, by_w, cy_w = torso_radii(lm, p, lm['waist_z'])

    ctrl = [
        Vector((sx * 0.96, cy_w - by_w - ease - 0.010 * scale, lm['waist_z'] - 0.04 * scale)),
        Vector((sx * 0.98, cy_c - by_c - ease - 0.006 * scale, lm['chest_z'] - 0.01 * scale)),
        Vector((sx * 1.00, cy_s - by_s * 0.78 - ease * 0.85, sh_z + 0.010 * scale)),
        Vector((sx * 0.98, 0.004, lm['neck_bot'].z + 0.006 * scale)),
        Vector((sx * 1.00, cy_s + by_s * 0.80 + ease * 0.85, sh_z + 0.006 * scale)),
        Vector((sx * 0.98, cy_c + by_c + ease + 0.006 * scale, lm['chest_z'] - 0.03 * scale)),
        Vector((sx * 0.95, cy_w + by_w + ease + 0.010 * scale, lm['waist_z'] - 0.02 * scale)),
    ]
    # Subdivide path smoothly so woven stripe bands & soft creases read cleanly
    pts = []
    for i in range(len(ctrl) - 1):
        pts.append(ctrl[i])
        pts.append(ctrl[i].lerp(ctrl[i + 1], 0.5))
    pts.append(ctrl[-1])

    bm = bmesh.new()
    segs = 10
    rings = []
    n_pts = len(pts)
    for i, pt in enumerate(pts):
        u = i / (n_pts - 1)
        t_vec = (pts[min(i + 1, n_pts - 1)] - pts[max(i - 1, 0)]).normalized()
        lat = Vector((1.0, 0.0, 0.0))
        lat = (lat - t_vec * lat.dot(t_vec)).normalized()
        nrm = t_vec.cross(lat).normalized()
        rw = 0.046 * scale * (1.0 + 0.14 * abs(u - 0.5))
        rt = 0.010 * scale
        rings.append([
            bm.verts.new(pt + lat * (math.cos(a) * rw) + nrm * (math.sin(a) * rt + 0.002 * scale * math.cos(2.0 * a)))
            for a in (k / segs * math.tau for k in range(segs))
        ])
    loft_rings(bm, rings, closed_u=True, cap_start=True, cap_end=True, metric_uv=True)

    # Woven traditional village scarf pattern: warm cream base, crisp narrow brown side stripes, narrow gold end trim
    col_l = bm.loops.layers.float_color.new('Color')
    c_cream = (*lin('#EFE4CE'), 1.0)
    c_brown = (*lin('#7E4A29'), 1.0)
    c_gold = (*lin('#C98A2E'), 1.0)
    v_ring = {}
    for ri, r in enumerate(rings):
        for ki, v in enumerate(r):
            v_ring[v] = (ri, ki)
    for f in bm.faces:
        ris = [v_ring[v][0] for v in f.verts if v in v_ring]
        kis = [v_ring[v][1] for v in f.verts if v in v_ring]
        rm = min(ris) if ris else 0
        km = min(kis) if kis else 0
        is_end_gold = rm in (1, n_pts - 3)
        is_end_brown = rm in (0, 2, n_pts - 4, n_pts - 2)
        is_edge_stripe = km in (0, 4, 5, 9)
        if is_end_gold:
            rgba = c_gold
        elif is_end_brown:
            rgba = c_brown
        elif is_edge_stripe:
            rgba = c_brown
        else:
            rgba = c_cream
        for lp in f.loops:
            lp[col_l] = rgba

    obj = bm_to_obj(bm, name, col, mat, ensure_uv=False)
    return R.skin_spine_mesh(obj, rig_obj, lm)


# ------------------------------------------------------------------ open bisht / kaftan
def build_open_robe(
    name,
    col,
    lm,
    p,
    mat,
    color,
    rig_obj,
    trim_mat=None,
    trim_color=None,
    hem_z=0.07,
    ease=0.042,
    skirt_flare=0.30,
    open_rad=0.42,
    sleeve_end=0.72,
    sleeve_r=0.068,
    sleeve_flare=0.032,
):
    """Build open-front wool bisht or kaftan with smooth shoulder yoke, deep folds & metric UVs."""
    scale = lm['height'] / 1.60
    z_top = lm['neck_bot'].z + 0.015 * scale
    z_sh = lm['sh_z']
    z_hip = lm['hip_z']

    zs = [
        z_top,
        z_sh + 0.02 * scale,
        z_sh - 0.03 * scale,
        lm['chest_z'],
        lm['waist_z'],
        z_hip + 0.04 * scale,
        z_hip - 0.04 * scale,
    ]
    for i in range(5):
        t = (i + 1) / 5.0
        zs.append((z_hip - 0.06 * scale) + (hem_z - (z_hip - 0.06 * scale)) * t)

    segs = 18
    bm = bmesh.new()
    rings = []
    rings_in = []
    prev_rx, prev_ry = 0.0, 0.0
    for idx, z in enumerate(zs):
        bx, by, cy = torso_radii(lm, p, max(z, z_hip))
        if z >= z_hip:
            t_b = smoothstep(z_top, z_hip, z)
            # Smoothly broaden shoulder yoke right above sh_z to bridge into wide outer sleeves seamlessly
            yoke = 0.018 * scale * math.exp(-((z - (z_sh + 0.01 * scale)) / (0.06 * scale)) ** 2)
            rx = bx + ease * (0.88 + 0.44 * t_b) + yoke
            ry = by + ease * (0.96 + 0.44 * t_b)
        else:
            t_sk = smoothstep(z_hip, hem_z, z)
            rx = max(prev_rx, (bx + ease * 1.32) * (1.0 + skirt_flare * (t_sk ** 1.3)))
            ry = max(prev_ry, (by + ease * 1.42) * (1.0 + skirt_flare * 0.90 * (t_sk ** 1.3)) + 0.032 * scale * t_sk)
        if z < z_hip:
            prev_rx, prev_ry = rx, ry

        t_all = idx / max(1, len(zs) - 1)
        gap = open_rad * (0.85 + 0.35 * t_all)
        a0 = -math.pi * 0.5 + gap
        a1 = -math.pi * 0.5 + math.tau - gap
        k_fold = 0.038 * (t_all ** 1.25)
        ring = []
        rin = []
        for k in range(segs + 1):
            th = a0 + (a1 - a0) * (k / segs)
            f = 1.0 + k_fold * (0.64 * math.sin(6.0 * th + 0.3) + 0.36 * math.cos(10.0 * th))
            px = rx * f * math.cos(th)
            py = cy + ry * f * math.sin(th)
            ring.append(bm.verts.new((px, py, z)))
            rin.append(bm.verts.new((px * 0.95, cy + (py - cy) * 0.95, z)))
        rings.append(ring)
        rings_in.append(rin)

    loft_rings(bm, rings, closed_u=False, metric_uv=True)
    uv_l = bm.loops.layers.uv.active
    col_l = bm.loops.layers.float_color.new('Color')
    c_out = (*lin(color), 1.0)
    c_in = tuple(c_out[i] * 0.78 for i in range(3)) + (1.0,)
    for f in bm.faces:
        for lp in f.loops:
            lp[col_l] = c_out

    n = segs + 1
    for r0, r1 in zip(rings_in, rings_in[1:]):
        for k in range(n - 1):
            f = bm.faces.new((r0[k + 1], r0[k], r1[k], r1[k + 1]))
            for lp in f.loops:
                lp[uv_l].uv = (lp.vert.co.x, lp.vert.co.z)
                lp[col_l] = c_in
    for i in range(len(zs) - 1):
        for vs in (
            (rings[i][0], rings_in[i][0], rings_in[i + 1][0], rings[i + 1][0]),
            (rings[i][-1], rings[i + 1][-1], rings_in[i + 1][-1], rings_in[i][-1]),
        ):
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_l].uv = (lp.vert.co.y, lp.vert.co.z)
                lp[col_l] = c_out
    for k in range(n - 1):
        for vs in (
            (rings[0][k], rings[0][k + 1], rings_in[0][k + 1], rings_in[0][k]),
            (rings[-1][k + 1], rings[-1][k], rings_in[-1][k], rings_in[-1][k + 1]),
        ):
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_l].uv = (lp.vert.co.x, lp.vert.co.y)
                lp[col_l] = c_out

    trim_paths = None
    if trim_mat is not None:
        trim_paths = (
            [r[0].co.copy() for r in rings],
            [r[-1].co.copy() for r in rings],
            [v.co.copy() for v in rings[0]],
        )

    cloak_obj = bm_to_obj(bm, name + '_cloak', col, mat, ensure_uv=False)
    _skin_robe_body(cloak_obj, rig_obj, lm, hem_z, calf_follow=0.68)
    parts = [cloak_obj]

    # Wide outer sleeves with gentle elbow folds, smooth shoulder blend & closed shadowed cuff cavity
    sl_r = sleeve_r * scale * p.get('arm_thick', 1.0)
    sl_fl = sleeve_flare * scale
    z_roof_base = lm['neck_bot'].z - 0.008 * scale
    for sd, s in (('l', 1.0), ('r', -1.0)):
        sh = lm[f'sh_{sd}']
        elb = lm[f'elb_{sd}']
        wri = lm[f'wri_{sd}']
        la_dir = (wri - elb).normalized()
        pts = [
            sh + Vector((-s * 0.068 * scale, 0.0, -0.010 * scale)),
            sh + Vector((-s * 0.024 * scale, 0.0, -0.010 * scale)),
            sh.lerp(elb, 0.20),
            sh.lerp(elb, 0.50),
            sh.lerp(elb, 0.78),
            sh.lerp(elb, 0.96),
            elb.lerp(wri, 0.22),
            elb.lerp(wri, sleeve_end * 0.65),
            elb.lerp(wri, sleeve_end),
        ]
        rads = [
            sl_r * 0.58, sl_r * 0.78, sl_r * 0.88, sl_r * 0.94,
            sl_r * 0.98, sl_r * 0.94, sl_r * 1.04 + sl_fl * 0.45,
            sl_r * 1.09 + sl_fl * 0.76, sl_r * 1.13 + sl_fl,
        ]
        rip = [0.0, 0.0, 0.0, 0.02, 0.045, -0.04, 0.04, 0.025, 0.03]
        bm_s = bmesh.new()
        sl_segs = 11
        sl_rings = []
        for i, (pt, rad, er) in enumerate(zip(pts, rads, rip)):
            t_dir = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            _, lat, fwd = _limb_frame(sh if i < 6 else elb, elb if i < 6 else wri, s)
            up_v = t_dir.cross(fwd)
            up_v = lat if up_v.length < 1e-4 else up_v.normalized()
            fwd_v = up_v.cross(t_dir).normalized()
            ring = []
            for k in range(sl_segs):
                a = k / sl_segs * math.tau
                r_loc = rad * (1.0 + er * (0.55 + 0.45 * math.sin(a + 0.3)) + 0.03 * smoothstep(5, 8, i) * math.sin(4.0 * a))
                pos = pt + (up_v * math.cos(a) + fwd_v * math.sin(a)) * r_loc
                if i <= 3:
                    dist_out = max(0.0, abs(pos.x) - lm['sh_x'] * 0.36)
                    max_z = z_roof_base - 0.32 * dist_out
                    if pos.z > max_z:
                        pos.z = max_z
                ring.append(bm_s.verts.new(pos))
            sl_rings.append(ring)
        cuff_lip = [bm_s.verts.new(pts[-1] + (v.co - pts[-1]) * 0.91) for v in sl_rings[-1]]
        cuff_pt = pts[-1] - la_dir * (0.055 * scale)
        cuff_in = [bm_s.verts.new(cuff_pt + (v.co - pts[-1]) * 0.45) for v in sl_rings[-1]]
        sl_rings.append(cuff_lip)
        sl_rings.append(cuff_in)
        loft_rings(bm_s, sl_rings, closed_u=True, cap_start=True, cap_end=True, metric_uv=True)

        col_s = bm_s.loops.layers.float_color.new('Color')
        c_deep = tuple(c_out[j] * 0.34 for j in range(3)) + (1.0,)
        inner_vs = set(cuff_in)
        for f in bm_s.faces:
            is_in = any(v in inner_vs for v in f.verts)
            for lp in f.loops:
                lp[col_s] = c_deep if is_in else c_out

        sl_obj = bm_to_obj(bm_s, f'{name}_sleeve_{sd}', col, mat, ensure_uv=False)
        _skin_sleeve(sl_obj, rig_obj, lm, sd)
        parts.append(sl_obj)

    if trim_paths is not None:
        bm_t = bmesh.new()
        for path in trim_paths:
            nudged = [Vector((pt.x * 1.015, pt.y * 1.015, pt.z)) for pt in path]
            add_tube(bm_t, nudged, radius=0.013 * scale, segs=5, closed_caps=True, metric_uv=True)
        t_obj = bm_to_obj(bm_t, name + '_trim', col, trim_mat, color=trim_color, ensure_uv=False)
        _skin_robe_body(t_obj, rig_obj, lm, hem_z, calf_follow=0.68)
        parts.append(t_obj)

    return parts


# ------------------------------------------------------------------ hijab / tarha (women)
def build_hijab(
    name,
    col,
    lm,
    p,
    F,
    mat,
    color,
    rig_obj,
    trim_mat=None,
    trim_color=None,
    drop_front=0.22,
    drop_back=0.30,
    asymmetric_tail=False,
    bun_puff=0.22,
    compact=False,
):
    """Build slimmer soft-draped modest linen hijab/tarha with natural face framing & soft shoulder folds."""
    C = lm['head_center']
    R_h = lm['head_r']
    scale = lm['height'] / 1.60
    parts = []

    # --- 1) Slim, graceful head wrap smoothly framing forehead, cheeks & tucking seamlessly under chin
    bm_h = bmesh.new()
    u_segs = 36 if compact else 40
    v_segs = 11 if compact else 14
    face_rx = 0.78
    face_top = 0.48
    face_bot = -0.96
    face_cz = 0.5 * (face_top + face_bot)
    face_rz = 0.5 * (face_top - face_bot)

    rings = []
    open_pts = []
    for i in range(u_segs):
        a = i / u_segs * math.tau
        fx = face_rx * math.cos(a)
        fz = face_cz + face_rz * math.sin(a)
        f_surf = head_front_y(F, fx, fz)
        d_open = Vector((fx, f_surf.y, fz)).normalized()
        open_pts.append((a, d_open, head_shape(d_open, F)))

    # Soft slim front fabric edge: hugs forehead & cheeks smoothly, zero cheek-corner flaps under chin!
    rim_in, rim_lip, rim_outer = [], [], []
    for a, d_open, p_head in open_pts:
        brow_w = max(0.0, math.sin(a)) ** 1.30
        chin_w = smoothstep(0.28, -0.70, math.sin(a))
        wrap_swell = 0.012 * math.exp(-(((a - 1.05 + math.pi) % math.tau - math.pi) / 0.55) ** 2)
        roll_d = 0.056 + 0.020 * brow_w + wrap_swell - 0.036 * chin_w
        crest_d = 0.074 + 0.018 * brow_w + wrap_swell * 0.70 - 0.040 * chin_w
        p_tuck = p_head + d_open * (0.014 + 0.006 * brow_w) + Vector((0.0, 0.022, 0.0))
        p_roll = (
            p_head
            + d_open * roll_d
            + Vector((0.0, -0.024 - 0.012 * brow_w + 0.030 * chin_w, -0.012 * chin_w))
        )
        p_crest = (
            p_head
            + d_open * crest_d
            + Vector((0.0, -0.006 - 0.005 * brow_w + 0.022 * chin_w, -0.010 * chin_w))
        )
        rim_in.append(bm_h.verts.new(C + p_tuck * R_h))
        rim_lip.append(bm_h.verts.new(C + p_roll * R_h))
        rim_outer.append(bm_h.verts.new(C + p_crest * R_h))

    rings.extend([rim_in, rim_lip, rim_outer])

    d_back = Vector((0.0, 1.0, 0.06 if compact else -0.06)).normalized()
    for j in range(1, v_segs + 1):
        tv = 0.04 + (j / v_segs) * 0.89
        ring = []
        for i in range(u_segs):
            a, d_open, _ = open_pts[i]
            ang = d_open.angle(d_back)
            if ang < 1e-4:
                sdir = d_back
            else:
                sa = math.sin(ang)
                sdir = (d_open * math.sin((1.0 - tv) * ang) + d_back * math.sin(tv * ang)) / sa
                sdir.normalize()
            p_head = head_shape(sdir, F)
            bun = (bun_puff * 0.54) * math.exp(-((sdir.y - 0.86) / 0.38) ** 2 - ((sdir.z + 0.12) / 0.40) ** 2)
            fold = (
                0.016 * math.sin(tv * 4.5 * math.pi + 0.8 * math.cos(a - 0.35)) * smoothstep(0.06, 0.28, tv)
                + 0.010 * math.cos(4.0 * a + 2.4 * tv) * smoothstep(0.10, 0.36, tv)
            )
            if compact:
                fold *= 0.45
            chin_taper = smoothstep(0.25, -0.68, math.sin(a)) * smoothstep(0.42, 0.02, tv)
            if compact:
                thick = (0.068 + 0.008 * smoothstep(0.06, 0.38, tv)) * (1.0 - 0.42 * chin_taper) + bun + fold
            else:
                thick = (0.076 + 0.022 * smoothstep(0.06, 0.38, tv)) * (1.0 - 0.42 * chin_taper) + bun + fold
            p_out = p_head + sdir * thick
            if math.sin(a) < -0.35 and tv < 0.34:
                chin_f = (-math.sin(a) - 0.35) / 0.65
                p_out.z -= 0.030 * chin_f * (1.0 - tv / 0.34)
                p_out.y -= 0.004 * chin_f * (1.0 - tv / 0.34)
            ring.append(bm_h.verts.new(C + p_out * R_h))
        rings.append(ring)

    back_c = sum((v.co for v in rings[-1]), Vector()) / u_segs
    back_n = (back_c - C).normalized()
    if compact:
        rings.append([bm_h.verts.new(back_c.lerp(v.co, 0.45) + back_n * (0.004 * R_h)) for v in rings[-1]])
    else:
        rings.append([bm_h.verts.new(back_c.lerp(v.co, 0.42) + back_n * (0.014 * R_h)) for v in rings[-1]])

    loft_rings(bm_h, rings, closed_u=True, cap_start=False, cap_end=True, metric_uv=True)

    rim_pts = None
    if trim_mat is not None:
        ordered = []
        for i in range(u_segs):
            a = i / u_segs * math.tau
            if a > math.pi * 1.5:
                a -= math.tau
            if -math.pi * 0.24 <= a <= math.pi * 1.24:
                ordered.append((a, rings[1][i].co.copy() + Vector((0.0, -0.003 * scale, 0.0))))
        ordered.sort(key=lambda pair: pair[0])
        rim_pts = [pt for _, pt in ordered]

    head_wrap = bm_to_obj(bm_h, name + '_head', col, mat, color=color, ensure_uv=False)
    R.skin_rigid(head_wrap, rig_obj, 'head')
    parts.append(head_wrap)

    if rim_pts:
        bm_tr = bmesh.new()
        add_tube(bm_tr, rim_pts, radius=0.0068 * scale, segs=6, closed_caps=True, metric_uv=True)
        tr_h = bm_to_obj(bm_tr, name + '_head_trim', col, trim_mat, color=trim_color, ensure_uv=False)
        R.skin_rigid(tr_h, rig_obj, 'head')
        parts.append(tr_h)

    # --- 2) Soft gravity-draped shawl over neck & shoulders with outward-sculpted cloth folds (ZERO cone, ZERO dress clip!)
    sh_z = lm['sh_z']
    z_nb = lm['neck_bot'].z
    z_top_d = C.z - R_h * (0.62 if compact else 0.74)
    neck_r = R_h * (0.55 if compact else 0.65)
    bx_s, by_s, cy_s = torso_radii(lm, p, sh_z)
    bx_c, by_c, cy_c = torso_radii(lm, p, lm['chest_z'])
    bx_w, by_w, cy_w = torso_radii(lm, p, lm['waist_z'])

    # Base profile clears dress chest/back/shoulders cleanly everywhere,
    # and all cloth folds build OUTWARD from the base so the dress/sleeves NEVER poke through!
    if compact:
        ctrl_levels = [
            # Neat short kids' hijab: slender neck tuck, sits cleanly above swinging sleeves, short neat front/back bib
            (z_top_d,                  neck_r * 1.00,                      neck_r * 1.05,        C.y + 0.006 * scale, 0.00,  0.000),
            (C.z - R_h * 0.94,         neck_r * 1.08,                      neck_r * 1.12,        C.y + 0.005 * scale, 0.14,  0.000),
            (z_nb + 0.014 * scale,     neck_r * 1.24,                      neck_r * 1.28,        0.005 * scale,       0.32,  0.002),
            (sh_z + 0.022 * scale,     lm['sh_x'] * 0.84 + 0.032 * scale,  by_s + 0.044 * scale, cy_s + 0.002 * scale, 0.56, -0.004),
            (sh_z - 0.006 * scale,     lm['sh_x'] * 0.96 + 0.044 * scale,  by_c + 0.046 * scale, cy_c + 0.000 * scale, 0.80, -0.008),
            (sh_z - 0.032 * scale,     lm['sh_x'] * 0.94 + 0.044 * scale,  by_c + 0.042 * scale, cy_c + 0.000 * scale, 1.00, -0.012),
        ]
    else:
        side_pad = 0.062 if trim_mat is not None else 0.072
        ctrl_levels = [
            # (z_base, rx, ry, cy, t_drop, side_slope)
            (z_top_d,                  neck_r * 1.04,                      neck_r * 1.08,        C.y + 0.005 * scale, 0.00, 0.000),
            (C.z - R_h * 0.96,         neck_r * 1.14,                      neck_r * 1.18,        C.y + 0.004 * scale, 0.06, 0.000),
            (z_nb + 0.018 * scale,     neck_r * 1.32,                      neck_r * 1.36,        0.005 * scale,       0.14, 0.004),
            (z_nb - 0.004 * scale,     lm['sh_x'] * 0.78 + 0.036 * scale,  by_s + 0.072 * scale, cy_s + 0.008 * scale, 0.24, 0.012),
            (sh_z + 0.004 * scale,     lm['sh_x'] * 1.00 + 0.050 * scale,  by_s + 0.084 * scale, cy_s + 0.010 * scale, 0.38, 0.018),
            (sh_z - 0.028 * scale,     lm['sh_x'] + side_pad * 0.98 * scale, by_c + 0.086 * scale, cy_c + 0.010 * scale, 0.56, 0.018),
            (sh_z - 0.072 * scale,     lm['sh_x'] + side_pad * 0.96 * scale, by_c + 0.080 * scale, cy_c + 0.008 * scale, 0.78, 0.012),
            (sh_z - 0.114 * scale,     lm['sh_x'] + side_pad * 0.90 * scale, by_w + 0.072 * scale, cy_w + 0.006 * scale, 1.00, 0.006),
        ]
    levels = []
    for idx in range(len(ctrl_levels) - 1):
        a0, a1 = ctrl_levels[idx], ctrl_levels[idx + 1]
        levels.append(a0)
        levels.append(tuple(0.5 * (x + y) for x, y in zip(a0, a1)))
    levels.append(ctrl_levels[-1])

    bm_d = bmesh.new()
    d_segs = 30 if compact else 36
    fold_k = 0.40 if compact else 1.0
    d_rings = []
    for z, rx, ry, cy, t, s_slope in levels:
        ring = []
        for k in range(d_segs):
            th = k / d_segs * math.tau
            front_w = max(0.0, -math.sin(th))
            back_w = max(0.0, math.sin(th))
            side_w = abs(math.cos(th)) ** 1.35

            # 4 soft outward-sculpted diagonal scarf wrap folds (purely positive crests -> ZERO chest/back clipping!)
            # Fold 1: cozy diagonal neck/under-chin scarf wrap breaking any cylinder look at the throat
            t1_c = 0.08 + 0.08 * math.cos(th + 0.42)
            fold1 = 0.018 * fold_k * math.exp(-((t - t1_c) / 0.048) ** 2) * scale * (0.55 + 0.45 * front_w) * smoothstep(0.0, 0.03, t)

            # Fold 2: upper collarbone diagonal swag sweeping from right neck to left shoulder
            t2_c = 0.27 - 0.14 * math.cos(th - 0.25)
            fold2 = 0.020 * fold_k * math.exp(-((t - t2_c) / 0.060) ** 2) * scale * (0.35 + 0.65 * front_w) * smoothstep(0.07, 0.17, t)

            # Fold 3: mid-chest sweeping shawl fold catching warm light across the front
            t3_c = 0.54 + 0.15 * math.cos(th + 0.22)
            fold3 = 0.021 * fold_k * math.exp(-((t - t3_c) / 0.070) ** 2) * scale * (0.30 + 0.70 * front_w) * smoothstep(0.28, 0.40, t)

            # Fold 4: lower shawl fold across chest & upper back shoulder blades
            t4_c = 0.80 - 0.11 * math.cos(th - 0.35)
            fold4 = 0.016 * fold_k * math.exp(-((t - t4_c) / 0.068) ** 2) * scale * (0.38 + 0.62 * max(front_w, back_w * 0.85)) * smoothstep(0.54, 0.66, t)

            # Fold 5: soft vertical gravity pleats (non-negative outward crests!) from shoulders to undulating cloth hem
            t_vert = smoothstep(0.22, 0.98, t)
            pleat_wave = (
                0.56 * math.sin(5.0 * th + 0.55)
                + 0.30 * math.cos(9.0 * th - 0.80)
                + 0.14 * math.sin(13.0 * th + 0.30)
            )
            flute = 1.0 + (0.036 if compact else 0.058) * t_vert * (0.50 + 0.50 * pleat_wave)
            dr = fold1 + fold2 + fold3 + fold4
            # Extra back clearance for seated stoop (Zainab) so dress back never touches tarha
            back_pad = 0.0 if compact else (0.014 * scale * back_w * smoothstep(0.18, 0.48, t))
            if compact and back_w > 0.0:
                # Keep back neatly tucked against upper back so explorer backpack rests cleanly on top
                ry_eff = ry - 0.012 * scale * (back_w ** 1.1) * smoothstep(0.22, 0.72, t)
                dr *= (1.0 - 0.65 * back_w)
            else:
                ry_eff = ry

            drop = t * (drop_front * (front_w ** 1.18) + drop_back * (back_w ** 1.22)) * scale
            drop += s_slope * side_w * scale
            drop += (0.007 if compact else 0.012) * scale * (t ** 1.45) * pleat_wave
            if asymmetric_tail:
                dth = (th + math.pi * 0.28 + math.pi) % math.tau - math.pi
                drop += t * 0.088 * scale * math.exp(-(dth / 0.62) ** 2)
                dr += 0.012 * scale * t * math.exp(-(dth / 0.45) ** 2)
            ring.append(bm_d.verts.new((
                (rx * flute + dr * 0.58) * math.cos(th),
                cy + (ry_eff * flute + dr + back_pad) * math.sin(th),
                z - drop + 0.24 * dr,
            )))
        d_rings.append(ring)

    # Soft tucked-in underside closing smoothly against torso -> zero backface sky leaks from any angle!
    d_lip = [bm_d.verts.new((v.co.x * 0.95, v.co.y * 0.95, v.co.z + 0.009 * scale)) for v in d_rings[-1]]
    d_in = [bm_d.verts.new((v.co.x * 0.74, v.co.y * 0.74, v.co.z + 0.048 * scale)) for v in d_rings[-1]]
    d_rings.append(d_lip)
    d_rings.append(d_in)
    loft_rings(bm_d, d_rings, closed_u=True, cap_start=False, cap_end=False, metric_uv=True)

    hem_pts = [v.co.copy() for v in d_rings[-3]] if trim_mat is not None else None
    drape_obj = bm_to_obj(bm_d, name + '_drape', col, mat, color=color, ensure_uv=False)
    R.skin_cape_drape(drape_obj, rig_obj, lm, z_top_d, sh_z)
    parts.append(drape_obj)

    if hem_pts is not None:
        bm_td = bmesh.new()
        hem_pts.append(hem_pts[0])
        add_tube(bm_td, hem_pts, radius=0.0082 * scale, segs=6, closed_caps=False, metric_uv=True)
        td_obj = bm_to_obj(bm_td, name + '_drape_trim', col, trim_mat, color=trim_color, ensure_uv=False)
        R.skin_cape_drape(td_obj, rig_obj, lm, z_top_d, sh_z)
        parts.append(td_obj)

    return parts


# ------------------------------------------------------------------ turban / imama (farmer, sheikh)
def build_turban(
    name, col, lm, F, mat, color, rig_obj,
    tarboush_mat=None, tarboush_color=None, wraps=4, puff=0.22,
):
    """Build smooth layered Egyptian linen turban (or Azhari imama over felted-wool tarboush)."""
    C = lm['head_center']
    R_h = lm['head_r']
    parts = []

    if tarboush_mat is not None:
        bm_f = bmesh.new()
        segs = 22
        f_rings = []
        for zf, rad_m in ((0.52, 0.98), (0.76, 0.96), (1.02, 0.91), (1.24, 0.83), (1.36, 0.64), (1.40, 0.22)):
            f_rings.append([
                bm_f.verts.new(C + Vector((rad_m * math.cos(th), 0.04 + rad_m * 1.02 * math.sin(th), zf)) * R_h)
                for th in (k / segs * math.tau for k in range(segs))
            ])
        loft_rings(bm_f, f_rings, closed_u=True, cap_start=True, cap_end=True, metric_uv=True)
        fez_obj = bm_to_obj(bm_f, name + '_tarboush', col, tarboush_mat, color=tarboush_color, ensure_uv=False)
        R.skin_rigid(fez_obj, rig_obj, 'head')
        parts.append(fez_obj)

    bm = bmesh.new()
    top_phi = math.radians(54.0) if tarboush_mat is not None else math.radians(88.0)
    u_segs, v_segs = 22, 8
    dome_rings = []
    for j in range(v_segs + 1):
        tv = j / v_segs
        ring = []
        for i in range(u_segs):
            th = i / u_segs * math.tau
            front_f = max(0.0, -math.sin(th))
            back_f = max(0.0, math.sin(th))
            z_rim = 0.56 * front_f - 0.12 * back_f + 0.18 * abs(math.cos(th))
            phi0 = math.asin(max(-0.45, min(0.76, z_rim)))
            phi = phi0 + (top_phi - phi0) * tv
            sdir = Vector((math.cos(phi) * math.cos(th), math.cos(phi) * math.sin(th), math.sin(phi)))
            p_h = head_shape(sdir, F)
            p_out = p_h + sdir * (puff * (0.72 + 0.36 * math.sin(tv * math.pi * 0.85)))
            ring.append(bm.verts.new(C + p_out * R_h))
        dome_rings.append(ring)
    loft_rings(bm, dome_rings, closed_u=True, cap_start=True, cap_end=(tarboush_mat is None), metric_uv=True)

    for w in range(wraps):
        t = w / max(1, wraps - 1)
        z_w = (0.56 + 0.44 * t) if tarboush_mat is None else (0.56 + 0.36 * t)
        rx = (0.98 + puff * 0.62) * (1.0 - 0.14 * (t ** 1.35)) * R_h
        ry = (1.03 + puff * 0.65) * (1.0 - 0.14 * (t ** 1.35)) * R_h
        tube_r = (0.140 - 0.016 * t) * R_h if tarboush_mat is None else (0.118 - 0.012 * t) * R_h
        tilt = (0.08 if w % 2 == 0 else -0.07) * R_h * (1.0 - 0.25 * t)
        add_ring_torus(
            bm,
            C + Vector((0.0, 0.03 * R_h, 0.0)),
            rx,
            ry,
            C.z + z_w * R_h,
            tube_rx=tube_r * 1.02,
            tube_rz=tube_r * 0.84,
            tilt=tilt,
            phase=w * 0.72,
            segs=18,
            tsegs=6,
            bulge=0.09,
            metric_uv=True,
        )

    turb_obj = bm_to_obj(bm, name, col, mat, color=color, ensure_uv=False)
    R.skin_rigid(turb_obj, rig_obj, 'head')
    parts.append(turb_obj)
    return parts


# ------------------------------------------------------------------ shemagh + agal (trader)
def _paint_shemagh_cloth(bm, rings, border_rows=(), edge_cols=False, cream='#F7EFE2', red='#B23029'):
    """Mark shemagh UVs (+100.0 U sentinel for shader 2.8 cm check) and paint crisp cream + solid #B23029 border."""
    uv_l = bm.loops.layers.uv.active
    if uv_l is not None:
        for f in bm.faces:
            for lp in f.loops:
                u, v = lp[uv_l].uv
                lp[uv_l].uv = (u + 100.0, v)

    col_l = bm.loops.layers.float_color.get('Color') or bm.loops.layers.float_color.new('Color')
    c_cr = (*lin(cream), 1.0)
    c_rd = (*lin(red), 1.0)
    border_set = set(border_rows)
    v_ij = {}
    for j, row in enumerate(rings):
        for i, v in enumerate(row):
            v_ij[v] = (i, j)
    n_u = len(rings[0])
    for f in bm.faces:
        coords = [v_ij[v] for v in f.verts if v in v_ij]
        if not coords:
            for lp in f.loops:
                lp[col_l] = c_cr
            continue
        ci = min(p[0] for p in coords)
        cj = min(p[1] for p in coords)
        is_edge_u = edge_cols and (ci == 0 or ci >= n_u - 2)
        rgba = c_rd if (cj in border_set or is_edge_u) else c_cr
        for lp in f.loops:
            lp[col_l] = rgba


def build_shemagh_and_agal(name, col, lm, p, F, shemagh_mat, agal_mat, metal_mat, rig_obj):
    """Build classic small-check red-and-white linen shemagh (2.8 cm houndstooth + red border) + wool agal & gold."""
    C = lm['head_center']
    R_h = lm['head_r']
    scale = lm['height'] / 1.60
    parts = []

    # --- 1) Smooth head dome over crown & cheeks (crisp 2.6 cm checks right down to the forehead like v3!)
    bm_h = bmesh.new()
    u_segs = 22
    v_segs = 10
    rings = []
    for j in range(v_segs + 1):
        tv = j / v_segs
        ring = []
        for i in range(u_segs):
            tu = i / (u_segs - 1) * 2.0 - 1.0  # -1 = right cheek, 0 = crown midline, +1 = left cheek
            lat_ang = tu * math.pi * 0.54
            if tv < 0.35:
                a = math.pi * 0.5 - tu * (math.pi * 0.58)
                fx = 0.85 * math.cos(a)
                fz = 0.48 * math.sin(a) + 0.12
                f_surf = head_front_y(F, max(-0.92, min(0.92, fx)), max(-0.85, min(0.85, fz)))
                d_front = Vector((fx, f_surf.y, fz)).normalized()
                d_mid = Vector((math.sin(lat_ang) * 0.96, 0.25 * math.cos(lat_ang), 0.72 * math.cos(lat_ang) + 0.20)).normalized()
                sdir = d_front.lerp(d_mid, tv / 0.35).normalized()
            else:
                t2 = (tv - 0.35) / 0.65
                elev = math.radians(66.0 - 94.0 * t2) * max(0.18, math.cos(lat_ang * 0.85))
                az = math.pi * 0.5 - lat_ang * (0.94 - 0.14 * t2)
                sdir = Vector((math.cos(elev) * math.cos(az), math.cos(elev) * math.sin(az), math.sin(elev))).normalized()
            p_h = head_shape(sdir, F)
            # Tuck outer cheek edges cleanly inside the hanging shemagh tails (zero temple spike!)
            edge_tuck = smoothstep(0.76, 1.0, abs(tu)) * smoothstep(0.55, 0.0, tv)
            thick = (0.095 + 0.032 * smoothstep(0.0, 0.40, tv)) * (1.0 - 0.72 * edge_tuck)
            ring.append(bm_h.verts.new(C + (p_h + sdir * thick) * R_h))
        rings.append(ring)

    loft_rings(bm_h, rings, closed_u=False, metric_uv=True)
    # Center U symmetrically around midline so vertical check stripes stay straight over the crown!
    uv_h = bm_h.loops.layers.uv.active
    for row in rings:
        row_u = []
        for v in row:
            for lp in v.link_loops:
                row_u.append(lp[uv_h].uv.x)
                break
        mid_u = 0.5 * (row_u[0] + row_u[-1]) if row_u else 0.0
        for v in row:
            for lp in v.link_loops:
                lp[uv_h].uv = (lp[uv_h].uv.x - mid_u, lp[uv_h].uv.y)
    # Full checks over crown & forehead (no bulky red forehead stripe!)
    _paint_shemagh_cloth(bm_h, rings, border_rows=(), edge_cols=False)
    head_sh = bm_to_obj(bm_h, name + '_head', col, shemagh_mat, ensure_uv=False)
    R.skin_rigid(head_sh, rig_obj, 'head')
    parts.append(head_sh)

    # --- 2) Soft draped shemagh shoulder & back tails (clears bisht shoulders + crisp ~2.2 cm red border band!)
    sh_z = lm['sh_z']
    z_top_d = C.z - R_h * 0.06
    bx_s, by_s, cy_s = torso_radii(lm, p, sh_z)
    bx_c, by_c, cy_c = torso_radii(lm, p, lm['chest_z'])
    open_front = 0.96
    a0 = -math.pi * 0.5 + open_front
    a1 = -math.pi * 0.5 + math.tau - open_front

    # Extra ring 2.2 cm above hem gives a clean crisp #B23029 red border band along the bottom U-hem!
    levels = [
        (z_top_d,                    R_h * 0.96,             R_h * 1.02,         C.y + 0.014 * scale, 0.00),
        (C.z - R_h * 0.50,           R_h * 1.00,             R_h * 1.05,         C.y + 0.015 * scale, 0.12),
        (lm['neck_bot'].z + 0.034 * scale, R_h * 1.12,       R_h * 1.16,         0.018 * scale,       0.26),
        (sh_z + 0.048 * scale,       lm['sh_x'] * 0.92 + 0.068 * scale, by_s + 0.120 * scale, cy_s + 0.022 * scale, 0.44),
        (sh_z + 0.002 * scale,       lm['sh_x'] + 0.100 * scale,        by_s + 0.130 * scale, cy_s + 0.024 * scale, 0.62),
        (sh_z - 0.056 * scale,       lm['sh_x'] + 0.106 * scale,        by_c + 0.132 * scale, cy_c + 0.024 * scale, 0.80),
        (sh_z - 0.096 * scale,       lm['sh_x'] + 0.106 * scale,        by_c + 0.130 * scale, cy_c + 0.024 * scale, 0.92),
        (sh_z - 0.120 * scale,       lm['sh_x'] + 0.105 * scale,        by_c + 0.129 * scale, cy_c + 0.024 * scale, 1.00),
    ]
    bm_d = bmesh.new()
    # Non-uniform angular spacing: narrow ~1.5 cm red selvedge columns at both front edges, uniform across cloth!
    u_fracs = [0.0, 0.032] + [0.032 + 0.936 * (k / 16.0) for k in range(1, 16)] + [0.968, 1.0]
    n_u = len(u_fracs)
    d_rings = []
    d_rings_in = []
    for z, rx, ry, cy, t in levels:
        ring, rin = [], []
        for uf in u_fracs:
            th = a0 + (a1 - a0) * uf
            back_w = max(0.0, math.sin(th))
            fold = 1.0 + 0.032 * t * (0.62 * math.sin(6.0 * th + 0.4) + 0.38 * math.cos(10.0 * th))
            drop = t * (0.14 + 0.13 * (back_w ** 1.35)) * scale
            px = rx * fold * math.cos(th)
            py = cy + ry * fold * math.sin(th)
            ring.append(bm_d.verts.new((px, py, z - drop)))
            rin.append(bm_d.verts.new((px * 0.94, cy + (py - cy) * 0.94, z - drop)))
        d_rings.append(ring)
        d_rings_in.append(rin)

    loft_rings(bm_d, d_rings, closed_u=False, metric_uv=True)
    uv_l = bm_d.loops.layers.uv.active
    # Center U symmetrically around center-back & keep vertical check grid straight (zero diagonal skew!)
    for row in d_rings:
        u0 = next(lp[uv_l].uv.x for lp in row[0].link_loops)
        u1 = next(lp[uv_l].uv.x for lp in row[-1].link_loops)
        mid_u = 0.5 * (u0 + u1)
        for v in row:
            for lp in v.link_loops:
                lp[uv_l].uv = (lp[uv_l].uv.x - mid_u, lp[uv_l].uv.y)
    # Copy clean outer metric UVs onto matching inner-shell faces so inside cloth also has crisp 2.8 cm checks!
    v_uv = {}
    for f in bm_d.faces:
        for lp in f.loops:
            v_uv[lp.vert] = tuple(lp[uv_l].uv)
    inner_uv = {}
    for ri in range(len(levels)):
        for ki in range(n_u):
            inner_uv[d_rings_in[ri][ki]] = v_uv.get(d_rings[ri][ki], (0.0, 0.0))

    for r0, r1 in zip(d_rings_in, d_rings_in[1:]):
        for k in range(n_u - 1):
            f = bm_d.faces.new((r0[k + 1], r0[k], r1[k], r1[k + 1]))
            for lp in f.loops:
                lp[uv_l].uv = inner_uv.get(lp.vert, (0.0, 0.0))
    for i in range(len(levels) - 1):
        for vs in (
            (d_rings[i][0], d_rings_in[i][0], d_rings_in[i + 1][0], d_rings[i + 1][0]),
            (d_rings[i][-1], d_rings[i + 1][-1], d_rings_in[i + 1][-1], d_rings_in[i][-1]),
        ):
            f = bm_d.faces.new(vs)
            for lp in f.loops:
                lp[uv_l].uv = v_uv.get(lp.vert, inner_uv.get(lp.vert, (0.0, 0.0)))
    for k in range(n_u - 1):
        f = bm_d.faces.new((d_rings[-1][k + 1], d_rings[-1][k], d_rings_in[-1][k], d_rings_in[-1][k + 1]))
        for lp in f.loops:
            lp[uv_l].uv = v_uv.get(lp.vert, inner_uv.get(lp.vert, (0.0, 0.0)))

    # Map both outer and inner rings to (i, j) so inner & rim border faces also paint crisp #B23029 border
    all_rings = [d_rings[j] for j in range(len(levels))]
    _paint_shemagh_cloth(bm_d, all_rings, border_rows=(len(levels) - 2,), edge_cols=True)
    # Paint inner-shell border faces cleanly to match outer border
    col_l = bm_d.loops.layers.float_color.get('Color')
    c_rd = (*lin('#B23029'), 1.0)
    c_cr = (*lin('#F7EFE2'), 1.0)
    in_ij = {d_rings_in[j][i]: (i, j) for j in range(len(levels)) for i in range(n_u)}
    for f in bm_d.faces:
        coords = [in_ij[v] for v in f.verts if v in in_ij]
        if len(coords) == len(f.verts):
            ci = min(p[0] for p in coords)
            cj = min(p[1] for p in coords)
            rgba = c_rd if (cj == len(levels) - 2 or ci == 0 or ci >= n_u - 2) else c_cr
            for lp in f.loops:
                lp[col_l] = rgba
        elif coords:
            # Side & bottom edge thickness strips belong to the red border
            for lp in f.loops:
                lp[col_l] = c_rd

    drape_sh = bm_to_obj(bm_d, name + '_tails', col, shemagh_mat, ensure_uv=False)
    R.skin_cape_drape(drape_sh, rig_obj, lm, z_top_d, sh_z)
    parts.append(drape_sh)

    # --- 3) Double-coil black wool Agal + gleaming metal gold accent wraps
    bm_a = bmesh.new()
    for dz, r_mul in ((0.46, 1.07), (0.58, 1.03)):
        add_ring_torus(
            bm_a,
            C + Vector((0.0, 0.02 * R_h, 0.0)),
            R_h * r_mul * 0.97,
            R_h * r_mul * 1.03,
            C.z + dz * R_h,
            tube_rx=0.056 * R_h,
            tube_rz=0.054 * R_h,
            tilt=0.04 * R_h,
            segs=22,
            tsegs=6,
            metric_uv=True,
        )
    agal_obj = bm_to_obj(bm_a, name + '_agal', col, agal_mat, color='#1D181A', ensure_uv=False)
    R.skin_rigid(agal_obj, rig_obj, 'head')
    parts.append(agal_obj)

    if metal_mat is not None:
        bm_g = bmesh.new()
        for side_ang in (math.radians(20), math.radians(160)):
            cx = C.x + R_h * 1.06 * 0.97 * math.cos(side_ang)
            cy = C.y + 0.02 * R_h + R_h * 1.06 * 1.03 * math.sin(side_ang)
            pts = [
                Vector((cx, cy, C.z + 0.42 * R_h)),
                Vector((cx, cy, C.z + 0.62 * R_h)),
            ]
            add_tube(bm_g, pts, radius=0.064 * R_h, segs=8, closed_caps=True)
        g_obj = bm_to_obj(bm_g, name + '_agal_gold', col, metal_mat, color='#F0BE59', uv_mode='zero')
        R.skin_rigid(g_obj, rig_obj, 'head')
        parts.append(g_obj)

    return parts


# ------------------------------------------------------------------ backpack (player)
def _sample_torso_point(lm, p, z, angle_rad, pad):
    bx, by, cy = torso_radii(lm, p, z)
    rx = bx + pad
    ry = by + pad * 1.05
    return Vector((rx * math.cos(angle_rad), cy + ry * math.sin(angle_rad), z))


def build_backpack(
    name, col, lm, p, leather_mat, bag_col, flap_col, metal_mat, brass_col, rig_obj,
    robe_ease=0.022, over_hijab=False,
):
    """Build rounded storybook pebbled-leather satchel + straps + gleaming brass buckles."""
    scale = lm['height'] / 1.60
    sh_z = lm['sh_z']
    sh_x = lm['sh_x']
    z_top = sh_z - 0.012 * scale
    z_bot = lm['waist_z'] - 0.028 * scale
    z_mid = 0.5 * (z_top + z_bot)
    bx, by, cy = torso_radii(lm, p, z_mid)
    back_y = cy + by + robe_ease + 0.008 * scale

    bag_w = sh_x * 1.34
    bag_h = (z_top - z_bot) * 1.06
    bag_d = 0.112 * scale

    bm_bag = bmesh.new()
    u_segs, v_segs = 16, 10
    rings = []
    for j in range(1, v_segs):
        phi = (j / v_segs - 0.5) * math.pi
        sp, cp = math.sin(phi), math.cos(phi)
        sz = math.copysign(abs(sp) ** 0.52, sp)
        sr = abs(cp) ** 0.52
        ring = []
        for i in range(u_segs):
            th = i / u_segs * math.tau
            sx = math.copysign(abs(math.cos(th)) ** 0.52, math.cos(th)) * sr
            sy = math.copysign(abs(math.sin(th)) ** 0.52, math.sin(th)) * sr
            taper = 1.0 - 0.08 * sz
            ring.append(bm_bag.verts.new((
                sx * (bag_w * 0.5) * taper,
                back_y + bag_d * 0.50 + sy * (bag_d * 0.5),
                z_mid + sz * (bag_h * 0.5),
            )))
        rings.append(ring)
    top_v = bm_bag.verts.new((0.0, back_y + bag_d * 0.50, z_mid + bag_h * 0.5))
    bot_v = bm_bag.verts.new((0.0, back_y + bag_d * 0.50, z_mid - bag_h * 0.5))
    loft_rings(bm_bag, rings, closed_u=True, metric_uv=True)
    uv_b = bm_bag.loops.layers.uv.active
    for i in range(u_segs):
        inext = (i + 1) % u_segs
        for vs in ((rings[-1][i], rings[-1][inext], top_v), (rings[0][inext], rings[0][i], bot_v)):
            f = bm_bag.faces.new(vs)
            for lp in f.loops:
                lp[uv_b].uv = (lp.vert.co.x, lp.vert.co.y)

    bag_obj = bm_to_obj(bm_bag, name + '_body', col, leather_mat, color=bag_col, ensure_uv=False)
    R.skin_rigid(bag_obj, rig_obj, 'spine_02')

    bm_fl = bmesh.new()
    fl_pts = []
    for k in range(7):
        u = k / 6.0
        ang = math.radians(150 - 160 * u)
        py = back_y + bag_d * 0.44 + math.cos(ang) * (bag_d * 0.60)
        pz = z_mid + bag_h * 0.14 + math.sin(ang) * (bag_h * 0.42)
        if u > 0.62:
            py = back_y + bag_d * 1.04
            pz = z_mid + bag_h * (0.44 - 0.54 * (u - 0.62) / 0.38)
        fl_pts.append(Vector((0.0, py, pz)))
    add_tube(
        bm_fl, fl_pts,
        radius=lambda u: (bag_w * 0.52 * (1.0 - 0.06 * u), 0.010 * scale),
        segs=8, closed_caps=True, ref_up=Vector((0.0, -1.0, 0.0)), metric_uv=True,
    )

    for s in (1.0, -1.0):
        sx = s * bag_w * 0.27
        s_pts = [
            Vector((sx, back_y + bag_d * 1.05, z_mid + bag_h * 0.36)),
            Vector((sx, back_y + bag_d * 1.06, z_mid + bag_h * 0.04)),
            Vector((sx, back_y + bag_d * 1.02, z_mid - bag_h * 0.36)),
        ]
        add_tube(bm_fl, s_pts, radius=(0.014 * scale, 0.0055 * scale), segs=6, closed_caps=True, ref_up=Vector((0.0, 1.0, 0.0)), metric_uv=True)

    h_pts = [
        Vector((-bag_w * 0.15, back_y + bag_d * 0.44, z_mid + bag_h * 0.48)),
        Vector((-bag_w * 0.11, back_y + bag_d * 0.44, z_mid + bag_h * 0.63)),
        Vector((0.0, back_y + bag_d * 0.44, z_mid + bag_h * 0.67)),
        Vector((bag_w * 0.11, back_y + bag_d * 0.44, z_mid + bag_h * 0.63)),
        Vector((bag_w * 0.15, back_y + bag_d * 0.44, z_mid + bag_h * 0.48)),
    ]
    add_tube(bm_fl, h_pts, radius=0.0085 * scale, segs=6, closed_caps=True, metric_uv=True)

    pad = robe_ease + 0.008 * scale
    z_crest = lm['neck_bot'].z - 0.005 * scale
    bx_s, by_s, cy_s = torso_radii(lm, p, sh_z)
    bx_c, by_c, cy_c = torso_radii(lm, p, lm['chest_z'])
    for s in (1.0, -1.0):
        if over_hijab:
            # Smooth continuous leather shoulder straps resting flush OVER the compact kids' hijab onto the dress
            strap_pts = [
                Vector((s * bag_w * 0.34, back_y + 0.010 * scale, z_mid + bag_h * 0.36)),
                Vector((s * sh_x * 0.68, cy_s + by_s + 0.039 * scale, sh_z + 0.022 * scale)),
                Vector((s * sh_x * 0.74, 0.002 * scale, sh_z + 0.036 * scale)),
                Vector((s * sh_x * 0.76, cy_s - (by_s + 0.049 * scale), sh_z + 0.010 * scale)),
                Vector((s * sh_x * 0.78, cy_c - (by_c + 0.049 * scale), lm['chest_z'] + 0.004 * scale)),
                _sample_torso_point(lm, p, lm['chest_z'] - 0.044 * scale, -math.pi * 0.5 + s * 0.90, pad + 0.002 * scale),
                _sample_torso_point(lm, p, lm['waist_z'] + 0.044 * scale, -math.pi * 0.5 + s * 1.24, pad),
                _sample_torso_point(lm, p, lm['waist_z'] + 0.024 * scale, -math.pi * 0.5 + s * 1.58, pad - 0.003 * scale),
                _sample_torso_point(lm, p, z_bot + 0.030 * scale, math.pi * 0.5 - s * 1.04, pad - 0.002 * scale),
                Vector((s * bag_w * 0.36, back_y + 0.012 * scale, z_bot + 0.030 * scale)),
            ]
            # 1-pass Chaikin smoothing -> smooth curve over shoulders/hijab without extra tris
            smooth_pts = [strap_pts[0]]
            for a, b in zip(strap_pts[:-1], strap_pts[1:]):
                smooth_pts.append(a.lerp(b, 0.25))
                smooth_pts.append(a.lerp(b, 0.75))
            smooth_pts.append(strap_pts[-1])
        else:
            strap_pts = [
                Vector((s * bag_w * 0.32, back_y + 0.015 * scale, z_mid + bag_h * 0.38)),
                _sample_torso_point(lm, p, sh_z + 0.010 * scale, math.pi * 0.5 - s * 0.72, pad),
                Vector((s * sh_x * 0.58, 0.004 * scale, z_crest)),
                _sample_torso_point(lm, p, sh_z + 0.015 * scale, -math.pi * 0.5 + s * 0.64, pad),
                _sample_torso_point(lm, p, lm['chest_z'] + 0.020 * scale, -math.pi * 0.5 + s * 0.68, pad),
                _sample_torso_point(lm, p, lm['chest_z'] - 0.030 * scale, -math.pi * 0.5 + s * 0.80, pad),
                _sample_torso_point(lm, p, lm['waist_z'] + 0.050 * scale, -math.pi * 0.5 + s * 1.12, pad + 0.004 * scale),
                _sample_torso_point(lm, p, lm['waist_z'] + 0.018 * scale, -math.pi * 0.5 + s * 1.52, pad + 0.005 * scale),
                _sample_torso_point(lm, p, z_bot + 0.022 * scale, math.pi * 0.5 - s * 1.00, pad + 0.004 * scale),
                Vector((s * bag_w * 0.38, back_y + 0.018 * scale, z_bot + 0.028 * scale)),
            ]
            smooth_pts = [strap_pts[0]]
            for a, b in zip(strap_pts[:-1], strap_pts[1:]):
                smooth_pts.append(a.lerp(b, 0.5))
            smooth_pts.append(strap_pts[-1])
        add_tube(bm_fl, smooth_pts, radius=(0.016 * scale, 0.0065 * scale), segs=6, closed_caps=True, ref_up=Vector((s, 0.0, 0.0)), metric_uv=True)

    flap_obj = bm_to_obj(bm_fl, name + '_straps', col, leather_mat, color=flap_col, ensure_uv=False)
    R.skin_spine_mesh(flap_obj, rig_obj, lm)

    bm_br = bmesh.new()
    for s in (1.0, -1.0):
        sx = s * bag_w * 0.27
        zb = z_mid - bag_h * 0.08
        yb = back_y + bag_d * 1.075
        bw, bh = 0.017 * scale, 0.019 * scale
        ring = [
            Vector((sx - bw, yb, zb - bh)),
            Vector((sx + bw, yb, zb - bh)),
            Vector((sx + bw, yb, zb + bh)),
            Vector((sx - bw, yb, zb + bh)),
            Vector((sx - bw, yb, zb - bh)),
        ]
        add_tube(bm_br, ring, radius=0.0048 * scale, segs=6, closed_caps=False)
    brass_obj = bm_to_obj(bm_br, name + '_buckles', col, metal_mat, color=brass_col, uv_mode='zero')
    R.skin_rigid(brass_obj, rig_obj, 'spine_02')

    return [bag_obj, flap_obj, brass_obj]


# ------------------------------------------------------------------ glasses (grandma Amina)
def build_glasses(name, col, lm, F, metal_mat, color, rig_obj):
    """Build delicate gleaming gold spectacles perched accurately on the 3D nose bridge."""
    C = lm['head_center']
    R_h = lm['head_r']
    ez = F.get('eye_z', -0.06)
    ex = F.get('eye_x', 0.34)
    ew = F.get('eye_w', 0.22)
    eh = F.get('eye_h', 0.22)

    bm = bmesh.new()
    wire_r = 0.016 * R_h
    lens_rx = ew * 1.24 * R_h
    lens_rz = eh * 1.22 * R_h
    frame_y = head_front_y(F, ex, ez).y - 0.186

    for s in (1.0, -1.0):
        lc = C + Vector((s * ex * 1.02, frame_y, ez - 0.01)) * R_h
        ring_pts = [
            lc + Vector((math.cos(a) * lens_rx, 0.0, math.sin(a) * lens_rz))
            for a in (k / 28 * math.tau for k in range(29))
        ]
        add_tube(bm, ring_pts, radius=wire_r, segs=6, closed_caps=False)

        arm_start = lc + Vector((s * lens_rx, 0.0, 0.03 * R_h))
        arm_mid = C + Vector((s * 0.86, frame_y * 0.45, ez + 0.04)) * R_h
        arm_end = C + Vector((s * 0.88, 0.16, ez + 0.02)) * R_h
        add_tube(bm, [arm_start, arm_mid, arm_end], radius=wire_r * 0.90, segs=6, closed_caps=True)

    nose_surf = head_front_y(F, 0.0, ez + 0.04)
    bridge_y = min(frame_y, nose_surf.y - 0.03)
    b_pts = [
        C + Vector((-ex * 1.02 + ew * 1.22, frame_y, ez + 0.02)) * R_h,
        C + Vector((0.0, bridge_y, ez + 0.07)) * R_h,
        C + Vector((ex * 1.02 - ew * 1.22, frame_y, ez + 0.02)) * R_h,
    ]
    add_tube(bm, b_pts, radius=wire_r * 0.95, segs=6, closed_caps=True)

    obj = bm_to_obj(bm, name, col, metal_mat, color=color, uv_mode='zero')
    return R.skin_rigid(obj, rig_obj, 'head')


# ------------------------------------------------------------------ shepherd staff (farmer)
def build_staff(name, col, rig_obj, mat, wood_col, grip_col, idle_act):
    """Build hand-carved wooden staff with leather grip positioned in Grandpa Salim's left hand."""
    import bpy
    rig_obj.animation_data.action = idle_act
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    pb = rig_obj.pose.bones['hand_l']
    grip = pb.head.lerp(pb.tail, 0.48) + Vector((0.0, -0.015, 0.0))
    top_z = grip.z + 0.56
    bot_z = 0.004

    bm = bmesh.new()
    pts = []
    n = 14
    for i in range(n):
        u = i / (n - 1)
        z = top_z + (bot_z - top_z) * u
        wx = 0.008 * math.sin(u * math.pi * 2.2)
        wy = 0.005 * math.cos(u * math.pi * 1.6)
        pts.append(Vector((grip.x + wx, grip.y + wy, z)))

    def staff_r(u):
        if u < 0.07:
            return 0.024 * (0.75 + 0.35 * math.sin(u / 0.07 * math.pi))
        return 0.0175 * (1.0 - 0.22 * u)

    add_tube(bm, pts, radius=staff_r, segs=10, closed_caps=True, metric_uv=True)
    obj = bm_to_obj(bm, name, col, mat, color=wood_col, ensure_uv=False)

    inv_mat = pb.bone.matrix_local @ pb.matrix.inverted()
    obj.data.transform(inv_mat)
    R.skin_rigid(obj, rig_obj, 'hand_l')
    parts = [obj]

    bm_g = bmesh.new()
    g_pts = [Vector((grip.x, grip.y, grip.z + 0.065 - 0.13 * (i / 4.0))) for i in range(5)]
    add_tube(bm_g, g_pts, radius=0.0205, segs=10, closed_caps=True, metric_uv=True)
    g_obj = bm_to_obj(bm_g, name + '_grip', col, mat, color=grip_col, ensure_uv=False)
    g_obj.data.transform(inv_mat)
    R.skin_rigid(g_obj, rig_obj, 'hand_l')
    parts.append(g_obj)

    return parts

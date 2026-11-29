"""
Sculpts three ORIGINAL plush characters as smooth implicit surfaces
(signed distance fields + marching cubes + Taubin smoothing), then exports GLB.

These are original designs, NOT official Chiikawa characters.
Run:  python3 tools/gen_characters.py
Output: public/models/<name>.glb
"""
import os
import numpy as np
import trimesh
from skimage import measure

RES = 0.008
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "models")


# ---------- SDF primitives (all take an (...,3) array of points) ----------
def ellipsoid(p, c, r, rot_z=0.0):
    q = p - np.array(c, dtype=float)
    if rot_z:
        cz, sz = np.cos(rot_z), np.sin(rot_z)
        x, y = q[..., 0], q[..., 1]
        q = np.stack([cz * x - sz * y, sz * x + cz * y, q[..., 2]], axis=-1)
    r = np.array(r, dtype=float)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.maximum(np.linalg.norm(q / (r * r), axis=-1), 1e-9)
    return k0 * (k0 - 1.0) / k1


def capsule(p, a, b, radius):
    a, b = np.array(a, float), np.array(b, float)
    pa = p - a
    ba = b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0.0, 1.0)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - radius


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


# ---------- Character design ----------
PALETTE = {
    "cream": (255, 250, 243, 255),
    "pink": (255, 168, 196, 255),
    "eye": (43, 32, 36, 255),
    "cheek": (255, 127, 166, 255),
    "calico": (217, 160, 106, 255),
    "white": (255, 255, 255, 255),
}


def body_sdf(ear_len, width=1.0, height=1.0):
    def f(p):
        # Round bean body with a slightly flattened base so it sits on the ground.
        d = ellipsoid(p, (0, 0.46, 0), (0.5 * width, 0.45 * height, 0.47))
        d = smin(d, ellipsoid(p, (0, 0.25, 0.02), (0.44 * width, 0.22, 0.44)), 0.1)
        # Long ears: capsules tilted outward from the top of the head.
        top = 0.82
        for s in (-1, 1):
            base = (s * 0.19, top, 0.0)
            tip = (s * 0.26, top + 0.38 * ear_len, -0.02)
            d = smin(d, capsule(p, base, tip, 0.13), 0.06)
        return d
    return f


def ear_inner_sdf(ear_len, s):
    def f(p):
        base = (s * 0.19, 0.82 + 0.03, 0.06)
        tip = (s * 0.26, 0.82 + 0.38 * ear_len - 0.02, 0.04)
        return capsule(p, base, tip, 0.075)
    return f


def arm_sdf(s):
    shoulder = np.array([s * 0.47, 0.5, 0.0])
    hand = np.array([s * 0.56, 0.3, 0.1])
    return (lambda p: capsule(p, shoulder, hand, 0.115)), shoulder


def foot_sdf(s):
    pivot = np.array([s * 0.2, 0.1, 0.08])
    return (lambda p: ellipsoid(p, pivot, (0.16, 0.1, 0.2))), pivot


def build_parts(ear_len, patch=False, width=1.0, height=1.0):
    """name -> (sdf, colour, pivot, bounds). Pivot is the joint each part rotates around."""
    parts = {}
    full = [(-0.8, 0.8), (-0.1, 1.6), (-0.7, 0.7)]
    parts["body"] = (body_sdf(ear_len, width, height), "cream", np.zeros(3), full)

    for s, tag in ((-1, "L"), (1, "R")):
        fa, pa = arm_sdf(s)
        parts[f"arm_{tag}"] = (fa, "cream", pa, box_around(pa, 0.3))
        ff, pf = foot_sdf(s)
        parts[f"foot_{tag}"] = (ff, "cream", pf, box_around(pf, 0.3))
        parts[f"earin_{tag}"] = (ear_inner_sdf(ear_len, s), "pink", np.zeros(3), full)

        c_eye = np.array([s * 0.19, 0.52, 0.44])
        parts[f"eye_{tag}"] = (
            (lambda c: lambda p: ellipsoid(p, c, (0.07, 0.09, 0.05)))(c_eye),
            "eye", np.zeros(3), box_around(c_eye, 0.25))
        c_ch = np.array([s * 0.33, 0.4, 0.38])
        parts[f"cheek_{tag}"] = (
            (lambda c: lambda p: ellipsoid(p, c, (0.09, 0.05, 0.035)))(c_ch),
            "cheek", np.zeros(3), box_around(c_ch, 0.25))

    mouth = np.array([0.0, 0.41, 0.5])
    parts["mouth"] = ((lambda p: ellipsoid(p, mouth, (0.05, 0.03, 0.03))),
                      "eye", np.zeros(3), box_around(mouth, 0.2))

    # Eye glints as their own white parts, so they show in the GLB
    for s, tag in ((-1, "L"), (1, "R")):
        g = np.array([s * 0.19 + 0.025, 0.56, 0.5])
        parts[f"glint_{tag}"] = ((lambda c: lambda p: ellipsoid(p, c, (0.022, 0.022, 0.02)))(g),
                                 "white", np.zeros(3), box_around(g, 0.12))

    if patch:
        pc = np.array([-0.27, 0.86, 0.12])
        parts["patch"] = ((lambda p: ellipsoid(p, pc, (0.2, 0.16, 0.13), rot_z=0.45)),
                          "calico", np.zeros(3), box_around(pc, 0.3))
    return parts


def box_around(c, half):
    c = np.array(c, float)
    return [(c[i] - half, c[i] + half) for i in range(3)]


def mesh_from_sdf(fn, bounds, target_faces):
    xs = np.arange(bounds[0][0], bounds[0][1], RES)
    ys = np.arange(bounds[1][0], bounds[1][1], RES)
    zs = np.arange(bounds[2][0], bounds[2][1], RES)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    vol = fn(np.stack([X, Y, Z], axis=-1))
    if vol.min() > 0 or vol.max() < 0:
        return None
    verts, faces, _, _ = measure.marching_cubes(vol, level=0.0, spacing=(RES, RES, RES))
    verts += np.array([bounds[0][0], bounds[1][0], bounds[2][0]])
    m = trimesh.Trimesh(verts, faces, process=True)
    trimesh.smoothing.filter_taubin(m, iterations=15)
    m.fix_normals()
    if len(m.faces) > target_faces:
        m = m.simplify_quadric_decimation(face_count=target_faces)
    return m


def build_character(name, ear_len, patch=False, width=1.0, height=1.0):
    parts = build_parts(ear_len, patch, width, height)
    scene = trimesh.Scene()
    for pname, (fn, colour, pivot, bounds) in parts.items():
        target = 22000 if pname == "body" else 2500
        m = mesh_from_sdf(fn, bounds, target)
        if m is None:
            print(f"  skip empty {pname}")
            continue
        m.apply_translation(-pivot)  # so the joint sits at the origin
        m.visual.face_colors = np.tile(np.array(PALETTE[colour], dtype=np.uint8), (len(m.faces), 1))
        scene.add_geometry(m, node_name=pname, geom_name=pname,
                           transform=trimesh.transformations.translation_matrix(pivot))
        print(f"  {pname}: {len(m.faces)} faces, watertight={m.is_watertight}")
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, f"{name}.glb")
    scene.export(path)
    print(f"wrote {path} ({os.path.getsize(path)//1024} KB)")


if __name__ == "__main__":
    # Distinct silhouettes: Mochi round and short-eared, Calico medium with a patch,
    # Bunny tall and narrow with long ears.
    print("mochi"); build_character("mochi", ear_len=0.7, width=1.15, height=0.95)
    print("calico"); build_character("calico", ear_len=1.0, patch=True, width=1.0, height=1.0)
    print("bunny"); build_character("bunny", ear_len=1.7, width=0.85, height=1.12)

import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Vector, Euler

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

MODEL_DIR = r"C:\Users\legen\.gemini\antigravity\scratch\bunny-cart-jam\public\assets\models"
OUT_GLB = os.path.join(MODEL_DIR, "rabbits_9breeds.glb")
OUT_ATLAS_PNG = os.path.join(MODEL_DIR, "rabbits_9breeds_atlas.png")
OUT_QA_PNG = r"C:\Users\legen\.gemini\antigravity\brain\9478f259-e248-4205-9787-7b927b831396\scratch\qa_9species_plush_soulful.png"

os.makedirs(MODEL_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_QA_PNG), exist_ok=True)

def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hex_lin(h):
    h = h.lstrip('#')
    return (
        srgb_to_lin(int(h[0:2], 16) / 255.0),
        srgb_to_lin(int(h[2:4], 16) / 255.0),
        srgb_to_lin(int(h[4:6], 16) / 255.0),
        1.0,
    )

# ==============================================================================
# 9 SEAMLESS VOXEL-REMESHED PLUSH RABBIT SPECIES (Zero Warp + Painterly Soul!)
# ==============================================================================
SPECIES = [
    {
        "id": "holland_lop",
        "label": "Holland Lop",
        "ear_mode": "lop",
        "expr": "happy",
        "default_hex": "#E2645A",
        "alt_hex": "#74CF9F",
    },
    {
        "id": "lionhead",
        "label": "Lionhead",
        "ear_mode": "lion_upright",
        "expr": "proud_sweet",
        "default_hex": "#F7C648",
        "alt_hex": "#E2645A",
    },
    {
        "id": "angora",
        "label": "English Angora",
        "ear_mode": "angora_plush",
        "expr": "gentle",
        "default_hex": "#B795E6",
        "alt_hex": "#5DA8E0",
    },
    {
        "id": "lion_lop",
        "label": "Mini Lion-Lop",
        "ear_mode": "lop",
        "expr": "happy",
        "default_hex": "#F49640",
        "alt_hex": "#B795E6",
    },
    {
        "id": "fuzzy_lop",
        "label": "Cashmere Fuzzy Lop",
        "ear_mode": "fuzzy_lop",
        "expr": "gentle",
        "default_hex": "#EC7495",
        "alt_hex": "#F7C648",
    },
    {
        "id": "half_lop",
        "label": "Helicopter Half-Lop",
        "ear_mode": "half_lop",
        "expr": "curious",
        "default_hex": "#74CF9F",
        "alt_hex": "#F49640",
    },
    {
        "id": "dutch",
        "label": "Dutch Belted",
        "ear_mode": "upright",
        "expr": "happy",
        "default_hex": "#5DA8E0",
        "alt_hex": "#E2645A",
    },
    {
        "id": "netherland_dwarf",
        "label": "Netherland Dwarf",
        "ear_mode": "dwarf_tiny",
        "expr": "curious",
        "default_hex": "#74CF9F",
        "alt_hex": "#B795E6",
    },
    {
        "id": "papillon_spot",
        "label": "Papillon / English Spot",
        "ear_mode": "perky_hat",
        "expr": "proud_sweet",
        "default_hex": "#F49640",
        "alt_hex": "#5DA8E0",
    },
]

def select_only(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob

def make_ellipsoid(name, rx, ry, rz, loc=(0, 0, 0), rot=(0, 0, 0), cuts=5):
    if hasattr(bpy.ops.mesh, "primitive_quad_sphere_add"):
        bpy.ops.mesh.primitive_quad_sphere_add(radius=1.0, segments=cuts, location=(0, 0, 0))
        ob = bpy.context.active_object
        ob.name = name
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=1.0, location=(0, 0, 0))
        ob = bpy.context.active_object
        ob.name = name
    ob.scale = (rx, ry, rz)
    ob.rotation_euler = Euler(rot, 'XYZ')
    ob.location = Vector(loc)
    select_only(ob)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth()
    return ob

def join_and_voxel_plush_sculpt(objs, name, voxel_size=0.0075, smooth_iters=12, decimate_ratio=0.26, mat=None, flatten_floor=False):
    """
    ZBrush DynaMesh + Polish equivalent inside Blender 5.3:
    Joins clean primitive forms -> Voxel Remeshes into ONE seamless watertight clay volume ->
    Applies multi-pass Laplacian/Simple smoothing to melt all hard intersection creases ->
    Decimates cleanly into smooth game-ready topology with ZERO lumps or warping!
    """
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name

    rem = ob.modifiers.new("PlushRemesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = voxel_size
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    if smooth_iters > 0:
        sm = ob.modifiers.new("PlushSmooth", 'SMOOTH')
        sm.factor = 0.65
        sm.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier=sm.name)

    if flatten_floor:
        for v in ob.data.vertices:
            if v.co.z < 0.008:
                v.co.z = 0.0

    if decimate_ratio < 0.99:
        dec = ob.modifiers.new("PlushDecimate", 'DECIMATE')
        dec.ratio = decimate_ratio
        bpy.ops.object.modifier_apply(modifier=dec.name)

    bpy.ops.object.shade_smooth()
    if mat is not None:
        ob.data.materials.clear()
        ob.data.materials.append(mat)
    return ob

def make_id_mat(name, hex_c):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs["Base Color"].default_value = hex_lin(hex_c)
    return m

# Clean Material Channels:
# - ID_CoatHead:  1.00 coat fur on Head (receives analytical 2D-on-3D Painterly Face Illustration!)
# - ID_CoatBody:  1.00 coat fur on Seamless Plush Body
# - ID_CoatEar:   1.00 coat fur on Ears (receives soft inner-ear pink hollow!)
# - ID_CoatMane:  0.86 coat fur on Sculpted Cloud Mane (warm sunlit golden/pastel shade of coat!)
# - ID_CoatDeep:  1.00 deep accent (bowtie / neckerchief / hair-bow)
MATS = {
    "head":        make_id_mat("ID_CoatHead",   "#FCFAF7"),
    "body":        make_id_mat("ID_CoatBody",   "#FCFAF7"),
    "ear":         make_id_mat("ID_CoatEar",    "#FCFAF7"),
    "mane":        make_id_mat("ID_CoatMane",   "#FFFDF9"),
    "deep":        make_id_mat("ID_CoatDeep",   "#9A948E"),
    "white_fixed": make_id_mat("ID_FixedWhite", "#FFFFFF"),
    "cream_fixed": make_id_mat("ID_FixedCream", "#FFF9EE"),
    "berry":       make_id_mat("ID_FixedBerry", "#E63344"),
    "leaf":        make_id_mat("ID_FixedLeaf",  "#4DB544"),
    "gold":        make_id_mat("ID_FixedGold",  "#FFD447"),
    "straw":       make_id_mat("ID_FixedStraw", "#E8C382"),
    "hat_band":    make_id_mat("ID_FixedBand",  "#6E4119"),
}

def build_harmonious_plush_head(sp):
    """
    Pure, Non-Warped `step_222_media_0.png` Storybook Rabbit Head:
    - Smooth pear-mochi cranium + soft plump lower cheeks + gentle sweet rounded muzzle!
    - For `angora` / `lionhead` / `fuzzy_lop`, soft downward-curved cheek fluff teardrops are Voxel-Remeshed
      and smoothed into ONE seamless porcelain-soft head volume (0% dents, 0% seams!).
    """
    sid = sp["id"]
    is_dwarf = sid == "netherland_dwarf"
    parts = []

    # 1. Clean upper cranium + plump cheek base + subtle rounded muzzle cushion
    cranium = make_ellipsoid("Cranium", 0.205, 0.205 if not is_dwarf else 0.212, 0.178 if not is_dwarf else 0.172, loc=(0.025, 0.0, 0.482), cuts=6)
    cheeks  = make_ellipsoid("CheekBase", 0.195, 0.232, 0.125, loc=(0.038, 0.0, 0.438), cuts=6)
    snout   = make_ellipsoid("SnoutPad", 0.105, 0.118, 0.082, loc=(0.158, 0.0, 0.436), rot=(0.0, 0.10, 0.0), cuts=5)
    parts.extend([cranium, cheeks, snout])

    # 2. Breed-specific soft bell-shaped fluffy jowls (hugged close & low so they NEVER look like sideways lumps!)
    if sid in ("angora", "lionhead", "lion_lop", "fuzzy_lop"):
        extra_y = 0.022 if sid == "angora" else (0.016 if sid in ("lionhead", "lion_lop") else 0.012)
        for side in (-1.0, 1.0):
            c1 = make_ellipsoid(
                f"FluffCheekA_{side}", 0.115, 0.072, 0.072,
                loc=(0.032, side * (0.176 + extra_y * 0.6), 0.442),
                rot=(side * 0.48, 0.06, -side * 0.12), cuts=4
            )
            c2 = make_ellipsoid(
                f"FluffCheekB_{side}", 0.108, 0.070, 0.064,
                loc=(0.026, side * (0.184 + extra_y), 0.398),
                rot=(side * 0.58, 0.10, -side * 0.18), cuts=4
            )
            parts.extend([c1, c2])

    if sid == "angora":
        curl = make_ellipsoid("AngoraBrowCurl", 0.062, 0.074, 0.042, loc=(0.088, 0.0, 0.620), rot=(0.0, 0.25, 0.0), cuts=4)
        parts.append(curl)

    head = join_and_voxel_plush_sculpt(
        parts, f"Head_{sid}",
        voxel_size=0.0075,
        smooth_iters=18,
        decimate_ratio=0.14,
        mat=MATS["head"],
        flatten_floor=False
    )
    return head

def build_seamless_seated_body(sp):
    """
    Unified Voxel-Remeshed Four-Legged Seated Rabbit Body (matching `step_222_media_0.png`!):
    - Cobby arched back + chest + 2 neat front forelegs + 2 folded hind thighs + paws
    - Fused & smoothed into ONE seamless plush sculpture (ZERO disconnected sausage joints!).
    """
    sid = sp["id"]
    plump = 1.06 if sid in ("angora", "fuzzy_lop") else 1.0
    parts = []

    # Rump, arched torso, and chest/neck bridge
    rump  = make_ellipsoid("Rump",  0.195 * plump, 0.195 * plump, 0.155, loc=(-0.048, 0.0, 0.152), rot=(0.0, -0.18, 0.0), cuts=5)
    chest = make_ellipsoid("Chest", 0.168 * plump, 0.172 * plump, 0.168, loc=( 0.022, 0.0, 0.258), rot=(0.0,  0.16, 0.0), cuts=5)
    neck  = make_ellipsoid("Neck",  0.142,         0.148,         0.095, loc=( 0.032, 0.0, 0.365), cuts=4)
    parts.extend([rump, chest, neck])

    for side in (-1.0, 1.0):
        # Neat seated front forelegs standing clearly in front under chest (`step_222_media_0.png`!)
        upper_f = make_ellipsoid(f"ForeUp_{side}",  0.056, 0.052, 0.115, loc=(0.118, side * 0.068, 0.205), rot=(0.0, -0.18, 0.0), cuts=4)
        lower_f = make_ellipsoid(f"ForeLow_{side}", 0.048, 0.046, 0.095, loc=(0.142, side * 0.066, 0.088), rot=(0.0, -0.08, 0.0), cuts=4)
        fpaw    = make_ellipsoid(f"ForePaw_{side}", 0.062, 0.048, 0.034, loc=(0.162, side * 0.066, 0.024), cuts=4)

        # Folded rounded hind thighs + tucked hind paws
        thigh = make_ellipsoid(f"Thigh_{side}",   0.132 * plump, 0.082 * plump, 0.112, loc=(-0.062, side * 0.138, 0.112), rot=(0.0, 0.22, 0.0), cuts=5)
        hpaw  = make_ellipsoid(f"HindPaw_{side}", 0.092,         0.050,         0.034, loc=( 0.038, side * 0.142, 0.024), cuts=4)
        parts.extend([upper_f, lower_f, fpaw, thigh, hpaw])

    body = join_and_voxel_plush_sculpt(
        parts, f"Body_{sid}",
        voxel_size=0.0080,
        smooth_iters=16,
        decimate_ratio=0.15,
        mat=MATS["body"],
        flatten_floor=True
    )

    # Soft upturned cotton tail tucked into rump
    tail_r = 0.082 if sid in ("angora", "lionhead", "fuzzy_lop") else 0.068
    tail = make_ellipsoid(f"Tail_{sid}", tail_r * 1.05, tail_r * 0.92, tail_r * 1.12, loc=(-0.218, 0.0, 0.115), rot=(0.0, -0.45, 0.0), cuts=4)
    tail.data.materials.append(MATS["cream_fixed"])

    return [body, tail]

def build_cloud_sculpted_lion_mane():
    """
    ZBrush-Style Voxel-Remeshed Cloud Lion Mane (matching Yellow Lionhead #3 in `step_222_media_0.png`!):
    - Built from 2 staggered rings of overlapping, downward-draping plump teardrops hugging the neck & chest,
      fused via Voxel Remesh + Smooth into ONE lush, pillowy, organic cloud ruff (ZERO tube/pillow warp!).
    """
    tufts = []
    # Core soft neck cushion connecting seamlessly to body & head
    tufts.append(make_ellipsoid("ManeCore", 0.185, 0.195, 0.095, loc=(0.022, 0.0, 0.325), cuts=4))

    # Tier 1: 10 overlapping plump upper wool clouds tucked right under cheeks & jawline
    n1 = 10
    for k in range(n1):
        ang = (k / n1) * math.pi * 2.0
        ca, sa = math.cos(ang), math.sin(ang)
        front_bias = max(0.0, ca)
        rx = 0.025 + ca * (0.168 + 0.015 * front_bias)
        ry = sa * 0.182
        rz = 0.348 - 0.018 * front_bias
        t1 = make_ellipsoid(
            f"ManeT1_{k}", 0.078, 0.072, 0.068,
            loc=(rx, ry, rz),
            rot=(-sa * 0.35, ca * 0.35, ang),
            cuts=4
        )
        tufts.append(t1)

    # Tier 2: 9 staggered lower chest-ruff clouds sweeping into a soft V-bib over the chest (`step_222_media_0.png`!)
    n2 = 9
    for k in range(n2):
        ang = ((k + 0.5) / n2) * math.pi * 2.0
        ca, sa = math.cos(ang), math.sin(ang)
        front_v = max(0.0, ca)
        rx = 0.028 + ca * (0.175 + 0.022 * front_v)
        ry = sa * 0.188
        rz = 0.292 - 0.032 * (front_v ** 1.4)
        t2 = make_ellipsoid(
            f"ManeT2_{k}", 0.082, 0.076, 0.074,
            loc=(rx, ry, rz),
            rot=(-sa * 0.45, ca * 0.45, ang),
            cuts=4
        )
        tufts.append(t2)

    mane = join_and_voxel_plush_sculpt(
        tufts, "LionCloudMane",
        voxel_size=0.0075,
        smooth_iters=10,
        decimate_ratio=0.16,
        mat=MATS["mane"],
        flatten_floor=False
    )

    # Cute soft 2-puff crown wool tuft nestled right between the ears!
    c_parts = [
        make_ellipsoid("CrownA", 0.052, 0.048, 0.046, loc=(0.055,  0.000, 0.652), rot=(0.0, 0.25, 0.0), cuts=4),
        make_ellipsoid("CrownB", 0.042, 0.058, 0.038, loc=(0.042,  0.000, 0.640), cuts=4),
    ]
    crown = join_and_voxel_plush_sculpt(c_parts, "LionCrownTuft", voxel_size=0.0055, smooth_iters=8, decimate_ratio=0.35, mat=MATS["mane"])
    return [mane, crown]

def make_plush_lop_ear(side, wide_mult=1.0, length=0.325):
    """Smooth, harmonious plush spoon-shaped Holland-Lop ear hugging softly along the cheek!"""
    ear = make_ellipsoid(f"LopEar_{side}", 1.0, 1.0, 1.0, cuts=6)
    bm = bmesh.new()
    bm.from_mesh(ear.data)
    for v in bm.verts:
        ux, uy, uz = v.co.x, v.co.y, v.co.z
        t = max(0.0, min(1.0, (1.0 - uz) * 0.5))  # 0 = crown root, 1 = rounded bottom tip
        w_curve = (0.52 + 0.72 * math.sin(min(1.0, 0.10 + t * 0.84) * math.pi) ** 0.78) * wide_mult
        thick = 0.034 * (1.05 - 0.25 * t)

        ez = 0.598 + 0.014 * math.sin(min(1.0, t * 3.0) * math.pi) * (1.0 - t) - length * (t ** 1.08)
        ey = side * (0.118 + 0.115 * math.sin(min(1.0, t * 0.85) * math.pi * 0.62) + 0.015 * t) + uy * thick
        ex = 0.022 + 0.028 * math.sin(t * math.pi * 0.85) + ux * 0.078 * w_curve
        v.co = Vector((ex, ey, ez))
    bm.to_mesh(ear.data)
    bm.free()
    select_only(ear)
    sm = ear.modifiers.new("Sm", 'SMOOTH'); sm.factor = 0.5; sm.iterations = 4
    bpy.ops.object.modifier_apply(modifier=sm.name)
    bpy.ops.object.shade_smooth()
    ear.data.materials.append(MATS["ear"])
    return ear

def make_plush_upright_ear(side, length=0.265, width=0.068, tilt_out=0.18, y_root=0.088, z_root=0.618):
    """Clean, graceful petal-cupped upright rabbit ear with smooth hollowed inner concha!"""
    ear = make_ellipsoid(f"UpEar_{side}", 1.0, 1.0, 1.0, cuts=6)
    bm = bmesh.new()
    bm.from_mesh(ear.data)
    for v in bm.verts:
        ux, uy, uz = v.co.x, v.co.y, v.co.z
        t = max(0.0, min(1.0, (uz + 1.0) * 0.5))
        prof = math.sin(min(1.0, 0.14 + t * 0.82) * math.pi) ** 0.65
        ex = ux * (width * 0.42 * (0.62 + 0.42 * prof))
        ey = uy * (width * (0.55 + 0.55 * prof))
        ez = t * length
        # Smooth cupped rabbit concha on front face
        concha = math.sin(min(1.0, max(0.0, (t - 0.12) / 0.78)) * math.pi) * max(0.0, 1.0 - (uy * 0.90) ** 2)
        if ux > 0.0:
            ex -= 0.022 * concha
        ex -= 0.012 * (t ** 2.0)
        v.co = Vector((ex, ey, ez))
    bm.to_mesh(ear.data)
    bm.free()

    ear.rotation_euler = Euler((-side * tilt_out, 0.05, -side * 0.28), 'XYZ')
    ear.location = Vector((0.015, side * y_root, z_root))
    select_only(ear)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth()
    ear.data.materials.append(MATS["ear"])
    return ear

def build_ears_and_props(sp):
    sid = sp["id"]
    em = sp["ear_mode"]
    parts = []

    if em == "lop":
        for s in (-1.0, 1.0):
            parts.append(make_plush_lop_ear(s, wide_mult=1.0, length=0.325))
    elif em == "fuzzy_lop":
        for s in (-1.0, 1.0):
            parts.append(make_plush_lop_ear(s, wide_mult=1.16, length=0.335))
    elif em == "half_lop":
        parts.append(make_plush_upright_ear(-1.0, length=0.250, width=0.064, tilt_out=0.26, y_root=0.090, z_root=0.618))
        parts.append(make_plush_lop_ear(1.0, wide_mult=1.0, length=0.320))
    elif em == "lion_upright":
        for s in (-1.0, 1.0):
            parts.append(make_plush_upright_ear(s, length=0.205, width=0.064, tilt_out=0.20, y_root=0.086, z_root=0.620))
    elif em == "angora_plush":
        for s in (-1.0, 1.0):
            parts.append(make_plush_upright_ear(s, length=0.235, width=0.078, tilt_out=0.22, y_root=0.092, z_root=0.618))
    elif em == "upright":
        for s in (-1.0, 1.0):
            parts.append(make_plush_upright_ear(s, length=0.280, width=0.066, tilt_out=0.15, y_root=0.088, z_root=0.620))
    elif em == "dwarf_tiny":
        for s in (-1.0, 1.0):
            parts.append(make_plush_upright_ear(s, length=0.142, width=0.050, tilt_out=0.11, y_root=0.072, z_root=0.618))
    elif em == "perky_hat":
        for s in (-1.0, 1.0):
            parts.append(make_plush_upright_ear(s, length=0.265, width=0.064, tilt_out=0.30, y_root=0.102, z_root=0.612))

    # Storybook Breed Props (clean, smooth, harmoniously proportioned!)
    if sid == "holland_lop":
        berry = make_ellipsoid("Strawberry", 0.068, 0.068, 0.062, loc=(0.035, 0.0, 0.692), cuts=5)
        bm = bmesh.new(); bm.from_mesh(berry.data)
        for v in bm.verts:
            zn = max(0.0, min(1.0, (v.co.z - 0.630) / 0.124))
            taper = 1.12 * (1.0 - 0.52 * (zn ** 1.4))
            v.co.x = 0.035 + (v.co.x - 0.035) * taper
            v.co.y = v.co.y * taper
        bm.to_mesh(berry.data); bm.free()
        berry.data.materials.append(MATS["berry"])
        parts.append(berry)
        for k in range(5):
            ang = (k / 5.0) * math.pi * 2.0
            lf = make_ellipsoid(f"BLeaf_{k}", 0.036, 0.016, 0.007, loc=(0.035 + math.cos(ang) * 0.026, math.sin(ang) * 0.026, 0.748), rot=(0.0, 0.15, ang), cuts=3)
            lf.data.materials.append(MATS["leaf"])
            parts.append(lf)

    elif sid == "lionhead":
        parts.extend(build_cloud_sculpted_lion_mane())
        # Cute Daisy Flower tucked smoothly beside left ear (`step_222_media_0.png` #3!)
        d_pos = Vector((0.118, 0.142, 0.588))
        d_q = Vector((0.55, 0.65, 0.45)).normalized().to_track_quat('Z', 'X')
        core = make_ellipsoid("DaisyCore", 0.024, 0.024, 0.014, loc=d_pos + d_q @ Vector((0, 0, 0.006)), rot=d_q.to_euler(), cuts=4)
        core.data.materials.append(MATS["gold"])
        parts.append(core)
        for p in range(7):
            pa = (p / 7.0) * math.pi * 2.0
            pet_rot = (d_q @ Euler((0, 0, pa), 'XYZ').to_quaternion()).to_euler()
            pet = make_ellipsoid(f"Petal_{p}", 0.028, 0.015, 0.008, loc=d_pos + d_q @ Vector((math.cos(pa) * 0.034, math.sin(pa) * 0.034, 0.0)), rot=pet_rot, cuts=3)
            pet.data.materials.append(MATS["white_fixed"])
            parts.append(pet)

    elif sid == "angora":
        # Fluffy Voxel-Remeshed snowy chest wool cloud + cute silk bowtie (`step_222_media_0.png` #5!)
        bib_tufts = [
            make_ellipsoid("BibC", 0.046, 0.072, 0.068, loc=(0.155,  0.000, 0.285), cuts=4),
            make_ellipsoid("BibL", 0.042, 0.056, 0.056, loc=(0.148, -0.052, 0.295), cuts=4),
            make_ellipsoid("BibR", 0.042, 0.056, 0.056, loc=(0.148,  0.052, 0.295), cuts=4),
        ]
        bib = join_and_voxel_plush_sculpt(bib_tufts, "AngoraChestWool", voxel_size=0.0055, smooth_iters=8, decimate_ratio=0.32, mat=MATS["cream_fixed"])
        parts.append(bib)

        knot = make_ellipsoid("BowKnot", 0.024, 0.026, 0.024, loc=(0.192, 0.0, 0.335), cuts=4)
        knot.data.materials.append(MATS["deep"])
        parts.append(knot)
        for s in (-1.0, 1.0):
            wing = make_ellipsoid(f"BowWing_{s}", 0.022, 0.052, 0.038, loc=(0.186, s * 0.048, 0.335), rot=(0, 0, s * 0.14), cuts=4)
            wing.data.materials.append(MATS["deep"])
            parts.append(wing)

    elif sid == "lion_lop":
        parts.extend(build_cloud_sculpted_lion_mane())
        bell = make_ellipsoid("GoldBell", 0.030, 0.030, 0.030, loc=(0.242, 0.0, 0.278), cuts=4)
        bell.data.materials.append(MATS["gold"])
        parts.append(bell)

    elif sid == "fuzzy_lop":
        # Dainty ribbon hair-bow clipped by left ear crown
        b_pos = Vector((0.108, 0.138, 0.592))
        b_q = Vector((0.50, 0.65, 0.50)).normalized().to_track_quat('Z', 'X')
        bk = make_ellipsoid("HBowK", 0.020, 0.020, 0.016, loc=b_pos, rot=b_q.to_euler(), cuts=3)
        bk.data.materials.append(MATS["deep"])
        parts.append(bk)
        for s in (-1.0, 1.0):
            wr = (b_q @ Euler((0, 0, s * 0.16), 'XYZ').to_quaternion()).to_euler()
            bw = make_ellipsoid(f"HBowW_{s}", 0.042, 0.028, 0.016, loc=b_pos + b_q @ Vector((s * 0.036, 0.0, 0.0)), rot=wr, cuts=3)
            bw.data.materials.append(MATS["deep"])
            parts.append(bw)

    elif sid in ("half_lop", "netherland_dwarf"):
        # Fresh green twin-leaf sprout on crown (`step_222_media_0.png` #4!)
        stem = make_ellipsoid("Stem", 0.012, 0.012, 0.035, loc=(0.032, 0.0, 0.668), cuts=3)
        stem.data.materials.append(MATS["leaf"])
        parts.append(stem)
        for s in (-1.0, 1.0):
            lf = make_ellipsoid(f"Sprout_{s}", 0.028, 0.052, 0.012, loc=(0.032, s * 0.040, 0.696), rot=(-s * 0.26, 0.0, 0.0), cuts=4)
            lf.data.materials.append(MATS["leaf"])
            parts.append(lf)

    elif sid == "dutch":
        # Snug, form-fitting neckerchief bandana hugging the neck (`step_222_media_0.png` #2 — NOT a loose hula-hoop!)
        band_parts = [
            make_ellipsoid("NeckerchiefRing", 0.156, 0.162, 0.034, loc=(0.032, 0.0, 0.348), rot=(0.0, 0.14, 0.0), cuts=5),
            make_ellipsoid("NeckerchiefBib",  0.035, 0.088, 0.068, loc=(0.168, 0.0, 0.312), rot=(0.0, -0.35, 0.0), cuts=4),
        ]
        kerchief = join_and_voxel_plush_sculpt(band_parts, "DutchKerchief", voxel_size=0.0055, smooth_iters=6, decimate_ratio=0.35, mat=MATS["deep"])
        parts.append(kerchief)

    elif sid == "papillon_spot":
        # Cozy woven straw sun-hat (`step_222_media_0.png` #6!)
        hz = 0.608
        bpy.ops.mesh.primitive_torus_add(major_radius=0.215, minor_radius=0.068, major_segments=28, minor_segments=10, location=(0.018, 0.0, hz), rotation=(0.0, -0.16, 0.0))
        brim = bpy.context.active_object
        brim.scale = (1.05, 1.08, 0.18)
        select_only(brim); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); bpy.ops.object.shade_smooth()
        brim.data.materials.append(MATS["straw"])
        parts.append(brim)

        crown = make_ellipsoid("HatCrown", 0.162, 0.166, 0.098, loc=(0.006, 0.0, hz + 0.032), rot=(0.0, -0.16, 0.0), cuts=5)
        crown.data.materials.append(MATS["straw"])
        parts.append(crown)

        bpy.ops.mesh.primitive_torus_add(major_radius=0.160, minor_radius=0.015, major_segments=24, minor_segments=8, location=(0.010, 0.0, hz + 0.018), rotation=(0.0, -0.16, 0.0))
        rib = bpy.context.active_object; select_only(rib); bpy.ops.object.shade_smooth()
        rib.data.materials.append(MATS["hat_band"])
        parts.append(rib)

    return parts

# Build all 9 Species & Pack into 3x3 2048x2048 UV Grid!
built_models = []
for sp_idx, sp in enumerate(SPECIES):
    head = build_harmonious_plush_head(sp)
    body_list = build_seamless_seated_body(sp)
    prop_list = build_ears_and_props(sp)

    all_objs = [head] + body_list + prop_list
    bpy.ops.object.select_all(action='DESELECT')
    for o in all_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = head
    bpy.ops.object.join()

    joined = bpy.context.active_object
    joined.name = f"Species_{sp['id']}"
    joined.data.name = f"SpeciesMesh_{sp['id']}"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60.0), island_margin=0.012)
    bpy.ops.object.mode_set(mode='OBJECT')

    tile_col = sp_idx % 3
    tile_row = sp_idx // 3
    uv_layer = joined.data.uv_layers.active.data
    pad = 0.014
    for loop_uv in uv_layer:
        u = pad + loop_uv.uv.x * (1.0 - 2.0 * pad)
        v = pad + loop_uv.uv.y * (1.0 - 2.0 * pad)
        loop_uv.uv.x = (tile_col + u) / 3.0
        loop_uv.uv.y = (tile_row + v) / 3.0

    print(f"[BUILT PLUSH] {joined.name}: {len(joined.data.polygons)} tris/polys")
    built_models.append((sp, joined))

# ==============================================================================
# CYCLES 2048x2048 POSITION + NORMAL + RAYTRACED AO + ANALYTICAL PAINTERLY FACE!
# ==============================================================================
RES = 2048
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.render.bake.margin = 8
scene.render.bake.margin_type = 'EXTEND'

for idx, (_, ob) in enumerate(built_models):
    ob.location = Vector((idx * 4.5, 0.0, 0.0))
bpy.context.view_layer.update()

mat_orig_colors = {
    m.name: tuple(next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs["Base Color"].default_value)
    for _, ob in built_models for s in ob.material_slots if s.material for m in [s.material]
}

def bake_emit_pass(img_name, setup_mat_fn):
    img = bpy.data.images.new(img_name, width=RES, height=RES, alpha=False, float_buffer=True)
    img.colorspace_settings.is_data = True
    all_mats = {s.material for _, ob in built_models for s in ob.material_slots if s.material}
    for mat in all_mats:
        setup_mat_fn(mat, img)
    bpy.ops.object.select_all(action='DESELECT')
    for _, ob in built_models:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = built_models[0][1]
    bpy.ops.object.bake(type='EMIT')
    arr = np.empty(RES * RES * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return arr.reshape((RES, RES, 4))

def setup_color_emit(mat, img):
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = mat_orig_colors[mat.name]
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; nt.nodes.active = tex

def setup_role_emit(mat, img):
    # R: 1.0 = Head, 0.5 = Body, 0.0 = Other
    # G: 1.0 = Mane, 0.0 = Other
    # B: 0.5 = Ear,  1.0 = Deep Accent
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    r = 1.0 if mat.name == "ID_CoatHead" else (0.5 if mat.name == "ID_CoatBody" else 0.0)
    g = 1.0 if mat.name == "ID_CoatMane" else 0.0
    b = 0.5 if mat.name == "ID_CoatEar" else (1.0 if mat.name == "ID_CoatDeep" else 0.0)
    emit.inputs["Color"].default_value = (r, g, b, 1.0)
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; nt.nodes.active = tex

def setup_local_pos_emit(mat, img):
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    va = nt.nodes.new("ShaderNodeVectorMath"); va.operation = 'ADD'; va.inputs[1].default_value = (1.0, 1.0, 1.0)
    nt.links.new(tc.outputs["Object"], va.inputs[0])
    nt.links.new(va.outputs["Vector"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; nt.nodes.active = tex

def setup_local_norm_emit(mat, img):
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    vm = nt.nodes.new("ShaderNodeVectorMath"); vm.operation = 'MULTIPLY_ADD'
    vm.inputs[1].default_value = (0.5, 0.5, 0.5); vm.inputs[2].default_value = (0.5, 0.5, 0.5)
    nt.links.new(geom.outputs["Normal"], vm.inputs[0])
    nt.links.new(vm.outputs["Vector"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; nt.nodes.active = tex

base_col_buf = bake_emit_pass("B_Col", setup_color_emit)
role_buf     = bake_emit_pass("B_Role", setup_role_emit)
pos_buf      = bake_emit_pass("B_Pos", setup_local_pos_emit)
norm_buf     = bake_emit_pass("B_Nrm", setup_local_norm_emit)

scene.cycles.samples = 24
scene.world = bpy.data.worlds.new("AOWorld")
scene.world.light_settings.distance = 0.40
ao_img = bpy.data.images.new("B_AO", width=RES, height=RES, alpha=False, float_buffer=True)
ao_img.colorspace_settings.is_data = True
for mat in {s.material for _, ob in built_models for s in ob.material_slots if s.material}:
    nt = mat.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = ao_img; nt.nodes.active = tex

bpy.ops.object.select_all(action='DESELECT')
for _, ob in built_models:
    ob.select_set(True)
bpy.context.view_layer.objects.active = built_models[0][1]
bpy.ops.object.bake(type='AO')
ao_arr = np.empty(RES * RES * 4, dtype=np.float32)
ao_img.pixels.foreach_get(ao_arr)
bpy.data.images.remove(ao_img)
ao_val = ao_arr.reshape((RES, RES, 4))[..., 0]

def np_smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)

def mix_rgb(a, b, w):
    w3 = w[..., None] if w.ndim == 2 else w
    return a * (1.0 - w3) + b * w3

def mix_1d(a, b, w):
    return a * (1.0 - w) + b * w

final_rgb = np.copy(base_col_buf[..., :3])
final_mask = np.zeros((RES, RES), dtype=np.float32)

px_all = pos_buf[..., 0] - 1.0
py_all = pos_buf[..., 1] - 1.0
pz_all = pos_buf[..., 2] - 1.0
nx_all = norm_buf[..., 0] * 2.0 - 1.0
ny_all = norm_buf[..., 1] * 2.0 - 1.0

cream_c    = np.array(hex_lin("#FFF7E8")[:3], dtype=np.float32)
white_c    = np.array([1.0, 1.0, 1.0], dtype=np.float32)
pink_ear_c = np.array(hex_lin("#F59CB0")[:3], dtype=np.float32)
blush_c    = np.array(hex_lin("#F77E9A")[:3], dtype=np.float32)
nose_c     = np.array(hex_lin("#EA6E86")[:3], dtype=np.float32)
nose_hi_c  = np.array(hex_lin("#FFB8C8")[:3], dtype=np.float32)
line_c     = np.array(hex_lin("#4B281A")[:3], dtype=np.float32)
eye_dark_c = np.array(hex_lin("#1C0D07")[:3], dtype=np.float32)
eye_warm_c = np.array(hex_lin("#7E4220")[:3], dtype=np.float32)

for sp_idx, (sp, _) in enumerate(built_models):
    sid = sp["id"]
    ear_mode = sp["ear_mode"]
    expr = sp["expr"]
    tc = sp_idx % 3
    tr = sp_idx // 3
    x0, x1 = int(round(tc * RES / 3.0)), int(round((tc + 1) * RES / 3.0))
    y0, y1 = int(round(tr * RES / 3.0)), int(round((tr + 1) * RES / 3.0))
    sl_y, sl_x = slice(y0, y1), slice(x0, x1)

    px, py, pz = px_all[sl_y, sl_x], py_all[sl_y, sl_x], pz_all[sl_y, sl_x]
    nx, ny = nx_all[sl_y, sl_x], ny_all[sl_y, sl_x]

    rr = role_buf[sl_y, sl_x, 0]
    rg = role_buf[sl_y, sl_x, 1]
    rb = role_buf[sl_y, sl_x, 2]

    is_head = (rr > 0.75).astype(np.float32)
    is_body = ((rr > 0.25) & (rr <= 0.75)).astype(np.float32)
    is_ear  = ((rb > 0.25) & (rb < 0.75)).astype(np.float32)
    is_mane = (rg > 0.50).astype(np.float32)
    is_deep = (rb >= 0.75).astype(np.float32)
    is_fur_any = np.clip(is_head + is_body + is_ear, 0.0, 1.0)

    c_rgb = final_rgb[sl_y, sl_x]
    c_mask = np.clip(is_fur_any * 1.0 + is_mane * 0.85 + is_deep * 1.0, 0.0, 1.0)

    # Warm vertical painterly coat gradient
    coat_val = 0.89 + 0.11 * np_smoothstep(0.02, 0.64, pz)
    fur_rgb = np.stack([coat_val, coat_val * 0.995, coat_val * 0.99], axis=-1)

    # 1. Inner Pink Ear Hollows (strictly on `is_ear`)
    if ear_mode in ("lop", "fuzzy_lop"):
        in_ear = np_smoothstep(0.30, 0.38, pz) * (1.0 - np_smoothstep(0.55, 0.60, pz)) * np_smoothstep(0.08, 0.45, -ny * np.sign(py))
    elif ear_mode == "half_lop":
        in_up = (py < -0.02) * np_smoothstep(0.64, 0.68, pz) * (1.0 - np_smoothstep(0.82, 0.86, pz)) * np_smoothstep(0.20, 0.58, nx)
        in_dn = (py > 0.08) * np_smoothstep(0.30, 0.38, pz) * (1.0 - np_smoothstep(0.55, 0.60, pz)) * np_smoothstep(0.08, 0.45, -ny)
        in_ear = np.clip(in_up + in_dn, 0.0, 1.0)
    elif ear_mode == "dwarf_tiny":
        in_ear = np_smoothstep(0.63, 0.66, pz) * (1.0 - np_smoothstep(0.73, 0.76, pz)) * np_smoothstep(0.20, 0.58, nx)
    else:
        in_ear = np_smoothstep(0.63, 0.67, pz) * (1.0 - np_smoothstep(0.83, 0.88, pz)) * np_smoothstep(0.20, 0.58, nx)

    fur_rgb = mix_rgb(fur_rgb, pink_ear_c, in_ear * 0.80 * is_ear)
    c_mask  = mix_1d(c_mask, 0.18, in_ear * 0.80 * is_ear)

    # 2. Breed Coat Markings (`step_222_media_0.png`!)
    if sid == "dutch":
        # Crisp Snow-White Dutch Inverted-V Blaze on Head + White Front Chest/Forelegs Saddle on Body!
        allowed_w = np.clip(0.016 + (0.63 - pz) * 0.36, 0.012, 0.145)
        blaze = (1.0 - np_smoothstep(allowed_w - 0.010, allowed_w + 0.010, np.abs(py))) * np_smoothstep(0.08, 0.14, px) * is_head
        saddle = np_smoothstep(0.005, 0.050, px) * is_body
        hind_toes = np_smoothstep(0.075, 0.105, px) * (1.0 - np_smoothstep(0.028, 0.052, pz)) * is_body
        dutch_w = np.clip(np.maximum(np.maximum(blaze, saddle), hind_toes), 0.0, 1.0)
        fur_rgb = mix_rgb(fur_rgb, white_c, dutch_w)
        c_mask  = mix_1d(c_mask, 0.0, dutch_w)
    else:
        # Soft creamy oval chest/belly (`step_222_media_0.png`!)
        belly = (
            np_smoothstep(0.08, 0.14, px)
            * (1.0 - np_smoothstep(0.078, 0.125, np.abs(py)))
            * np_smoothstep(0.05, 0.11, pz)
            * (1.0 - np_smoothstep(0.27, 0.33, pz))
            * is_body
        )
        fur_rgb = mix_rgb(fur_rgb, cream_c, belly * 0.88)
        c_mask  = mix_1d(c_mask, 0.16, belly * 0.88)

        # Gentle creamy muzzle cushion around mouth/nose (`step_222_media_0.png`!)
        muz_d = np.sqrt(((py) / 0.072) ** 2 + ((pz - 0.432) / 0.046) ** 2)
        muz_w = (1.0 - np_smoothstep(0.65, 1.05, muz_d)) * np_smoothstep(0.14, 0.20, px) * is_head
        muz_str = 0.88 if sid == "angora" else 0.56
        fur_rgb = mix_rgb(fur_rgb, cream_c, muz_w * muz_str)
        c_mask  = mix_1d(c_mask, 0.18 if sid == "angora" else 0.40, muz_w * muz_str)

    # Papillon / Orange Spotted Markings (`step_222_media_0.png` #6: warm eye patch + cheek dots + hip spots!)
    if sid == "papillon_spot":
        spot_m = np.zeros_like(px)
        # Cute asymmetric eye patch on left eye (`py > 0`, just like Orange Spotted #6 in `step_222_media_0.png`!)
        de_l = np.sqrt(((py - 0.112) / 0.052) ** 2 + ((pz - 0.472) / 0.058) ** 2)
        spot_m = np.maximum(spot_m, (1.0 - np_smoothstep(0.78, 1.02, de_l)) * is_head * np_smoothstep(0.08, 0.14, px))
        # Cheek freckles & hip polka-dots
        for sx, sy, sz, sr in [
            (0.12, 0.175, 0.430, 0.020),
            (0.09, 0.192, 0.455, 0.015),
            (-0.04, 0.165, 0.195, 0.038),
            (-0.11, 0.148, 0.135, 0.032),
            (-0.13, 0.110, 0.245, 0.028),
        ]:
            dd = np.sqrt((px - sx) ** 2 + (np.abs(py) - sy) ** 2 + (pz - sz) ** 2)
            spot_m = np.maximum(spot_m, (1.0 - np_smoothstep(sr * 0.75, sr * 1.02, dd)) * np.clip(is_head + is_body, 0.0, 1.0))
        ear_spot = np_smoothstep(0.79, 0.85, pz) * is_ear
        spot_tot = np.clip(spot_m + ear_spot * 0.85, 0.0, 1.0)
        warm_spot_c = np.array(hex_lin("#8A3E14")[:3], dtype=np.float32)
        fur_rgb = mix_rgb(fur_rgb, warm_spot_c, spot_tot * 0.65)
        c_mask  = mix_1d(c_mask, 0.62, spot_tot * 0.65)

    # ==========================================================================
    # 3. SOULFUL 2D-ON-3D PAINTERLY STORYBOOK FACE (`Animal Crossing` / `step_222_media_0.png`!)
    #    Zero 3D pipe-mouths, Zero bulging marble eyes -> Pure Hand-Painted Soul!
    # ==========================================================================
    front_face = np_smoothstep(0.06, 0.13, px) * is_head

    # Soft Airbrushed Rosy Cheek Blush
    for sgn in (-1.0, 1.0):
        db = np.sqrt(((py - sgn * 0.148) / 0.046) ** 2 + ((pz - 0.436) / 0.030) ** 2)
        bw = (1.0 - np_smoothstep(0.35, 1.0, db)) * front_face
        fur_rgb = mix_rgb(fur_rgb, blush_c, bw * 0.46)
        c_mask  = mix_1d(c_mask, 0.28, bw * 0.46)

    c_rgb = mix_rgb(c_rgb, fur_rgb, is_fur_any)

    # Bake Warm Cycles AO BEFORE painting crisp glossy eyes & catchlights so eyes sparkle!
    eff_ao = np.clip(ao_val[sl_y, sl_x] ** 0.85, 0.0, 1.0)
    warm_shadow = c_rgb * np.array([0.70, 0.58, 0.54], dtype=np.float32)
    c_rgb = mix_rgb(warm_shadow, c_rgb, 0.26 + 0.74 * eff_ao)

    # Straw hat weave on Papillon
    if sid == "papillon_spot":
        is_straw = (1.0 - is_fur_any) * np_smoothstep(0.58, 0.60, pz) * (np.linalg.norm(base_col_buf[sl_y, sl_x, :3] - np.array(hex_lin("#E8C382")[:3]), axis=-1) < 0.15)
        rad_hat = np.sqrt((px - 0.018) ** 2 + py ** 2)
        weave = 0.92 + 0.08 * np.sin(rad_hat * 165.0)
        c_rgb = mix_rgb(c_rgb, c_rgb * weave[..., None], is_straw)

    # --- PAINTERLY SOULFUL EYES (Sub-pixel Anti-Aliased SDF!) ---
    eye_mask_total = np.zeros_like(px)
    for sgn in (-1.0, 1.0):
        ey_c = sgn * 0.108
        ez_c = 0.468
        # Gentle 6-degree expressive inward tilt!
        ang_e = -sgn * 0.11
        ca_e, sa_e = math.cos(ang_e), math.sin(ang_e)
        dy = py - ey_c
        dz = pz - ez_c
        ry_e = dy * ca_e - dz * sa_e
        rz_e = dy * sa_e + dz * ca_e

        # Soft upper eyelash arch (`viền mi trên dày ấm tạo ánh nhìn hiền dịu!`)
        lash_d = np.sqrt((ry_e / 0.036) ** 2 + ((rz_e - 0.005) / 0.044) ** 2)
        lash_w = (1.0 - np_smoothstep(0.92, 1.04, lash_d)) * np_smoothstep(0.004, 0.018, rz_e) * front_face
        c_rgb  = mix_rgb(c_rgb, line_c, lash_w * 0.92)
        c_mask = mix_1d(c_mask, 0.0, lash_w * 0.92)

        # Oval Iris (`width = 0.031, height = 0.040`)
        iris_d = np.sqrt((ry_e / 0.0315) ** 2 + (rz_e / 0.0405) ** 2)
        iris_w = (1.0 - np_smoothstep(0.91, 1.01, iris_d)) * front_face

        # Warm Honey-Cinnamon Lower Iris Crescent Gradient (`có chiều sâu long lanh!`)
        lower_glow = np_smoothstep(0.005, -0.032, rz_e) * (1.0 - np_smoothstep(0.62, 0.92, iris_d))
        iris_col = mix_rgb(np.broadcast_to(eye_dark_c, c_rgb.shape), np.broadcast_to(eye_warm_c, c_rgb.shape), lower_glow * 0.82)

        # Primary Sunlit Cream-White Catchlight (upper-front quadrant!)
        hi1_d = np.sqrt(((py - (ey_c - sgn * 0.009)) / 0.0110) ** 2 + ((pz - (ez_c + 0.014)) / 0.0125) ** 2)
        hi1_w = (1.0 - np_smoothstep(0.78, 1.02, hi1_d)) * iris_w

        # Secondary Tiny Lower Sparkle
        hi2_d = np.sqrt(((py - (ey_c + sgn * 0.009)) / 0.0052) ** 2 + ((pz - (ez_c - 0.015)) / 0.0058) ** 2)
        hi2_w = (1.0 - np_smoothstep(0.72, 1.02, hi2_d)) * iris_w

        eye_comp = mix_rgb(iris_col, np.broadcast_to(white_c, c_rgb.shape), np.clip(hi1_w + hi2_w * 0.90, 0.0, 1.0))
        c_rgb  = mix_rgb(c_rgb, eye_comp, iris_w)
        # Note: keep c_mask = 0.02 on eyes so `coatMask < 0.05` identifies eye pixels in Three.js for live blinking!
        c_mask = mix_1d(c_mask, 0.0, iris_w)
        eye_mask_total = np.maximum(eye_mask_total, iris_w)

    # --- PAINTERLY ROUNDED-HEART PINK NOSE (at `z = 0.449`, golden kawaii ratio right between lower eyes!) ---
    ny_n = py / 0.0185
    nz_n = (pz - 0.449) / 0.0130
    # Rounded inverted triangle (wider at top `nz_n > 0`, softly pointed at bottom `nz_n < 0`)
    tri_w = np.clip(1.0 + nz_n * 0.38, 0.45, 1.28)
    nose_d = np.sqrt((ny_n / tri_w) ** 2 + (nz_n) ** 2)
    nose_w = (1.0 - np_smoothstep(0.82, 1.04, nose_d)) * front_face
    nose_hi = (1.0 - np_smoothstep(0.0, 0.65, np.sqrt((py / 0.009) ** 2 + ((pz - 0.453) / 0.005) ** 2))) * nose_w
    nose_shaded = mix_rgb(np.broadcast_to(nose_c, c_rgb.shape), np.broadcast_to(nose_hi_c, c_rgb.shape), nose_hi * 0.65)
    c_rgb  = mix_rgb(c_rgb, nose_shaded, nose_w)
    c_mask = mix_1d(c_mask, 0.0, nose_w)

    # --- TAPERED CALLIGRAPHIC ':3' / 'ω' BRUSH-STROKE SMILE (Zero 3D black tubes!) ---
    # Short vertical philtrum from nose (`z = 0.441 -> 0.432`) + twin gentle smile arcs (`y = 0 -> ±0.032`)
    phil_d = np.sqrt((py / 0.0032) ** 2 + (np.maximum(0.0, np.abs(pz - 0.436) - 0.005) / 0.0032) ** 2)
    phil_w = (1.0 - np_smoothstep(0.65, 1.15, phil_d)) * front_face * (1.0 - nose_w)

    # Smile curve height varies subtly by `expr` for individual personality!
    smile_lift = 0.011 if expr == "happy" else (0.008 if expr == "proud_sweet" else 0.0095)
    abs_y = np.abs(py)
    t_m = np.clip(abs_y / 0.032, 0.0, 1.0)
    target_z = 0.432 - math.sin(0.5 * math.pi) * 0.0 + (-0.008 * np.sin(t_m * math.pi) + smile_lift * (t_m ** 1.8))
    # Tapered brush thickness: 3.4mm near center -> 1.4mm at outer corner!
    stroke_r = (0.0034 * (1.0 - 0.55 * t_m))
    mouth_dist = np.abs(pz - target_z) / np.maximum(1e-4, stroke_r)
    in_span = 1.0 - np_smoothstep(0.029, 0.034, abs_y)
    mouth_w = (1.0 - np_smoothstep(0.65, 1.20, mouth_dist)) * in_span * front_face * (1.0 - nose_w)

    line_tot = np.clip(np.maximum(phil_w, mouth_w), 0.0, 1.0)
    c_rgb  = mix_rgb(c_rgb, line_c, line_tot * 0.88)
    c_mask = mix_1d(c_mask, 0.0, line_tot * 0.88)

    final_rgb[sl_y, sl_x]  = c_rgb
    final_mask[sl_y, sl_x] = c_mask

atlas_img = bpy.data.images.new("T_Rabbits_9Plush_RGBA", width=RES, height=RES, alpha=True, float_buffer=False)
atlas_img.colorspace_settings.name = 'sRGB'
lin_clamped = np.clip(final_rgb, 0.0, 1.0)
srgb_rgb = np.where(
    lin_clamped <= 0.0031308,
    lin_clamped * 12.92,
    1.055 * (np.maximum(lin_clamped, 1e-7) ** (1.0 / 2.4)) - 0.055
)
rgba_out = np.zeros((RES, RES, 4), dtype=np.float32)
rgba_out[..., :3] = np.clip(srgb_rgb, 0.0, 1.0)
rgba_out[..., 3]  = np.clip(final_mask, 0.0, 1.0)
atlas_img.pixels.foreach_set(rgba_out.ravel())
atlas_img.filepath_raw = OUT_ATLAS_PNG
atlas_img.file_format = 'PNG'
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
atlas_img.save_render(OUT_ATLAS_PNG)
print("Saved Plush Soulful 9-Species RGBA Atlas ->", OUT_ATLAS_PNG)

export_mat = bpy.data.materials.new(name="CozyRabbit9SpeciesMat")
export_mat.use_nodes = True
for _, ob in built_models:
    ob.location = Vector((0.0, 0.0, 0.0))
    ob.data.materials.clear()
    ob.data.materials.append(export_mat)

bpy.ops.object.select_all(action='DESELECT')
for _, ob in built_models:
    ob.select_set(True)

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format='GLB',
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials='PLACEHOLDER'
)
print("Exported Plush Soulful 9-Species GLB ->", OUT_GLB)

# ==============================================================================
# QA RENDER WITH MATTE VELVET-PLUSH SHADING + WARM STORYBOOK INK OUTLINE!
# ==============================================================================
scene.render.engine = 'BLENDER_EEVEE'
scene.view_settings.view_transform = 'Standard'

world = bpy.data.worlds.new("QAWorld")
scene.world = world
bg = world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = hex_lin("#FAF5EB")
bg.inputs[1].default_value = 1.08

sun1 = bpy.data.lights.new("SunKey", type='SUN'); sun1.energy = 2.15
sun1_ob = bpy.data.objects.new("SunKey", sun1); scene.collection.objects.link(sun1_ob)
sun1_ob.rotation_euler = Euler((0.62, -0.68, 0.38), 'XYZ')

sun2 = bpy.data.lights.new("SunFill", type='SUN'); sun2.energy = 1.25
sun2_ob = bpy.data.objects.new("SunFill", sun2); scene.collection.objects.link(sun2_ob)
sun2_ob.rotation_euler = Euler((-0.38, -0.78, -2.1), 'XYZ')

loaded_atlas = bpy.data.images.load(OUT_ATLAS_PNG, check_existing=False)

outline_mat = bpy.data.materials.new(name="WarmInkOutline")
outline_mat.use_nodes = True
outline_mat.use_backface_culling = True
ont = outline_mat.node_tree; ont.nodes.clear()
o_out = ont.nodes.new("ShaderNodeOutputMaterial")
o_em = ont.nodes.new("ShaderNodeEmission")
o_em.inputs["Color"].default_value = hex_lin("#4B2E1E")
ont.links.new(o_em.outputs["Emission"], o_out.inputs["Surface"])

def make_tinted_plush_mat(name, coat_hex):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88  # Matte velvet plush, NEVER shiny plastic!
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.14

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = loaded_atlas

    mul = nt.nodes.new("ShaderNodeVectorMath")
    mul.operation = 'MULTIPLY'
    c_lin = hex_lin(coat_hex)
    mul.inputs[1].default_value = (c_lin[0], c_lin[1], c_lin[2])
    nt.links.new(tex.outputs["Color"], mul.inputs[0])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    nt.links.new(tex.outputs["Alpha"], mix.inputs["Factor"])
    nt.links.new(tex.outputs["Color"], mix.inputs["A"])
    nt.links.new(mul.outputs["Vector"], mix.inputs["B"])

    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m

cam_d = bpy.data.cameras.new("TurnCam"); cam_d.type = 'ORTHO'; cam_d.ortho_scale = 5.05
cam_o = bpy.data.objects.new("TurnCam", cam_d); scene.collection.objects.link(cam_o); scene.camera = cam_o
cam_o.location = Vector((6.0, 0.0, 1.35))
cam_o.rotation_euler = (Vector((0.0, 0.0, 0.39)) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()

row_w, row_h = 1680, 420
scene.render.resolution_x = row_w
scene.render.resolution_y = row_h

row_specs = [
    [(0, "default_hex", -0.45), (1, "default_hex", -0.45), (2, "default_hex", -0.45), (3, "default_hex", -0.45), (4, "default_hex", -0.45)],
    [(5, "default_hex", -0.45), (6, "default_hex", -0.45), (7, "default_hex", -0.45), (8, "default_hex", -0.45), (1, "default_hex",  0.00)],
    [(1, "default_hex", -0.95), (2, "default_hex",  0.00), (2, "alt_hex",     -0.45), (1, "alt_hex",     -0.45), (0, "alt_hex",     -0.45)],
]

row_arrays = []
for r_idx, items in enumerate(row_specs):
    for _, ob in built_models:
        ob.hide_render = True
    temp_clones = []
    for c_idx, (sp_i, hex_key, yaw_r) in enumerate(items):
        sp, src_ob = built_models[sp_i]
        clone = src_ob.copy()
        clone.data = src_ob.data.copy()
        scene.collection.objects.link(clone)
        clone.hide_render = False
        clone.location = Vector((0.0, (c_idx - 2.0) * 0.96, 0.0))
        clone.rotation_euler = Euler((0.0, 0.0, yaw_r), 'XYZ')
        clone.data.materials.clear()
        clone.data.materials.append(make_tinted_plush_mat(f"Prev_{r_idx}_{c_idx}", sp[hex_key]))
        clone.data.materials.append(outline_mat)

        # Warm Storybook Inverted-Hull Ink Outline (`Solidify` flip normals -> slot 1!)
        sol = clone.modifiers.new("InkOutline", 'SOLIDIFY')
        sol.thickness = -0.0075
        sol.offset = 1.0
        sol.use_flip_normals = True
        sol.material_offset = 1
        temp_clones.append(clone)

    tmp_p = OUT_QA_PNG.replace(".png", f"_r{r_idx}.png")
    scene.render.filepath = tmp_p
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp_p, check_existing=False)
    buf = np.empty(row_w * row_h * 4, dtype=np.float32)
    im.pixels.foreach_get(buf)
    row_arrays.append(buf.reshape((row_h, row_w, 4)))
    bpy.data.images.remove(im)
    for cl in temp_clones:
        bpy.data.objects.remove(cl, do_unlink=True)
    try:
        os.remove(tmp_p)
    except OSError:
        pass

sheet_h = row_h * len(row_arrays)
sheet = np.zeros((sheet_h, row_w, 4), dtype=np.float32)
for r_idx, arr in enumerate(row_arrays):
    dest_row = len(row_arrays) - 1 - r_idx
    sheet[dest_row * row_h:(dest_row + 1) * row_h, :, :] = arr

out_im = bpy.data.images.new("Species9PlushSheet", width=row_w, height=sheet_h, alpha=True)
out_im.pixels.foreach_set(sheet.ravel())
out_im.filepath_raw = OUT_QA_PNG
out_im.file_format = 'PNG'
out_im.save()
print("Saved Plush Soulful 9-Species QA Sheet ->", OUT_QA_PNG)

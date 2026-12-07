import bpy
import os

bpy.ops.wm.read_factory_settings(use_empty=True)

MODEL_DIR = r"C:\Users\legen\.gemini\antigravity\scratch\bunny-cart-jam\public\assets\models"
IN_GLB = os.path.join(MODEL_DIR, "rabbits_9breeds.glb")
OUT_LOD_GLB = os.path.join(MODEL_DIR, "rabbits_9breeds_lod.glb")
OUT_QA_PNG = r"C:\Users\legen\.gemini\antigravity\brain\9478f259-e248-4205-9787-7b927b831396\scratch\qa_rabbit_lod_check.png"

bpy.ops.import_scene.gltf(filepath=IN_GLB)

mesh_objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
mesh_objs.sort(key=lambda o: o.name)

TARGET_TRIS = 960
total_before = 0
total_after = 0

for ob in mesh_objs:
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob

    # Count current triangles
    me = ob.data
    me.calc_loop_triangles()
    before_tris = len(me.loop_triangles)
    total_before += before_tris

    ratio = max(0.24, min(0.45, TARGET_TRIS / max(1, before_tris)))
    dec = ob.modifiers.new("GameplayLOD", 'DECIMATE')
    dec.decimate_type = 'COLLAPSE'
    dec.ratio = ratio
    dec.use_collapse_triangulate = True
    # Preserve UV seams so eyes, noses, rosy cheeks & stripes never bleed!
    dec.delimit = {'UV'}
    bpy.ops.object.modifier_apply(modifier=dec.name)

    # Ensure smooth shading across plush silhouette
    for p in ob.data.polygons:
        p.use_smooth = True

    ob.data.calc_loop_triangles()
    after_tris = len(ob.data.loop_triangles)
    total_after += after_tris
    color_attrs = [a.name for a in ob.data.color_attributes]
    print(f"LOD {ob.name}: {before_tris} -> {after_tris} tris (verts={len(ob.data.vertices)}, colors={color_attrs})")

print(f"TOTAL TRIS: {total_before} -> {total_after} (avg {round(total_after / max(1, len(mesh_objs)))} tris/rabbit)")

# Export ONLY the mesh objects cleanly with COLOR_0 (aEarRig) & UVs preserved!
bpy.ops.object.select_all(action='DESELECT')
for ob in mesh_objs:
    ob.select_set(True)

bpy.ops.export_scene.gltf(
    filepath=OUT_LOD_GLB,
    export_format='GLB',
    use_selection=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_attributes=True,
    export_materials='NONE',
    export_yup=True,
)
print(f"Exported LOD GLB: {OUT_LOD_GLB} ({os.path.getsize(OUT_LOD_GLB):,} bytes)")

# Render quick 3x3 QA turntable contact sheet to verify clean eyes/ears/silhouette!
atlas_img = bpy.data.images.load(os.path.join(MODEL_DIR, "rabbits_9breeds_atlas.png"))
mat = bpy.data.materials.new("QAPlush")
mat.use_nodes = True
nt = mat.node_tree
bsdf = nt.nodes.get("Principled BSDF")
tex = nt.nodes.new("ShaderNodeTexImage")
tex.image = atlas_img
nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.82

for idx, ob in enumerate(mesh_objs):
    row = idx // 3
    col = idx % 3
    ob.location = ((col - 1) * 1.15, (1 - row) * 1.15, 0.0)
    ob.rotation_euler = (0.0, 0.0, 0.55)
    ob.data.materials.clear()
    ob.data.materials.append(mat)

cam_data = bpy.data.cameras.new("QACam")
cam_data.type = 'ORTHO'
cam_data.ortho_scale = 3.9
cam = bpy.data.objects.new("QACam", cam_data)
bpy.context.scene.collection.objects.link(cam)
cam.location = (0.0, -3.5, 2.2)
cam.rotation_euler = (1.08, 0.0, 0.0)
bpy.context.scene.camera = cam

sun_data = bpy.data.lights.new("QASun", type='SUN')
sun_data.energy = 3.2
sun = bpy.data.objects.new("QASun", sun_data)
bpy.context.scene.collection.objects.link(sun)
sun.rotation_euler = (0.65, 0.25, -0.45)

world = bpy.data.worlds.new("QAWorld")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.98, 0.95, 0.90, 1.0)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.1
bpy.context.scene.world = world

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 900
scene.render.resolution_y = 900
scene.render.filepath = OUT_QA_PNG
bpy.ops.render.render(write_still=True)
print(f"Rendered QA sheet: {OUT_QA_PNG}")

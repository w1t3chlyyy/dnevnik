import bpy as b, math as m, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES'
s.cycles.use_denoising=False
s.cycles.samples=12
s.render.film_transparent=True
s.render.resolution_x=s.render.resolution_y=480
s.world=b.data.worlds.new('room')
s.world.color=(.32,.36,.48)
b.ops.object.camera_add(location=(0,-7,3))
cam=s.camera=b.context.object
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=4.6
for pos,w,h,p in [((-3,-4,5),5,2,800),((4,1,3),1,6,950),((-4,2,0),3,1,600),((0,-2,-4),6,.5,320)]:
 b.ops.object.light_add(type='AREA',location=pos)
 a=b.context.object
 a.rotation_euler=(-a.location).to_track_quat('-Z','Y').to_euler()
 a.data.shape='RECTANGLE'
 a.data.size,a.data.size_y,a.data.energy=w,h,p
def finish(i=0):
 a=b.context.object
 mat=b.data.materials.new('polish')
 mat.diffuse_color=[(.72,.8,.98,1),(.012,.075,.95,1),(.89,.93,1,1)][i]
 mat.use_nodes=True
 bs=mat.node_tree.nodes["Principled BSDF"].inputs
 bs["Base Color"].default_value=mat.diffuse_color
 bs["Metallic"].default_value=[.97,.48,.08][i]
 bs["Roughness"].default_value=[.19,.23,.32][i]
 a.data.materials.append(mat)
 b.ops.object.shade_smooth()
def save(name):
 s.render.filepath=os.path.abspath('public/studio/'+name+'.png')
 b.ops.render.render(write_still=True)
 for a in list(s.objects):
  if a.type in ('MESH','CURVE'): b.data.objects.remove(a,do_unlink=True)
def ball(pos,scale,i):
 b.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=40,location=pos)
 b.context.object.scale=scale
 finish(i)
def tube(start,end,r,i):
 v=Vector(end)-Vector(start)
 b.ops.mesh.primitive_cylinder_add(vertices=96, radius=r,depth=v.length, location=Vector(start)+v/2)
 a=b.context.object
 a.rotation_euler=v.to_track_quat('Z','Y').to_euler()
 mod=a.modifiers.new('edge','BEVEL')
 mod.width=min(.065,r*.24,v.length*.3)
 mod.segments=5
 finish(i)
def box(pos,size,i,rad=.15):
 b.ops.mesh.primitive_cube_add(location=pos)
 a=b.context.object
 a.scale=size
 b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 mod=a.modifiers.new('edge','BEVEL')
 mod.width=rad
 mod.segments=8
 finish(i)
 return a
def turn(x,y,z):
 from mathutils import Euler
 rot=Euler((x,y,z)).to_matrix().to_4x4()
 for a in list(s.objects):
  if a.type=='MESH': a.matrix_world=rot@a.matrix_world
for j,i in enumerate([0,1,2,1,2,1]):
 tube((-.18,.38,-.12),(-.18,-.08-j*.084,-.12),1.67-j*.267,i)
for x,z in [(-.18,-.12)]:
 tube((x,-.5,z),(x,-2.36,z),.085,0)
 for t in range(4):
  a=box((x,-2.05,z),(.045,.42,.43),1,.04)
  a.rotation_euler.y=t*m.pi/2+.4
turn(-.33,.12,.61)
save('target')
for i in [-1,1]:
 ball((i*.38,0,-.12),(.98,1.18,1.29),0)
tube((0,0,.7),(.24,0,1.66),.09,1)
ball((-.4,0,1.43),(.75,.33,.16),1)
b.context.object.rotation_euler.y=.43
turn(.22,-.2,-.12)
save('apple')
for j in range(4):
 h=.36+.33*j
 box((-.99+j*.68,0,h-1.36),(.3,.49,h),[2,2,0,1][j],.18)
turn(.12,-.12,-.42)
save('bars')
box((0,0,-.39),(1.32,.51,1.11),1,.23)
for y in [-.31,.31]:
 b.ops.mesh.primitive_torus_add(major_radius=.63,minor_radius=.105,location=(0,y,.85),rotation=(1.57,0,0))
 finish(0)
for x in [-.24,.24]: ball((x,-.51,-.3),(.105,.06,.23),2)
turn(-.06,.16,-.41)
save('bag')
box((0,0,0),(1.63,.25,1.04),2,.24)
for side in [-1,1]:
 tube((0,-.27,-.24),(side*1.48,-.27,.79),.07,1)
ball((1.26,-.33,.89),(.56,.34,.56),1)
turn(-.23,-.18,-.38)
save('letter')
for i in [-1,1]:
 box((i*.84,0,.16),(.87,.78,.11),2,.1).rotation_euler.y=i*.23
ball((0,0,0),(.36,1.92,.39),0)
box((0,1.34,.43),(.08,.38,.49),1,.08).rotation_euler.x=-.45
box((0,1.39,.08),(.79,.23,.07),1,.068)
for x in [-.88,.88]:
 tube((x,-.86,-.18),(x,.23,-.18),.23,1)
 tube((x,-.87,-.18),(x,-.85,-.18),.16,0)
turn(.35,0,-.87)
save('flight')
ball((.58,.2,.63),(.97,.97,.97),0)
for x,z,r in [(-.99,0,.68),(-.31,.35,.88),(.64,.04,.72)]:
 ball((x,-.55,z),(r,r,r),2)
for x in [-.8,0,.8]:ball((x,-.48,-1),(.12,.12,.32),1)
save('rain')

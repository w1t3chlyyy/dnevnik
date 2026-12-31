import bpy as b, math as m, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES'
s.cycles.use_denoising=False
s.cycles.samples=24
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
 mat.metallic=[.98,.57,.15][i]
 mat.roughness=[.19,.23,.32][i]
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
for name,n in [('knot',3),('orbit',5)]:
 c=b.data.curves.new(name,'CURVE')
 c.dimensions='3D'
 c.bevel_depth=.39 if n==3 else .29
 c.bevel_resolution=12
 l=c.splines.new('POLY')
 l.points.add(511)
 l.use_cyclic_u=True
 for j,q in enumerate(l.points):
  t=m.tau*j/512
  r=1.23+.45*m.cos(n*t)
  q.co=(r*m.cos(2*t),.66*m.sin(n*t),r*m.sin(2*t),1)
 a=b.data.objects.new(name,c)
 s.collection.objects.link(a)
 b.context.view_layer.objects.active=a
 a.select_set(True)
 finish(int(n==5))
 save(name)
for j in range(-3,4):
 r=1.48-.125*j*j
 ball((.13*j,0,.46*j),(r,r,.24),0 if j!=0 else 1)
save('stack')
ball((.55,.3,.48),(1,1,1),1)
for x,z,r in [(-.95,0,.7),(-.28,.32,.84),(.64,.04,.63)]:
 ball((x,-.55,z),(r,r,r),2)
save('sky')
for j in range(3):
 b.ops.mesh.primitive_torus_add(major_radius=1.45-.48*j,minor_radius=.24,major_segments=96,minor_segments=32,rotation=(1.12,.2,.58),location=(.14*j,-.21*j,.1*j))
 finish(j%2)
save('rings')

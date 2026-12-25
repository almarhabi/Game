import sys; sys.path.insert(0,sys.argv[1]); from rlib import *; import rlib, time, json
SH=(6.0,3.3,6.5); FL=(4.6,2.8,4.6); OF=(6.0,3.0,7.0); W=mat; white=(.78,.77,.75); R_=random.Random
steel=lambda: mat((.62,.63,.64),.28,1); black=lambda: mat((.02,.02,.022),.4); chrome=lambda: mat((.8,.8,.82),.08,1); brass=lambda: mat((.78,.55,.22),.22,1)
PPL_M=['Male_Adult_08','Male_Adult_15','Male_Adult_19','Male_Adult_21']; PPL_F=['Female_Adult_06','Female_Adult_10']
def counter(x0,x1,y,d,h,body,top,led=None):
    box(x0,y,.08,x1,y+d,h-.03,body,.006); box(x0+.03,y+.04,0,x1-.03,y+d,.08,black()); box(x0-.02,y-.03,h-.035,x1+.02,y+d+.02,h,top,.006); n=max(1,round((x1-x0)/.6))
    for i in range(1,n): X=x0+(x1-x0)*i/n; box(X-.002,y-.001,.1,X+.002,y+.002,h-.05,black(),0)
    if led: tube(x0,y-.01,h-.045,x1,y-.01,h-.045,led,10,.005)
def case(x0,x1,y,d,z0,z1,led=(1,.9,.75),e=9,shelves=1,m=None):
    """glazed display case on a plinth"""
    m=m or steel(); box(x0,y,z0-.03,x1,y+d,z0,mat((.85,.84,.82),.3)); box(x0,y,z1,x1,y+d,z1+.02,m)
    for x in (x0,x1-.015):
        for yy in (y,y+d-.015): box(x,yy,z0,x+.015,yy+.015,z1,m,0)
    for i in range(1,shelves+1): z=z0+(z1-z0)*i/(shelves+1); GLASS.append(box(x0+.01,y+.03,z-.006,x1-.01,y+d-.02,z,glass((.9,1,.96)),0))
    GLASS.append(box(x0,y-.004,z0,x1,y,z1,glass(),0)); tube(x0+.02,y+.03,z1-.02,x1-.02,y+.03,z1-.02,led,e,.006)
def pendant(x,y,H,z,c=(.02,.02,.02),r=.16,col=(1,.75,.45),p=28): cyl((x,y,z+.1),(x,y,H),.004,black(),6); lathe([(.03,.16),(.05,.12),(r*.7,.07),(r,.0),(r*.97,.0),(r*.66,.065),(.045,.11)],mat(c,.35,.6),x,y,z,28); lathe([(0,.0),(.035,.02),(.045,.05),(.03,.09),(0,.1)],mat(col,.4,emit=30),x,y,z-.0,14); spot(x,y,z-.005,x,y,0,p,col,120,.05)
def cars_tyre(x,y,z,r=.32,w=.2,lie=False):
    m=mat((.018,.018,.019),.75); p=[(r*.6,-w/2),(r*.95,-w/2),(r,-w*.36),(r,-w*.12),(r*.985,-w*.1),(r*.985,-w*.06),(r,-w*.04),(r,w*.04),(r*.985,w*.06),(r*.985,w*.1),(r,w*.12),(r,w*.36),(r*.95,w/2),(r*.6,w/2),(r*.6,-w/2)]; o=lathe(p,m,x,y,z+(w/2 if lie else r),36)
    if not lie: o.rotation_euler=(math.radians(90),0,math.radians(rnd.uniform(-4,4)))
def plant(x,y,s=1): P(rnd.choice(['potted_plant_01','potted_plant_02']),x,y,0,rnd.uniform(0,360),s)
def customers(l):
    for sex,pose,x,y,r in l: nm=rnd.choice(PPL_M if sex=='m' else PPL_F) if sex in 'mf' else sex; person(f'{nm}_{pose}_{rnd.randrange(2)}',x,y,0,r)
def washer(x,y,z,run,seed):
    R=R_(seed); body=mat((.74,.75,.76),.28,.85); box(x-.34,y,z,x+.34,y+.75,z+.92,body,.018); box(x-.34,y-.012,z+.74,x+.34,y,z+.91,mat((.03,.035,.045),.25),.004); c=x; cz=z+.4
    for (r0,r1,dp,mt) in ((.265,.215,.05,chrome()),(.225,.2,.065,mat((.05,.05,.055),.3))): o=lathe([(r1,0),(r1,dp),((r0+r1)/2,dp+.012),(r0,dp*.7),(r0,0)],mt,c,y,cz,48); o.rotation_euler=(math.radians(90),0,0)
    o=lathe([(0,-.42),(.23,-.42),(.23,0)],mat((.45,.46,.47),.3,1),c,y,cz,40); o.rotation_euler=(math.radians(90),0,0)
    cut=box(c-.21,y-.02,cz-.21,c+.21,y+.44,cz+.21,body,0); D.objects.remove(cut)
    if run or R.random()<.5:
        for i in range(9): a=R.random()*6.28; q=R.random()*.12; bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3,radius=.075+R.random()*.04,location=(c+math.cos(a)*q,y-.002+R.random()*.02,cz-.08+math.sin(a)*q*(1.3 if run else .4)-(0 if run else .06))); o=bpy.context.object; o.color=(*R.choice(CLOTH),1); o.data.materials.append(tinted(.9,'cotton_jersey',.3)); t=D.textures.get('cl') or D.textures.new('cl','CLOUDS'); t.noise_scale=.07; md=o.modifiers.new('d','DISPLACE'); md.texture=t; md.strength=.07; [setattr(f,'use_smooth',True) for f in o.data.polygons]
    o=lathe([(0,.055),(.1,.05),(.16,.035),(.2,.0)],glass((.86,.93,1)),c,y-.0,cz,40); o.rotation_euler=(math.radians(90),0,0); GLASS.append(o)
    screen(x-.06,z+.785,x+.1,z+.87,y-.016,9 if run else 13,3,.004,.004); cyl((x-.22,y-.012,z+.825),(x-.22,y-.04,z+.825),.035,chrome(),24)
    for i in range(4): box(x+.16+i*.035,y-.016,z+.81,x+.18+i*.035,y-.012,z+.83,mat((.1,.9,.3) if run else (.9,.2,.1),.4,emit=5),0)
def mannequin(x,y,r,col,L=1.0,z=.0,slug='cotton_jersey',sleeve=.55): cyl((x,y,z),(x,y,z+1.0),.012,chrome()); lathe([(0,0),(.16,0),(.16,.012),(0,.018)],chrome(),x,y,z,28); me,mt,c=garment(col,L,.46,sleeve,slug); obj(me,mt,x,y,z+1.52,r=r,col=c); lathe([(.045,0),(.05,.07),(.04,.1),(0,.11)],mat((.75,.72,.68),.35),x,y,z+1.46,20)
def sofa_set(x,y): P('sofa_03',x,y,0,0)
def curtain(x0,x1,y,z0,z1,col,slug='velour_velvet'):
    n=int((x1-x0)*60); m=10; vs=[];fs=[]
    for j in range(m+1):
        for i in range(n+1): u=x0+(x1-x0)*i/n; f=math.sin(u*46)+.4*math.sin(u*83+1); vs.append((u,y+.035*f*(.7+.3*j/m),z0+(z1-z0)*(1-j/m)))
    for j in range(m):
        for i in range(n): a=j*(n+1)+i; fs.append((a,a+n+1,a+n+2,a+1))
    me=D.meshes.new('c'); me.from_pydata(vs,[],fs); [setattr(p,'use_smooth',True) for p in me.polygons]; obj(me,tinted(.9,slug,.5),col=col)
def cushions(x0,x1,y,col,back=True):
    n=max(1,round((x1-x0)/.75)); w=(x1-x0)/n
    for i in range(n):
        a=x0+i*w; box(a+.005,y,0,a+w-.005,y+.7,.24,tinted(.9,'floral_jacquard',.5),.05,col=col)
        if back: box(a+.01,y+.55,.22,a+w-.01,y+.75,.62,tinted(.9,'floral_jacquard',.5),.07,col=col)
        if rnd.random()<.6: box(a-.09,y+.12,.24,a+.09,y+.5,.42,tinted(.85,'velour_velvet',.4),.05,col=(.45,.3,.08))
def gridwall(R,m,step,y=None): pass
# ------------------------------------------------------------------ shops
def market():
    R=SH; shell(R,tex('large_grey_tiles',2.4,(1.1,1.08,1.05),.25),mat(white,.7),mat((.7,.7,.7),.8)); tileceil(R); panels(R,3,3,75,(1,.98,.95),1.1,.28,7); lv=[.12,.5,.86,1.2,1.54,1.88,2.2]; shelf(-2.9,2.9,6.0,.42,lv,'grocery'); side(shelf,-3,.7,5.9,False,0,.42,[.12,.5,.86,1.2,1.54,1.88,2.2],'snack') if False else None
    side(lambda a,b,y:shelf(a,b,.0-.42+.0,.42,lv,'grocery'),-3+.0,.8,5.8,False) if False else None
    for s,k in ((-1,'snack'),(1,'drinks')):
        before=set(D.objects); shelf(0,5.0,0,.42,lv,k,led=(.8,.92,1) if k=='drinks' else None); bpy.context.view_layer.update(); M=Matrix.Translation((s*2.56,.7 if s<0 else 5.7,0))@Matrix.Rotation(math.radians(90 if s<0 else -90),4,'Z')
        for o in set(D.objects)-before:
            if o.parent is None: o.matrix_world=M@o.matrix_world
    for y in (2.2,4.1): shelf(-1.35,1.35,y,.4,[.12,.44,.76,1.08,1.36],'grocery' if y>3 else 'snack')
    for i in range(3): P('plastic_crate_0%d'%(i%3+1),-1.9+i*.55,.55,0,rnd.uniform(-6,6))
    for i,f in enumerate(['food_apple_01','food_lime_01','lemon']):
        for j in range(26): P(f,-1.9+i*.55+rnd.uniform(-.16,.16),.55+rnd.uniform(-.1,.1),.2+rnd.uniform(0,.07),rnd.uniform(0,360))
    counter(1.1,2.4,.7,.55,.95,mat((.55,.1,.06),.35),mat((.7,.7,.7),.2)); P('CashRegister_01',1.75,.98,.95,180,.7); customers([('m','idle',-.6,3.4,35),('f','talk',.55,1.65,170),('Male_Adult_08','idle',1.75,1.55,0)]); plane(-1.6,2.45,1.6,3.05,6.45,atlas('boards.png',4,4,.4,1.2),6)
    fittings_(R); plane(-2.95,2.35,-1.7,2.9,6.45,atlas('boards.png',4,4,.4,.8),2)
def cafe():
    R=SH; wd=tex('dark_wood',1.6); shell(R,tex('herringbone_parquet',1.6,(.8,.75,.7)),tex('brick_wall_10',1.8,(.8,.72,.66)),mat((.03,.03,.032),.8),left=tex('dark_wood',1.4,(1.2,1.1,1)))
    counter(-2.6,1.6,4.5,.7,1.08,tex('dark_wood',.9,(1.4,1.3,1.2)),tex('marble_01',1.5,rough=.15),(1,.6,.25)); P('CoffeeCart_01',2.35,5.5,0,-90,.9)
    for i in range(2): z=1.55+i*.42; box(-2.5,6.15,z-.035,2.0,6.45,z,wd); tube(-2.5,6.17,z-.04,2,6.17,z-.04,(1,.62,.28),14,.004); stock(-2.45,1.95,6.2,z,.38,'grocery',1,.9)
    for i in range(3): plane(-2.4+i*1.5,2.45,-1.02+i*1.5,3.1,6.3,atlas('boards.png',4,4,.4,1.6),[0,15,0][i])
    box(-1.9,4.55,1.08,-1.4,5.0,1.5,chrome(),.02); [cyl((-1.8+i*.15,4.52,1.3),(-1.8+i*.15,4.42,1.22),.018,black()) for i in range(3)]; case(-1.0,.3,4.55,.5,1.12,1.5,shelves=1)
    for i in range(6): P(rnd.choice(['croissant','carrot_cake','strawberry_chocolate_cake']),-.85+i*.2,4.8,1.12 if i%2 else 1.32,rnd.uniform(0,360),.8)
    P('CashRegister_01',1.1,4.85,1.08,180,.6)
    for x,y in ((-1.9,1.3),(.1,1.6),(2.05,1.2),(-1.0,3.0),(1.4,3.1)):
        P('round_wooden_table_02',x,y,0,rnd.uniform(0,90)); a=rnd.uniform(0,40)
        for k in range(2): t=math.radians(a+180*k); P('dining_chair_02',x+math.cos(t)*.72,y+math.sin(t)*.72,0,a+180*k+90+180)
        lathe([(0,0),(.03,0),(.04,.05),(.042,.085),(.038,.085),(.034,.01),(0,.01)],mat((.85,.83,.8),.2),x+.12,y+.08,.75,20); lathe([(0,0),(.07,.004),(.075,.012),(0,.008)],mat((.85,.83,.8),.2),x+.12,y+.08,.748,24)
    for x in (-2,-.6,.8): pendant(x,4.7,3.3,2.15)
    for x,y in ((-1.9,1.3),(.1,1.6),(2.05,1.2)): pendant(x,y,3.3,2.0,(.35,.18,.05),.2,p=34)
    side_=[person('Male_Adult_15_sit_0',.1+.6,1.6,0,90),person('Female_Adult_10_sit_1',-1.9-.62,1.3,0,-90)]; customers([('m','talk',-.4,5.5,0),('Male_Adult_08','phone',2.4,3.9,-30)]); plant(-2.6,2.2); plant(2.65,2.4,.9); light(0,3,3.2,4,4,30,(1,.7,.45))
    onside(1,lambda:([frame(.6+i*.95,1.75,.6,.6,.0,i+[0,3,5,1][i%4]) for i in range(4)],[sconce(.12+i*1.9,.02,1.8) for i in range(3)],box(0,-.5,.3,3.7,-.02,.42,tinted(.8,'velour_velvet',.4),.03,col=(.22,.1,.05)),box(0,-.1,.42,3.7,-.02,.85,tinted(.8,'velour_velvet',.4),.03,col=(.22,.1,.05))),4.0,.04,.9); onside(-1,lambda:(shelf(0,2.6,0,.28,[1.0,1.35,1.7,2.05],'grocery',tex('dark_wood',.8,(1.6,1.4,1.2)),led=(1,.65,.3),tags=False,depth=1),[box(.2+i*.7,-.02,.35,.75+i*.7,.02,.9,tex('kitchen_wood',.8),.01) for i in range(3)]),2.6,.3,1.4); fittings_(R)
def pharmacy():
    R=SH; shell(R,tex('terrazzo_tiles',1.8,(1.1,1.1,1.1),.15),mat((.8,.82,.81),.6),mat((.75,.76,.76),.8)); tileceil(R); panels(R,3,3,70,(.94,.98,1),1.1,.28,8); wm=mat((.82,.83,.83),.3); lv=[.6,.92,1.22,1.52,1.82,2.12]; 
    for a in (-2.95,-.95,1.05): shelf(a,a+1.9,6.05,.36,lv,'pharma',wm,led=(.8,.95,1)); box(a,6.05,0,a+1.9,6.41,.58,wm); [box(a+.05+i*.45,6.035,.04,a+.46+i*.45,6.05,.54,mat((.05,.42,.33),.3),.004) for i in range(4)]
    plane(-1.5,2.35,1.5,3.1,6.4,atlas('boards.png',4,4,.4,1.5),10)
    for s in (-1,1):
        b=set(D.objects); shelf(0,4.4,0,.36,[.12,.46,.8,1.14,1.48,1.82],'pharma' if s>0 else 'clean',wm,led=(.85,.95,1)); bpy.context.view_layer.update(); M=Matrix.Translation((s*2.6,.9 if s<0 else 5.3,0))@Matrix.Rotation(math.radians(90 if s<0 else -90),4,'Z')
        for o in set(D.objects)-b:
            if o.parent is None: o.matrix_world=M@o.matrix_world
    counter(-1.5,1.5,4.5,.6,1.0,mat((.85,.86,.86),.25),mat((.05,.42,.33),.2),(.2,1,.7)); screen(-.25,1.12,.2,1.4,4.75,5); P('medical_box',.9,4.8,1.0,170); stock(-1.4,-.5,4.6,1.0,.2,'pharma',1); shelf(-1.0,1.0,2.4,.4,[.12,.44,.76,1.06],'pharma',wm); customers([('Male_Adult_08','idle',.2,5.4,0),('f','idle',-.5,3.6,150),('m','phone',1.6,3.2,20)])
    fittings_(R)
def bakery():
    R=SH; shell(R,tex('checkered_pavement_tiles',1.6,(1,1,1),.2),tex('long_white_tiles',1.2,(1.05,1,.94),.12),mat((.55,.5,.44),.8),left=tex('dark_wood',1.2,(1.4,1.2,1)))
    for i in range(3):
        z=1.25+i*.5; box(-2.7,6.05,z-.03,2.7,6.42,z,tex('dark_wood',.9,(1.6,1.4,1.1))); tube(-2.7,6.07,z-.04,2.7,6.07,z-.04,(1,.7,.35),14,.004)
        for x in np.arange(-2.55,2.6,.42): P('wicker_basket_0%d'%rnd.randint(1,2),x,6.22,z,rnd.uniform(-8,8)); [P('croissant',x+rnd.uniform(-.09,.09),6.2+rnd.uniform(-.07,.07),z+.06+.05*(j//4),rnd.uniform(0,360),rnd.uniform(.9,1.3)) for j in range(8)]
    box(-2.7,6.05,0,2.7,6.42,.9,tex('dark_wood',.9,(1.3,1.2,1))); bg=mat((.36,.12,.05),.35); box(-2.4,3.0,0,2.0,3.75,.55,bg,.01); case(-2.4,2.0,3.0,.75,.58,1.35,shelves=2,m=brass())
    for z in (.58,.837,1.093):
        for x in np.arange(-2.2,1.95,.3):
            k=rnd.choice(['carrot_cake','strawberry_chocolate_cake','c','c']); 
            if k!='c': lathe([(0,0),(.13,0),(.14,.01),(0,.012)],mat((.85,.84,.82),.2),x,3.35,z,24); P(k,x,3.35,z+.012,rnd.uniform(0,360))
            else: [P('croissant',x+rnd.uniform(-.08,.08),3.35+rnd.uniform(-.18,.18),z+.0+.04*(j//5),rnd.uniform(0,360)) for j in range(7)]
    P('CashRegister_01',1.55,3.5,1.37,180,.6); plane(-2.6,2.55,-.9,3.2,6.45,atlas('boards.png',4,4,.4,1.4),3); plane(.9,2.55,2.6,3.2,6.45,atlas('boards.png',4,4,.4,1.4),15)
    for x in (-2,-.9,.2,1.3): pendant(x,3.3,3.3,2.1,(.55,.32,.1),.17,p=36)
    for x in (-2,0,2): spot(x,4.8,3.25,x,6.3,1.6,80,(1,.8,.55),70)
    light(0,2,3.25,4,2.5,70,(1,.85,.65)); customers([('Male_Adult_08','talk',-.2,4.4,0),('f','idle',-1.0,2.1,160),('Male_Adult_19','idle',.5,1.9,200)]); plant(2.6,1.0,.9)
    onside(-1,lambda:fridge(0,1.4,0,sign=(1,.6,.2)),1.4,.64,3.9); onside(-1,lambda:[frame(.4+i*.8,1.8,.55,.55,0,i+4) for i in range(3)],2.4,.04,.9); onside(1,lambda:([box(0,0,.9+i*.45-.03,2.6,.35,.9+i*.45,tex('dark_wood',.9,(1.6,1.4,1.1))) for i in range(4)],[P('wicker_basket_01',.25+k*.42,.17,.9+i*.45,rnd.uniform(-9,9)) and [P('croissant',.25+k*.42+rnd.uniform(-.1,.1),.17+rnd.uniform(-.06,.06),.96+i*.45,rnd.uniform(0,360),1.2) for _ in range(5)] for i in range(4) for k in range(6)],[tube(0,.02,.86+i*.45,2.6,.02,.86+i*.45,(1,.7,.35),14,.004) for i in range(4)]),2.6,.37,2.0); fittings_(R)
def shawarma():
    R=SH; shell(R,tex('granite_tile_04',1.8,(.7,.68,.66),.18),tex('long_white_tiles',.9,(1,.98,.95),.12),mat((.12,.11,.1),.8),left=mat((.4,.04,.03),.4)); counter(-2.7,1.2,3.4,.7,1.05,steel(),steel(),(1,.3,.1)); box(-2.7,6.0,.0,2.7,6.45,.9,steel(),.01); box(-2.6,5.7,2.1,2.6,6.45,2.55,steel(),.02)
    for i in range(4): plane(-2.7+i*1.36,2.62,-1.4+i*1.36,3.24,5.6,atlas('boards.png',4,4,.35,1.8),1)
    for x in (-2.1,-1.2): # two spits in front of the burners
        box(x-.25,5.75,.92,x+.25,5.95,2.0,steel(),.01)
        for k in range(4): box(x-.16,5.735,1.05+k*.23,x+.16,5.75,1.2+k*.23,mat((1,.25,.04),.5,emit=22),0)
        pr=[(0,0)]; [pr.append((.09+.11*(j/22)**.7*(1+.12*rnd.uniform(-1,1)),.02+j*.036)) for j in range(23)]; pr.append((0,.84)); lathe(pr,mat((.24,.09,.03),.45,noise=30),x,5.45,1.05,26); cyl((x,5.45,.92),(x,5.45,2.05),.012,steel()); light(x,5.6,1.5,.4,.8,30,(1,.35,.1),rot=(90,0,0))
    case(-.6,1.1,3.45,.5,1.08,1.5)
    for i in range(6): lathe([(0,0),(.1,0),(.13,.07),(.125,.07),(.095,.01),(0,.01)],mat((.7,.7,.72),.2,1),-.45+i*.27,3.7,1.08,20); [P(rnd.choice(['yellow_onion','food_lime_01','lemon','sweet_potato']),-.45+i*.27+rnd.uniform(-.05,.05),3.7+rnd.uniform(-.05,.05),1.1,rnd.uniform(0,360),.7) for _ in range(5)]
    for x,y in ((-1.8,1.5),(.3,1.4),(2.1,2.2)):
        box(x-.4,y-.35,.72,x+.4,y+.35,.75,mat((.6,.08,.05),.25),.01); cyl((x,y,0),(x,y,.72),.035,steel()); lathe([(0,0),(.25,0),(.25,.015),(0,.03)],steel(),x,y,0)
        for s in (-1,1): P('metal_stool_02',x+s*.62,y,0,rnd.uniform(0,90))
    person('Male_Adult_15_sit_1',-1.8-.62,1.5,0,-90); person('Male_Adult_21_sit_0',.3+.62,1.4,0,90); customers([('Male_Adult_08','idle',-1.5,4.75,10),('m','talk',.2,2.7,170)]); panels(R,3,2,42,(1,.86,.68),1.0,.2,8); [P('plastic_container',2.2,5.0,0,10),P('hanging_picture_frame_02',2.2,6.4,1.6)]
    onside(1,lambda:fridge(0,1.4,0,sign=(1,.15,.05)),1.4,.64,3.6); onside(1,lambda:[plane(.1+i*1.3,1.3,1.3+i*1.3,1.95,0,atlas('boards.png',4,4,.4,1.2),1) for i in range(2)],2.6,.02,.8); onside(-1,lambda:([frame(.5+i*1.1,1.7,.75,.5,0,i+8) for i in range(3)],split(1.6,.02,2.6),tube(0,.0,2.45,3.4,.0,2.45,(1,.25,.05),20)),3.4,.04,.8); fittings_(R)
def tailor():
    R=SH; shell(R,tex('herringbone_parquet',1.5),mat((.07,.1,.13),.6),mat((.5,.48,.45),.8),back=tex('dark_wood',1.2,(1.5,1.3,1.1))); wd=tex('dark_wood',.9,(1.6,1.4,1.2)); 
    for i in range(6):
        z=.4+i*.42; box(-2.9,6.0,z-.025,2.9,6.45,z,wd)
        if i<5:
            x=-2.85
            while x<2.75: c=rnd.choice(CLOTH+[(.75,.73,.7)]*5); r=rnd.uniform(.05,.075); [cyl((x+r,5.98,z+r+j*r*1.9),(x+r,6.42,z+r+j*r*1.9),r,mat(c,.9),18) for j in range(2)]; x+=r*2+.01
    for x in (-2.9,-.98,.95,2.88): box(x-.02,5.98,0,x+.02,6.45,2.6,wd)
    rail(-2.7,-.4,2.6,1.75,[(.75,.74,.71),(.7,.68,.62),(.55,.5,.42),(.8,.79,.78)],(1.3,1.4)); rail(.6,2.7,3.8,1.75,[(.75,.74,.71),(.2,.2,.22),(.45,.36,.25)],(1.3,1.4)); 
    for i,x in enumerate((-2.0,-.7,.6)): mannequin(x,.95,rnd.uniform(-25,25),[(.8,.79,.77),(.72,.68,.6),(.12,.13,.17)][i],1.35,.1); box(x-.3,.65,0,x+.3,1.25,.1,mat((.75,.73,.7),.3),.01)
    counter(-1.2,1.0,4.6,.7,.95,wd,tex('marble_01',1.5,rough=.15)); P('CashRegister_01',.6,4.9,.95,180,.6); [box(-.9+i*.02,4.7,.95+i*.02,-.3+i*.02,5.1,.97+i*.02,mat(rnd.choice(CLOTH),.9),.006) for i in range(6)]; P('ornate_mirror_01',2.92,2.2,.4,-90,2.2); customers([('Male_Adult_19','idle',1.7,2.0,120),('Male_Adult_15','talk',.1,5.5,0)])
    for x in (-2,-.7,.6,2): spot(x,1.8,3.25,x,.95,1.1,75,(1,.86,.68),55)
    for x in (-2,0,2): spot(x,4.6,3.25,x,6.1,1.3,95,(1,.84,.62),75)
    light(0,3,3.25,3.5,2.5,60,(1,.88,.72)); lathe([(.4,0),(.4,.01)],brass(),0,3,3.0); P('Chandelier_03',0,3.2,2.2,0,.9)
    onside(-1,lambda:([box(0,0,.35+i*.4,3.0,.4,.375+i*.4,wd) for i in range(6)],[box(x,0,0,x+.03,.4,2.4,wd) for x in (0,1.0,2.0,2.97)],[stack(.2+k*.32,.2,.376+i*.4,rnd.randint(4,10),[(.75,.74,.71),(.7,.68,.62),(.55,.5,.42),(.2,.2,.22),(.1,.13,.25)]) for i in range(5) for k in range(9)]),3.0,.42,3.0); onside(1,lambda:([frame(.5+i*.8,1.7,.55,.7,0,i+1) for i in range(3)],split(1.3,.02,2.5)),2.6,.04,3.2); fittings_(R)
def laundry():
    R=SH; shell(R,tex('large_grey_tiles',2.2,(1,1,1),.2),tex('long_white_tiles',1.1,(.92,.98,1),.12),mat((.75,.76,.77),.8)); tileceil(R); panels(R,3,3,64,(.9,.97,1),1.2,.16,10)
    for i in range(8): [washer(-2.6+i*.745,5.7,.1+j*.95,rnd.random()<.45,i*7+j) for j in range(2)]
    box(-3,5.72,2.02,3,6.5,2.5,mat((.02,.2,.4),.4),.01); plane(-1.2,2.55,1.2,3.1,5.7,atlas('boards.png',4,4,.4,1.4),6); box(-3,5.68,0,3,5.75,.1,black())
    for x in (-1.3,1.3):
        for i in range(4): P('plastic_monobloc_chair_01',x-.95+i*.63,3.5,0,180+rnd.uniform(-5,5))
    box(-1.5,1.6,.82,1.0,2.4,.86,mat((.8,.8,.8),.25),.01); [cyl((x,y,0),(x,y,.82),.025,steel()) for x in (-1.4,.9) for y in (1.7,2.3)]; [stack(-1.2+i*.34,2.0,.86,rnd.randint(3,8)) for i in range(5)]
    P('plastic_container',1.9,1.6,0,20); [stack(1.9,1.6,.3+i*.03,2,w=.35,d=.4,t=.05) for i in range(3)]; side_=rail(1.4,2.8,2.6,1.7,[(.75,.74,.72),(.8,.8,.8),(.3,.35,.45)],(.8,1.2)); customers([('Male_Adult_15','sit',-1.3-.32,3.5,180),('f','idle',-.3,2.95,10),('Male_Adult_08','phone',.9,4.9,190)]); tube(-3,5.66,2.0,3,5.66,2.0,(.1,.75,1),22); P('WetFloorSign_01',2.3,4.6) if False else None
    onside(-1,lambda:([washer(.36+i*.745,0,.1+j*.95,rnd.random()<.4,100+i*3+j) for i in range(4) for j in range(2)],box(0,0,2.02,3.0,.7,2.4,mat((.02,.2,.4),.4),.01)),3.0,.78,1.4); onside(1,lambda:(fridge(0,1.3,0,kind='clean',sign=(.1,.8,1)),),1.3,.64,4.2); fittings_(R)
def jewel(kind=0):
    R=SH; shell(R,tex('marble_01',2.4,(1,1,1),.08),mat((.035,.03,.028),.35),mat((.06,.055,.05),.7),back=tex('dark_wood',1.2)); 
    for s in (-1,0,1):
        x=s*1.95; box(x-.85,6.05,.5,x+.85,6.45,2.5,mat((.05,.04,.035),.3),.01); 
        for i in range(4):
            z=.62+i*.46; box(x-.78,6.0,z-.02,x+.78,6.4,z,mat((.72,.68,.6),.6)); tube(x-.78,6.02,z+.4,x+.78,6.02,z+.4,(1,.84,.56),24,.005)
            for k in range(7):
                X=x-.66+k*.22; bust=mat((.55,.5,.44) if kind==0 else (.8,.8,.8),.8)
                if kind==0: lathe([(0,0),(.045,0),(.05,.02),(.035,.09),(.05,.15),(.03,.2),(0,.21)],bust,X,6.15,z,18); [lathe([(.036+.007*q,.0),(.04+.007*q,.004),(.036+.007*q,.008)],brass(),X,6.14,z+.13-q*.02,20) for q in range(3)]
                else: # spectacles on a peg
                    for e in (-1,1): o=lathe([(.021,-.002),(.026,0),(.021,.002)],mat(rnd.choice([(.02,.02,.02),(.35,.15,.04),(.6,.45,.2),(.1,.1,.25)]),.25,.3),X+e*.03,6.1,z+.12,20,s=(1,1,1)); o.rotation_euler=(math.radians(80),0,0)
                    box(X-.008,6.1,z+.12,X+.008,6.104,z+.125,black(),0); cyl((X-.055,6.1,z+.125),(X-.055,6.24,z+.12),.002,black(),6); cyl((X+.055,6.1,z+.125),(X+.055,6.24,z+.12),.002,black(),6); box(X-.05,6.14,z,X+.05,6.2,z+.1,mat((.75,.75,.74),.5),.004)
    for a,b,y in ((-2.7,-.5,2.3),(.5,2.7,2.3),(-1.6,1.6,4.3)):
        box(a,y,0,b,y+.6,.72,tex('dark_wood',.8,(1.1,1,.9)),.008); case(a,b,y,.6,.75,1.05,e=26,shelves=0,m=brass()); box(a+.03,y+.05,.75,b-.03,y+.55,.765,mat((.05,.03,.09) if kind==0 else (.75,.75,.74),.95),0)
        for i in range(int((b-a)/.11)):
            for j in range(3): X=a+.09+i*.11; Y=y+.14+j*.15; (lathe([(.012,0),(.016,.003),(.012,.006)],brass(),X,Y,.768+.012,16) if kind==0 else box(X-.035,Y-.02,.768,X+.035,Y+.02,.785,mat(rnd.choice([(.02,.02,.02),(.3,.12,.03),(.5,.4,.3)]),.2,.2),.006)); kind==0 and rnd.random()<.4 and lathe([(0,0),(.006,.004),(.004,.009),(0,.01)],mat((.95,.97,1),.02,0,trans=0,coat=1),X,Y-.014,.786,8)
        for x in np.arange(a+.3,b,.8): spot(x,y+.3,3.25,x,y+.3,.75,70,(1,.9,.72) if kind==0 else (.95,.98,1),28)
    P('Chandelier_03',0,3.4,2.15,0,1.1); light(0,3.4,2.3,1,1,45,(1,.82,.55)); light(0,1.4,3.25,4,1.5,35,(1,.88,.7)); customers([('Male_Adult_15','idle',0,5.4,0),('f','idle',-1.4,1.55,170),('Male_Adult_19','talk',1.5,1.5,190)]); plane(-1.6,2.6,1.6,3.15,6.42,atlas('boards.png',4,4,.4,1.0),11 if kind==0 else 12)
    if kind: panels(R,3,2,45,(.95,.98,1),1.0,.1,12)
    onside(-1,lambda:nichewall(kind),3.4,.3,1.6); onside(1,lambda:nichewall(kind),3.4,.3,1.6); fittings_(R)
def nichewall(kind):
    box(0,.0,.4,3.2,.3,.45,tex('dark_wood',.8),.004); 
    for i in range(4):
        z=.9+i*.42; box(0,0,z-.02,3.2,.28,z,mat((.72,.68,.6),.4) if kind<2 else mat((.5,.36,.16),.25,1)); tube(0,.26,z+.36,3.2,.26,z+.36,(1,.84,.56) if kind!=1 else (.9,.96,1),24,.005)
        for k in range(15):
            X=.12+k*.21
            if kind==0: lathe([(0,0),(.045,0),(.05,.02),(.035,.09),(.05,.15),(.03,.2),(0,.21)],mat((.55,.5,.44),.8),X,.13,z,14); lathe([(.037,.0),(.043,.004),(.037,.008)],brass(),X,.12,z+.12,18)
            elif kind==1: box(X-.05,.1,z,X+.05,.18,z+.1,mat((.75,.75,.74),.5),.004); box(X-.06,.07,z+.1,X+.06,.09,z+.13,mat(rnd.choice([(.02,.02,.02),(.35,.15,.04),(.6,.45,.2)]),.25,.3),.008)
            else: c=rnd.choice([(.75,.4,.08),(.5,.12,.03),(.85,.65,.3),(.6,.2,.25)]); h=rnd.uniform(.1,.2); GLASS.append(lathe([(0,0),(.04,0),(.04,h*.5),(.013,h*.64),(0,h*.64)],glass(c),X,.13,z,14)); lathe([(0,.005),(.033,.005),(.033,h*.4),(0,h*.4)],mat(c,.2,emit=.35),X,.13,z,12); lathe([(0,0),(.017,0),(.015,h*.3),(0,h*.32)],brass(),X,.13,z+h*.63,12)
def optics(): jewel(1)
def perfume():
    R=SH; shell(R,tex('marble_01',2.2,(.35,.3,.27),.08),tex('dark_wood',1.1,(.9,.75,.6)),mat((.04,.035,.03),.7)); 
    for s in (-1,0,1):
        x=s*1.95
        for i in range(6):
            z=.55+i*.34; box(x-.85,6.0,z-.018,x+.85,6.4,z,mat((.5,.36,.16),.25,1)); tube(x-.84,6.38,z+.3,x+.84,6.38,z+.3,(1,.66,.28),26,.006); X=x-.78
            while X<x+.78:
                n=rnd.randint(2,5); r=rnd.uniform(.024,.04); h=rnd.uniform(.1,.2); c=rnd.choice([(.75,.4,.08),(.5,.12,.03),(.85,.65,.3),(.6,.2,.25),(.25,.4,.35)]); g=glass(c); sq=rnd.random()<.5
                for k in range(n):
                    if X>x+.78: break
                    GLASS.append(box(X-r,6.12,z,X+r,6.12+r*1.4,z+h*.62,g,.006) if sq else lathe([(0,0),(r,0),(r,h*.3),(r*.8,h*.55),(r*.3,h*.64),(0,h*.64)],g,X,6.15,z,18)); box(X-r*.7,6.13,z+.01,X+r*.7,6.13+r*.9,z+h*.45,mat(c,.2,emit=.35),.003); lathe([(0,0),(r*.4,0),(r*.4,h*.2),(r*.25,h*.3),(0,h*.32)],brass(),X,6.15,z+h*.63,14); X+=r*2.35
                X+=.05
    for x in (-1.95,-.98,.98,1.95): box(x-(.02 if abs(x)<1 else 0)-.02,5.98,0,x+.02,6.45,2.7,tex('dark_wood',.8)) if abs(x)<1 else None
    box(-1.3,3.0,0,1.3,3.7,.9,tex('marble_01',1.5,(.3,.26,.24),.1),.01); tube(-1.3,2.99,.04,1.3,2.99,.04,(1,.6,.2),22)
    for i in range(5): P(['brass_vase_03','brass_goblets','brass_diya_lantern','jug_01','brass_vase_04'][i],-1.0+i*.5,3.35,.9,rnd.uniform(0,360),.9)
    for x in (-2.3,2.3): P('brass_vase_01',x,1.2,0,0,1.4); P('chinese_console_table',x*1.1,3.4,0,90 if x<0 else -90,.9)
    P('lantern_chandelier_01',0,3.35,2.2,0,1); light(0,3.35,2.25,.5,.5,50,(1,.65,.3)); [spot(x,2.6,3.25,x*.8,3.3,.9,60,(1,.78,.48),40) for x in (-1.4,0,1.4)]; [spot(x,4.2,3.25,x,6.2,1.2,60,(1,.76,.45),60) for x in (-2,0,2)]; light(0,1.5,3.2,4,1.5,22,(1,.75,.5)); customers([('Male_Adult_21','idle',.3,4.6,0),('f','talk',-.9,2.1,165)]); plane(-1.5,2.68,1.5,3.2,6.4,atlas('boards.png',4,4,.4,1.2),11)
    onside(-1,lambda:nichewall(2),3.2,.3,2.6); onside(1,lambda:nichewall(2),3.2,.3,2.6); fittings_(R)
def bookshop():
    R=SH; shell(R,tex('herringbone_parquet',1.6),mat((.2,.07,.06),.7),mat((.6,.57,.52),.8)); wd=tex('dark_wood',.9,(1.5,1.3,1.1))
    def case_(a,b,y,n=6):
        H=2.5; [box(x-.015,y,0,x+.015,y+.3,H,wd) for x in np.linspace(a,b,max(2,round((b-a)/.9)+1))]; xs=np.linspace(a,b,max(2,round((b-a)/.9)+1)); box(a,y+.28,0,b,y+.3,H,wd)
        for i in range(n+1):
            z=.1+i*(H-.1)/n; box(a,y,z-.025,b,y+.3,z,wd)
            if i<n: [books(p+.02,q-.02,y+.04,z,(H-.1)/n) for p,q in zip(xs,xs[1:])]
    case_(-2.95,2.95,6.1,7)
    for s in (-1,1):
        b=set(D.objects); case_(0,4.8,0,7); bpy.context.view_layer.update(); M=Matrix.Translation((s*2.65,.9 if s<0 else 5.7,0))@Matrix.Rotation(math.radians(90 if s<0 else -90),4,'Z')
        for o in set(D.objects)-b:
            if o.parent is None: o.matrix_world=M@o.matrix_world
    for y,x in ((1.5,-1.0),(1.5,1.1),(3.6,0)):
        P('WoodenTable_01',x,y,0,0,1.0); cov=atlas('books.png',4,4,.35)
        for i in range(5):
            for j in range(2): [box(x-.75+i*.34,y-.24+j*.26,.55+k*.028,x-.75+i*.34+.17,y-.24+j*.26+.23,.576+k*.028,cov,.002,idx=8+(i*3+j)%8) for k in range(rnd.randint(1,5))]
            box(x-.72+i*.34,y+.02,.7,x-.72+i*.34+.17,y+.045,.94,cov,.002,idx=8+i%8)
    P('mid_century_lounge_chair',1.9,4.6,0,140); P('ArmChair_01',-1.8,4.4,0,200); P('book_encyclopedia_set_01',0,3.6,.56) if False else None; [pendant(x,y,3.3,2.2,(.02,.16,.1),.2,p=52) for x,y in ((-1,1.5),(1.1,1.5),(0,3.6))]; light(0,3.2,3.2,4,4,150,(1,.86,.66)); [spot(x,4.6,3.25,x,6.2,1.4,70,(1,.82,.58),70) for x in (-2,0,2)]; customers([('m','idle',-1.4,2.8,60),('f','idle',1.3,5.2,20),('Male_Adult_15','talk',.7,2.6,210)]); P('wall_clock',0,6.05,2.72)
    fittings_(R)
def mobile():
    R=SH; shell(R,mat((.03,.03,.034),.12),mat((.05,.05,.06),.4),mat((.03,.03,.035),.6)); [screen(-2.85+i*1.45,1.1+j*.78,-1.52+i*1.45,1.76+j*.78,6.4,[9,7,6,8,4,7,9,6][i+4*j],2.6) for i in range(4) for j in range(2)]
    b0=mat((.75,.76,.78),.25)
    for y in (1.6,3.6):
        for x in (-1.5,1.5):
            box(x-1.05,y-.36,.86,x+1.05,y+.36,.9,tex('kitchen_wood',1.2,(1.3,1.2,1.1)),.01); [box(x+s*.9-.03,y-.3,0,x+s*.9+.03,y+.3,.86,b0,.01) for s in (-1,1)]
            for i in range(6): X=x-.85+i*.34; k=rnd.random(); o=box(X-.04,y-.2,1.0,X+.04,y-.19,1.165,mat((.01,.01,.012),.15),.008) if k<.6 else box(X-.12,y-.2,.98,X+.12,y-.19,1.15,mat((.01,.01,.012),.15),.008); plane(X-(.036 if k<.6 else .112),1.005 if k<.6 else .985,X+(.036 if k<.6 else .112),1.16 if k<.6 else 1.145,y-.2005-.002,atlas('boards.png',4,4,.1,3),rnd.choice([6,7,9,4])); cyl((X,y-.17,.9),(X,y-.19,1.03),.008,steel())
            P('classic_laptop',x+.5,y+.12,.9,180+rnd.uniform(-10,10),.55) if y>3 else P('Camera_01',x-.3,y+.1,.9,200,.9); tube(x-1.05,y-.37,.875,x+1.05,y-.37,.875,(.1,.7,1),16)
    for x in (-2,-.67,.67,2): tube(x,.4,3.27,x,6.4,3.27,(.55,.8,1),24,.015)
    light(0,3,3.2,5,5,120,(.75,.87,1)); counter(-1,1,5.3,.55,1.0,b0,mat((.85,.85,.86),.15),(1,.1,.5)); customers([('Male_Adult_15','idle',0,6.0,0),('Male_Adult_19','idle',-1.2,2.5,10),('f','idle',1.7,2.6,5),('m','talk',.2,4.5,180)]); [plane(-2.99+.0,1,-2.98,2,3,b0) for _ in ()]
    [onside(sd,lambda:([box(0,0,.7+i*.36,3.6,.25,.72+i*.36,mat((.7,.72,.75),.2)) for i in range(5)],[tube(0,.23,.75+i*.36,3.6,.23,.75+i*.36,(.4,.75,1) if sd<0 else (1,.15,.6),20,.005) for i in range(5)],[box(.05+k*.15,.08,.72+i*.36,.05+k*.15+rnd.uniform(.07,.12),.13,.72+i*.36+rnd.uniform(.12,.24),atlas('labels.png',8,8),.004,idx=rnd.randrange(64)) for i in range(5) for k in range(23) if rnd.random()<.9]),3.6,.28,1.2) for sd in (-1,1)]; fittings_(R)
def barber():
    R=SH; shell(R,tex('checkered_pavement_tiles',1.4,(1,1,1),.15),mat((.5,.47,.42),.6),mat((.55,.53,.5),.8),back=tex('long_white_tiles',1.0,(.95,.93,.9),.12)); wd=tex('dark_wood',.8,(1.4,1.2,1))
    for x in (-1.9,0,1.9):
        box(x-.75,5.95,.8,x+.75,6.45,.86,tex('marble_01',1.2,rough=.12),.006); box(x-.7,6.05,.3,x+.7,6.45,.8,wd); box(x-.55,6.42,1.1,x+.55,6.46,2.2,brass(),.01); box(x-.5,6.405,1.15,x+.5,6.42,2.15,mat((.9,.9,.9),.01,1),0); [tube(x+s*.58,6.38,1.15,x+s*.58,6.38,2.15,(1,.88,.68),30,.014) for s in (-1,1)]; P('BarberShopChair_01',x,4.7,0,180); stock(x-.7,x-.2,6.1,.86,.24,'clean',1); lathe([(0,0),(.04,0),(.04,.15),(0,.15)],mat((.1,.5,.8),.1,coat=1),x+.4,6.2,.86)
        light(x,6.0,1.7,1,.8,30,(1,.9,.74),rot=(-90,0,0)); P('metal_trash_can',x+.9,6.1,0,0,.3) if False else None
    for i in range(3): P('sofa_02' if i==1 else 'GreenChair_01',-1.6+i*1.5,1.2,0,180 if i==1 else 170)
    P('modern_coffee_table_01',0,2.2,0,0,.8); person('Male_Adult_19_sit_0',0,4.72,.12,0); customers([('Male_Adult_08','talk',.55,5.05,60),('Male_Adult_15','idle',-1.9,5.45,180)]); panels(R,3,2,70,(1,.94,.84),.6,.6,7); [frame(-2.9+.6+i*.9,2.7,.4,.5,6.44,i) for i in range(6)]; plant(2.6,1.1)
    onside(1,lambda:(box(.2,.0,1.0,2.0,.03,2.1,brass(),.01),box(.25,-.004,1.05,1.95,.0,2.05,mat((.9,.9,.9),.01,1),0),box(.1,-.35,.8,2.1,.02,.84,tex('marble_01',1.2,rough=.12)),stock(.2,1.9,-.25,.84,.3,'clean',1),split(1.1,.02,2.5)),2.3,.04,3.0); onside(-1,lambda:([frame(.4+i*.75,1.75,.5,.65,0,i+7) for i in range(5)],sconce(.1,.02,1.9),sconce(3.6,.02,1.9)),3.9,.04,1.0); fittings_(R)
def juice():
    R=SH; shell(R,tex('terrazzo_tiles',1.6,(1.05,1,.92),.15),mat((.75,.42,.05),.5),mat((.65,.62,.55),.8),back=tex('long_white_tiles',.8,(1,1,.95),.1)); counter(-2.6,2.2,3.6,.7,1.05,mat((.06,.32,.12),.35),steel(),(1,.8,.1)); case(-2.6,1.0,3.62,.6,1.08,1.6,e=16,shelves=1); F=['food_apple_01','food_lime_01','lemon','food_pomegranate_01','food_avocado_01','food_kiwi_01','food_pears_asian_01','bananas']
    for lv in (1.08,1.345):
        for i in range(8): X=-2.35+i*.44; f=F[(i+(3 if lv>1.2 else 0))%8]; [P(f,X+rnd.uniform(-.14,.14),3.9+rnd.uniform(-.14,.14),lv+(k//(9 if f!='bananas' else 2))*.06,rnd.uniform(0,360),.9 if f!='bananas' else .5) for k in range(22 if f!='bananas' else 5)]
    for i in range(4): plane(-2.75+i*1.4,2.45,-1.42+i*1.4,3.1,6.42,atlas('boards.png',4,4,.35,1.8),2)
    box(-2.8,5.9,0,2.8,6.45,.9,steel(),.01)
    for i in range(6): X=-2.4+i*.5; box(X-.1,6.0,.9,X+.1,6.25,1.1,black(),.01); GLASS.append(lathe([(0,0),(.07,0),(.09,.28),(.085,.28)],glass(),X,6.12,1.1)); lathe([(0,.01),(.066,.01),(.078,.17),(0,.17)],mat(rnd.choice([(.9,.35,.02),(.8,.05,.08),(.5,.7,.08),(.95,.65,.05)]),.3),X,6.12,1.1)
    for i in range(2): z=1.75+i*.33; box(-2.8,6.1,z-.02,2.8,6.42,z,steel()); stock(-2.7,2.7,6.15,z,.3,'drinks',1)
    for x,y in ((-1.7,1.6),(.2,1.3),(2,1.8)):
        P('bar_chair_round_01',x-.45,y,0,0); P('bar_chair_round_01',x+.45,y,0,0); lathe([(0,1.02),(.3,1.02),(.3,1.05),(0,1.05)],mat((.9,.9,.88),.2),x,y,0,32); cyl((x,y,0),(x,y,1.02),.03,steel()); lathe([(0,0),(.22,0),(.22,.02),(0,.03)],steel(),x,y,0)
    panels(R,3,3,60,(1,.96,.88),.9,.2,9); customers([('Male_Adult_08','idle',1.5,4.9,0),('m','idle',.7,2.8,190),('f','talk',-.9,2.6,175)]); tube(-2.9,6.38,2.4,2.9,6.38,2.4,(1,.4,.05),24)
    onside(1,lambda:fridge(0,2.0,0,sign=(1,.5,.05)),2.0,.64,2.4); onside(-1,lambda:([plane(.1+i*1.4,1.35,1.35+i*1.4,2.0,0,atlas('boards.png',4,4,.4,1.3),2) for i in range(2)],split(1.5,.02,2.5),tube(0,0,2.3,3.0,0,2.3,(.3,1,.2),22)),3.0,.02,.8); fittings_(R)
def furniture():
    R=SH; shell(R,tex('laminate_floor_02',2.2),mat((.6,.56,.5),.8),mat((.7,.68,.65),.8),back=mat((.12,.17,.16),.7)); skirting(R,mat((.8,.79,.77),.4)); P('sofa_03',-1.2,5.4,0,0); P('modern_coffee_table_02',-1.1,4.1,0,0,.8); P('mid_century_lounge_chair',.9,4.4,0,-60); P('modern_wooden_cabinet',1.9,6.0,0,0,.8); P('television_02',1.9,6.0,.55) if False else screen(1.3,.75,2.5,1.45,6.2,7); P('dining_table',1.6,2.2,0,0,.85); [P('dining_chair_02',1.6+x,2.2+y,0,r) for x,y,r in ((-.5,-.75,180),(.5,-.75,180),(-.5,.75,0),(.5,.75,0))]; P('modern_arm_chair_01',-1.9,1.7,0,150); P('side_table_01',-1.0,1.5,0,0); P('desk_lamp_arm_01',-1.0,1.5,.55,30,.7); P('ceramic_vase_01',1.6,2.2,.75); P('ornate_mirror_01',-2.7,6.4,.9,0,1.4); [frame(-1.9+i*.8,1.75,.5,.7,6.44,i) for i in range(3)]; plant(-2.6,4.2); plant(2.6,4.4); box(-2.6,3.3,0,.3,5.95,.012,tex('floral_jacquard',.9,(1.1,.9,.8)),0)
    for x,y in ((-1.2,4.4),(1.6,2.2),(-1.8,1.6)): hang('modern_ceiling_lamp_01',x,y,3.3); spot(x,y,2.4,x,y,0,90,(1,.8,.55),110)
    light(0,3,3.25,5,5,150,(1,.92,.82)); [spot(x,5,3.25,x,6.4,1.4,70,(1,.86,.66),60) for x in (-2,0,2)]; customers([('Male_Adult_15','talk',.3,3.1,200),('f','idle',-.4,3.0,150)])
    onside(-1,lambda:([frame(.5+i*1.0,1.8,.7,.7,0,i+1) for i in range(3)],[sconce(1.0+i*1.0,.02,1.8) for i in range(2)]),3.2,.04,2.2); onside(1,lambda:(P('Shelf_01',.6,.16,0,0),P('painted_wooden_cabinet_02',1.9,.4,0,0,.85),frame(3.0,1.7,.6,.8,.26,6)),3.5,.32,3.0); fittings_(R)
def dental():
    R=SH; shell(R,tex('terrazzo_tiles',2,(1.15,1.15,1.15),.12),mat((.8,.84,.85),.5),mat((.8,.8,.8),.8),back=mat((.1,.42,.52),.5)); tileceil(R); panels(R,3,3,62,(.95,.98,1),.55,.55,8); counter(-1.8,1.2,4.6,.7,1.1,mat((.85,.86,.87),.2),mat((.1,.42,.52),.2),(.4,.9,1)); screen(-.9,1.18,-.4,1.46,4.95,5); plane(-1.6,1.9,1.6,2.9,6.48,atlas('boards.png',4,4,.4,.9),10); [P('modern_arm_chair_01',x,y,0,r,.85) for x,y,r in ((-2.4,1.5,90),(-2.4,2.6,90),(2.4,1.5,-90),(2.4,2.6,-90))]; P('coffee_table_round_01',0,1.9,0,0,.7); P('ceramic_vase_03',0,1.9,.34); plant(-2.6,3.8); plant(2.6,3.8); P('medical_box',.7,4.9,1.1,180); [cyl((-1.5+i*.02,4.9,1.1),(-1.5+i*.02,4.9,1.25),.004,steel()) for i in range(3)]; customers([('f','idle',-.4,5.6,0),('Male_Adult_19','idle',.6,3.8,180)]); person('Male_Adult_15_sit_1',-2.35,1.5,0,90); GLASS.append(box(1.6,4.3,0,1.62,6.5,2.6,glass((.8,.95,1)),0)); P('drawer_cabinet',2.4,6.2,0,0,.9); tube(-3,6.45,3.0,3,6.45,3.0,(.5,.92,1),20)
    onside(-1,lambda:([frame(.6+i*1.1,1.8,.8,.55,0,i+3,(.6,.6,.6)) for i in range(2)],door(3.6,.0,(.1,.35,.42)),split(1.2,.02,2.45)),4.2,.04,1.0); onside(1,lambda:([frame(.9+i*1.1,1.8,.8,.55,0,i+9,(.6,.6,.6)) for i in range(2)],P('wall_clock',2.9,-.02,1.9)),3.4,.04,.9); fittings_(R)
def parts():
    R=SH; shell(R,tex('concrete_floor_worn_001',3),mat((.35,.35,.34),.7),mat((.14,.14,.14),.8)); lv=[.15,.6,1.0,1.4,1.8,2.2]; ms=mat((.05,.12,.3),.4,.4); [shelf(a,a+1.9,6.0,.45,lv,'parts',ms) for a in (-2.95,-.95,1.05)]
    for s in (-1,1):
        b=set(D.objects); 
        for j in range(3): [cars_tyre(.35+i*.23,.3,.25+j*.78) for i in range(17)]; box(0,.0,.2+j*.78,4.2,.06,.25+j*.78,ms); box(0,.55,.2+j*.78,4.2,.6,.25+j*.78,ms)
        [box(x,.0,0,x+.05,.6,2.6,ms) for x in (0,2.1,4.2)]; bpy.context.view_layer.update(); M=Matrix.Translation((s*2.35,.9 if s<0 else 5.1,0))@Matrix.Rotation(math.radians(90 if s<0 else -90),4,'Z')
        for o in set(D.objects)-b:
            if o.parent is None: o.matrix_world=M@Matrix.Translation((0,-.6,0))@o.matrix_world if False else M@o.matrix_world
        break
    counter(-1.4,1.4,4.4,.6,1.0,mat((.75,.55,.03),.4),steel()); P('CashRegister_01',.9,4.7,1.0,180,.6); stock(-1.3,.3,4.5,1.0,.25,'parts',1); P('metal_tool_chest',.4,2.9,0,170); P('old_military_compressor',2.2,2.0,0,20,.9); P('metal_jerrycan',1.3,1.2,0,30); P('drill_press_01',2.5,4.8,0,-90); P('tool_cart',-.7,2.2,0,15); P('metal_toolbox',-.6,1.0,0,-20); P('oil_tin',-.2,1.1,0,0); [cars_tyre(1.1,1.4+.0,.0+k*.2,lie=True) for k in range(4)] if False else [cars_tyre(.9,1.7,k*.205,lie=True) for k in range(5)]; plane(-1.6,2.5,1.6,3.15,6.42,atlas('boards.png',4,4,.4,1.2),14); [box(x-.6,y-.04,3.2,x+.6,y+.04,3.26,mat((1,.97,.9),.4,emit=20),0) or light(x,y,3.18,1.2,.1,60,(1,.95,.86)) for x in (-1.4,1.4) for y in (1.4,3.2,5)]; customers([('Male_Adult_08','idle',.1,5.4,0),('m','talk',-.3,3.4,190)])
    onside(1,lambda:shelf(0,3.8,0,.45,lv,'parts',mat((.05,.12,.3),.4,.4)),3.8,.47,1.0); fittings_(R)
def flowers():
    R=SH; shell(R,tex('patterned_concrete_wall',2) if False else tex('concrete_floor_worn_001',2.6),tex('brick_wall_10',1.8,(1.1,1,.95)),mat((.05,.07,.06),.8)); wd=tex('kitchen_wood',1)
    def bouquet(x,y,z,s,c):
        lathe([(0,0),(.08*s,0),(.11*s,.22*s),(.105*s,.22*s)],mat(rnd.choice([(.6,.6,.62),(.1,.12,.12),(.5,.2,.12)]),.35,.4),x,y,z,20); gm=mat((.05,.16,.04),.6); pm=[mat(tuple(min(1,q*rnd.uniform(.7,1.2)) for q in c),.6,sheen=.3) for _ in range(3)]
        for i in range(26):
            a=rnd.uniform(0,6.28); q=rnd.random()**.6*.2*s; X,Y,Z=x+math.cos(a)*q,y+math.sin(a)*q,z+(.42+.12*rnd.random()-.25*(q/s)**1.2)*s; cyl((x+math.cos(a)*q*.3,y+math.sin(a)*q*.3,z+.15*s),(X,Y,Z),.003,gm,5); k='fl'
            if k not in MESH:
                pr=[]; bm=bmesh.new()
                for ring,(n,r,h,t) in enumerate(((7,.03,.0,.5),(6,.022,.008,.9),(5,.013,.014,1.25))):
                    for p in range(n):
                        A=p/n*math.tau+ring*.4; d=Vector((math.cos(A),math.sin(A),0)); u=Vector((-math.sin(A),math.cos(A),0)); up=Vector((0,0,1)); o=Vector((0,0,h)); v=[bm.verts.new(o+d*.003-u*.004),bm.verts.new(o+d*.003+u*.004),bm.verts.new(o+d*r*math.cos(t*.7)*.7+u*r*.55+up*r*math.sin(t)*.7),bm.verts.new(o+d*r*math.cos(t)+up*r*math.sin(t)*1.1),bm.verts.new(o+d*r*math.cos(t*.7)*.7-u*r*.55+up*r*math.sin(t)*.7)]; bm.faces.new(v)
                me=D.meshes.new('fl'); bm.to_mesh(me); bm.free(); MESH[k]=me
            o=obj(MESH[k],None,X,Y,Z,r=rnd.uniform(0,360),s=s*rnd.uniform(1.1,1.7)); (MESH[k].materials.append(pm[0]) if not MESH[k].materials else None); o.material_slots[0].link='OBJECT'; o.material_slots[0].material=rnd.choice(pm)
    COL=[(.8,.05,.1),(.9,.35,.5),(.95,.75,.1),(.85,.8,.75),(.45,.12,.6),(.95,.4,.08),(.9,.55,.65)]
    for k,(y,z) in enumerate(((5.0,.35),(5.45,.8),(5.95,1.25))): box(-2.8,y,0,1.6,y+.45,z,wd,.008); [bouquet(-2.55+i*.46,y+.22,z,1.0,rnd.choice(COL)) for i in range(9)]
    for i in range(5): bouquet(-2.4+i*.55,1.2+rnd.uniform(-.1,.1),0,1.35,rnd.choice(COL))
    counter(.9,2.6,3.6,.7,.95,wd,tex('dark_wood',.8,(1.5,1.3,1.1))); bouquet(1.3,3.9,.95,.8,COL[1]); P('CashRegister_01',2.2,3.95,.95,180,.6); P('standing_chalkboard_01',1.8,1.4,0,-20); [P(p,x,y,0,rnd.uniform(0,360),s) for p,x,y,s in (('potted_plant_01',-2.5,3.0,1.1),('potted_plant_02',-1.4,3.2,1),('potted_plant_01',2.6,5.6,1.3),('potted_plant_02',2.0,5.9,1))]; [P('potted_plant_04',2.0+rnd.uniform(-.6,.6),6.2,1.0+.0,0) for _ in ()]; [pendant(x,y,3.3,2.1,(.05,.05,.05),.18,p=46) for x,y in ((-2,1.4),(-.4,1.4),(1.6,3.9))]; [spot(x,3.6,3.25,x,5.6,.9,90,(1,.92,.8),75) for x in (-2.2,-.6,1.0)]; light(0,3,3.25,4,4,60,(1,.9,.76)); customers([('f','idle',1.7,4.8,0),('Male_Adult_21','idle',-.1,2.7,170)]); [hang('caged_hanging_light',0,4.4,3.3)] if False else None
    onside(1,lambda:([box(0,0,.6+i*.55,2.0,.35,.63+i*.55,wd) for i in range(4)],[P(rnd.choice(['potted_plant_04','ceramic_vase_01','ceramic_vase_02','ceramic_vase_04','planter_pot_clay','ceramic_vase_03']),.2+k*.32,.17,.63+i*.55,rnd.uniform(0,360)) for i in range(4) for k in range(6)]),2.0,.37,1.8); onside(-1,lambda:([frame(.5+i*.9,2.1,.6,.6,0,5) for i in range(3)],tube(0,0,2.7,3.4,0,2.7,(1,.2,.55),20)),3.4,.04,1.2); fittings_(R)
def fashion():
    R=SH; shell(R,tex('marble_01',2.4,(1,1,1),.1),mat((.62,.59,.55),.7),mat((.7,.68,.65),.8),back=mat((.05,.05,.055),.4)); br=brass()
    for a,b in ((-2.8,-1.0),(1.0,2.8)): rail(a,b,6.05,1.9,None,(.7,1.1),stand=False); box(a-.05,5.8,2.05,b+.05,6.45,2.08,tex('dark_wood',.8,(1.5,1.3,1.1))); tube(a,5.85,2.04,b,5.85,2.04,(1,.86,.62),22); [stack(x,6.1,2.09,4) for x in np.arange(a+.2,b,.36)]; box(a-.05,5.8,.3,b+.05,6.45,.33,tex('dark_wood',.8,(1.5,1.3,1.1))); [box(x-.13,5.95,.33,x+.13,6.25,.45,mat(rnd.choice([(.8,.79,.77),(.05,.05,.05),(.6,.4,.25)]),.5),.004) for x in np.arange(a+.2,b,.32)]
    plane(-.85,.4,.85,2.4,6.48,atlas('boards.png',4,4,.35,.7),12); rail(-2.6,-1.2,3.7,1.5); rail(1.2,2.6,3.7,1.5,slug='denim_fabric'); 
    for x in (-.55,.55): box(x-.5,3.4,0,x+.5,4.1,.75,mat((.8,.79,.77),.25),.01); [stack(x-.32+i*.32,3.75,.75,rnd.randint(4,8)) for i in range(3)]
    box(-2.7,.6,0,2.7,1.5,.12,mat((.8,.79,.77),.2),.01); tube(-2.7,.59,.02,2.7,.59,.02,(1,.7,.4),20); [mannequin(x,1.05,rnd.uniform(-30,30),c,L,.12,sl) for x,c,L,sl in ((-2.1,(.03,.03,.035),1.35,'cotton_jersey'),(-.8,(.45,.07,.09),1.2,'velour_velvet'),(.6,(.72,.68,.6),.75,'cotton_jersey'),(2.0,(.07,.12,.25),.8,'denim_fabric'))]; [spot(x,2.0,3.25,x,1.05,1.2,85,(1,.88,.7),45) for x in (-2.1,-.8,.6,2)]; [spot(x,4.6,3.25,x,6.1,1.3,85,(1,.88,.7),60) for x in (-2,0,2)]; light(0,3,3.25,4,4,95,(1,.93,.85)); [spot(x,2.8,3.25,x,3.75,1,55,(1,.9,.74),50) for x in (-1.9,0,1.9)]; customers([('f','idle',-.3,5.0,160),('Male_Adult_15','idle',1.6,2.6,30)]); P('Ottoman_01',0,2.6,0,0)
    [onside(sd,lambda:(rail(0,3.4,.3,1.75,None,(.65,1.1),stand=False,slug=sl),box(-.05,.0,2.05,3.45,.6,2.08,tex('dark_wood',.8,(1.5,1.3,1.1))),tube(0,.05,2.04,3.4,.05,2.04,(1,.86,.62),22),[stack(.2+k*.36,.3,2.09,4) for k in range(9)],[box(.05+k*.34,.15,.0,.3+k*.34,.5,.13,mat(rnd.choice([(.8,.79,.77),(.05,.05,.05),(.6,.4,.25)]),.5),.004) for k in range(10)]),3.4,.6,2.0) for sd,sl in ((-1,'cotton_jersey'),(1,'velour_velvet'))]; fittings_(R)
# ------------------------------------------------------------------ flats
def flat(floor,wall,ceil=(.75,.73,.7),back=None): shell(FL,floor,wall,mat(ceil,.8),back=back); skirting(FL,mat((.75,.73,.7),.4))
def living():
    flat(tex('laminate_floor_02',2.2),mat((.5,.46,.4),.8),back=mat((.1,.14,.15),.7)); P('sofa_03',-.5,4.0,0,0,.95); box(-1.9,2.0,0,1.2,3.6,.012,tex('floral_jacquard',.8),0); P('modern_coffee_table_01',-.4,2.75,0,0); P('potted_plant_01',1.9,4.1); [frame(-1.3+i*.7,1.75,.45,.6,4.55,i) for i in range(3)]; P('side_table_01',1.35,4.1); P('desk_lamp_arm_01',1.35,4.1,.55,20,.7); light(1.3,4.0,1.25,.2,.2,22,(1,.7,.4)); hang('modern_ceiling_lamp_01',-.3,2.6,2.8); spot(-.3,2.6,1.95,-.3,2.6,0,45,(1,.76,.48),140); light(0,2.3,2.75,2,2,32,(1,.8,.58)); P('modern_wooden_cabinet',-2.0,2.4,0,90,.7); P('tea_set_01',-.4,2.75,.39); person('Male_Adult_15_sit_0',.1,3.85,0,0)
    onside(-1,lambda:([frame(.6,1.6,.9,.6,0,3)],split(2.2,.02,2.2)),3.2,.04,.8,4.6); onside(1,lambda:(door(.9,0),frame(2.2,1.6,.6,.8,0,5)),3.0,.04,.8,4.6)
def majlis():
    flat(tex('dirty_carpet',2,(1.4,.5,.45)),mat((.55,.45,.32),.8),back=tex('floral_jacquard',.8,(.9,.75,.5))); cushions(-2.2,2.2,3.75,(.3,.05,.06)); 
    for s in (-1,1):
        b=set(D.objects); cushions(0,3.0,0,(.3,.05,.06)); bpy.context.view_layer.update(); M=Matrix.Translation((s*1.55,.6 if s<0 else 3.6,0))@Matrix.Rotation(math.radians(90 if s<0 else -90),4,'Z')
        for o in set(D.objects)-b: o.matrix_world=M@o.matrix_world
    P('chinese_tea_table',0,2.2,0,0,.9); P('tea_set_01',0,2.2,.45); P('brass_pot_01',.3,2.0,.45,0,.8); P('Chandelier_03',0,2.3,1.75,0,1); light(0,2.3,1.95,.7,.7,42,(1,.76,.46)); [frame(-1.1+i*1.1,1.75,.6,.45,4.54,i+3,(.5,.35,.1)) for i in range(3)]; curtain(-2.28,-1.5,.12,.05,2.6,(.3,.06,.05)); curtain(1.5,2.28,.12,.05,2.6,(.3,.06,.05)); light(0,2.3,2.75,2.5,2.5,26,(1,.82,.6)); P('brass_vase_02',-1.9,4.2,.0)
    onside(-1,lambda:[frame(.5+i*1.1,1.75,.6,.45,0,i+6,(.5,.35,.1)) for i in range(3)],3.3,.04,.6,4.6); onside(1,lambda:([frame(.5+i*1.1,1.75,.6,.45,0,i+10,(.5,.35,.1)) for i in range(2)],split(2.7,.02,2.2)),3.4,.04,.6,4.6)
def bedroom():
    flat(tex('laminate_floor_02',2.2,(.8,.75,.7)),mat((.34,.3,.34),.8),back=mat((.2,.13,.16),.8)); box(-1.0,2.4,.1,1.0,4.45,.42,tex('dark_wood',1,(1.3,1.1,1)),.03); box(-.95,2.45,.42,.95,4.35,.62,mat((.75,.73,.7),.9),.06); box(-1.0,2.38,.5,1.0,3.75,.68,tinted(.9,'velour_velvet',.5),.07,col=(.12,.2,.3)); [box(x-.32,3.85,.62,x+.32,4.3,.8,mat((.8,.78,.75),.95),.07) for x in (-.5,.5)]; box(-1.05,4.4,.1,1.05,4.52,1.25,tinted(.9,'velour_velvet',.4),.05,col=(.3,.22,.18)); [P('ClassicNightstand_01',x,4.2) for x in (-1.45,1.45)]; [lathe([(0,0),(.06,0),(.05,.02),(.02,.05),(.03,.2),(.01,.26)],mat((.7,.6,.45),.4),x,4.2,.7) and lathe([(.08,0),(.13,0),(.09,.2),(.085,.2)],mat((1,.72,.42),.8,emit=4),x,4.2,.95,24) and light(x,4.0,1.05,.15,.15,14,(1,.68,.36)) for x in (-1.45,1.45)]; P('Shelf_01',-2.0,2.2,0,90,.9); frame(0,1.8,1.1,.6,4.54,2); curtain(-2.28,-1.3,.12,.05,2.6,(.25,.2,.3)); curtain(1.5,2.28,.12,.05,2.6,(.25,.2,.3)); light(0,2.3,2.75,1.5,1.5,10,(1,.75,.5)); P('Ottoman_01',.2,1.7)
    onside(1,lambda:(P('painted_wooden_cabinet_02',.7,.35,0,0,.85),frame(2.0,1.6,.5,.7,.36,7)),2.6,.4,1.6,4.6); onside(-1,lambda:split(1.0,.02,2.2),2,.04,2.4,4.6)
def kitchen():
    flat(tex('large_grey_tiles',2,(1.05,1,.95),.2),mat((.7,.68,.62),.6),back=tex('long_white_tiles',.8,(1,1,1),.1)); m=mat((.14,.22,.2),.35); box(-2.2,3.95,.08,.9,4.55,.88,m,.004); box(-2.22,3.92,.88,.92,4.58,.92,tex('marble_01',1.4,rough=.12),.004); [box(-2.18+i*.62,3.935,.12,-1.6+i*.62,3.95,.84,m,.006) and box(-1.98+i*.62,3.915,.74,-1.8+i*.62,3.935,.755,brass()) for i in range(5)]; [box(-2.2+i*.62,4.2,1.5,-1.6+i*.62,4.55,2.3,m,.006) for i in range(5) if i!=3]; tube(-2.2,4.3,1.49,.9,4.3,1.49,(1,.85,.62),24); box(.98,3.85,0,1.75,4.55,1.95,steel(),.015); box(1.34,3.84,.3,1.36,3.85,1.6,black()); P('electric_stove',-.04,4.2,0,0,1.02); stock(-2.1,-1.2,4.25,.92,.3,'grocery',1); P('vintage_electric_kettle',-.9,4.25,.92,30,.7); P('wooden_cutting_board',.5,4.15,.92,20); P('dining_table',-.2,1.9,0,0,.7); [P('dining_chair_02',-.2+x,1.9+y,0,r) for x,y,r in ((-.45,-.65,180),(.45,-.65,180),(-.45,.65,0),(.45,.65,0))]; P('wooden_bowl_01',-.2,1.9,.62); [P('food_apple_01',-.2+rnd.uniform(-.08,.08),1.9+rnd.uniform(-.08,.08),.66+.03*i,rnd.uniform(0,360)) for i in range(5)]; pendant(-.2,1.9,2.8,1.65,(.4,.2,.05),.2,p=40); light(0,3.2,2.75,2.5,1,55,(1,.94,.84)); customers([('f','idle',-1.0,3.45,175)])
    onside(-1,lambda:(door(2.2,0,(.6,.58,.54)),frame(.9,1.6,.5,.6,0,5),P('wall_clock',1.45,-.02,2.0)),2.8,.04,.7,4.6); onside(1,lambda:([box(0,0,1.2+i*.4,1.6,.24,1.23+i*.4,tex('kitchen_wood',.8)) for i in range(3)],[stock(.05,1.55,.04,1.23+i*.4,.34,'grocery',1,.7) for i in range(3)]),1.6,.26,1.6,4.6)
def gamer():
    flat(mat((.05,.05,.055),.4),mat((.06,.05,.09),.7),(.05,.05,.06)); box(-1.6,3.8,.72,1.6,4.5,.76,black(),.006); [box(x,3.9,0,x+.05,4.45,.72,black()) for x in (-1.55,1.5)]; screen(-.85,.95,.0,1.45,4.25,9,3); screen(.05,.95,.9,1.45,4.25,4,2.4); screen(-1.5,1.6,-.3,2.25,4.5,7,1.8); P('gaming_console',1.2,4.1,.76); box(1.05,3.95,.76+.1,1.45,4.4,1.3,mat((.03,.03,.035),.2),.01); [tube(1.1,3.94,.9+i*.13,1.4,3.94,.9+i*.13,c,30,.01) for i,c in enumerate(((1,.05,.5),(.4,.1,1),(.05,.8,1)))]; box(-.6,3.85,.76,.5,4.0,.785,black(),.004); [box(-.58+i*.05,3.87,.785,-.54+i*.05,3.9,.79,mat(((i*37%10)/10,.2,1-(i*37%10)/10),.4,emit=6),0) for i in range(21)]; tube(-2.25,4.55,2.72,2.25,4.55,2.72,(1,.05,.5),26); tube(-2.27,.3,2.72,-2.27,4.5,2.72,(.1,.5,1),26); tube(2.27,.3,2.72,2.27,4.5,2.72,(.5,.1,1),26); P('mid_century_lounge_chair',-.1,3.0,0,180,.9); person('Male_Adult_15_sit_1',-.1,3.05,0,180); shelf(1.0,2.1,4.3,.25,[1.55,1.9,2.25],None,black()); books(1.05,1.6,4.34,1.55,.3); books(1.3,2.05,4.34,1.9,.3); light(0,2,2.7,2,2,7,(.7,.4,1)); P('sofa_02',-1.7,1.7,0,90,.8); [frame(1.0+i*.55,1.15,.4,.3,4.55,i) for i in range(2)]; light(0,3.9,1.3,1.6,.5,12,(.4,.7,1),rot=(-90,0,0))
    onside(-1,lambda:[frame(.5+i*.8,1.6,.55,.8,0,[4,12,14][i]) for i in range(3)],2.6,.04,1.0,4.6); onside(1,lambda:(door(.8,0,(.04,.04,.045)),frame(2.0,1.6,.6,.85,0,4)),2.6,.04,1.0,4.6)
def dining():
    flat(tex('herringbone_parquet',1.6),mat((.42,.45,.38),.8)); P('dining_table',0,2.5,0,0,1); [P('dining_chair_02',x,2.5+y,0,r) for x in (-.7,0,.7) for y,r in ((-.95,180),(.95,0))]; P('vintage_cabinet_01',0,4.25,0,0,.85); P('Chandelier_03',0,2.5,1.75); light(0,2.5,1.9,.6,.6,52,(1,.76,.46)); P('ceramic_vase_02',0,2.5,.88); [lathe([(0,0),(.12,.01),(.13,.02),(0,.012)],mat((.85,.84,.8),.15),x,2.5+y,.88,28) for x in (-.7,0,.7) for y in (-.45,.45)]; [frame(x,1.7,.5,.65,4.54,i) for i,x in enumerate((-1.75,1.75))]; plant(-1.9,3.9,.9); light(0,2,2.75,2.5,2.5,30,(1,.86,.66)); person('Female_Adult_10_sit_0',.7,3.45,0,0); person('Male_Adult_19_sit_0',-.7,3.45,0,0)
    onside(-1,lambda:([frame(.9+i*1.2,1.7,.8,.6,0,i+8) for i in range(2)],[sconce(1.5,.02,1.8)]),3.2,.04,.9,4.6); onside(1,lambda:(P('chinese_commode',0,0) if False else P('modern_wooden_cabinet',1.4,.22,0,0,.75),frame(1.4,1.6,.9,.6,.4,3)),2.8,.44,1.2,4.6)
def study():
    flat(tex('dark_wood',1.6,(1.4,1.2,1)),mat((.1,.13,.1),.7)); wd=tex('dark_wood',.8,(1.4,1.2,1)); [box(x-.015,4.2,0,x+.015,4.55,2.6,wd) for x in np.linspace(-2.25,2.25,6)]
    for i in range(7): z=.1+i*.36; box(-2.25,4.2,z-.025,2.25,4.55,z,wd); [books(a+.02,a+.88,4.25,z,.36) for a in np.arange(-2.25,2.2,.9)]
    P('metal_office_desk',0,2.9,0,0,.85); P('desk_lamp_arm_01',-.6,2.9,.67,30,.8); light(-.45,2.8,1.25,.15,.15,18,(1,.75,.42)); P('classic_laptop',.1,2.95,.67,180,.6); P('ArmChair_01',1.6,1.8,0,-130); P('WoodenChair_01',0,3.6) if False else P('dining_chair_02',0,3.6); P('vintage_grandfather_clock_01',-2.0,2.6,0,70,.9); light(0,2.4,2.75,2,2,34,(1,.8,.54)); box(-1.3,1.0,0,1.5,2.4,.012,tex('floral_jacquard',.8,(1,.6,.5)),0); person('Male_Adult_08_sit_0',0,3.5,0,0); P('mantel_clock_01',.6,3.1,.67,20,.6)
    onside(-1,lambda:(frame(1.0,1.6,.7,.9,0,2)),2.0,.04,.5,4.6); onside(1,lambda:(door(2.2,0,(.12,.07,.04)),frame(.8,1.6,.6,.8,0,7)),2.8,.04,1.0,4.6)
def oldtv():
    flat(tex('checkered_pavement_tiles',1.4,(.9,.85,.75),.3),mat((.35,.42,.4),.8)); P('vintage_day_bed',-1.0,3.95,0,0,.95); P('Television_01',1.4,4.0,.5); box(.9,3.7,0,1.9,4.4,.5,tex('dark_wood',.8,(1.3,1.1,1)),.01); plane(1.2,.62,1.55,.88,3.75,atlas('boards.png',4,4,.2,5),8); light(1.3,3.5,.8,.4,.3,10,(.5,.7,1),rot=(-90,0,0)); P('CoffeeTable_01',-.4,2.4,0,0,.8); P('painted_wooden_cabinet',-1.9,2.0,0,90,.9); P('ceiling_fan',0,2.3,2.25); hang('modern_ceiling_lamp_01',.9,2.0,2.8) if False else light(.0,2.3,2.2,.3,.3,40,(1,.9,.7)); P('wall_clock',0,4.5,2.0); [frame(-1.2+i*.6,1.75,.35,.45,4.54,i+2) for i in range(3)]; person('Male_Adult_21_sit_1',-.8,3.75,0,0); P('potted_plant_02',2.0,2.8); P('vintage_suitcase',-1.9,1.0,0,80,.5)
    onside(-1,lambda:split(1.2,.02,2.2),2.4,.04,2.2,4.6); onside(1,lambda:(door(.8,0,(.35,.4,.36)),frame(2.0,1.6,.5,.4,0,3)),2.8,.04,.6,4.6)
def hacker():
    flat(tex('concrete_floor_worn_001',2.4),tex('damaged_plaster',2.2,(.8,.8,.85)),(.12,.12,.13)); box(-2.0,3.75,.72,1.9,4.5,.76,tex('worn_metal',1) if False else mat((.12,.12,.13),.4,.6)); idx=[4,9,13,7,4,13,9,5]
    [screen(-1.9+i*.95,.92+j*.6,-1.05+i*.95,1.42+j*.6,4.3-(.0 if j else .05),idx[(i+j*4)%8],2.6) for i in range(4) for j in range(2)]; P('worn_metal_rack',-1.85,2.4,0,90); [box(-2.1,2.0,.5+i*.14,-1.55,2.8,.6+i*.14,mat((.04,.04,.045),.3,.5),.004) for i in range(9)]; [box(-1.549,2.05+k*.09,.54+i*.14,-1.545,2.07+k*.09,.56+i*.14,mat(rnd.choice([(.1,1,.3),(.1,.6,1),(1,.3,.05)]),.4,emit=12),0) for i in range(9) for k in range(7)]
    for i in range(16): a=Vector((rnd.uniform(-1.9,1.9),4.5,rnd.uniform(1.2,2.6))); b=Vector((a.x+rnd.uniform(-1,1),4.4,rnd.uniform(.3,.8))); pts=[a.lerp(b,t/6)+Vector((0,-.1*math.sin(t/6*3.14),-.2*math.sin(t/6*3.14))) for t in range(7)]; [cyl(p,q,.007,mat(rnd.choice([(.02,.02,.02),(.3,.02,.02),(.02,.1,.3)]),.5),6) for p,q in zip(pts,pts[1:])]
    P('mid_century_lounge_chair',0,3.0,0,170,.85); person('Male_Adult_15_sit_0',0,3.05,0,175); P('boombox',1.5,4.0,.76,-10,.8); P('retro_multimeter',.9,3.95,.76,20); P('cardboard_box_01',1.7,2.3,0,20); P('cardboard_box_01',1.65,2.3,.34,-15,.8); tube(-2.27,.3,2.6,-2.27,4.5,2.6,(.05,1,.7),18); tube(-2.2,4.54,2.72,2.2,4.54,2.72,(1,.1,.4),18); light(0,3.6,1.4,2.5,.7,14,(.4,.8,1),rot=(-90,0,0)); P('plastic_monobloc_chair_01',.8,1.4,0,30); light(0,2,2.7,1,1,5,(1,.6,.35))
    onside(1,lambda:([box(0,0,.7+i*.45,2.2,.35,.73+i*.45,mat((.1,.1,.11),.4,.5)) for i in range(4)],[P(rnd.choice(['vintage_radio_transceiver','retro_multimeter','boombox','cardboard_box_01','metal_toolbox','gaming_console']),.3+k*.55,.17,.73+i*.45,rnd.uniform(-15,15),.75) for i in range(4) for k in range(4)]),2.2,.38,2.0,4.6)
# ------------------------------------------------------------------ offices
def openplan():
    R=OF; shell(R,tex('dirty_carpet',2.4,(.55,.65,.8)),mat((.7,.7,.69),.7),mat((.75,.75,.75),.8),back=mat((.1,.2,.28),.6)); tileceil(R); panels(R,3,3,52,(.95,.98,1),1.15,.28,8)
    for y in (1.9,3.9,5.9):
        for x in (-1.75,1.0):
            P('metal_office_desk',x,y,0,180,.95); screen(x-.55,.98,x-.02,1.3,y+.15,rnd.choice([4,5,5,9]),2.4); screen(x+.05,.98,x+.58,1.3,y+.15,rnd.choice([4,5,7]),2.4); [cyl((x+d,y+.17,.75),(x+d,y+.17,1.0),.015,black()) for d in (-.28,.31)]; box(x-.3,y-.3,.75,x+.15,y-.16,.77,black(),.004); P('stationery_supplies',x+.75,y,.75,20); P('office_notepads',x-.7,y-.05,.75,10,.35); P('binder_notebook',x+.5,y-.2,.75,30,.6); (person(rnd.choice(['Male_Adult_15','Male_Adult_08','Female_Adult_10','Female_Adult_06'])+'_sit_0',x,y-.75,0,180) if rnd.random()<.6 else P('dining_chair_02',x,y-.75,0,190)); box(x-.95,y+.44,.4,x+.95,y+.47,1.15,mat((.2,.27,.32),.9),.006)
    P('potted_plant_01',2.6,6.5); P('drawer_cabinet',-2.5,6.7,0,0,.9); customers([('Male_Adult_15','talk',2.5,4.9,-60)]); [frame(-.8+i*.8,1.9,.5,.65,6.95,i) for i in range(3)]
    onside(-1,lambda:([frame(.6+i*1.3,1.8,.8,.55,0,i+1,(.5,.5,.5)) for i in range(4)],split(2.6,.02,2.35)),5.4,.04,.8); onside(1,lambda:(shelf(0,2.6,0,.35,[.1,.5,.9,1.3],None,mat((.75,.75,.75),.4),tags=False),[books(.05,2.5,.05,.1+i*.4,.38) for i in range(3)]),2.6,.37,1.0); fittings_(R)
def meeting():
    R=OF; shell(R,tex('dirty_carpet',2.4,(.6,.6,.62)),mat((.68,.67,.64),.7),mat((.72,.72,.72),.8),back=tex('dark_wood',1.1,(1.6,1.4,1.2)),left=mat((.14,.18,.2),.6)); box(-1.9,3.0,.7,1.9,4.5,.75,tex('kitchen_wood',1.4,(1.3,1.15,1)),.02); [box(x-.35,3.4,0,x+.35,4.1,.7,black(),.02) for x in (-1.1,1.1)]; [P('dining_chair_02',-1.4+i*.7,4.95,0,0) for i in range(5)]; [P('dining_chair_02',-1.4+i*.7,2.55,0,180) for i in range(5)]; [person(n+'_sit_%d'%(i%2),-1.4+i*.7,4.85,0,0) for i,n in enumerate(PPL_M) if i!=1]; person('Female_Adult_06_sit_1',1.4,4.85,0,0); screen(-1.3,1.2,1.3,2.45,6.9,5,2); [P('classic_laptop',-1.4+i*.7,4.15,.75,0,.5) for i in (0,2,3)]; [lathe([(0,0),(.03,0),(.035,.11),(.032,.11)],mat((.8,.85,.88),.05,coat=1),-1.2+i*.6,3.9,.75) for i in range(5)]; [box(x-.9,3.7,2.4,x+.9,3.76,2.46,mat((1,.94,.84),.4,emit=16),.0) or light(x,3.73,2.38,1.8,.08,50,(1,.92,.8)) for x in (-1,1)]; [cyl((x,3.73,2.46),(x,3.73,3),.003,black()) for x in (-1.7,-.3,.3,1.7)]; plant(2.5,6.4); plant(-2.5,6.4); light(0,3.5,2.95,4,4,60,(1,.96,.9)); P('Male_x',0,0) if False else None; person('Male_Adult_15_talk_0',1.9,6.2,0,20)
    onside(-1,lambda:[frame(.8+i*1.5,1.7,1.0,.65,0,i+3) for i in range(3)],4.6,.04,1.2); onside(1,lambda:(door(4.6,0,(.25,.27,.28)),box(.4,-.01,.95,2.9,.02,2.1,mat((.85,.86,.86),.15),.006),frame(3.5,1.7,.5,.7,0,6)),5.2,.04,.9); fittings_(R)
def servers():
    R=OF; shell(R,tex('large_grey_tiles',1.2,(.6,.62,.66),.2),mat((.3,.32,.35),.6),mat((.12,.12,.13),.8)); 
    def rack(x,y,r):
        b=set(D.objects); box(-.3,0,0,.3,.9,2.1,mat((.025,.026,.03),.35,.3),.006); 
        for i in range(20): z=.12+i*.095; box(-.26,-.012,z,.26,0,z+.085,mat((.06,.062,.07) if i%3 else (.12,.12,.13),.35,.6),.003); [box(-.22+k*.03,-.016,z+.03,-.208+k*.03,-.012,z+.042,mat(rnd.choice([(.1,1,.35),(.1,1,.35),(.1,.6,1),(1,.35,.05)]),.4,emit=14),0) for k in range(9) if rnd.random()<.6]
        bpy.context.view_layer.update(); M=Matrix.Translation((x,y,0))@Matrix.Rotation(math.radians(r),4,'Z')
        for o in set(D.objects)-b: o.matrix_world=M@o.matrix_world
    [rack(-2.35+i*.63,6.0,0) for i in range(8)]; [rack(-1.95,1.3+i*.63,90) for i in range(7)]; [rack(1.95,1.3+i*.63,-90) for i in range(7)]; [tube(x,.3,2.97,x,6.8,2.97,(.35,.7,1),28,.016) for x in (-.7,.7)]; light(0,3.4,2.9,1.6,6,80,(.5,.76,1)); [cyl((-1.9+.1*i,.3,2.5+.03*(i%3)),(-1.9+.1*i,6.8,2.5+.03*(i%3)),.014,mat([(.1,.3,.8),(.8,.5,.05),(.03,.03,.03)][i%3],.5)) for i in range(9)]; box(-2.1,.3,2.44,-.95,6.8,2.46,steel()); P('industrial_storage_cart',.3,3.2,0,20,.7); customers([('Male_Adult_08','idle',-.4,4.4,60)]); tube(-1.42,.9,.03,-1.42,5.8,.03,(.05,.6,1),20); tube(1.42,.9,.03,1.42,5.8,.03,(.05,.6,1),20)
def lab():
    R=OF; shell(R,mat((.6,.64,.66),.2),mat((.75,.78,.79),.5),mat((.78,.78,.78),.8),back=mat((.7,.75,.77),.4)); tileceil(R); panels(R,3,3,60,(.92,.98,1),1.1,.2,9); wm=mat((.82,.83,.84),.25)
    for y in (2.0,4.4): counter(-2.3,2.3,y,.75,.92,wm,mat((.05,.055,.06),.25),(.3,.9,1)); P('industrial_microscope',-1.6,y+.35,.92,170); P('vintage_microscope',.2,y+.35,.92,160); screen(.8,1.05,1.5,1.45,y+.4,9,2.6); [lathe([(0,0),(.05*s,0),(.055*s,.01),(.02*s,.09*s*1.4),(.02*s,.13*s*1.4),(.024*s,.135*s*1.4)],glass((.8,.95,.98)),-.9+i*.17,y+.3+.1*(i%2),.92) and lathe([(0,.003),(.046*s,.003),(.035*s,.05*s),(0,.05*s)],mat(c,.2,emit=.6),-.9+i*.17,y+.3+.1*(i%2),.92) for i,(s,c) in enumerate(((1,(.05,.8,.6)),(1.2,(.9,.3,.05)),(.9,(.5,.1,.9)),(1.1,(.1,.4,1)),(1,(.9,.8,.1))))]; P('retro_multimeter',1.9,y+.35,.92,190,.9); [P('metal_stool_01',x,y+1.15,0,0,.8) for x in (-1.5,.9)]
    shelf(-2.8,2.8,6.55,.4,[1.3,1.65,2.0,2.35],'pharma',wm,led=(.7,.95,1)); [box(-2.8+i*.93,6.4,0,-1.9+i*.93,6.95,.9,wm,.006) for i in range(6)]; customers([('Male_Adult_08','idle',-1.0,3.3,10),('f','idle',1.4,5.6,0)]); tube(-3,6.9,2.85,3,6.9,2.85,(.2,.9,1),24)
    onside(-1,lambda:shelf(0,3.0,0,.35,[1.2,1.55,1.9,2.25],'pharma',wm,led=(.7,.95,1)),3.0,.37,1.4); onside(1,lambda:(fridge(0,1.5,0,kind='pharma',col=(.8,.82,.83),sign=(.2,.9,1)),),1.5,.64,1.6); fittings_(R)
def director():
    R=OF; shell(R,tex('herringbone_parquet',1.7,(.8,.7,.62)),tex('dark_wood',1.2,(1.1,.95,.85)),mat((.45,.43,.4),.8),back=mat((.09,.11,.13),.5)); box(-1.6,3.9,.0,1.6,4.7,.72,tex('dark_wood',.9,(1.7,1.4,1.1)),.01); box(-1.7,3.8,.72,1.7,4.8,.77,tex('marble_01',1.8,(.25,.24,.24),.1),.01); P('ArmChair_01',0,5.4,0,0); person('Male_Adult_19_sit_0',0,5.3,.05,0); P('classic_laptop',.5,4.3,.77,20,.6); P('desk_lamp_arm_01',-1.2,4.3,.77,30,.75); light(-1.05,4.1,1.35,.15,.15,22,(1,.76,.45)); [P('modern_arm_chair_01',x,2.6,0,180) for x in (-.9,.9)]; box(-2.2,1.2,0,2.2,3.5,.012,tex('floral_jacquard',.9,(.6,.65,.8)),0); [box(-2.7+i*.95,6.75,1.0+j*.5,-1.8+i*.95,6.98,1.03+j*.5,brass()) for i in range(6) for j in range(3) if i not in (2,3)]; [P(rnd.choice(['brass_vase_03','ceramic_vase_04','jug_01','ceramic_vase_03','mantel_clock_01']),-2.25+i*.95,6.85,1.03+j*.5,rnd.uniform(0,360),.9) for i in range(6) for j in range(3) if i not in (2,3)]; screen(-.75,1.3,.75,2.15,6.9,7,2); tube(-2.8,6.9,2.9,2.8,6.9,2.9,(1,.75,.45),22); P('sofa_02',-2.3,2.4,0,90); plant(2.5,6.2,1.1); [spot(x,5.2,2.95,x,6.8,1.5,60,(1,.82,.58),60) for x in (-2,0,2)]; light(0,3.2,2.95,3,3,80,(1,.88,.7)); spot(0,3.6,2.95,0,4.3,.8,50,(1,.86,.66),60)
    onside(-1,lambda:[frame(.8+i*1.6,1.7,1.0,1.0,0,[0,6,3][i],(.4,.3,.12)) for i in range(3)],4.8,.04,1.2); onside(1,lambda:(P('chinese_cabinet',1.0,.28,0,0,.8),frame(2.6,1.7,.9,.9,.4,2,(.4,.3,.12)),P('chinese_screen_panels',4.0,.2,0,0,1.1)),4.9,.46,1.2); fittings_(R,cam=False)
def store():
    R=OF; shell(R,tex('concrete_floor_worn_001',2.8),tex('grey_plaster_03',2.4),mat((.4,.4,.4),.8)); [P('steel_frame_shelves_03',x,6.4,0,0,1) for x in (-1.7,1.0)]
    for x0 in (-2.75,-.1):
        for z in (.18,.8,1.42,2.0): X=x0; [P('cardboard_box_01',x0+.3+i*.5,6.35,z,rnd.uniform(-8,8),rnd.uniform(.8,1.1)) for i in range(4) if rnd.random()<.85]
    [P('cardboard_box_01',2.1+rnd.uniform(-.3,.3),2.2+i*.6,(i%3)*.33,rnd.uniform(0,40)) for i in range(6)]; P('industrial_storage_cart',-.6,3.6,0,30,.9); P('plastic_crate_01',-2.4,3.0); P('plastic_crate_02',-2.4,3.0,.27,10); P('metal_tool_chest',-2.2,4.5,0,60); [box(x-.6,3.4,2.9,x+.6,3.48,2.96,mat((.95,1,.92),.4,emit=18),0) or light(x,3.44,2.88,1.2,.08,75,(.92,1,.88)) for x in (-1.4,1.4)]; light(0,1.6,2.9,1.2,.1,45,(.92,1,.88)); customers([('Male_Adult_08','phone',.9,4.3,-20)]); P('drawer_cabinet',-2.6,1.4,0,90,.9); P('plastic_monobloc_chair_01',1.0,1.6,0,150)
    onside(-1,lambda:(shelf(0,2.6,0,.45,[.15,.65,1.15,1.65,2.1],'parts',steel()),),2.6,.47,1.9); onside(1,lambda:(door(4.2,0,(.3,.32,.3)),),5,.04,1.2); fittings_(R)
ROOMS=[(market,SH),(cafe,SH),(pharmacy,SH),(bakery,SH),(shawarma,SH),(tailor,SH),(laundry,SH),(jewel,SH),(optics,SH),(perfume,SH),(bookshop,SH),(mobile,SH),(barber,SH),(juice,SH),(furniture,SH),(dental,SH),(parts,SH),(flowers,SH),(fashion,SH),(living,FL),(majlis,FL),(bedroom,FL),(kitchen,FL),(gamer,FL),(dining,FL),(study,FL),(oldtv,FL),(hacker,FL),(openplan,OF),(meeting,OF),(servers,OF),(lab,OF),(director,OF),(store,OF)]
CAM={SH:6.0,FL:4.6,OF:6.0}
def render(i,out,W_,H_,spp,depth):
    fn,R=ROOMS[i]; t0=time.time(); reset(100+i); fn(); W,H,Dp=R; c=CAM[R]; sc=bpy.context.scene; cam=D.cameras.new('c'); cam.sensor_fit='HORIZONTAL'; cam.sensor_width=36; cam.lens=c/W*36; cam.clip_start=.05; o=link(D.objects.new('c',cam)); o.location=(0,-c,H/2); o.rotation_euler=(math.radians(90),0,0); sc.camera=o; r=sc.render; r.engine='CYCLES'; r.resolution_x=W_; r.resolution_y=H_; r.resolution_percentage=100; ar=H/W*W_/H_; r.pixel_aspect_x,r.pixel_aspect_y=(1/ar,1) if ar<1 else (1,ar)
    w=D.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.02,.03,.06,1); w.node_tree.nodes['Background'].inputs[1].default_value=.6
    cy=sc.cycles; cy.device='CPU'; cy.samples=spp; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.03; cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'; cy.max_bounces=6; cy.diffuse_bounces=3; cy.glossy_bounces=3; cy.transmission_bounces=4; cy.transparent_max_bounces=12; cy.sample_clamp_indirect=6; cy.caustics_reflective=False; cy.caustics_refractive=False; r.threads_mode='FIXED'; r.threads=int(os.environ.get('THR','4')); sc.view_settings.view_transform='Raw'; sc.display_settings.display_device='sRGB'
    r.image_settings.file_format='OPEN_EXR'; r.image_settings.color_depth='16'; r.filepath=out+f'/r{i:02d}.exr'; n=len(sc.objects); bpy.ops.render.render(write_still=True); t1=time.time()
    if depth:
        for g in GLASS: g.hide_render=True
        m=D.materials.new('pos'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); o=nt.nodes.new('ShaderNodeOutputMaterial'); e=nt.nodes.new('ShaderNodeEmission'); g=nt.nodes.new('ShaderNodeNewGeometry'); q=nt.nodes.new('ShaderNodeSeparateXYZ'); k=nt.nodes.new('ShaderNodeCombineXYZ'); mx=nt.nodes.new('ShaderNodeMath'); mx.operation='MAXIMUM'; mx.inputs[1].default_value=0; nt.links.new(g.outputs['Position'],q.inputs[0]); nt.links.new(q.outputs[1],mx.inputs[0]); [nt.links.new(mx.outputs[0],k.inputs[j]) for j in range(3)]; nt.links.new(k.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],o.inputs[0]); sc.view_layers[0].material_override=m
        cy.samples=1; cy.use_adaptive_sampling=False; cy.use_denoising=False; cy.pixel_filter_type='BOX'; cy.sample_clamp_direct=0; w.node_tree.nodes['Background'].inputs[1].default_value=0; cy.max_bounces=0; r.resolution_x,r.resolution_y=depth; r.image_settings.color_depth='32'; r.filepath=out+f'/z{i:02d}.exr'; bpy.ops.render.render(write_still=True); im=D.images.load(r.filepath); im.colorspace_settings.name='Non-Color'; a=np.empty(depth[0]*depth[1]*4,np.float32); im.pixels.foreach_get(a); Y=a.reshape(depth[1],depth[0],4)[:,:,1]; np.save(out+f'/d{i:02d}.npy',(c/(c+np.clip(Y,0,Dp))).astype(np.float32)); os.remove(r.filepath)
    print('ROOM',i,fn.__name__,'objs',n,'render',round(t1-t0,1),'depth',round(time.time()-t1,1),flush=True)
if __name__=='__main__':
    out=sys.argv[2]; W_,H_,spp,dw=map(int,sys.argv[3:7]); os.makedirs(out,exist_ok=True)
    for i in map(int,sys.argv[7].split(',')):
        if os.path.exists(out+f'/d{i:02d}.npy') and os.path.exists(out+f'/r{i:02d}.exr') and '--force' not in sys.argv: continue
        try: render(i,out,W_,H_,spp,(dw,dw//2) if dw else None)
        except Exception as e: import traceback; traceback.print_exc(); print('FAIL',i,ROOMS[i][0].__name__,repr(e)[:300],flush=True)

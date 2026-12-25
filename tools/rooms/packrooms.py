"""EXR + depth -> colour array layers and an 8-bit depth sheet. usage: packrooms.py <dir> <outdir> <w> <h> <n>"""
import bpy,sys,numpy as np,os,json
from PIL import Image
d,out,W,H,N=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5]); os.makedirs(out,exist_ok=True); CS=[(6.0,6.5)]*19+[(4.6,4.6)]*9+[(6.0,7.0)]*6; DW,DH=1024,512; sheet=Image.new('L',(DW*4,DH*((N+3)//4)))
for i in range(N):
    f=f'{d}/r{i:02d}.exr'
    if os.path.exists(f):
        m=bpy.data.images.load(f); m.colorspace_settings.name='Non-Color'; w,h=m.size; a=np.empty(w*h*4,np.float32); m.pixels.foreach_get(a); a=a.reshape(h,w,4)[::-1,:,:3]; bpy.data.images.remove(m); l=a@np.array([.2126,.7152,.0722],np.float32); a=a*(.20/np.percentile(l,60)); x=np.clip(a,0,None); x=x/(1+x*.92); x=np.clip(x,0,1); e=np.where(x<.0031308,x*12.92,1.055*x**(1/2.4)-.055); im=Image.fromarray((e*255+.5).astype(np.uint8))
        if im.size!=(W,H): im=im.resize((W,H),Image.LANCZOS)
    else: im=Image.new('RGB',(W,H),(90,80,70)); print('missing',i)
    im.save(f'{out}/r{i:02d}.png',compress_level=1); c,Dp=CS[i]; lo=c/(c+Dp)
    q=f'{d}/d{i:02d}.npy'
    if os.path.exists(q): z=np.load(q)[::-1]; z=np.clip((z-lo)/(1-lo),0,1); di=Image.fromarray((z*255+.5).astype(np.uint8))
    else: di=Image.new('L',(64,64),0)
    if di.size!=(DW,DH): di=di.resize((DW,DH),Image.NEAREST)
    sheet.paste(di,((i%4)*DW,(i//4)*DH))
sheet.save(f'{out}/depth.webp',lossless=True,quality=80,method=4); print('ok',os.path.getsize(f'{out}/depth.webp')/1e6)

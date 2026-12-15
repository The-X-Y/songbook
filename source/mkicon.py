from PIL import Image, ImageDraw
import numpy as np, cv2, sys
k=float(sys.argv[1])
a=np.array(Image.open('assets/logo-full.png').convert('RGBA'))
N=787; s=int(N*k); o=(N-s)//2
c=a[o:o+s,o:o+s]
rgb=cv2.cvtColor(c[:,:,:3],cv2.COLOR_RGB2BGR); mask=(c[:,:,3]<250).astype(np.uint8)*255
mask=cv2.dilate(mask,np.ones((5,5),np.uint8))
fill=cv2.inpaint(rgb,mask,9,cv2.INPAINT_TELEA)
bl=cv2.GaussianBlur(fill,(0,0),8); m3=cv2.GaussianBlur(mask,(0,0),5)[:,:,None]/255.0
out=(fill*(1-m3)+bl*m3).astype(np.uint8)
img=Image.fromarray(cv2.cvtColor(out,cv2.COLOR_BGR2RGB))
for n,f in [(512,'icon-512.png'),(192,'icon-192.png'),(180,'apple-touch-icon.png')]: img.resize((n,n),Image.LANCZOS).save('dist/'+f)
W=200;prev=Image.new('RGB',(W*3+40,W+20),(20,20,30))
def masked(im,shape):
  im=im.resize((W,W),Image.LANCZOS).convert('RGBA');m=Image.new('L',(W,W),0);d=ImageDraw.Draw(m)
  if shape=='circle':d.ellipse((0,0,W-1,W-1),fill=255)
  else:d.rounded_rectangle((0,0,W-1,W-1),radius=int(W*shape),fill=255)
  im.putalpha(m);return im
for i,sh in enumerate([0.12,0.3,'circle']):
  t=masked(img,sh);prev.paste(t,(10+i*(W+10),10),t)
prev.save('/home/claude/icon_preview.png')

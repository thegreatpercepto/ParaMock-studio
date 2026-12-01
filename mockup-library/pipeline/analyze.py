import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
for p in sys.argv[1:]:
    im = np.asarray(Image.open(p).convert('RGB')).astype(np.float64)/255
    L = 0.2126*im[...,0]+0.7152*im[...,1]+0.0722*im[...,2]
    h,w = L.shape
    print('\n==',p.split('/')[-1], w,'x',h)
    bins=[(0,.08,'black'),(.08,.18,'dark gray'),(.18,.35,'mid-dark'),(.35,.55,'mid gray'),(.55,.75,'light gray'),(.75,1.01,'white')]
    for a,b,n in bins: print(f'  {n:10s} {((L>=a)&(L<b)).mean()*100:5.1f}%')
    print('  pctl 1/5/50/95/99:', [round(float(np.percentile(L,q))*255) for q in (1,5,50,95,99)])
    m = im.reshape(-1,3).mean(0); print('  mean RGB (0-255):', (m*255).round(1))
    # cast in shadows / mids
    for a,b,n in [(0,.15,'shadows'),(.15,.45,'mids'),(.6,1,'highs')]:
        k=(L>=a)&(L<b)
        if k.sum()>100: print(f'  {n} RGB:', (im[k].mean(0)*255).round(1))
    # 3x3 grid luminance (framing / light falloff)
    g=[[round(float(L[i*h//3:(i+1)*h//3, j*w//3:(j+1)*w//3].mean())*255) for j in range(3)] for i in range(3)]
    print('  3x3 mean luma:', g)
    # grain: high-pass std in flat dark region
    hp = L - gaussian_filter(L,2)
    print('  grain (highpass std, x255):', round(float(hp.std())*255,2))

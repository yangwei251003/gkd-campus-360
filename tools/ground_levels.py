"""Campus survey corrections, in metres. Reference frames are listed in DEVELOPMENT.md.
Run from the web root. Reuses the existing teaching mesh encoder and coordinate system.
"""
import teaching_fronts as g
from teaching_fronts import mesh,box,rect,rod,orb,face
from math import hypot,ceil,pi,cos,sin
from pathlib import Path
import numpy as np,json,sys,tempfile
from shapely import Polygon,constrained_delaunay_triangles

ramp=[[6.1,99.35,4.22],[9.2,99.57,4.235],[13.1,100.35,4.29],[18.4,101.55,4.56],[23,102,5.01],[28,102.08,5.61],[32.8,102.06,6.33],[37.42,101.76,7.11],[43.01,100.27,8.17],[45.65,99.47,8.70],[48.05,98.36,9.19],[49.66,97.24,9.63],[50.68,95.96,10.03],[51.10,93.72,10.43],[51.2,90.84,10.83],[51.94,87.39,11.29],[52.75,83.8,11.55],[52.94,80,11.55],[53.1,78.9,11.55]]
def apron(poly,z,color,lo=None,edge='c3b9ab',lod=0):
    for p in constrained_delaunay_triangles(Polygon(poly)).geoms:
        ring=list(p.exterior.coords)[:3]
        face([(x,y,z)for x,y in ring[::-1]],color,lod)
    if lo is not None:
        for a,b in zip(poly,poly[1:]+poly[:1]):
            face([(*a,lo),(*b,lo),(*b,z),(*a,z)],edge,lod)
def band(a,b,w,h,col,lod=0,under=False):
    x,y,z=a;u,v,q=b;d=hypot(u-x,v-y)
    if d<.0001:return
    i,j=(y-v)*w/(2*d),(u-x)*w/(2*d)
    top=[(x-i,y-j,z),(u-i,v-j,q),(u+i,v+j,q),(x+i,y+j,z)]
    face(top,col,lod)
    if h<=0:return
    low=[(x,y,z-h) for x,y,z in top]
    if under:face(low[::-1],col,lod)
    for k in range(4):face([low[k-1],low[k],top[k],top[k-1]],col,lod)
def lawn(poly,z,lo,hedge=False):
    apron(poly,z,'8c9451',lo)
    for a,b in zip(poly,poly[1:]+poly[:1]):
        band((*a,z+.057),(*b,z+.057),.155,z-lo+.06,'ded8c9')
        if hedge:
            for v in np.arange(.03,1,.49/hypot(a[0]-b[0],a[1]-b[1])):
                x,y=(1-v)*np.array(a)+v*np.array(b)
                orb(x,y,z+.23,.4,.36,.31,'537239' if int(v*45)%2 else '476732',1,5)
def striprail(a,b,dz=.98,col='777977',spacing=.86):
    x,y,z=a;u,v,q=b
    rod((x,y,z+dz),(u,v,q+dz),.036,col,7,1)
    for t in np.linspace(0,1,1+ceil(hypot(x-u,y-v)/spacing)):
        r,s,h=np.array(a)*(1-t)+np.array(b)*t
        box(r,s,h,.036,.036,dz,col,1)
def dorm():
    # 0276 569-650. Only exposed bays between the existing brick piers.
    mesh('glazed-dorms')
    for x,y,u,v,z in [(446.10,-390.00,401.5,-392.50,5.15),(515.10,-355.90,466.10,-358.1,6.)]:
        dx,dy=u-x,v-y;L=hypot(dx,dy);a,b=dx/L,dy/L
        def pt(t,n,h):return (x+t*a-n*b,y+t*b+n*a,z+h)
        def wall(t,r,n,h0,h1,col,lod=0):face([pt(t,n,h0),pt(r,n,h0),pt(r,n,h1),pt(t,n,h1)],col,lod)
        def beam(t,r,n,h0,h1,w,col,lod=1):band(pt(t,n,h1),pt(r,n,h1),w,h1-h0,col,lod,True)
        pitch=(L-11.777-.69)/8
        beam(.1,L-11.15,4.72,-1.45,3.805,7.96,'554a46',0)
        beam(.12,L-11.27,.49,-.85,.23,1.92,'97948d',0)
        for i in range(8):
            t=.69+pitch*i+.29;r=t+pitch-.58
            door=i in (1,4,6)
            wall(t,r,.404,.18,3.48,'263633')
            wall(t,r,.38,.29,2.73,'3d5554'if i%2 else'394a4a')
            wall(t,r,.36,2.78,3.32,'586867')
            if not door:beam(t,r,.395,.2,.635,.18,'766e63')
            for j in range(4):
                l=t+(r-t)*j/4;k=l+(r-t)/4
                if (j+i)%3:wall(l,k,.339,.68,2.62,'475959'if j%2 else '353f3d',1)
                face([pt(l,.327,1.72),pt(k,.327,2.05),pt(k,.327,2.23),pt(l,.327,1.92)],'61736e',2)
                if door and j in (1,2):wall(l,k,.307,.263,2.729,'2f4144',1)
                beam(l-.036,l+.036,.29,.234,3.384,.088,'262b29')
            for h in [.29,.67,1.28,2.72,3.35]:
                if door and h==.67:continue
                beam(t,r,.27,h-.03,h+.03,.08,'c3c4bb' if h==1.28 else '242a27')
            if door:
                for sign in (-1,1):
                    q=(r+t)/2+.108*sign
                    beam(q-.021,q+.021,.194,1.,1.68,.046,'b9bab3')
            beam(t,r,.145,3.12,3.48,.28,'5c534f')
            for j in range(4):beam(t,r,-.018,3.15+j*.072,3.185+j*.072,.075,'a7998c',2)
        # Close the return at the end of the glass line.
        for t in (.52,L-11.62):
            band(pt(t,.24,3.58),pt(t,10,3.58),.24,4.54,'847568',0,True)
def eight():
    mesh('east-campus-eight')
    # Align the rear core with both full-height wings, keep only the screened front span.
    outline=[(181.9,177.25),(195.6,177.25),(202.45,197.6),(171.1,204.35),(168.5,198.25)]
    apron(outline,72.115,'ac9d91',1.12,'bba89a')
    for a,b in [(outline[2],outline[3]),(outline[0],outline[1])]:
        L=hypot(a[0]-b[0],a[1]-b[1]);n=round(L/3.78)
        def p(t,z,w=0):
            x,y=np.array(a)+(np.array(b)-a)*t+np.array([b[1]-a[1],a[0]-b[0]])*w/L
            return (x,y,z)
        for i in range(17):
            z=4.01+i*4.005
            band(p(0,z+.15,.068),p(1,z+.15,.068),.175,.24,'897869',0)
            for j in range(n):
                l=(j+.1)/n;r=(j+.9)/n
                band(p(l,z+3.35,.08),p(r,z+3.35,.08),.07,2.79,['566776','475766','63717c'][(j+2*i)%3])
                for t in (l,r,(l+r)*.5):
                    band(p(t-.001,z+3.4,.16),p(t+.001,z+3.4,.16),.09,2.87,'414c52',1)
                band(p(l,z+2.78,.16),p(r,z+2.78,.16),.12,.07,'45525a',1)
        for j in range(1,n):
            t=j/n
            r,v,_=p(t,0,.105)
            box(r,v,1.14,.255,.32,70.988,'cfc1b2')
    # North end: the fluted white facade stands above a recessed sports grille.
    rect(188.44,200.21,218.13,226.07,4.4,4.64,'7f8480')
    rect(188.44,192.72,218.13,225.51,.28,4.41,'ccc8bb')
    rect(192.72,200.21,218.12,220.21,.47,4.41,'454a49')
    rect(192.72,199.99,220.21,225.73,.48,.89,'918d82')
    rect(192.74,199.97,220.22,220.66,.89,.922,'a46c5b')
    for x in [193.65,198.58]:
        rod((x,224.46,.88),(x,224.46,4.41),.422,'d2d1c8',14,0)
        rod((x,224.46,.88),(x,224.46,1.04),.458,'858780',14,1)
    for x in np.arange(192.79,199.95,.147):
        box(x,220.53,.92,.025,.036,3.492,'343d3b',1)
    for h in [.93,1.43,3.03,4.31]:rect(192.73,199.95,220.51,220.58,h,h+.052,'2d3939')
    for x in [193,195.4,197.8,199.8]:
        rect(x-.136,x+.14,220.19,225.67,4.13,4.413,'696d6a')
    # Podium: the former floating return at the back is a continuous low wing.
    rect(160,190,202.54,208.172,.56,14.855,'b8b1a8')
    for j in range(10):
        x=160+j*2.88
        for i in range(3):
            z=1.22+4.52*i
            rect(x+.22,x+2.77,208.18,208.26,z+.33,z+3.66,'425869')
            rect(x+1.39,x+1.48,208.26,208.34,z+.32,z+3.69,'272f35',1)
        rect(x,x+.25,208.15,208.78,1.2,14.94,'dbd8ce')
    # South stairs behind the stepped parapet, three straight runs and planted landings.
    runs=[(213.66,205.67,1.5,3.75,13),(205.67,199.68,3.75,5.67,11),(199.68,193.71,5.67,8.022,14)]
    for j,(start,end,low,high,count) in enumerate(runs):
        width=(start-end-1.52)/count
        for n in range(count):
            x=start-n*width;z=low+(high-low)*(n+1)/count
            rect(x-width,x,160.01,164.91,.826,z,'9b9287',0,'c8bdac')
            rect(x-.062,x,160.014,164.897,z,z+.011,'ded8c8',1)
        rect(end,end+1.52,160.01,164.91,.828,high,'afa797',0,'c1b6a6')
        for y in (159.955,164.913):
            striprail((start,y,low),(end+1.52,y,high),1.11,'7b7b71',.43)
            striprail((end+1.52,y,high),(end,y,high),1.11,'797971',.39)
        for a,b,level in [(start,start-1.6,low+.17),(start-1.6,end+1.52,high-.54),(end+1.52,end,high)]:
            rect(b,a,159.18,160.02,.84,level,'cec3b1',0,'dfd6c6')
            if j==1 and a-b>2:
                rect(b+.72,b+2.09,159.115,159.187,1.43,3.845,'736861')
                for line in range(8):rect(b+.78,b+2.02,159.07,159.117,3.23+line*.071,3.26+line*.071,'ada298',2)
            for x in np.arange(b+.044,a,.146):box(x,159.36,level,.046,.091,1.231,'807e78',1)
            rect(b,a,159.292,159.42,level+1.205,level+1.261,'97958a')
        rect(end,start,164.92,168.14,.803,high,'bcb09d')
        lawn([(end+.23,165.1),(end+1.52,165.1),(end+1.52,166.42),(end+.23,166.42)],high+.22,high,True)
    rect(181.8,193.72,159.19,167.83,7.95,8.022,'c8bcab')
    striprail((182,159.29,8.022),(193.71,159.29,8.022),1.24,'898882',.17)
    striprail((193.75,164.92,8.022),(183.47,164.92,8.022),1.11,'898882',.28)
def nine():
    mesh('west-nine-court')
    # 0279 820-832. Low triangle between paths, higher tree bed on north, separate stair on south.
    lawn([(225.94,140.49),(235.57,143.34),(225.94,146.57)],2.439,1.856)
    lawn([(219.13,149.39),(235.95,147.64),(236.2,153.52),(219.18,153.52)],2.96,1.61)
    lawn([(226.68,132.19),(235.11,132.19),(235.11,136.95),(230.26,137.1)],2.78,1.85)
    for y0,y1 in [(137.38,140.05),(153.94,161.74)]:
        x0=228.46 if y0<150 else 230.21
        for j in range(6):
            a=x0+.445*j;h=2.+.163*j+.163
            rect(a,a+.445,y0,y1,1.794,h,'a39888',0,'cdc4b4')
            rect(a,a+.055,y0,y1,h,h+.008,'e5dece',1)
        rect(x0+2.67,237.10,y0,y1,1.846,2.978,'b5ab99')
    rect(237.08,240.09,137.38,140.05,1.84,2.978,'b7ad9e')
    rect(239.97,240.4,153.94,161.74,1.74,4.233,'cbc1b0')
    for i in range(5):
        a=237.07+i*.58
        rect(a,a+.58,153.94,161.74,1.74,2.978+.251*i+.251,'a49a8e',0,'c9c1b0')
    # Short turf, with a clipped edge on all three sides. The light stays at the broad end.
    rng=np.random.default_rng(9)
    for i in range(360):
        a,b=rng.random(2)
        if a+b>1:a,b=1-a,1-b
        x=226.14+8.58*a;y=140.82+2.59*a+5.38*b
        face([(x-.039,y,2.441),(x+.039,y+.028,2.441),(x+.036,y+.034,2.469+rng.random()*.038)],['b69e5c','889159','9b9953'][i%3],2)
    for x,y in [(232.35,135.13),(231.12,135.32),(230.06,135.23)]:
        rod((x,y,2.775),(x+.22,y,3.57),.064,'68594a',6,1)
        for t in [0,1.57,3.14,4.71]:
            orb(x+.24+.42*cos(t),y+.38*sin(t),3.67,.58,.53,.34,'597639' if t<3 else '496832',1,6)
    for x,y in [(227.12,143.52),(233.07,149.34),(233.2,134.99)]:
        box(x,y,2.46,.16,.16,3.67,'474645')
        box(x,y,5.873,.53,.32,.171,'474645')
        box(x-.092,y,4.88,.041,.169,.96,'faeac4',1)
    for y in [137.2,140.13]:
        band((228.23,y,2.21),(231.15,y,3.245),.224,1.37,'c2b9aa')
def passage():
    mesh('pond-arcade')
    # The openings share a lintel. Resolve the stair behind the east wall and leave an aisle beside it.
    rect(60.98,70.23,2.93,8.81,4.55,4.86,'bcb2a9')
    rect(60.98,62.48,8.81,10.77,4.55,4.86,'bcb2a9')
    rect(67.73,70.23,8.81,10.77,4.55,4.86,'bcb2a9')
    rect(60.9,61.2,2.78,10.9,.17,4.58,'867972')
    rect(61.18,64.62,2.95,3.24,.11,4.73,'ada49b')
    rect(61.17,64.21,10.48,10.81,.21,4.64,'b5aca1')
    for j in range(6):
        z=.568+(j+1)*.164
        rect(62.56,64.18,3.63+j*.321,3.951+j*.321,.33,z,'958e83',0,'b8aea1')
    rect(62.56,64.18,5.556,6.58,.31,1.552,'998f83')
    for j in range(9):
        z=1.552+(j+1)*.161
        rect(62.56,64.18,6.58+j*.323,6.903+j*.323,z-.238,z,'a59e92',0,'c2b9ac')
    striprail((64.18,3.64,.69),(64.18,5.55,1.56),.98,'414342',.32)
    striprail((64.18,6.55,1.56),(64.18,9.46,3.01),.98,'414342',.32)
    rect(62.55,64.18,9.487,10.52,2.67,3.001,'b5aa9c')
    # Garden access on the right side of the flight.
    for j in range(11):
        z=3.001+(j+1)*.169
        rect(64.18+j*.323,64.503+j*.323,8.92,10.49,z-.29,z,'9d968c',0,'bcb4a8')
    striprail((64.18,8.92,3.12),(67.73,8.92,4.86),.93,'464542',.28)
    striprail((64.18,10.46,3.12),(67.73,10.46,4.86),.93,'464542',.28)
    striprail((62.56,9.47,3.01),(62.56,10.49,3.01),.96,'464542',.29)
    rect(61.21,64.21,3.22,10.47,.03,.563,'bdb5ad')
    rect(64.22,70.36,5.14,10.47,.12,.57,'c1b7aa')
    band((67.29,1.22,.226),(67.29,5.14,.57),6.14,.223,'aaa499')
    for j in range(3):
        rect(70.36+.45*j,70.81+.45*j,4.61,8.02,.14,.57-.105*j,'9d9387',0,'c9bfb3')
    rect(61.05,69.12,10.68,15.53,.32,.584,'b4ab9e')
    rect(62.48,64.22,9.65,10.49,.59,2.69,'988e86')
    # Portal to the planted court on the west of the landing.
    rect(60.0,62.5,10.52,16.75,.11,.583,'b2a79c')
    for y in (5.6,7.03,8.5):
        rect(61.19,62.05,y-.623,y+.623,.56,2.717,'424544')
        for j in range(4):rect(62.05,62.09,y-.516,y+.521,.887+j*.422,1.19+j*.422,'50626a' if j%2 else '485455',1)
        rect(62.08,62.13,y-.55,y+.55,2.385,2.666,'994444',1)
    # A shaded wall on the pond side, with slots in lieu of repeated classroom glazing.
    rect(61.03,64.865,-2.04,2.936,-.35,4.86,'aba196')
    for z in [1.23,2.95,4.38]:
        rect(64.865,64.929,-.91,2.527,z,z+.231,'494c49')
        for j in range(4):rect(64.93,64.96,-.91,2.527,z+j*.055,z+j*.055+.02,'87877f',2)
    lawn([(60.6,-3.37),(62.27,-5.83),(65.82,-6.36),(68.23,-5.22),(69.44,-3.36),(67.47,-2.65),(64.49,-2.72)],.393,.15,True)
    rect(64.81,74.79,.82,3.12,4.465,4.605,'b0a698')
    rect(70.22,74.81,3.12,8.193,4.466,4.609,'b0a698')
    rect(64.84,74.78,2.88,3.259,4.182,4.492,'a1978c')
    # Outer returns and lintel of the shaded passage.
    rect(61.04,64.872,-2.04,2.95,4.861,5.39,'a2988a')
    rect(64.842,70.21,2.932,3.253,4.522,5.29,'a79e95')
    band((84.49,8.129,4.986),(90.074,13.952,4.986),.143,4.823,'8f8177',0)
    band((84.49,8.073,3.811),(90.074,13.891,3.811),.079,.084,'503e39',1)
    # Steel doors, riser, soffit and exposed services, 0279 04:59.
    rect(74.63,84.51,8.16,8.37,.16,4.98,'91877f')
    rect(74.63,84.51,7.67,8.17,.104,.354,'baa99a')
    rect(77.86,80.41,8.047,8.161,.355,3.41,'d9d4cd')
    for x in [78.087,79.151]:
        rect(x,x+1.04,8.018,8.061,.365,3.22,'786f65')
        rect(x+.09,x+.932,7.993,8.022,.416,3.14,'867e73',1)
    box(79.141,7.943,2.483,.56,.049,.2,'653531',1)
    for x in [79.053,79.242]:box(x,7.946,1.34,.039,.098,.332,'e2d7c2',1)
    for h in [3.57,3.81]:
        rod((74.62,7.79,h),(84.46,7.79,h),.057,'51423d',7,1)
    for x in [74.96,77.32,80.81,83.27]:box(x,7.78,3.397,.081,.175,1.13,'7c746b',1)
    rod((70.032,3.13,.315),(70.032,3.13,4.648),.087,'d0d0c7',9,1)
    # Service road. Keep the upper walkways, open the junction and return on both sides.
    mesh('service-crossing')
    for x in (92.12,96.1,100.27,107.7,112.5):
        for y in (17.62,31.46,37.19):
            if x in (96.1,100.27)and y==37.19:continue
            box(x,y,.09,.609,.61,4.357,'a89c94')
            box(x,y,.12,.71,.699,.431,'716961',1)
        for a,b in [(17.2,31.7),(31.71,37.7)]:
            rect(x-.238,x+.238,a,b,4.065,4.42,'bfb6ad')
    for y in (17.62,31.46,37.16):
        rect(91.93,113.2,y-.231,y+.233,4.049,4.433,'d5c9b9')
    rect(107.47,117.29,13.94,17.85,4.05,4.407,'c2b8ae')
    rect(107.47,117.27,13.96,14.27,.08,4.087,'8d8078')
    rect(116.68,117.22,14.17,17.47,.14,4.065,'97887f')
    rect(107.56,117.23,46.77,47.186,.14,4.071,'938980')
    rect(107.55,117.24,37.07,46.95,4.056,4.37,'bfb6aa')
    rect(116.74,117.17,37.36,46.91,.18,4.21,'958982')
    for x in (107.82,112.41):
        box(x,46.16,.09,.61,.61,4.154,'ada49a')
        rect(x-.29,x+.31,37.22,46.81,3.767,4.139,'c8bcae')
    rect(89.24,92.12,17.39,37.15,-.51,4.447,'877b74')
    rect(92.18,112.61,30.1,32.28,4.31,4.49,'c6bcb1')
    for y in [30.21,32.2]:
        striprail((92.18,y,4.49),(112.61,y,4.49),1.005,'606559',.71)
        rod((92.18,y,4.957),(112.61,y,4.957),.025,'606558',6,1)
    for poly in [[(96.68,19.8),(99.3,19.71),(99.42,28.07),(98.06,28.36),(96.78,27.4)],[(106.89,23.5),(109.81,23.53),(109.72,28.76),(107.8,29.17),(106.82,28.2)],[(107.61,33.52),(110.51,33.41),(111.4,36.01),(110.31,36.31),(107.68,36.43)]]:
        lawn(poly,.408,.168,True)
        x,y=np.mean(poly,0)
        if x>106:
            for j in range(8):orb(x+.505*cos(j),y+.69*sin(j),.99,.53,.64,.57,'42663a' if j%2 else '597738',1,6)
            continue
        rod((x,y,.41),(x+.3,y,7.74),.139,'726153',7,1)
        for a in np.arange(0,6.1,1.21):orb(x+.3+1.22*cos(a),y+1.22*sin(a),6.76+.5*sin(a*3),1.73,1.68,1.52,'416542',1,6)
    for x,y,h in [(93,19,.32),(100.56,18,.26),(104.68,30,.209),(112.96,23,.228)]:
        rect(x,x+.074,y,y+8,h,h+.019,'d9d5c4',1)

def ascent():
    mesh('arena-ascent')
    p=np.array(ramp)
    v=np.diff(p[:,:2],axis=0);v=v/np.linalg.norm(v,axis=1)[:,None]
    side=np.c_[-v[:,1],v[:,0]]
    q=np.vstack([side[0],.5*(side[1:]+side[:-1]),side[-1]])
    q=q/np.sum(q*q,axis=1)[:,None]
    def lane(i,d,z=0.):
        return (*tuple(p[i,:2]+q[i]*d),p[i,2]+z)
    def segment(i,a,b,dh,color,lod=0):
        face([lane(i,a,dh),lane(i+1,a,dh),lane(i+1,b,dh),lane(i,b,dh)],color,lod)
    for i in range(len(p)-1):
        segment(i,-2.81,2.81,.008,'ac734a'if i==0 else '736660' if i>14 else '626165')
        segment(i,2.81,-2.81,-.34,'9c988e')
        for side in [-1,1]:
            for d in [2.765,2.488]:
                segment(i,side*d-.025,side*d+.025,.018,'a39c8c',1)
            d=2.784*side
            a=lane(i,d);b=lane(i+1,d)
            if side<0 and i<1:continue
            H=.846 if side>0 else .71
            if i>=16 and side<0:continue
            band(lane(i,d,H),lane(i+1,d,H),.212,H+.373,'d6d5ce'if side>0 else'b2bbb9',0,True)
            band(lane(i,d,H+.045),lane(i+1,d,H+.045),.237,.065,'ebe8df')
            striprail(lane(i,d,H+.025),lane(i+1,d,H+.025),.238,'858f93',1.48)
            if side<0 and 9<=i<15:
                for j in range(1,10):band(lane(i,d,H+.34*j),lane(i+1,d,H+.34*j),.013,.02,'6f7976',1)
                for t in np.arange(0,1,.19/max(.4,mathdist(a,b))):
                    x,y,z=(1-t)*np.array(a)+t*np.array(b)
                    box(x,y,z+H,.014,.014,3.132,'777b75',2)
                box(*lane(i,d,H),.09,.09,3.15,'545b5d')
                band(lane(i,d,H+3.15),lane(i+1,d,H+3.15),.085,.075,'7b8480')
        if i in (1,3,5,9,13,15):
            band(lane(i,-2.66,.026),lane(i,2.66,.026),.106,.024,'c8c3b8')
            band(lane(i,-2.66,.03),lane(i,2.66,.03),.033,.01,'464649',1)
    for i in (2,3,4,5,6):
        x,y,z=lane(i,-3.232)
        box(x,y,4.03,.57,.718,7.22,'d7d9d4')
        box(x,y,z,.596,.738,1.38,'afb7bc')
        for shift in (-.251,.251):
            for r in range(12):box(x+shift,y+.379,z+.149*r,.078,.071,.149,'e8e6df' if r%2 else'313534',1)
    for i in range(2,9):
        a,b=lane(i,-2.96),lane(i+1,-2.96)
        face([(*a[:2],11.52),(*b[:2],11.52),(*b[:2],10.915),(*a[:2],10.915)],'c8c7c0')
        for h,col in [(10.921,'bcb8ab'),(11.533,'ae6c5b')]:
            strip=[(*lane(j,d)[:2],h)for j,d in [(i,-3),(i+1,-3),(i+1,-11),(i,-11)]]
            face(strip,'b4b2ac' if h<11 else col)
    # A level apron beside the stair to the stands. No vertical panel across the exit.
    rect(49.82,55.73,76.95,83.95,11.132,11.55,'ac7362')
    rect(50.09,55.73,79.2,80.01,10.784,11.55,'a56959')
    box(55.64,81.524,11.482,.18,5.01,1.109,'d9d8d2')
    striprail((55.66,79.02,12.56),(55.66,84.03,12.56),.23,'686f70',1.15)
    for i in range(5):
        z=4.231
        band((7+i*.071,97,z+.012),(7+i*.071,101.84,z+.012),.038,.02,'454544',1)
def mathdist(a,b):return hypot(a[0]-b[0],a[1]-b[1])
def court(x,y,z,net=True):
    a,b=x-3.05,x+3.05;d=6.7
    rect(a-.54,b+.54,y-d-.57,y+d+.57,z-.018,z,'b57547',0,'b77446')
    for v in (-1,1):
        for m in (3.05,2.59):
            u=x+v*m
            rect(u-.023,u+.023,y-d,y+d,z,z+.015,'f9e5cd',1)
        for m in (1.98,5.94,6.7):
            u=y+v*m
            rect(a,b,u-.023,u+.023,z,z+.015,'fae7d3',1)
        box(x,y+v*4.34,z,.039,4.72,.014,'f7dfbf',1)
        if net:
            box(x+3.12*v,y,z,.066,.058,1.56,'d6aa37')
            box(x+3.218*v,y,z,.306,.42,.095,'bb9125',1)
    if net:
        box(x,y,z+1.521,6.276,.036,.042,'e8d4bb')
        for i in range(6):box(x,y,z+.797+i*.134,6.26,.018,.017,'716151',1)
        for i in range(40):box(a+.157*i,y,z+.79,.014,.018,.73,'655750',2)
def field():
    mesh('arena-bays')
    # Preserve the surveyed 29/32/33 nets, extend the open row across the adjacent column bays.
    for x in (-25.1,-16.05,-7.018,1.37):
        for y in (-67.45,-50.08):
            if x<-22 and y<-60:continue
            if x>0:continue
            court(x,y,4.301)
    # Strip behind the gate, the orange run-off and the green dividers on the inner edge.
    for x in (-16.91,-7.84,1.29,10.38,19.46,28.52):
        court(x,80.431,4.298)
    for x in [6.12,15.18,24.31,33.39]:
        box(x,89.651,4.217,.843,.868,6.257,'dcdedc')
        box(x,89.651,4.222,.865,.882,2.018,'81878a')
        for side in (-.38,.38):
            for j in range(10):box(x+side,90.119,4.43+.133*j,.079,.056,.133,'e0b54d'if j%2 else'292c30',1)
    for a,b in [(-17.8,-4.9),(1.3,29.47)]:
        rect(a,b,92.18,94.053,4.237,4.294,'674638')
        for y in [92.25,93.981]:
            for x in np.arange(a,b-.58,.889):rect(x,x+.544,y,y+.058,4.292,4.303,'e9d5bd',1)
    for x in [13.12,16.153,19.208,22.264,25.31]:
        box(x,87.91,4.41,2.98,.069,1.69,'165847')
        for u in [-1.47,1.47]:
            box(x+u,87.91,4.27,.051,.05,1.89,'4a5052',1)
            box(x+u,87.91,4.292,.119,.421,.043,'43484a',1)
        for dz in [.069,1.658]:box(x,87.964,4.41+dz,2.955,.033,.038,'568475',1)
    # The burgundy bench and escape aisle south of the open nets in 0276.
    box(-.47,-81.07,4.28,5.04,1.392,.453,'832c36')
    for x in (12.32,21.55,30.59):
        box(x,-77.51,4.31,.826,.256,1.16,'4a4c48')
        for j in range(7):box(x-.384+j*.126,-77.666,4.35,.054,.076,1.08,'818782',2)
def build():
    g.portal();g.courts()
    dorm();eight();nine();passage()
    ascent();field()
    # Translate from stadium frame, both axes share the same seven degree rotation.
    for name in ['arena-ascent','arena-bays']:
        for part in g.parts[name]:
            for j,(v,col) in enumerate(part):part[j]=([(x+210*g.C+264*g.S,y+210*g.S-264*g.C,z) for x,y,z in v],col)
    with tempfile.TemporaryDirectory() as work:
        g.W=Path(work)
        g.write()
    doc=json.loads((g.OUT/'draw.json').read_bytes())
    for m in doc['meshes']:
        if m['tag'].startswith('academic/arena-'):m['tag']=m['tag'].replace('academic/','sport/')
    (g.OUT/'draw.json').write_bytes(json.dumps(doc,separators=(',',':')).encode())
    (g.ROOT/'js/ground-profile.js').write_bytes(('export const incline='+json.dumps(ramp,separators=(',',':'))+';\n').encode())
if __name__=='__main__':build()

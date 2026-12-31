"""Rebuild the teaching entrance and linked courts, in campus metres.
Run from the project or web root. Geometry is made here, no external maps,
full frame images or private footage are needed for this build.
Sources: station 0279 at 17700, 17979, 18325, 18624, 19285; 37987–43500.
The steps, storefront heights, planters and air wells are visual estimates.
"""
from pathlib import Path
from math import sin,cos,radians,pi
import gzip,json
import numpy as np
from shapely import Polygon,constrained_delaunay_triangles
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
ROOT=Path('Campus360') if Path('Campus360/vendor').exists() else Path('.')
OUT=ROOT/'assets/teaching'
W=Path('work/teaching31')
C=cos(radians(7))
S=sin(radians(7))
font=TTFont(ROOT/'vendor/display.woff2')
glyphs=font.getGlyphSet()
seed=np.random.default_rng(31027)
parts={}
def mesh(name):
    global part
    part=parts.setdefault(name,[[],[],[]])
def face(p,col,lod=0):
    part[lod].append((p,bytes.fromhex(col)))
def rect(x0,x1,y0,y1,z0,z1,col,lod=0,top=None):
    a=(x0,y0,z0);b=(x1,y0,z0);c=(x1,y1,z0);d=(x0,y1,z0)
    e=(x0,y0,z1);f=(x1,y0,z1);g=(x1,y1,z1);h=(x0,y1,z1)
    for p in ((a,b,f,e),(b,c,g,f),(c,d,h,g),(d,a,e,h),(a,d,c,b)):face(p,col,lod)
    face([e,f,g,h],top or col,lod)
def box(x,y,z,w,d,h,col,lod=0,top=None):rect(x-w*.5,x+w*.5,y-d*.5,y+d*.5,z,z+h,col,lod,top)
def rod(a,b,r,col,n=6,lod=2):
    v=np.subtract(b,a);v=v/np.linalg.norm(v)
    x=np.cross(v,[0,0,1] if abs(v[2])<.9 else [1,0,0]);x=x*r/np.linalg.norm(x);y=np.cross(v,x)
    k=[x*cos(i*2*pi/n)+y*sin(i*2*pi/n) for i in range(n)]
    for p,q in zip(k,k[1:]+k[:1]):face([a+p,a+q,b+q,b+p],col,lod)
def orb(x,y,z,w,d,h,col,lod=1,n=7):
    def ring(a):
        return [(x+w*cos(t)*cos(a),y+d*sin(t)*cos(a),z+h*sin(a)) for t in np.arange(n)*2*pi/n]
    prev=ring(-1.22)
    for a in [-.47,.32,1.14]:
        cur=ring(a)
        for j in range(n):face((prev[j-1],prev[j],cur[j],cur[j-1]),col,lod)
        prev=cur
    for j in range(n):face((prev[j-1],prev[j],(x,y,z+h)),col,lod)
def bed(x0,x1,y0,y1,lo,hi,leg=False):
    rect(x0,x1,y0,y1,lo,hi,'847c73',0,'726752')
    rect(x0-.055,x1+.055,y0-.055,y1+.055,hi-.088,hi+.03,'bcb1a4',1,'d2cbc1')
    rect(x0+.12,x1-.12,y0+.12,y1-.12,hi,hi+.44,'64702b',0,'94a744')
    for x in np.arange(x0+.36,x1-.12,.68):
        for y in np.arange(y0+.38,y1-.11,.68):
            if x>x0+1.41 and y>y0+1.26 and y<y1-1.1 and x<x1-1:continue
            z=hi+seed.uniform(.28,.46)
            orb(x,y,z,.44,.38,seed.uniform(.21,.35),seed.choice(['85973a','96993c','667b31','839334','a4a64d'] if leg else ['496124','66783a','788935','566d2d']),1,5)
class Pen(BasePen):
    def _moveTo(self,p):self.pts=[np.array(p)]
    def _lineTo(self,p):self.pts.append(np.array(p))
    def _qCurveToOne(self,p,b):
        a=self.pts[-1]
        for t in [.33,.67,1]:self.pts.append(a*(1-t)**2+2*(1-t)*t*np.array(p)+t*t*np.array(b))
    def _curveToOne(self,p,q,b):
        a=self.pts[-1]
        for t in [.33,.67,1]:self.pts.append(a*(1-t)**3+3*t*(1-t)**2*np.array(p)+3*t*t*(1-t)*np.array(q)+t**3*np.array(b))
    def _closePath(self):
        if len(self.pts)>2:self.shape=self.shape.symmetric_difference(Polygon(self.pts).buffer(0))
def label(text,x,y,z,h,col,lod=1,ascii=False):
    # Lithographic strokes on the west-facing entrance.
    active=TTFont(ROOT/'vendor/mono.woff2') if ascii else font
    pool=active.getGlyphSet()
    for i,ch in enumerate(text):
        if ch==' ':continue
        pen=Pen(pool);pen.shape=Polygon()
        pool[active.getBestCmap()[ord(ch)]].draw(pen)
        geom=pen.shape.simplify(3.2)
        for tri in constrained_delaunay_triangles(geom).geoms:
            u=np.array(tri.exterior.coords[:3])*h/active['head'].unitsPerEm
            if not tri.exterior.is_ccw:u=u[::-1]
            face([(x,y+(len(text)*.5-i)*h*(.605 if ascii else 1.12)-a,z+b)for a,b in u],col,lod)
def stairs(x,y0,y1,z,n,tread,rise,splay=0):
    for j in range(n):
        a=x+tread*j;b=a+tread;h=z+rise*(j+1)
        k=(n-1-j)*splay
        rect(a,b+.004,y0-k,y1+k,.185,h-.044,'827e76',0,'b5b1a8')
        rect(a-.023,b+.003,y0-k-.018,y1+k+.018,h-.044,h,'c0b9ad',0,'d6d0c5')
        rect(a+.045,a+.089,y0-k,y1+k,h,h+.0025,'797773',2)
def portal():
    mesh('t1-portico')
    # Film shows broad splayed lower steps, a deep landing, then two
    # parallel approaches separated by a long raised bed, and a final flight.
    # Low forecourt falls northwards towards the level side corridor.
    def paver_z(y):
        return float(np.interp(y,[3,12,20,24,30,36,40],[.473,.511,.52,.486,.397,.287,.243]))
    for j in range(12):
        y=3.9+j*3.004
        for a,b,col in [(y,y+2.885,'c7afa1' if j%2 else 'c5ab9a'),(y+2.885,y+3.004,'e1d5bf')]:
            lo=paver_z(a);hi=paver_z(b)
            face([(-22.13,a,lo),(-16.212,a,lo),(-16.212,b,hi),(-22.13,b,hi)],col)
            for x in [-21.58,-18.03]:
                face([(x,a,lo+.005),(x+.13,a,lo+.005),(x+.13,b,hi+.005),(x,b,hi+.005)],'e1d5bf',1)
    stairs(-16.32,5.5,37.5,.435,6,.353,.159,.285)
    rect(-14.205,-10.39,5.5,37.5,.182,1.389,'918c84',0,'d6cfc0')
    for left,right in [(7.48,16.8),(25.7,35.18)]:
        stairs(-10.39,left,right,1.389,6,.355,.157)
        rect(-8.26,-5.18,left,right,.185,2.331,'a69d94',0,'c9c3b6')
    stairs(-5.18,7.48,35.18,2.331,8,.349,.16)
    rect(-2.39,.13,5.5,37.5,.153,3.611,'958f89',0,'bdb8b0')
    for x in np.arange(-13.42,-10.44,.81):rect(x,x+.012,5.5,37.5,1.389,1.392,'a6a298',2)
    for y in np.arange(5.53,37.49,.81):rect(-14.20,-10.39,y,y+.011,1.389,1.392,'aaa398',2)
    bed(-10.34,-5.17,16.8,25.7,.24,2.30,True)
    for a,b in [(5.5,7.48),(35.18,37.5)]:
        bed(-13.88,-9.44,a,b,.195,1.94)
        bed(-9.42,-5.16,a,b,.195,2.57)
        bed(-5.14,-2.4,a,b,.195,3.4)
        for i in range(3):orb(-8.28,.5*(a+b),3.43+i*.48,.88-.21*i,.78-.166*i,.51,'475b2e',1,10)
    # Charcoal stair towers, cream granite rain screen and a white pergola.
    for a,b in [(.14,6.61),(36.22,39.66),(44.13,53.03)]:
        rect(-1.12,.25,a,b,.189,14.35,'655f5a',0,'a2a095')
        rect(-1.31,.71,a-.087,b+.087,14.28,14.56,'8a8881')
        for y in np.arange(a+.23,b-.21,.62):box(-1.127,y,.304,.016,.014,13.921,'77706b',2)
        for z in np.arange(.87,14.24,.62):box(-1.127,(a+b)/2,z,.016,b-a,.011,'837a6f',2)
    for a,b in [(1.39,5.98),(36.39,39.31),(40.12,44.05)]:
        for k in range(3):
            z=4.79+3.121*k
            rect(-1.175,-.86,a,b,z,z+2.61,'302e2a')
            for j in range(3):
                w=(b-a)/3
                rect(-1.194,-1.175,a+w*j+.088,a+w*(j+1)-.089,z+.086,z+2.492,'344047' if j!=1 else '475961',1)
            rect(-1.225,-1.196,a,b,z+1.98,z+2.107,'655452',1)
    rect(-1.248,.012,39.65,44.14,4.16,4.784,'87827c')
    rect(-1.137,.012,39.65,44.14,4.78,13.747,'766f69')
    rect(-1.176,.012,39.65,44.14,13.717,14.421,'928980')
    for y in [39.71,44.21]:box(-.62,y,.18,1.15,.20,4.032,'b4b2ad')
    for a,b in [(6.61,12.64),(12.98,16.38),(16.72,20.13),(20.47,23.88),(24.22,27.63),(27.97,30.96),(31.3,36.21)]:
        rect(-.942,.06,a,b,3.605,6.576,'302d2e')
        rect(-.961,-.941,a+.114,b-.114,3.726,6.434,'233034' if 12.95<a<28 else '394448')
        rect(-1.117,.053,b,b+.334,3.61,6.95,'d4cbbf')
        rect(-.99,-.948,a,b,5.936,6.006,'625953',1)
        rect(-.99,-.948,(a+b)*.5-.03,(a+b)*.5+.03,3.641,5.941,'625953',1)
        if a>12 and b<28:
            for t in [-.16,.16]:box(-1.022,(a+b)*.5+t,4.33,.077,.055,.95,'e4e2d5',1)
    rect(-1.32,.36,6.616,36.22,6.46,7.204,'dfd7c9')
    label('教学楼',-1.338,23.019,6.669,.544,'453935')
    label('Teaching Building',-1.339,20.223,6.623,.312,'453935',2,True)
    rect(-1.63,.46,6.4,36.36,7.156,7.667,'493c37')
    rect(-2.1,.46,6.49,36.29,7.66,13.103,'c8bdb0',0,'a9a097')
    for y in np.linspace(6.53,36.27,25):box(-2.11,y,7.68,.023,.018,5.42,'8f867c',1)
    for z in np.linspace(7.688,13.077,8):box(-2.111,21.4,z,.019,29.76,.024,'908982',1)
    for y in np.linspace(5.95,36.85,23):box(-1.439,y,13.11,4.42,.196,.244,'eeeae0',0)
    for x in (-3.56,-.843):box(x,21.4,13.197,.172,31.163,.293,'e6e0d6')
    for a in [0,35.8]:
        for y in np.arange(a,a+7.78,1.044):box(-.646,y,14.749,5.32,.122,.18,'eae8e1')
        for x in [-3.232,-.813,1.81]:
            box(x,a+3.62,14.862,.164,7.84,.215,'e6e2d8')
            if x> -2:
                for y in [a+.2,a+7.21]:box(x,y,13.01,.18,.18,1.79,'e8e7df')
    for y in (45.11,49.09,53.07):
        rod((-17,y,.2),(-17,y,.49),.223,'9e9a8e',10,1)
        orb(-17,y,.64,.404,.404,.403,'dad6cd',1,12)
    # Number on the dark wall by the porte-cochere.
    label('1',-1.151,46.337,11.73,2.155,'eeeee7',0,True)
    label('号教学楼',-1.177,45.177,12.711,.348,'e4e2df')
    mesh('t2-west')
    rect(-.56,.104,64.101,104.98,.18,20.91,'6c6660')
    for j in range(4):
        z=4.393+j*3.893
        for k in range(8):
            a=69.753+k*4.294
            rect(-.598,-.53,a,a+3.299,z+.583,z+2.66,'363738')
            for t in range(3):
                rect(-.643,-.589,a+.1+t*1.068,a+1.06+t*1.068,z+.673,z+2.54,'44565e' if (t+j)%2 else '586669',1)
            box(-.693,a+1.651,z+2.05,.105,3.331,.065,'67645f',1)
            box(-.692,a+1.651,z+.475,.351,3.418,.117,'b5aaa0',1)
    for i in range(9):
        y=65.079+4.697*i
        box(-.974,y,.178,.914,.645,4.35,'b4ab9d')
    box(-.744,84.415,4.203,1.751,40.68,.41,'bcb3a6')
    for i in range(7):
        box(-.591,68.703+i*4.728,.43,.057,3.993,3.51,'363d3b')
    # White numeral 2, south corner.
    label('2',-.637,67.723,18.113,2.349,'edece8',0,True)
    label('号教学楼',-.603,65.74,19.223,.446,'fafaf8')
    # Tree rings and low seats in the west garden. Preserve a continuous
    # north/south walkway outside the brick hardstand.
    for x,y,z,r in [(-41.5,66.2,.675,2.23),(-32.37,64.82,.483,1.73),(-26.3,76.5,.407,2.44),(-38.2,79.66,.571,1.95),(-16.0,68.18,.436,1.86),(-15.37,86.42,.294,1.66),(-29.55,89.24,.292,1.44)]:
        rod((x,y,z-.367),(x,y,z+.206),r,'946f5e',20,0)
        rod((x,y,z+.206),(x,y,z+.269),r+.071,'bcae9b',20,0)
        for i in range(18):
            a=2*pi*i/18;b=2*pi*(i+1)/18
            face([(x,y,z+.277),(x+(r+.067)*cos(a),y+(r+.067)*sin(a),z+.277),(x+(r+.067)*cos(b),y+(r+.067)*sin(b),z+.277)],'b1a796',0)
            face([(x,y,z+.282),(x+(r-.21)*cos(a),y+(r-.21)*sin(a),z+.282),(x+(r-.21)*cos(b),y+(r-.21)*sin(b),z+.282)],'534834',0)
            if i%2==0:orb(x+(r-.631)*cos(a),y+(r-.631)*sin(a),z+.396,.505,.506,.355,'71792f' if i%4 else '4e6629',1,5)
    for x,y,z in [(-45.85,74.21,.94),(-20.53,81.34,.361),(-35.07,70.41,.528)]:
        for d in [-1.24,1.24]:box(x+d,y,z-.165,.267,.71,.641,'8c7866')
        for d in [-.28,-.092,.092,.28]:box(x,y+d,z+.478,3.16,.16,.079,'98744e',1)
def balustrade(x,a,b,z):
    for j in range(4):box(x,(a+b)*.5,z+.31+j*.188,.061,b-a,.052,'403d3b',1 if j!=3 else 0)
    for y in np.linspace(a+.04,b-.04,round((b-a)/1.28)):box(x,y,z,.071,.069,.934,'4b4947',1)
def paint(x0,y0,x1,y1,w,col,z=.355):
    n=np.array([y1-y0,x0-x1]);a,b=n*.5*w/np.linalg.norm(n)
    face([(x0+a,y0+b,z),(x1+a,y1+b,z),(x1-a,y1-b,z),(x0-a,y0-b,z)],col,1)
def courts():
    mesh('t6-gallery')
    # Cut away the western infill, set the new colonnade back from the
    # road, close the two returns. Leave sky visible between the decks.
    rect(105.9,121.2,49.55,51.18,.13,21.612,'8e8176',0,'928a7e')
    rect(105.91,121.2,70.06,72.84,.13,21.623,'867f76',0,'9a9089')
    rect(117.731,121.1,51.16,70.1,.15,3.999,'3c3633')
    rect(117.707,117.735,58.16,63.883,.293,3.833,'27241f')
    for y in (58.198,63.878):box(117.619,y,.319,.337,.23,3.532,'645c51')
    # Small tilted notice stands against the south wall, off the roadway.
    for j in range(3):
        x=108.32+1.16*j
        for dx in [-.407,.407]:
            rod((x+dx,51.871,.337),(x+dx,51.577,1.471),.034,'403937',5,1)
            rod((x+dx,51.36,.337),(x+dx,51.577,1.471),.034,'403937',5,1)
        face([(x+.391,51.829,.47),(x-.391,51.829,.47),(x-.391,51.591,1.433),(x+.391,51.591,1.433)],'dedcd2',1)
        for dh in (0,.748):
            face([(x+.391,51.844-.247*dh,.47+dh),(x-.391,51.844-.247*dh,.47+dh),(x-.391,51.796-.247*dh,.657+dh),(x+.391,51.796-.247*dh,.657+dh)],'338467' if j!=2 else 'cd6f39',1)
    for k in range(4):
        z=4.628+4.16*k
        rect(108.181,121.62,50.87,53.16,z-.496,z,'c2b8a9',0,'a5a098')
        rect(108.191,121.63,68.16,70.106,z-.484,z,'c2b8a9',0,'a5a098')
        for y in (53.154,68.16):
            for h in [.226,.434,.642,.862]:box(113.251,y,z+h,10.75,.059,.052,'484442',1)
            for x in np.arange(108.434,118.39,1.332):box(x,y,z,.061,.059,.907,'403c3a',1)
        # The four openings behind the bridge have very different depths
        # from a dark rectangle pasted flush to a facade.
        for y in (51.4,69.71):
            for x in (108.143,111.331,114.519,117.707):
                box(x,y,z+.16,2.76,.36,3.244,'443f3a')
                for delta in [-.637,.637]:box(x+delta,y,z+.642,1.128,.421,2.373,'353c3c',1)
        rect(115.28,121.786,50.54,70.54,z-.641,z,'b8ac9e',0,'a99c8c')
        rect(115.052,115.439,50.56,70.56,z-.713,z+.071,'d5c9b7')
        for y in (51.57,55.235,59.201,63.21,67.731,69.764):
            box(118.41,y,z-.657,6.73,.227,.39,'bdb5aa')
        balustrade(115.242,51.27,70.05,z+.052)
        for y in [53.13,56.88,64.27,68.19]:
            box(119.25,y,z-.665,.654,.124,.031,'ffefd1',1)
    rect(114.712,121.65,50.56,70.46,20.287,20.814,'c8bead',0,'a9a298')
    rect(114.696,114.923,50.56,70.46,20.812,21.331,'c0b3a1')
    for a,b in [(50.87,53.16),(68.16,70.106)]:
        rect(106.33,121.64,a,b,20.319,20.814,'c8bead',0,'a9a298')
    for y in (51.265,54.712,58.511,64.839,68.336,69.991):
        box(115.052,y,.16,.596,.561,20.44,'9f9589')
        box(115.045,y,.29,.681,.672,.38,'6a625c')
        for z in np.arange(1.03,4.1,.36):box(114.742,y,z,.041,.561,.011,'aba295',2)
    for y in [51.411,69.666]:
        for x in (106.12,110.32):
            box(x,y,.148,.697,.667,20.73,'9e958a')
    for y in np.arange(51.76,69.66,2.25):
        if 57.5<y<64.01:continue
        box(117.697,y,.568,.086,1.97,2.64,'38302d')
        for i in range(4):
            box(117.644,y-.72+.481*i,1.002,.053,.414,1.699,'6a4133' if i<2 else '735749',1)
        box(117.571,y,2.271,.061,1.894,.064,'ab9d8b',1)
    for y in [55.811,65.684]:
        rod((114.187,y,.31),(114.187,y,.894),.598,'988773',10,1)
        rod((114.187,y,.827),(114.187,y,.967),.674,'b4a894',10,1)
        orb(114.187,y,1.045,.68,.68,.51,'586734',1)
        rod((114.187,y,.907),(114.187,y,1.827),.077,'584938',6,1)
        orb(114.187,y,1.948,.72,.71,.62,'677c3c',1)
    mesh('t2-underpass')
    # The lobby opens onto the posted notices and the marked bicycle court.
    # Slightly raised asphalt masks the previous patchwork on the floor.
    rect(86.193,113.936,52.371,68.614,.15,.343,'655e5a',0,'797674')
    rect(94.172,105.685,44.112,52.37,.15,.343,'655e5a',0,'777473')
    rect(95.35,105.586,68.615,93.422,.143,.343,'655e5a',0,'74726f')
    rect(84.732,95.349,68.615,78.137,.133,.343,'695d51',0,'918477')

    rect(113.937,117.82,51.152,70.123,.15,.343,'756a62',0,'928574')
    rect(105.631,113.937,51.152,52.369,.156,.343,'756a62',0,'817870')
    rect(105.631,113.937,68.616,70.126,.156,.343,'756a62',0,'817870')
    rect(85.184,94.168,44.197,52.367,.166,.363,'736357',0,'988878')
    # Flush return at the previously bare mouth of the two tunnels.
    for x,z,b,h in [(72.06,.526,76.313,.469),(76.313,.469,86.193,.343)]:
        face([(x,54.4,z),(b,54.4,h),(b,64.333,h),(x,64.333,z)],'6c6966')
    for y in np.arange(45.08,92.,4.35):paint(101.881,y,101.881,y+2.18,.116,'d5ae67')
    for y in [51.933,52.221,77.827,78.139,90.885]:
        paint(97.332,y,105.47,y,.132,'c7a760')
    for x in [97.729,104.811]:paint(x,76.139,x,93.11,.109,'e0d8c9')
    for y in [54.406,56.992,59.587,64.75,67.327]:
        paint(106.86,y,113.09,y,.104,'ebe3d4')
    paint(106.86,54.406,106.86,59.587,.106,'e4dccb')
    paint(106.86,64.75,106.86,67.327,.106,'e4dccb')
    paint(113.09,54.406,113.09,59.587,.106,'e4dccb')
    paint(113.09,64.75,113.09,67.327,.106,'e4dccb')
    for y in [54.781,63.336]:
        paint(86.411,y,93.66,y,.102,'e5dece')
    paint(86.287,59.22,94.301,59.22,.102,'dec286')
    for x in [86.233,86.515,95.18]:paint(x,54.912,x,63.214,.126,'d7b879')
    for sign in [1,-1]:
        x=90.53;y=59.22-sign*2.11
        paint(x-1.64*sign,y,x+1.49*sign,y,.15,'e6e2d6')
        for i in [-1,1]:paint(x+.303*sign,y+.446*i,x+1.474*sign,y,.17,'e6e2d6')
    for x in (87.307,92.81,95.85,98.61,102.03):
        box(x,47.019,3.819,.227,4.192,.458,'b2a998')
        for y in (45.541,48.462):
            box(x,y,3.776,.592,.241,.071,'716961',1)
            box(x,y,3.75,.49,.157,.045,'fff4d2',1)
    # Structural piers below the crossing and grouped downpipes.
    for x in [98.039,105.981]:
        for y in [45.787,48.667]:
            box(x,y,.129,.829,.834,20.232,'9e978b')
            box(x,y,.241,.865,.876,.407,'81786d')
            for z in np.arange(.779,3.937,.264):box(x,y,z,.846,.846,.012,'c3b8a7',2)
        rod((x+.518,49.087,.38),(x+.518,49.087,20.251),.083,'d5d1c8',8,1)
        for z in np.arange(.68,19.82,1.62):rod((x+.518,49.087,z),(x+.518,49.087,z+.071),.105,'857b74',8)
    for y in [49.,49.35]:
        box(101.97,y,4.08,8.281,.143,.315,'d6ccc0')
    for z in (4.61,8.649,12.675,16.635):
        for x in (93.176,101.805):
            box(x,49.116,z-.234,6.15,.304,.263,'cfbda9')
    for x in (96.713,105.329):
        box(x,85.361,.21,.86,12.81,3.793,'514944')
        for y in np.arange(79.105,92.,.613):box(x,y,.24,.876,.012,3.722,'655a54',2)
        for z in np.arange(.66,3.91,.479):box(x,85.365,z,.877,12.85,.016,'655a54',2)
    for y in [78.743,82.473,86.154,90.129]:
        box(101.18,y,3.918,8.445,.353,.559,'ded8cc')
        box(101.298,y,3.845,.76,.17,.079,'fff5d7',1)
    box(104.793,79.384,1.728,.07,.426,.237,'ca3e2c',1)
    box(104.743,79.395,1.829,.042,.182,.037,'ede5d4',1)
    box(104.743,79.396,1.772,.042,.037,.145,'ede5d4',1)
    # Service conduits and the deep reveals under the fifth teaching wing.
    for x in [98.14,104.16]:
        for z,r in [(3.714,.044),(3.582,.026)]:
            rod((x,78.93,z),(x,92.03,z),r,'7b7b76',7)
        for y in np.arange(79.5,92.,1.4):
            box(x,y,3.493,.14,.052,.384,'848482',2)
    for y in [45.181,48.827]:
        for z in [5.971,10.028,14.057,18.123]:
            box(102.03,y,z,7.811,.072,.077,'564c41',1)
    for x in (87.69,94.761,99.328,107.667):
        for z in np.arange(.58,3.616,.3):box(x,45.664,z,.74,.739,.011,'aea79e',2)
    for y in (53.431,68.009):
        box(109.58,y,3.512,5.991,.277,.729,'b5aba1')
        for x in [108.13,111.24]:
            box(x,y,3.455,.719,.133,.069,'eae3d7',1)
    # Two large public notice boards either side of the main approach,
    # with a red and a green banner, as visible looking back in 0279.
    for a,b in [(87.603,91.935),(91.988,96.32)]:
        color='965043' if a<90 else '377669'
        rect(a,b,50.119,50.301,.689,2.831,'e4e2d8',1)
        for x in (a+.162,b-.162):box(x,50.177,.256,.093,.094,2.683,'8e9894',1)
        rect(a+.065,b-.062,50.312,50.348,.951,2.663,color,1)
        for j in range(4):
            rect(a+.205+j*.971,a+1.093+j*.971,50.348,50.364,1.035,2.311,'d8d8c7',2)
        for z in np.arange(1.186,2.178,.134):box((a+b)/2,50.375,z,3.59,.021,.027,'949288',2)
    for x in (80.17,83.913):
        box(x,59.123,3.864,.186,9.469,.352,'c2b9ab')
        box(x,59.13,3.821,.234,1.013,.066,'fff5db',1)
    for x in np.arange(76.68,84.447,.618):
        for y in [54.367,64.437]:box(x,y,.236,.013,.133,3.44,'7b7067',2)
    for z in np.arange(.54,3.735,.437):
        for y in [54.367,64.437]:box(80.292,y,z,8.325,.151,.014,'7d726a',2)
    for y in [56.2,64.281,72.08]:
        for z in np.arange(5.972,17.51,3.608):
            box(84.729,y+1.172,z+1.012,.215,3.414,.093,'b1aaa4',1)
            for q in [0,.913,1.71,2.51,3.337]:box(84.739,y-.495+q,z,.111,.066,1.052,'b0aaa3',1)
    for z in (5.231,8.843,10.82,12.449,14.435,16.048,18.077):
        for y in (60.808,62.064,63.32):
            for t in [-.13,.0,.13]:box(85.167,y+t,z+.317,.045,.017,.497,'cac6bc',2)
    for x in np.arange(85.53,96.217,1.557):
        box(x,78.253,.391,.063,.138,2.864,'453e36',1)
        box(x+.49,77.71,3.573,.831,1.339,.144,'665449',1)
    for x in [86.73,90.5,94.6,98.7,102.8,106.9]:
        for z in [4.11,8.04,11.97,15.9]:
            box(x,78.61,z-.089,.15,3.387,.169,'bfb5a6',1)
    for x in [92.67,95.346]:
        box(x,74.339,.362,.106,1.034,.815,'484139',1)
        box(x,74.339,1.137,.175,1.067,.062,'987652',1)
    box(94.,74.343,1.19,3.136,1.127,.099,'957653',1)
    for y in [73.441,75.18]:
        box(94.,y,.69,3.242,.358,.096,'977253',1)
        for x in [92.722,95.287]:box(x,y,.31,.124,.307,.394,'4a4036',1)
def write():
    OUT.mkdir(exist_ok=True,parents=True)
    W.mkdir(exist_ok=True,parents=True)
    import trimesh
    data=bytearray()
    doc=dict(version=1,meshes=[],buffer='draw.bin',raw='draw-raw.bin',textures=[])
    def put(a):
        while len(data)%4:data.append(0)
        offset=len(data);data.extend(a.tobytes());return offset
    scene=trimesh.Scene()
    for name,levels in parts.items():
        vertices=[];indices=[];colors=[];bounds=[]
        for faces in levels:
            for pts,col in faces:
                start=len(vertices)
                vertices.extend(pts)
                colors.extend([list(col)]*len(pts))
                indices.append((start,start+1,start+2))
                if len(pts)==4:indices.append((start,start+2,start+3))
            bounds.append(len(indices)*3)
        p=np.array(vertices);ix=np.array(indices)
        x,y,z=p.T
        pos=np.c_[x*C+y*S-386.,z,x*S-y*C-103.]
        m=trimesh.Trimesh(pos,ix,vertex_colors=np.array(colors,dtype='u1'),process=False)
        scene.add_geometry(m,node_name=name,geom_name=name)
        n=np.array(m.vertex_normals)
        normals=np.rint(np.c_[n,.88+.09*n[:,1]]*127).astype('i1')
        srgb=np.array(colors)/255.
        rgba=np.rint(255*np.c_[np.where(srgb>.04045,((srgb+.055)/1.055)**2.4,srgb/12.92),np.full(len(srgb),.869)]).astype('u1')
        lo=pos.min(0);step=(pos.max(0)-lo)/65535
        q=np.rint((pos-lo)/step).astype('<u2')
        size=2 if len(pos)<65535 else 4
        doc['meshes'].append(dict(tag='academic/'+name,mat='teaching',lo=lo.tolist(),step=step.tolist(),count=len(q),p=put(q),n=put(normals),c=put(rgba),ix=put(ix.astype('<u'+str(size))),size=size,levels=bounds))
        print(name,len(pos),bounds)
    doc['length']=len(data)
    (OUT/doc['buffer']).write_bytes(gzip.compress(data,compresslevel=7,mtime=0))
    (OUT/doc['raw']).write_bytes(data)
    (OUT/'draw.json').write_text(json.dumps(doc,separators=(',',':')),'utf8')
    (W/'add-on.glb').write_bytes(scene.export(file_type='glb'))
if __name__=='__main__':
    portal()
    courts()
    write()

{
  const WALL = `
const float CELL=48.;
float quiet=1.;
float map(vec2 c);
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec2 face(vec3 q,vec3 n){return n.z!=0.?q.xy:n.x!=0.?q.zy:q.xz;}
float wall(vec2 p,vec2 eye,out vec3 q,out vec3 n,out vec2 c){
  vec2 r=(p-eye)/900.;
  r+=vec2(lessThan(abs(r),vec2(1e-4)))*2e-4;
  vec2 go=sign(r),t;
  float z=0.;
  c=floor(p/CELL);n=vec3(0.,0.,-1.);
  for(int i=0;i<min(16,uGrid.x);i++){
    float d=map(c);
    if(d<=z)break;
    t=((c+max(go,0.))*CELL-p)/r;
    float e=min(t.x,t.y);
    if(d<=e){z=d;n=vec3(0.,0.,-1.);break;}
    if(d>9e4&&e>76.){z=1e4;break;}
    z=e;
    if(t.x<t.y){c.x+=go.x;n=vec3(-go.x,0.,0.);}else{c.y+=go.y;n=vec3(0.,-go.y,0.);}
  }
  q=vec3(p+r*z,z);return z;
}
float open(vec3 q,vec3 to){
  float s=0.;
  for(int i=1;i<min(7,uGrid.x);i++){vec3 a=q+to*float(i)*11.;s+=map(floor(a.xy/CELL))<a.z-1.?1.:0.;}
  return 1.-s/6.;
}
float grit(vec2 p){return .84+.32*hash(floor(p/8.));}
`
  const BASALT = WALL + `
float map(vec2 c){
  float h=hash(c+91.),e=c.y+1.;
  if(e>=0.)return 1e5;
  if(e>-1.5&&h>.3+.5*noise(vec2(c.x*.45,4.)))return h>.8?1e5:58.;
  return h<.16?30.:h<.5?12.:h<.8?4.:0.;
}
#define c_fog mix(c_glow*.07,mix(c_glow,c_paper,.55),uDay)
#define c_soil (c_clay*vec3(.78,.8,.8))
vec4 pool(){float W=uView.x;return W<700.?vec4(.5*W,uView.w*.5,.5*W,0.):vec4(min(.17*W,300.),uView.w*.55,min(.2*W,350.),1.);}
float gorge(float x){vec4 o=pool();return o.w*smoothstep(1.25,.45,abs(x-o.x)/o.z);}
float roof(float x,float k,float h){
  float n=noise(vec2(x*.006+k*7.,k*3.1)),g=gorge(x);
  return uView.w*mix(.31+.17*n-.055*k,k<.5?.645:.59-.105*k,g)+(h-.5)*mix(110.,k<.5?24.:62.,g)*(1.-.1*k);
}
vec3 heat(float v){v*=mix(.4,1.,quiet);return mix(c_glow,c_core,clamp(v*.45+.06,0.,.62)*mix(.35,1.,quiet))*v;}
float glare(vec2 d,float x,float r){d.x*=x;return exp(-length(d)/r/uView.w);}
float roots(vec2 p){
  float s=0.;
  for(int i=0;i<3;i++){
    float w=64.+31.*float(i),k=floor(p.x/w),h=hash(vec2(k,51.+float(i))),e=hash(vec2(k,61.+float(i)));
    float t=(p.y-uView.w*.8)/(uView.w*.2-12.-96.*e);
    if(h>.45&&t>0.&&t<1.)s=max(s,smoothstep(0.,1.6,mix(4.4,1.8,t)-abs(p.x-(k+.1+.4*e)*w-24.*noise(vec2(p.y*.04,k))))*(.6+.5*h));
  }
  return s;
}
vec3 earth(vec2 p,float ends){
  vec3 q,n;vec2 c,s=p-vec2(0.,uView.w);
  float z=wall(s,vec2(uView.x*.5,-430.),q,n,c),hair=roots(p);
  vec3 root=c_clay*c_day*(2.6-uDay);
  if(z>9e3)return mix(c_under*mix(smoothstep(-60.,0.,s.y),1.,uDay),root*.8,hair*(1.-.6*uDay));
  float d=q.y+uView.w*.29+22.*(noise(vec2(q.x*.009,3.))-.5)+10.*(noise(vec2(q.x*.05,8.))-.5);
  float r=hash(c+5.);
  vec3 a=mix(c_ash*1.4,c_clay,smoothstep(22.,32.,d));
  a=mix(a,c_soil,smoothstep(74.,86.,d));
  a=mix(a,c_soil*.66,smoothstep(128.,140.,d));
  a*=(1.+.9*smoothstep(6.,1.,abs(d-36.)))*(1.-.6*smoothstep(6.,2.,abs(d-82.)))*(1.-.5*smoothstep(5.,1.,abs(d-136.)));
  vec2 f=face(q,n);
  a*=(.8+.4*r)*grit(f);
  if(n.z!=0.){
    vec2 g=floor(f/58.),m=f-(g+.5)*58.-20.*(vec2(hash(g+3.),hash(g+9.))-.5);
    float size=7.+12.*hash(g+14.),k=length(m*vec2(.75,1.15))/size;
    if(hash(g+21.)>.52){
      if(k<1.)a=mix(c_rock,c_ash,.35)*(.85-.6*dot(m,vec2(.5,.8))/size);
      else a*=1.-.5*smoothstep(1.6,1.,k);
    }
  }
  vec2 e=fract(q.xy/CELL)*CELL,b=min(e,CELL-e);
  float low=smoothstep(-170.,-60.,q.y);
  float edge=n.z!=0.?mix(1.,mix(.5,1.,smoothstep(0.,7.,min(b.x,b.y)))*(1.+.4*smoothstep(10.,3.,e.y)),.35+.65*low):1.;
  float lit=n.z!=0.?.55+.45*open(q,vec3(-.6,-.8,-.5)):n.y>0.?.3:n.x>0.?.4:.8;
  lit*=smoothstep(-14.,60.,p.y-ends)*(z>40.&&n.z!=0.?.42:1.)*(1.-.35*low);
  return mix(a*edge*mix(lit,.62+.38*lit,uDay)*c_day*mix(2.1,1.25,uDay),root,hair*.75*smoothstep(0.,30.,p.y-ends));
}
vec3 scene(vec2 p,ivec2 id,float room){
  quiet=max(room,uDay);
  float W=uView.x,H=uView.w,ends=H,k=0.;
  vec4 o=pool();
  vec2 s1=vec2(W*.3,.03*H),s2=vec2(W*(W<700.?1.25:.97),.05*H);
  vec3 c=vec3(-1);
  for(int i=0;i<min(10,uGrid.x);i++){
    k=float(i/2);
    float odd=float(i%2),R=(W<700.?.8:1.)*mix(46.,23.,k/4.),tilt=R*.42,x=p.x+k*k*37.-odd*1.5*R;
    float cell=floor(x/(3.*R)+.5),u=(x-cell*3.*R)/R;
    if(abs(u)>1.)continue;
    vec2 me=vec2(cell*2.+odd,k);
    float mid=p.x-u*R,h=hash(me+vec2(0,40)),g=gorge(mid);
    float top=roof(mid,k,h)-odd*tilt,low=tilt*min(1.,2.*(1.-abs(u))),y=p.y-top;
    if(y<-low)continue;
    float foot=H*.72+50.*(hash(me+vec2(0,70))-.5)+44.*(noise(vec2(mid*.006,20.))-.5)-odd*tilt;
    if(k<.5)ends=min(ends,foot);
    if(k>.5)foot=g>.45?o.y-8.+22.*(hash(me+vec2(0,30))-.5):foot-60.;
    if(p.y>foot+low)continue;
    float n1=glare(vec2(mid,top)-s1,.8,.17),n2=glare(vec2(mid,top)-s2,1.2,.15);
    vec2 v=(p-o.xy-vec2(0,20))/vec2(o.z*.62,120.);
    float up=o.w*exp(-dot(v,v))*(k<.5?.5:1.);
    float near=n1+n2,side=abs(u)<.5?0.:sign(u);
    vec3 a=c_rock*(.66+.6*h);
    if(y<low){
      float back=smoothstep(-low+6.,-low,y),front=smoothstep(low-6.,low,y);
      a*=grit(p);
      c=a*c_day*(1.08+.54*h)+lum(a)*heat(near*1.5+.75*up)*2.2+heat(near*back*.7+(near*.55+up*.35)*front);
      if(near+up>.3&&hash(floor(vec2(id)/vec2(2,3))+3.)>.97)spark=.5;
    }else{
      float b=(y+h*400.)/90.,part=fract(b)*90.-low,r=hash(vec2(me.x+k*50.,b));
      float cool=side==0.?.54:side<0.?.8:.14;
      float w1=side==0.?.25:side==sign(s1.x-mid)?1.:.05,w2=side*.48+.5;
      float wp=side==0.?(k<.5?0.:.42):side==sign(o.x-mid)?.95:.06;
      c=(a*c_day*mix(cool,.45+.6*cool,uDay)*(.8+.4*r)*mix(1.62,.89,smoothstep(.2,.72,p.y/H))+lum(a)*heat((n1*w1+n2*w2)*exp((low-y)/110.)*1.3+up*wp*1.5)*2.2)*(1.-.5*smoothstep(4.5,1.,abs(part-3.)));
      c*=1.-.4*smoothstep(.1,.0,abs(abs(u)-.5));
      c+=(a*c_day*.6+heat(near*.6+up*.25))*smoothstep(low+7.,low+1.,y);
      if(k<1.5){
        b=(x/R+odd*1.5)/3.+.5;float t=(fract(b)*3.-1.5)*R,j=floor(b)*2.+step(0.,t);
        float seam=abs(abs(t)-R)+3.*(noise(vec2(p.y*.09,j))-.5);
        float hot=smoothstep(.55,.85,noise(vec2(j*5.3+k*9.,p.y*.013+j)))*step(.62,hash(vec2(j,77.+k)))*smoothstep(.7,.5,p.y/H)*smoothstep(30.,90.,y);
        c+=heat(hot*(.62*smoothstep(4.5,.5,seam)+.13*exp(-abs(seam)/11.)));
      }
      c*=mix(1.,mix(.12,.6,uDay),smoothstep(foot-70.,foot,p.y)*step(k,.5));
    }
    c=mix(c,c_fog*.4+heat(near*.22+up*.2),k*.075);
    break;
  }
  if(c.r<0.){
    if(p.y>H*.62)c=earth(p,ends);
    else if(p.y>o.y-40.&&o.w>.5){
      float w=noise(vec2(p.x*.018,p.y*.11+3.))*.6+noise(vec2(p.x*.05+7.,p.y*.23))*.4;
      vec2 v=(p-o.xy)/vec2(o.z*.7,80.);
      c=heat((.4+1.2*smoothstep(.42,.7,w))*exp(-dot(v,v)*.8))+c_fog*.3;
    }else{
      float g=glare(p-s1,.38,.09)+glare(p-s2,.7,.09);
      c=c_fog*.45+heat(g*(.75+1.1*(noise(vec2(p.x*.01,p.y*.075))-.4)));
    }
  }
  return c*mix(smoothstep(-20.,50.,p.y),1.,uDay);
}
`
  const DEEP = WALL + `
vec4 slab(vec2 c){
  float y=c.y,top=y<4.?0.:y<7.?4.:7.;
  vec2 s=y<4.?vec2(1):y<7.?vec2(2,1):vec2(3,2);
  float j=floor((y-top)/s.y),o=floor(hash(vec2(j+top*9.,60.))*s.x);
  if(s.x>1.&&hash(vec2(floor((c.x+o)/s.x),j+top*7.))>.72)s.x=1.;
  if(s.x<2.)o=0.;
  return vec4(floor((c.x+o)/s.x)*s.x-o,top+j*s.y,s);
}
vec3 hollow(int i){
  float W=uView.x,H=uView.w;
  if(W<700.)return i==0?vec3(.1*W,.6*H,86.):vec3(.96*W,.13*H,80.);
  return i==0?vec3(min(.17*W,290.),.53*H,min(.105*W,168.)):vec3(W-min(.035*W,60.),.36*H,120.);
}
float map(vec2 c){
  vec2 m=(c+.5)*CELL;
  float d=0.;
  for(int i=0;i<2;i++){
    vec3 a=hollow(i);
    vec2 v=(m-a.xy)/a.z*vec2(1.,1.35);
    d=max(d,(1.18-length(v)-.3*hash(c+33.))*330.);
  }
  if(d>30.)return min(floor(d/48.)*48.+48.,240.);
  vec4 s=slab(c);
  float h=hash(s.xy+17.),y=m.y/uView.w;
  if(hash(s.xy+44.)<smoothstep(.64,.97,y+.16*(noise(vec2(c.x*.16,2.))-.5)))return 1e5;
  return h<.14?26.:h<.45?11.:h<.8?4.:0.;
}
vec3 sky(vec2 p,vec2 cell){
  float y=p.y/uView.w,n=noise(p*.005+3.);
  vec3 c=c_void+c_mist*(.1+.75*smoothstep(.34,.8,n))*smoothstep(.45,.8,y)*smoothstep(1.02,.84,y);
  float h=hash(cell+11.);
  if(h>.984){spark=h>.996?.8:h>.991?.5:.2;c+=c_star*(uDay>.5?-.3:.5);}
  return c;
}
vec3 stone(vec2 f,float r,float y){
  vec3 a=mix(c_stone,c_dark,smoothstep(.05,.62,y+.12*(r-.5)));
  return a*(.66+.42*r)*(.72+.56*noise(f*.04+r*30.))*grit(f);
}
const vec4 GEM[6]=vec4[6](vec4(.16,.44,.7,.09),vec4(-.17,-.4,.58,.085),vec4(.01,.07,1.06,.125),vec4(.27,.66,.38,.075),vec4(-.25,-.66,.3,.07),vec4(.1,.2,.42,.09));
vec3 ore(float i){return (i<.5?c_oreA:i<1.5?c_oreB:c_oreC)*mix(.35,1.,quiet);}
vec3 scene(vec2 p,ivec2 id,float room){
  quiet=max(room,uDay);
  float W=uView.x,H=uView.w;
  vec2 eye=vec2(W*.5,H*.4);
  vec3 q,n;vec2 c;
  float z=wall(p,eye,q,n,c),T=z;
  vec3 dir=vec3((p-eye)/900.,1.);
  vec2 best,o;
  float seed=0.;
  if(p.y>H*.62)for(int i=0;i<min(18,uGrid.x);i++){
    float fi=float(i),a=hash(vec2(fi,80.)),b=hash(vec2(fi,81.)),e=hash(vec2(fi,82.));
    vec3 at=vec3((fi+.2+.6*a)/18.*W,H*(.73+.22*b),20.+260.*e);
    at.xy+=(at.xy-eye)*at.z/900.;
    vec3 half0=vec3(30.+40.*e,18.+18.*a,24.+16.*b)*(1.3-.85*b)*(W<700.?.6:1.);
    mat2 A=turn(.85-a*1.7),B=turn(e*1.5-.45);
    mat3 m=mat3(A[0],0,A[1],0,0,0,1)*mat3(1,0,0,0,B[0],0,B[1]);
    vec3 ro=(vec3(eye,-900.)-at)*m,rd=dir*m;
    vec3 k=1./(rd+vec3(1e-5)),t1=-ro*k-abs(k)*half0,t2=-ro*k+abs(k)*half0;
    float t=max(max(t1.x,t1.y),t1.z),l=min(min(t2.x,t2.y),t2.z);
    if(t<l&&t-900.<T&&t>0.){T=t-900.;vec3 f=-sign(rd)*step(t1.yzx,t1)*step(t1.zxy,t1);n=m*f;o=face(ro+rd*t,f);best=face(half0,f);seed=fi+1.;}
  }
  vec3 col;
  float y=p.y/H;
  vec3 to=normalize(vec3(-.55,-.75,-.5));
  if(T>9e3)col=sky(p,floor(vec2(id)/vec2(2,3)));
  else if(seed>.5){
    vec2 e=best-abs(o);
    float edge=mix(.6,1.,smoothstep(0.,6.,min(e.x,e.y)));
    float lit=.16+.95*max(dot(n,to),0.);
    col=stone(o+seed*70.,hash(vec2(seed,5.)),.45)*edge*(c_day*lit*2.5*mix(1.,.45,smoothstep(.75,1.,y))+c_mist*2.*max(n.y*.8+.2,0.));
    col=mix(col,c_void+c_mist*.12,clamp(T/900.,0.,.5));
  }else{
    vec4 s=slab(c);
    float r=hash(s.xy+5.),edge=1.;
    vec2 e=q.xy-s.xy*CELL,g=s.zw*CELL;
    vec2 f=face(q,n);
    vec3 a=stone(f,r,y);
    if(n.z!=0.){
      vec2 b=min(e,g-e);
      edge=mix(.42,1.,smoothstep(0.,7.,min(b.x,b.y)))*(1.+.4*smoothstep(12.,5.,min(e.x,e.y)))*(1.12-.3*(e.y/g.y));
    }
    float lit=n.z!=0.?.3+.7*open(q,to):n.y<0.?1.05:n.y>0.?.16:n.x<0.?.75:.28;
    col=a*edge*c_day*lit*mix(1.1,.85,smoothstep(.0,.7,y))*mix(exp(-z/120.),1.,.12);
    col+=a*c_mist*(n.y>0.?2.4:n.x!=0.?.9:.25)*smoothstep(.5,.85,y);
    for(int i=0;i<3;i++){
      float fi=float(i);
      vec2 b=i==0?vec2(W*.015,H*.14):i==1?vec2(W*.965,H*.6):vec2(W*(W<700.?.5:.33),H*.8);
      vec2 d=turn(.5+fi*1.9)*(q.xy-b);
      float line=d.y+34.*(noise(vec2(d.x*.014,fi*9.))-.5);
      float v=exp(-line*line/700.)*smoothstep(190.,90.,abs(d.x));
      if(v<.02)continue;
      col+=ore(fi)*v*.035*lit;
      vec2 k=floor(q.xy/22.),m=q.xy-(k+.5)*22.-5.*(vec2(hash(k+3.),hash(k+6.))-.5);
      float h=hash(k+27.),in2;
      m=turn(h*2.4-1.2)*m;
      in2=abs(m.x)/5.5+abs(m.y)/11.;
      if(h<v*.62){
        col*=.45+.55*smoothstep(1.,1.7,in2);
        col+=ore(fi)*.16*exp(-in2*1.4);
        if(in2<1.)col=ore(fi)*(m.x<0.?.95:.34)*(1.-.35*m.y/11.);
      }
    }
  }
  for(int i=0;i<2;i++){
    vec3 a=hollow(i);
    vec2 base=eye+(a.xy+vec2(0.,a.z*.52)-eye)*.92;
    vec3 tint=ore(i==0?1.:0.);
    vec2 d=(p-base+vec2(0.,30.))/a.z;
    col+=tint*exp(-dot(d,d)*2.6)*(n.z==0.?.34:.12)*mix(.3,1.,smoothstep(0.,60.,z));
    if(z<40.)continue;
    for(int j=0;j<min(6,uGrid.x);j++){
      vec4 g=GEM[j]*a.z;
      float to=i==0?1.:-1.,tall=g.z;
      vec2 m=(p-base-vec2(g.x*to,j>2?9.:0.))*vec2(1,-1)*turn(GEM[j].y*to);
      float w=g.w*min(1.,(1.-m.y/tall)*3.6);
      if(m.y>-10.&&m.y<tall+8.&&abs(m.x)<w+5.)col*=.35;
      if(m.y>-10.&&abs(m.x)<w){
        float t=m.y/tall;
        col=tint*(m.x<-w*.25?1.:m.x<w*.4?.52:.24)*(.25+.95*t)*(.8+.4*hash(vec2(j,i)));
      }
    }
  }
  return col*mix(smoothstep(1.02,.86,y)*.75+.25,1.,uDay);
}
`
  const blend = (a, b, k) => [0, 2, 4].map((i) => Math.round(parseInt(a.substr(i, 2), 16) * (1 - k) + parseInt(b.substr(i, 2), 16) * k).toString(16).padStart(2, '0')).join('')
  const scene = (name, colors, pale, frag, tones) => {
    const night = {}, day = {}
    tones.split('\n').forEach((tone) => {
      const [id, exposure, paper, last, ...own] = tone.split(' ')
      const line = (ground, light, list) => `paper ${ground} flake ffffff ${colors.map((c, i) => c + ' ' + list[i]).join(' ')} | exposure ${light}`
      night[id] = line(blend(own[name === 'stone' ? 2 : 0], '000000', 0.87), exposure, own)
      day[id] = line(paper, 1.7, own.map((c, i) => pale[i] < 0 ? last : blend(c, paper, pale[i])))
    })
    createWorld.scenes[name] = { calm: true, colors, night, day, frag }
  }
  scene('basalt', ['rock', 'day', 'glow', 'core', 'ash', 'clay', 'under'], [0.7, 1, 0, 0, 0.7, 0.5, -1], BASALT, `none 1.4 f6e9da a8d8ec 6b6461 a89f9d ff4a14 ffa040 3a3436 74503a 040a14
nord 1.4 eef2f8 c4d8ec 646e80 8fa4c4 2468e8 a8c0ff 343c48 505868 0b1220
dracula 1.4 f4eefa d4c4f4 6c6480 9a90c8 c83cff ffb0f0 383246 6a4470 0c0716
gruvbox-dark 1.35 f8eed8 f0d8a8 706456 a89878 ff7a10 ffa830 3c342a 80522c 120d08
catppuccin-mocha 1.4 f6eef4 d0c8f4 6a6680 9a94c0 ff6a80 ffd0b0 38344a 70486a 100e20
cherry-grove 1.4 faeef0 f8d0e0 70606c a890a8 ff4a88 ffc8d0 3c3038 80485a 160a18`)
  scene('stone', ['stone', 'day', 'mist', 'dark', 'void', 'star', 'oreA', 'oreB', 'oreC'], [0.66, 1, 0.62, 0.62, -1, 0, 0.1, 0, 0], DEEP, `none 1.35 f0f2f8 ece8fa 747f8c a8b8d0 5a3a9c 444858 05040a e8e0ff 3a8cff b48cff ffa830
nord 1.08 eef3fa e6eef8 8492ab b0c4e4 3a5a9c 465064 05070c e0f0ff 3c86ff a8b8ff ffc880
dracula 1.12 f4eefa eee2fa 857eb4 b4a8e0 7a3cb4 4a4068 07040c f0dcff 6c70ff e080ff ffb06c
gruvbox-dark 1.3 f8f0e0 f2e8d8 8f7c68 d4b496 74402c 564636 080604 fff0d0 5c88d8 d090c0 ffa020
catppuccin-mocha 1.2 f3f0f8 eee8f6 7f7ca6 b8b0dc 6a4a94 484668 07060c f0e4ff 5c80ff cba6f7 fab387
cherry-grove 1.3 f9eff4 f6e6f0 8f7c90 d0b4cc 8a3a74 54405a 09050a ffe4f0 a890f0 ff90c4 ffb070`)
}

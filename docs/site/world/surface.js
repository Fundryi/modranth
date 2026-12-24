{
  const NIGHT = {
    none: 'paper 0f0b11 top 2a1240 hor e0587e moon ff9c58 key ffc8a0 amb 7a5488 auA ff8a6a auB d86a9a grass 6c4054 leafA b42c30 leafB f6a42c trunk 4e2c38 stone 8c6c92 cap ffe0dc dirt 5c3844 sand b08080 water 4a2258 fog 6e3862 lamp ffb048 flake ffa448 halo ff7a68 | snowline .50 cover 0 petals .10 aurora 0 roundness .8 starlight .3 exposure 1.4 flakes 0 dusk 1',
    nord: 'paper 0b1013 top 0b1220 hor 47648c moon ffffff key d6e6ff amb 47608a auA 88c0d0 auB 81a1c1 grass 6d8f8a leafA 2f5f66 leafB 44808a trunk 4c566a stone 8492ab cap f4f8ff dirt 5a5563 sand aab4c4 water 1b3a5c fog 3b5478 lamp ffc27a flake ffffff halo a8cdf0 | snowline .16 cover .92 petals 0 aurora .62 roundness 0 starlight .9 exposure 1.08 flakes .35',
    dracula: 'paper 0b1013 top 0c0716 hor 5b2a78 moon ffe9ff key e2c4ff amb 6a4aa4 auA b083f5 auB e0509c grass 7a68c8 leafA 6a48b8 leafB a068e8 trunk 3a2a4c stone 857eb4 cap e6d9ff dirt 6a4a78 sand 8f7fb0 water 23124a fog 3c2160 lamp ffb86c flake f0dcff halo c78cff | snowline .52 cover 0 petals 0 aurora .8 roundness 0 starlight 1 exposure 1.7 flakes 0',
    'gruvbox-dark': 'paper 0b1013 top 120d08 hor 8a4a1c moon ffeec2 key ffdca0 amb 6a4c30 auA d8a030 auB b85a24 grass 98932a leafA d65d0e leafB fabd2f trunk 5a3c28 stone 8f7f6a cap fbf1c7 dirt 7a5032 sand c0a468 water 2c2a20 fog 6a3e1e lamp ff9a30 flake ffb84a halo e08a34 | snowline .6 cover 0 petals .4 aurora .3 roundness 1 starlight .8 exposure 1.05 flakes 0',
    'catppuccin-mocha': 'paper 0b1013 top 100e20 hor b0628c moon fff0e6 key ffd4dc amb 56507e auA cba6f7 auB f5a0c0 grass 5f8a80 leafA 43618a leafB 6c7fc0 trunk 54435a stone 7f7ca6 cap ffe6ea dirt 66506a sand b8a0a8 water 34305e fog 8a5680 lamp fab387 flake ffe0f0 halo ffa8b8 | snowline .5 cover 0 petals 0 aurora .45 roundness 0 starlight .75 exposure 1.05 flakes 0',
    'cherry-grove': 'paper 0b1013 top 160a18 hor a0486e moon fff2f4 key ffdce6 amb 6a4468 auA ff9cc4 auB b478e0 grass 6fa564 leafA f27aa8 leafB ffc2d8 trunk 6a3c40 stone 8f7c90 cap fff0f4 dirt 74503e sand c8a498 water 3c2448 fog 7c3c62 lamp ffb870 flake ffb4d0 halo ff94b8 | snowline .56 cover 0 petals 1 aurora .35 roundness 1 starlight .85 exposure 1.06 flakes 0'
  }
  const DAY = {
    none: 'paper f6f0f2 top 86b0f0 hor ffdcc8 moon ffe49a key ffe8c4 amb b8b4e4 auA ff8a6a auB d86a9a grass e8b27c leafA e0563c leafB ffbc48 trunk 94604a stone a8a0c8 cap ffffff dirt bc8468 sand f8dcb8 water 6a9ce8 fog ecd8e8 lamp ffb458 flake f08838 halo ffd29a | snowline .50 cover 0 petals .10 aurora 0 roundness .8 starlight 0 exposure 1.55 flakes 0 dusk 1',
    nord: 'paper eff5ee top a9c6e4 hor eef3f8 moon ffffff key ffffff amb b4c6de auA 88c0d0 auB 81a1c1 grass 8fb0b0 leafA 3a6f78 leafB 5f98a4 trunk 5f6a80 stone 8d9cb8 cap ffffff dirt 6e6a7c sand c4ccd8 water 6f9cc4 fog d6e2ef lamp ffc27a flake ffffff halo ffffff | snowline .16 cover .92 petals 0 aurora 0 roundness 0 starlight 0 exposure 1.85 flakes .35',
    dracula: 'paper eff5ee top c3aef0 hor fbe6f4 moon fff4ff key fff0ff amb c4b4e4 auA bd93f9 auB ff5fb8 grass 8f7fd0 leafA 6a44b8 leafB 9a68e0 trunk 5c4470 stone 8f88ba cap ffffff dirt 78608c sand c4b6e0 water 9a7fdc fog e4d4f4 lamp ffb86c flake ffffff halo ffe0ff | snowline .52 cover 0 petals 0 aurora 0 roundness 0 starlight 0 exposure 1.85 flakes 0',
    'gruvbox-dark': 'paper eff5ee top ecc98a hor fdf2cf moon fff8dc key fff0c8 amb d8c098 auA d8a030 auB b85a24 grass a8a43a leafA d65d0e leafB f0a82a trunk 7a5236 stone a4947c cap fffaec dirt 96643e sand dcc48a water a8a070 fog f4e2b4 lamp ffc04a flake e8902a halo fff0b0 | snowline .6 cover 0 petals .4 aurora 0 roundness 1 starlight 0 exposure 1.85 flakes 0',
    'catppuccin-mocha': 'paper eff5ee top bdb4f0 hor fde3e4 moon fff6f0 key ffeeee amb c4bce4 auA cba6f7 auB f5a0c0 grass 7faa9c leafA 5a78ac leafB 8396d8 trunk 74607c stone 9a97c2 cap ffffff dirt 86708c sand dcc4cc water 9c98d8 fog eed8e8 lamp fab387 flake ffffff halo ffe4d8 | snowline .5 cover 0 petals 0 aurora 0 roundness 0 starlight 0 exposure 1.85 flakes 0',
    'cherry-grove': 'paper eff5ee top f4bcd2 hor fff1ec moon fffaf6 key fff4f0 amb e4c0d0 auA ff9cc4 auB b478e0 grass 8cbc74 leafA ee6a9c leafB ffa8c8 trunk 80504c stone a894a8 cap ffffff dirt 90664e sand e4c8b8 water d49cc0 fog fadce6 lamp ffb870 flake f07aa8 halo ffe8e0 | snowline .56 cover 0 petals 1 aurora 0 roundness 1 starlight 0 exposure 1.85 flakes 0'
  }
  const WINTER = {
    night: 'top 080d20 hor 40508c moon f4f6ff key ccd8ff amb 46568c grass 7c8cb4 leafA 3a4a78 leafB 6a80b4 trunk 5a4650 stone 7c88b0 cap f4f8ff dirt 5c5468 sand a8b0cc water 16284e fog 3c4a7c halo 7088cc',
    day: 'top 9cc0f4 hor f0ecfa moon ffffff key ffffff amb b4c4ec grass b0c0e0 leafA 5a74b0 leafB 88a0d4 trunk 7c6470 stone 98a4cc cap ffffff dirt 807890 sand d4dcf0 water 74a0e0 fog dce4f6 halo ffffff'
  }
  const NW = 288, ND = 56, FW = 384, FD = 90
  const SHARED = `
uniform vec4 uFrame;
const float NEAR0=22.,NEAR1=78.,FAR0=112.,FAR1=184.,BLOCK=3.;
const vec3 SUN=vec3(.70,.60,-.39);
`
  const BAKE_NEAR = SHARED + `
uniform float uRound;
out vec4 outColor;
float half0(){return uFrame.x/uFrame.y;}
float land(vec2 p){
  float v=p.x/(half0()*max(p.y,24.));
  float a=abs(v);
  float shore=28.5+4.*(noise(vec2(p.x*.07,3.))-.4)+30.*smoothstep(.5,.98,a)+5.*(noise(vec2(p.x*.16,9.))-.5);
  float g=min((shore-p.y)*.42,2.2)+2.4*(noise(p*.13+5.)-.35)+6.5*smoothstep(.72,1.25,a)*noise(p*.07+2.)+2.*smoothstep(.62,.9,a);
  vec2 cabin=vec2(uFrame.w,54.);
  float r=length((p-cabin-vec2(1.,-1.))*vec2(1.,1.25));
  g=mix(g,2.4,smoothstep(11.,7.,r));
  vec2 isle=vec2(.46*half0()*69.,69.);
  g=max(g,3.6-length((p-isle)*vec2(.55,1.))*.62);
  float h=floor(g);
  return p.y>shore+1.&&h<1.?-2.-floor(min((p.y-shore)*.3,3.)):h;
}
void main(){
  vec2 c=floor(gl_FragCoord.xy)+vec2(-float(${NW / 2}),NEAR0);
  vec2 m=c+.5;
  float g=land(m),top=g,lo=0.,hi=0.,kind=g<1.?0.:1.,base=g;
  float hf=half0();
  if(g>=1.&&g<2.&&land(m+vec2(0,2))<1.)kind=2.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 q=floor(m/7.)+vec2(i,j);
    float r=hash(q+31.),r2=hash(q+77.);
    vec2 root=floor(q*7.+1.+5.*vec2(r2,hash(q+5.)))+.5;
    float v=root.x/(hf*max(root.y,24.)),a=abs(v);
    vec2 cabin=vec2(uFrame.w,54.);
    float isle=length((root-vec2(.46*hf*69.,69.))*vec2(.55,1.));
    float want=isle<5.?.75:mix(-.2,.86,smoothstep(.60,.88,a));
    if(r>want||root.y<27.)continue;
    if(abs(root.x-cabin.x-1.)<8.5&&root.y>36.&&root.y<61.)continue;
    if(root.y<=50.&&abs(root.x/root.y*54.-cabin.x-4.)<15.)continue;
    float b=land(root);
    if(b<1.)continue;
    vec2 d=abs(m-root);
    float big=smoothstep(.6,1.,a)*.5+.5;
    float giant=1.+mix(.35,.85,step(v,0.))*smoothstep(.80,1.05,a);
    float h1=(8.+6.*r2)*mix(.8,1.,big)*giant,rd=step(hash(q+91.)+.001,uRound);
    float k=max(d.x,d.y)+min(d.x,d.y)*.7;
    float t1=b+h1-k*(h1/(4.6*min(giant,1.4))),l1=b+2.+step(2.5,k);
    float R=(2.7+1.1*r2)*min(giant,1.6),q2=R*R-dot(d,d);
    float cy=b+(5.5+2.*r2)*giant;
    float t2=q2>0.?cy+sqrt(q2)*.85:-9.,l2=q2>0.?cy-min(1.4,sqrt(q2)*.5):0.;
    float th=mix(t1,t2,rd),tl=mix(l1,l2,rd);
    if(th>tl+.6&&th>hi){hi=floor(th+.5);lo=floor(tl+.5);}
    if(max(d.x,d.y)<.5){top=max(top,floor(mix(b+3.,cy,rd)));kind=3.;base=b;}
  }
  vec2 e=c-vec2(uFrame.w,54.);
  if(e.x>=-3.&&e.x<=4.&&e.y>=0.&&e.y<=5.){
    float roof=min(e.y,5.-e.y);
    base=2.;top=base+4.+roof;kind=4.;lo=hi=0.;
    if(e.x==3.&&e.y==4.)top=base+8.;
  }else if(e.x>=5.&&e.x<=6.&&e.y>=1.&&e.y<=2.){
    top=1.;base=1.;kind=5.;lo=hi=0.;
    if(e.x==6.&&e.y==1.){top=4.;kind=6.;base=1.;}
  }else if(e.x>=-5.&&e.x<=7.&&e.y>=-4.&&e.y<=7.){if(kind==3.||hi>0.){kind=1.;top=g;base=g;}lo=hi=0.;if(e.x==5.&&e.y<=2.&&e.y>=0.){top=2.;kind=5.;}}
  outColor=vec4((top+16.)/255.,(lo+16.)/255.,(hi+16.)/255.,(kind*16.+clamp(top-base,0.,15.))/255.);
}
`
  const BAKE_LIGHT = SHARED + `
uniform sampler2D uMap;
uniform float uFar;
uniform int uSteps;
out vec4 outColor;
vec3 col(ivec2 c){c=clamp(c,ivec2(0),textureSize(uMap,0)-1);vec4 t=floor(texelFetch(uMap,c,0)*255.+.5);if(uFar>.5)return vec3(t.x,-99.,-99.);if(floor(t.w/16.)==3.)t.x-=mod(t.w,16.);return t.xyz-16.;}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);
  vec3 me=col(c);
  float ground=me.x,sum=0.;
  for(int k=0;k<5;k++){
    vec3 o=vec3(vec2(c)+.5+.36*vec2(float(k%2)*2.-1.,float(k/2)-1.)*step(.5,float(k)),ground+.05);
    vec3 d=normalize(vec3(SUN.x,SUN.z,SUN.y)+vec3(0.,float(k-2)*.05,float(k%3-1)*.05));
    float open=1.;
    for(int i=1;i<uSteps;i++){
      vec3 p=o+d*(float(i)*.55);
      vec3 q=col(ivec2(p.xy));
      float gone=float(i)*.55;
      if(q.x>p.z&&ivec2(p.xy)!=c){open=min(open,uFar>.5?0.:mix(.30,1.,smoothstep(3.,11.,gone)));break;}
      if(q.y<p.z&&q.z>p.z)open=min(open,mix(.46,1.,smoothstep(3.,10.,gone)));
    }
    sum+=open;
  }
  if(uFar>.5){
    float most=0.;
    ivec2 b=(c/8)*8;
    for(int j=0;j<8;j++)for(int i=0;i<8;i++)most=max(most,col(b+ivec2(i,j)).x);
    outColor.b=most;
  }
  float tile=outColor.b;
  float occ=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)if(i!=0||j!=0){vec3 q=col(c+ivec2(i,j));occ+=clamp(q.x-ground,0.,uFar>.5?3.:2.)*(uFar>.5?.5:.6);}
  float sky=me.z>ground?.55:1.;
  outColor=vec4(sum/5.,sky*clamp(1.-occ/7.,.25,1.),uFar>.5?tile/255.:hash(vec2(c)+3.),1.);
}
`
  const BAKE_FAR = SHARED + `
out vec4 outColor;
float ridge(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*(1.-abs(noise(p)*2.-1.));p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
float peak(vec2 p,float px,float z,float h,float s,float wide){
  vec2 at=vec2(px/uFrame.y*z,z);
  vec2 d=(p-at)*vec2(1./wide,.8);
  float r=length(d);
  return h-r*s*(1.+.35*(noise(p*.03+px)-.5))-6.*smoothstep(0.,14.,r)*noise(p*.09);
}
void main(){
  vec2 c=floor(gl_FragCoord.xy);
  vec2 p=vec2((c.x-float(${FW / 2})+.5)*BLOCK,FAR0+(c.y+.5)*BLOCK);
  float H=uFrame.x,main=H*.88;
  float k=uFrame.z;
  float h=4.+16.*fbm(p*.018+4.)*smoothstep(FAR0,FAR0+50.,p.y)+smoothstep(170.,330.,p.y)*24.*fbm(p*.012);
  float m=-99.;
  m=max(m,peak(p,main,250.,94.*k,1.0,1.));
  m=max(m,peak(p,main-150.,232.,62.*k,1.05,1.1));
  m=max(m,peak(p,main+190.,300.,86.*k,1.0,1.2));
  m=max(m,peak(p,-H*.42,330.,70.*k,.86,1.5));
  m=max(m,peak(p,-H*.92,300.,84.*k,.9,1.3));
  m+=(ridge(p*.016+1.7)-.55)*52.*smoothstep(0.,50.,m)*k;
  h=max(h,m);
  float back=p.y-186.;
  h=min(h,12.+max(back,0.)*3.6);
  h=max(3.,h<34.?floor(h/3.+noise(p*.06)*2.4-.9)*3.:floor(h/6.+noise(p*.05)*.9)*6.);
  float wood=smoothstep(58.,34.,h+14.*(noise(c*.13)-.5));
  float tree=0.;
  vec2 q=floor((c+vec2(floor(hash(vec2(floor(c.y/3.),4.))*3.),0.))/3.);
  vec2 e=abs(mod(c+vec2(floor(hash(vec2(floor(c.y/3.),4.))*3.),0.),3.)-1.);
  if(hash(q+61.)<wood*.86&&back>1.){
    float big=floor(hash(q+17.)*2.99);
    float d=max(e.x,e.y);
    tree=d<.5?4.+big:(e.x+e.y<1.5?2.+floor(big*.5):1.);
  }
  outColor=back<0.?vec4(0.,0.,0.,1.):vec4(clamp(floor(h/BLOCK+.5)+tree,1.,80.)/255.,tree/255.,0.,1.);
}
`
  const BAKE_WOODS = SHARED + `
uniform float uRound;
out vec4 outColor;
float ground(float x,int i){return i==0?1.2+2.4*noise(vec2(x*.05,3.)):i==1?5.+11.*noise(vec2(x*.021,8.)):15.+20.*noise(vec2(x*.013,14.));}
void main(){
  ivec2 f=ivec2(gl_FragCoord.xy);
  int i=f.y/72;
  float fi=float(i),g=.9+.35*fi,s=6.2+1.5*fi;
  vec2 b=(vec2(f.x-320,f.y-i*72)+.5)*g;
  float hill=ground(b.x,i),best=0.,lit=0.,snow=0.,rise=0.;
  for(int k=-2;k<=2;k++){
    float m=floor(b.x/s)+float(k),r=hash(vec2(m,40.+fi)),r2=hash(vec2(m,50.+fi));
    if(r<.16)continue;
    float x=(m+.2+.6*r2)*s,h=(7.5+9.*r*r)*(1.+.12*fi),y=(b.y-ground(x,i)+.6)/h,dx=b.x-x;
    if(y<0.||y>1.04)continue;
    float tier=fract(y*4.6+r2),w=h*.27*(1.03-y)*(1.22-.62*tier)*step(.13,y);
    vec2 e=vec2(dx/(h*.36),(y-.62)/.38);
    float ball=dot(e,e)<1.+.35*(hash(b+m)-.5)?sqrt(max(1.-e.y*e.y,.05))*h*.36:0.;
    w=max(mix(w,ball,step(hash(vec2(m,60.+fi))+.001,uRound)),y<.5?.5:0.);
    if(abs(dx)<w&&h>best){best=h;lit=smoothstep(-.35,.95,dx/w)*(.55+.45*(1.-tier));snow=1.-tier;rise=y;}
  }
  outColor=vec4(best>0.?.5+.5*min(rise,1.):b.y<hill?.3:0.,lit,snow,hill/48.);
}
`
  const FRAG = SHARED + `
uniform sampler2D uNear,uNearL,uFarM,uFarL,uWoods;
uniform vec4 uCam;
uniform vec4 uMoon;
uniform vec4 uCabin;
uniform int uTurns,uSteps;
const ivec2 NS=ivec2(${NW},${ND}),FS=ivec2(${FW},${FD});
float block(vec2 f,float w){
  vec2 e=min(f,1.-f);
  float k=smoothstep(0.,max(.10,w*1.1),min(e.x,e.y));
  return mix(mix(.62,1.,k),1.,smoothstep(.22,.5,w));
}
vec3 sky(vec3 d,vec2 p,ivec2 id,float glints){
  float e=max(d.y,0.);
  float band=smoothstep(0.,.62,e);
  vec3 c=mix(c_hor*.8,c_top,pow(band,.45));
  c+=c_hor*.5*exp(-e*8.);
  vec2 m=vec2(d.x,d.y)-uMoon.xy;
  float r=length(m)/uMoon.z;
  c+=c_halo*(.50*exp(-r*.55)+.13*exp(-r*.13))*mix(1.,.5,uDay);
  if(aurora>.01){
    float s=0.;vec3 a=vec3(0.);
    for(int i=0;i<3;i++){
      float fi=float(i);
      float u=d.x*(1.15+fi*.25)+fi*3.7;
      float bend=noise(vec2(u*1.1+uTime*.021,fi*5.+uTime*.012));
      float line=.17+fi*.12+.34*(bend-.5)+.030*sin(u*5.+uTime*.11+fi);
      float y=d.y-line;
      float fold=u+.5*bend+.06*sin(u*9.-uTime*.07);
      float rays=.10+1.25*pow(noise(vec2(fold*17.,uTime*.10+fi*9.)),2.2)+.55*(noise(vec2(fold*52.,uTime*.16))-.45);
      float body=smoothstep(-.03,.022,y)*exp(-max(y,0.)*(5.6+2.*fi))*smoothstep(.36,.80,noise(vec2(u*1.9-uTime*.017,fi*3.+1.)));
      float v=body*max(rays,0.)*(2.0-.35*fi);
      a+=mix(c_auA,c_auB,smoothstep(.0,.34,y)+.25*fi*bend)*v;
      s+=v;
    }
    c+=a*aurora*(1.-.8*exp(-r*.32));
  }
  if(dusk>.01){
    float bank=noise(vec2(d.x*2.6+uTime*.006,d.y*15.+1.5*noise(vec2(d.x*5.,3.))))*.65+noise(vec2(d.x*8.-uTime*.01,d.y*38.))*.35;
    float near=exp(-r*.10);
    c=mix(c,mix(c_hor*1.15,c_halo*1.5+c_moon*.25,near),smoothstep(.50,.78,bank)*smoothstep(.0,.10,e)*exp(-e*1.5)*dusk*mix(.72,.55,uDay));
  }
  if(starlight>.01&&glints>.5){
    ivec2 g=ivec2(id.x,id.y);
    vec2 cell=floor(vec2(g)/vec2(2.,3.));
    float h=hash(cell+11.);
    float lot=.978-.012*smoothstep(.15,.5,e);
    if(h>lot){
      vec2 sub=vec2(g)-cell*vec2(2.,3.);
      float bright=pow((h-lot)/(1.-lot),2.2);
      float spot=floor(hash(cell+23.)*6.);
      if(bright>.62||sub.x+sub.y*2.==spot){
        float tw=.8+.2*sin(uTime*(.4+hash(cell+3.))+h*900.);
        float seen=starlight*smoothstep(.02,.2,e)*(1.-smoothstep(.2,.5,lum(c)));
        c+=c_moon*(.16+1.1*bright)*tw*seen;spark=seen>.04?.2+.8*bright:0.;
      }
    }
  }
  if(r<1.){
    float shade=.86+.14*sqrt(1.-r*r);
    vec2 q=m/uMoon.z;
    float crater=smoothstep(.34,.26,length(q-vec2(-.28,.22)))+.8*smoothstep(.24,.18,length(q-vec2(.34,-.18)))+.7*smoothstep(.20,.13,length(q-vec2(-.10,-.48)))+.6*smoothstep(.16,.1,length(q-vec2(.36,.42)));
    vec3 disc=mix(c_moon*mix(2.1,1.15,dusk*(1.-smoothstep(.2,.8,cover))),c_moon*2.6,uDay)*shade*(1.-.42*min(crater,1.)*(1.-uDay)*smoothstep(.3,.6,starlight));
    c=mix(c,disc,smoothstep(1.,.93,r));
  }
  return c;
}
bool woods(vec3 o,vec3 d,float T,out vec3 c){
  for(int i=0;i<3;i++){
    float fi=float(i),Z=118.+fi*(26.+fi*3.),t=Z-o.z,g=.9+.35*fi;
    if(t<0.)continue;
    if(t>T)return false;
    vec2 q=o.xy+d.xy*t,k=floor(q/g);
    if(k.y>=72.||abs(k.x)>=320.)continue;
    vec4 W=texelFetch(uWoods,ivec2(int(k.x)+320,max(int(k.y),0)+i*72),0);
    if(W.r<.1)continue;
    float r=hash(k+fi*9.),tree=step(.4,W.r),rise=max(W.r-.5,0.)*2.,lit=W.g,hill=W.a*48.;
    vec3 a=mix(mix(c_leafA,c_grass,.35)*(.45+.25*r),mix(c_leafA,c_leafB,clamp(.15+.5*lit+.2*r+dusk*(1.5*noise(vec2(k.x*.13+fi*31.,2.))-.75),0.,1.))*(.80+.4*r),tree);
    a=mix(a,c_cap,smoothstep(.1,.9,cover)*mix(.8,smoothstep(.35,.9,W.b+.25*r),tree));
    vec3 light=c_amb*(.42+.40*rise)+c_key*lit*(.62+.25*fi);
    c=a*light*(i==0?mix(.80,.95,uDay):1.25);
    float mist=(.05+.17*fi)+mix(.22+.34*fi,.16+.20*fi,uDay)*exp(-max(q.y-hill+3.,0.)*(.17-.03*fi))*(.65+.7*noise(vec2(q.x*.024-uTime*.03,q.y*.09+fi*5.)));
    c=mix(c,mix(c_fog,c_hor,.34)*mix(1.55,1.,uDay),clamp(mist,0.,.9));
    return true;
  }
  return false;
}
vec3 lamps(vec3 p,vec3 n){
  vec3 a=vec3(uCabin.x+6.5,4.6,uCabin.y+1.5)-p,b=vec3(uCabin.x+.5,4.,uCabin.y-2.2)-p;
  float ka=(.35+.65*max(dot(n,normalize(a)),0.))*7./(3.+dot(a,a)),kb=(.35+.65*max(dot(n,normalize(b)),0.))*9./(5.+dot(b,b));
  return c_lamp*(ka+kb)*uCabin.z;
}
int trace(vec3 o,vec3 d,float t,out float T,out vec3 n,out vec2 cell,out float part){
  vec2 dir=vec2(abs(d.x)<1e-4?1e-4:d.x,d.z),inv=1./dir,org=o.xz,ahead=vec2(dir.x>0.?1.:0.,1.);
  float tw=d.y<0.?-o.y/d.y:1e9,from=max(tw,t+1e-3),end=min(NEAR1-o.z,from),h=1e9,edge=t,last=0.;
  if(d.y>0.)end=min(end,(25.-o.y)/d.y);
  part=0.;cell=vec2(0.);n=vec3(0.,1.,0.);T=1e9;
  vec3 q=vec3(0.);
  for(int i=0;i<uSteps;i++){
    if(t>=end)break;
    cell=floor(org+dir*(t+1e-3));
    vec2 tt=(cell+ahead-org)*inv;
    float t1=min(tt.x,tt.y),y0=o.y+d.y*t,y1=o.y+d.y*t1;
    q=floor(texelFetch(uNear,clamp(ivec2(cell)+ivec2(NS.x/2,-int(NEAR0)),ivec2(0),NS-1),0).xyz*255.+.5)-16.;
    float g=y0<q.x?t:y1<q.x?(q.x-o.y)/d.y:1e9;
    float l=q.z<=q.y?1e9:y0<q.y?(y1>q.y?(q.y-o.y)/d.y:1e9):y0<q.z?t:y1<q.z?(q.z-o.y)/d.y:1e9;
    h=min(g,l);part=l<g?1.:0.;edge=t;
    if(h<1e8)break;
    last=tt.x<tt.y?1.:0.;
    t=t1+1e-4;
  }
  if(h<1e8&&h<=from){
    T=h;
    n=h>edge?vec3(0.,d.y<0.?1.:-1.,0.):last>.5?vec3(-sign(dir.x),0.,0.):vec3(0.,0.,-1.);
    return part>.5?2:1;
  }
  t=FAR1-o.z;h=1e9;last=0.;
  float high=0.;
  for(int i=0;i<uSteps;i++){
    float y0=o.y+d.y*t;
    if(t>=tw||y0>150.)break;
    vec2 at=org+dir*(t+3e-3)-vec2(0.,FAR0);
    cell=floor(at/BLOCK);
    ivec2 k=ivec2(cell)+ivec2(FS.x/2,0);
    if(k.y>=FS.y||k.x<0||k.x>=FS.x)break;
    float wide=d.y>=0.&&y0>texelFetch(uFarL,k,0).z*765.?8.*BLOCK:BLOCK;
    vec2 tt=((floor(at/wide)+ahead)*wide+vec2(0.,FAR0)-org)*inv;
    float t1=min(tt.x,tt.y);
    high=wide>BLOCK?-9.:texelFetch(uFarM,k,0).x*765.-.5;
    h=y0<high?t:o.y+d.y*t1<high?(high-o.y)/d.y:1e9;
    edge=t;
    if(h<1e8)break;
    last=tt.x<tt.y?1.:0.;
    t=t1+1e-4;
  }
  if(h<1e8&&h<=tw){
    T=h;
    n=h>edge?vec3(0.,1.,0.):last>.5?vec3(-sign(dir.x),0.,0.):vec3(0.,0.,-1.);
    return 4;
  }
  T=tw;
  return tw<1e8?3:0;
}
vec3 shadeNear(vec3 p,vec3 n,vec2 cell,float part,float z){
  ivec2 k=clamp(ivec2(cell)+ivec2(NS.x/2,-int(NEAR0)),ivec2(0),NS-1);
  vec4 m=texelFetch(uNear,k,0)*255.;
  float top=m.x-16.,kind=floor(m.w/16.+.001),base=top-mod(m.w,16.);
  ivec2 ka=clamp(k+ivec2(n.x,n.z),ivec2(0),NS-1);
  vec3 L=texelFetch(uNearL,ka,0).rgb;
  float air=texelFetch(uNear,ka,0).x*255.-16.;
  vec3 b=floor(p-n*.02);
  float r=hash3(b+vec3(0,40,0));
  float w=z/uFrame.y*2.8;
  vec2 f=n.y!=0.?fract(p.xz):fract(n.x!=0.?p.zy:p.xy);
  float edge=block(f,w);
  float under=top-p.y;
  vec3 a;vec3 glow=vec3(0.);
  float sh=L.r,ao=L.g,small=0.;
  if(part>.5){
    a=mix(c_leafA,c_leafB,clamp(.18+.5*r+dusk*(1.8*noise(cell*.15+4.)-.8),0.,1.));
    a*=.74+.50*hash3(floor((p-n*.02)*2.6)+17.);
    float hi=m.z-16.;
    float rise=clamp((p.y-(m.y-16.))/max(1.,hi-(m.y-16.)),0.,1.);
    if(n.y>.5)a=mix(a,c_cap,smoothstep(.0,.6,cover*1.15-r*.35));
    else if(cover>.05&&p.y>hi-1.)a=mix(a,c_cap,step(fract(p.y),1.)*smoothstep(.2,.8,cover)*.75);
    sh=n.y>.5?1.:.85;ao=mix(.55,1.,rise);
  }else if(kind==4.){
    float y=p.y-base;vec2 e=cell-uCabin.xy;
    vec3 wood=c_trunk*1.35*(.8+.3*r);
    bool roof=n.y>.5||y>4.||(n.x!=0.&&y>4.+min(e.y,5.-e.y)-.0);
    if(e.x==3.&&e.y==4.&&y>5.)a=c_stone*.8;
    else if(roof){a=mix(vec3(.30,.10,.07),c_trunk,.35);if(n.y>.5||fract(p.y)>.55)a=mix(a,c_cap,smoothstep(.1,.7,cover));}
    else a=wood;
    vec2 q=n.x!=0.?vec2(p.z-uCabin.y,y):vec2(p.x-uCabin.x,y);
    bool pane=n.z<-.5&&((q.x>-2.&&q.x<0.)||(q.x>3.&&q.x<4.6))&&q.y>1.&&q.y<3.;
    bool door=n.z<-.5&&q.x>1.&&q.x<2.&&q.y<2.6;
    if(n.x>.5&&q.x>2.&&q.x<4.&&q.y>1.&&q.y<3.)pane=true;
    if(door)a=c_trunk*.45;
    if(pane){float bar=min(abs(fract(q.x)-.5),abs(fract(q.y)-.5));glow=c_lamp*uCabin.z*(2.3+.2*sin(uTime*.9+q.x))*mix(.75,1.,smoothstep(.02,.1,min(fract(q.x),1.-fract(q.x))));a*=.3;}
  }else if(kind==5.||kind==6.){
    a=c_trunk*1.5*(.8+.35*hash(vec2(cell.x,3.)));
    if(kind==6.){if(p.y>3.02){glow=c_lamp*3.4;}else a=c_trunk*.8;}
    if(n.y>.5)a=mix(a,c_cap,.8*smoothstep(.2,.9,cover)*step(.35,r));
  }else if(kind==3.&&p.y>base){
    a=c_trunk*(.75+.5*hash(vec2(floor(p.y*2.),cell.x)));
    ao*=.8;
  }else{
    float dep=(kind==3.?base:top)-p.y;
    float wav=dep+1.6*noise(vec2(cell.x*.35+cell.y,2.));
    if(n.y>.5){
      a=kind==2.?c_sand:c_grass*(.78+.5*r)*mix(vec3(1.),vec3(1.12,1.02,.8),noise(cell*.2));
      a=mix(a,c_cap,smoothstep(.0,.5,cover*1.2-.55*r));
      a*=.82+.36*hash(floor(p.xz*3.)+9.);
      if(r>.90&&kind==1.&&cover<.3&&floor(f*4.)==floor(vec2(r*97.,r*331.)-4.*floor(vec2(r*97.,r*331.)/4.)))a=mix(c_lamp,c_moon,step(.95,r))*1.2;
    }else{
      float grit=.80+.4*hash(floor(f*3.)+b.xy*3.+b.z);
      a=c_dirt*(.72+.5*r)*grit;
      if(dep<1.&&kind!=2.){float lip=.34+.22*hash(vec2(floor((n.x!=0.?p.z:p.x)*3.),b.y));if(dep<lip)a=mix(c_grass,c_cap,smoothstep(.2,.8,cover))*.95;}
      if(kind==2.&&dep<1.)a=c_sand*.8;
      small=n.x!=0.&&kind!=2.&&top-air<1.6?1.:0.;
      a=mix(a,mix(c_grass*(.70+.3*r),c_cap,smoothstep(.2,.8,cover)),.85*small);
      if(wav>4.6){
        a=c_stone*(.46+.30*r)*grit;
        float ore=hash3(b+vec3(5,0,9));
        vec2 g=floor(f*6.);
        if(ore>.90&&g.x>0.&&g.y>0.&&g.x<5.&&g.y<5.&&hash(floor(g*.8)+b.xy*7.)>.6){vec3 o=ore>.965?c_auA:ore>.93?c_lamp:c_auB;a=o*.8;glow=o*.22;}
      }
      ao=min(1.,ao+.3)*mix(1.,.52,smoothstep(0.,16.,dep));
    }
  }
  if(n.y==0.){sh=mix(sh,1.,clamp((p.y-air)/7.,0.,1.));ao*=mix(.80,1.,clamp((p.y-air)*.8,0.,1.));}
  float diff=max(dot(n,SUN),.36*small);
  vec3 light=c_amb*ao*(1.05+.30*n.y+(n.x<0.?.55:.10*n.x))+c_key*diff*sh*1.85+c_auA*aurora*.10*ao*(.5+.5*n.y);
  return a*(light+lamps(p,n))*edge+glow;
}
vec3 shadeFar(vec3 p,vec3 n,vec2 cell,float z){
  ivec2 k=clamp(ivec2(cell)+ivec2(FS.x/2,0),ivec2(0),FS-1);
  vec4 M=texelFetch(uFarM,k,0)*255.;
  float top=M.x*BLOCK-.5,tree=M.y;
  ivec2 ka=clamp(k+ivec2(n.x,n.z),ivec2(0),FS-1);
  vec3 L=texelFetch(uFarL,ka,0).rgb;
  float air=texelFetch(uFarM,ka,0).x*255.*BLOCK;
  vec3 q=vec3(p.x,p.y,p.z-FAR0);
  float r=hash3(floor((q-n*.05)/BLOCK)),r1=hash3(floor((q-n*.05)/1.5)+50.);
  vec2 f=fract((n.y!=0.?q.xz:n.x!=0.?q.zy:q.xy)/BLOCK);
  float edge=block(f,z/uFrame.y*2.8/BLOCK);
  float line=snowline*124.+14.*(noise(cell*.23)-.5)+8.*(r-.5);
  float snow=smoothstep(line-2.,line+5.,top);
  float wood=max(step(.5,tree),smoothstep(54.,30.,top+14.*(noise(cell*.13)-.5)));
  snow*=1.-step(.5,tree);
  vec3 rock=c_stone*(.66+.34*r)*(.86+.28*r1)*mix(.86,1.08,step(.5,fract(top/16.)));
  float lift=tree>.5?clamp((p.y-top+tree*BLOCK)/(tree*BLOCK),0.,1.):.5;
  vec3 green=mix(c_leafA,c_leafB,r1*.7)*(.66+.4*r)*mix(.55,1.25,lift);
  vec3 a;
  if(n.y>.5)a=mix(mix(rock,mix(green,c_grass,tree>.5?.1:.40)*(tree>.5?1.:.7),wood),c_cap,snow);
  else{
    a=mix(rock*.86,green*.8,wood);
    float drip=smoothstep(.40+.25*r,.62+.25*r,f.y+step(BLOCK*1.02,top-p.y)*-2.);
    a=mix(a,c_cap,max(snow*.42,snow*drip));
  }
  if(n.y>.5)a=mix(a,c_cap,smoothstep(.1,.8,cover*1.2-.3*r)*.9);
  else a=mix(a,c_cap,.35*smoothstep(.3,.9,cover)*step(.5,f.y));
  if(n.y>.5)a*=mix(.38,1.,smoothstep(.0,.07,(uCam.y-p.y)/z));
  float sh=n.y>.5?L.r:mix(L.r,1.,clamp((p.y-air)/26.,0.,1.));
  float ao=n.y>.5?L.g:L.g*mix(.42,1.05,clamp((p.y-air)/max(min(top-air,9.),BLOCK),0.,1.));
  float diff=max(dot(n,SUN),0.);
  vec3 light=c_amb*ao*(.80+.34*n.y+.12*n.x)+c_key*diff*sh*mix(.55,1.,ao)*2.5+c_auA*aurora*.09*ao;
  return a*light*edge;
}
vec3 air(vec3 c,vec3 d,float z,float y){
  float f=1.-exp(-max(z-26.,0.)*.0015*mix(1.,.9,uDay));
  float mist=exp(-max(y,0.)*.085)*smoothstep(60.,170.,z)*mix(.5,.32,uDay);
  f=max(f,1.-(1.-f)*(1.-mist));
  return mix(c,mix(c_fog,c_hor,.28+.2*uDay),clamp(f,0.,.92));
}
vec3 scene(vec2 p,ivec2 id,float room){
  vec3 d=vec3((p.x-uView.x*.5)/uFrame.y,(uCam.w-p.y)/uFrame.y,1.);
  vec3 o=vec3(uCam.x,uCam.y,0.);
  float T,T0=1e9,t=NEAR0,wave=0.;int what,first=0;vec3 n,e=d,s0=o,q0=o,q=o;vec2 cell;float part;
  for(int turn=0;turn<uTurns;turn++){
    what=trace(s0,e,t,T,n,cell,part);
    q=s0+e*T;
    if(turn==0){
      if(what==3&&T>116.)what=0;
      T0=T;first=what;
      if(what!=3)break;
      q0=q;
      vec2 s=vec2(q.x*.55,q.z*1.5);
      float far=smoothstep(20.,95.,T);
      wave=noise(vec2(s.x*.55+uTime*.22,s.y*.9-uTime*.42))-.5+.6*(noise(vec2(s.x*1.3-uTime*.31,s.y*2.1+uTime*.36))-.5);
      e=vec3(d.x+wave*mix(.05,.012,far),max(-d.y+wave*mix(.085,.020,far),.004),1.);
      s0=vec3(q.x,.02,q.z);t=.02;
    }
  }
  vec3 c;
  if(what!=1&&what!=2&&woods(s0,e,what==4?T:1e9,c)){if(first!=3){first=what=4;T0=118.;}}
  else if(what==0||what==3)c=sky(e,p,id,first==3?0.:room);
  else{
    c=what==4?shadeFar(q,n,cell,T):shadeNear(q,n,cell,part,T);
    c=air(c,e,q.z,q.y);
  }
  T=T0;
  if(first==3){
    q=q0;
    vec3 m=c;
    float far=smoothstep(20.,95.,T);
    float fres=mix(.30,.92,pow(1.-clamp(-d.y*1.6,0.,1.),2.2));
    vec3 deep=c_water*mix(.55,1.,far)*(c_amb+c_key*.35)*1.6;
    if(what==0)m=mix(m,c_hor*.55,.45*(1.-uDay));
    c=mix(deep,m*vec3(.86,.94,.96),fres);
    float crest=smoothstep(.24,.42,wave)*(1.-far*.7);
    c+=mix(c_hor,c_moon,.35)*crest*.16;
    c+=mix(c_hor,c_halo,.4)*dusk*(.10+.75*smoothstep(-.05,.34,wave))*mix(.45,.9,far)*(1.-.6*uDay);
    float lane=(d.x-uMoon.x)/(.035+.05*(1.-far));
    c+=mix(c_moon,c_halo,.35)*exp(-lane*lane)*smoothstep(.02,.34,wave)*mix(1.1,.55,far)*mix(1.,.5,uDay);
    c+=c_lamp*uCabin.z*.10*exp(-.02*dot(q.xz-uCabin.xy-vec2(6.5,-1.),q.xz-uCabin.xy-vec2(6.5,-1.)));
    ivec2 wk=ivec2(floor(q.xz))+ivec2(NS.x/2,-int(NEAR0));
    float shallow=wk.x>=0&&wk.x<NS.x&&wk.y>=0&&wk.y<NS.y?texelFetch(uNear,wk,0).x*255.-16.:-9.;
    float ice=smoothstep(.2,.8,cover)*smoothstep(-2.7,-1.7,shallow+.9*noise(q.xz*.5));
    c=mix(c,c_cap*(c_amb*.9+c_key*.55)*(.82+.3*noise(q.xz*vec2(.8,1.6))),ice*.86);
    c=air(c,d,q.z*.8,20.);
  }
  vec2 smoke=vec2(uCabin.x+3.5,uCabin.y+4.5);
  vec2 sp=vec2((smoke.x-o.x)/smoke.y*uFrame.y+uView.x*.5,uCam.w-(10.2-o.y)/smoke.y*uFrame.y);
  float up=(sp.y-p.y)/uFrame.y*smoke.y;
  if(up>0.&&up<16.&&(first!=1&&first!=2||T>smoke.y)){
    float x=(p.x-sp.x)/uFrame.y*smoke.y-up*.22-1.1*sin(up*.42-uTime*.5)*up*.10;
    float wide=.45+up*.13;
    float puff=exp(-x*x/(wide*wide))*(.45+.55*noise(vec2(x*.9,up*.55-uTime*.7)))*smoothstep(16.,2.,up)*smoothstep(0.,.6,up);
    c=mix(c,mix(c_fog,c_moon,.35)*mix(.5,1.,uDay),puff*.55);
  }
  {
    vec2 la=vec2(uCabin.x+6.5,uCabin.y+1.5),lb=vec2(uCabin.x+.5,uCabin.y);
    vec2 pa=vec2((la.x-o.x)/la.y*uFrame.y+uView.x*.5,uCam.w-(3.6-o.y)/la.y*uFrame.y),pb=vec2((lb.x-o.x)/lb.y*uFrame.y+uView.x*.5,uCam.w-(4.-o.y)/lb.y*uFrame.y);
    vec2 da=(p-pa)/uFrame.y*la.y,db=(p-pb)/uFrame.y*lb.y*vec2(.55,1.);
    c+=c_lamp*uCabin.z*(.34*exp(-dot(da,da)*.16)+.10*exp(-dot(da,da)*.022)+.11*exp(-dot(db,db)*.05));
  }
  if(uCam.z>0.){
    float soil=uView.w-p.y;
    c=mix(c_stone*.95*uDay,c,smoothstep(-10.,uCam.z,soil));
  }
  return c;
}
`
  createWorld.scenes.surface = {
    colors: ['top', 'hor', 'moon', 'key', 'amb', 'auA', 'auB', 'grass', 'leafA', 'leafB', 'trunk', 'stone', 'cap', 'dirt', 'sand', 'water', 'fog', 'lamp', 'halo'],
    scalars: ['snowline', 'cover', 'aurora', 'roundness', 'starlight', 'dusk'],
    night: NIGHT,
    day: DAY,
    frag: FRAG,
    weather: true,
    below: '.intro',
    fade: [120, 0, 44, 0],
    prepare(s, kit) {
      const head = kit.LIB
      s.near = kit.compile(kit.gl, kit.VERT, head + BAKE_NEAR)
      s.far = kit.compile(kit.gl, kit.VERT, head + BAKE_FAR)
      s.sun = kit.compile(kit.gl, kit.VERT, head + BAKE_LIGHT)
      s.trees = kit.compile(kit.gl, kit.VERT, head + BAKE_WOODS)
      s.maps = null
      return [s.near, s.far, s.sun, s.trees]
    },
    before(s, env) {
      const { gl, kit } = env
      const phone = env.width < 700, { left, strip } = env.free
      s.focal = phone ? 640 : 1000
      const start = s.bottom - s.top - strip - s.focal * (left < 150 ? 0.07 : 0.22)
      s.cabin = Math.floor(((left < 150 ? left + s.focal * 0.11 : left / 2 - 18) - env.width / 2) / s.focal * 54)
      s.start = start
      const round = env.at('roundness')
      const key = [env.width, s.focal, s.cabin].join()
      const fresh = s.key !== key || !s.maps
      if (!s.maps) {
        const map = (w, h) => kit.target(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE)
        s.maps = { near: map(NW, ND), nearL: map(NW, ND), far: map(FW, FD), farL: map(FW, FD), woods: map(640, 216) }
      }
      const set = (p) => { gl.useProgram(p.p); gl.uniform4f(p.at('uFrame'), env.width / 2, s.focal, 1.05, s.cabin) }
      if (fresh) {
        set(s.far)
        kit.paint(s.far, s.maps.far.f, FW, FD)
        set(s.sun)
        kit.bind(0, s.maps.far.t)
        gl.uniform1i(s.sun.at('uMap'), 0)
        gl.uniform1f(s.sun.at('uFar'), 1)
        gl.uniform1i(s.sun.at('uSteps'), 64)
        kit.paint(s.sun, s.maps.farL.f, FW, FD)
      }
      if (fresh || s.round !== round) {
        set(s.trees)
        gl.uniform1f(s.trees.at('uRound'), round)
        kit.paint(s.trees, s.maps.woods.f, 640, 216)
        set(s.near)
        gl.uniform1f(s.near.at('uRound'), round)
        kit.paint(s.near, s.maps.near.f, NW, ND)
        set(s.sun)
        kit.bind(0, s.maps.near.t)
        gl.uniform1i(s.sun.at('uMap'), 0)
        gl.uniform1f(s.sun.at('uFar'), 0)
        kit.paint(s.sun, s.maps.nearL.f, NW, ND)
      }
      s.key = key
      s.round = round
    },
    uniforms(p, s, env) {
      const { gl, kit, clock } = env
      const horizon = s.start
      gl.uniform4f(p.at('uFrame'), env.width / 2, s.focal, 0, 0)
      gl.uniform1i(p.at('uTurns'), 2)
      gl.uniform1i(p.at('uSteps'), 150)
      gl.uniform4f(p.at('uCam'), Math.min(5, Math.max(1, env.free.left / 160)) * Math.sin(clock * 0.035), 14 + 0.25 * Math.sin(clock * 0.11), 0, horizon)
      const half = env.width / 2
      const phone = env.width < 700
      const mx = half - (env.free.right < 120 ? half * 0.4 : env.free.right * 0.55)
      gl.uniform4f(p.at('uMoon'), mx / s.focal, (phone ? 170 : 400) / s.focal, (phone ? 20 : 46) / s.focal, 0)
      gl.uniform4f(p.at('uCabin'), s.cabin, 54, env.day ? 0.35 : 1 - 0.38 * env.at('dusk'), 0)
      const n = s.scene.names.length * 3
      const winter = env.at('dusk') * Math.min(1, Math.max(0, env.at('cover') - s.look[n + s.scene.values.indexOf('cover')]) / 0.7)
      if (winter > 0) {
        const mixed = s.look.slice(0, n), words = WINTER[env.day ? 'day' : 'night'].split(' ')
        for (let i = 0; i < words.length; i += 2) for (let k = 0; k < 3; k++) {
          const at = s.scene.names.indexOf(words[i]) * 3 + k
          mixed[at] += ((parseInt(words[i + 1].substr(k * 2, 2), 16) / 255) ** 2.2 - mixed[at]) * winter
        }
        gl.uniform3fv(p.at('uColors'), mixed)
      }
      ;[s.maps.near, s.maps.nearL, s.maps.far, s.maps.farL, s.maps.woods].forEach((t, i) => kit.bind(i + 1, t.t))
      ;['uNear', 'uNearL', 'uFarM', 'uFarL', 'uWoods'].forEach((n, i) => gl.uniform1i(p.at(n), i + 1))
    }
  }
}

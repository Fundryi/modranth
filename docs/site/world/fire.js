{
  const NW = 288, ND = 72, FW = 384, FD = 84, LEFT = 96
  const SHARED = `
uniform vec4 uFrame;
const float NEAR0=36.,NEAR1=108.,BLOCK=3.,HL=.385;
const vec2 BIG=vec2(-.60*HL*96.,96.);
const vec3 FAR=vec3(-.02,.30,1.15)*320.;
`
  const BAKE = SHARED + `
uniform float uFar,uTall;
out vec4 outColor;
float peaks(vec2 p,float size,float seed){
  float top=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 c=floor(p/size)+vec2(i,j);
    float r=hash(c+seed);
    vec2 at=(c+.2+.6*vec2(hash(c+seed+9.),hash(c+seed+17.)))*size;
    top=max(top,(r*.75+.25)*(1.-length(p-at)/(size*(.34+.3*r))));
  }
  return max(top,0.);
}
void main(){
  vec2 c=floor(gl_FragCoord.xy);
  float S=uFar>.5?BLOCK:1.;
  vec2 p=uFar>.5?vec2((c.x-float(${LEFT})+.5)*S,NEAR1+(c.y+.5)*S):vec2(c.x-float(${LEFT})+.5,NEAR0+c.y+.5);
  float v=p.x/p.y,xr=uFrame.z,a=v<0.?-v/HL:v/xr,kind=0.;
  float wob=noise(p*.045+3.);
  float side=v<0.?smoothstep(.70,1.15,a+.22*(wob-.5)):smoothstep(.62,1.02,a+.22*(wob-.5));
  float land=side*(12.+46.*noise(p*.028+7.)+30.*smoothstep(.95,1.5,a));
  float stepH=uFar>.5?12.:7.;
  land=land<2.5?0.:(floor(land/stepH+.35*noise(p*.11))+.35)*stepH+1.5*step(.7,hash(floor(p/3.)));
  float isle=peaks(p,31.,5.)*smoothstep(56.,74.,p.y)*(1.-smoothstep(230.,280.,p.y));
  if(side<.02&&isle>.12)land=floor(isle*(p.y<108.?4.5:9.));
  if(p.y<56.){
    vec2 k=floor(vec2(p.x/3.+step(1.,mod(floor(p.y/3.),2.))*.5,p.y/3.));
    float h=(1.+3.2*hash(k+2.))*smoothstep(.56,.74,noise(vec2(p.x*.11,4.)))+5.*smoothstep(.72,1.05,a);
    land=max(land*.7,h*smoothstep(56.,49.,p.y+4.*noise(vec2(p.x*.11,1.))));
  }
  if(p.y>334.)land=max(land,(p.y-334.)*2.);
  float roof=(66.+.36*p.y)*uTall+16.*(noise(p*.05+11.)-.5)-52.*peaks(p,19.,40.)-22.*peaks(p,8.,60.)-20.*smoothstep(.85,1.4,a);
  roof=max(roof,30.);
  float cl=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 q=floor(p/26.)+vec2(i,j);
    float r=hash(q+71.);
    if(r<.52)continue;
    vec2 at=(q+.2+.6*vec2(hash(q+72.),hash(q+73.)))*26.;
    if(at.y<70.||(at.x>.33*at.y&&at.x<.97*xr*at.y))continue;
    float R=3.2+4.*fract(r*17.);
    cl=max(cl,1.-(length(p-at)+2.2*hash(c+3.))/R);
  }
  if(cl>0.){roof-=3.+9.*cl;kind=1.;}
  for(int i=0;i<5;i++){
    vec3 f=i==0?vec3(BIG,5.):i==1?vec3(xr*84.,84.,uFrame.w):vec3(FAR[i-2],321.,i==3?6.5:9.);
    if(abs(p.x-f.x)<f.z&&abs(p.y-f.y)<(uFar>.5?3.:2.)){kind=2.;land=0.;}
    else if(i<2&&p.y>f.y&&p.y<f.y+12.&&p.x<f.x+(i<1?4.:f.z+9.)&&p.x>f.x-(i<1?34.:f.z+9.))land=max(land,floor(30.+44.*hash(floor(p/3.)+5.)));
    else if(p.y<f.y&&p.y>28.&&i<2&&abs(p.x-f.x*p.y/f.y)<f.z+2.5+(f.y-p.y)*.22+2.*noise(p*.2))land=0.;
  }
  outColor=vec4(clamp(floor(land/S+.5),0.,255.)/255.,clamp(floor(roof/S+.5),0.,255.)/255.,kind/4.,1.);
}
`
  const FRAG = SHARED + `
uniform sampler2D uNear,uFarM;
uniform vec4 uCam;
uniform int uSteps;
const ivec2 NS=ivec2(${NW},${ND}),FS=ivec2(${FW},${FD});
vec3 heat(float t){
  vec3 c=mix(c_crust,c_glow,smoothstep(.04,.40,t));
  c=mix(c,c_hot,smoothstep(.38,.74,t));
  return mix(c,c_core,smoothstep(.72,1.05,t));
}
vec3 fog(float y){float h=max(y,0.)/(1.+uCam.z*.022);return c_deep*1.3+c_hot*.42*exp(-h*.11)*(1.-uDay)+c_haze*(1.9*exp(-h*.018)+.12*exp(-h*.006))+c_glow*.55*exp(-h*.085);}
vec3 stream(float x,float y,float w){
  float u=abs(x)/w;
  float s=noise(vec2(x*1.7,y*.10+uTime*.9))*.62+noise(vec2(x*.7+9.,y*.045+uTime*.55))*.55;
  return heat(.10+.72*s+.22*(1.-u*u)-.30*smoothstep(.62,1.,u+.2*(s-.5)))*1.05;
}
float fort(vec2 q,int i,out float glow){
  glow=0.;
  float deck=i==0?25.:34.,span=i==0?36.:56.;
  q=i==0?vec2(q.x-.33*HL*170.,q.y-uCam.z)/1.3:q+vec2(70.,-uCam.z*1.5);
  float m=mod(q.x,span)-span*.5,w=span*.5-5.;
  float on=0.;
  if(q.y>deck&&q.y<deck+6.5)on=1.;
  if(q.y>=deck+6.5&&q.y<deck+9.&&mod(floor(q.x/2.6),2.)<1.)on=1.;
  if(q.y<=deck){
    vec2 e=vec2(m/w,max(q.y-(deck-13.),0.)/11.);
    on=dot(e,e)>1.?1.:0.;
  }
  float d=abs(q.x),top=i==0?43.:58.;
  if(d<9.&&q.y<top)on=1.;
  if(d<11.&&q.y>=top-1.&&q.y<top+3.)on=1.;
  if(d<11.&&q.y>=top+3.&&q.y<top+6.&&mod(floor((q.x+11.)/3.2),2.)<1.)on=1.;
  float d2=abs(q.x+(i==0?36.:30.));
  if(d2<5.&&q.y<top-12.)on=1.;
  if(d2<max(0.,6.5-(q.y-top+12.)*.5)&&q.y>=top-12.&&q.y<top)on=1.;
  if(d<9.&&q.y>deck+9.&&q.y<top-3.){vec2 k=vec2(mod(d+1.4,6.),mod(q.y-deck,9.));if(k.x<1.7&&k.y>2.&&k.y<6.)glow=1.;}
  if(d2<1.2&&q.y>deck+3.&&q.y<deck+8.)glow=1.;
  return on;
}
float trace(vec3 o,vec3 d,out vec3 n,out vec4 cell){
  vec2 dir=vec2(abs(d.x)<1e-4?1e-4:d.x,1.),inv=1./dir,ahead=vec2(dir.x>0.?1.:0.,1.);
  float tw=d.y<0.?-o.y/d.y:1e9,t=NEAR0,S=1.,back=NEAR0,edge=t,h=1e9,last=0.,roof=0.;
  vec4 m=vec4(0.);vec2 c=vec2(0.);
  for(int i=0;i<uSteps;i++){
    if(t>=NEAR1&&S<2.){S=BLOCK;back=NEAR1;}
    if(t>=tw)break;
    c=floor((o.xz+dir*(t+2e-3)-vec2(0.,back))/S);
    ivec2 k=ivec2(c)+ivec2(${LEFT},0);
    if(k.y>=(S<2.?NS.y+1:FS.y))break;
    m=S<2.?texelFetch(uNear,clamp(k,ivec2(0),NS-1),0):texelFetch(uFarM,clamp(k,ivec2(0),FS-1),0);
    vec2 tt=((c+ahead)*S+vec2(0.,back)-o.xz)*inv;
    float t1=min(tt.x,tt.y),y0=o.y+d.y*t,y1=o.y+d.y*t1;
    float lo=m.x*255.*S-.02,hi=m.y*255.*S;
    if(m.z>.4)lo=hi;
    float g=y0<lo?t:y1<lo?(lo-o.y)/d.y:1e9;
    float l=y0>hi?t:y1>hi?(hi-o.y)/d.y:1e9;
    h=min(g,l);roof=l<g?1.:0.;edge=t;
    if(h<1e8)break;
    last=tt.x<tt.y?1.:0.;
    t=t1+1e-4;
  }
  cell=vec4(c,S,m.z*4.);
  if(h<1e8&&h<=tw){
    n=h>edge?vec3(0.,d.y<0.?1.:-1.,0.):last>.5?vec3(-sign(dir.x),0.,0.):vec3(0.,0.,-1.);
    cell.w=m.z>.4?2.:roof>.5&&m.z>.2?1.:0.;
    return h;
  }
  n=vec3(0.,1.,0.);cell.w=tw<1e8?3.:4.;
  return min(tw,340.);
}
vec3 scene(vec2 p,ivec2 id,float room){
  vec3 d=vec3((p.x-uFrame.y)/uFrame.x,(uCam.w-p.y)/uFrame.x,1.),o=vec3(uCam.x,uCam.y,0.),n;
  vec4 cell;
  float T=trace(o,d,n,cell);
  vec3 q=o+d*T,c;
  vec2 fa=BIG,fb=vec2(uFrame.z*84.,84.);
  vec2 da=fa-q.xz,db=fb-q.xz;
  float ka=1./(1.+dot(da,da)*.0042),kb=1./(1.+dot(db,db)*.0042);
  if(cell.w==3.){
    float far=smoothstep(60.,260.,T);
    vec2 g=q.xz*vec2(.105,.17);
    float drift=uTime*.05;
    float a=noise(g+vec2(drift,-drift*.6)),b=noise(g*2.3+vec2(-drift*1.4,drift)+a*1.8);
    float ridge=1.-abs(2.*b-1.);
    float t=.13+.34*a*a+.62*pow(ridge,5.)*(1.-.55*far)+.16*far;
    float streak=noise(vec2(d.x*34.+drift*3.,log(T)*17.-drift*2.));
    t+=far*(.95*pow(streak,2.2)-.10);
    t+=.42*exp(-dot(da,da)*.010)+.42*exp(-dot(db,db)*.010);
    t+=.07*sin(uTime*.4+a*9.)+.10;
    vec2 plate=floor(g*3.2+a*1.5);
    t*=mix(1.,.52,step(.62,hash(plate+7.))*(1.-far));
    c=heat(t)*mix(.92,.80,far);
    for(int i=0;i<3;i++){
      float w=(d.x-FAR[i]/320.)/(.045+.05*(1.-far));
      c+=c_hot*exp(-w*w)*smoothstep(.35,.8,b)*.55*far;
    }
    c=mix(c,mix(c_haze*1.5,c_hot*1.1,.55),.30*far);
  }else if(cell.w==4.){
    c=fog(q.y);
  }else if(cell.w==2.){
    float w=cell.z>2.?9.:q.x<0.?5.5:uFrame.w+.5,x=q.x-(cell.z<2.?(q.x<0.?fa.x:fb.x):q.x<.15*T?FAR.x:q.x<.7*T?FAR.y:FAR.z);
    c=stream(x,q.y,w);
    c=mix(c,fog(q.y)*1.3,1.-exp(-max(T-40.,0.)*.0034));
  }else{
    float S=cell.z;
    vec3 b=floor((q-n*.05)/S);
    float r=hash3(b),grit=hash(floor((n.y!=0.?q.xz:n.x!=0.?q.zy:q.xy)*(S<2.?3.:1.))+b.xy*3.);
    vec2 f=fract((n.y!=0.?q.xz:n.x!=0.?q.zy:q.xy)/S);
    vec2 e=min(f,1.-f);
    float w=T/uFrame.x*2.8/S,line=mix(mix(.60,1.,smoothstep(0.,max(.12,w*1.1),min(e.x,e.y))),1.,smoothstep(.22,.5,w));
    vec3 a=mix(c_rock,c_side,.55*r+.35*noise(q.xz*.06+q.y*.05))*(.80+.20*r+.12*grit);
    float up=max(n.y,0.),down=max(-n.y,0.);
    a=mix(a,c_ash,up*smoothstep(.05,.7,cover*1.2-.4*r));
    vec3 L=c_amb*(mix(1.25,2.6,uDay)+mix(2.2,3.4,uDay)*up+mix(.2,1.2,uDay)*max(-n.z,0.)-uDay*1.3*abs(n.x))*mix(1.,smoothstep(130.,40.,q.y),.75);
    L+=c_glow*(1.5*down+(n.x!=0.?2.7:.26)*(1.-up-down)+.04*up)*exp(-max(q.y,0.)*.026)*(.75+.12*sin(uTime*.5+q.x*.05));
    vec3 ta=vec3(da.x,clamp(26.-q.y,-14.,14.),da.y),tb=vec3(db.x,clamp(26.-q.y,-14.,14.),db.y);
    L+=c_hot*(5.2*ka*(.25+.75*max(dot(n,normalize(ta)),0.))+5.2*kb*(.25+.75*max(dot(n,normalize(tb)),0.)));
    float lip=n.y==0.&&cell.w<1.?smoothstep(.72,.95,fract(q.y/(S<2.?7.:12.)-.35)):0.;
    L*=1.+mix(1.9,.5,uDay)*lip;
    c=a*L*line;
    if(up>.5)c+=c_side*c_hot*.5*smoothstep(.16,.0,min(e.x,e.y))*(ka+kb+.55*exp(-q.y*.035));
    if(cell.w==1.)c=mix(c,c_lamp*(.75+.75*grit+.12*sin(uTime*.6+r*20.)),.92)*line;
    if(n.y==0.)c+=c_glow*smoothstep(3.5,0.,q.y)*.55;
    float air=1.-exp(-max(T-70.,0.)*.0068);
    c=mix(c,fog(q.y),air);
  }
  for(int i=0;i<2;i++){
    float Z=i==0?170.:334.;
    if(T<Z)break;
    vec2 s=o.xy+d.xy*Z;
    if(s.y<0.||s.y>80.+uCam.z*1.5)continue;
    float g,g2,a=fort(s,i,g),deep=0.;
    if(a<.5){s=o.xy+d.xy*(Z+9.);a=fort(s,i,g2);deep=1.;}
    if(a<.5)continue;
    vec2 k=floor(s/vec2(3.4,1.9)+vec2(mod(floor(s.y/1.9),2.)*.5,0.));
    vec3 b=c_brick*(.62+.6*hash(k+30.));
    vec3 L=c_amb*.7+c_glow*(.05+1.9*deep)*exp(-s.y*.034);
    vec3 f=b*L;
    f=mix(f,fog(s.y),i==0?.05:.34);
    if(g>.5&&deep<.5)f=mix(c_lamp,c_hot,.35)*(i==0?1.5:.9);
    c=f;
    break;
  }
  float soil=uView.w-p.y;
  c=mix(c,mix(c_haze*.16+c_deep,c_crust*.55+c_rock*.35,uDay),1.-smoothstep(-6.,46.,soil));
  return c;
}
`
  createWorld.scenes.fire = {
    weather: true,
    fade: [90, 0, 44, 0],
    colors: ['deep', 'haze', 'rock', 'side', 'amb', 'crust', 'glow', 'hot', 'core', 'lamp', 'brick', 'ash'],
    scalars: ['cover'],
    night: {
      none: 'paper 0f0b0c flake ffb45c deep 0b0507 haze b03414 rock 5c3c42 side 8a4438 amb 4e3440 crust 3a0e0a glow d42c08 hot ff6414 core ffc88e lamp ff8628 brick 6a2a34 ash e6d6d0 | exposure 1.35 flakes 0 petals 0 embers .5 cover 0',
      nord: 'paper 0b0e13 flake dff0ff deep 05080f haze 2a62a8 rock 3c4a62 side 566c8c amb 2c3e5c crust 0a1a38 glow 1a62cc hot 58b0ff core eaf7ff lamp a4d8ff brick 40527a ash f2f7ff | exposure 1.35 flakes .3 petals 0 embers .4 cover .75',
      dracula: 'paper 0e0b14 flake ffb0f4 deep 08050f haze 6e2c9c rock 443a62 side 64508c amb 3c3058 crust 220c3a glow 9226d8 hot e664ff core ffe4ff lamp ffb86c brick 56387a ash eadfff | exposure 1.35 flakes 0 petals 0 embers .5 cover 0',
      'gruvbox-dark': 'paper 100d09 flake ffc860 deep 0a0704 haze 9c5a18 rock 54442e side 7c6038 amb 4a3a26 crust 341c08 glow c25a06 hot f2a422 core fff2b4 lamp ffc84a brick 6e4226 ash ebdbb2 | exposure 1.35 flakes 0 petals 0 embers .55 cover 0',
      'catppuccin-mocha': 'paper 0e0d14 flake ffd0c0 deep 09080f haze 944c78 rock 4a4662 side 6c5c80 amb 403c5a crust 30162e glow bc4a7c hot fa9c84 core ffeedd lamp fab387 brick 5e4068 ash e6defa | exposure 1.35 flakes 0 petals 0 embers .45 cover 0',
      'cherry-grove': 'paper 110b0f flake ffb4d0 deep 0b0509 haze a83264 rock 583a4a side 864c62 amb 4c3044 crust 380c20 glow d4266a hot ff7cac core ffe8f0 lamp ffc09a brick 74304e ash ffe6ee | exposure 1.35 flakes 0 petals .8 embers .25 cover 0'
    },
    day: {
      none: 'paper f7efe4 flake d8481c deep f6e4cc haze ffcf98 rock c89a80 side dcae8c amb d6b8a8 crust d0603c glow f4703a hot ff9a58 core ffe6cc lamp ff9468 brick b4685a ash fffaf2 | exposure 1.5 flakes 0 petals 0 embers .45 cover 0',
      nord: 'paper eef2f7 flake 3a78c0 deep dce8f4 haze b4d8f8 rock 94a8c4 side acc0d8 amb b0c4dc crust 4c84c4 glow 5aa4ee hot 98d0ff core f4fbff lamp bce4ff brick 7c94bc ash ffffff | exposure 1.5 flakes .3 petals 0 embers .35 cover .75',
      dracula: 'paper f4eefa flake a040c8 deep eadcf8 haze e4b8fa rock ac98cc side c2aee0 amb c4b2e0 crust 9058c4 glow b868ec hot eaa0ff core fff0ff lamp ffc890 brick 9874c0 ash ffffff | exposure 1.5 flakes 0 petals 0 embers .45 cover 0',
      'gruvbox-dark': 'paper f8f0da flake b8620c deep f4e4bc haze f8d088 rock c4a878 side d8bc88 amb d0b890 crust c07828 glow e88c28 hot fcbc4c core fff6c8 lamp ffd468 brick b07c4c ash fffbee | exposure 1.5 flakes 0 petals 0 embers .5 cover 0',
      'catppuccin-mocha': 'paper f5eff4 flake c05c84 deep eee0ee haze fcc4c4 rock b0a4c4 side c6b6d4 amb ccbcd8 crust c06c94 glow ec88a4 hot ffb8a0 core fff4e6 lamp ffc8a0 brick a884ac ash ffffff | exposure 1.5 flakes 0 petals 0 embers .4 cover 0',
      'cherry-grove': 'paper fbeef2 flake e05c90 deep f8dee8 haze ffbcd2 rock cca0b0 side e0b4c2 amb dcbccc crust d0587c glow f4709c hot ffa8c4 core fff2f6 lamp ffd0b0 brick bc7890 ash ffffff | exposure 1.5 flakes 0 petals .8 embers .2 cover 0'
    },
    frag: FRAG,
    prepare(s, kit) {
      s.bake = kit.compile(kit.gl, kit.VERT, kit.LIB + BAKE)
      s.maps = null
      return [s.bake]
    },
    before(s, env) {
      const { gl, kit } = env
      const phone = env.width < 700
      const left = phone ? env.width : Math.max(env.free.left, 320)
      const right = Math.max(env.free.right, 40)
      const shore = phone ? env.free.strip * 0.8 : env.free.strip + left * 0.09
      s.focal = left * 1.3
      const deep = !phone && env.free.left >= 180 && s.bottom - s.top - shore > s.focal * 2.05
      const sea = deep ? s.bottom - s.top - s.focal * 2.05 : shore
      s.middle = left / 2
      s.horizon = s.bottom - s.top - sea
      s.eye = Math.min(42 * sea / s.focal, deep ? 50 : Infinity)
      const tall = s.horizon / s.focal
      s.tall = deep ? Math.min(2.35, tall / 0.93 + Math.max(0, s.eye - 14) / 90) : Math.max(0.8, Math.min(1.9, tall / 0.93))
      s.rise = Math.max(0, Math.min(60, (tall - 0.93) * 60))
      s.edge = (env.width - right * 0.5 - s.middle) / s.focal
      s.fall = Math.max(1.2, Math.min(5, right * 0.17 / s.focal * 84))
      const key = [s.focal, s.middle, s.edge, s.fall, s.tall].join()
      if (s.maps && s.key === key) return
      s.key = key
      if (!s.maps) s.maps = [kit.target(gl.RGBA8, NW, ND, gl.RGBA, gl.UNSIGNED_BYTE), kit.target(gl.RGBA8, FW, FD, gl.RGBA, gl.UNSIGNED_BYTE)]
      gl.useProgram(s.bake.p)
      gl.uniform4f(s.bake.at('uFrame'), s.focal, s.middle, s.edge, s.fall)
      gl.uniform1f(s.bake.at('uTall'), s.tall)
      gl.uniform1f(s.bake.at('uFar'), 0)
      kit.paint(s.bake, s.maps[0].f, NW, ND)
      gl.uniform1f(s.bake.at('uFar'), 1)
      kit.paint(s.bake, s.maps[1].f, FW, FD)
    },
    uniforms(p, s, { gl, kit, clock }) {
      gl.uniform4f(p.at('uFrame'), s.focal, s.middle, s.edge, s.fall)
      gl.uniform4f(p.at('uCam'), 2 * Math.sin(clock * 0.04), s.eye, s.rise, s.horizon)
      gl.uniform1i(p.at('uSteps'), 260)
      s.maps.forEach((t, i) => { kit.bind(i + 1, t.t); gl.uniform1i(p.at(['uNear', 'uFarM'][i]), i + 1) })
    }
  }
}

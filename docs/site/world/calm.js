{
  const PRISM = `
float prism(vec3 o,vec3 d,float R,float len,vec3 tip,int sides,out float b,out vec3 n,out vec3 back,out float rim){
  float a=-1e9,e=-1e9;b=1e9;
  for(int i=0;i<min(sides,uGrid.x);i++){
    float w=float(i)*1.0472+.5236;
    vec3 N=vec3(cos(w),0,sin(w));
    float D=R*.866;
    if(i>5){N=normalize(vec3(N.x*tip.x+tip.y,1,N.z*tip.x+tip.z));D=N.y*len;}
    float k=dot(d,N),t=(D-dot(o,N))/k;
    if(k<0.){if(t>a){e=a;a=t;n=N;}else e=max(e,t);}
    else if(t<b){b=t;back=N;}
  }
  rim=a-e;
  return a<b?a:1e9;
}
float grit(vec2 p){return .82+.36*hash(floor(p));}
`
  const BASALT = PRISM + `
vec3 heat(float v){v/=1.+.22*v;return mix(c_glow,c_core,clamp(v*.42-.1,0.,.66))*v;}
float tall(vec2 c){
  float h=hash(c*vec2(2,1.1547)+90.),a=abs(c.x);
  if(c.y>5.)return -9.;
  if(a<3.6-.35*c.y&&c.y<1.9)return hash(c*vec2(2,1.1547)+40.)>.80&&c.y<.5?.25+.5*h:-9.;
  if(a<1.6&&c.y>1.9)return c.y<4.?2.9+.4*h:-9.;
  float z=c.y+.42*a;
  return z<-.4?.4+.7*h:z<1.7?1.3+1.5*h:3.3+2.3*h-.12*max(a-5.,0.);
}
vec2 cell(vec2 p){
  vec2 s=vec2(3,1.7321),a=floor(p/s+.5)*s,b=(floor(p/s)+.5)*s;
  return dot(p-a,p-a)<dot(p-b,p-b)?a:b;
}
float ember(vec2 v,vec2 size){
  float best=0.;
  for(int k=0;k<min(3,uGrid.x);k++){
    float side=k==0?26.:k==1?38.:52.,up=k==0?34.:k==1?25.:17.,seed=float(k)*57.;
    vec2 q=v+vec2(0,uTime*up),c=floor(q/side);
    float h=hash(c+seed+11.);
    vec2 at=(c+.3+.4*vec2(hash(c+seed+3.),hash(c+seed+8.)))*side;
    at-=vec2(0,uTime*up);
    at.x+=side*.2*sin(uTime*(.7+h*1.6)+h*40.);
    float lot=.40*smoothstep(10.,190.,at.y)*(1.-smoothstep(285.,330.,at.y)),wide=at.x/(58.+.42*max(280.-at.y,0.));
    lot*=exp(-wide*wide)*(1.-.8*smoothstep(26.,14.,abs(at.x))*smoothstep(150.,170.,at.y));
    vec2 d=abs(at-v)/size;
    if(h<lot&&d.x<.5&&d.y<.5)best=max(best,smoothstep(0.,.1,lot-h)*(.62+.38*sin(uTime*(2.+h*3.)+h*90.)));
  }
  return best;
}
vec3 rock(vec2 p,ivec2 id){
  float W=uView.x,s=min(uView.w/400.,(W-60.)/440.);
  vec2 v=(p-vec2(max(.45*W,W-430.*s),0))/s;
  vec3 o=vec3(0,9.5,-22),d=vec3(v.x,-v.y-114.,1000.)/1000.,n=vec3(0,1,0),c,m,bk;
  float T=1e9,rim=0.,far,r,h=0.;
  vec2 at=vec2(0);
  for(int i=0;i<min(18,uGrid.x);i++){
    float z=float(i-6)*.866,odd=float(i&1)*1.5,x=o.x+d.x*(z-o.z);
    vec2 q=vec2(floor((x-odd)/3.+.5)*3.+odd,z);
    float len=tall(q),e=hash(q*vec2(2,1.1547)+7.);
    if(len<0.)continue;
    vec3 tip=vec3(0,(hash(q+3.)-.5)*(e>.7?1.1:.12),e>.7?-.55:-.13);
    float t=prism(o-vec3(q.x,0,q.y),d,.95,len,tip,7,far,m,bk,r);
    if(t<T){T=t;n=m;rim=r;at=q;h=len;}
  }
  float F=(2.2-o.z)/d.z,pool=-o.y/d.y;
  vec3 f=o+d*F;
  float w=.72+.3*(noise(vec2(f.y*.7,3.))-.5)+.5*smoothstep(1.2,0.,f.y);
  if(F<T&&f.y>0.&&f.y<3.1&&abs(f.x)<w){
    float k=abs(f.x)/w,line=noise(vec2(f.x*4.6,(f.y+uTime*.95)*.95+9.))*.62+noise(vec2(f.x*9.,(f.y+uTime*1.3)*1.7))*.38;
    return heat((.45+4.*smoothstep(.36,.68,line))*(1.-.62*k*k)+1.6*exp(-f.y*1.6)+.8*smoothstep(2.4,3.1,f.y));
  }
  if(pool<T&&pool>0.){
    vec3 q=o+d*pool;
    if(q.z<6.){
      float a=noise(q.xz*vec2(.9,1.5)+vec2(5.,5.+uTime*.22)),b=noise(q.xz*vec2(2.1,3.4)+a*2.+vec2(0.,uTime*.4)),near=exp(-length((q.xz-vec2(0,2.7))*vec2(.55,.8))*.62);
      float vein=smoothstep(.20,.02,abs(a*.6+b*.4-.5)),plate=smoothstep(.45,.75,b)*(1.-near);
      return heat(.55+2.9*near+1.5*vein*(1.-.5*plate)-.35*plate);
    }
  }
  if(T>1e8){
    vec2 q=(v-vec2(0,118))/vec2(74,52);
    float g=exp(-dot(q,q));
    c=heat(1.25*g+.11*exp(-dot(q,q)*.07)*(.5+noise(v*vec2(.012,.03))));
    c=mix(c,c_paper*.8+heat(.5*g),uDay);
    if(hash(floor(vec2(id)/vec2(2,3))+5.)>.975&&g>.08){spark=.5;c+=c_core*.7;}
    return c;
  }
  vec3 q=o+d*T,warm=vec3(0);
  vec2 l=q.xz-at,u=n.y>.5?l*3.:vec2(dot(l,vec2(-n.z,n.x))*2.,q.y*1.6);
  float e=hash(at*vec2(2,1.1547)+61.),joint=fract(q.y/2.7+e),up=step(.5,n.y);
  for(int i=0;i<min(3,uGrid.x);i++){
    vec3 to=(i==0?vec3(-1.4,.7,.6):i==1?vec3(1.4,.7,.9):vec3(0,2.4,2))-q;
    float D=length(to),open=1.;
    to/=D;
    for(int j=1;j<min(12,uGrid.x);j++){
      vec3 g=q+n*.08+to*D*float(j)/12.;
      if(tall(cell(g.xz))>g.y)open-=.24;
    }
    warm+=heat(1.3+.16*sin(uTime*1.1+float(i)*2.)+.08*sin(uTime*2.3+float(i)))*max(dot(n,to)+.10,0.)*max(open,0.)*13./(12.+D*D);
  }
  vec3 a=c_rock*(.75+.5*e)*mix(1.,grit(u),.6);
  float cool=.13+2.6*pow(max(dot(n,normalize(vec3(-.74,.60,-.16))),0.),1.2),low=exp(-q.y*.8)*exp(-max(length(q.xz*vec2(.8,1.))-4.,0.)*.7);
  float side=(1.-up)*mix(1.,.3,smoothstep(-.75,-.05,l.y))*(1.-.45*smoothstep(.09,.03,joint))*(1.+.5*smoothstep(.09,.13,joint)*smoothstep(.22,.13,joint))+up;
  float line=up*1.5*smoothstep(.42,0.,rim)+(1.-up)*smoothstep(.22,.08,at.y*0.+h-q.y);
  c=a*(c_day*cool*mix(1.15,.72,up)*mix(1.,.72,uDay)+uDay*a*c_day*.25+warm*1.5)*side;
  c+=(a*c_day*.7+warm*.22)*line+heat(low*.55)*(1.-up);
  c*=mix(1.,.45+.55*smoothstep(-.2,2.6,q.y),(1.-up)*(1.-min(low*3.,1.))*(1.-uDay));
  return mix(c,heat(.35)*exp(-abs(q.x)*.22),clamp((q.z-1.)*.035,0.,.3));
}
vec3 scene(vec2 p,ivec2 id,float room){
  float W=uView.x,s=min(uView.w/400.,(W-60.)/440.);
  vec2 mid=p+(vec2(id/ivec2(2,3))+.5-(vec2(id)+uJitter)/vec2(2,3))*uCell.xy;
  vec3 c=rock(p,id);
  float e=ember((mid-vec2(max(.45*W,W-430.*s),0))/s,uCell.xy/s);
  if(e>.05){c=mix(c,mix(c_core*1.5,c_glow*.8,uDay),min(e*1.2,1.));spark=max(spark,.25+.75*e);}
  return c;
}
`
  const STONE = PRISM + `
const float CELL=42.;
vec2 block(vec2 c){float r=floor(hash(vec2(c.y,3.))*2.);vec2 g=vec2(floor((c.x+r)/2.),c.y);return hash(g+50.)>.62?vec2(g.x*2.-r,c.y):c;}
float map(vec2 c){
  vec2 m=(c+.5)*CELL/vec2(196,150);
  float v=length(m),h=hash(block(c)+17.);
  float d=(1.12-v-.22*h)*430.;
  if(d>24.)return min(ceil(d/44.)*44.,264.);
  return v<1.35?-14.*h:h<.18?34.:h<.5?16.:h<.8?6.:-8.;
}
float twinkle(vec2 c){float h=hash(c+91.);return h<.94?0.:pow(max(sin(uTime*(.7+.9*hash(c+13.))+h*400.),0.),16.);}
float wall(vec3 o,vec3 r,out vec3 n,out vec2 c){
  r.xy+=vec2(lessThan(abs(r.xy),vec2(1e-4)))*2e-4;
  vec2 go=sign(r.xy),t;
  float z=-20.;
  vec2 p=o.xy+r.xy*(z-o.z);
  c=floor(p/CELL);n=vec3(0,0,-1);
  for(int i=0;i<min(22,uGrid.x);i++){
    float d=map(c);
    if(d<=z)break;
    t=((c+max(go,0.))*CELL-o.xy)/r.xy+o.z;
    float e=min(t.x,t.y);
    if(d<=e){z=d;n=vec3(0,0,-1);break;}
    z=e;
    if(t.x<t.y){c.x+=go.x;n=vec3(-go.x,0,0);}else{c.y+=go.y;n=vec3(0,-go.y,0);}
  }
  return z;
}
const vec4 GEM[11]=vec4[11](vec4(4,.03,236,34),vec4(-40,-.30,180,27),vec4(48,.34,188,26),vec4(-74,-.62,134,20),vec4(86,.70,142,20),vec4(-12,-.14,118,19),vec4(26,.20,104,16),vec4(-86,-.95,84,13),vec4(100,1.02,78,12),vec4(-44,-.42,72,14),vec4(58,.50,66,13));
vec3 scene(vec2 p,ivec2 id,float room){
  float W=uView.x,s=min(uView.w/430.,(W-60.)/440.);
  vec2 v=(p-vec2(max(.45*W,W-430.*s),uView.w*.5))/s,cell;
  vec3 o=vec3(0,-70,-800),d=vec3((v-o.xy)/800.,1),n,m,bk,best,back,col;
  float z=wall(o,d,n,cell),T=z+800.,far,r,rim=0.,thick=0.,along=0.;
  int gem=-1;
  for(int i=0;i<min(11,uGrid.x);i++){
    vec4 g=GEM[i];
    float h=hash(vec2(i,70)),a=g.y,b=i<5?-.10:-.32-.2*h;
    vec3 up=normalize(vec3(sin(a),-cos(a),b)),x=normalize(cross(up,vec3(0,0,1))),y=cross(up,x);
    x=x*cos(h*2.)+y*sin(h*2.);y=cross(up,x);
    mat3 M=mat3(x,up,y);
    vec3 at=vec3(g.x,112,i<5?128.+20.*h:84.-20.*h),ro=(o-at)*M,rd=d*M;
    float t=prism(ro,rd,g.w,g.z,vec3(1.5+.6*h,.5*h-.25,0),12,far,m,bk,r);
    if(t<T){T=t;best=M*m;back=bk;rim=r;gem=i;thick=(far-t)/g.w;along=(ro.y+rd.y*t)/g.z;}
  }
  vec3 q=o+d*T,L=vec3(6,24,70);
  if(gem>=0){
    float blue=gem==2||gem==5||gem==8||gem==3?1.:0.;
    vec3 tint=mix(c_oreB,c_oreA,blue);
    float key=max(dot(best,normalize(vec3(-.62,-.45,-.64))),0.);
    float in1=.5+.5*dot(back,vec3(.6,.2,.77));
    col=tint*(.10+.75*key*key+.16*min(thick,1.6)*in1+.30*exp(-along*4.)+.16*smoothstep(.55,1.,along));
    col+=mix(tint,vec3(1),.35)*(smoothstep(3.,.4,rim)*.45+.4*smoothstep(.84,1.,key));
    float own=hash(vec2(gem,70)),sweep=(along-fract(uTime*.075+own*3.)*3.+1.)*6.;
    col*=1.+.12*sin(uTime*.8+own*6.3);
    col+=mix(tint,vec3(1),.12)*exp(-sweep*sweep)*(.12+.32*key);
    vec2 at=floor(p/uCell.xy);
    float star=twinkle(at);
    star=max(star,.22*max(max(twinkle(at+vec2(1,0)),twinkle(at-vec2(1,0))),max(twinkle(at+vec2(0,1)),twinkle(at-vec2(0,1)))));
    col+=mix(tint,vec3(1),.8)*star*1.5;
    spark=star>.3?star:0.;
    return col*mix(1.,1.7,uDay);
  }
  vec2 b=block(cell),e=q.xy-b*CELL,g=vec2(b==cell&&block(cell+vec2(1,0))!=b?1.:2.,1)*CELL;
  float h=hash(b+5.),front=step(.5,-n.z);
  vec2 f=front>.5?q.xy:n.x!=0.?q.zy:q.xz;
  vec3 a=mix(c_stone,c_dark,.55*hash(b+8.))*(.7+.45*h)*(.74+.52*noise(f*.045+h*40.))*grit(f/7.);
  vec2 k=min(e,g-e);
  float edge=mix(1.,mix(.40,1.,smoothstep(0.,6.,min(k.x,k.y)))*(1.+.55*smoothstep(11.,4.,min(e.x,e.y))),front);
  float open=1.,cave=smoothstep(10.,60.,q.z);
  vec3 to=L-q;
  float D=length(to);
  to/=D;
  for(int i=1;i<min(9,uGrid.x);i++){vec3 w=q+n*3.+to*D*float(i)/9.;if(map(floor(w.xy/CELL))<w.z)open-=.3;}
  vec3 tint=mix(c_oreB,c_oreA,smoothstep(-60.,150.,q.x));
  float cool=front>.5?.72:n.y<0.?1.15:n.y>0.?.16:n.x<0.?.72:.30;
  col=a*c_day*cool*edge*mix(1.5+.35*uDay-.5*smoothstep(-150.,240.,q.y),mix(.13,.36,uDay),cave);
  col+=(a+.05)*tint*max(dot(n,to)+.08,0.)*max(open,0.)*edge*7.*exp(-D/105.)*(1.+.13*sin(uTime*.8));
  vec2 w=q.xy/vec2(210,170);
  col+=a*tint*.5*exp(-dot(w,w)*1.3)*(1.-cave)*edge;
  if(front>.5&&cave<.5){
    float vein=0.;
    for(int i=0;i<3;i++){
      vec2 x=q.xy-(i==0?vec2(-216,-84):i==1?vec2(212,-118):vec2(-196,150));
      vein=max(vein,exp(-dot(x,x)/1300.));
    }
    vec2 c1=floor(q.xy/15.),x=q.xy-(c1+.5)*15.-4.*(vec2(hash(c1+3.),hash(c1+6.))-.5);
    float w2=abs(x.x)/6.5+abs(x.y)/8.;
    col+=a*c_oreC*vein*.5;
    if(hash(c1+27.)<vein*.62){col*=.4+.6*smoothstep(1.,1.6,w2);if(w2<1.)col=c_oreC*(x.x+x.y<0.?1.15:.42);}
  }
  return col;
}
`
  const LAYERS = `
vec3 scene(vec2 p,ivec2 id,float room){
  float W=uView.x,H=uView.w,u=22.;
  vec2 g=vec2(p.x,H-p.y)/u,c=floor(g),f=fract(g);
  float rows=H/u,t=c.x*u/W;
  float top=floor(rows*(.16+.66*smoothstep(.12,.92,t))+1.6*hash(vec2(c.x,3.))*step(.55,hash(vec2(c.x,9.))));
  if(c.y>top)return mix(vec3(0),c_paper,uDay);
  float k=(c.y+floor(c.x*.16)+.5)/(rows*.98+2.),r=hash(c+17.),seam=0.;
  vec3 a=k<.15?c_crust:k<.23?mix(c_glow,c_hot,r):k<.44?c_rock:k<.6?c_pillar:k<.68?c_vein:k<.84?c_under:c_stone;
  if(k>=.15&&k<.23||k>=.6&&k<.68)seam=1.;
  if(seam<.5&&hash(c+41.)>.93){a=k<.44?c_hot:c_vein;seam=1.;}
  float edge=smoothstep(0.,.1,min(f.x,f.y)),lid=c.y==top?smoothstep(.55,.62,f.y):0.;
  vec3 col=a*(seam>.5?1.7+.7*r:1.2+.8*r)*mix(.45,1.,edge)*(.8+.5*c.y/rows);
  col=mix(col,a*3.2+.05,lid*(1.-seam));
  if(seam>.5&&r>.72)spark=.4;
  return col*mix(1.,1.5,uDay);
}
`
  const blend = (a, b, k) => [0, 2, 4].map((i) => Math.round(parseInt(a.substr(i, 2), 16) * (1 - k) + parseInt(b.substr(i, 2), 16) * k).toString(16).padStart(2, '0')).join('')
  const scene = (name, colors, pale, frag, tones) => {
    const night = {}, day = {}
    tones.split('\n').forEach((tone) => {
      const [id, exposure, paper, ...own] = tone.split(' ')
      const line = (ground, light, list) => `paper ${ground} flake ffffff ${colors.map((c, i) => c + ' ' + list[i]).join(' ')} | exposure ${light}`
      night[id] = line(blend(own[0], '000000', 0.87), exposure, own)
      day[id] = line(paper, 1.5, own.map((c, i) => blend(c, paper, pale[i])))
    })
    createWorld.scenes[name] = { calm: true, fade: [60, 200, 60, 0], colors, night, day, frag }
  }
  scene('basalt', ['rock', 'day', 'glow', 'core'], [0.5, 1, 0, 0], BASALT, `none 1.4 f6ede4 6b6461 a89f9d ff4a14 ff9840
nord 1.4 eef2f8 646e80 8fa4c4 2468e8 a8c0ff
dracula 1.4 f4eefa 6c6480 9a90c8 c83cff ffb0f0
gruvbox-dark 1.35 f8eed8 706456 a89878 ff7a10 ffc048
catppuccin-mocha 1.4 f6eef4 6a6680 9a94c0 ff6a80 ffd0b0
cherry-grove 1.4 faeef0 70606c a890a8 ff4a88 ffc8d0`)
  scene('stone', ['stone', 'day', 'dark', 'oreA', 'oreB', 'oreC'], [0.5, 1, 0.5, 0.1, 0, 0], STONE, `none 1.35 f0f2f8 747f8c a8b8d0 444858 4a7cff b48cff ffa830
nord 1.2 eef3fa 8492ab b0c4e4 465064 3c86ff a8b8ff ffc880
dracula 1.25 f4eefa 857eb4 b4a8e0 4a4068 6c70ff e080ff ffb06c
gruvbox-dark 1.3 f8f0e0 8f7c68 d4b496 564636 5c88d8 d090c0 ffa020
catppuccin-mocha 1.25 f3f0f8 7f7ca6 b8b0dc 484668 5c80ff cba6f7 fab387
cherry-grove 1.3 f9eff4 8f7c90 d0b4cc 54405a a890f0 ff90c4 ffb070`)
  createWorld.scenes.basalt.sparkles = createWorld.scenes.stone.sparkles = true
  const { fire, void: end } = createWorld.scenes
  const taken = (line, names) => { const w = line.split(/\s+/); return names.map((n) => `${n} ${w[w.indexOf(n) + 1]}`).join(' ') }
  const between = (time, light) => Object.fromEntries(Object.keys(fire[time]).map((id) => [id, `${taken(fire[time][id], ['paper', 'crust', 'glow', 'hot', 'rock'])} flake ffffff ${taken(end[time][id], ['pillar', 'vein', 'under', 'stone'])} | exposure ${light}`]))
  createWorld.scenes.layers = { calm: true, fade: [60, 0, 60, 200], colors: ['crust', 'glow', 'hot', 'rock', 'pillar', 'vein', 'under', 'stone'], night: between('night', 1.3), day: between('day', 1.5), frag: LAYERS }
}

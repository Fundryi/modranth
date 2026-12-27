{
  const NW = 288, ND = 72, FW = 384, FD = 84, COUNT = 6, EYE = 60
  const SHARED = `
uniform vec4 uFrame;
const float NEAR0=36.,NEAR1=108.,BLOCK=3.;
`
  const BAKE = SHARED + `
uniform float uFar;
uniform vec4 uLamp[${COUNT}];
out vec4 outColor;
void main(){
  vec2 c=floor(gl_FragCoord.xy);
  float S=uFar>.5?BLOCK:1.;
  vec2 p=uFar>.5?vec2((c.x-float(${FW / 2})+.5)*S,NEAR1+(c.y+.5)*S):vec2(c.x-float(${NW / 2})+.5,NEAR0+c.y+.5);
  vec2 g=floor(p/9.),e=abs(p-(g+.5)*9.);
  float v=abs(p.x)/p.y,kind=0.,r=hash(g+71.),in1=max(e.x,e.y);
  float side=smoothstep(uFrame.z,uFrame.z+.34,v+.2*(noise(g*.4+3.)-.5));
  float land=floor(4.*noise(g*.27+7.))*4.;
  float roof=141.-floor(4.*noise(g*.27+11.))*9.;
  float len=in1<1.6?1.:in1<3.2?.7:.4;
  if(r>.7)roof-=len*(18.+48.*fract(r*17.));
  else if(r<.2)land+=len*(8.+30.*fract(r*31.));
  if(p.y>80.&&hash(g+5.)>.93)land=999.;
  land=max(land,floor(side*5.)*14.);
  roof-=floor(side*4.)*14.;
  if(side>.7)land=999.;
  for(int i=0;i<${COUNT};i++){
    vec4 P=uLamp[i];
    if(p.y<=P.z&&abs(p.x-P.x*p.y/P.z)<4.5){land=min(land,30.);roof=max(roof,90.);}
  }
  for(int i=0;i<${COUNT};i++){
    vec4 P=uLamp[i];
    vec2 e=p-P.xz;
    if(abs(e.x)>3.5||e.y<0.||e.y>6.)continue;
    if(P.w>0.)land=P.y+4.;else roof=P.y-4.;
    if(abs(e.x)<2.5&&e.y<1.)kind=float(i+1);
  }
  outColor=vec4(clamp(floor(land/S+.5),0.,255.)/255.,clamp(floor(roof/S+.5),0.,255.)/255.,kind/8.,1.);
}
`
  const FRAG = SHARED + `
uniform sampler2D uNear,uFarM;
uniform vec4 uCam,uStir,uLamp[${COUNT}];
uniform int uSteps;
const ivec2 NS=ivec2(${NW},${ND}),FS=ivec2(${FW},${FD});
vec3 fog(float y){return c_deep+c_haze*(.4*exp(-max(y,0.)*.03)+.46);}
vec3 lay(vec3 c,vec3 ink,float a){return uDay>.5?mix(c,ink,clamp(a,0.,1.)):c+ink*a;}
float trace(vec3 o,vec3 d,out vec3 n,out vec4 cell,out float lamp){
  vec2 dir=vec2(abs(d.x)<1e-4?1e-4:d.x,1.),inv=1./dir,ahead=vec2(dir.x>0.?1.:0.,1.);
  float tw=d.y<0.?-o.y/d.y:1e9,t=NEAR0,S=1.,back=NEAR0,edge=t,h=1e9,last=0.;
  vec4 m=vec4(0.);vec2 c=vec2(0.);
  for(int i=0;i<uSteps;i++){
    if(t>=NEAR1&&S<2.){S=BLOCK;back=NEAR1;}
    if(t>=tw)break;
    c=floor((o.xz+dir*(t+2e-3)-vec2(0.,back))/S);
    ivec2 k=ivec2(c)+ivec2(S<2.?${NW / 2}:${FW / 2},0);
    if(k.y>=(S<2.?NS.y+1:FS.y))break;
    m=S<2.?texelFetch(uNear,clamp(k,ivec2(0),NS-1),0):texelFetch(uFarM,clamp(k,ivec2(0),FS-1),0);
    vec2 tt=((c+ahead)*S+vec2(0.,back)-o.xz)*inv;
    float t1=min(tt.x,tt.y),y0=o.y+d.y*t,y1=o.y+d.y*t1;
    float lo=m.x*255.*S-.02,hi=m.y*255.*S;
    float g=y0<lo?t:y1<lo?(lo-o.y)/d.y:1e9;
    float l=y0>hi?t:y1>hi?(hi-o.y)/d.y:1e9;
    h=min(g,l);edge=t;
    if(h<1e8)break;
    last=tt.x<tt.y?1.:0.;
    t=t1+1e-4;
  }
  cell=vec4(c,S,0.);lamp=m.z*8.;
  if(h<1e8&&h<=tw){
    n=h>edge?vec3(0.,d.y<0.?1.:-1.,0.):last>.5?vec3(-sign(dir.x),0.,0.):vec3(0.,0.,-1.);
    return h;
  }
  n=vec3(0.,1.,0.);cell.w=tw<1e8?3.:4.;lamp=0.;
  return min(tw,340.);
}
vec3 scene(vec2 p,ivec2 id,float room){
  vec3 d=vec3((p.x-uFrame.y)/uFrame.x,(uCam.w-p.y)/uFrame.x,1.),o=vec3(uCam.x,uCam.y,0.),n;
  vec4 cell;float lamp;
  float T=trace(o,d,n,cell,lamp);
  vec3 q=o+d*T,c;
  if(cell.w==4.)c=fog(q.y);
  else{
    float B=3.,up=max(n.y,0.),down=max(-n.y,0.);
    vec2 face=n.y!=0.?q.xz:n.x!=0.?q.zy:q.xy;
    vec3 b=floor((q-n*.05)/B);
    float r=hash3(b);
    vec2 f=fract(face/B),e=min(f,1.-f);
    float w=T/uFrame.x*2.8/B,line=mix(mix(.55,1.,smoothstep(0.,max(.12,w*1.1),min(e.x,e.y))),1.,smoothstep(.22,.5,w));
    float layer=n.y==0.?.8+.2*step(.5,fract(b.y*.5)):1.;
    vec3 a=mix(c_rock,c_side,.5*r+.4*noise(q.xz*.03+q.y*.03))*(.72+.4*r)*layer;
    float moss=noise(q.xz*.022+11.)+.16*noise(q.xz*.09+4.);
    float k=up+down>.5?smoothstep(.5,.56,moss):smoothstep(.6,.66,moss+.1*r);
    vec2 g=q.xz*.07+(n.y==0.?q.y*.07:0.);
    float vein=pow(1.-abs(2.*noise(g*2.2+noise(g)*1.7)-1.),3.5);
    float h=hash(floor(face/1.5)+b.y*7.),fleck=step(.965,h),tw=.55+.45*sin(uTime*(.5+2.*h)+h*90.);
    float ring=length(q.xz-uStir.xy)-uStir.z;
    float pulse=.3+.2*sin(uTime*.6-length(q.xz)*.045)+uStir.w*exp(-ring*ring*.012);
    vec3 L=c_amb*(mix(1.8,2.4,uDay)+2.6*up+1.8*max(-n.z,0.)+.8*abs(n.x)+1.*down);
    L+=c_glow*(.34+1.3*smoothstep(.4,.6,moss))*(1.-.4*up)*(.7+pulse);
    for(int i=0;i<${COUNT};i++){
      vec3 to=uLamp[i].xyz-vec3(0.,0.,2.)-q;
      float far=dot(to,to);
      L+=c_lamp*uLamp[i].w*(.3+.7*max(dot(n,to)*inversesqrt(far),0.))*70./(16.+far);
    }
    L*=mix(1.,.42,uDay);
    c=a*L*line;
    c=mix(c,c_sculk*(.6+.6*r)*L*line,k);
    c=lay(c,c_glow,k*vein*(.5+1.2*pulse));
    c=lay(c,c_fleck,k*fleck*tw*(.6+pulse));
    if(k*fleck>.5)spark=.3+.6*tw;
    if(lamp>.5&&n.z<-.5){
      vec4 P=uLamp[int(lamp+.5)-1];
      vec2 u=abs(q.xy-P.xy)/2.5;
      float rim=max(u.x,u.y),bar=min(u.x,u.y);
      if(rim<1.)c=mix(c_brick*(rim>.76?.5:bar<.12?.7:1.)*.8*L,c_lamp*(rim>.76?.55:bar<.12?1.:2.3)*(1.+.07*sin(uTime*1.7+P.x)),P.w);
    }
    c=mix(c,fog(q.y),1.-exp(-max(T-40.,0.)*.011));
  }
  for(int i=0;i<${COUNT};i++){
    vec4 P=uLamp[i];
    if(T<P.z-1.)continue;
    vec2 u=(o.xy+d.xy*P.z-P.xy)/2.5;
    c=lay(c,c_lamp,P.w*.3*exp(-dot(u,u)*.4));
  }
  return c;
}
`
  createWorld.scenes.deep = {
    lit: COUNT,
    fade: [56, 0, 56, 0],
    colors: ['deep', 'haze', 'rock', 'side', 'amb', 'sculk', 'glow', 'fleck', 'lamp', 'brick'],
    night: {
      none: 'paper 0a0d10 flake 8ff4e6 deep 050b0e haze 22747c rock 40525e side 5a7682 amb 365460 sculk 0a2832 glow 1ccac2 fleck c0fff4 lamp ff7a2a brick 4c2c24 | exposure 1.4 flakes 0 petals 0 embers .35',
      nord: 'paper 0b0e13 flake dff0ff deep 05080f haze 2a5c9c rock 3c4a62 side 566c8c amb 2c3e5c sculk 0a1c38 glow 3aa0e8 fleck e0f4ff lamp ffd58a brick 40465a | exposure 1.4 flakes 0 petals 0 embers .3',
      dracula: 'paper 0e0b14 flake e0b0ff deep 08050f haze 5a2c9c rock 443a62 side 64508c amb 3c3058 sculk 1c0c3a glow a05cf0 fleck f4dcff lamp ffb86c brick 56387a | exposure 1.4 flakes 0 petals 0 embers .35',
      'gruvbox-dark': 'paper 100d09 flake d8e8a0 deep 0a0804 haze 5a6a2a rock 54482e side 7c6a3c amb 4a4028 sculk 20260c glow a8b826 fleck f2f8b4 lamp ff8a2a brick 6e3a22 | exposure 1.4 flakes 0 petals 0 embers .35',
      'catppuccin-mocha': 'paper 0e0d14 flake c0f0e8 deep 09080f haze 3c6c84 rock 4a4662 side 6c6088 amb 403c5a sculk 14243a glow 74c8d8 fleck e4fbff lamp fab387 brick 5e4058 | exposure 1.4 flakes 0 petals 0 embers .3',
      'cherry-grove': 'paper 110b0f flake ffc4dc deep 0b0509 haze 843a6a rock 583a4a side 864c62 amb 4c3044 sculk 300c26 glow e45c9c fleck ffe4f0 lamp ffc09a brick 74304e | exposure 1.4 flakes 0 petals .8 embers .2'
    },
    day: {
      none: 'paper eef5f4 flake 1a8a84 deep e2f0ee haze b4e0dc rock 8ea4aa side a8bcc0 amb b8ccd0 sculk 2c6470 glow 20b8b0 fleck 0a6e6a lamp ff8a4a brick b88a78 | exposure 1.5 flakes 0 petals 0 embers .3',
      nord: 'paper edf2f8 flake 3a78c0 deep dce8f4 haze b4d4f4 rock 94a8c4 side acc0d8 amb b0c4dc sculk 3a5c8c glow 3c90e0 fleck 1c5ca8 lamp f0a860 brick 9c98a8 | exposure 1.5 flakes 0 petals 0 embers .25',
      dracula: 'paper f4eefa flake 8a40c8 deep eadcf8 haze d8b8f8 rock ac98cc side c2aee0 amb c4b2e0 sculk 5c3c9c glow a050e8 fleck 6c28b8 lamp ffa85c brick a888b8 | exposure 1.5 flakes 0 petals 0 embers .3',
      'gruvbox-dark': 'paper f8f0da flake 6c7a14 deep f2e6c0 haze dcd890 rock c0a878 side d4bc88 amb d0bc90 sculk 6a6c24 glow 98a418 fleck 5c6808 lamp f08828 brick b88458 | exposure 1.5 flakes 0 petals 0 embers .3',
      'catppuccin-mocha': 'paper f3f0f8 flake 3888a0 deep e6e4f2 haze bcdcec rock aca4c4 side c2b8d6 amb c8bedc sculk 3c5c84 glow 48a8c0 fleck 1c6c88 lamp f09868 brick a88ca8 | exposure 1.5 flakes 0 petals 0 embers .25',
      'cherry-grove': 'paper fbeef2 flake d0508c deep f8dee8 haze f4bcd4 rock cca0b0 side e0b4c2 amb dcbccc sculk 8c3868 glow e05090 fleck a82468 lamp f8a070 brick bc8898 | exposure 1.5 flakes 0 petals .8 embers .15'
    },
    frag: FRAG,
    prepare(s, kit) {
      s.bake = kit.compile(kit.gl, kit.VERT, kit.LIB + BAKE)
      s.maps = null
      return [s.bake]
    },
    before(s, env) {
      const { gl, kit } = env
      const tall = s.bottom - s.top, wide = env.width
      const around = Math.min(env.free.left, env.free.right) >= 90
      const strip = Math.max(env.free.strip, 60)
      s.focal = Math.max(wide * 0.4, around ? 480 : strip * 0.7)
      s.middle = wide / 2
      s.horizon = around ? tall / 2 : tall - strip / 2
      const reach = (around ? tall : strip) / 2 / s.focal
      const spots = around
        ? [[0.24, 60, -0.85], [0.22, 52, 0.8], [0.56, 78, 0.75], [0.54, 70, -0.75], [0.84, 98, -0.2], [0.84, 92, 0.25]].map(([at, z, high], i) => [i % 2 ? wide - env.free.right * at : env.free.left * at, z, high])
        : [[0.1, 64, -0.7], [0.91, 80, 0.7], [0.26, 92, 0.7], [0.76, 58, -0.7], [0.42, 52, -0.7], [0.6, 100, 0.7]].map(([at, z, high]) => [wide * at, z, high])
      s.lamps = spots.map(([x, z, high]) => [Math.round((x - s.middle) / s.focal * z) + 0.5, Math.round(EYE + high * Math.max(4, Math.min(24, reach * z - 5))), z, high < 0 ? 1 : -1])
      s.level ||= s.lamps.map(() => 1)
      const key = [s.focal, s.middle, around, ...s.lamps].join()
      if (s.maps && s.key === key) return
      s.key = key
      if (!s.maps) s.maps = [kit.target(gl.RGBA8, NW, ND, gl.RGBA, gl.UNSIGNED_BYTE), kit.target(gl.RGBA8, FW, FD, gl.RGBA, gl.UNSIGNED_BYTE)]
      gl.useProgram(s.bake.p)
      gl.uniform4f(s.bake.at('uFrame'), s.focal, s.middle, 1.32, 0)
      gl.uniform4fv(s.bake.at('uLamp'), s.lamps.flat())
      gl.uniform1f(s.bake.at('uFar'), 0)
      kit.paint(s.bake, s.maps[0].f, NW, ND)
      gl.uniform1f(s.bake.at('uFar'), 1)
      kit.paint(s.bake, s.maps[1].f, FW, FD)
    },
    uniforms(p, s, { gl, kit, clock, pointer }) {
      const dt = Math.min(0.1, Math.max(0, clock - (s.clock ?? clock)))
      s.clock = clock
      const lit = createWorld.scenes.deep.lit
      const stir = (x, z) => { s.stir = [x, z, clock] }
      if (lit !== (s.lit ?? lit)) stir(...[0, 2].map((k) => s.lamps[Math.min(COUNT - 1, Math.min(lit, s.lit))][k]))
      s.lit = lit
      s.level = s.level.map((v, i) => v + ((i < lit ? 1 : 0) - v) * Math.min(1, dt * 9))
      const moved = pointer.on ? Math.hypot(pointer.x - (s.seenX ?? pointer.x), pointer.y - (s.seenY ?? pointer.y)) : 0
      if (s.seenX === undefined || moved > 60) { s.seenX = pointer.x; s.seenY = pointer.y }
      const age = clock - (s.stir?.[2] ?? -99)
      if (moved > 60 && age > 1.4 && pointer.y > s.top && pointer.y < s.bottom) stir((pointer.x - s.left - s.middle) / s.focal * 70, 70)
      else if (age > 9) stir(60 * Math.sin(clock), 70)
      const wave = clock - s.stir[2]
      gl.uniform4f(p.at('uFrame'), s.focal, s.middle, 1.32, 0)
      gl.uniform4f(p.at('uCam'), 2 * Math.sin(clock * 0.04), EYE, 0, s.horizon)
      gl.uniform4f(p.at('uStir'), s.stir[0], s.stir[1], wave * 38, 1.1 * Math.exp(-wave * 0.55))
      gl.uniform4fv(p.at('uLamp'), s.lamps.flatMap((l, i) => [l[0], l[1], l[2], s.level[i]]))
      gl.uniform1i(p.at('uSteps'), 260)
      s.maps.forEach((t, i) => { kit.bind(i + 1, t.t); gl.uniform1i(p.at(['uNear', 'uFarM'][i]), i + 1) })
    }
  }
}

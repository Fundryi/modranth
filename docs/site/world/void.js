{
  const NIGHT = {
    none: 'paper 0a0912 flake dba8ff void 0c0618 neb 5b2aa6 nebB b04fd0 stone f2e4a0 under 70589a pillar 3c2664 vein b45cff gem ffe4ff beam c07cff plant 7f45c8 bulb ff9ff2 amb 6e54a8 fog 3c2070 cap fff6d8 | exposure 1.35 embers .5',
    nord: 'paper 0a0d14 flake d8f0ff void 070d1a neb 2c4f98 nebB 6a8fdc stone b9c6da under 7486a4 pillar 22304c vein 6cb0f4 gem e6f4ff beam 8cb8fa plant 5474b8 bulb a8e4ff amb 4a6a9c fog 27446e cap f6faff | exposure 1.3 embers .3 cover .92 flakes .35',
    dracula: 'paper 0c0a14 flake ff9bdc void 100820 neb 5a2fb0 nebB e04fa8 stone e6cfe2 under 9478a8 pillar 33244e vein ff62c0 gem ffd2f0 beam ff86d2 plant 8a5ce6 bulb ff86d0 amb 6e4cb4 fog 44246e cap fff0fa | exposure 1.35 embers .5',
    'gruvbox-dark': 'paper 100c0a flake ffc060 void 140b06 neb 7a3a12 nebB c8781c stone ecd49a under 9a7852 pillar 3a2618 vein ff9a2c gem ffe9b0 beam ffb84c plant a8501e bulb ffc048 amb 8a5a34 fog 5a3014 cap fbf1c7 | exposure 1.2 embers .5',
    'catppuccin-mocha': 'paper 0d0b14 flake ffc8a8 void 100c1e neb 6a3f86 nebB d07a94 stone f0d6bc under a08494 pillar 362a48 vein fa9f78 gem ffe6d4 beam ffb896 plant 8a62b0 bulb ffb8a0 amb 6e5490 fog 4c2f5e cap ffeee4 | exposure 1.25 embers .45',
    'cherry-grove': 'paper 100a10 flake ffb4d4 void 160818 neb 8a2f66 nebB e86a9c stone f4dcc8 under a87c88 pillar 42203a vein ff6ea8 gem ffe0ee beam ff9cc6 plant b04a80 bulb ffb0d2 amb 8a4a78 fog 602a50 cap fff2f4 | exposure 1.2 embers .2 petals .8'
  }
  const DAY = {
    none: 'paper f3eefc flake 8a4fd0 void e6daff neb b08cff nebB ff9cf0 stone ffe4b4 under d8bce0 pillar 7450b8 vein c040f0 gem ffffff beam b060f0 plant 8a48d0 bulb e050c8 amb d2c0ee fog e4d6fa cap ffffff | exposure 1.85 embers .35',
    nord: 'paper edf3fa flake 4c86c0 void c6daf0 neb 98bce4 nebB c4e4f4 stone eef4fc under b4c4e0 pillar 50688e vein 38a0e0 gem ffffff beam 58a8e0 plant 5478b8 bulb 50b0e8 amb c4d6f0 fog ccdef0 cap ffffff | exposure 1.85 embers .2 cover .92 flakes .35',
    dracula: 'paper f6edfa flake d048a8 void e0c8f6 neb c09af0 nebB ffb0e0 stone ffe0f0 under d8b4e4 pillar 6c4a9c vein f040b0 gem ffffff beam e858b8 plant 8a50d8 bulb f048a8 amb d6bcf0 fog e4ccf6 cap ffffff | exposure 1.85 embers .35',
    'gruvbox-dark': 'paper faf3e2 flake b8641c void f4dcaa neb ecb868 nebB f8d890 stone ffdc9c under e0bc8c pillar 86583a vein e07818 gem ffffff beam e08c28 plant b05a20 bulb e88a18 amb ecd0a4 fog f6e2b8 cap fffaec | exposure 1.85 embers .35',
    'catppuccin-mocha': 'paper f8eef4 flake d0785c void e4cce8 neb c8a4e0 nebB fcc4b8 stone ffe4c8 under dcbccc pillar 745a90 vein ec7850 gem ffffff beam ec8c68 plant 8a60b4 bulb ec7c60 amb dcc6ea fog ead4ea cap ffffff | exposure 1.85 embers .3',
    'cherry-grove': 'paper fcf0f4 flake e0629c void fad0e0 neb f2a0c4 nebB ffc8d8 stone ffeccc under e6bcc8 pillar 90507a vein ec4088 gem ffffff beam ec5c9c plant bc4c84 bulb f05c98 amb f0c6d8 fog fcdae6 cap ffffff | exposure 1.85 embers .15 petals .8'
  }
  const MAPS = [
    { rx: 23, rz: 15, deep: 14, seed: 3, gem: 0.95, pillars: [[-8, 3, 2.8, 17], [3, 5, 3.6, 27], [12, 1, 2.4, 10]], plants: [[-17, -4, 12, 0], [18, -4, 9, 2]] },
    { rx: 15, rz: 11, deep: 17, seed: 11, gem: 1.1, pillars: [[3, 2, 2.6, 14], [-7, 4, 1.8, 7]], plants: [[-10, -3, 12, 1]] },
    { rx: 11, rz: 9, deep: 14, seed: 23, gem: 1.1, pillars: [[0, 1, 2.4, 19]], plants: [[6, -3, 9, 0]] },
    { rx: 17, rz: 10, deep: 15, seed: 37, flat: 0.3, gem: 1.8, pillars: [[-3, 1, 2.4, 6]], plants: [[9, 0, 10, 2]] },
    { rx: 5, rz: 5, deep: 24, seed: 52, gem: 1.1, pillars: [[0, 0, 2.9, 24]], plants: [] }
  ]
  const N = 64, COUNT = 11, GEMS = 16, PLANTS = 15
  const FRAG = `
uniform sampler2D uLand,uGrow;
uniform vec4 uCam,uIsle[${COUNT}],uGem[${GEMS}],uPlant[${PLANTS}],uBox[${MAPS.length}];
uniform int uKind[${COUNT}];
vec3 lay(vec3 c,vec3 ink,float a){return uDay>.5?mix(c,ink,clamp(a,0.,1.)):c+ink*a;}
vec3 deep(vec3 d,ivec2 id){
  vec2 q=d.xy*vec2(1.,1.25);
  float a=noise(q*2.6+vec2(uTime*.010,3.)),b=noise(q*6.+a*2.4-vec2(0.,uTime*.016)),e=noise(q*15.+b*2.);
  float band=exp(-pow((q.y-.26-q.x*.42+.34*(a-.5))*3.1,2.));
  vec2 k=(d.xy-uCam.w*vec2(1.,.1))*vec2(1.1,1.5);
  float core=exp(-dot(k,k)*5.5);
  float turn=atan(k.y,k.x),away=length(k),arm=.5+.5*sin(turn*2.+log(away+.05)*4.6-uTime*.03+a*2.6);
  float v=(band*.4+exp(-away*2.1)*(.45+1.7*arm*arm)+.9*exp(-away*away*60.))*smoothstep(.16,.86,b*.6+e*.24+a*.3);
  vec3 c=c_void*(1.-.3*uDay)+c_fog*core*mix(.34,.1,uDay);
  c=uDay>.5?mix(c,mix(c_neb,c_nebB,a),min(v*.85,.8)):c+mix(c_neb,c_nebB,smoothstep(.35,.8,a)*.8)*v*.46;
  vec2 cell=floor(vec2(id)/vec2(2.,3.));
  float h=hash(cell+11.);
  if(h>.986&&uDay<.5){
    float r=pow((h-.986)/.014,5.),tw=.72+.28*sin(uTime*(.25+hash(cell+3.)*.5)+h*900.);
    c+=c_gem*(.07+.9*r)*tw;
    spark=.2+.8*r;
  }
  return c;
}
float march(vec3 o,vec3 d,out vec3 n,out vec3 at,out vec4 col,out int which){
  float T=1e9;which=-1;
  vec2 ahead=vec2(d.x>0.?1.:0.,1.);
  for(int i=0;i<${COUNT};i++){
    vec4 I=uIsle[i];int m=uKind[i];vec4 B=uBox[m];
    vec3 q=(o-I.xyz)/I.w,v=d/I.w,inv=1./v;
    vec3 a=(vec3(-B.x,B.z,-B.y)-q)*inv,b=(vec3(B.x,B.w,B.y)-q)*inv,u=min(a,b),w=max(a,b);
    if(I.w<=0.)continue;
    float t=max(u.x,max(u.y,u.z)),end=min(min(w.x,w.y),min(w.z,T)),side=u.x>u.z?1.:0.;
    if(t>=end||end<0.)continue;
    for(int s=0;s<96;s++){
      if(t>=end)break;
      vec2 cell=floor(q.xz+v.xz*(t+2e-4*I.z));
      vec2 tt=(cell+ahead-q.xz)*inv.xz;
      float t1=min(tt.x,tt.y),y0=q.y+v.y*t,y1=q.y+v.y*t1;
      vec4 L=texelFetch(uLand,clamp(ivec2(cell)+32,ivec2(0),ivec2(63))+ivec2(m*64,0),0)*255.;
      float hi=L.x-64.,lo=L.y-64.,h=1e9;
      if(hi>lo){
        if(y0<=hi&&y0>=lo){h=t;n=side>.5?vec3(-sign(d.x),0.,0.):vec3(0.,0.,-1.);}
        else if(y0>hi&&y1<hi){h=(hi-q.y)*inv.y;n=vec3(0.,1.,0.);}
        else if(y0<lo&&y1>lo){h=(lo-q.y)*inv.y;n=vec3(0.,-1.,0.);}
      }
      if(h<end){T=h;at=q+v*h;col=vec4(cell,hi,L.z);which=i;break;}
      side=tt.x<tt.y?1.:0.;
      t=t1;
    }
  }
  return T;
}
vec3 rock(vec3 at,vec3 n,vec4 col,int i,float T){
  int m=uKind[i];
  float s=uIsle[i].w,kind=floor(col.w/64.+.01),floorY=mod(col.w,64.)-8.,w=T/(uCam.y*s)*3.;
  vec4 L=texelFetch(uLand,clamp(ivec2(col.xy)+32,ivec2(0),ivec2(63))+ivec2(m*64,64),0);
  vec3 b=floor(at-n*.02);
  float r=hash3(b+float(m)*31.);
  vec2 f=n.y!=0.?fract(at.xz):fract(n.x!=0.?at.zy:at.xy);
  vec2 e=min(f,1.-f);
  float edge=mix(mix(.58,1.,smoothstep(0.,max(.12,w),min(e.x,e.y))),1.,smoothstep(.25,.6,w));
  float dep=col.z-at.y;
  vec3 a,glow=vec3(0.);float dark=0.;
  float ao=n.y>.5?L.g:mix(.5,1.,clamp((at.y-floorY)*.35,0.,1.)),sh=n.y>.5?L.r:1.;
  if(kind>1.5&&at.y>floorY){
    float strip=hash(col.xy+float(i)*13.);
    a=c_pillar*(.75+.5*strip)*(.85+.3*r);
    if(n.y>.5)a=mix(a,c_cap,smoothstep(.1,.8,cover));
    float run=step(.80,strip)*step(abs(n.y),.5)*smoothstep(.5,.2,abs(f.x-.5));
    glow=c_vein*run*(.10+1.5*pow(noise(vec2(strip*91.,at.y*.21-uTime*.16)),2.5))*exp(-dep*.03);
    glow+=mix(c_beam,c_gem,.2)*(n.x<-.5?.36:n.y>.5?.16:.012)*mix(1.,.3,uDay)*exp(-dep*.05);
    dark=1.;
    ao=1.;
  }else{
    float down=smoothstep(1.,11.,dep);
    vec3 top=mix(c_stone,c_under,.75*smoothstep(.45,.8,noise(at.xz*.23+float(m)*9.)))*(.55+.60*r)*(.84+.32*hash(floor(at.xz*2.)+b.y*5.));
    top=mix(top,c_cap,smoothstep(.05,.7,cover*1.25-.4*r));
    vec3 wall=mix(c_stone*.92,c_under,smoothstep(.6,3.6,dep+2.*r))*(.55+.6*r);
    if(dep<1.)wall=mix(wall,c_cap,.8*smoothstep(.2,.9,cover));
    wall=mix(wall,c_pillar*1.5,down*.7);
    a=n.y>.5?top:wall;
    ao*=n.y<0.?.5:mix(1.,.85,down*step(n.y,.5));
  }
  vec3 light=c_amb*ao*(.55+.30*n.y+.16*n.x)+c_cap*max(dot(n,vec3(-.52,.62,-.58)),0.)*sh*.85;
  light+=.34*uDay*(1.-dark);
  vec3 warm=mix(c_beam,mix(c_gem,c_cap,.5),n.y>.5?.8:.35);
  vec3 P=uIsle[i].xyz+at*s;
  for(int g=0;g<${GEMS};g++){
    vec3 v=uGem[g].xyz-P;float q=dot(v,v),z=uGem[g].w;
    light+=warm*(1.-.72*dark)*(.22+.78*max(dot(n,v)/sqrt(q),0.))*ao*mix(.35,1.,sh)*z*z*30./(4.7*z*z+q);
  }
  return a*light*edge+glow;
}
vec3 haze(vec3 c,float z){return mix(c,c_fog*mix(.62,1.05,uDay),clamp(1.-exp(-max(z-58.,0.)*.0052),0.,.86));}
vec3 scene(vec2 p,ivec2 id,float room){
  vec3 d=vec3((p.x-uCam.z)/uCam.y,(uCam.x-p.y)/uCam.y,1.),o=vec3(0.);
  if(abs(d.x)<1e-4)d.x=1e-4;
  if(abs(d.y)<1e-4)d.y=1e-4;
  vec3 n,at;vec4 col;int which;
  float T=march(o,d,n,at,col,which);
  vec3 c=which<0?deep(d,id):haze(rock(at,n,col,which,T),T);
  for(int i=${PLANTS - 1};i>=0;i--){
    vec4 G=uPlant[i];
    if(G.z>T||G.w<=0.)continue;
    vec2 q=(d.xy*G.z-G.xy)/G.w;
    if(q.y<0.||q.y>=1.)continue;
    q.x+=(.055*sin(uTime*.42+float(i)*1.9)+.025*sin(uTime*.9+float(i)+q.y*4.))*q.y*q.y;
    if(abs(q.x)>=.5)continue;
    vec4 s=texelFetch(uGrow,ivec2((q.x+.5+float(i%3))*96.,q.y*96.),0);
    if(s.r<.4)continue;
    vec3 a=c_plant*(.35+1.3*s.g)*(.45+.75*q.y);
    a=mix(a,c_cap,.7*cover*step(.72,s.g));
    a=mix(a,c_bulb*(.62+.16*sin(uTime*.6+float(i)+q.x*9.)),s.b);
    c=haze(a,G.z);spark=0.;T=min(T,G.z);
  }
  float over=which<0?1.:.42;
  for(int i=0;i<${GEMS};i++){
    vec4 G=uGem[i];
    if(G.w<=0.)continue;
    vec2 q=(d.xy*G.z-G.xy)/G.w;
    float far=exp(-max(G.z-70.,0.)*.0042),front=step(G.z,T),breath=.86+.14*sin(uTime*.55+float(i)*2.1),r=dot(q,q);
    float beam=q.y>0.?exp(-q.x*q.x*24.)*exp(-q.y*.085)*(.62+.38*noise(vec2(q.y*.5-uTime*.5,float(i)*9.))):0.;
    c=lay(c,c_beam,((beam*.75+.55*exp(-r*.5)*breath)*mix(.12,1.,front)+.16*breath*exp(-sqrt(r)*.42))*far*over);
    float k=abs(q.x)/.46+(q.y>0.?q.y/1.35:-q.y/.95);
    if(k<1.&&front>.5){
      float cut=q.x-.16*sin(uTime*.22+float(i));
      vec3 g=mix(c_vein*1.1,c_gem*2.1,cut<0.?1.:.32+.2*step(q.y,0.));
      c=mix(g*breath,haze(g,G.z),.5);spark=0.;
    }
  }
  float up=smoothstep(0.,240.,p.y);
  return uDay>.5?mix(c_paper*1.1,c,.4+.6*up):c*mix(.4,1.,up);
}
`
  const chance = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 }
  const smooth = (x) => (x = Math.min(1, x)) * x * (3 - 2 * x)
  const wave = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j)
    return (chance(i, j) * (1 - u) + chance(i + 1, j) * u) * (1 - v) + (chance(i, j + 1) * (1 - u) + chance(i + 1, j + 1) * u) * v
  }
  const carve = (m, k, out) => {
    const hi = new Int16Array(N * N).fill(-60), lo = new Int16Array(N * N).fill(60), kind = new Uint8Array(N * N), base = new Int16Array(N * N)
    const s = m.seed * 17
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i - 31.5, z = j - 31.5, c = j * N + i
      const e = 1 - Math.hypot(x / m.rx, z / m.rz) - 0.5 * (wave(i * 0.15 + s, j * 0.15) - 0.5) - 0.2 * (wave(i * 0.5 + s, j * 0.5) - 0.5)
      if (e < 0.02 || i < 2 || j < 2 || i > 61 || j > 61) continue
      hi[c] = base[c] = Math.floor(0.6 + 3.2 * (m.flat || 1) * wave(i * 0.11 + s, j * 0.11 + 9) * smooth(e * 3))
      lo[c] = -1 - Math.floor(m.deep * e ** 0.75 * (0.35 + 1.05 * wave(i * 0.21 + s, j * 0.21 + 4)) + (chance(i + s, j) < 0.16 ? 4 * chance(i, j + s) * Math.min(1, e * 4) + 1 : 0))
      kind[c] = 1
    }
    m.tops = m.pillars.map(([x, z, r, h]) => {
      const foot = Math.max(0, hi[(z + 32) * N + x + 32])
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const far = Math.hypot(i - 32 - x, j - 32 - z), c = j * N + i
        if (far < r) { hi[c] = foot + h - (far > r - 1 ? Math.floor(1 + h * 0.4 * chance((i >> 1) + s, j >> 1)) : 0); base[c] = foot; kind[c] = 2; lo[c] = Math.min(lo[c], -3) }
        else if (far < r + 1.6 && kind[c] === 1 && chance(i, j + s) < 0.45) { base[c] = hi[c]; hi[c] += 1 + Math.floor(h * 0.3 * chance(i + 5, j)); kind[c] = 2 }
      }
      return [x + 0.5, foot + h + 0.5 + 0.92 * r * m.gem, z + 0.5, r * m.gem]
    })
    m.roots = m.plants.map(([x, z, h, v]) => [x + 0.5, Math.max(0, base[(z + 32) * N + x + 32]), z + 0.5, h, v])
    const top = (i, j) => i < 0 || j < 0 || i >= N || j >= N ? -60 : hi[j * N + i]
    let low = 0, high = 0
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const c = j * N + i, at = (j * N * MAPS.length + k * N + i) * 4, below = ((j + N) * N * MAPS.length + k * N + i) * 4
      if (kind[c]) { low = Math.min(low, lo[c]); high = Math.max(high, hi[c]) }
      let near = 0, open = 1
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near += Math.min(3, Math.max(0, top(i + a, j + b) - hi[c]))
      for (let t = 1; t < 34 && kind[c]; t++) if (top(Math.round(i - 0.6 * t), Math.round(j - 0.66 * t)) > hi[c] + 0.71 * t) { open = Math.min(1, 0.12 + t * 0.022); break }
      out.set([hi[c] + 64, lo[c] + 64, kind[c] * 64 + base[c] + 8, 255], at)
      out.set([open * 255, 255 * Math.max(0.35, 1 - near / 11), 0, 255], below)
    }
    m.box = [Math.min(31, m.rx + 5), Math.min(31, m.rz + 5), low, high + 0.01]
  }
  const grow = () => {
    const g = Object.assign(document.createElement('canvas'), { width: 288, height: 96 }).getContext('2d', { willReadFrequently: true })
    g.lineCap = 'round'
    const bulb = (x, y, r) => { g.fillStyle = '#ffb0ff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
    const branch = (x, y, a, long, wide, left, seed, bend) => {
      let px = x, py = y
      for (let i = 0; i < 6; i++) {
        a += bend
        const nx = px + Math.cos(a) * long / 6, ny = py + Math.sin(a) * long / 6
        for (const [o, tone] of [[0, 0.16], [-0.24, 0.8]]) {
          g.strokeStyle = `rgb(255 ${255 * tone} 0)`
          g.lineWidth = wide * (o ? 0.42 : 1)
          g.beginPath(); g.moveTo(px + o * wide, py); g.lineTo(nx + o * wide, ny); g.stroke()
        }
        px = nx; py = ny
      }
      if (!left) return bulb(px, py, 2.2 + 1.2 * chance(seed, 4))
      const spread = 0.5 + 0.35 * chance(seed, 1)
      branch(px, py, a - spread, long * 0.7, wide * 0.68, left - 1, seed * 2 + 1, 0.10)
      branch(px, py, a + spread, long * 0.7, wide * 0.68, left - 1, seed * 2 + 2, -0.12)
    }
    branch(48, 0, 1.5, 36, 6, 3, 3, 0.03)
    branch(48, 20, 0.5, 20, 3.5, 1, 9, 0.16)
    branch(144, 0, 1.8, 42, 6, 2, 8, -0.05)
    branch(143, 12, 0.6, 24, 4, 1, 21, 0.14)
    branch(142, 24, 2.7, 20, 3.5, 1, 27, -0.14)
    branch(238, 0, 1.95, 34, 5, 2, 13, -0.06)
    branch(244, 0, 1.05, 27, 4.5, 2, 31, 0.08)
    return g.getImageData(0, 0, 288, 96).data
  }
  createWorld.scenes.void = {
    colors: ['void', 'neb', 'nebB', 'stone', 'under', 'pillar', 'vein', 'gem', 'beam', 'plant', 'bulb', 'amb', 'fog', 'cap'],
    scalars: ['cover'],
    night: NIGHT,
    day: DAY,
    frag: FRAG,
    weather: true,
    fade: [44, 0, 50, 0],
    before(s, { gl, kit }) {
      if (s.stale) {
        const top = s.el.getBoundingClientRect().top
        s.panes = [...s.el.querySelectorAll('.pane')].map((e) => { const r = e.getBoundingClientRect(); return [r.top - top, r.bottom - top] })
      }
      if (s.maps) return
      const land = new Uint8Array(N * MAPS.length * N * 2 * 4)
      MAPS.forEach((m, k) => carve(m, k, land))
      s.maps = [[N * MAPS.length, N * 2, land], [288, 96, grow()]].map(([w, h, data]) => kit.texture(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data))
    },
    uniforms(p, s, { gl, kit, width, clock, free }) {
      const tall = s.bottom - s.top, one = s.panes[0], two = s.panes[1]
      const sky = one[0] * 0.6, gap = (one[1] + two[0]) / 2, low = (two[1] + tall - 40) / 2
      const L = free.left, R = free.right, wide = L > 250, u = Math.min(13, L * 0.0154)
      const focal = wide ? 1200 : 2600, eye = wide ? 330 : tall * 0.35, mid = wide ? L * 0.49 : width / 2, axis = wide ? L * -0.2 : mid
      const seen = wide ? [
        [0, mid, 505, u, 70],
        [2, L * 0.15, 285, u * 0.5, 130],
        [1, L * 0.88, 205, u * 0.27, 230],
        [4, width - Math.min(R, 260) * 0.45, 430, Math.min(9, R * 0.047), 90],
        [3, L + (width - L) * 0.2, gap - 2, 2.5, 100],
        [3, L + (width - L) * 0.62, gap - 2, 2, 170],
        [3, width * 0.3, low + 14, 3, 100],
        [3, width * 0.71, low + 6, 2.3, 150],
        [3, L + (width - L) * 0.42, sky + 8, 2.3, 160],
        ...(width > 1700 ? [[3, 93 + (width - 1920) * 0.2, two[0] + 110, 3.6, 95]] : []),
        ...(R > 350 ? [[1, width - R * 0.62, 640, 5.4, 120]] : [])
      ] : [
        [3, width * 0.66, sky + 12, 3, 90], [3, width * 0.2, sky - 8, 1.7, 120],
        [3, width * 0.32, gap + 12, 2.7, 90], [3, width * 0.8, gap - 2, 1.8, 120],
        [3, width * 0.68, low + 14, 3, 90], [3, width * 0.22, low, 1.9, 120]
      ]
      const isle = [], gem = [], plant = [], shift = 0.5 * Math.sin(clock * 0.05)
      seen.forEach(([m, x, y, unit, z], i) => {
        const k = unit * z / focal, at = [(x - axis) / focal * z - shift, (eye - y) / focal * z + 0.45 * k * Math.sin(clock * (0.23 + 0.03 * (i % 4)) + i * 1.7), z]
        isle.push(...at, k)
        for (const [a, b, c, r] of MAPS[m].tops) gem.push(at[0] + a * k, at[1] + (b + 0.25 * Math.sin(clock * 0.4 + a)) * k, at[2] + c * k, r * k)
        if (unit > 2.5) for (const [a, b, c, h, v] of MAPS[m].roots) plant.push([at[0] + a * k, at[1] + b * k, at[2] + c * k, h * k, v])
      })
      const list = (name, data, n) => gl.uniform4fv(p.at(name), Float32Array.from({ length: n * 4 }, (_, i) => data[i] || 0))
      gl.uniform4f(p.at('uCam'), eye, focal, axis, (mid - axis) / focal)
      list('uIsle', isle, COUNT)
      list('uGem', gem, GEMS)
      const rows = []
      plant.sort((a, b) => a[2] - b[2]).forEach((q) => { let i = q[4]; while (rows[i]) i += 3; if (i < PLANTS) rows[i] = q })
      list('uPlant', Array.from(rows, (q) => q ? q.slice(0, 4) : [0, 0, 1, 0]).flat(), PLANTS)
      list('uBox', MAPS.flatMap((m) => m.box), MAPS.length)
      gl.uniform1iv(p.at('uKind'), seen.map((q) => q[0]))
      ;[['uLand', 0], ['uGrow', 1]].forEach(([n, i]) => { kit.bind(i + 1, s.maps[i]); gl.uniform1i(p.at(n), i + 1) })
    }
  }
}

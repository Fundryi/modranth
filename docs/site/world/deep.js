{
  const LAMPS = [[-6, -1], [6, -1], [-4, 4], [4, 5], [-4, 8], [0, 10]]
  const FRAG = `
uniform vec4 uGate,uStir,uLamp[${LAMPS.length}];
vec3 lay(vec3 c,vec3 ink,float a){return uDay>.5?mix(c,ink,clamp(a,0.,1.)):c+ink*a;}
vec3 stone(float k){return uDay>.5?mix(c_rock,c_deep,clamp(k*1.25,0.,.8)):c_rock*k;}
float seam(vec2 f){vec2 e=min(f,1.-f);return .5+.5*smoothstep(0.,.1,min(e.x,e.y));}
vec3 scene(vec2 p,ivec2 id,float room){
  vec2 g=vec2(p.x-uGate.x,uGate.y-p.y)/uGate.z+vec2(.5,0.),b=floor(g),f=g-b,m=g-vec2(.5,5.);
  float power=uGate.w*(.93+.07*sin(uTime*.6)),r=hash(b+40.),ax=abs(b.x),line=seam(f),halo=exp(-dot(m,m)*.013);
  vec3 c=lay(c_deep,c_haze,(.07+.34*power)*halo+.02);
  vec2 a=g/.62,ab=floor(a);
  float far=hash(vec2(floor(ab.x/3.),3.)),top=far>.4?3.+15.*fract(far*7.)-floor(2.2*hash(vec2(ab.x,5.))):0.;
  if(g.y>=0.&&ab.y<top)c=mix(c,c_far,.4+.12*hash(ab+9.));
  float tall=ax>5.&&hash(vec2(b.x,11.))>.42?4.+floor(8.*hash(vec2(b.x,12.))):0.;
  if(b.y>=0.&&b.y<tall)c=stone(mix(.2+.12*r,.14+.1*r,uDay))*line;
  vec2 hang=floor(g/vec2(2.,1.));
  float drop=floor(6.*hash(vec2(hang.x,21.))*step(.45,hash(vec2(hang.x,22.))))*(abs(fract(g.x/2.)-.5)<.25?1.:.55);
  if(g.y>13.5+3.5*exp(-g.x*g.x*.012)-drop)c=stone(mix(.13+.1*r,.08+.06*r,uDay))*line;
  bool inside=ax<=2.&&b.y>=0.&&b.y<=9.;
  if(inside){
    float beam=noise(vec2(g.x*1.4,g.y*.4-uTime*.3)),low=smoothstep(11.,0.,g.y);
    c=uDay>.5?mix(c_deep,c_glow,(.2+.75*power)*(.55+.45*beam)*(.6+.4*low)):mix(c_glow,c_fleck,.2+.5*beam*power)*(.15+2.8*power)*(.72+.28*beam)*(.7+.3*low);
    if(beam*power>.72)spark=.5;
  }
  if(ax<=4.&&b.y>=0.&&b.y<=11.&&!inside&&b.x+b.y<14.){
    float rim=ax==3.&&b.y<10.?step(.72,b.x>0.?1.-f.x:f.x):b.y==10.&&ax<3.?step(.72,1.-f.y):0.;
    c=stone(mix(.4+.22*r,.06+.06*r,uDay))*line;
    c=lay(c,mix(c_glow,c_fleck,.3),rim*(.15+1.1*power));
  }
  if(b.y<0.){
    bool tread=b.y==-1.&&ax<=5.||b.y==-2.&&ax<=6.;
    vec2 q=(floor(g*3.)+.5)/3.-vec2(.5,-.4);
    float rho=length(q*vec2(1.,1.9)),web=noise(vec2(atan(q.x,.7-q.y)*4.4+.9*noise(vec2(rho*.45,3.)),rho*.09+5.));
    float vein=smoothstep(.055,.015,abs(web-.5))*smoothstep(30.,2.,rho)*(tread?0.:1.);
    float wx=q.x/(2.6+max(-q.y,0.)*1.2),ring=rho-uStir.x,pool=power*exp(-wx*wx)*exp(q.y*.34);
    float pulse=.6+.25*sin(uTime*.9-rho*.55)+uStir.y*exp(-ring*ring*.3);
    c=stone(mix(.09,.5,uDay)+.07*r+(tread&&f.y>.6?.5*power*exp(-ax*.2):0.))*line;
    c=lay(c,c_glow,pool*(tread&&f.y<=.6?.05:.34));
    c=lay(c,mix(c_glow,c_fleck,.35),vein*pulse*2.4);
    if(vein*pulse>.8)spark=.6;
  }
  if(b==vec2(5.,0.))c=stone(mix(.34,.1,uDay))*line;
  for(int i=0;i<${LAMPS.length};i++){
    vec4 L=uLamp[i];
    vec2 d=g-L.xy-.5,u=abs(f-.5)*2.;
    c=lay(c,c_lamp,L.z*.24*exp(-dot(d,d)*1.1));
    if(b==L.xy){float rim=max(u.x,u.y),bar=min(u.x,u.y);c=mix(c_brick*(rim>.74?.45:.8),c_lamp*(rim>.74?.6:bar<.16?1.1:2.4)*(1.+.06*sin(uTime*1.7+L.x)),L.z);}
  }
  vec2 big=floor((g+vec2(0.,1.))/2.);
  float heap=-6.+2.*floor(2.7*hash(vec2(big.x,31.))*smoothstep(3.,8.,abs(g.x)));
  if(g.y<heap||uStir.z>0.&&g.x>uStir.z-1.-2.*floor(1.7*hash(vec2(big.y,33.))))c=c_shade*(.7+.6*hash(big+50.));
  return c;
}
`
  const scene = {
    lit: LAMPS.length,
    fade: [56, 0, 56, 0],
    colors: ['deep', 'haze', 'far', 'rock', 'glow', 'fleck', 'lamp', 'brick', 'shade'],
    night: {
      none: 'paper 0a0d10 flake 8ff4e6 deep 03080a haze 1c747a far 2a5a62 rock 546e7a glow 1fd0c6 fleck d4fff8 lamp ff7a2a brick 4c2c24 shade 010405 | exposure 1.4 flakes 0 petals 0 embers .3',
      nord: 'paper 0b0e13 flake dff0ff deep 04070d haze 2a5c9c far 34507c rock 5a6e8e glow 3aa0e8 fleck e0f4ff lamp ffd58a brick 40465a shade 02040a | exposure 1.4 flakes 0 petals 0 embers .25',
      dracula: 'paper 0e0b14 flake e0b0ff deep 07040d haze 5a2c9c far 4a3a7c rock 6a5a92 glow a05cf0 fleck f4dcff lamp ffb86c brick 56387a shade 040208 | exposure 1.4 flakes 0 petals 0 embers .3',
      'gruvbox-dark': 'paper 100d09 flake d8e8a0 deep 090704 haze 5a6a2a far 5c5830 rock 7c6e48 glow a8b826 fleck f2f8b4 lamp ff8a2a brick 6e3a22 shade 050402 | exposure 1.4 flakes 0 petals 0 embers .3',
      'catppuccin-mocha': 'paper 0e0d14 flake c0f0e8 deep 08070d haze 3c6c84 far 444c74 rock 6a668c glow 74c8d8 fleck e4fbff lamp fab387 brick 5e4058 shade 040409 | exposure 1.4 flakes 0 petals 0 embers .25',
      'cherry-grove': 'paper 110b0f flake ffc4dc deep 0a0508 haze 843a6a far 6a3a58 rock 86566c glow e45c9c fleck ffe4f0 lamp ffc09a brick 74304e shade 060306 | exposure 1.4 flakes 0 petals .8 embers .2'
    },
    day: {
      none: 'paper eef5f4 flake 1a8a84 deep eaf4f2 haze 7fd0c8 far 86a8ae rock 2c4a54 glow 10b0a8 fleck 06625e lamp ff7a2a brick 8a5a4c shade 1c343c | exposure 1.5 flakes 0 petals 0 embers .3',
      nord: 'paper edf2f8 flake 3a78c0 deep e6eef8 haze 8cbcec far 8ea4c4 rock 34486c glow 2c84dc fleck 164c94 lamp f0a040 brick 7c7c94 shade 22304c | exposure 1.5 flakes 0 petals 0 embers .25',
      dracula: 'paper f4eefa flake 8a40c8 deep f0e6fa haze c49cf4 far a894cc rock 46346c glow 9444e4 fleck 5c20a8 lamp ff9a48 brick 8c6ca8 shade 2e2050 | exposure 1.5 flakes 0 petals 0 embers .3',
      'gruvbox-dark': 'paper f8f0da flake 6c7a14 deep f6ecce haze c8cc6c far b4a670 rock 54482c glow 8c9c10 fleck 505c04 lamp f08020 brick a87048 shade 3a301c | exposure 1.5 flakes 0 petals 0 embers .3',
      'catppuccin-mocha': 'paper f3f0f8 flake 3888a0 deep eeeaf6 haze 98cce4 far a09cc0 rock 3e3c64 glow 3c9cb8 fleck 145c78 lamp f08c58 brick 9078a0 shade 2a2848 | exposure 1.5 flakes 0 petals 0 embers .25',
      'cherry-grove': 'paper fbeef2 flake d0508c deep faeaf0 haze f0a4c8 far c498ac rock 5c2c44 glow d8408a fleck 981c5c lamp f89060 brick a87088 shade 40202e | exposure 1.5 flakes 0 petals .8 embers .15'
    },
    frag: FRAG,
    before(s, env) {
      const tall = s.bottom - s.top, wide = s.wide
      const pane = s.stale || !s.box ? s.el.querySelector('.pane')?.getBoundingClientRect() : null
      if (s.stale || !s.box) s.box = pane ? { above: pane.top + scrollY - s.top, right: wide - (pane.right - s.left) } : { above: 0, right: 0 }
      const beside = s.box.right >= 300
      const band = !beside && s.box.above >= 120
      s.unit = beside ? Math.min(tall / 22, s.box.right / 14.4) : band ? s.box.above / 19 : tall / (tall < 300 ? 15.5 : 17.5)
      s.gate = beside ? [wide - s.box.right / 2, tall * 0.72] : band ? [wide / 2, s.box.above - s.unit * 2.4] : [wide * (tall < 300 ? 0.5 : 0.58), tall * (tall < 300 ? 0.86 : 0.8)]
      s.edge = beside ? s.box.right / 2 / s.unit + 0.5 : 0
    },
    uniforms(p, s, { gl, clock, pointer }) {
      const dt = Math.min(0.1, Math.max(0, clock - (s.clock ?? clock)))
      s.clock = clock
      const lit = scene.lit
      s.level ||= LAMPS.map(() => 1)
      s.level = s.level.map((v, i) => v + ((i < lit ? 1 : 0) - v) * Math.min(1, dt * 9))
      const age = clock - (s.pulse?.[0] ?? -99)
      const moved = pointer.on ? Math.hypot(pointer.x - (s.seenX ?? pointer.x), pointer.y - (s.seenY ?? pointer.y)) : 0
      if (s.seenX === undefined || moved > 80) { s.seenX = pointer.x; s.seenY = pointer.y }
      if (lit > (s.lit ?? lit)) s.pulse = [clock, 1.7]
      else if (age > 2 && (age > 8 || (moved > 80 && pointer.y > s.top && pointer.y < s.bottom))) s.pulse = [clock, 0.7]
      s.lit = lit
      const run = clock - (s.pulse?.[0] ?? clock - 9)
      const power = 0.2 + 0.04 * s.level.slice(0, -1).reduce((a, v) => a + v, 0) + 0.6 * s.level.at(-1)
      gl.uniform4f(p.at('uGate'), s.gate[0], s.gate[1], s.unit, power)
      gl.uniform4f(p.at('uStir'), 24 * (1 - run / 1.4), run < 1.4 ? s.pulse[1] * Math.sin(Math.PI * Math.min(1, run / 1.4)) ** 0.5 : 0, s.edge, 0)
      gl.uniform4fv(p.at('uLamp'), LAMPS.flatMap(([x, y], i) => [x, y, s.level[i], 0]))
    }
  }
  createWorld.scenes.deep = scene
  createWorld.scenes.gate = { ...scene, fade: [24, 0, 40, 120] }
}

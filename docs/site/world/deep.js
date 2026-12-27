{
  const LAMPS = [[-6, -1], [6, -1], [-4, 4], [4, 5], [-4, 8], [0, 10]]
  const FRAG = `
uniform vec4 uGate,uStir,uGlow,uLamp[${LAMPS.length}];
vec3 lay(vec3 c,vec3 ink,float a){return uDay>.5?mix(c,ink,clamp(a,0.,1.)):c+ink*a;}
vec3 stone(float k){return mix(c_rock,c_deep,clamp(k*1.25,0.,.8));}
vec3 rock(float day,float night){return uDay>.5?stone(day):c_rock*night;}
float seam(vec2 f){vec2 e=min(f,1.-f);return .5+.5*smoothstep(0.,.1,min(e.x,e.y));}
bool box(vec2 q,vec4 r){return q.x>=r.x&&q.x<r.z&&q.y>=r.y&&q.y<r.w;}
vec3 scene(vec2 p,ivec2 id,float room){
  vec2 g=vec2(p.x-uGate.x,uGate.y-p.y)/uGate.z+vec2(.5,0.),b=floor(g),f=g-b,m=g-vec2(.5,5.),q=vec2(g.x-.5,g.y);
  float w=uGlow.w,flash=w>0.?exp(-(w-1.1)*(w-1.1)*14.):0.,power=(uGlow.x+.55*uGlow.y+.7*flash)*(.95+.05*sin(uTime*.6));
  float r=hash(b+40.),ax=abs(b.x),line=seam(f),halo=exp(-dot(m,m)*.013),lamp=0.;
  for(int i=0;i<${LAMPS.length};i++){vec2 d=g-uLamp[i].xy-.5;lamp+=uLamp[i].z*exp(-dot(d,d)*.2);}
  vec3 c=lay(c_deep,c_haze,uDay>.5?(.07+.34*power)*halo+.02:(.025+.15*power)*halo+.008);
  vec2 a=g/.62,ab=floor(a);
  float far=hash(vec2(floor(ab.x/3.),3.)),top=far>.4?3.+15.*fract(far*7.)-floor(2.2*hash(vec2(ab.x,5.))):0.;
  if(g.y>=0.&&ab.y<top)c=mix(c,c_far,(.4+.12*hash(ab+9.))*(uDay>.5?1.:.2+.8*min(power+.3*lamp,1.)));
  float tall=ax>5.&&hash(vec2(b.x,11.))>.42?4.+floor(8.*hash(vec2(b.x,12.))):0.;
  if(b.y>=0.&&b.y<tall)c=rock(.14+.1*r,(.03+.3*lamp+.07*power)*(.7+.6*r))*line;
  vec2 hang=floor(g/vec2(2.,1.));
  float drop=floor(6.*hash(vec2(hang.x,21.))*step(.45,hash(vec2(hang.x,22.))))*(abs(fract(g.x/2.)-.5)<.25?1.:.55);
  if(g.y>13.5+3.5*exp(-g.x*g.x*.012)-drop)c=rock(.08+.06*r,(.025+.22*lamp+.05*power*halo)*(.7+.6*r))*line;
  bool open=abs(q.x)<2.5&&q.y>=0.&&q.y<9.;
  if(open){
    vec2 d=vec2(q.x,q.y-3.);
    float side=abs(d.x)/2.5,up=d.y>0.?d.y/6.:-d.y/3.,s=max(side,up),ground=d.y<0.&&up>=side?1.:0.,rim=min(2.5-abs(q.x),9.-q.y);
    float teal=.02+.04*power+(.07+.42*power)*exp(-rim*1.5)+ground*(.03+.16*power)*exp(-d.x*d.x/((.2+.9*s)*(.2+.9*s)));
    float solid=0.,edge=0.;
    for(int k=0;k<2;k++){
      float S=k==0?.5:.23;
      if(ground<.5&&s>=S&&s<S*1.4)solid=k==0?1.:.6;
      if(ground<.5&&s<S&&s>S*.88)edge=k==0?.5:.9;
      if(s<S)teal+=.02*power+.025*uGlow.z;
    }
    vec3 o=lay(uDay>.5?c_deep:vec3(0.),c_glow,teal);
    if(solid>0.)o=uDay>.5?mix(o,c_rock,.6*solid):c_rock*(.1+.05*power)+c_glow*(.02+.12*(1.-solid))*(.4+.6*power);
    o=lay(o,c_glow,edge*(.1+.3*power+.25*uGlow.z)+(.08+.3*uGlow.z)*exp(-s*s*30.));
    if(rim<.2)o=lay(o,mix(c_glow,c_fleck,.25),.12+.95*power);
    if(s<.1){o=lay(o,mix(c_glow,c_fleck,.35),.25+.9*uGlow.z);spark=.8*uGlow.z;}
    if(w>0.){float ring=s-min(w,1.);o=lay(o,mix(c_glow,c_fleck,.3),1.1*exp(-ring*ring*70.)*smoothstep(1.5,1.,w));}
    c=o;
  }
  if(abs(q.x)<5.5&&q.y>=0.&&q.y<12.&&!open&&b.x+b.y<13.){
    vec2 sc=vec2((q.x+5.5+mod(floor(q.y/2.),2.)*1.5)/3.,q.y/2.),sf=fract(sc);
    float tone=.7+.6*hash(floor(sc)+70.),joint=min(min(sf.x,1.-sf.x)*3.,min(sf.y,1.-sf.y)*2.)<.09?.3:1.;
    float t=max(max((abs(q.x)-2.5)/3.,(q.y-9.)/3.),0.);
    c=rock(.02+.05*tone,(.05+.3*lamp)*tone)*(uDay>.5?mix(.85,.5,1.-joint):joint);
    c=lay(c,c_glow,power*(.012+.3*exp(-t*3.4))*tone*joint);
  }
  if(q.y<0.){
    bool tread=q.y>=-1.2&&abs(q.x)<5.6-q.y*1.1,riser=q.y<-1.2&&q.y>=-2.&&abs(q.x)<6.92;
    vec2 v=(floor(g*3.)+.5)/3.-vec2(.5,-.4);
    float rho=length(v*vec2(1.,1.9)),web=noise(vec2(atan(v.x,.7-v.y)*4.4+.9*noise(vec2(rho*.45,3.)),rho*.07+5.));
    float vein=smoothstep(.038,.012,abs(web-.5))*smoothstep(44.,2.,rho)*(tread||riser?0.:1.);
    float wx=v.x/(2.6+max(-v.y,0.)*1.2),ring=rho-uStir.x,pool=power*exp(-wx*wx)*exp(v.y*.34);
    float pulse=.6+.25*sin(uTime*.9-rho*.55)+uStir.y*exp(-ring*ring*.3);
    float lie=tread?smoothstep(2.6-q.y*.9,2.3-q.y*.9,abs(q.x))*exp(q.y*1.9)*power:0.;
    c=rock(.5+.07*r,(tread?.06+.3*lamp:riser?.03+.16*lamp:.03+.12*lamp+.05*power)*(.7+.6*r))*(tread||riser?.6+.4*smoothstep(0.,.07,abs(fract(q.x/2.+floor(q.y+2.)*.5)-.5)):line);
    c=lay(c,c_glow,lie*.6);
    c=lay(c,c_glow,pool*(tread||riser?.03:uDay>.5?.34:.2));
    c=lay(c,mix(c_glow,c_fleck,.35),vein*pulse*2.4);
    if(vein*pulse>.8)spark=.6;
  }
  if(box(q,vec4(2.9,-1.,3.9,0.))||box(q,vec4(4.4,-.95,5.2,-.3))||box(q,vec4(1.3,-3.2,2.4,-2.2)))c=rock(.1,.05+.3*lamp)+c_glow*power*.1*(1.-uDay);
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
      if (lit === LAMPS.length && (s.lit ?? lit) < lit) s.wave = clock
      s.lit = lit
      const run = clock - (s.pulse?.[0] ?? clock - 9)
      const wave = s.wave === undefined ? 9 : (clock - s.wave) / 0.85
      const last = s.level.at(-1)
      gl.uniform4f(p.at('uGate'), s.gate[0], s.gate[1], s.unit, 0)
      gl.uniform4f(p.at('uGlow'), 0.1 + 0.07 * s.level.slice(0, -1).reduce((a, v) => a + v, 0), last * Math.min(1, Math.max(0, (wave - 0.7) / 0.45)), 0.3 + 0.7 * last, wave < 1.8 ? wave : -1)
      gl.uniform4f(p.at('uStir'), 24 * (1 - run / 1.4), run < 1.4 ? s.pulse[1] * Math.sin(Math.PI * Math.min(1, run / 1.4)) ** 0.5 : 0, s.edge, 0)
      gl.uniform4fv(p.at('uLamp'), LAMPS.flatMap(([x, y], i) => [x, y, s.level[i], 0]))
    }
  }
  createWorld.scenes.deep = scene
  createWorld.scenes.gate = { ...scene, fade: [24, 0, 40, 120] }
}

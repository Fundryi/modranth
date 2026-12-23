{
  const GLYPHS = {
    '.': '2727', "'": '2122', '`': '1122', ',': '2628', '-': '1434', ':': '2323 2727', '_': '0848', '~': '0514243544', '"': '1113 3133',
    '^': '032143', ';': '2323 2628', '!': '2125 2727', '=': '0343 0545', '+': '0444 2226', '*': '0242 0345 4305 2125', '/': '4008', '\\': '0048',
    '|': '2028', '(': '3021123637 2738', ')': '1021323617 2718', '<': '420447', '>': '024407', 'i': '2222 1424273717', 'l': '1121273717', 'r': '13170 1524344445',
    'v': '032743', 'c': '43130417274747', 's': '431304152536374717', 'x': '0347 4307', 'z': '03430747', 'n': '0307 0413334447', 'u': '0306173746 4347',
    'o': '1333443647271706041303', 'e': '054544331304061747', 'a': '1333444747 4515061747', 'J': '1141 3136271706', 'L': '010747', 'T': '0141 2127', 'Y': '012441 2427',
    '7': '014117', '1': '122127 1737', 'F': '410107 0434', 'C': '423111020617374 4746', 'S': '42311102033445463717 06', 'Z': '01410747', 'X': '0147 4107', 'U': '010617374641',
    'V': '012741', 'H': '0107 4147 0444', 'O': '113142463717060211', 'D': '01070737464231 0131', 'P': '01070 013142433404', 'b': '0107 0413334446370707', 'd': '4147 4433130406174747',
    'q': '4348 4433130406173746', '8': '11314233140516274645341403021', '&': '4703011121220506173743', '%': '1112 3637 4107', '#': '1117 3137 0343 0545',
    '0': '113142463717060211 3216', 'A': '072147 0545', 'E': '41010747 0434', 'K': '0107 4104 0447', 'R': '01070 0131424334 0424 2447', 'N': '07014741', 'M': '0701244147',
    'W': '0107243747 4741', 'B': '01073746453404 010131424334', 'Q': '113142463717060211 2548', '@': '4636333133 3521 4342311102061747', '6': '41120406173746443404'
  }
  const LOOSE = ['.', '+', '*', "'", 'v', '~', '"', 'c']
  const DPR_MAX = 2
  const PIXELS_MAX = 4.5e6
  const SPARE = 300
  const LEVELS = [
    { w: 6, h: 11, fps: 30, bands: 1 }, { w: 6, h: 11, fps: 20, bands: 1 }, { w: 8, h: 14, fps: 20, bands: 1 }, { w: 10, h: 18, fps: 12, bands: 1 }, { w: 10, h: 18, fps: 0, bands: 3 }
  ]
  const COLORS = ['paper', 'flake']
  const VALUES = ['exposure', 'flakes', 'petals', 'embers']
  const linear = (v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  const luminance = (r, g, b) => 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255)
  const channels = (css) => (css.match(/[\d.]+/g) || [0, 0, 0]).map(Number)
  const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }
  const palette = (line, scene) => {
    const n = scene.names.length
    const out = new Float32Array(n * 3 + scene.values.length)
    const w = line.replace('|', '').trim().split(/\s+/)
    for (let i = 0; i < w.length; i += 2) {
      const c = scene.names.indexOf(w[i])
      if (c < 0) out[n * 3 + scene.values.indexOf(w[i])] = Number(w[i + 1])
      else for (let k = 0; k < 3; k++) out[c * 3 + k] = linear(parseInt(w[i + 1].substr(k * 2, 2), 16) / 255)
    }
    return out
  }

  const VERT = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`

  const LIB = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uint mixer(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;return v.x^(v.x>>15u);}
float hash(vec2 p){return float(mixer(uvec3(ivec3(ivec2(floor(p)),7)))>>8u)/16777216.;}
float hash3(vec3 p){return float(mixer(uvec3(ivec3(floor(p))))>>8u)/16777216.;}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s/.9375;}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`
  const QUICK = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform sampler2D uNoise;
float hash(vec2 p){return dot(texelFetch(uNoise,ivec2(floor(p))&511,0).rg,vec2(.99609375,.00390625));}
float hash3(vec3 p){p=floor(p);return hash(p.xy+p.z*vec2(37.,113.));}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/512.,0.).r;}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`
  const head = (scene) => QUICK + `
uniform sampler2D uMask;
uniform ivec4 uGrid;
uniform ivec2 uRange;
uniform vec4 uCell;
uniform vec2 uJitter;
uniform vec4 uView;
uniform float uTime;
uniform vec4 uPointer;
uniform vec3 uColors[${scene.names.length}];
uniform float uValues[${scene.values.length}];
uniform float uDay;
out vec4 outColor;
float spark=0.;
${scene.names.map((n, i) => `#define c_${n} uColors[${i}]`).join('\n')}
${scene.values.map((n, i) => `#define ${n} uValues[${i}]`).join('\n')}
vec3 scene(vec2 p,ivec2 id,float room);
void main(){
  ivec2 f=ivec2(gl_FragCoord.xy);
  bool plain=uGrid.w>0;
  int band=plain?1:f.y/uGrid.y,tor=f.y-band*uGrid.y;
  int row=plain?uRange.x+f.y:uGrid.z+((tor-uGrid.z)%uGrid.y+uGrid.y)%uGrid.y;
  if(row<uRange.x||row>=uRange.y)discard;
  float room=texelFetch(uMask,ivec2(plain?f.x:f.x/2,row),0).r;
  if(room<.002)discard;
  vec2 at=plain?vec2(float(f.x)+.5,float(row)+.5):vec2((float(f.x)+uJitter.x)*.5,float(row)+(float(band)+uJitter.y)/3.);
  vec3 c=max(scene(at*uCell.xy-vec2(0.,uView.z),plain?ivec2(f.x*2,row*3):ivec2(f.x,row*3+band),smoothstep(.55,1.,room)),0.);
  c=1.-exp(-c*exposure);
  c=pow(c,vec3(1./2.2));
  c=mix(c,c*c*(3.-2.*c),.55*(1.-uDay));
  if(plain){
    vec3 paper=pow(c_paper,vec3(1./2.2));
    if(uDay<.5)c=max(c*(.44+.4*lum(c)),paper*.5)*pow(1./(1.+pow(lum(c),2.2)*(1./(room*room)-1.)),1./2.2);
    else c=mix(mix(paper,c,.62),paper,min(.92,(1.-room)/.9));
    spark=1.;
  }
  outColor=vec4(c,spark);
}
`
  const PICK = LIB + `
uniform sampler2D uScene,uMask,uLast,uShapes;
uniform ivec4 uGrid;
uniform ivec2 uRange;
uniform int uCount;
uniform float uDay,uTime,uKeep;
uniform vec4 uFall;
uniform vec4 uCell;
uniform vec3 uFlake;
out vec4 outColor;
vec2 fall(vec2 p,float size,float speed,float drift,float lot,float seed){
  p.x+=sin(uTime*.22+seed*3.)*18.+drift*uTime;
  p.y-=uTime*speed;
  vec2 c=floor(p/size);
  float h=hash(c+seed*57.);
  if(h>lot)return vec2(0.);
  vec2 at=.2+.6*vec2(hash(c+seed+3.),hash(c+seed+8.));
  at.x+=.16*sin(uTime*(.7+h*3.)+h*40.);
  vec2 q=abs(p-(c+at)*size)/uCell.xy;
  return vec2(q.x<.5&&q.y<.5?1.:0.,hash(c+seed+31.));
}
void main(){
  ivec2 f=ivec2(gl_FragCoord.xy);
  int row=uGrid.z+((f.y-uGrid.z)%uGrid.y+uGrid.y)%uGrid.y;
  vec2 m=texelFetch(uMask,ivec2(f.x,row),0).rg;
  if(row<uRange.x||row>=uRange.y)discard;
  if(m.r<.002){outColor=vec4(0.,0.,0.,1.);return;}
  vec3 s[6];float l[6];float star=0.;vec3 sum=vec3(0.);float mean=0.,weight=0.;vec3 strong=vec3(0.);
  for(int i=0;i<6;i++){
    vec4 e=texelFetch(uScene,ivec2(f.x*2+(i&1),(i/2)*uGrid.y+f.y),0);
    s[i]=e.rgb;star=max(star,e.a);
    float v=lum(s[i]);
    l[i]=mix(v,1.-v,uDay);
    mean+=l[i]/6.;
    float w=l[i]*l[i]+.002;strong+=s[i]*w;weight+=w;
  }
  strong/=weight;
  float grain=(hash(vec2(f.x,row))-.5)*.12*smoothstep(.03,.16,mean);
  float t[6];
  for(int i=0;i<6;i++){float v=mean+(l[i]-mean)*2.1;t[i]=clamp(pow(clamp(v*1.12-.02,0.,1.),mix(.82,1.05,uDay))+grain,0.,1.);}
  float goal=(t[0]+t[1]+t[2]+t[3]+t[4]+t[5])/6.;
  int mid=int(goal*float(uCount-1)+.5),lo=max(0,mid-14),hi=min(uCount-1,mid+14);
  float best=9.;int glyph=0;
  int last=int(texelFetch(uLast,f,0).a*255.+.5);float kept=9.;
  for(int g=0;g<uCount;g++){
    if((g<lo||g>hi)&&g!=last)continue;
    vec4 a=texelFetch(uShapes,ivec2(g*2,0),0),b=texelFetch(uShapes,ivec2(g*2+1,0),0);
    vec3 d0=vec3(t[0],t[1],t[2])-a.xyz,d1=vec3(t[3],t[4],t[5])-b.xyz;
    float d=dot(d0,d0)+dot(d1,d1)+.17*hash(vec2(f.x*7+g*131,row))+a.w;
    if(g==last)kept=d;
    if(d<best){best=d;glyph=g;}
  }
  if(uKeep>0.&&kept<best+uKeep)glyph=last;
  if(star>.05)glyph=uCount+(star>.75?2:star>.4?1:0);
  if(uFall.x+uFall.y+uFall.z>.01&&m.r>.8){
    vec2 p=(vec2(f.x,row)+.5)*uCell.xy-vec2(0.,uCell.z);
    for(int i=0;i<3;i++){
      float fi=float(i);
      vec2 s=fall(p,30.+fi*20.,30.+fi*26.,5.+fi*6.,.62*uFall.x,fi+1.);
      if(s.x>0.){glyph=uCount+(i==0?0:s.y>.5?i:3);strong=mix(strong,uFlake,.55+.22*fi);}
      s=fall(vec2(p.x,uCell.w-p.y),44.+fi*26.,26.+fi*24.,7.-fi*5.,uFall.z,fi+9.);
      if(s.x>0.){
        float left=clamp(p.y/uCell.w*1.15,0.,1.);
        if(s.y<left){glyph=uCount+(i==0?0:s.y>.4?3:1);strong=mix(strong,uFlake*(.7+.3*sin(uTime*(2.+s.y*3.)+s.y*50.)),.6+.2*fi);}
      }
      if(i<2){
        s=fall(p,58.+fi*44.,24.+fi*17.,20.+fi*14.,.42*uFall.y,fi+5.);
        if(s.x>0.){glyph=uCount+4+int(mod(s.y*4.+uTime*(.8+s.y),4.));strong=mix(strong,uFlake,.72+.28*fi);}
      }
    }
  }
  if(m.g>0.){glyph=uCount+1;strong=mix(strong,vec3(1.,.97,.86),m.g*(.75+.25*sin(uTime*1.3+float(f.x))));}
  outColor=vec4(strong,float(glyph)/255.);
}
`
  const DRAW = LIB + `
uniform sampler2D uCells,uMask,uAtlas;
uniform ivec4 uGrid;
uniform ivec4 uPixel;
uniform vec3 uPaper;
uniform float uDay;
uniform int uCount;
uniform ivec2 uRange,uOwn;
out vec4 outColor;
void main(){
  ivec2 p=ivec2(int(gl_FragCoord.x),uPixel.z-1-int(gl_FragCoord.y));
  ivec2 c=p/uPixel.xy,q=p-c*uPixel.xy;
  int row=uGrid.z+c.y;
  float room=texelFetch(uMask,ivec2(c.x,row),0).r;
  vec4 s=texelFetch(uCells,ivec2(c.x,row%uGrid.y),0);
  float a=texelFetch(uAtlas,ivec2(int(s.a*255.+.5)*uPixel.x+q.x,q.y),0).r;
  if(row<uOwn.x||row>=uOwn.y)discard;
  if(room<.002||row<uRange.x||row>=uRange.y){outColor=vec4(uPaper,1.);return;}
  vec3 ground,ink,under=s.rgb;
  if(int(s.a*255.+.5)>=uCount){
    for(int i=1;i<4;i++){
      vec4 o=texelFetch(uCells,ivec2(abs(c.x-i),row%uGrid.y),0);
      if(int(o.a*255.+.5)<uCount){under=o.rgb;break;}
    }
    if(uDay>.5)s.rgb=sqrt(s.rgb*.8);
  }
  if(uDay<.5){
    ground=mix(uPaper*.55,under,.36)*smoothstep(-.12,.10,lum(under)+.02);
    ground=max(ground,uPaper*(1.-smoothstep(.0,.2,lum(under)))*.9);
    ink=min(s.rgb*1.42+.035,vec3(1.));
    float dim=pow(1./(1.+pow(lum(ink),2.2)*(1./(room*room)-1.)),1./2.2);
    ink*=dim;ground*=dim;
  }else{
    ground=mix(uPaper,under,.66);
    float grey=lum(s.rgb);
    ink=clamp(mix(vec3(grey),s.rgb,1.35),0.,1.);
    ink=ink*(.30+.34*ink);
    vec3 white=pow(uPaper,vec3(2.2));
    float lift=min(.92,(1.-room)/.9);
    ink=pow(mix(pow(ink,vec3(2.2)),white,lift),vec3(1./2.2));
    ground=pow(mix(pow(ground,vec3(2.2)),white,lift),vec3(1./2.2));
  }
  outColor=vec4(mix(ground,ink,a),1.);
}
`
  const SPARK_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPath;
layout(location=1) in vec4 aKind;
layout(location=2) in vec4 aTint;
uniform highp vec4 uScreen;
uniform vec4 uSize;
uniform float uAge;
uniform vec3 uCenter;
flat out float vGlyph;out vec2 vAt;out vec4 vTint;
void main(){
  vec2 corner=vec2(float(gl_VertexID&1),float(gl_VertexID>>1));
  float t=clamp((uAge-aKind.x)/aKind.y,0.,1.);
  float k=t*t*(3.-2.*t);k=mix(k,1.-pow(1.-t,3.),.55);
  vec2 from=aPath.xy,to=aPath.zw;
  vec2 out1=normalize(from-uCenter.xy+vec2(.01,-40.))*(60.+90.*fract(aKind.w*7.3));
  vec2 a=from,b=from+out1,c=mix(from,to,.7)+vec2(sin(aKind.w*31.)*120.,40.),d=to;
  float i=1.-k;
  vec2 p=i*i*i*a+3.*i*i*k*b+3.*i*k*k*c+k*k*k*d;
  float home=step(.5,aTint.a);
  float fade=mix(1.-smoothstep(.45,1.,t),1.,home);
  p+=(corner)*uSize.xy;
  p.y-=uScreen.z;
  gl_Position=vec4(p.x/uScreen.x*2.-1.,1.-p.y/uScreen.y*2.,0.,1.);
  vGlyph=mod(aKind.z+floor(t*6.)*mod(floor(aKind.w*100.),5.),uSize.z);
  vAt=corner;
  vTint=vec4(mix(aTint.rgb,vec3(1.,.97,.86),smoothstep(.35,.95,t)*home),fade);
}`
  const SPARK_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uAtlas,uMask;uniform vec4 uCellPx;uniform vec2 uStep;uniform vec4 uScreen;
flat in float vGlyph;in vec2 vAt;in vec4 vTint;out vec4 outColor;
void main(){
  ivec2 q=ivec2(clamp(vAt*uCellPx.xy,vec2(0.),uCellPx.xy-1.));
  float a=texelFetch(uAtlas,ivec2(int(vGlyph)*int(uCellPx.x)+q.x,q.y),0).r;
  a*=vTint.a;
  float page=(uCellPx.w-gl_FragCoord.y)+uScreen.z*uCellPx.z;
  float room=texelFetch(uMask,min(ivec2(int(gl_FragCoord.x/uStep.x),int(page/uStep.y)),textureSize(uMask,0)-1),0).r;
  if(room>.002)a*=smoothstep(.55,1.,room);
  outColor=vec4(vTint.rgb*a,a);
}`

  function drawAtlas(cw, ch) {
    const names = [' ', ...Object.keys(GLYPHS)]
    const c = document.createElement('canvas')
    c.width = cw * names.length
    c.height = ch
    const g = c.getContext('2d', { willReadFrequently: true })
    g.strokeStyle = '#fff'
    g.lineCap = 'round'
    g.lineJoin = 'round'
    const weight = Math.max(1.2, cw * 0.2)
    g.lineWidth = weight
    const pad = weight / 2 + cw * 0.02
    const px = (v) => pad + v / 4 * (cw - 2 * pad)
    const py = (v) => ch * 0.07 + v / 8 * (ch * 0.88)
    names.forEach((n, i) => {
      for (const line of (GLYPHS[n] || '').split(' ')) {
        if (line.length < 4) continue
        g.save()
        g.beginPath()
        g.rect(i * cw, 0, cw, ch)
        g.clip()
        g.beginPath()
        const dot = line.length === 4 && line.slice(0, 2) === line.slice(2)
        for (let k = 0; k + 1 < line.length; k += 2) {
          const x = i * cw + px(+line[k])
          const y = py(+line[k + 1])
          if (k) g.lineTo(x + (dot ? 0.01 : 0), y)
          else g.moveTo(x, y)
        }
        g.lineWidth = dot ? weight * 1.35 : weight
        g.stroke()
        g.restore()
      }
    })
    const data = g.getImageData(0, 0, c.width, ch).data
    const shapes = names.map((n, i) => {
      const s = new Float32Array(8)
      let sum = 0
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const v = data[(y * c.width + i * cw + x) * 4 + 3] / 255
        sum += v
        s[Math.min(2, Math.floor((y + 0.5) / ch * 3)) * 2 + (x + 0.5 < cw / 2 ? 0 : 1)] += v * 6 / (cw * ch)
      }
      s[6] = sum / (cw * ch)
      return { i, s }
    }).sort((a, b) => a.s[6] - b.s[6])
    const top = shapes[shapes.length - 1].s[6]
    const count = shapes.length
    const wide = cw * (count + LOOSE.length)
    const pixels = new Uint8Array(wide * ch)
    const table = new Float32Array(count * 8)
    shapes.forEach(({ i, s }, at) => {
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) pixels[y * wide + at * cw + x] = data[(y * c.width + i * cw + x) * 4 + 3]
      const v = (k) => Math.min(1, s[k] / top)
      table.set([v(0), v(1), v(2), '|1liTYI!'.includes(names[i]) ? 0.16 : 0, v(3), v(4), v(5), 0], at * 8)
    })
    LOOSE.forEach((n, at) => {
      const i = names.indexOf(n)
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) pixels[y * wide + (count + at) * cw + x] = data[(y * c.width + i * cw + x) * 4 + 3]
    })
    return { count, pixels, table, width: wide }
  }

  const compile = (gl, vert, frag) => {
    const p = gl.createProgram()
    const make = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s }
    const parts = [make(gl.VERTEX_SHADER, vert), make(gl.FRAGMENT_SHADER, frag)]
    gl.linkProgram(p)
    const slots = new Map()
    return {
      p, parts,
      at(name) { if (!slots.has(name)) slots.set(name, gl.getUniformLocation(p, name)); return slots.get(name) },
      check() {
        if (gl.getProgramParameter(p, gl.LINK_STATUS)) return true
        console.warn('world', gl.getProgramInfoLog(p), parts.map((s) => gl.getShaderInfoLog(s)).join('\n'))
        return false
      }
    }
  }

  window.createWorld = function createWorld(options = {}) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const light = matchMedia('(prefers-color-scheme: light)')
    const saving = navigator.connection && navigator.connection.saveData
    const holder = document.createElement('div')
    holder.setAttribute('aria-hidden', 'true')
    holder.style.cssText = 'position:absolute;left:0;top:0;right:0;z-index:-1;overflow:hidden;pointer-events:none;contain:strict;opacity:0;transition:opacity .4s ease'
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0'
    const ground = document.createElement('canvas')
    ground.style.cssText = 'position:absolute;left:0;top:0;image-rendering:pixelated'
    ground.width = ground.height = 1
    let bareGround = false
    holder.append(ground, canvas)

    const sections = []
    let clear = []
    let gl = null
    let programs = {}
    let ready = false
    let level = saving ? LEVELS.length - 1 : (options.level || 0)
    let cw = 0, ch = 0, dpr = 1, cols = 0, rows = 0, docRows = 0, base = 0, width = 0, height = 0, vh = 0
    let mask = null, landed = []
    let atlas = null
    let targets = null
    let flip = 0
    let freshFrom = 0, freshTo = 0
    let frame = 0, raf = 0, lastDraw = -1e9, lastTick = 0, clock = options.time === undefined ? 40 : options.time, lastScroll = -1, settle = 0
    let dirtyLayout = true, dirtyMask = true, stillLeft = 0
    let theme = options.theme || 'none'
    let lookAt = 1
    let snowing = 0, snowTo = 0, snowCover = 0
    let paper = [0.05, 0.1, 0.09]
    const pointer = { x: -1, y: -1, tx: -1, ty: -1, on: 0 }
    const ripples = []
    const meter = { cpu: [], gpu: [], gap: [], frames: 0, query: null, ext: null }
    const still = () => reduce.matches || LEVELS[level].fps === 0

    const texture = (internal, w, h, format, type, data) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data || null)
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
      return t
    }
    const target = (internal, w, h, format, type) => {
      const t = texture(internal, w, h, format, type)
      const f = gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      return { t, f, w, h }
    }
    const drop = (x) => { if (x) { gl.deleteTexture(x.t); if (x.f) gl.deleteFramebuffer(x.f) } }
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t) }

    let grains = null
    function makeGrains() {
      const data = new Uint32Array(131072)
      let x = 2463534242
      for (let i = 0; i < data.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; data[i] = x }
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      const t = texture(gl.RG8, 512, 512, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer))
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
      return t
    }

    const kit = {
      get gl() { return gl },
      texture, target, drop, bind, compile, VERT, LIB,
      paint(p, to, w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, w, h); gl.useProgram(p.p); gl.drawArrays(gl.TRIANGLES, 0, 3) }
    }

    function readPaper() {
      const c = channels(getComputedStyle(document.body).backgroundColor)
      paper = [c[0] / 255, c[1] / 255, c[2] / 255]
    }

    let tall = 0, tallAt = 0
    const tallest = () => {
      if (tallAt !== innerWidth) { tallAt = innerWidth; tall = 0 }
      return tall = innerWidth < 1000 ? Math.max(tall, innerHeight) : innerHeight
    }
    const cellSize = () => {
      dpr = Math.min(DPR_MAX, devicePixelRatio || 1)
      dpr = Math.min(dpr, Math.sqrt(PIXELS_MAX / (innerWidth * (tallest() + SPARE))))
      const small = innerWidth < 700 && dpr > 1.4 && level < 2 ? 0.75 : 1
      return [Math.max(4, Math.round(LEVELS[level].w * dpr * small)), Math.max(8, Math.round(LEVELS[level].h * dpr * small))]
    }
    function makeAtlas() {
      const [w, h] = cellSize()
      const a = drawAtlas(w, h)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      sparks.stale = true
      return { cw: w, ch: h, count: a.count, t: texture(gl.R8, a.width, h, gl.RED, gl.UNSIGNED_BYTE, a.pixels), shapes: texture(gl.RGBA32F, a.count * 2, 1, gl.RGBA, gl.FLOAT, a.table), pixels: a.pixels, width: a.width }
    }

    function measure() {
      dirtyLayout = false
      width = document.documentElement.clientWidth
      vh = tallest()
      height = Math.max(document.body.offsetHeight + document.body.offsetTop, vh)
      const [ncw, nch] = cellSize()
      const ncols = Math.ceil(width * dpr / ncw)
      docRows = Math.ceil(height * dpr / nch)
      const nrows = Math.min(Math.floor(PIXELS_MAX / (ncols * ncw * nch)), Math.ceil(vh * dpr / nch * 2.6), docRows)
      holder.style.height = height + 'px'
      if (ncw !== cw || nch !== ch || ncols !== cols || nrows !== rows) {
        cw = ncw; ch = nch; cols = ncols; rows = nrows
        canvas.width = cols * cw
        canvas.height = rows * ch
        canvas.style.width = cols * cw / dpr + 'px'
        canvas.style.height = rows * ch / dpr + 'px'
        if (!atlas || atlas.cw !== cw || atlas.ch !== ch) {
          if (atlas) { gl.deleteTexture(atlas.t); gl.deleteTexture(atlas.shapes) }
          atlas = makeAtlas()
        }
        if (targets) { drop(targets.scene); drop(targets.cells[0]); drop(targets.cells[1]) }
        const half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
        targets = {
          blend: !!half,
          scene: half ? target(gl.RGBA16F, cols * 2, rows * 3, gl.RGBA, gl.HALF_FLOAT) : target(gl.RGBA8, cols * 2, rows * 3, gl.RGBA, gl.UNSIGNED_BYTE),
          cells: [target(gl.RGBA8, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE), target(gl.RGBA8, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE)]
        }
        base = -1
      }
      if (base >= 0) base = Math.max(0, Math.min(docRows - rows, base))
      if (ground.width !== cols || ground.height !== docRows) {
        ground.width = cols; ground.height = docRows
        ground.style.width = cols * cw / dpr + 'px'
        ground.style.height = docRows * ch / dpr + 'px'
        bareGround = true
      }
      const scroll = scrollY
      for (const s of sections) { const r = s.el.getBoundingClientRect(); s.y0 = r.top + scroll; s.h0 = r.height }
      sections.sort((a, b) => a.y0 - b.y0)
      sections.forEach((s, i) => {
        s.top = i ? s.y0 : 0
        s.bottom = i + 1 < sections.length ? sections[i + 1].y0 : height
        s.r0 = i ? Math.round(s.top * dpr / ch) : 0
        s.r1 = i + 1 < sections.length ? Math.round(s.bottom * dpr / ch) : docRows
        s.stale = s.repaint = s.bare = true
      })
      if (bareGround) {
        const g = ground.getContext('2d')
        for (const s of sections) { g.fillStyle = `rgb(${color(s, 'paper').map((v) => Math.round(v * 255))})`; g.fillRect(0, s.r0, cols, s.r1 - s.r0) }
        bareGround = false
      }
      dirtyMask = true
      freshFrom = 0; freshTo = docRows
    }

    const starsInto = (data, v) => { for (const [x, y] of landed) if (x < cols && y < docRows && data[(y * cols + x) * 2] > 250) data[(y * cols + x) * 2 + 1] = v }
    function setStars(list) {
      starsInto(mask.data, 0)
      landed = list
      starsInto(mask.data, 255)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      bind(0, mask.t)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, docRows, gl.RG, gl.UNSIGNED_BYTE, mask.data)
    }

    function textBoxes() {
      const back = luminance(...paper.map((v) => v * 255))
      const boxes = []
      for (const el of clear) {
        if (!el.isConnected) continue
        const style = getComputedStyle(el)
        if (style.visibility === 'hidden' || style.display === 'none') continue
        const fill = channels(style.backgroundColor)
        const solid = fill.length < 4 ? style.backgroundColor !== 'transparent' : fill[3] > 0.98
        if (solid && !el.matches('a,button')) {
          const r = el.getBoundingClientRect()
          const round = Math.max(...['TopLeft', 'BottomRight'].map((k) => parseFloat(style['border' + k + 'Radius']) || 0)) / 3
          boxes.push([r.left + round, r.top + scrollY + round, r.right - round, r.bottom + scrollY - round, 0])
          continue
        }
        const buttons = [el, ...el.querySelectorAll('a,button')].filter((b) => {
          if (b === el && !el.matches('a,button')) return false
          const f = channels(getComputedStyle(b).backgroundColor)
          return f.length === 3 || f[3] > 0.98
        })
        for (const b of buttons) {
          const r = b.getBoundingClientRect(), l = luminance(...channels(getComputedStyle(b).backgroundColor))
          const code = l > back ? Math.sqrt(Math.min(0.12, Math.max(back, (l + 0.05) / 3.4 - 0.05))) : 1 - Math.min(0.86, Math.max(0.5, (l + 0.05) * 3.6))
          if (r.width) boxes.push([r.left, r.top + scrollY, r.right, r.bottom + scrollY, Math.round(code * 255), 36])
        }
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        const range = document.createRange()
        while (walk.nextNode()) {
          const node = walk.currentNode
          if (!node.data.trim() || buttons.some((b) => b.contains(node))) continue
          const c = channels(getComputedStyle(node.parentElement).color)
          const lt = luminance(c[0], c[1], c[2])
          const code = light.matches ? 1 - Math.min(0.8, Math.max(0.42, (lt + 0.05) * 4.9 - 0.05)) : Math.sqrt(Math.min(0.062, Math.max(back, (lt + 0.05) / 4.6 - 0.05)))
          range.selectNodeContents(node)
          for (const r of range.getClientRects()) if (r.width > 2 && r.height > 2) boxes.push([r.left, r.top + scrollY, r.right, r.bottom + scrollY, Math.round(code * 255)])
        }
      }
      return boxes
    }

    function readMask(boxes = textBoxes()) {
      dirtyMask = false
      const cwCss = cw / dpr, chCss = ch / dpr
      const data = new Uint8Array(cols * docRows * 2)
      for (let i = 0; i < data.length; i += 2) data[i] = 255
      for (const [x0, y0, x1, y1, cap, hold = 9] of boxes) {
        if (!cap) {
          const a = Math.max(0, Math.ceil(x0 / cwCss)), b = Math.min(cols, Math.floor(x1 / cwCss)), c = Math.max(0, Math.ceil(y0 / chCss)), d = Math.min(docRows, Math.floor(y1 / chCss))
          for (let y = c; y < d; y++) for (let x = a; x < b; x++) data[(y * cols + x) * 2] = 0
          continue
        }
        const soft = 104
        const a = Math.max(0, Math.floor((x0 - soft) / cwCss)), b = Math.min(cols, Math.ceil((x1 + soft) / cwCss)), c = Math.max(0, Math.floor((y0 - soft) / chCss)), d = Math.min(docRows, Math.ceil((y1 + soft) / chCss))
        for (let y = c; y < d; y++) for (let x = a; x < b; x++) {
          const mx = (x + 0.5) * cwCss, my = (y + 0.5) * chCss
          const dx = Math.max(x0 - mx, 0, mx - x1), dy = Math.max(y0 - my, 0, my - y1)
          const far = dx * dx + dy * dy
          if (far >= soft * soft) continue
          const k = far < hold * hold ? 0 : smooth((Math.sqrt(far) - hold) / (soft - hold))
          const v = Math.round(cap + (255 - cap) * k), at = (y * cols + x) * 2
          if (v < data[at]) data[at] = v
        }
      }
      starsInto(data, 255)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      if (mask) gl.deleteTexture(mask.t)
      mask = { t: texture(gl.RG8, cols, docRows, gl.RG, gl.UNSIGNED_BYTE, data), data }
    }

    function place(scroll, speed) {
      const chCss = ch / dpr
      const first = Math.floor(scroll / chCss), last = Math.ceil((scroll + vh) / chCss)
      const spare = rows - (last - first), lead = Math.floor(spare * 0.3)
      if (base >= 0 && (first - lead >= base || base === 0) && (last + lead <= base + rows || base + rows >= docRows) && first >= base && last <= Math.min(docRows, base + rows)) return false
      const next = Math.max(0, Math.min(docRows - rows, Math.round(first - spare * (speed > 0 ? 0.3 : speed < 0 ? 0.7 : 0.5))))
      if (next === base) return false
      if (base < 0 || Math.abs(next - base) >= rows) { freshFrom = next; freshTo = next + rows }
      else if (next > base) { freshFrom = base + rows; freshTo = next + rows }
      else { freshFrom = next; freshTo = base }
      base = next
      canvas.style.transform = `translateY(${base * chCss}px)`
      return true
    }

    const inView = (scroll) => sections.filter((s) => s.program && s.bottom > scroll - 4 && s.top < scroll + vh + 4)

    const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }

    const value = (s, name) => {
      const i = s.scene.values.indexOf(name)
      if (i < 0) return 0
      const v = s.look[s.scene.names.length * 3 + i]
      return name === 'flakes' ? (s.scene.weather ? Math.max(v, snowing) : 0) : name === 'cover' ? Math.max(v, snowCover * 0.85) : v
    }
    const color = (s, name) => { const i = s.scene.names.indexOf(name) * 3; return [0, 1, 2].map((k) => s.look[i + k] ** (1 / 2.2)) }
    const around = (s) => ({ gl, kit, clock, width, vh, pointer, ripples, day: light.matches, at: (n) => value(s, n) })

    function ready4(s) {
      const p = s.program
      if (s.scene.before) s.scene.before(s, around(s))
      s.stale = false
      gl.useProgram(p.p)
      bind(0, mask.t)
      bind(9, grains)
      gl.uniform1i(p.at('uMask'), 0)
      gl.uniform1i(p.at('uNoise'), 9)
      gl.uniform4i(p.at('uGrid'), cols, rows, base, 0)
      gl.uniform4f(p.at('uCell'), cw / dpr, ch / dpr, 0, 0)
      gl.uniform4f(p.at('uView'), width, vh, s.top, s.bottom - s.top)
      gl.uniform1f(p.at('uTime'), clock)
      gl.uniform4f(p.at('uPointer'), pointer.x, pointer.y - s.top, pointer.on, 0)
      const n = s.scene.names.length * 3
      gl.uniform3fv(p.at('uColors'), s.look.subarray(0, n))
      gl.uniform1fv(p.at('uValues'), s.scene.values.map((v) => value(s, v)))
      gl.uniform1f(p.at('uDay'), light.matches ? 1 : 0)
      if (s.scene.uniforms) s.scene.uniforms(p, s, around(s))
      return p
    }

    function draw() {
      const scroll = scrollY
      const chCss = ch / dpr
      const on = sections.filter((s) => s.r1 > base && s.r0 < base + rows)
      let query = null
      if (meter.ext && !meter.query && meter.frames % 4 === 0) { query = gl.createQuery(); gl.beginQuery(meter.ext.TIME_ELAPSED_EXT, query) }
      gl.disable(gl.BLEND)
      const quick = lookAt < 1
      const jitter = [halton(frame % 64 + 1, 2), halton(frame % 64 + 1, 3)]
      const near0 = Math.floor(scroll / chCss) - 6, near1 = Math.ceil((scroll + vh) / chCss) + 6
      for (const s of on) {
        if (!s.program) continue
        const p = ready4(s)
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.scene.f)
        gl.viewport(0, 0, targets.scene.w, targets.scene.h)
        const r0 = Math.max(base, s.r0), r1 = Math.min(base + rows, s.r1)
        const f0 = s.repaint ? r0 : Math.max(r0, freshFrom), f1 = s.repaint ? r1 : Math.min(r1, freshTo)
        s.repaint = false
        const mix = (v) => { gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); gl.blendColor(v, v, v, v) }
        const paint = (a, b, x, y) => {
          gl.uniform2f(p.at('uJitter'), x, y)
          gl.uniform2i(p.at('uRange'), a, b)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
        if (f1 > f0) {
          paint(f0, f1, 0.5, 0.5)
          if (s.scene.calm && targets.blend) for (let i = 1; i < 5; i++) { mix(1 / (i + 1)); paint(f0, f1, halton(i, 2), halton(i, 3)) }
          gl.disable(gl.BLEND)
        }
        const a = Math.max(r0, near0), b = Math.min(r1, near1)
        if (b <= a || (s.scene.calm && !quick && stillLeft <= 0) || (f0 <= a && f1 >= b)) continue
        if (!targets.blend) { paint(a, b, 0.5, 0.5); continue }
        mix(stillLeft > 0 ? 1 / (stillFrames - stillLeft + 2) : quick ? 0.45 : 0.3)
        if (quick || stillLeft > 0 || LEVELS[level].bands === 3) paint(a, b, ...jitter)
        else {
          gl.enable(gl.SCISSOR_TEST)
          gl.scissor(0, frame % 3 * rows, cols * 2, rows)
          paint(a, b, ...jitter)
          gl.disable(gl.SCISSOR_TEST)
        }
        gl.disable(gl.BLEND)
      }
      freshFrom = freshTo = 0
      for (const s of sections) s.repaint = false
      const pick = programs.pick, d = programs.draw
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.cells[1 - flip].f)
      gl.viewport(0, 0, cols, rows)
      gl.useProgram(pick.p)
      bind(0, mask.t); bind(1, targets.scene.t); bind(2, targets.cells[flip].t); bind(3, atlas.shapes)
      gl.uniform1i(pick.at('uMask'), 0); gl.uniform1i(pick.at('uScene'), 1); gl.uniform1i(pick.at('uLast'), 2); gl.uniform1i(pick.at('uShapes'), 3)
      gl.uniform4i(pick.at('uGrid'), cols, rows, base, 0)
      gl.uniform1i(pick.at('uCount'), atlas.count)
      gl.uniform1f(pick.at('uDay'), light.matches ? 1 : 0)
      gl.uniform1f(pick.at('uTime'), clock)
      gl.uniform1f(pick.at('uKeep'), quick ? 0 : 0.035)
      for (const s of on) {
        gl.uniform2i(pick.at('uRange'), s.r0, s.r1)
        gl.uniform4f(pick.at('uFall'), value(s, 'flakes'), value(s, 'petals'), value(s, 'embers'), 0)
        gl.uniform4f(pick.at('uCell'), cw / dpr, chCss, s.top, s.bottom - s.top)
        gl.uniform3f(pick.at('uFlake'), ...color(s, 'flake'))
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      flip = 1 - flip
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.useProgram(d.p)
      bind(0, mask.t); bind(1, targets.cells[flip].t); bind(2, atlas.t)
      gl.uniform1i(d.at('uMask'), 0); gl.uniform1i(d.at('uCells'), 1); gl.uniform1i(d.at('uAtlas'), 2)
      gl.uniform4i(d.at('uGrid'), cols, rows, base, 0)
      gl.uniform1i(d.at('uCount'), atlas.count)
      gl.uniform4i(d.at('uPixel'), cw, ch, canvas.height, 0)
      gl.uniform1f(d.at('uDay'), light.matches ? 1 : 0)
      for (const s of on) {
        gl.uniform2i(d.at('uRange'), s.r0, s.program ? s.r1 : s.r0)
        gl.uniform2i(d.at('uOwn'), s.r0, s.r1)
        gl.uniform3f(d.at('uPaper'), ...color(s, 'paper'))
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      if (query) { gl.endQuery(meter.ext.TIME_ELAPSED_EXT); meter.query = query }
      frame++
      meter.frames++
      if (holder.style.opacity !== '1') {
        holder.style.opacity = '1'
        setTimeout(() => arrive(!reduce.matches), 420)
      }
    }

    let laying = false
    async function layGround() {
      if (laying || !ready) return
      laying = true
      const g = ground.getContext('2d')
      for (let s; (s = sections.find((x) => x.program && x.bare)) && ready;) {
        s.bare = false
        const h = s.r1 - s.r0, w = cols, r0 = s.r0
        if (h < 1) continue
        const t = target(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE)
        const p = ready4(s)
        gl.disable(gl.BLEND)
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.f)
        gl.viewport(0, 0, w, h)
        gl.uniform4i(p.at('uGrid'), cols, rows, base, 1)
        gl.uniform2i(p.at('uRange'), s.r0, s.r1)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        const b = gl.createBuffer()
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b)
        gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ)
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        gl.flush()
        do await new Promise((r) => setTimeout(r, 24))
        while (ready && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
        if (!ready) break
        const out = new ImageData(w, h)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b)
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out.data)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
        gl.deleteSync(fence); gl.deleteBuffer(b); drop(t)
        if (w === cols && r0 === s.r0 && h === s.r1 - s.r0) g.putImageData(out, 0, r0)
        else s.bare = true
        await new Promise((r) => setTimeout(r, 16))
      }
      laying = false
    }
    let later = 0
    const groundSoon = (wait) => { clearTimeout(later); later = setTimeout(layGround, wait) }

    const note = (list, v) => { list.push(v); if (list.length > 240) list.shift() }
    const stillFrames = 36

    function readQuery() {
      if (!meter.query) return
      if (!gl.getQueryParameter(meter.query, gl.QUERY_RESULT_AVAILABLE)) return
      if (!gl.getParameter(meter.ext.GPU_DISJOINT_EXT)) note(meter.gpu, gl.getQueryParameter(meter.query, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(meter.query)
      meter.query = null
    }

    let slow = 0, watched = 0
    function govern(gap) {
      if (options.fixed || document.hidden) return
      if (gap > 200) return
      note(meter.gap, gap)
      const recent = meter.gpu.slice(-6)
      const gpu = recent.length === 6 ? recent.reduce((a, b) => a + b, 0) / 6 : 0
      slow += (gap > 27 || gpu * LEVELS[level].fps > 260 ? 1 : 0)
      if (++watched < 90) return
      if (slow > 40 && level < LEVELS.length - 1) { level++; dirtyLayout = true; meter.gpu.length = 0 }
      slow = watched = 0
    }

    function step(dt) {
      if (lookAt < 1) {
        lookAt = Math.min(1, lookAt + dt / 0.9)
        const k = smooth(lookAt)
        for (const s of sections) s.look = s.from.map((v, i) => v + (s.to[i] - v) * k)
        if (lookAt === 1) { for (const s of sections) s.repaint = s.bare = true; groundSoon(60) }
      }
      snowing += (snowTo - snowing) * Math.min(1, dt * 1.6)
      if (Math.abs(snowTo - snowing) < 0.004) snowing = snowTo
      snowCover += ((snowTo ? 1 : 0) - snowCover) * Math.min(1, dt * (snowTo ? 0.16 : 0.5))
      if (pointer.tx >= 0) {
        if (pointer.x < 0) { pointer.x = pointer.tx; pointer.y = pointer.ty }
        pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 7)
        pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 7)
      }
      while (ripples.length && clock - ripples[0].t > 6) ripples.shift()
    }

    function tick(now) {
      raf = 0
      if (!ready || document.hidden) return
      const gap = now - lastTick
      lastTick = now
      const t0 = performance.now()
      if (dirtyLayout) measure()
      if (dirtyMask) { readMask(); for (const s of sections) s.repaint = s.bare = true; groundSoon(200) }
      const scroll = scrollY
      const speed = scroll - (lastScroll < 0 ? scroll : lastScroll)
      lastScroll = scroll
      const shifted = place(scroll, speed)
      readQuery()
      const again = sections.some((s) => s.repaint)
      if (still()) {
        if (shifted || again || stillLeft === 0) stillLeft = stillFrames
        step(10)
        draw()
        if (--stillLeft > 0) wake()
        else stillLeft = -1
        return
      }
      const seen = inView(scroll)
      const live = seen.some((s) => !s.scene.calm) || lookAt < 1
      if (live) govern(gap)
      if (!shifted && !again && now - lastDraw < 1000 / LEVELS[level].fps - 5) { if (live) wake(); return }
      if (!shifted && !again && !live) return
      const dt = Math.min(0.1, (now - lastDraw) / 1000)
      lastDraw = now
      clock += dt
      step(dt)
      draw()
      if (live || lookAt < 1) wake()
      note(meter.cpu, performance.now() - t0)
    }

    function wake() { if (!raf && ready && !document.hidden) raf = requestAnimationFrame(tick) }
    function refresh() { if (still()) stillLeft = 0; lastTick = performance.now(); wake() }

    const poll = async (g, list) => {
      const fast = g.getExtension('KHR_parallel_shader_compile')
      while (fast && list.some((p) => !g.getProgramParameter(p.p, fast.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 16))
      return list.every((p) => p.check())
    }
    let arrive
    const arrived = new Promise((r) => { arrive = r })

    const sparks = { scale: 1, canvas: null, gl: null, program: null, stale: true, live: null }
    function sparkSetup() {
      const c = sparks.canvas = document.createElement('canvas')
      c.width = c.height = 1
      c.setAttribute('aria-hidden', 'true')
      c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:40;pointer-events:none;display:none'
      document.body.append(c)
      const g = sparks.gl = c.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' })
      if (!g) return
      sparks.buffer = g.createBuffer()
      const p = compile(g, SPARK_VERT, SPARK_FRAG)
      return poll(g, [p]).then((fine) => { if (fine) sparks.program = p })
    }
    function burst(rect, colors, back) {
      if (still() || !ready || !gl || document.hidden) return false
      const g = sparks.gl, flying = sparks.live, way = back ? -1 : 1
      if (!g || !sparks.program) return false
      if (flying) {
        if (flying.landed && back) { setStars(landed.filter((x) => !flying.spots.includes(x))); flying.landed = false }
        flying.way = way
        return true
      }
      const cwCss = cw / dpr, chCss = ch / dpr
      g.pixelStorei(g.UNPACK_ALIGNMENT, 1)
      const load = (unit, name, format, kind, w, h, data) => {
        if (!sparks[name]) sparks[name] = g.createTexture()
        g.activeTexture(g.TEXTURE0 + unit)
        g.bindTexture(g.TEXTURE_2D, sparks[name])
        g.texImage2D(g.TEXTURE_2D, 0, format, w, h, 0, kind, g.UNSIGNED_BYTE, data)
        for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.NEAREST)
        for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE)
      }
      if (sparks.stale) load(0, 'letters', g.R8, g.RED, atlas.width, ch, atlas.pixels)
      sparks.stale = false
      load(1, 'mask', g.RG8, g.RG, cols, docRows, mask.data)
      const picture = colors && colors.data ? colors : null
      const list = picture ? null : (colors && colors.length ? colors : ['#ffd83b', '#15120a', '#e8321e']).map((c) => [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16) / 255))
      const nx = Math.max(1, Math.floor(rect.width / cwCss)), ny = Math.max(1, Math.floor(rect.height / chCss))
      const n = nx * ny
      const top = scrollY
      const spots = back ? landed.slice() : []
      if (!back && !light.matches) {
        const limit = Math.min(docRows, Math.floor((top + Math.min(vh * 0.62, 620)) / chCss)), from = Math.max(0, Math.floor(top / chCss))
        for (let tries = 0; tries < 900 && spots.length < 70; tries++) {
          const x = Math.floor(Math.random() * cols), y = from + Math.floor(Math.pow(Math.random(), 1.5) * (limit - from))
          if (mask.data[(y * cols + x) * 2] > 250 && !spots.some((s) => Math.abs(s[0] - x) < 4 && Math.abs(s[1] - y) < 2)) spots.push([x, y])
        }
      }
      const data = new Float32Array(n * 12)
      const every = Math.max(1, Math.floor(n / Math.max(1, spots.length)))
      for (let i = 0; i < n; i++) {
        const cx = i % nx, cy = Math.floor(i / nx), r = Math.random()
        const x = rect.left + cx * cwCss, y = rect.top + top + cy * chCss
        const spot = i % every === 0 ? spots[Math.floor(i / every)] : null
        const tx = spot ? spot[0] * cwCss : x + (Math.random() - 0.5) * 520, ty = spot ? spot[1] * chCss : y - 160 - Math.random() * 420
        let tint
        if (picture) { const k = (Math.floor((cy + 0.5) / ny * picture.height) * picture.width + Math.floor((cx + 0.5) / nx * picture.width)) * 4; tint = [picture.data[k] / 255, picture.data[k + 1] / 255, picture.data[k + 2] / 255] }
        else tint = list[Math.floor(Math.pow(r, 2.2) * list.length)]
        tint = tint.map((v) => 0.16 + v * 0.84)
        const late = (nx - cx) / nx * 0.10 + cy / ny * 0.22 + Math.random() * 0.12
        data.set([x, y, tx, ty, late, spot ? 1.25 + r * 0.35 : 0.75 + r * 0.55, Math.floor(atlas.count * (0.5 + Math.random() * 0.48)), r, tint[0], tint[1], tint[2], spot ? 1 : 0], i * 12)
      }
      g.bindBuffer(g.ARRAY_BUFFER, sparks.buffer)
      g.bufferData(g.ARRAY_BUFFER, data, g.STREAM_DRAW)
      for (let a = 0; a < 3; a++) { g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 4, g.FLOAT, false, 48, a * 16); g.vertexAttribDivisor(a, 1) }
      if (sparks.canvas.width === 1) {
        sparks.scale = Math.min(dpr, Math.sqrt(2e6 / (width * vh)))
        sparks.canvas.width = Math.round(width * sparks.scale)
        sparks.canvas.height = Math.round(vh * sparks.scale)
      }
      sparks.canvas.style.display = 'block'
      if (back) setStars([])
      sparks.live = { n, spots, way, center: [rect.left + rect.width / 2, rect.top + top + rect.height / 2], last: performance.now(), age: back ? 1.9 : 0, length: 1.9 }
      requestAnimationFrame(fly)
      return true
    }
    function fly(now) {
      const s = sparks.live, g = sparks.gl
      if (!s) return
      s.age += s.way * Math.min(0.1, Math.max(0, (now - s.last) / 1000))
      s.last = now
      const over = s.way > 0 ? s.age >= s.length : s.age <= 0
      if (s.way > 0 && !s.landed && s.age > s.length - 0.12) { s.landed = true; if (ready && mask) setStars(landed.concat(s.spots).slice(-140)); wake() }
      g.viewport(0, 0, sparks.canvas.width, sparks.canvas.height)
      g.clearColor(0, 0, 0, 0)
      g.clear(g.COLOR_BUFFER_BIT)
      if (over) {
        sparks.live = null
        sparks.canvas.style.display = 'none'
        sparks.canvas.width = sparks.canvas.height = 1
        return
      }
      const p = sparks.program
      g.useProgram(p.p)
      g.enable(g.BLEND)
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA)
      g.uniform4f(p.at('uScreen'), width, vh, scrollY, 0)
      g.uniform4f(p.at('uSize'), cw / dpr, ch / dpr, atlas.count, 0)
      g.uniform4f(p.at('uCellPx'), cw, ch, sparks.scale, sparks.canvas.height)
      g.uniform2f(p.at('uStep'), cw / dpr * sparks.scale, ch / dpr * sparks.scale)
      g.uniform1i(p.at('uAtlas'), 0)
      g.uniform1i(p.at('uMask'), 1)
      g.uniform3f(p.at('uCenter'), s.center[0], s.center[1], 0)
      g.uniform1f(p.at('uAge'), s.age)
      g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, s.n)
      requestAnimationFrame(fly)
    }

    async function prepare() {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, desynchronized: false, powerPreference: 'low-power' })
      if (!gl) { holder.remove(); arrive(false); return }
      meter.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
      programs = { pick: compile(gl, VERT, PICK), draw: compile(gl, VERT, DRAW) }
      const inWindow = (s) => { const r = s.el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 }
      const shown = sections.filter(inWindow)
      const building = Promise.all([poll(gl, Object.values(programs)), ...shown.map(build), reduce.matches || sparks.canvas ? null : sparkSetup()])
      const pause = () => new Promise((r) => setTimeout(r, 8))
      await pause()
      readPaper()
      grains = makeGrains()
      await pause()
      atlas = makeAtlas()
      await pause()
      measure()
      await pause()
      const boxes = textBoxes()
      await pause()
      readMask(boxes)
      if (!(await building)[0]) { holder.remove(); arrive(false); return }
      ready = true
      refresh()
      if (!sections.some((s) => s.program)) arrive(false)
      groundSoon(700)
      for (const waiting = sections.filter((s) => !s.program); waiting.length;) {
        if (!inWindow(waiting[0])) await new Promise((r) => setTimeout(r, 120))
        const at = Math.max(0, waiting.findIndex(inWindow))
        await build(waiting.splice(at, 1)[0])
        groundSoon(0)
        refresh()
      }
    }
    async function build(s) {
      const extra = s.scene.prepare ? s.scene.prepare(s, kit) : []
      const program = compile(gl, VERT, head(s.scene) + s.scene.frag)
      if (await poll(gl, [program, ...extra])) s.program = program
      s.stale = s.repaint = s.bare = true
    }
    const tint = (s) => palette((light.matches ? s.scene.day : s.scene.night)[theme] || (light.matches ? s.scene.day : s.scene.night).none, s.scene)

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ready = false; holder.style.opacity = '0' })
    canvas.addEventListener('webglcontextrestored', () => { cw = ch = cols = rows = 0; atlas = targets = mask = grains = null; meter.query = null; for (const s of sections) { s.program = null; s.maps = null }; prepare().catch(() => arrive(false)) })
    addEventListener('scroll', wake, { passive: true })
    addEventListener('resize', () => { dirtyLayout = true; refresh() })
    document.addEventListener('visibilitychange', refresh)
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { pointer.tx = e.clientX; pointer.ty = e.clientY + scrollY; pointer.on = 1 } }, { passive: true })
    reduce.addEventListener('change', refresh)
    light.addEventListener('change', () => { readPaper(); for (const s of sections) s.look = s.from = s.to = tint(s); lookAt = 1; dirtyLayout = true; bareGround = true; refresh() })
    const watcher = new ResizeObserver(() => { dirtyLayout = true; refresh() })

    const start = () => {
      document.body.prepend(holder)
      watcher.observe(document.body)
      prepare().catch(() => { holder.remove(); arrive(false) })
    }
    const warm = new Promise((go) => {
      setTimeout(go, 900)
      try {
        const url = URL.createObjectURL(new Blob(["postMessage(!!new OffscreenCanvas(1,1).getContext('webgl2'))"]))
        const w = new Worker(url)
        w.onmessage = w.onerror = () => { go(); setTimeout(() => { w.terminate(); URL.revokeObjectURL(url) }, 3000) }
      } catch { go() }
    })
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 50))
    const soon = () => requestAnimationFrame(() => warm.then(() => idle(start, { timeout: 300 })))
    if (document.readyState === 'complete') soon()
    else addEventListener('load', soon, { once: true })

    if (reduce.matches) arrive(false)

    return {
      ready: arrived,
      mount(el, name) {
        const scene = createWorld.scenes[name]
        scene.names = scene.names || [...COLORS, ...scene.colors]
        scene.values = scene.values || [...VALUES, ...(scene.scalars || [])]
        const s = { el, name, scene, top: 0, bottom: 0, r0: 0, r1: 0, stale: true }
        s.look = s.from = s.to = tint(s)
        sections.push(s)
        if (ready) build(s).then(() => { dirtyLayout = true; refresh() })
        return s
      },
      theme(id) {
        if (id === theme) return
        theme = id
        for (const s of sections) { s.from = s.look; s.to = tint(s) }
        lookAt = still() ? 0.999 : 0
        refresh()
      },
      snow(on) { snowTo = on ? 1 : 0; if (still()) { snowing = snowTo; snowCover = snowTo; for (const s of sections) s.repaint = true } refresh() },
      burst,
      keepClear(elements) { clear = [...elements]; dirtyMask = true; refresh() },
      ripple(x, y) { ripples.push({ x, y: y + scrollY, t: clock }); if (ripples.length > 4) ripples.shift(); refresh() },
      reset() { meter.cpu.length = meter.gpu.length = meter.gap.length = 0 },
      stats() {
        const middle = (l) => l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : 0
        const mean = (l) => l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0
        const px = canvas.width * canvas.height * 4
        return {
          ground: laying ? -1 : sections.filter((s) => s.bare || !s.program).length, level, fps: LEVELS[level].fps, still: still(), frames: meter.frames, cols, rows, cell: [cw, ch], samples: [cols * 2, rows * 3],
          cpu: +mean(meter.cpu).toFixed(3), cpuMax: +Math.max(0, ...meter.cpu).toFixed(3), gpu: +mean(meter.gpu).toFixed(4), gpuMiddle: +middle(meter.gpu).toFixed(4), cpuMiddle: +middle(meter.cpu).toFixed(3), gap: +mean(meter.gap).toFixed(1), parts: meter.parts, gpuMax: +Math.max(0, ...meter.gpu).toFixed(4),
          megabytes: +((px * 3 + cols * 2 * rows * 3 * 8 + cols * rows * 8 + cols * docRows * 10 + 524288) / 1048576).toFixed(1)
        }
      }
    }
  }
  window.createWorld.scenes = {}
}

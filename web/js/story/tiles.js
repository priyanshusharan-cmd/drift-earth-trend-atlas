// The picture on the home page: NASA's 16,200 grid cells drawn as instanced
// quads that travel between a globe, a map, a chart, yearly stripes and back
// to a globe. The whole thing is a function of one frame description, so it
// can be scrubbed in both directions.

import { mix } from "../palette.js";

export const RAMP = ["#053061", "#2166ac", "#4393c3", "#92c5de", "#d1e5f0", "#f7f7f7", "#fddbc7", "#f4a582", "#d6604d", "#b2182b", "#67001f"];
const unit = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const fromCss = (css) => (css[0] === "#" ? unit(css) : css.match(/\d+/g).map((v) => v / 255));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

function program(gl, vertex, fragment) {
  const make = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`);
    gl.compileShader(shader);
    return shader;
  };
  const p = gl.createProgram();
  const shaders = [make(gl.VERTEX_SHADER, vertex), make(gl.FRAGMENT_SHADER, fragment)];
  shaders.forEach((s) => gl.attachShader(p, s));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).join("") || gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}
function attribute(gl, location, data, size, divisor = 0) {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(location, divisor);
}

const WAKE = 0, DECADES = 1; // texture units

// Shared projection maths. A point is turned to face the viewer, then placed
// between its spot on the globe G (x, y, radius) and on the Equal Earth map F
// (x, y, scale). Far-side points start on the limb and peel outward.
const GEO = `
const float PI=3.141592653589793, TAU=6.283185307179586;
vec2 turn(vec2 ll,vec2 r){
  float lam=mod(ll.x+r.x+PI,TAU)-PI, cp=cos(ll.y), x=cos(lam)*cp, y=sin(lam)*cp, z=sin(ll.y), cd=cos(r.y), sd=sin(r.y);
  return vec2(atan(y,x*cd-z*sd),asin(clamp(z*cd+x*sd,-1.,1.)));
}
vec2 equalEarth(vec2 r){
  float l=asin(.8660254*sin(r.y)), a=l*l, b=a*a*a;
  return vec2(r.x*cos(l)/(.8660254*(1.340264-.243318*a+b*(.006251+.034164*a))), l*(1.340264-.081106*a+b*(.000893+.003796*a)));
}
vec2 place(vec2 r,float t,vec3 G,vec3 F){
  vec2 f=equalEarth(r), o=vec2(cos(r.y)*sin(r.x),sin(r.y));
  if(cos(r.y)*cos(r.x)<0.){ float n=length(o),w=clamp((n-.05)/.25,0.,1.); o=normalize(o/max(n,1e-6)*w+f/max(length(f),1e-6)*(1.-w)); }
  return mix(vec2(G.x+G.z*o.x,G.y-G.z*o.y),vec2(F.x+F.z*f.x,F.y-F.z*f.y),t);
}
// Keep a tile in one piece where it straddles the edge of the map.
vec2 seam(vec2 r,float ref){ if(r.x-ref>PI) r.x-=TAU; else if(ref-r.x>PI) r.x+=TAU; return r; }
// Each tile starts at its own moment, so a change crosses the screen as a wave.
float wave(float k,float delay,float spread){ float x=clamp(k*(1.+spread)-delay*spread,0.,1.); return x*x*x*(x*(x*6.-15.)+10.); }
`;

const TILE_VERTEX = `${GEO}
layout(location=0) in vec2 q;      // corner of the quad, -1 to 1
layout(location=1) in vec2 ll;     // cell centre, degrees
layout(location=2) in vec4 swarm;  // chart x, chart y, has a trend, random
layout(location=3) in vec4 stack;  // stripe x, y, width, height (0 to 1)
layout(location=4) in vec3 trendC;
layout(location=5) in vec3 yearC;
uniform float s, back, intro, time, era, other, rate, lens, lit, pick;
uniform vec2 res, rot;
uniform vec3 G0, F, G1, ramp[11];
uniform vec4 R, B;                 // chart box, stripes box
uniform sampler2D wake, dec;
out vec4 c;
float unit;

// A slow current. Tiles ride it whenever they travel.
vec2 flow(vec2 p){ p/=res.y; float a=p.x*5.1+time*.35, b=p.y*6.3-time*.27, k=(p.x+p.y)*9.2+time*.5; return vec2(-sin(a)*sin(b)*3.78+cos(k)*2.3,-cos(a)*cos(b)*3.06-cos(k)*2.3)*.2; }

// Move from P to T along the current, stretched into a streak on the way.
void fly(inout vec2 P,inout vec2 O,vec2 T,vec2 To,float e,float amp){
  if(e<=0.) return;
  if(e>=1.){ P=T; O=To; return; }
  vec2 base=mix(P,T,e), f=flow(base), d=(T-P)+f*res.y*amp*4.;
  float h=sin(PI*e), n=max(length(d),1e-3); d/=n;
  P=base+f*h*res.y*amp;
  O=mix(mix(O,To,e),d*q.x*clamp(n*.032,3.,30.)*unit+vec2(-d.y,d.x)*q.y*1.2*unit,smoothstep(0.,.45,h));
}
vec3 heat(float v){ float x=clamp(v/.4+5.,0.,10.); int i=int(min(x,9.)); return mix(ramp[i],ramp[i+1],x-float(i)); }

// Decade mean for this cell in degrees, and whether anyone measured it.
vec2 past(float t){
  int i=int(min(t,11.)), x=gl_InstanceID%180, y=gl_InstanceID/180;
  float f=smoothstep(.1,.9,t-float(i)), a=texelFetch(dec,ivec2(x,y+i*90),0).r*255., b=texelFetch(dec,ivec2(x,y+i*90+90),0).r*255.;
  float ma=step(254.5,a), mb=step(254.5,b);
  a=mix(a,b,ma); b=mix(b,a,mb);
  return vec2(mix(a,b,f)/254.*8.-4.,1.-mix(ma,mb,f));
}
void main(){
  unit=clamp(res.y/900.,.62,1.3);
  vec2 m=turn(radians(ll),rot); float z=cos(m.y)*cos(m.x); bool far=z<0.;

  // Globe to map.
  float t1=wave(clamp(s,0.,1.),abs(m.x)/PI*.8+swarm.w*.2,.7), ball=max(1.-t1,smoothstep(3.6,4.,s));
  vec2 r=seam(turn(radians(clamp(ll+q*mix(1.03,1.,ball),vec2(-999.,-89.9),vec2(999.,89.9))),rot),m.x);
  vec2 P=place(m,t1,G0,F), O=place(r,t1,G0,F)-P;
  float al=far?clamp(t1/.35,0.,1.):1., lift=sin(PI*t1);
  O*=1.-.4*lift; P+=flow(P)*lift*res.y*.05;

  // Arrival: tiles stream in and settle into the planet.
  if(intro<1.){
    vec2 to=P, Ot=O; P=vec2(res.x*(1.08+.5*swarm.w),res.y*(swarm.y*1.3-.15)); O=q*unit;
    float e0=wave(intro,fract(swarm.w*7.3)*.6+swarm.y*.4,1.1); fly(P,O,to,Ot,e0,.17); al*=smoothstep(0.,.06,e0);
  }
  // Map to chart, chart to stripes, stripes to globe.
  float e2=wave(clamp(s-1.,0.,1.),swarm.y,.9), e3=wave(clamp(s-2.,0.,1.),stack.x,1.2), e4=wave(clamp(s-3.,0.,1.),1.-stack.x*.7-swarm.w*.3,.9);
  vec2 g=place(m,0.,G1,F), Og=place(r,0.,G1,F)-g;
  fly(P,O,R.xy+swarm.xy*R.zw,q*max(1.4,R.w/180.*.86),e2,.09); al=mix(al,swarm.z,e2);
  fly(P,O,B.xy+(stack.xy+.5*stack.zw)*B.zw,q*stack.zw*.52*B.zw,e3,.13); al=mix(al,1.,e3);
  fly(P,O,g,Og,e4,.12); al=mix(al,far?0.:1.,e4);

  // The pointer's wake. On the first globe it turns tiles over to another
  // time; after that it nudges them.
  vec4 wk=textureLod(wake,P/res,0.); vec3 w=vec3(wk.r,(wk.gb-.50196)*2.);
  float over=smoothstep(.05,.95,w.x)*lens, trend=max(wave(rate,abs(m.x)/PI*.7+swarm.w*.3,.8),e2);
  vec2 when=past(over>.5?other:era);
  float face=abs(cos(PI*over));
  O.x*=mix(1.,face,1.-smoothstep(0.,.4,lift)); O*=mix(mix(.2,1.,when.y),1.,trend);
  vec2 centre=mix(G0.xy,G1.xy,step(3.,s));
  P+=(P-centre)*ball*.035*sin(PI*min(w.x,.5))*(1.+step(3.,s)*.6);
  P+=w.yz*res.y*.06*(1.-lens)*(1.-ball)*(1.-e3);
  O*=1.-ball*min(.5,.34/max(length(O),.1)); // the same hairline seam at any size

  P+=O;
  if(back<1.5&&(back>.5)!=far) al=0.; // 0: the near side, 1: the far side, 2: both
  gl_Position=al<.004?vec4(2.,2.,2.,1.):vec4(P.x/res.x*2.-1.,1.-P.y/res.y*2.,0.,1.);

  vec3 decade=mix(vec3(.76,.87,.93),heat(when.x),when.y);
  vec3 col=mix(mix(decade,trendC,trend),mix(yearC,trendC,e4),max(e3,e4));
  float sun=clamp(dot(vec3(cos(m.y)*sin(m.x),sin(m.y),z),normalize(vec3(-.5,.55,.75))),0.,1.);
  col*=mix(1.,mix(.66,1.04,sqrt(sun)),ball*mix(1.,.45,step(3.,s))*(intro<1.?intro:1.));
  if(pick>=0.&&e3>=1.&&e4<=0.&&abs(stack.x*126.-pick)>.5) col=mix(col,vec3(.016,.13,.25),.42);
  if(int(lit)==gl_InstanceID&&al>.5) col=mix(col,vec3(1.),.9);
  c=vec4(min(col,1.),al);
}`;

/**
 * data: { slope Int16, robust Uint8, decades Uint8, coast Int16 } plus
 * trendColor(cell) and yearColor(index) returning CSS colours.
 */
export function createTiles(gl, data, { trendColor, yearColor, years }) {
  const N = data.slope.length, ll = new Float32Array(N * 2), swarm = new Float32Array(N * 4), stack = new Float32Array(N * 4), trendC = new Float32Array(N * 3), yearC = new Float32Array(N * 3);
  // For the stripes, tiles are dealt into one column per year, west to east.
  const order = Array.from({ length: N }, (_, c) => c).sort((a, b) => (a % 180) - (b % 180) || a - b);
  const col = new Int32Array(N), row = new Int32Array(N), count = new Int32Array(years);
  order.forEach((c, i) => { col[c] = Math.floor((i * years) / N); row[c] = count[col[c]]++; });
  const yearRgb = Array.from({ length: years }, (_, i) => fromCss(yearColor(i)));
  for (let c = 0; c < N; c++) {
    const lat = 89 - 2 * Math.floor(c / 180), v = data.slope[c], ok = v > -32768, colour = trendColor(c);
    ll.set([-179 + 2 * (c % 180), lat], c * 2);
    swarm.set([ok ? (v / 1000 + 0.3) / 1.6 : 0.2, (90 - lat) / 180, ok ? 1 : 0, Math.random()], c * 4);
    stack.set([col[c] / years, row[c] / count[col[c]], 1 / years, 1 / count[col[c]]], c * 4);
    trendC.set(fromCss(colour ? (data.robust[c] ? colour : mix(colour, "#f6f9fa", 0.72)) : "#becbd1"), c * 3);
    yearC.set(yearRgb[col[c]], c * 3);
  }

  // The wake: a small grid the pointer stirs, read by every tile.
  const W = 96, H = 60, heat = new Float32Array(W * H), vx = new Float32Array(W * H), vy = new Float32Array(W * H), pixels = new Uint8Array(W * H * 4);
  const texture = (unitIndex, filter) => {
    gl.activeTexture(gl.TEXTURE0 + unitIndex);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  };
  texture(WAKE, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  texture(DECADES, gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 180, data.decades.length / 180, 0, gl.RED, gl.UNSIGNED_BYTE, data.decades);

  let last = null, still = true;
  function stir(dt, at, w, h, size) {
    if (!at && still) return;
    const fade = Math.exp(-dt / 0.75), slow = Math.exp(-dt / 0.3);
    let peak = 0;
    for (let i = 0; i < heat.length; i++) { heat[i] *= fade; vx[i] *= slow; vy[i] *= slow; if (heat[i] > peak) peak = heat[i]; }
    if (at) {
      const from = last || at, dx = at[0] - from[0], dy = at[1] - from[1], steps = Math.min(24, 1 + Math.floor(Math.hypot(dx, dy) / (size * 0.3)));
      for (let k = 1; k <= steps; k++) {
        const x = from[0] + (dx * k) / steps, y = from[1] + (dy * k) / steps, reach = size * 1.5;
        const x0 = Math.max(0, Math.floor(((x - reach) / w) * W)), x1 = Math.min(W - 1, Math.ceil(((x + reach) / w) * W));
        const y0 = Math.max(0, Math.floor(((y - reach) / h) * H)), y1 = Math.min(H - 1, Math.ceil(((y + reach) / h) * H));
        for (let j = y0; j <= y1; j++) {
          for (let i = x0; i <= x1; i++) {
            const d = Math.hypot(((i + 0.5) / W) * w - x, ((j + 0.5) / H) * h - y) / size, g = Math.exp(-(d ** 4)), n = j * W + i;
            if (g > heat[n]) heat[n] += (g - heat[n]) * (1 - Math.exp(-dt / 0.07));
            vx[n] = clamp(vx[n] + (dx / steps / size) * g * 0.9, -1, 1);
            vy[n] = clamp(vy[n] + (dy / steps / size) * g * 0.9, -1, 1);
          }
        }
      }
    }
    last = at;
    still = !at && peak < 0.004;
    for (let i = 0; i < heat.length; i++) { pixels[i * 4] = still ? 0 : heat[i] * 255; pixels[i * 4 + 1] = 128 + vx[i] * 127; pixels[i * 4 + 2] = 128 + vy[i] * 127; }
    gl.activeTexture(gl.TEXTURE0 + WAKE);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  }

  const tiles = program(gl, TILE_VERTEX, `in vec4 c; out vec4 o; void main(){ o=vec4(c.rgb*c.a,c.a); }`);
  // Air around the planet, brighter on the lit side, and dark sea under the tiles.
  const air = program(gl, `out vec2 p; uniform vec2 res; uniform vec3 G; void main(){ vec2 q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.; p=q*1.5; vec2 P=G.xy+q*1.5*G.z; gl_Position=vec4(P.x/res.x*2.-1.,1.-P.y/res.y*2.,0.,1.); }`,
    `in vec2 p; uniform vec3 tint,sea; uniform float al; out vec4 o; void main(){ float d=length(p), px=fwidth(d), disc=1.-smoothstep(1.-px*2.,1.,d), side=.35+.65*smoothstep(-.9,.9,dot(p/max(d,1e-4),normalize(vec2(-.6,-.7))));
      float glow=(exp(-max(d-1.,0.)*15.)*.55+exp(-max(d-1.,0.)*4.5)*.16)*side*(1.-disc)*smoothstep(1.5,1.2,d); o=vec4(tint*glow+sea*disc,max(disc,glow*.4))*al; }`);
  const coast = program(gl, `${GEO}
layout(location=0) in vec4 p; uniform float t,al; uniform vec2 res,rot,nudge; uniform vec3 G0,F; out float v;
void main(){ vec2 o=turn(radians(p.zw),rot), r=seam(turn(radians(p.xy),rot),o.x); vec2 P=place(r,t,G0,F)+nudge;
  v=al*(cos(r.y)*cos(r.x)<0.?clamp(t/.35-.3,0.,1.):1.); gl_Position=vec4(P.x/res.x*2.-1.,1.-P.y/res.y*2.,0.,1.); }`,
  `in float v; uniform vec3 ink; out vec4 o; void main(){ o=vec4(ink*v,v); }`);

  const bareVao = gl.createVertexArray(), tileVao = gl.createVertexArray(), coastVao = gl.createVertexArray();
  gl.bindVertexArray(tileVao);
  attribute(gl, 0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2);
  [[ll, 2], [swarm, 4], [stack, 4], [trendC, 3], [yearC, 3]].forEach(([d, size], i) => attribute(gl, i + 1, d, size, 1));
  const segments = data.coast.length / 4, points = new Float32Array(segments * 8);
  for (let i = 0; i < segments; i++) {
    const [x0, y0, x1, y1] = Array.from(data.coast.subarray(i * 4, i * 4 + 4), (v) => v / 100), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    points.set([x0, y0, mx, my, x1, y1, mx, my], i * 8);
  }
  gl.bindVertexArray(coastVao);
  attribute(gl, 0, points, 4);
  const ramp = new Float32Array(RAMP.flatMap(unit));

  /** f: { w, h, s, era, other, rate, lens, intro, time, rot, globe, flat, chart, stripes, end, lit, pick } */
  function draw(f) {
    const { s } = f, rot = f.rot.map((d) => (d * Math.PI) / 180);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const sky = (G, al, tint, sea) => {
      if (al <= 0.01) return;
      gl.useProgram(air.p); gl.bindVertexArray(bareVao);
      gl.uniform2f(air.u.res, f.w, f.h); gl.uniform3fv(air.u.G, G); gl.uniform1f(air.u.al, al); gl.uniform3fv(air.u.tint, tint); gl.uniform3fv(air.u.sea, sea);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    sky(f.globe, f.intro ** 3 * clamp(1 - s * 6), [0.55, 0.82, 1], [0.05, 0.2, 0.36]);
    sky(f.end, clamp((s - 3.7) * 3.4), [1, 0.5, 0.36], [0.42, 0.06, 0.11]);

    gl.useProgram(tiles.p); gl.bindVertexArray(tileVao);
    const { u } = tiles;
    for (const k of ["s", "era", "other", "rate", "lens", "intro", "time", "lit", "pick"]) gl.uniform1f(u[k], f[k]);
    gl.uniform2f(u.res, f.w, f.h); gl.uniform2fv(u.rot, rot);
    gl.uniform3fv(u.G0, f.globe); gl.uniform3fv(u.F, f.flat); gl.uniform3fv(u.G1, f.end); gl.uniform4fv(u.R, f.chart); gl.uniform4fv(u.B, f.stripes);
    gl.uniform1i(u.wake, WAKE); gl.uniform1i(u.dec, DECADES); gl.uniform3fv(u["ramp[0]"], ramp);
    // Far tiles only show while the planet is opening or closing. Resting scenes need one pass.
    const passes = (s > 0 && s < 1) || (s > 3 && s < 4) ? [1, 0] : s >= 1 && s <= 3 ? [2] : [0];
    for (const back of passes) { gl.uniform1f(u.back, back); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N); }

    const shore = (t, G, al, ink) => {
      if (al <= 0.01) return;
      gl.useProgram(coast.p); gl.bindVertexArray(coastVao);
      gl.uniform1f(coast.u.t, t); gl.uniform1f(coast.u.al, al); gl.uniform2f(coast.u.res, f.w, f.h); gl.uniform2fv(coast.u.rot, rot);
      gl.uniform3fv(coast.u.G0, G); gl.uniform3fv(coast.u.F, f.flat); gl.uniform3fv(coast.u.ink, ink);
      // WebGL lines are one pixel wide; four nudged passes make them readable.
      for (const [x, y] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) { gl.uniform2f(coast.u.nudge, x, y); gl.drawArrays(gl.LINES, 0, segments * 2); }
    };
    const open = clamp(s) ** 2 * (3 - 2 * clamp(s));
    shore(open, f.globe, 0.75 * Math.max(clamp(1 - s * 14) * clamp(f.intro * 5 - 4), clamp((s - 0.93) * 15) * clamp(1 - (s - 1) * 8)), [0.02, 0.13, 0.25]);
    shore(0, f.end, 0.7 * clamp((s - 3.75) * 4), [0.25, 0, 0.06]);
  }
  return { draw, stir };
}

// The same projections in JavaScript, for labels and for reading a tile.
const RAD = Math.PI / 180;
export function equalEarth(lon, lat) {
  const l = Math.asin(0.8660254 * Math.sin(lat * RAD)), a = l * l, b = a * a * a;
  return [(lon * RAD * Math.cos(l)) / (0.8660254 * (1.340264 - 0.243318 * a + b * (0.006251 + 0.034164 * a))), l * (1.340264 - 0.081106 * a + b * (0.000893 + 0.003796 * a))];
}
/** Longitude and latitude under a point on the map, or null. */
export function fromMap([x, y], [cx, cy, k]) {
  const Y = (cy - y) / k;
  let lo = -90, hi = 90;
  if (Y > equalEarth(0, 90)[1] || Y < equalEarth(0, -90)[1]) return null;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (equalEarth(0, mid)[1] < Y) lo = mid; else hi = mid; }
  const lat = (lo + hi) / 2, lon = (x - cx) / k / equalEarth(1, lat)[0];
  return Math.abs(lon) <= 180 ? [lon, lat] : null;
}
/** Longitude and latitude under a point on the globe, or null. */
export function fromGlobe([x, y], [cx, cy, r], [rl, rp]) {
  const X = (x - cx) / r, Y = (cy - y) / r, q = 1 - X * X - Y * Y;
  if (q < 0.01) return null;
  const Z = Math.sqrt(q), cd = Math.cos(rp * RAD), sd = Math.sin(rp * RAD);
  const lat = Math.asin(clamp(Y * cd - Z * sd, -1, 1)) / RAD, lon = Math.atan2(X, Z * cd + Y * sd) / RAD - rl;
  return [((((lon + 180) % 360) + 360) % 360) - 180, lat];
}
export const cellAt = ([lon, lat]) => clamp(Math.floor((90 - lat) / 2), 0, 89) * 180 + clamp(Math.floor((lon + 180) / 2), 0, 179);
export const cellCentre = (c) => [-179 + 2 * (c % 180), 89 - 2 * Math.floor(c / 180)];

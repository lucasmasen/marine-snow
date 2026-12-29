// GLSL for the underwater look. Light in water is the whole picture down here, so it is modelled
// physically: every colour channel is absorbed at its own rate (red dies within a few metres),
// lamps fall off with the square of distance, and the beams light up the water they pass through.

export const NUM_LAMPS = 3;

// Shared by every material that has to light itself from the sub's lamps.
export const LAMP_GLSL = /* glsl */ `
#define NL ${NUM_LAMPS}
uniform vec3 uLampPos[NL];
uniform vec3 uLampDir[NL];
uniform vec3 uLampCol[NL];
uniform vec2 uLampCone[NL];
uniform vec3 uExt;
uniform vec3 uAbs;
uniform float uScat;
uniform vec3 uAmbE;

// Irradiance arriving at world point p from the lamps, after the water has taken its share.
vec3 lampE(vec3 p) {
  vec3 e = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    vec3 L = p - uLampPos[i];
    float r2 = dot(L, L);
    float r = sqrt(r2);
    float s = smoothstep(uLampCone[i].x, uLampCone[i].y, dot(L / r, uLampDir[i]));
    e += uLampCol[i] * (s / (r2 + 0.08)) * exp(-uExt * r);
  }
  return e;
}
// Same, with the surface facing taken into account (n = unit normal).
vec3 lampEN(vec3 p, vec3 n, float wrap) {
  vec3 e = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    vec3 L = p - uLampPos[i];
    float r2 = dot(L, L);
    float r = sqrt(r2);
    vec3 Ln = L / r;
    float s = smoothstep(uLampCone[i].x, uLampCone[i].y, dot(Ln, uLampDir[i]));
    float ndl = clamp((dot(n, -Ln) + wrap) / (1.0 + wrap), 0.0, 1.0);
    e += uLampCol[i] * (s * ndl / (r2 + 0.08)) * exp(-uExt * r);
  }
  return e;
}
`;

// The light the water itself sends to the eye. The water pass lays it over everything it has a depth for;
// whatever is drawn after that pass, and stands in the way of the water behind it, has to put back the
// part that is in front of it, or it shows as a black cut-out at any distance.
// The forward lobe of the water's scattering, for placing samples of the lamp glow (lampVeil, below): how
// sharp it is, how far off the line to the eye a ray may start and still get samples placed by it (radians),
// and how many.
export const LOBE = { g: 0.85, reach: 0.9, steps: 4 };
export const lobeWidth2 = (g = LOBE.g) => (1 - g) * (1 - g) / g;      // the lobe falls to a third of its peak this many radians squared off the line

export const VEIL_GLSL = /* glsl */ `
#define LOBE_G ${LOBE.g.toFixed(4)}
#define LOBE2 ${lobeWidth2().toFixed(7)}
#define LOBE ${Math.sqrt(lobeWidth2()).toFixed(7)}
#define LOBE_REACH ${LOBE.reach.toFixed(4)}
#define LOBE_STEPS ${LOBE.steps.toFixed(1)}
uniform float uLampBack[NL];
uniform vec3 uEd;        // sunlight reaching the camera's depth
uniform vec3 uKd;        // how fast it fades per metre here
uniform vec3 uSunDir;
uniform float uRays;     // strength of sun shafts (0 below ~80 m)
uniform float uMarch;
uniform float uSteps;

float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566371 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
vec3 sunUnderWater() { vec2 sh = uSunDir.xz / 1.333; return vec3(sh.x, sqrt(1.0 - dot(sh, sh)), sh.y); }      // where the sun appears from under water

// The stretch of a view ray that lies inside a lamp's cone: x = start, y = end (end < start = miss).
vec2 coneSpan(vec3 co, vec3 d, vec3 A, float c, float tmax) {
  float dA = dot(d, A), cA = dot(co, A);
  float c2 = c * c;
  float qa = dA * dA - c2;
  float qb = dA * cA - c2 * dot(d, co);
  float qc = cA * cA - c2 * dot(co, co);
  bool inside = cA > 0.0 && qc > 0.0;
  if (abs(qa) < 1e-5) return vec2(0.0, tmax);
  float disc = qb * qb - qa * qc;
  if (disc <= 0.0) return inside ? vec2(0.0, tmax) : vec2(1.0, 0.0);
  float sq = sqrt(disc);
  float ta = (-qb - sq) / qa, tb = (-qb + sq) / qa;
  if (ta > tb) { float x = ta; ta = tb; tb = x; }
  bool va = cA + ta * dA > 0.0;
  bool vb = cA + tb * dA > 0.0;
  float t0 = 0.0, t1 = tmax;
  if (inside) {
    t1 = (va && ta > 0.0) ? ta : ((vb && tb > 0.0) ? tb : tmax);
  } else if (va && vb) {
    t0 = ta; t1 = tb;
  } else if (va || vb) {
    float tr = va ? ta : tb;
    if (dA > 0.0) t0 = tr; else t1 = tr;
  } else {
    return vec2(1.0, 0.0);
  }
  return vec2(max(t0, 0.0), min(t1, tmax));
}

// Sunlight scattered into the first dist metres of a line of sight. Closed form for an exponentially
// fading light field. Sea water scatters mostly forward, so light knocked off its path is rarely lost
// to the eye: the glow of the water fades at close to the absorption rate, not the beam rate. Sideways
// scattering is weak, which is why the water is far darker level with you than above you.
vec3 seaVeil(vec3 rd, float dist) {
  vec3 k = max(uAbs + 0.18 * uScat - uKd * rd.y, vec3(0.012));
  float up = max(rd.y, 0.0);
  float glare = hg(dot(rd, sunUnderWater()), 0.78) * uRays;
  vec3 Linf = uScat * uEd * (0.030 * (1.0 + 1.6 * up * up) + 0.30 * glare) / k;
  return Linf * (1.0 - exp(-k * dist));
}

// What one point of a line of sight sends to the eye from one lamp, per radian of the angle th at the
// lamp between that point and the point of the line nearest the lamp. op = from the eye to where the
// beam's edges would meet, delta = how far along the line its nearest point is, D = how far off it is.
vec3 beamAt(vec3 rd, vec3 op, float delta, float D, float th, vec3 ldir, vec2 cone) {
  float tt = D * tan(th);
  float t = delta + tt;
  vec3 L = rd * t - op;
  float r2 = dot(L, L);
  float r = sqrt(r2);
  vec3 Ln = L / r;
  float s = smoothstep(cone.x, cone.y, dot(Ln, ldir));
  if (s <= 0.0) return vec3(0.0);
  float ct = dot(Ln, -rd);
  float ph = 0.95 * hg(ct, LOBE_G) + 0.05 * hg(ct, -0.20);
  return (s * ph * (D * D + tt * tt) / (r2 + 0.0004)) * exp(-uExt * (r + t));
}

// Lamp beams: the light the water scatters toward the eye from the first dist metres of a line of sight
// that starts at ro. Samples are spaced evenly in angle as seen from each lamp (equi-angular), which
// cancels the 1/r^2 spike next to the lamp. j, 0 to 1, shifts them: noise where there is a pixel to
// hide it in, a half where there is not.
// A beam leaves through a pane of glass, so it starts as wide as the glass, not at a point: its
// edges are drawn from a point a little way behind the pane, and only water in front of the pane is lit.
vec3 lampVeil(vec3 ro, vec3 rd, float dist, float j) {
  float tmax = min(dist, uMarch);
  vec3 acc = vec3(0.0);
  for (int l = 0; l < NL; l++) {
    vec3 lc = uLampCol[l];
    if (lc.r + lc.g + lc.b <= 0.0) continue;
    vec3 pane = uLampPos[l] - ro;
    vec3 op = pane - uLampDir[l] * uLampBack[l];
    float delta = dot(op, rd);
    float D = length(op - rd * delta) + 0.015;
    vec2 span = coneSpan(-op, rd, uLampDir[l], uLampCone[l].x, tmax);
    float along = dot(rd, uLampDir[l]), ahead = -dot(pane, uLampDir[l]);      // ahead + t * along: how far in front of the pane the ray is at t
    if (abs(along) < 1e-5) { if (ahead < 0.0) continue; }
    else if (along > 0.0) span.x = max(span.x, -ahead / along);
    else span.y = min(span.y, -ahead / along);
    if (span.y <= span.x) continue;
    float thA = atan((span.x - delta) / D);
    float thB = atan((span.y - delta) / D);
    float jl = fract(j + float(l) * 0.618034);
    // Water throws light forward. Looking toward a lamp, nearly all of what comes back comes from the few
    // degrees of that angle where the lamp's light is still heading for the eye. Evenly spaced samples land
    // on that sliver or miss it, pixel by pixel, and the glow round a lamp came out hatched like a
    // newspaper photograph. So where a ray has that sliver in it, a few more samples are placed by the
    // shape of the forward lobe, and every sample is weighed by how likely either way of placing was to
    // put one there (the balance heuristic): the same light on average, without the grain.
    float fA = thA + 1.5707963, fB = thB + 1.5707963;      // the angle off "straight at the eye"
    float FA = fA / sqrt(LOBE2 + fA * fA), FB = fB / sqrt(LOBE2 + fB * fB);
    float more = fA < LOBE_REACH ? LOBE_STEPS : 0.0;
    float even = uSteps / (thB - thA);
    float lobe = more * LOBE2 / max(FB - FA, 1e-6);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      if (float(i) >= uSteps) break;
      float th = mix(thA, thB, (float(i) + jl) / uSteps);
      float f = th + 1.5707963;
      sum += beamAt(rd, op, delta, D, th, uLampDir[l], uLampCone[l]) / (even + lobe * pow(LOBE2 + f * f, -1.5));
    }
    if (more > 0.0) {
      float j2 = fract(jl + 0.4142136);
      for (int i = 0; i < int(LOBE_STEPS); i++) {
        float F = mix(FA, FB, (float(i) + j2) / LOBE_STEPS);
        float f = LOBE * F / sqrt(max(1.0 - F * F, 1e-6));
        sum += beamAt(rd, op, delta, D, f - 1.5707963, uLampDir[l], uLampCone[l]) / (even + lobe * pow(LOBE2 + f * f, -1.5));
      }
    }
    acc += lc * sum / D;
  }
  return max(acc, vec3(0.0)) * uScat;
}
`;

// Manual depth test for things drawn after the water pass (particles, jellies, glows).
export const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform vec2 uNearFar;
float sceneViewZ() {
  float d = texture2D(tDepth, gl_FragCoord.xy / uRes).x;
  return (uNearFar.x * uNearFar.y) / ((uNearFar.y - uNearFar.x) * d - uNearFar.y);
}
`;

export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// ---- the water itself -------------------------------------------------------------------
export const WATER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uFrame;
varying vec2 vUv;
${LAMP_GLSL}
${VEIL_GLSL}

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  vec3 scene = texture2D(tColor, vUv).rgb;
  float z = texture2D(tDepth, vUv).x;
  vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  v /= v.w;
  float dist = length(v.xyz);
  vec3 rd = normalize((uCamWorld * vec4(v.xyz / dist, 0.0)).xyz);
  if (z >= 0.9999995) dist = 3000.0;
  vec3 p = uCamPos + rd * dist;

  // Lit surfaces already carry the lamp-to-surface loss; this is the surface-to-eye leg.
  vec3 col = scene * exp(-uExt * dist);

  // the water's own light, from the sun and from the lamps, along the whole line of sight
  vec3 sunW = sunUnderWater();
  float glare = hg(dot(rd, sunW), 0.78) * uRays;
  col += seaVeil(rd, dist);
  col += lampVeil(uCamPos, rd, dist, ign(gl_FragCoord.xy + uFrame * 5.588238));

  // Sun shafts near the surface. Waves focus the sunlight into sheets that hang in the water along
  // the sun's direction. Each sheet pattern here is one sinusoid across the surface, and the light
  // such a pattern adds along the eye's ray has an exact sum, so nothing is marched and nothing is
  // noisy. A ray that runs along a sheet stays in its light; a ray that cuts across many sheets
  // averages them away. That is why shafts fan out from the sun and fade to the side of it. (The
  // first version stepped ten times along the ray through a pattern eight metres wide, and showed
  // nothing at all.)
  vec3 shafts = vec3(0.0);
  if (uRays > 0.0) {
    float d0 = max(-uCamPos.y, 0.0);
    vec2 slope = sunW.xz / sunW.y;
    vec2 m = rd.xz - slope * rd.y;            // how fast the foot of the sunbeam through the ray's point slides over the surface
    vec2 s0 = uCamPos.xz + slope * d0;
    float sg = max(uExt.g - uKd.g * rd.y, 0.03);
    float T = min(rd.y > 0.001 ? min(dist, d0 / rd.y) : dist, 80.0);
    float eT = exp(-sg * T);
    float sum = 0.0, wide = 0.0, kk = 1.6;
    for (int i = 0; i < 20; i++) {
      float fi = float(i);
      float ang = fi * 2.399963 + 0.4 * sin(uTime * 0.17 + fi * 1.9);
      vec2 kv = vec2(cos(ang), sin(ang)) * kk;
      float kap = dot(kv, m);
      float th = dot(kv, s0) + uTime * 0.6 * sqrt(9.81 * kk) + fi * 4.1;
      float thT = th + kap * T;
      float amp = pow(kk, -0.2) / (1.0 + 0.00025 * kk * kk * d0 * d0);      // fine shafts blur out first on the way down
      amp *= 0.65 + 0.35 * sin(dot(vec2(-kv.y, kv.x), m) * (3.0 / kk) + fi * 2.3 + uTime * 0.3);      // no sheet is evenly lit along its length
      float one = amp * ((sg * cos(th) - kap * sin(th)) - eT * (sg * cos(thT) - kap * sin(thT))) / (sg * sg + kap * kap);
      one = max(one, 0.35 * one);      // focused light makes thin bright sheets with wide dim gaps between, not thin dark ones
      sum += one;
      wide += one / (1.0 + 0.1 * kk * kk);
      kk *= 1.17;
    }
    // toward the sun every shaft shows; to the side and behind, only the broad ones, and faintly
    float side = 0.02 * uRays * smoothstep(-0.2, 0.6, dot(rd, sunW));      // on the sun's side of the sky they carry well off the glare
    shafts = uScat * uEd * (((0.30 * glare + side) * sum + 0.012 * uRays * wide) * 0.6);
  }
  col += shafts;
  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// ---- bloom ------------------------------------------------------------------------------
export const BLOOM_DOWN_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
vec3 pre(vec3 c) {
  // one pixel that is not a number would be smeared into a black square by every level below
  if (!(c.r + c.g + c.b < 1.0e30)) return vec3(0.0);
  if (uThreshold <= 0.0) return c;
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + 0.5 * uThreshold, 0.0, uThreshold);
  soft = soft * soft / (2.0 * uThreshold + 1e-5);
  return c * max(soft, br - uThreshold) / max(br, 1e-5);
}
void main() {
  vec2 t = uTexel;
  vec3 a = pre(texture2D(tSrc, vUv + t * vec2(-2.0, 2.0)).rgb);
  vec3 b = pre(texture2D(tSrc, vUv + t * vec2(0.0, 2.0)).rgb);
  vec3 c = pre(texture2D(tSrc, vUv + t * vec2(2.0, 2.0)).rgb);
  vec3 d = pre(texture2D(tSrc, vUv + t * vec2(-2.0, 0.0)).rgb);
  vec3 e = pre(texture2D(tSrc, vUv).rgb);
  vec3 f = pre(texture2D(tSrc, vUv + t * vec2(2.0, 0.0)).rgb);
  vec3 g = pre(texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb);
  vec3 h = pre(texture2D(tSrc, vUv + t * vec2(0.0, -2.0)).rgb);
  vec3 i = pre(texture2D(tSrc, vUv + t * vec2(2.0, -2.0)).rgb);
  vec3 j = pre(texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb);
  vec3 k = pre(texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb);
  vec3 l = pre(texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb);
  vec3 m = pre(texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb);
  vec3 o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(o, 1.0);
}
`;

export const BLOOM_UP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 o = texture2D(tSrc, vUv).rgb * 4.0;
  o += (texture2D(tSrc, vUv + vec2(t.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(t.x, 0.0)).rgb
      + texture2D(tSrc, vUv + vec2(0.0, t.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  o += texture2D(tSrc, vUv + t).rgb + texture2D(tSrc, vUv - t).rgb
     + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv + vec2(-t.x, t.y)).rgb;
  gl_FragColor = vec4(o / 16.0, 1.0);
}
`;

// ---- final image: exposure, film response, the viewport you are looking through ----------
export const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tBloom;
uniform float uExposure;
uniform float uBloom;
uniform float uTime;
uniform float uAspect;
uniform float uPort;      // 1 = looking out through the dome, 0 = outside camera
uniform float uFlash;
uniform float uFade;      // 0..1 fade to black
uniform float uGrain;
uniform vec3 uWB;       // the eye's colour adaptation to the light it is living in
uniform mat3 uAdapt;    // the eye settling toward the light it is in: worked on cone signals (see ocean.adaptationMatrix)
uniform float uGuard;   // how much of that is lamp light (0 in daylight, 1 in the dark)
varying vec2 vUv;

vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main() {
  vec2 c = vUv - 0.5;
  vec2 cc = c * vec2(uAspect, 1.0);
  float r = length(cc);
  // A thick acrylic dome bends the edge of the picture slightly and spreads the colours there.
  // The spread is a smear through the spectrum, red to blue, not three separate pictures: a bright
  // speck near the rim gets a short coloured edge. (Drawn as three pictures, one each for red,
  // green and blue, every speck near the rim came apart into three coloured dots.)
  float bend = uPort * 0.035 * r * r;
  vec2 uvG = 0.5 + c * (1.0 - bend);
  vec3 col = vec3(0.0), wsum = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float t = (float(i) + 0.5) / 6.0;                                  // 0 = the red end, 1 = the blue end
    vec3 w = max(1.0 - abs(t - vec3(0.17, 0.5, 0.83)) * 3.0, 0.0);     // how much of each colour this step carries
    col += texture2D(tColor, 0.5 + c * (1.0 - bend * mix(1.09, 0.91, t))).rgb * w;
    wsum += w;
  }
  col /= wsum;
  col += texture2D(tBloom, uvG).rgb * uBloom;
  col *= uExposure * uWB;
  vec3 seen = max(uAdapt * col, vec3(0.0));
  // Under the lamps the eye only forgives the water its blue-green; it does not paint things pink.
  // Red may rise as far as the green and no further (grey haze stays grey, a float that had gone
  // green comes back to yellow), and what was red already stays as red as it was.
  seen.r = mix(seen.r, min(seen.r, max(col.r, seen.g)), uGuard);
  col = seen;
  col += uFlash * vec3(0.9, 0.95, 1.0);
  col = aces(col);
  // vignette: the rim of the viewport, or the lens outside
  float vig = smoothstep(0.62, 1.34, r * mix(1.0, 1.22, uPort));
  col *= 1.0 - vig * mix(0.45, 0.66, uPort);
  col = toSRGB(col);
  float n = hash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5;
  col += n * uGrain * (0.035 - 0.02 * dot(col, vec3(0.33)));
  col += (hash(gl_FragCoord.xy * 1.7 + 11.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col * (1.0 - uFade), 1.0);
}
`;

// ---- marine snow ------------------------------------------------------------------------
export const SNOW_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uCamPos;
uniform float uBox;
uniform float uTime;
uniform float uPx;
uniform float uDensity;
uniform float uSpark;
uniform float uExpose;
uniform float uStreak;   // 0..1: how fast the water is going by (the quick dive's falls)
uniform vec3 uFlow;
uniform vec4 uHull;      // the pressure sphere: its centre, and its radius
uniform vec4 uWake[4];   // what is swimming by: its middle, and how thick it is (0: nothing there)
uniform vec4 uWakeAt[4]; // the way it is going, and half its length
varying vec3 vCol;
varying float vViewZ;
varying vec2 vSoft;      // how far out of focus the flake is, and how much of its own shape shows
varying vec4 vShape;     // cos and sin of its lean, how much longer it is than wide, and a number of its own
${LAMP_GLSL}
void main() {
  float w = aSeed.w;
  vec3 drift = vec3(sin(uTime * 0.13 + w * 40.0) * 0.22, -uTime * 0.010 * (0.4 + w), cos(uTime * 0.11 + w * 31.0) * 0.22);
  vec3 p = aSeed.xyz * uBox + drift + uFlow;
  p = mod(p - uCamPos + uBox * 0.5, uBox) - uBox * 0.5 + uCamPos;
  // An animal going through it: the water makes way round the body and closes again behind, the flakes that were in its
  // way are carried round it, and those along its flanks are drawn after it.
  vec3 pull = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float thick = uWake[i].w;
    if (thick <= 0.0) continue;
    vec3 way = uWakeAt[i].xyz, rel = p - uWake[i].xyz;
    float l = dot(rel, way), h = uWakeAt[i].w;
    vec3 q = rel - way * l;
    float r = length(q) + 1e-4, past = max(l - h, 0.0) + max(-h - l, 0.0) * 0.45;      // (it lasts longer behind it than it reaches ahead)
    float full = exp(-(past * past) / (thick * thick * 4.0)), near = r / thick;
    p += q / r * (sqrt(r * r + thick * thick * 2.6 * exp(-near * near * 0.2)) - r) * full;
    // (far from a big one the water is hardly stirred: if all of it leaned at once it would look like the window tipping)
    float off = max(r - thick, 0.0);
    pull += way * exp(-max(near * near * 0.035, off * off * 0.1)) * full;
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float d = length(mv.xyz);
  // Most of it is specks a millimetre or two across. One flake in fifty is a real aggregate, a ragged
  // clump or a string of mucus up to a few centimetres long: the ones the eye picks out as they go by.
  float clump = smoothstep(0.98, 1.0, w);
  float size = mix(0.0009, 0.0065, w * w * w * w) + 0.012 * clump * clump;
  float truePx = uPx * size * 2.0 / max(-mv.z, 0.04);
  float blur = smoothstep(1.4, 0.12, d);
  // The snow is in the sea, not in the cabin: none of it inside the sphere the crew sit in.
  float outside = smoothstep(uHull.w, uHull.w + 0.06, distance(p, uHull.xyz));
  // Lamps off in the dark: a few of the specks are living plankton, and the ones the sub's passing
  // disturbs answer with a blink of blue light. Brightness is set against the camera's exposure,
  // the way a dark-adapted eye would see it.
  float pick = step(fract(w * 53.7 + aSeed.y * 19.3), 0.12 * uSpark);       // the faster the sub, the more of them
  float ph = fract(uTime * (0.2 + 0.3 * aSeed.x) + aSeed.z * 23.0);
  float blink = pick * smoothstep(0.0, 0.015, ph) * smoothstep(0.16, 0.03, ph);
  float nearSub = smoothstep(6.0, 0.8, d);
  float spark = blink * nearSub * outside;
  // A flake is a clump or a string of mucus and dead plankton, not a ball. Each has its own length and
  // its own lean, and turns over as it sinks, so it shows now its length and now its end. One too
  // small or too far out of focus to show a shape is a round speck, and so is a spark.
  float longest = 1.0 + 2.4 * pow(fract(w * 91.7 + aSeed.y * 13.3), 2.5);
  float turned = 0.55 + 0.45 * sin(uTime * (0.15 + 0.3 * fract(w * 61.3 + aSeed.z * 3.7)) + aSeed.x * 40.0);
  float shows = smoothstep(2.0, 4.5, truePx * sqrt(longest)) * (1.0 - blur) * (1.0 - step(0.001, spark));
  float stretch = 1.0 + (longest - 1.0) * turned * shows;
  float lean = aSeed.z * 6.2832 + uTime * (fract(w * 17.3 + aSeed.x * 5.1) - 0.5) * 0.6;
  vec2 along = vec2(cos(lean), sin(lean));
  float drawPx = clamp(truePx * sqrt(stretch) + blur * 16.0, 1.4, 54.0);
  float energy = (truePx * truePx * stretch) / (drawPx * drawPx);
  // Falling fast, the eye cannot hold a flake still: each is drawn out up the glass, along the way the
  // water goes by, by as far as it travels in the instant the eye takes it in. The same light is spread
  // along the streak, so a streak is dimmer than the speck it was.
  float run = uStreak * min(uPx * 0.11 / max(-mv.z, 0.35), 130.0);
  if (run > 0.5) {
    float wide = drawPx / stretch, reach = drawPx + run * (1.0 + 1.6 * min(length(pull), 1.0));      // (and drawn out longer beside it)
    float k = smoothstep(0.5, 6.0, run);
    // up the glass, and bent to lie along whatever is swimming by (a streak has no front or back: the end of it that is up
    // is taken; and a point's own picture is counted from its top down)
    vec2 by = (viewMatrix * vec4(pull, 0.0)).xy * 2.6;
    by = vec2(0.0, 1.0) + by * clamp(2.5 * by.y / (length(by) + 1e-4), -1.0, 1.0);      // (little by little, for one that turns through the level)
    along = normalize(mix(along, normalize(vec2(by.x, -by.y)), k) + vec2(1e-4));
    energy *= pow(drawPx / reach, 0.5);      // (an eye follows a moving point a little: it keeps more than its share)
    stretch = reach / wide;
    drawPx = reach;
    shows *= 1.0 - k;
  }
  vShape = vec4(along, stretch, fract(w * 29.3 + aSeed.z * 7.7));
  drawPx *= 1.0 + 0.3 * shows;          // room for a ragged outline, which only ever cuts in
  vec3 e = lampE(p) + uAmbE * 0.35;
  float fadeEdge = smoothstep(uBox * 0.5, uBox * 0.38, d);
  float on = step(fract(w * 7.31 + aSeed.x * 3.1), uDensity) * outside;
  // most of it is pale fluff; some is denser and browner
  vec3 stuff = mix(vec3(0.58, 0.50, 0.38), vec3(1.0), smoothstep(0.0, 0.5, fract(w * 43.1 + aSeed.y * 9.7)));
  // and a big loose clump is mostly water: it does not shine like a solid grain
  vCol = e * stuff * 0.21 * (1.0 - 0.5 * clump) * energy * exp(-uExt * d) * fadeEdge * on;
  vCol += vec3(0.05, 0.4, 1.0) * spark * (3.0 / max(uExpose, 1.0)) / (1.0 + blur * 4.0);
  vViewZ = mv.z;
  vSoft = vec2(blur, shows);
  gl_PointSize = max(drawPx, uPx * (0.005 + 0.009 * nearSub) * step(0.001, spark));
  gl_Position = projectionMatrix * mv;
  if (-mv.z < 0.05 || outside <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
export const SNOW_FRAG = /* glsl */ `
precision highp float;
varying vec3 vCol;
varying float vViewZ;
varying vec2 vSoft;
varying vec4 vShape;
${DEPTH_GLSL}
void main() {
  if (vViewZ < sceneViewZ()) discard;
  vec2 c = (gl_PointCoord - 0.5) * 2.0;
  // along the flake, and across it
  vec2 q = vec2(c.x * vShape.x + c.y * vShape.y, (c.y * vShape.x - c.x * vShape.y) * vShape.z);
  float ang = atan(q.y, abs(q.x) < 1e-5 ? 1e-5 : q.x);
  // a ragged outline, lobed its own way: it cuts into the round speck and never reaches past it
  float lump = 1.0 + vSoft.y * (0.22 * (1.0 + sin(ang * 2.0 + vShape.w * 37.0)) + 0.13 * (1.0 + sin(ang * 3.0 + vShape.w * 71.0)));
  float r = length(q) * lump;
  // In focus, a soft-edged fleck. Out of focus, close to the glass, a smudge that fades away to its
  // rim: a flat disc with a hard edge is what a camera's iris draws, and reads as a mark on the lens.
  float a = mix(smoothstep(1.0, 0.25, r), smoothstep(1.0, 0.0, r), vSoft.x);
  // one big enough to see into is thick in places and thin in others
  a *= 1.0 - 0.45 * vSoft.y * (0.5 + 0.5 * sin(q.x * 6.3 + vShape.w * 53.0) * sin(q.y * 7.9 + vShape.w * 19.0));
  gl_FragColor = vec4(vCol * a, 1.0);
}
`;

// ---- sea surface seen from below ----------------------------------------------------------
export const SURFACE_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const SURFACE_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uGlow;      // daylight the water sends back toward the eye, before it fades along the line of sight
uniform vec3 uFade;      // how fast that glow fades along a level line of sight
uniform vec3 uKd;        // how fast daylight fades with depth
uniform float uScat;
uniform vec3 uExt;       // how fast a narrow beam fades in the water at the eye: what the water pass will take off
uniform vec3 uColK;      // how fast daylight fades, averaged over all the water between the eye and the surface
uniform vec3 uColC;      // how fast a narrow beam fades, averaged over the same water
uniform float uShow;     // 1 while the surface can still be made out, falling to 0 by the depth it is put away at
varying vec3 vWorld;
// How much light gets out through a facet, given the sine of the angle it would leave at. It falls
// to nothing at the critical angle (sine of 1), where the surface becomes a mirror of the deep.
float leak(float sinT) {
  float c = sqrt(max(1.0 - sinT * sinT, 0.0));
  return 1.0 - (0.02 + 0.98 * pow(1.0 - c, 5.0));
}
// A patch of sea from below, facing n and seen along vdir: sky where light leaks through it, a mirror
// of the water where none can. w is how far the ripples too small to draw tip its facets either side
// of the critical angle; the sun is a disc of sharpness sunPow and strength sunGain. With soft above
// zero the edge of the window is not a line at all but a blur that wide (in the sine of the angle).
vec3 underside(vec3 vdir, vec3 n, float w, float soft, float sunPow, float sunGain, float glare) {
  float cosI = clamp(dot(vdir, -n), 0.0, 1.0);
  float sinT = 1.333 * sqrt(1.0 - cosI * cosI);
  float through = soft > 0.0
    ? 0.975 * (1.0 - smoothstep(0.975 - 1.9 * soft, 0.975 + 1.9 * soft, sinT))
    : 0.25 * leak(sinT - w) + 0.5 * leak(sinT) + 0.25 * leak(sinT + w);
  vec3 refr = refract(vdir, n, 1.333);
  if (dot(refr, refr) < 0.5) refr = normalize(vec3(vdir.x, 0.03, vdir.z));   // past the critical angle: skimming the sea
  float up = clamp(refr.y, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(up, 0.6));
  float s = max(dot(refr, uSunDir), 0.0);
  sky += vec3(1.0, 0.96, 0.88) * (pow(s, sunPow) * sunGain + pow(s, 40.0) * glare);
  // Where no sky gets through, the surface is a mirror, and what it mirrors is the water under it.
  // A facet that throws the eye's line out level shows water as bright as the water ahead; one that
  // throws it down shows the darker deep. So the mirror is rippled silk, not one flat colour, and it
  // runs into the open water at the horizon without a seam. (It used to be the straight-down colour
  // everywhere: half as bright as the water it met, which drew a line across the picture.)
  vec3 back = reflect(vdir, n);
  vec3 deep = uGlow / (uFade + uKd * clamp(-back.y, 0.0, 1.0));
  return mix(deep, sky, through);
}
void main() {
  vec2 p = vWorld.xz;
  // How much sea one pixel covers. A wave much shorter than that cannot be drawn, only averaged.
  float fw = length(fwidth(p));
  // A wind sea: sixteen wave trains from 20 m swell down to 5 cm ripples, each about as steep as
  // the next (which is how real seas are built), fanned around the wind and moving at the speed
  // deep-water waves of that length really travel. Together they slope about 10 degrees, a gentle
  // breeze. Two or three equal trains, as before, cross in a lattice that looks like camouflage.
  vec2 g = vec2(0.0);       // slope of the sea here
  float lost = 0.0;         // slope the pixel cannot show, kept as roughness
  float rough = 0.0;        // all the slope there is, shown or not
  float k = 0.32;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float u1 = fract(fi * 0.618034 + 0.31), u2 = fract(fi * 0.754877 + 0.11), u3 = fract(fi * 0.569840 + 0.77);
    float ang = 0.35 + (u1 - 0.5) * (1.5 + fi * 0.13);
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 perp = vec2(-dir.y, dir.x);
    vec2 q = p + g * (0.5 / k);
    float along = dot(q, dir) * k, across = dot(q, perp) * k;
    // Real crests are short and bent, and waves arrive in groups. Straight, endless, even trains
    // cross in a regular grid that the eye picks out at once.
    float bendAt = across * 0.23 + u2 * 17.0;
    float bend = 1.3 * sin(bendAt) + 0.8 * sin(across * 0.071 + along * 0.05 + u1 * 9.0);
    float group = 0.55 + 0.45 * sin(along * 0.11 + across * 0.17 + u3 * 29.0 + uTime * 0.3 * sqrt(k));
    float steep = 0.091 * (0.6 + 0.8 * u2) * group;
    float keep = 1.0 / (1.0 + k * k * fw * fw * 2.5);
    float ph = along + bend + u3 * 6.2832 + uTime * sqrt(9.81 * k);
    g += (dir + perp * (0.3 * cos(bendAt))) * (cos(ph) * steep * keep);
    lost += 0.5 * steep * steep * (1.0 - keep * keep);
    rough += 0.5 * steep * steep;
    k *= 1.5;
  }
  vec3 n = normalize(vec3(-g.x, -1.0, -g.y));          // facing down, toward the diver
  vec3 vdir = normalize(vWorld - cameraPosition);        // travelling up
  // the sea as it is, wave by wave
  float dist = length(vWorld - cameraPosition), far = min(dist, 60.0);
  vec3 seen = underside(vdir, n, 1.2 * sqrt(lost), 0.0, 600.0, 900.0, 6.0);
  // and the same sea with its waves averaged away: a level sheet, all its slope turned to roughness,
  // the sun's disc spread into the patch of glitter the waves make of it (the same light, wider).
  // Averaged over the waves, the rim of the window onto the sky is a soft band, and the water between
  // blurs it further the more of it there is: from deep down there is no rim, only light overhead.
  float soft = length(vec2(0.75 * sqrt(rough), 0.04 * uColC.g * far));
  vec3 calm = underside(vdir, vec3(0.0, -1.0, 0.0), 0.0, soft, 33.0, 55.0, 0.0);
  // The water pass fades whatever it is handed at the rate a narrow beam fades in the water at the eye.
  // That is right for the outline of a thing. Two things about the surface it cannot know:
  // - A sheet of light as wide as the sea does not fade like a beam. What scatters out of one line of
  //   sight is made up from the lines beside it, so the broad glow fades only as daylight does: and
  //   through all the water it crossed, the green layer at the top included, not just the clear water
  //   round a deep eye. (Faded by the water at the eye alone, the surface shone violet-blue from 100 m.)
  // - The waves are outlines, and do fade like a beam, through that same water. From 60 m down they are
  //   gone and only the glow is left. (They used to be carried as far as the glow, and showed from 120 m.)
  // So the glow and the waves are handed over separately, each with what the water pass will get wrong
  // put right in advance. Where that means handing over more (near the surface, where the water at the
  // eye is the murkiest there is) it is done for 60 m of water and no further, or a level look along
  // the sea would ask for more light than there are numbers for. Where it means handing over less (a
  // deep eye in clear water under a murky lid) it is done all the way.
  vec3 moreK = uExt - uColK, moreC = uExt - uColC;
  vec3 glow = calm * exp(min(moreK * dist, moreK * far));
  vec3 waves = (seen - calm) * exp(min(moreC * dist, moreC * far));
  // Far down, the last of this light is handed to the water's own glow before the sheet is put away,
  // so nothing winks out as the sub sinks past that depth.
  gl_FragColor = vec4(clamp(glow + waves, vec3(0.0), vec3(3.0e4)) * uShow, 1.0);
}
`;

// ---- seabed: patches a standard lit material with triplanar detail ------------------------
export const TERRAIN_VERT_PARS = /* glsl */ `
attribute vec2 aMat;
varying vec2 vMat;
varying vec3 vWPos;
varying vec3 vWNrm;
`;
export const TERRAIN_VERT_MAIN = /* glsl */ `
vMat = aMat;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * objectNormal);
`;
export const TERRAIN_FRAG_PARS = /* glsl */ `
varying vec2 vMat;
varying vec3 vWPos;
varying vec3 vWNrm;
uniform sampler2D tSedA;
uniform sampler2D tSedN;
uniform sampler2D tSedW;      // mud with no burrows in it, for the wide layers: rgb its slopes, a its tone over 1.5
uniform sampler2D tRockA;
uniform sampler2D tRockN;
uniform vec4 uStain[48];      // x, z, radius, unused
uniform vec4 uStainCol[48];   // rgb, strength
uniform int uStainN;
vec3 triW(vec3 n) { vec3 w = pow(abs(n), vec3(5.0)); return w / (w.x + w.y + w.z); }
// Each texture is laid on from three sides and the three are mixed by which way the ground faces. On mud that lies
// nearly level two of the three count for nothing, and they were a third of this shader's work each (about forty-five
// texture reads for every pixel of seabed, measured 12/28/2026). A side that would add less than TRI_LEAST of the
// colour is not read. The slopes for the read are taken outside the test, so the texture is filtered just as it was.
#define TRI_LEAST 0.002
#if __VERSION__ >= 300
vec4 tri(sampler2D t, vec3 p, vec3 w) {
  vec3 px = dFdx(p), py = dFdy(p);
  vec4 c = vec4(0.0);
  if (w.x > TRI_LEAST) c += textureGrad(t, p.zy, px.zy, py.zy) * w.x;
  if (w.y > TRI_LEAST) c += textureGrad(t, p.xz, px.xz, py.xz) * w.y;
  if (w.z > TRI_LEAST) c += textureGrad(t, p.xy, px.xy, py.xy) * w.z;
  return c;
}
#else
vec4 tri(sampler2D t, vec3 p, vec3 w) {
  return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
}
#endif
// Smooth 3D noise, for grain finer than any texture here can hold.
float tHash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float tNoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tHash3(i), tHash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(tHash3(i + vec3(0.0, 1.0, 0.0)), tHash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(tHash3(i + vec3(0.0, 0.0, 1.0)), tHash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(tHash3(i + vec3(0.0, 1.0, 1.0)), tHash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
#if __VERSION__ >= 300
vec3 triN(sampler2D t, vec3 p, vec3 n, vec3 w, float strength) {
  vec3 px = dFdx(p), py = dFdy(p);
  vec3 sum = vec3(0.0);
  if (w.x > TRI_LEAST) { vec3 tx = textureGrad(t, p.zy, px.zy, py.zy).xyz * 2.0 - 1.0; tx.xy *= strength; sum += vec3(tx.xy + n.zy, n.x).zyx * w.x; }
  if (w.y > TRI_LEAST) { vec3 ty = textureGrad(t, p.xz, px.xz, py.xz).xyz * 2.0 - 1.0; ty.xy *= strength; sum += vec3(ty.xy + n.xz, n.y).xzy * w.y; }
  if (w.z > TRI_LEAST) { vec3 tz = textureGrad(t, p.xy, px.xy, py.xy).xyz * 2.0 - 1.0; tz.xy *= strength; sum += vec3(tz.xy + n.xy, n.z).xyz * w.z; }
  return normalize(sum);
}
#else
vec3 triN(sampler2D t, vec3 p, vec3 n, vec3 w, float strength) {
  vec3 tx = texture2D(t, p.zy).xyz * 2.0 - 1.0;
  vec3 ty = texture2D(t, p.xz).xyz * 2.0 - 1.0;
  vec3 tz = texture2D(t, p.xy).xyz * 2.0 - 1.0;
  tx.xy *= strength; ty.xy *= strength; tz.xy *= strength;
  tx = vec3(tx.xy + n.zy, n.x);
  ty = vec3(ty.xy + n.xz, n.y);
  tz = vec3(tz.xy + n.xy, n.z);
  return normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
}
#endif
`;
// replaces <map_fragment>
export const TERRAIN_FRAG_MAP = /* glsl */ `
vec3 gN = normalize(vWNrm);
vec3 tw = triW(gN);
vec4 wide = tri(tRockA, vWPos * 0.019, tw);
float rockMix = smoothstep(0.30, 0.62, vMat.x + (tri(tRockA, vWPos * 0.047, tw).a - 0.5) * 0.35);
// two mud patterns at unrelated scales, swapped over metres, so the eye finds no repeat
vec3 pB = vec3(vWPos.x * 0.8 - vWPos.z * 0.6, vWPos.y, vWPos.x * 0.6 + vWPos.z * 0.8) * 0.283 + 7.3;
float swap = smoothstep(0.38, 0.62, wide.a);
vec3 sedA = mix(tri(tSedA, vWPos * 0.46, tw).rgb, tri(tSedA, pB, tw).rgb, swap);
vec3 sedB = vec3(0.335, 0.312, 0.245) * (tri(tSedW, vWPos.zxy * 0.071 + 3.7, tw.zxy).a * 1.5);
// Lighter and darker ground tens of metres across, read from the mud's own tone. (It used to read the
// rock picture's green, and once the rock had joints drawn in it they showed on the mud as a net of
// dark lines.) Looked up from straight above: one read, and mud this soft never lies steep.
float sedFar = texture2D(tSedW, vWPos.xz * 0.0173 + 9.1).a * 1.5;
vec3 sed = sedA * (0.5 + 1.7 * sedB) * (1.35 + 1.2 * (sedFar - 1.0));
vec3 rk = tri(tRockA, vWPos * 0.29, tw).rgb * (0.68 + 1.7 * tri(tRockA, vWPos * 0.061 + 1.3, tw).rgb);
// a dusting of sediment settles on every ledge that faces up
float dust = smoothstep(0.50, 0.90, gN.y) * 0.94;
// Grain: the textures run out of detail about a metre from the lens, and a rock face went smooth
// and soft just when the pilot got close enough to look at it. Two layers of noise worked out from
// the point itself carry on below that. Each fades once it is finer than a pixel, so nothing sparkles
// from a distance. Bare rock takes it fully, mud only faintly.
float grainFw = length(fwidth(vWPos));
float grain = (tNoise3(vWPos * 60.0) - 0.5) * 0.6 * clamp(1.5 - grainFw * 72.0, 0.0, 1.0)
  + (tNoise3(vWPos * 190.0 + 3.1) - 0.5) * 0.4 * clamp(1.5 - grainFw * 228.0, 0.0, 1.0);
grain *= mix(0.22, 1.0, rockMix * (1.0 - dust));
vec3 alb = mix(sed, mix(rk, sed, dust), rockMix);
alb *= 1.0 + 0.55 * grain;
alb *= 0.80 + 0.40 * vMat.y;
// stained mud and bacterial mats: painted into the seabed itself so they follow every bump
if (uStainN > 0) {
  float rag = tri(tRockA, vWPos * 0.83 + 5.1, tw).a + (tri(tRockA, vWPos * 3.1, tw).a - 0.5) * 0.5;
  float matLump = -1.0, matTuft = 0.5, matThread = 0.5;
  for (int i = 0; i < 48; i++) {
    if (i >= uStainN) break;
    float r = length(vWPos.xz - uStain[i].xy) / uStain[i].z;
    if (r > 1.45) continue;
    float edge = r + (rag - 0.62) * 0.75;
    if (uStainCol[i].r > 0.3) {
      // A bacterial mat is a felt of white threads lying on the mud, not a wash of paint. It is thick and
      // chalky where the sulphide comes up, thins to a grey veil, and is torn into tufts and islands round
      // its edge, with the dark mud showing through the gaps. Lumps a hand across, tufts a finger across
      // and the threads themselves, each fading to its average once it is finer than a pixel. Worked out
      // once, and only on ground that has a mat on it.
      if (matLump < 0.0) {
        matLump = mix(0.5, tNoise3(vWPos * 8.5 + 11.7), clamp(1.5 - grainFw * 10.0, 0.0, 1.0));
        matTuft = mix(0.5, tNoise3(vWPos * 33.0 + 4.3), clamp(1.5 - grainFw * 40.0, 0.0, 1.0));
        float th = tNoise3(vWPos * 95.0 + matLump * 6.0);
        matThread = mix(0.5, 1.0 - abs(th * 2.0 - 1.0), clamp(1.5 - grainFw * 115.0, 0.0, 1.0));
      }
      float cover = 0.74 - edge + (matLump - 0.5) * 0.62 + (matTuft - 0.5) * 0.34;
      float soft = 0.04 + grainFw * 8.0;       // the torn edge is sharp up close and no sharper than a pixel from far off, so it never glitters
      float veil = smoothstep(-soft, soft, cover + 0.01 + (matThread - 0.5) * 0.07);
      float thick = smoothstep(0.03, 0.42, cover);
      vec3 felt = uStainCol[i].rgb * (0.62 + 0.42 * thick + 0.30 * (matThread - 0.5));
      alb = mix(alb, felt, veil * (0.42 + 0.58 * thick) * uStainCol[i].a);
      continue;
    }
    float k = (1.0 - smoothstep(0.45, 1.0, edge)) * uStainCol[i].a;
    alb = mix(alb, uStainCol[i].rgb * (0.55 + 0.9 * rag), k);
  }
}
diffuseColor.rgb *= alb;
`;
// appended after <normal_fragment_maps>
export const TERRAIN_FRAG_NORMAL = /* glsl */ `
{
  vec3 nS = normalize(mix(triN(tSedN, vWPos * 0.46, gN, tw, 1.0), triN(tSedN, pB, gN, tw, 1.0), swap));
  vec3 nS2 = triN(tSedW, vWPos.zxy * 0.11 + 3.7, gN.zxy, tw.zxy, 0.6).yzx;
  vec3 nR = triN(tRockN, vWPos * 0.29, gN, tw, 1.35);
  vec3 nR2 = triN(tRockN, vWPos * 0.071 + 1.3, gN, tw, 0.9);
  vec3 nSed = normalize(nS + nS2 - gN);
  vec3 nRock = normalize(nR + nR2 - gN);
  vec3 nW = normalize(mix(nSed, mix(nRock, nSed, dust * 0.9), rockMix));
  // the grain is relief too, a few millimetres of it: tilt the surface by how it changes across the screen
  vec3 gPx = dFdx(vWPos), gPy = dFdy(vWPos);
  vec3 gR1 = cross(gPy, nW), gR2 = cross(nW, gPx);
  float gDet = dot(gPx, gR1);
  nW = normalize(abs(gDet) * nW - sign(gDet) * (dFdx(grain) * gR1 + dFdy(grain) * gR2) * 0.0032);
  normal = normalize(mat3(viewMatrix) * nW);
}
`;
export const TERRAIN_FRAG_ROUGH = /* glsl */ `
float roughnessFactor = mix(0.96, mix(0.78, 0.94, dust), rockMix);
`;

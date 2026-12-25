// Bakes what lies on the glass, once per size: red holds dust and hairs, green what fingers and a cloth have left.
struct Glass {
  size: vec2f,      // device px
  unit: f32,        // device px per reference px
  pad: f32,
}

@group(0) @binding(0) var<uniform> glass: Glass;

const TAU = 6.2831853;

fn turn(v: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(v.x * c - v.y * s, v.x * s + v.y * c);
}

// Specks of one size range, at most one in each cell of a jittered grid.
fn specks(p: vec2f, cell: f32, smallest: f32, largest: f32, share: f32, seed: u32) -> f32 {
  let at = floor(p / cell);
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let id = vec2i(at) + vec2i(x, y);
      if (rand(id, seed) > share) { continue; }
      let centre = (vec2f(id) + rand2(id, seed + 1u)) * cell;
      let odds = rand(id, seed + 2u);
      let radius = mix(smallest, largest, odds * odds * odds);
      let q = turn(p - centre, rand(id, seed + 3u) * TAU) * vec2f(1.0, 1.0 + rand(id, seed + 4u));
      sum += (0.35 + 0.65 * rand(id, seed + 5u)) * (1.0 - smoothstep(radius * 0.55, radius * 1.15 + 0.25 / glass.unit, length(q)));
    }
  }
  return sum;
}

// Short curved hairs and fibres.
fn hairs(p: vec2f, cell: f32, share: f32, seed: u32) -> f32 {
  let at = floor(p / cell);
  var sum = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let id = vec2i(at) + vec2i(x, y);
      if (rand(id, seed) > share) { continue; }
      let q = turn(p - (vec2f(id) + rand2(id, seed + 1u)) * cell, rand(id, seed + 2u) * TAU);
      let radius = mix(9.0, 34.0, rand(id, seed + 3u));
      let reach = mix(5.0, 13.0, rand(id, seed + 4u)) / radius;
      let angle = atan2(q.y, q.x);
      let ends = 1.0 - smoothstep(reach * 0.8, reach, abs(angle));
      sum += 0.55 * ends * (1.0 - smoothstep(0.25, 0.75, abs(length(q) - radius)));
    }
  }
  return sum;
}

struct Print {
  centre: vec2f,    // share of the glass
  angle: f32,
  weight: f32,
}

// Ridges that wind around the middle of a fingertip, worn away where it did not press.
fn fingerprint(p: vec2f, print: Print, seed: u32) -> f32 {
  let q = turn(p - print.centre * glass.size / glass.unit, print.angle);
  let oval = length(q / vec2f(26.0, 36.0));
  if (oval > 1.25) { return 0.0; }
  let warp = (vec2f(fbm(q / 13.0, 2, seed), fbm(q / 13.0 + 40.0, 2, seed + 1u)) - 0.5) * 9.0;
  let core = q + vec2f(2.0, 7.0) + warp;
  let rings = length(core * vec2f(1.0, 0.72 + 0.2 * smoothstep(0.0, 30.0, core.y)));
  // Thin ridges, so that a print can be seen and yet takes little contrast from text under it (GLASS-01).
  let ridge = smoothstep(0.15, 0.95, sin(rings * TAU / 3.4));
  let pressed = smoothstep(0.30, 0.62, fbm(q / 8.0 + 11.0, 3, seed + 2u) + 0.22 * (1.0 - oval));
  let body = 1.0 - smoothstep(0.72, 1.12, oval + 0.35 * (fbm(q / 9.0, 2, seed + 3u) - 0.5));
  return print.weight * body * (0.05 + 0.95 * ridge * pressed);
}

// What a cloth leaves behind: fine streaks along wide arcs, in patches.
fn smear(p: vec2f) -> f32 {
  let full = glass.size / glass.unit;
  let q = p - vec2f(full.x * 0.38, full.y * 1.9);
  let r = length(q);
  let along = atan2(q.x, -q.y) * 5.0;
  let streaks = fbm(vec2f(r / 3.2, along * 1.4), 3, 71u) * 0.6 + fbm(vec2f(r / 11.0, along * 0.9), 2, 72u) * 0.4;
  let patches = smoothstep(0.46, 0.78, fbm(p / vec2f(230.0, 120.0), 3, 73u));
  // Not at the right edge: there it would lie under a print, in the brightest light.
  return smoothstep(0.50, 0.82, streaks) * patches * (1.0 - smoothstep(0.86, 0.94, p.x / full.x));
}

@fragment
fn glass_dirt_fragment(in: FullscreenVertex) -> @location(0) vec4f {
  let p = in.position.xy / glass.unit;
  // Dust gathers in drifts and at the lower edge, where nobody wipes.
  let low = exp(-(1.0 - in.uv.y) * 14.0);
  let drift = 0.55 + 0.9 * smoothstep(0.35, 0.75, fbm(p / 170.0, 3, 60u)) + 0.9 * low;
  let dust = specks(p, 9.0, 0.30, 0.75, 0.30, 100u) * 0.45 * drift
           + specks(p, 27.0, 0.45, 1.30, 0.30, 110u) * 0.9 * drift
           + hairs(p, 210.0, 0.34, 120u);

  let prints = fingerprint(p, Print(vec2f(0.905, 0.265), -0.5, 0.72), 200u)
             + fingerprint(p, Print(vec2f(0.951, 0.205), -0.35, 0.4), 210u)
             + fingerprint(p, Print(vec2f(0.045, 0.115), 0.6, 0.9), 220u)
             + fingerprint(p, Print(vec2f(0.935, 0.915), 0.25, 0.9), 230u);
  return vec4f(clamp(dust, 0.0, 1.0), clamp(max(prints, smear(p) * 0.52), 0.0, 1.0), 0.0, 1.0);
}

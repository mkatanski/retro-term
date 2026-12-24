// Bake, pass 2: the shape of the surface. From the height map it derives the normal, how much sky each point
// sees, and whether the key light reaches it.
@group(0) @binding(0) var<uniform> C: Chassis;
@group(0) @binding(1) var height_map: texture_2d<f32>;
@group(0) @binding(2) var height_sampler: sampler;

const TALLEST = 15.0;          // reference px; nothing on the chassis stands higher
const SHADOW_STEPS = 36;
const SHADOW_SOFTNESS = 8.0;
const SKY_TAPS = 8;
const INK_LIFT = 0.7;

// Height in device px.
fn height_at(p: vec2f) -> f32 {
  return textureSampleLevel(height_map, height_sampler, p / C.window.xy, 0.0).r * C.window.w;
}

fn dither(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

@vertex
fn vs_bake(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return fullscreen_triangle(index);
}

@fragment
fn fs_relief(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = position.xy;
  let unit = C.window.w;
  // Outside the body and under the glass nothing is lit by this map.
  let centre = C.screen.xy + C.screen.zw * 0.5;
  let in_glass = abs(p - centre) - C.screen.zw * 0.5 + C.radii.z;
  let in_body = abs(p - C.body.xy - C.body.zw * 0.5) - C.body.zw * 0.5;
  if (max(in_glass.x, in_glass.y) < -2.0 || max(in_body.x, in_body.y) > 1.0) {
    return vec4f(0.5, 0.5, 1.0, 1.0);
  }
  let here = height_at(p);

  let slope = vec2f(
    height_at(p + vec2f(1.0, 0.0)) - height_at(p - vec2f(1.0, 0.0)),
    height_at(p + vec2f(0.0, 1.0)) - height_at(p - vec2f(0.0, 1.0)),
  ) * 0.5;
  let normal = normalize(vec3f(-slope, 1.0));

  let turn = dither(p) * 6.2831853;
  var blocked = 0.0;
  for (var i = 0; i < SKY_TAPS; i++) {
    let angle = turn + f32(i) * 2.3999632;
    let reach = unit * (1.5 + 9.0 * (f32(i) + 0.5) / f32(SKY_TAPS));
    let rise = height_at(p + vec2f(cos(angle), sin(angle)) * reach) - here;
    blocked += clamp(rise / reach, 0.0, 1.0);
  }
  let sky = 1.0 - clamp(blocked / f32(SKY_TAPS) * 2.4, 0.0, 1.0);

  // March towards the key light and see whether anything stands in the way.
  let far = TALLEST * unit * SHADOW_RUN;
  let jitter = dither(p + 17.0);
  var lit = 1.0;
  for (var i = 0; i < SHADOW_STEPS; i++) {
    let t = far * pow((f32(i) + jitter) / f32(SHADOW_STEPS), 1.4) + 0.75;
    let ray = here + t / SHADOW_RUN;
    lit = min(lit, 1.0 + (ray - height_at(p - SHADOW_DIR * t)) * SHADOW_SOFTNESS / t);
  }
  lit = smoothstep(0.0, 1.0, clamp(lit, 0.0, 1.0));
  // Legend ink is pale enough to be read in a cast shadow.
  let ink = textureLoad(height_map, vec2i(p), 0).g;
  lit = max(lit, INK_LIFT * ink);

  return vec4f(normal.xy * 0.5 + 0.5, sky, lit);
}

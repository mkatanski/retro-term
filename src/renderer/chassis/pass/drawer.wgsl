// Puts the lit drawer over the monitor, and its shadow on what lies behind it. Premultiplied alpha. Device px.
struct Drawer {
  place: vec4f,   // x, y, width, height; whole px
  body: vec4f,    // of the monitor: nothing shows outside of it
  radii: vec4f,   // of the monitor's body, of the drawer; unit (device px per reference px), how far it is out
}

@group(0) @binding(0) var<uniform> D: Drawer;
@group(0) @binding(1) var panel: texture_2d<f32>;

const SHADOW = 0.62;
const SHADOW_REACH = 13.0;

fn sd_round_rect(p: vec2f, rect: vec4f, radius: f32) -> f32 {
  let half = rect.zw * 0.5;
  let q = abs(p - rect.xy - half) - half + radius;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

@vertex
fn vs_drawer(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs_drawer(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = position.xy;
  let at = vec2i(floor(p)) - vec2i(D.place.xy);
  var metal = vec4f(0.0);
  if (all(at >= vec2i(0)) && all(at < vec2i(D.place.zw))) {
    metal = textureLoad(panel, at, 0);
  }
  // Its lower corners are left behind in the monitor.
  let radius = D.radii.y;
  let d = max(sd_round_rect(p, D.place + vec4f(0.0, 0.0, 0.0, 2.0 * radius), radius), 0.0);
  let shadow = SHADOW * exp(-d / (SHADOW_REACH * D.radii.z)) * smoothstep(0.0, 0.5, D.radii.w);
  let inside = clamp(0.5 - sd_round_rect(p, D.body, D.radii.x), 0.0, 1.0);
  return vec4f(metal.rgb, metal.a + shadow * (1.0 - metal.a)) * inside;
}

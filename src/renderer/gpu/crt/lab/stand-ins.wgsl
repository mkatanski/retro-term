// Stand-ins for the passes the CRT lab scenes do not have: text and chassis.
struct StandIn {
  body: vec4f,          // x, y, width, height in device px
  recess: vec4f,
  radii: vec4f,         // body, recess, unused, unused
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> stand_in: StandIn;
@group(0) @binding(2) var glyph_sampler: sampler;
@group(0) @binding(3) var glyph_tex: texture_2d<f32>;

fn round_box(p: vec2f, box: vec4f, radius: f32) -> f32 {
  let half_size = box.zw * 0.5;
  let q = abs(p - box.xy - half_size) - half_size + radius;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

// Glyph coverage from a 2D canvas, as light in the phosphor's text colour.
@fragment
fn text_stand_in(in: FullscreenVertex) -> @location(0) vec4f {
  let coverage = textureSampleLevel(glyph_tex, glyph_sampler, in.uv, 0.0).r;
  return vec4f(frame.text_color.rgb * coverage, 1.0);
}

// A flat grey body with a dark recess and nothing reflected in the glass.
@fragment
fn chassis_stand_in(in: FullscreenVertex) -> @location(0) vec4f {
  let p = in.position.xy;
  let body = clamp(0.5 - round_box(p, stand_in.body, stand_in.radii.x), 0.0, 1.0);
  let recess = clamp(0.5 - round_box(p, stand_in.recess, stand_in.radii.y), 0.0, 1.0);
  let screen = clamp(0.5 - round_box(p, frame.screen, frame.screen_radius), 0.0, 1.0);
  let metal = mix(vec3f(0.21, 0.2, 0.17), vec3f(0.016, 0.014, 0.011), recess);
  return vec4f(metal * (1.0 - screen) * body, body);
}

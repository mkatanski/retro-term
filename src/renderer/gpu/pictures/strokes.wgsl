// Vector drawing: every stroke is a capsule on its own quad, blended by maximum so that joints do not glow twice.
struct Tube {
  size: vec2f,        // of the light texture, device px
  dpr: f32,
  pad: f32,
  text_color: vec4f,  // linear
  hot_color: vec4f,
  dim_color: vec4f,
}

struct Stroke {
  ends: vec4f,        // x0, y0, x1, y1 in CSS px
  pen: vec4f,         // width in CSS px, light, and two that are not drawn, see STROKE_FLOATS
}

struct StrokeVertex {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) ends: vec4f,    // device px
  @location(1) @interpolate(flat) pen: vec2f,     // half width in device px, light
}

@group(0) @binding(0) var<uniform> tube: Tube;
@group(0) @binding(1) var<storage, read> strokes: array<Stroke>;

@vertex
fn stroke_vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) index: u32) -> StrokeVertex {
  let stroke = strokes[index];
  let ends = stroke.ends * tube.dpr;
  let half_width = max(stroke.pen.x * tube.dpr, 1.0) * 0.5;
  let along = ends.zw - ends.xy;
  let len = length(along);
  let forward = select(vec2f(1.0, 0.0), along / max(len, 1e-6), len > 1e-6);
  let side = vec2f(-forward.y, forward.x);
  let reach = half_width + 1.0;
  let end = f32(corner & 1u);
  let turn = f32(corner >> 1u) * 2.0 - 1.0;
  let p = mix(ends.xy - forward * reach, ends.zw + forward * reach, end) + side * turn * reach;
  var out: StrokeVertex;
  out.position = vec4f(p.x / tube.size.x * 2.0 - 1.0, 1.0 - p.y / tube.size.y * 2.0, 0.0, 1.0);
  out.ends = ends;
  out.pen = vec2f(half_width, stroke.pen.y);
  return out;
}

@fragment
fn stroke_fragment(in: StrokeVertex) -> @location(0) vec4f {
  let along = in.ends.zw - in.ends.xy;
  let from_start = in.position.xy - in.ends.xy;
  let t = clamp(dot(from_start, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
  let coverage = clamp(in.pen.x + 0.5 - length(from_start - along * t), 0.0, 1.0);
  let light = clamp(in.pen.y, 0.0, 2.0);
  let faint = mix(tube.dim_color.rgb, tube.text_color.rgb, min(light, 1.0)) * min(light, 1.0);
  let colour = mix(faint, tube.hot_color.rgb * 1.6, max(light - 1.0, 0.0));
  return vec4f(colour * coverage, 1.0);
}

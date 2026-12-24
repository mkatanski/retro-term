struct FullscreenVertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,        // 0,0 is the top-left corner of the target
}

// One triangle that covers the whole target.
@vertex
fn fullscreen_vertex(@builtin(vertex_index) index: u32) -> FullscreenVertex {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return FullscreenVertex(vec4f(corner.x * 2.0 - 1.0, 1.0 - corner.y * 2.0, 0.0, 1.0), corner);
}

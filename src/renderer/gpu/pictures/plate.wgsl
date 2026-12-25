@vertex
fn plate_vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return vec4f(f32((index << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(index & 2u) * 2.0, 0.0, 1.0);
}

@fragment
fn plate_fragment() -> @location(0) vec4f {
  return vec4f(0.0, 0.0, 0.0, 1.0);
}

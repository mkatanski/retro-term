// Twin of displayToContent in crt-geometry.ts. Keep both identical.
fn display_to_content(uv: vec2f, curvature: f32) -> vec2f {
  let c = uv * 2.0 - 1.0;
  return (c * (1.0 + curvature * c.yx * c.yx) + 1.0) * 0.5;
}

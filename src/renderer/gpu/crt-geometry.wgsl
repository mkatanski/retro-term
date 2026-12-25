// Twin of displayToContent in crt-geometry.ts. Keep both identical.
fn display_to_content(uv: vec2f, curvature: f32, sag: f32) -> vec2f {
  let c = uv * 2.0 - 1.0;
  return (c * (1.0 + curvature * c.yx * c.yx) * vec2f(1.0 + sag, 1.0 + sag * 0.5) + 1.0) * 0.5;
}

// Where the key light's shadows fall on the face of the chassis, and how far per unit of height.
const SHADOW_DIR = vec2f(0.139, 0.990);
const SHADOW_RUN = 4.2;
// Legend ink is pale enough to be read in a cast shadow.
const INK_LIFT = 0.7;

// The foot of the channel switch: radius as a share of the switch's own, and height in reference px.
const CHANNEL_FOOT = 0.60;
const CHANNEL_FOOT_HEIGHT = 5.0;

// rect is x, y, width, height. Negative inside.
fn sd_round_rect(p: vec2f, rect: vec4f, radius: f32) -> f32 {
  let half = rect.zw * 0.5;
  let q = abs(p - rect.xy - half) - half + radius;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

fn sd_segment(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

fn fullscreen_triangle(index: u32) -> vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

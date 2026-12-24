// Afterglow: every phosphor dot keeps glowing after the beam has left it.
struct Afterglow {
  tau: vec3f,       // seconds per channel, already scaled by the effect level
  dt: f32,          // seconds since the previous frame
  knee: f32,        // level where the exponential decay turns into the slow 1/t tail
  cutoff: f32,      // weaker glow is dropped
  keep: f32,        // 0 forgets the previous frame: no persistence, or the tube changed
  pad: f32,
}

@group(0) @binding(0) var<uniform> afterglow: Afterglow;
@group(0) @binding(1) var text_sampler: sampler;
@group(0) @binding(2) var text_tex: texture_2d<f32>;
@group(0) @binding(3) var previous_tex: texture_2d<f32>;

// Twin of decayLight in crt-math.ts. Keep both identical.
fn decay_light(value: vec3f) -> vec3f {
  let tau = max(afterglow.tau, vec3f(1e-6));
  let knee = vec3f(afterglow.knee);
  let dt = vec3f(afterglow.dt);
  let time_to_knee = tau * log(max(value, knee) / knee);
  let fast = value * exp(-dt / tau);
  let start = min(value, knee);
  let slow = start / (1.0 + (dt - time_to_knee) * start / (knee * tau));
  let result = select(slow, fast, dt < time_to_knee);
  return select(result, vec3f(0.0), result < vec3f(afterglow.cutoff));
}

@fragment
fn phosphor_fragment(in: FullscreenVertex) -> @location(0) vec4f {
  let text = max(textureSampleLevel(text_tex, text_sampler, in.uv, 0.0).rgb, vec3f(0.0));
  let previous = textureLoad(previous_tex, vec2i(in.position.xy), 0).rgb;
  let glow = decay_light(previous) * afterglow.keep;
  return vec4f(max(text, glow), 1.0);
}

// What a picture leaves in the phosphor when it stands for minutes. One step for many seconds at once.
struct BurnIn {
  rise: f32,        // share of the distance still to go after this step, where the picture is brighter than the ghost
  fade: f32,        // the same where it is darker
  exposure: f32,    // 1 / luminance of default text; 0 for a dark tube
  pad: f32,
}

struct Burnt {
  // 32 bits, because a second changes less than a 16-bit float can hold; kept for the next step.
  @location(0) exact: vec4f,
  // The same in a format that can be sampled smoothly.
  @location(1) shown: vec4f,
}

@group(0) @binding(0) var<uniform> step: BurnIn;
@group(0) @binding(1) var picture_sampler: sampler;
@group(0) @binding(2) var picture_tex: texture_2d<f32>;
@group(0) @binding(3) var burnt_tex: texture_2d<f32>;

// Twin of burn in burn-in.ts, with the exponentials worked out there.
fn burn(burnt: f32, light: f32) -> f32 {
  return light + (burnt - light) * select(step.fade, step.rise, light > burnt);
}

// Mean brightness of the picture over one texel of the ghost.
fn exposure(uv: vec2f) -> f32 {
  let texel = 1.0 / vec2f(textureDimensions(burnt_tex));
  let taps = clamp(ceil(vec2f(textureDimensions(picture_tex)) * texel * 0.5), vec2f(1.0), vec2f(4.0));
  var sum = vec3f(0.0);
  for (var y = 0.0; y < taps.y; y += 1.0) {
    for (var x = 0.0; x < taps.x; x += 1.0) {
      let offset = (vec2f(x, y) + 0.5) / taps - 0.5;
      sum += textureSampleLevel(picture_tex, picture_sampler, uv + offset * texel, 0.0).rgb;
    }
  }
  return clamp(dot(sum, vec3f(0.2126, 0.7152, 0.0722)) / (taps.x * taps.y) * step.exposure, 0.0, 1.0);
}

@fragment
fn burn_in_fragment(in: FullscreenVertex) -> Burnt {
  let burnt = burn(textureLoad(burnt_tex, vec2i(in.position.xy), 0).r, exposure(in.uv));
  return Burnt(vec4f(burnt, 0.0, 0.0, 1.0), vec4f(burnt, 0.0, 0.0, 1.0));
}

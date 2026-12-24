// Halation: light scattered inside the glass. A chain of ever smaller copies of the picture is built
// (bloom_down) and folded back together (bloom_up), which costs far less than one wide blur.
@group(0) @binding(0) var bloom_sampler: sampler;
@group(0) @binding(1) var source_tex: texture_2d<f32>;

fn tap(uv: vec2f, offset: vec2f, texel: vec2f) -> vec3f {
  return textureSampleLevel(source_tex, bloom_sampler, uv + offset * texel, 0.0).rgb;
}

// 13 bilinear taps over 6x6 source texels. Every source texel has the same total weight wherever it
// lies, so a one-pixel stroke neither flickers nor changes brightness as it moves.
@fragment
fn bloom_down(in: FullscreenVertex) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(source_tex));
  let uv = in.uv;
  let inner = tap(uv, vec2f(-1.0, -1.0), texel) + tap(uv, vec2f(1.0, -1.0), texel)
            + tap(uv, vec2f(-1.0, 1.0), texel) + tap(uv, vec2f(1.0, 1.0), texel);
  let corners = tap(uv, vec2f(-2.0, -2.0), texel) + tap(uv, vec2f(2.0, -2.0), texel)
              + tap(uv, vec2f(-2.0, 2.0), texel) + tap(uv, vec2f(2.0, 2.0), texel);
  let edges = tap(uv, vec2f(0.0, -2.0), texel) + tap(uv, vec2f(-2.0, 0.0), texel)
            + tap(uv, vec2f(2.0, 0.0), texel) + tap(uv, vec2f(0.0, 2.0), texel);
  let centre = tap(uv, vec2f(0.0), texel);
  return vec4f(max(inner * 0.125 + corners * 0.03125 + edges * 0.0625 + centre * 0.125, vec3f(0.0)), 1.0);
}

// 3x3 tent over the smaller level. Blended into the larger one with the blend constant
// (see lerpFactors in crt-math.ts).
@fragment
fn bloom_up(in: FullscreenVertex) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(source_tex));
  let uv = in.uv;
  let diagonal = tap(uv, vec2f(-1.0, -1.0), texel) + tap(uv, vec2f(1.0, -1.0), texel)
               + tap(uv, vec2f(-1.0, 1.0), texel) + tap(uv, vec2f(1.0, 1.0), texel);
  let axial = tap(uv, vec2f(0.0, -1.0), texel) + tap(uv, vec2f(-1.0, 0.0), texel)
            + tap(uv, vec2f(1.0, 0.0), texel) + tap(uv, vec2f(0.0, 1.0), texel);
  let centre = tap(uv, vec2f(0.0), texel);
  return vec4f(diagonal * 0.0625 + axial * 0.125 + centre * 0.25, 1.0);
}

// Each level is the average of the one above it, in linear light: the texture format decodes and encodes sRGB.
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var source_sampler: sampler;

struct Corner {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn mipmap_vertex(@builtin(vertex_index) index: u32) -> Corner {
  let uv = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return Corner(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}

@fragment
fn mipmap_fragment(in: Corner) -> @location(0) vec4f {
  // Four taps, so that no row or column of a level with an odd size is left out.
  let quarter = 0.25 / vec2f(textureDimensions(source) / 2u);
  return 0.25 * (
    textureSampleLevel(source, source_sampler, in.uv + quarter * vec2f(-1.0, -1.0), 0.0)
    + textureSampleLevel(source, source_sampler, in.uv + quarter * vec2f(1.0, -1.0), 0.0)
    + textureSampleLevel(source, source_sampler, in.uv + quarter * vec2f(-1.0, 1.0), 0.0)
    + textureSampleLevel(source, source_sampler, in.uv + quarter * vec2f(1.0, 1.0), 0.0));
}

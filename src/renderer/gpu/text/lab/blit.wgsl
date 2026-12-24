// Shows a linear light texture on the sRGB canvas, one texel per pixel.
@group(0) @binding(0) var light: texture_2d<f32>;
@group(0) @binding(1) var<uniform> raster: vec4f;

@vertex fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let linear = clamp(textureLoad(light, vec2i(position.xy), 0).rgb + raster.rgb, vec3f(0.0), vec3f(1.0));
  let encoded = select(1.055 * pow(linear, vec3f(1.0 / 2.4)) - 0.055, linear * 12.92, linear <= vec3f(0.0031308));
  return vec4f(encoded, 1.0);
}

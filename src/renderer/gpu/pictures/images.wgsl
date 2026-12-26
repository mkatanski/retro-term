// Pictures as the beam draws them: from the top, line by line, in the light of the phosphor.
const CURVE_POINTS = 33;

struct Screen {
  size: vec2f,          // of the light texture, device px
  pixel: f32,           // one font pixel in device px: the size of a line the beam writes
  monochrome: f32,      // 0 or 1
  hot_color: vec4f,     // linear
  curve: array<vec4f, CURVE_POINTS>,  // light for drives from 0 to 1
}

struct Picture {
  rect: vec4f,          // x, y, width, height in device px
  tone: vec4f,          // black, white, gamma, peak: see Tone in picture-tone.ts
  revealed: f32,        // device px from the top, whole lines; at least the height once the picture is complete
  seed: f32,
  pad: vec2f,
  part: vec4f,          // what of the picture the rect shows: x, y, width, height, 0..1
}

struct Corner {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) index: u32,
}

@group(0) @binding(0) var<uniform> screen: Screen;
@group(0) @binding(1) var<storage, read> pictures: array<Picture>;
@group(0) @binding(2) var picture_sampler: sampler;
@group(1) @binding(0) var picture_tex: texture_2d<f32>;

// Shades between two steps of brightness are mixed from dots, as a machine with few grey levels would.
// The same number is in picture-tone.ts.
const DITHER_STEPS = 12.0;
// Share of the first step that stays black. The same number is in picture-tone.ts.
const FAINT = 0.25;
// How far the glow of the last lines reaches back up, and the noise ahead of the beam down, in lines.
const FRESH_LINES = 9.0;
const NOISE_LINES = 26.0;

@vertex
fn image_vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) index: u32) -> Corner {
  let rect = pictures[index].rect;
  let p = rect.xy + rect.zw * vec2f(f32(corner & 1u), f32(corner >> 1u));
  return Corner(vec4f(p.x / screen.size.x * 2.0 - 1.0, 1.0 - p.y / screen.size.y * 2.0, 0.0, 1.0), index);
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

// Twin of toDrive in picture-tone.ts.
fn to_drive(tone: vec4f, light: f32) -> f32 {
  let drive = pow(clamp((pow(light, 1.0 / 3.0) - tone.x) / (tone.y - tone.x), 0.0, 1.0), tone.z) * tone.w;
  return max(0.0, min(drive, (drive - FAINT / DITHER_STEPS) / (1.0 - FAINT)));
}

fn phosphor_light(drive: f32) -> vec3f {
  let at = clamp(drive, 0.0, 1.0) * f32(CURVE_POINTS - 1);
  let below = min(u32(at), u32(CURVE_POINTS - 2));
  return mix(screen.curve[below].rgb, screen.curve[below + 1u].rgb, at - f32(below));
}

fn pcg(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn hash3(x: f32, y: f32, z: f32) -> f32 {
  return f32(pcg(u32(i32(x)) ^ pcg(u32(i32(y)) ^ pcg(u32(i32(z)))))) / 4294967295.0;
}

// Ordered 4 x 4 pattern, -0.5..0.5.
fn bayer(cell: vec2u) -> f32 {
  let low = cell & vec2u(1u);
  let high = (cell >> vec2u(1u)) & vec2u(1u);
  let fine = 2u * (low.x ^ low.y) + low.y;
  let coarse = 2u * (high.x ^ high.y) + high.y;
  return (f32(4u * fine + coarse) + 0.5) / 16.0 - 0.5;
}

// Where a tap may lie so that nothing beside the part shines in. The edge of the whole picture takes care of itself.
fn within(part: vec4f, footprint: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(picture_tex));
  // Half a texel of the smaller version of the picture that the sampler takes for this footprint.
  let inset = 0.5 * exp2(ceil(max(0.0, log2(max(footprint.x * size.x, footprint.y * size.y))))) / size;
  let end = part.xy + part.zw;
  return vec4f(select(part.xy + inset, vec2f(-1.0), part.xy <= vec2f(0.0)), select(end - inset, vec2f(2.0), end >= vec2f(1.0)));
}

fn sample_picture(p: vec2f, rect: vec4f, part: vec4f) -> vec4f {
  let step = part.zw / rect.zw;
  let uv = part.xy + (p - rect.xy) * step;
  // Four taps, each for a quarter of the area this pixel covers, are sharper than one for all of it.
  let dx = vec2f(step.x * 0.5, 0.0);
  let dy = vec2f(0.0, step.y * 0.5);
  let offset = step * 0.25;
  let area = within(part, step * 0.5);
  return 0.25 * (
    textureSampleGrad(picture_tex, picture_sampler, clamp(uv + offset * vec2f(-1.0, -1.0), area.xy, area.zw), dx, dy)
    + textureSampleGrad(picture_tex, picture_sampler, clamp(uv + offset * vec2f(1.0, -1.0), area.xy, area.zw), dx, dy)
    + textureSampleGrad(picture_tex, picture_sampler, clamp(uv + offset * vec2f(-1.0, 1.0), area.xy, area.zw), dx, dy)
    + textureSampleGrad(picture_tex, picture_sampler, clamp(uv + offset * vec2f(1.0, 1.0), area.xy, area.zw), dx, dy));
}

// Premultiplied light.
fn picture_light(p: vec2f, picture: Picture) -> vec4f {
  let color = sample_picture(p, picture.rect, picture.part);
  if (color.a <= 0.0) { return vec4f(0.0); }
  if (screen.monochrome < 0.5) {
    // White of a picture is no brighter than hot text; colours keep their hue and their proportions.
    return vec4f(color.rgb * luminance(screen.hot_color.rgb) * picture.tone.w, color.a);
  }
  let drive = to_drive(picture.tone, luminance(color.rgb / color.a));
  let cell = vec2u(floor(p / screen.pixel));
  let stepped = floor(drive * DITHER_STEPS + bayer(cell) + 0.5) / DITHER_STEPS;
  return vec4f(phosphor_light(stepped) * color.a, color.a);
}

@fragment
fn image_fragment(in: Corner) -> @location(0) vec4f {
  let picture = pictures[in.index];
  let p = in.position.xy;
  let line = floor((p.y - picture.rect.y) / screen.pixel);
  let beam = floor(picture.revealed / screen.pixel + 0.5);
  let ahead = line - beam;
  if (picture.revealed >= picture.rect.w) { return picture_light(p, picture); }
  if (ahead < 0.0) {
    let light = picture_light(p, picture);
    let fresh = exp((ahead + 1.0) / FRESH_LINES);
    return vec4f(light.rgb * (1.0 + 0.8 * fresh) + phosphor_light(0.45) * (0.7 * fresh * light.a), light.a);
  }
  if (ahead < 1.0) { return vec4f(screen.hot_color.rgb * 1.5, 1.0); }
  let speck = hash3(floor(p.x / screen.pixel), line, beam + picture.seed);
  let density = 0.10 * max(0.0, 1.0 - ahead / NOISE_LINES);
  return vec4f(phosphor_light(0.55) * step(1.0 - density, speck), 0.0);
}

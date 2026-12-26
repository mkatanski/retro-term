// Draws the terminal's cells as emitted light, one texel of the glyph atlas per device px.

// Twin of packTextParams in text-params.ts.
struct TextParams {
  target_size: vec2f,     // device px
  origin: vec2f,          // top-left corner of the first cell, device px
  cell: vec2f,            // device px
  grid: vec2f,            // columns, rows
  cursor_rect: vec4f,     // left, top, right, bottom in device px; empty when there is no cursor
  cursor_light: vec4f,
  cursor_glyph: vec4f,    // glyphs and lines inside the cursor
  dim_color: vec4f,
  text_color: vec4f,
  hot_color: vec4f,
  underline: vec2f,       // top and bottom, device px from the top of the cell
  strike: vec2f,
  cursor_frame: f32,      // thickness of a hollow cursor, 0 when filled
  elapsed: f32,           // seconds since the ages in the cell buffer were measured
  flash_gain: f32,        // extra light of a character that was just written
  blink_on: f32,          // 0 or 1
  monochrome: f32,        // 0 or 1
  font_pixel: f32,        // device px
  overline: vec2f,        // like underline
  double_line: vec4f,     // the upper and the lower one
  wave: vec4f,            // centre, amplitude and thickness; straight without an amplitude
}

// Twin of CellPacker in cell-buffer.ts.
struct Cell {
  glyph_color: vec3f,     // light of the text, and of the lines through and above it
  age: f32,               // seconds
  field_color: vec3f,
  flags_page: u32,        // DrawFlag | page of the atlas << 16
  atlas_position: u32,    // x | y << 16
  line_color: u32,        // of the line below the text: see unpack_light
  size: u32,              // width | height << 16
  offset: u32,            // left | top << 16, signed, from the top-left corner of the cell
}

const UNDERLINE = 1u;
const STRIKETHROUGH = 2u;
const BLINK = 4u;
const COLORED = 8u;
const OVERLINE = 16u;
const FAINT = 256u;
// UNDERLINE_STYLES in cell-grid.ts; 0 is straight.
const UNDERLINE_SHIFT = 5u;
const DOUBLE = 1u;
const CURLY = 2u;
const DOTTED = 3u;
const DASHED = 4u;
const FAINT_GLYPH = 0.45;
const TURN = 6.283185307;
const FLASH_SECONDS = 0.15;
const LUMINANCE = vec3f(0.2126, 0.7152, 0.0722);

@group(0) @binding(0) var<uniform> params: TextParams;
@group(0) @binding(1) var<storage, read> cells: array<Cell>;
@group(0) @binding(2) var atlas: texture_2d_array<f32>;

fn in_cursor(position: vec2f) -> bool {
  let rect = params.cursor_rect;
  if (any(position < rect.xy) || any(position >= rect.zw)) { return false; }
  let frame = params.cursor_frame;
  return frame == 0.0 || any(position < rect.xy + frame) || any(position >= rect.zw - frame);
}

fn is_shown(flags: u32) -> bool {
  return (flags & BLINK) == 0u || params.blink_on > 0.5;
}

/// Light that a fresh character has on top of its settled light.
fn flash(age: f32) -> f32 {
  let rest = 1.0 - clamp((age + params.elapsed) / FLASH_SECONDS, 0.0, 1.0);
  return params.flash_gain * rest * rest;
}

/// Twin of packLight in packed-light.ts.
fn unpack_light(packed: u32) -> vec3f {
  let channels = vec3f(f32(packed & 511u), f32((packed >> 9u) & 511u), f32((packed >> 18u) & 511u));
  return ldexp(channels, vec3i(i32(packed >> 27u) - 24));
}

fn between(y: f32, stretch: vec2f) -> bool {
  return y >= stretch.x && y < stretch.y;
}

/// How much of a pixel the line below the text covers. `at` is in device px from the top-left corner of the cell. Every
/// pattern begins anew in each cell, so all of them go on from one to the next without a seam.
fn line_below(flags: u32, at: vec2f) -> f32 {
  if ((flags & UNDERLINE) == 0u) { return 0.0; }
  let width = params.cell.x;
  let pixel = params.font_pixel;
  let on_line = between(at.y, params.underline);
  switch ((flags >> UNDERLINE_SHIFT) & 7u) {
    case DOUBLE: {
      return f32(between(at.y, params.double_line.xy) || between(at.y, params.double_line.zw));
    }
    case CURLY: {
      let amplitude = params.wave.y;
      if (amplitude == 0.0) { return f32(on_line); }
      let angle = TURN * at.x / width;
      let slope = amplitude * TURN / width * cos(angle);
      let distance = abs(at.y - params.wave.x - amplitude * sin(angle)) / sqrt(1.0 + slope * slope);
      return clamp(0.5 * params.wave.z + 0.5 - distance, 0.0, 1.0);
    }
    case DOTTED: {
      let half_width = floor(0.5 * width);
      let x = select(at.x, at.x - half_width, at.x >= half_width);
      return f32(on_line && x < pixel);
    }
    case DASHED: {
      return f32(on_line && between(at.x, vec2f(pixel, 4.0 * pixel)));
    }
    default: {
      return f32(on_line);
    }
  }
}

@vertex fn field_vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

/// Backgrounds, the lines of the text, and the cursor.
@fragment fn field_fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let local = position.xy - params.origin;
  let at = floor(local / params.cell);
  if (any(at < vec2f(0.0)) || any(at >= params.grid)) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let cell = cells[u32(at.y * params.grid.x + at.x)];
  let inside = local - at * params.cell;
  let is_shown_now = is_shown(cell.flags_page);
  let struck = (cell.flags_page & STRIKETHROUGH) != 0u && between(inside.y, params.strike);
  let topped = (cell.flags_page & OVERLINE) != 0u && between(inside.y, params.overline);
  let lined = (struck || topped) && is_shown_now;
  let below = select(0.0, line_below(cell.flags_page, inside), is_shown_now);
  if (in_cursor(position.xy)) {
    return vec4f(mix(params.cursor_light.rgb, params.cursor_glyph.rgb, select(below, 1.0, lined)), 1.0);
  }
  let light = mix(cell.field_color, unpack_light(cell.line_color), below);
  return vec4f(select(light, cell.glyph_color, lined), 1.0);
}

struct GlyphPixel {
  @builtin(position) position: vec4f,
  @location(0) atlas_position: vec2f,
  @location(1) @interpolate(flat) instance: u32,
}

@vertex fn glyph_vertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> GlyphPixel {
  let cell = cells[instance];
  let size = vec2f(f32(cell.size & 0xffffu), f32(cell.size >> 16u)) * select(0.0, 1.0, is_shown(cell.flags_page));
  let columns = u32(params.grid.x);
  let at = vec2f(f32(instance % columns), f32(instance / columns));
  let offset = vec2f(f32(extractBits(i32(cell.offset), 0u, 16u)), f32(extractBits(i32(cell.offset), 16u, 16u)));
  let corner = vec2f(f32(vertex & 1u), f32((vertex >> 1u) & 1u));
  let pixel = params.origin + at * params.cell + offset + corner * size;
  let clip = pixel / params.target_size * 2.0 - 1.0;
  var out: GlyphPixel;
  out.position = vec4f(clip.x, -clip.y, 0.0, 1.0);
  out.atlas_position = vec2f(f32(cell.atlas_position & 0xffffu), f32(cell.atlas_position >> 16u)) + corner * size;
  out.instance = instance;
  return out;
}

/// What the phosphor makes of the light of an emoji: only its luminance survives.
fn one_phosphor(color: vec3f) -> vec3f {
  let level = pow(dot(color, LUMINANCE), 0.8) * dot(params.hot_color.rgb, LUMINANCE);
  let dim = dot(params.dim_color.rgb, LUMINANCE);
  let text = dot(params.text_color.rgb, LUMINANCE);
  let hot = dot(params.hot_color.rgb, LUMINANCE);
  if (level <= dim) { return params.dim_color.rgb * (level / dim); }
  if (level <= text) { return mix(params.dim_color.rgb, params.text_color.rgb, (level - dim) / (text - dim)); }
  return mix(params.text_color.rgb, params.hot_color.rgb, (level - text) / (hot - text));
}

@fragment fn glyph_fragment(in: GlyphPixel) -> @location(0) vec4f {
  let cell = cells[in.instance];
  let texel = textureLoad(atlas, vec2i(in.atlas_position), i32(cell.flags_page >> 16u), 0);
  var light = cell.glyph_color;
  if ((cell.flags_page & COLORED) != 0u) {
    light = select(texel.rgb, one_phosphor(texel.rgb), params.monochrome > 0.5) * select(1.0, FAINT_GLYPH, (cell.flags_page & FAINT) != 0u);
  } else if (in_cursor(in.position.xy)) {
    return vec4f(params.cursor_glyph.rgb, texel.a);
  }
  return vec4f(light * (1.0 + flash(cell.age)), texel.a);
}

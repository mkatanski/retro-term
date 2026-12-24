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
  pad0: f32,
  pad1: f32,
  pad2: f32,
}

// Twin of CellPacker in cell-buffer.ts.
struct Cell {
  glyph_color: vec3f,
  age: f32,               // seconds
  field_color: vec3f,
  flags: u32,             // DrawFlag
  atlas_position: u32,    // x | y << 16
  atlas_page: u32,
  size: u32,              // width | height << 16
  offset: u32,            // left | top << 16, signed, from the top-left corner of the cell
}

const UNDERLINE = 1u;
const STRIKETHROUGH = 2u;
const BLINK = 4u;
const COLORED = 8u;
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

@vertex fn field_vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

/// Backgrounds, underline, strikethrough and cursor.
@fragment fn field_fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let local = position.xy - params.origin;
  let at = floor(local / params.cell);
  if (any(at < vec2f(0.0)) || any(at >= params.grid)) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let cell = cells[u32(at.y * params.grid.x + at.x)];
  let y = local.y - at.y * params.cell.y;
  let underlined = (cell.flags & UNDERLINE) != 0u && y >= params.underline.x && y < params.underline.y;
  let struck = (cell.flags & STRIKETHROUGH) != 0u && y >= params.strike.x && y < params.strike.y;
  let lined = (underlined || struck) && is_shown(cell.flags);
  if (in_cursor(position.xy)) {
    return vec4f(select(params.cursor_light.rgb, params.cursor_glyph.rgb, lined), 1.0);
  }
  return vec4f(select(cell.field_color, cell.glyph_color, lined), 1.0);
}

struct GlyphPixel {
  @builtin(position) position: vec4f,
  @location(0) atlas_position: vec2f,
  @location(1) @interpolate(flat) instance: u32,
}

@vertex fn glyph_vertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> GlyphPixel {
  let cell = cells[instance];
  let size = vec2f(f32(cell.size & 0xffffu), f32(cell.size >> 16u)) * select(0.0, 1.0, is_shown(cell.flags));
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
  let texel = textureLoad(atlas, vec2i(in.atlas_position), i32(cell.atlas_page), 0);
  let colored = (cell.flags & COLORED) != 0u;
  var light = cell.glyph_color;
  if (colored) {
    light *= select(texel.rgb, one_phosphor(texel.rgb), params.monochrome > 0.5);
  } else if (in_cursor(in.position.xy)) {
    return vec4f(params.cursor_glyph.rgb, texel.a);
  }
  return vec4f(light * (1.0 + flash(cell.age)), texel.a);
}

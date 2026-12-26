// Turns the light of the picture into what a camera in front of the monitor would see.
// Everything is linear light until encode() at the very end.
struct Crt {
  beam_gain: f32,       // BRIGHTNESS knob as beam current, 1 at the default
  glow_gain: f32,       // GLOW knob: how much halation the glass adds
  scan_period: f32,     // device px, whole
  scan_depth: f32,
  jitter_px: f32,       // largest horizontal shake of a line, device px
  noise: f32,           // peak snow, share of text brightness
  white: f32,           // display headroom: 1 on SDR
  hum: f32,
  chroma_px: f32,       // colour misregistration in the corners, device px
  grille: f32,
  shape: f32,           // effect level 0..1: vignette
  tear: f32,            // glitch
  roll: f32,
  deflection: f32,      // 1: warm-up and collapse bend the picture; 0: they only fade it
  ghost: f32,           // extra glow of the raster where something has burnt in fully
  coil: f32,            // field of the degauss coil that moves the picture, 0..1
  dip: f32,             // share of the light lost while the coil draws current
  dirt: f32,            // on the glass, from the GLASS setting
  slide_x: f32,         // how far the reflection has moved, in glass widths
  slide_y: f32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> crt: Crt;
@group(0) @binding(2) var light_sampler: sampler;
@group(0) @binding(3) var phosphor_tex: texture_2d<f32>;
@group(0) @binding(4) var bloom_tex: texture_2d<f32>;
@group(0) @binding(5) var chassis_tex: texture_2d<f32>;
@group(0) @binding(6) var burn_tex: texture_2d<f32>;
@group(0) @binding(7) var dirt_tex: texture_2d<f32>;

// Raster brightness falls off from a point a little above the middle of the tube.
const DOME_CENTRE = vec2f(0.0, -0.18);
const DOME_FALLOFF = 0.47;
const DOME_PEAK = 0.96;
// The bezel shades a band of the recessed glass this wide, in reference px.
const RIM_WIDTH = 40.0;
const RIM_SHADE = 0.45;
const HUM_SECONDS = 8.0;
// Share of the halo that brightens a lit stroke itself, under the scanlines. The rest of it only shows around the
// strokes, so the GLOW knob never washes the scanlines out of the letters.
const GLOW_ON_STROKE = 0.15;
// Brightest the halo can get next to a stroke, as a share of nominal text brightness.
const HALO_CEILING = 1.2;
// Unevenness of the phosphor coating, per device pixel: keeps the dark gradients of the raster from banding.
const PHOSPHOR_GRAIN = 0.07;

fn pcg(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

// 0..1
fn hash3(x: u32, y: u32, z: u32) -> f32 {
  return f32(pcg(x ^ pcg(y ^ pcg(z)))) / 4294967295.0;
}

// Three independent values in 0..1 that depend only on the device pixel: static grain and dither.
fn pixel_noise(p: vec2f) -> vec3f {
  let a = pcg(u32(p.x) ^ pcg(u32(p.y)));
  let b = pcg(a);
  return vec3f(f32(a & 0xffffu), f32(a >> 16u), f32(b >> 16u)) / 65535.0;
}

fn hash3f(x: f32, y: f32, z: f32) -> f32 {
  return hash3(u32(i32(floor(x))), u32(i32(floor(y))), u32(i32(floor(z))));
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn sd_round_box(p: vec2f, half_size: vec2f, radius: f32) -> f32 {
  let q = abs(p) - half_size + radius;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

fn scanline_triangle(x: f32) -> f32 {
  return 0.5 - abs(fract(x + 0.25) - 0.5);
}

// Twin of scanlineProfile in crt-math.ts. Keep both identical.
fn scanline_profile(phase: f32, width: f32, depth: f32) -> f32 {
  return 1.0 + depth * (scanline_triangle(phase + width * 0.5) - scanline_triangle(phase - width * 0.5)) / width;
}

// Twin of toneCurve in crt-math.ts. Keep both identical.
fn tone_curve(x: f32, white: f32) -> f32 {
  let knee = 0.85 * white;
  let range = white - knee;
  return select(knee + range * (1.0 - exp(-(x - knee) / range)), x, x <= knee);
}

// Twin of toneMap in crt-math.ts: the brightest channel is rolled off and the others follow, so the hue stays.
fn tone_map(color: vec3f, white: f32) -> vec3f {
  let peak = max(color.r, max(color.g, color.b));
  return color * (tone_curve(peak, white) / max(peak, 1e-6));
}

// Twin of srgbEncode in crt-math.ts.
fn srgb_encode(color: vec3f) -> vec3f {
  let c = max(color, vec3f(0.0));
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

// 1 inside a box of half-size `half_px` around 0, falling to 0 over one pixel.
fn box_mask(offset_px: vec2f, half_px: vec2f) -> f32 {
  let inside = clamp(half_px - abs(offset_px) + 0.5, vec2f(0.0), vec2f(1.0));
  return inside.x * inside.y;
}

fn in_picture(s: vec2f) -> f32 {
  let inside = step(vec2f(0.0), s) * step(s, vec2f(1.0));
  return inside.x * inside.y;
}

fn picture_light(s: vec2f) -> vec3f {
  return textureSampleLevel(phosphor_tex, light_sampler, s, 0.0).rgb * in_picture(s);
}

// Raster colour for a brightness level of 1 (middle of the tube) down to 0.
fn raster_color(level: f32) -> vec3f {
  let centre = frame.raster_centre.rgb;
  let edge = frame.raster_edge.rgb;
  let edge_level = luminance(edge) / max(luminance(centre), 1e-6);
  let above = mix(edge, centre, clamp((level - edge_level) / max(1.0 - edge_level, 1e-6), 0.0, 1.0));
  return above * min(level / max(edge_level, 1e-6), 1.0);
}

// Light leaving the glass at device pixel `p`; `depth_px` is how far inside the glass border it lies.
fn screen_light(p: vec2f, depth_px: f32) -> vec3f {
  let size = vec2f(textureDimensions(phosphor_tex));
  // Whole-pixel origin: without curvature every texel of the picture lands on exactly one pixel.
  let glass = (p - round(frame.screen.xy)) / size;
  let still_tube = display_to_content(glass, frame.curvature, frame.sag);
  let n = still_tube * 2.0 - 1.0;
  let corner = dot(n, n) * 0.5;
  let fx = crt.shape;
  let shaped = crt.deflection;

  // The field of the degauss coil bends the beam, and with it everything the beam draws.
  var tube = still_tube;
  var field: CoilField;
  if (crt.coil > 0.0) {
    field = coil_field(n, size * 0.5);
    tube += field.shift / size;
  }

  // Tube state. Warming up, the picture is dim, soft and a little too large; switching off, the
  // deflection dies first vertically, then horizontally. Without effects or motion both are plain fades.
  let power = clamp(frame.power, 0.0, 1.0);
  let collapse = clamp(frame.collapse, 0.0, 1.0);
  let cold = 1.0 - power;
  let to_line = smoothstep(0.0, 0.5, collapse) * shaped;
  let to_dot = smoothstep(0.5, 0.9, collapse) * shaped;
  let overscan = 1.0 + 0.05 * cold * cold * shaped;
  let extent = max(vec2f(1.0 - to_dot, 1.0 - to_line) * overscan, vec2f(1e-4));
  let picture = (tube - 0.5) / extent + 0.5;
  let scanned = box_mask((tube - 0.5) * size, 0.55 * extent * size);
  let focus = mix(1.0, smoothstep(0.0, 1.0, power), shaped) * (1.0 - to_line);
  let beam_power = mix(power * (1.0 - collapse), pow(power, 2.2) * (1.0 + 2.0 * to_line) * (1.0 - smoothstep(0.42, 0.5, collapse)), shaped);
  let raster_power = mix(power * (1.0 - collapse), pow(power, 1.3), shaped);

  // Signal faults move the picture inside the raster.
  var s = picture;
  let line = floor(tube.y * size.y / crt.scan_period);
  let slow = sin(line * 0.045 + frame.time * 11.0) * sin(line * 0.013 - frame.time * 3.1);
  let twitch = hash3f(line, frame.frame_index, 1.0) * 2.0 - 1.0;
  s.x += (0.75 * slow + 0.25 * twitch) * crt.jitter_px / size.x;

  let slice = floor(frame.time * 30.0);
  let band = floor(picture.y * 26.0 + hash3f(slice, 0.0, 2.0) * 26.0);
  let torn = step(0.62, hash3f(band, slice, 3.0));
  s.x += crt.tear * (torn * (hash3f(band, slice, 4.0) - 0.5) * 0.14 + 0.012 * sin(picture.y * 37.0 + frame.time * 61.0));

  let rolling = step(1e-5, crt.roll);
  s.y = mix(s.y, fract(s.y + crt.roll), rolling);
  // The blanking interval is the dark bar that travels with a rolling picture.
  let blanking = mix(1.0, smoothstep(0.0, 0.025, min(s.y, 1.0 - s.y)), rolling);

  // Red and blue land a little apart from green, more so towards the corners.
  let split = (n * corner * crt.chroma_px + vec2f(crt.tear * 5.0 * frame.dpr, 0.0)) / size;
  var sharp = vec3f(picture_light(s + split).r, picture_light(s).g, picture_light(s - split).b);
  if (crt.coil > 0.0) { sharp = disturbed_light(s, split, sharp, field, size); }
  let halo = textureSampleLevel(bloom_tex, light_sampler, s, 0.0).rgb * in_picture(s);
  let signal = mix(halo * 1.4, sharp, focus) * blanking;

  // Bare raster: the tube glows even where the signal is black.
  let dome_offset = n - DOME_CENTRE;
  let dome_fall = 1.0 + DOME_FALLOFF * dot(dome_offset, dome_offset);
  let dome = mix(1.0, DOME_PEAK / (dome_fall * dome_fall), fx);
  let rim = mix(RIM_SHADE, 1.0, smoothstep(0.0, RIM_WIDTH * frame.scale * frame.dpr, depth_px));
  let coating = 1.0 + PHOSPHOR_GRAIN * fx * (pixel_noise(p).z - 0.5);
  var raster = raster_color(dome * rim) * coating * crt.beam_gain * raster_power * scanned * mix(0.35, 1.0, blanking);
  if (crt.ghost > 0.0) {
    // The ghost sits in the coating: it stays where it is on the glass when the picture shrinks or is shaken. Light and
    // the halo around it hide it, so that it never takes contrast from text, dark letters on a bright field included.
    let burnt = textureSampleLevel(burn_tex, light_sampler, display_to_content(glass, frame.curvature, 0.0), 0.0).r;
    let lit = max(luminance(sharp) * 50.0, luminance(halo) * 7.0) / max(luminance(frame.text_color.rgb), 1e-4);
    raster *= 1.0 + crt.ghost * burnt * clamp(1.15 - lit, 0.0, 1.0);
  }

  // Nominal text brightness is what the bright half of a scanline shows; the raster colour is the mean of both.
  let text_gain = crt.beam_gain * beam_power / (1.0 + crt.scan_depth);
  let hot = min(halo, sharp) * (GLOW_ON_STROKE * crt.glow_gain * focus * blanking);
  var beam = (signal + hot) * text_gain * (1.0 - 0.12 * corner * fx) * rim + raster;
  beam += frame.text_color.rgb * (0.45 * frame.flash * rim * scanned);

  if (crt.coil > 0.0) { beam = coil_colors(beam, raster, rim * scanned * coating * beam_power, field); }

  // Snow: noise on the video signal, as often darker as brighter, in streaks along the lines.
  let grain = floor(tube * size / vec2f(2.0 * frame.dpr, frame.dpr));
  let speck = hash3f(grain.x, grain.y, frame.frame_index);
  beam = max(beam + frame.text_color.rgb * ((speck * speck * speck - 0.25) * crt.noise * scanned * rim), vec3f(0.0));

  // Scanlines belong to the tube, so they follow the curvature and ignore a rolling picture.
  beam *= scanline_profile(tube.y * size.y / crt.scan_period, 1.0 / crt.scan_period, crt.scan_depth * (1.0 - to_line));

  // Aperture grille of the colour tube: one stripe per device pixel, so it cannot beat either.
  let stripe = u32(p.x) % 3u;
  let grille = vec3f(1.0 - crt.grille) + vec3f(3.0 * crt.grille) * vec3f(f32(stripe == 0u), f32(stripe == 1u), f32(stripe == 2u));
  beam *= grille;

  // Mains hum: a faint bright bar drifting down the screen.
  let hum_y = fract(tube.y - frame.time / HUM_SECONDS) - 0.5;
  beam *= 1.0 + crt.hum * exp(-hum_y * hum_y / 0.02);

  // Halation is scattered in the glass after the phosphor, so scanlines do not cut it.
  // Dark letters on a lit block sit in the middle of its halo: there it is held back, or they would fill up.
  let crowded = smoothstep(0.25, 0.70, luminance(halo) / max(luminance(frame.text_color.rgb), 1e-4));
  let around = max(halo - sharp, vec3f(0.0)) * (1.0 - 0.7 * crowded) / (1.0 + crowded * crt.glow_gain);
  // However far the knob is turned, the halo stays dimmer than the stroke it surrounds: letters must not turn hollow.
  let spread = around * crt.glow_gain;
  let glow = spread / (1.0 + luminance(spread) / (HALO_CEILING * max(luminance(frame.text_color.rgb), 1e-4))) * (text_gain * blanking * rim);

  // The picture collapsed to a line, then to a dot.
  let from_centre = (tube - 0.5) * size;
  let half_length = (1.0 - to_dot) * 0.5 * size.x;
  let along = max(abs(from_centre.x) - half_length, 0.0) / (3.0 * frame.dpr);
  let across = from_centre.y / (1.5 * frame.dpr);
  let core = exp(-across * across - along * along);
  let fog = 0.1 * exp(-abs(from_centre.y) / (16.0 * frame.dpr) - along * 0.2);
  let streak = frame.hot_color.rgb * ((core * 3.0 + fog) * to_line * to_line * (1.0 - smoothstep(0.82, 1.0, collapse)) * power);

  var light = (beam + glow + streak) * (frame.flicker * (1.0 - crt.dip));
  if (crt.coil > 0.0) { light *= field.light; }

  // The glass itself: a faint sheen of room light on its upper curve.
  let sheen = smoothstep(-0.25, -1.0, n.y) * (1.0 - 0.35 * n.x * n.x) * rim;
  light += vec3f(0.8, 0.9, 1.0) * (0.0012 * sheen);
  return light;
}

// Linear premultiplied -> tone-mapped, sRGB-encoded, premultiplied, as the canvas expects.
fn encode(color: vec4f, p: vec2f) -> vec4f {
  let alpha = clamp(color.a, 0.0, 1.0);
  let straight = color.rgb / max(alpha, 1e-4);
  // A fixed triangular dither of one code hides banding in the dark gradients of the raster and the metal.
  let noise = pixel_noise(p);
  let dither = (noise.x + noise.y - 1.0) / 255.0;
  let encoded = max(srgb_encode(tone_map(straight, crt.white)) + dither, vec3f(0.0));
  return vec4f(encoded * alpha, alpha);
}

@fragment
fn composite_fragment(in: FullscreenVertex) -> @location(0) vec4f {
  let p = in.position.xy;
  let chassis = textureLoad(chassis_tex, vec2i(p), 0);
  let half_size = frame.screen.zw * 0.5;
  let depth_px = -sd_round_box(p - frame.screen.xy - half_size, half_size, frame.screen_radius);
  let coverage = clamp(depth_px + 0.5, 0.0, 1.0);
  var color = chassis;
  if (coverage > 0.0) {
    // Behind the glass the chassis is transparent and holds only what the glass reflects. The monitor has no hole:
    // the picture fills what the metal leaves open, and the result is opaque.
    var reflected = chassis.rgb;
    // The drawer comes out in front of the glass and has none of its dirt on it.
    if (crt.dirt > 0.0) { reflected = mix(dirty_reflection(p, depth_px, chassis.rgb), chassis.rgb, chassis.a); }
    color = vec4f(reflected + screen_light(p, depth_px) * (1.0 - chassis.a), 1.0);
  }
  return encode(color, p);
}

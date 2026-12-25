// Bake, pass 1: what the chassis is made of. Works in reference px with the origin at the body's top-left corner,
// so the wear stays where it is when the window grows. Heights are reference px above the flat panel.
@group(0) @binding(0) var<uniform> C: Chassis;
@group(0) @binding(1) var label_atlas: texture_2d<f32>;

struct Surface {
  albedo: vec3f,
  gloss: f32,
  height: f32,
  // Pale screen-printed ink: it stays readable in the shade of a knob.
  ink: f32,
}

struct MaterialOut {
  @location(0) albedo: vec4f,   // rgb albedo, a gloss
  @location(1) height: vec4f,   // r height, g legend ink
}

const PAINT = vec3f(0.60, 0.545, 0.44);
const PRIMER = vec3f(0.84, 0.81, 0.74);
const STAIN = vec3f(0.70, 0.60, 0.46);
const RUST = vec3f(0.60, 0.48, 0.34);
const LIP = vec3f(0.125, 0.112, 0.094);
// Dust settles on the lip's upper run and nowhere else.
const LIP_DUST = vec3f(0.170, 0.142, 0.108);
const SLOPE = vec3f(0.125, 0.118, 0.102);
const PLATE = vec3f(0.34, 0.285, 0.20);
const LETTER = vec3f(0.90, 0.85, 0.74);
const SLOT = vec3f(0.21, 0.215, 0.195);
const SCREW = vec3f(0.13, 0.13, 0.12);
const RUBBER = vec3f(0.012, 0.011, 0.010);
const KNOB_FACE = vec3f(0.200, 0.190, 0.162);

const EDGE = 3.0;
const LIP_WIDTH = 8.0;
const LIP_HEIGHT = 9.0;
const GLASS_DEPTH = 12.0;
const SKIRT_HEIGHT = 4.0;
const FACE_HEIGHT = 8.0;
const DIAL = vec3f(0.050, 0.047, 0.041);
const DIAL_HEIGHT = 1.4;

fn ref_rect(rect: vec4f) -> vec4f {
  return vec4f((rect.xy - C.body.xy) / C.window.w, rect.zw / C.window.w);
}

fn ref_circle(circle: vec4f) -> vec4f {
  return vec4f((circle.xy - C.body.xy) / C.window.w, circle.z / C.window.w, circle.w);
}

// Antialiased coverage of a shape from its distance in reference px.
fn cover(distance: f32) -> f32 {
  return clamp(0.5 - distance * C.window.w, 0.0, 1.0);
}

fn over(base: Surface, top: Surface, amount: f32) -> Surface {
  return Surface(
    mix(base.albedo, top.albedo, amount),
    mix(base.gloss, top.gloss, amount),
    mix(base.height, top.height, amount),
    mix(base.ink, top.ink, amount),
  );
}

// One family of vertical dirt bands: strength across the band in x, a random number per band in y.
fn streak_band(x: f32, width: f32, density: f32, seed: u32) -> vec2f {
  let cell = i32(floor(x / width));
  if (rand1(cell, seed) > density) {
    return vec2f(0.0);
  }
  let f = fract(x / width);
  let centre = 0.3 + 0.4 * rand1(cell, seed + 1u);
  let half = 0.05 + 0.25 * rand1(cell, seed + 2u);
  return vec2f(1.0 - smoothstep(half * 0.25, half, abs(f - centre)), rand1(cell, seed + 3u));
}

// Dirt that ran down from the line y = from_y. x: dark rust and soot, y: pale water marks.
fn streaks(q: vec2f, from_y: f32, reach: f32, seed: u32) -> vec2f {
  let y = q.y - from_y;
  if (y < 0.0) {
    return vec2f(0.0);
  }
  var marks = vec2f(0.0);
  let wobble = (value_noise(vec2f(q.x * 0.03, q.y * 0.012), seed) - 0.5) * 2.0;
  for (var i = 0u; i < 5u; i++) {
    let width = 2.2 * pow(2.3, f32(i));
    let band = streak_band(q.x + wobble, width, 0.5, seed + 31u * (i + 1u));
    let length = reach * (0.5 + 2.6 * band.y * band.y);
    let fade = 1.0 - smoothstep(length * 0.45, length, y);
    let ragged = 0.5 + 0.5 * value_noise(vec2f(q.x * 0.7, q.y * 0.045), seed + 9u + i);
    // Hairlines and the widest washes are faint; the runs a few px wide carry the look.
    let weight = 1.0 - 0.55 * abs(f32(i) - 1.8) / 2.2;
    let strength = band.x * fade * ragged * weight * (0.25 + 0.75 * fract(band.y * 7.31));
    if (fract(band.y * 3.17) < 0.68) {
      marks.x += strength;
    } else {
      marks.y += strength;
    }
  }
  return min(marks, vec2f(1.5, 1.0));
}

// Thin pale scratches, 20 to 60 px long, mostly rising to the right.
fn scratches(q: vec2f) -> f32 {
  let cell_size = 64.0;
  let home = vec2i(floor(q / cell_size));
  var amount = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let cell = home + vec2i(i, j);
      if (rand(cell, 71u) > 0.5) {
        continue;
      }
      let centre = (vec2f(cell) + rand2(cell, 72u)) * cell_size;
      let pick = rand2(cell, 73u);
      let angle = -0.45 + (pick.x - 0.5) * 1.5;
      let half = 10.0 + 20.0 * pick.y;
      let dir = vec2f(cos(angle), sin(angle));
      let rel = q - centre;
      let along = abs(dot(rel, dir));
      let across = abs(dot(rel, vec2f(-dir.y, dir.x)));
      let body = 1.0 - smoothstep(half * 0.5, half, along);
      let line = 1.0 - smoothstep(0.2, 0.7, across);
      amount = max(amount, body * line * (0.35 + 0.65 * rand(cell, 74u)));
    }
  }
  return amount;
}

// Small chips where the paint came off.
fn chips(q: vec2f) -> f32 {
  var amount = 0.0;
  for (var layer = 0u; layer < 2u; layer++) {
    let cell_size = 34.0 + 55.0 * f32(layer);
    let shifted = q + 17.0 * f32(layer);
    let cell = vec2i(floor(shifted / cell_size));
    if (rand(cell, 81u + layer) > 0.5) {
      continue;
    }
    let centre = (vec2f(cell) + 0.12 + 0.76 * rand2(cell, 83u + layer)) * cell_size;
    let size = rand(cell, 85u + layer);
    let radius = 0.45 + (1.3 + 1.8 * f32(layer)) * size * size * size;
    let ragged = 0.65 + 0.7 * value_noise(shifted * 1.1, 87u);
    amount = max(amount, 1.0 - smoothstep(radius * 0.55, radius, length(shifted - centre) / ragged));
  }
  return amount;
}

fn paint(q: vec2f, size: vec2f) -> Surface {
  let cloud = fbm(q / 210.0, 4, 11u);
  let blotch = fbm(q / 62.0 + 40.0, 5, 12u);
  let grain = value_noise(q * 1.9, 13u);
  let peel = value_noise(q / 3.5, 14u);

  var albedo = PAINT * (0.80 + 0.36 * cloud);
  let stain = smoothstep(0.46, 0.70, blotch);
  albedo = mix(albedo, albedo * STAIN, stain * 0.7);

  let recess = ref_rect(C.recess);
  let marks = streaks(q, 0.0, 150.0, 21u) + streaks(q, recess.y + recess.w, 60.0, 22u);
  albedo = mix(albedo, albedo * RUST, clamp(marks.x * 0.95, 0.0, 0.92));
  albedo = mix(albedo, PRIMER * 0.9, clamp(marks.y * 0.24, 0.0, 0.5));

  let low = smoothstep(0.55, 1.0, q.y / size.y);
  albedo *= 1.0 - 0.22 * low * (0.4 + 0.6 * cloud);
  // Soot gathers along the middle of the top strip.
  let middle = exp(-pow((q.x / size.x - 0.47) * 3.2, 2.0)) * (1.0 - smoothstep(20.0, 110.0, q.y));
  albedo *= 1.0 - 0.20 * middle * smoothstep(0.3, 0.7, fbm(q / 48.0 + 9.0, 4, 15u));

  let scratch = scratches(q);
  let chip = chips(q);
  albedo = mix(albedo, PRIMER, max(scratch * 0.5, chip * 0.9));
  albedo *= 0.95 + 0.10 * grain;

  let height = (grain - 0.5) * 0.10 + (peel - 0.5) * 0.16 - scratch * 0.07 - chip * 0.08;
  return Surface(albedo, 0.22 + 0.3 * chip - 0.12 * stain, height, 0.0);
}

// The raised lip around the tube and the dark slope down to the glass.
fn recess_frame(base: Surface, q: vec2f) -> Surface {
  let rect = ref_rect(C.recess);
  let radius = C.radii.y / C.window.w;
  let d = sd_round_rect(q, rect, radius);
  var under = base;
  under.albedo *= 1.0 - 0.6 * exp(-max(d, 0.0) / 9.0);
  if (d > 1.0) {
    return under;
  }
  let inner = sd_round_rect(q, ref_rect(C.screen), C.radii.z / C.window.w);
  let depth = -d;
  let wall = smoothstep(0.0, 1.8, depth);
  let past_lip = max(depth - LIP_WIDTH, 0.0);
  let t = clamp(past_lip / max(past_lip + max(inner, 0.0), 1e-3), 0.0, 1.0);
  let on_slope = smoothstep(0.0, 0.10, t);

  let dust = fbm(q / 26.0, 4, 41u);
  let grain = value_noise(q * 1.7, 42u);
  let outward = normalize(q - clamp(q, rect.xy + radius, rect.xy + rect.zw - radius) + vec2f(1e-4, 0.0));
  let upper = smoothstep(0.35, 0.95, -outward.y);
  var frame: Surface;
  frame.ink = 0.0;
  frame.albedo = mix(mix(LIP, LIP_DUST, upper) * (0.82 + 0.36 * dust), SLOPE * (0.85 + 0.3 * dust), on_slope);
  frame.gloss = mix(0.30, 0.42, on_slope);
  frame.height = mix(LIP_HEIGHT * wall, -GLASS_DEPTH, t) + (grain - 0.5) * 0.08;
  return over(under, frame, cover(d));
}

fn label_ink(pixel: vec2f, first: i32, last: i32) -> f32 {
  let ip = vec2i(floor(pixel));
  var ink = 0.0;
  for (var i = first; i < last; i++) {
    let rect = vec4i(C.labels[i]);
    let local = ip - rect.xy;
    if (local.x >= 0 && local.y >= 0 && local.x < rect.z && local.y < rect.w) {
      ink = max(ink, textureLoad(label_atlas, vec2i(C.label_cells[i].xy) + local, 0).r);
    }
  }
  return ink;
}

// A thin tag fixed on top of the paint, with the name stamped into it.
fn name_plate(base: Surface, q: vec2f, pixel: vec2f) -> Surface {
  let d = sd_round_rect(q, ref_rect(C.plate), 1.5);
  if (d > 6.0) {
    return base;
  }
  var under = base;
  under.albedo *= 1.0 - 0.35 * exp(-max(d, 0.0) / 1.6);

  let tone = 0.86 + 0.28 * fbm(q / 24.0, 3, 51u);
  var plate: Surface;
  plate.albedo = mix(PLATE * tone, base.albedo * 0.55, 0.4);
  plate.gloss = 0.34;
  plate.height = base.height * 0.6 + 1.2 * smoothstep(0.0, 0.9, -d);

  let ink = label_ink(pixel, 0, 1);
  let kept = ink * (0.78 + 0.22 * value_noise(q * 0.9, 52u));
  plate.albedo = mix(plate.albedo, LETTER, kept);
  plate.ink = kept;
  plate.height -= 0.16 * ink;
  return over(under, plate, cover(d));
}

// Distance to the nearest of `count` parallel slots centred in `rect`.
fn slot_distance(q: vec2f, rect: vec4f, count: f32, pitch: f32, slot: f32, upright: bool) -> f32 {
  let along = select(q.y - rect.y, q.x - rect.x, upright);
  let extent = select(rect.w, rect.z, upright);
  let first = (extent - (count - 1.0) * pitch) * 0.5;
  let centre = first + clamp(round((along - first) / pitch), 0.0, count - 1.0) * pitch;
  var hole = vec4f(rect.x, rect.y + centre - slot * 0.5, rect.z, slot);
  if (upright) {
    hole = vec4f(rect.x + centre - slot * 0.5, rect.y, slot, rect.w);
  }
  return sd_round_rect(q, hole, 1.3);
}

fn slots(base: Surface, d: f32) -> Surface {
  if (d > 4.0) {
    return base;
  }
  var under = base;
  under.albedo = mix(under.albedo, PRIMER * 0.9, 0.22 * (1.0 - smoothstep(0.0, 1.1, d)));
  let hole = Surface(SLOT, 0.1, -7.0 * smoothstep(0.0, 1.4, -d), 0.0);
  return over(under, hole, cover(d));
}

fn screw(base: Surface, q: vec2f, head: vec4f) -> Surface {
  let rel = q - head.xy;
  let r = length(rel);
  let radius = head.z * 0.93;
  if (r > radius + 5.0) {
    return base;
  }
  var under = base;
  under.albedo *= 1.0 - 0.5 * exp(-max(r - radius, 0.0) / 1.5);
  under.height -= 0.5 * (1.0 - smoothstep(0.0, 1.6, r - radius));

  let k = clamp(r / radius, 0.0, 1.0);
  let dir = vec2f(cos(head.w), sin(head.w));
  let across = abs(dot(rel, vec2f(-dir.y, dir.x)));
  let along = abs(dot(rel, dir));
  let slot = (1.0 - smoothstep(0.7, 1.2, across)) * (1.0 - smoothstep(radius * 0.86, radius * 0.96, along));
  var metal: Surface;
  metal.ink = 0.0;
  metal.albedo = mix(SCREW * (0.8 + 0.4 * value_noise(q * 0.8, 61u)), vec3f(0.015), slot);
  metal.gloss = 0.6;
  metal.height = 1.5 * sqrt(1.0 - 0.9 * k * k) - 1.6 * slot;
  return over(under, metal, cover(r - radius));
}

// Black skirt with a dark, slightly domed cap. The pointer line is drawn every frame.
fn knob(base: Surface, q: vec2f, at: vec4f) -> Surface {
  let rel = q - at.xy;
  let r = length(rel);
  let radius = at.z * 0.98;
  let face_radius = at.z * 0.77;
  if (r > radius + 1.0) {
    return base;
  }
  let skirt = 1.0 - clamp((radius - r) / 2.4, 0.0, 1.0);
  let bevel = 1.0 - clamp((face_radius - r) / 2.4, 0.0, 1.0);
  let on_face = cover(r - face_radius);
  let dome = 0.9 * (1.0 - (r * r) / (face_radius * face_radius));
  let grain = value_noise(vec2f(q.x * 0.9, q.y * 0.06), 65u);

  var part: Surface;
  part.ink = 0.0;
  part.albedo = mix(RUBBER, KNOB_FACE * (0.85 + 0.3 * grain), on_face);
  part.gloss = mix(0.25, 0.36, on_face);
  part.height = SKIRT_HEIGHT * sqrt(1.0 - skirt * skirt) + on_face * (FACE_HEIGHT * sqrt(max(1.0 - bevel * bevel, 0.0)) + dome);
  return over(base, part, cover(r - radius));
}

// The fixed part of a rotary switch: a dark dial with a mark at each detent and the fluted foot of the knob.
// Its grip turns, so it is drawn every frame.
fn switch_dial(base: Surface, q: vec2f, index: i32) -> Surface {
  let at = ref_circle(C.switches[index]);
  let rel = q - at.xy;
  let r = length(rel);
  let radius = at.z * 0.97;
  if (r > radius + 4.0) {
    return base;
  }
  var under = base;
  under.albedo *= 1.0 - 0.45 * exp(-max(r - radius, 0.0) / 1.3);

  let turned = value_noise(vec2f(r * 2.2, atan2(rel.y, rel.x) * 1.5), 66u);
  let edge = 1.0 - clamp((radius - r) / 1.3, 0.0, 1.0);
  var part: Surface;
  part.albedo = DIAL * (0.75 + 0.5 * turned);
  part.albedo = mix(part.albedo, PRIMER * 0.5, edge * edge * (0.35 + 0.6 * value_noise(q / 4.0, 67u)));
  part.gloss = 0.42;
  part.height = DIAL_HEIGHT * sqrt(1.0 - edge * edge);
  part.ink = 0.0;
  for (var i = 0; i < SWITCH_LAMPS; i++) {
    let lamp = C.switch_lamps[index * SWITCH_LAMPS + i];
    if (lamp.z <= 0.0) {
      continue;
    }
    let dir = normalize(lamp.xy - C.switches[index].xy);
    let mark = cover(sd_segment(rel, dir * at.z * 0.79, dir * at.z * 0.88) - 0.75);
    let kept = mark * (0.75 + 0.25 * value_noise(q * 0.9, 68u));
    part.albedo = mix(part.albedo, LETTER, kept);
    part.ink = max(part.ink, kept);
  }

  let flutes = 0.45 * cos(atan2(rel.y, rel.x) * 26.0);
  let foot_radius = at.z * SWITCH_FOOT + flutes * smoothstep(at.z * 0.45, at.z * 0.6, r);
  let foot_edge = 1.0 - clamp((foot_radius - r) / 2.6, 0.0, 1.0);
  let foot = Surface(RUBBER * 1.6, 0.34, DIAL_HEIGHT + (SWITCH_FOOT_HEIGHT - DIAL_HEIGHT) * sqrt(1.0 - foot_edge * foot_edge), 0.0);
  return over(under, over(part, foot, cover(r - foot_radius)), cover(r - radius));
}

// Dark socket with a small lens in it; `tint` is how much of its colour an unlit lens shows. Its light is added every
// frame.
fn lamp(base: Surface, q: vec2f, at: vec4f, colour: vec3f, tint: f32) -> Surface {
  let r = length(q - at.xy);
  let radius = at.z;
  if (r > radius + 4.0) {
    return base;
  }
  var under = base;
  under.albedo *= 1.0 - 0.4 * exp(-max(r - radius, 0.0) / 1.5);
  let lens_radius = radius * 0.80;
  let on_lens = cover(r - lens_radius);
  let k = clamp(r / lens_radius, 0.0, 1.0);
  var part: Surface;
  part.ink = 0.0;
  part.albedo = mix(vec3f(0.022, 0.020, 0.018), colour * tint + 0.012, on_lens);
  part.gloss = mix(0.4, 0.9, on_lens);
  part.height = 0.9 * smoothstep(0.0, 0.8, radius - r) + on_lens * 0.32 * radius * sqrt(1.0 - k * k);
  return over(under, part, cover(r - radius));
}

// The dark opening a key sits in. The key cap itself is drawn every frame.
fn key_well(base: Surface, q: vec2f, key: vec4f) -> Surface {
  let d = sd_round_rect(q, key, 1.3);
  if (d > 4.0) {
    return base;
  }
  var under = base;
  under.albedo *= 1.0 - 0.25 * exp(-max(d, 0.0) / 2.0);
  return over(under, Surface(vec3f(0.016, 0.015, 0.013), 0.1, -2.5 * smoothstep(0.0, 1.0, -d), 0.0), cover(d));
}

fn legends(base: Surface, q: vec2f, pixel: vec2f) -> Surface {
  let ink = label_ink(pixel, 1, KEY_LABELS);
  if (ink <= 0.0) {
    return base;
  }
  // Worn, but never so far that a letter is lost.
  let kept = ink * (0.72 + 0.28 * smoothstep(0.30, 0.55, fbm(q / 5.0, 3, 91u) + 0.18));
  return Surface(mix(base.albedo, LETTER, kept), base.gloss, base.height - 0.14 * ink, kept);
}

@vertex
fn vs_bake(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  return fullscreen_triangle(index);
}

@fragment
fn fs_material(@builtin(position) position: vec4f) -> MaterialOut {
  let unit = C.window.w;
  let q = (position.xy - C.body.xy) / unit;
  let size = C.body.zw / unit;
  var out: MaterialOut;

  // Nothing to paint outside the body or under the glass; only the height matters there, for the shadows.
  let d_body = sd_round_rect(q, vec4f(0.0, 0.0, size), C.radii.x / unit);
  let d_glass = sd_round_rect(q, ref_rect(C.screen), C.radii.z / unit);
  if (d_body > 1.0 || d_glass < -1.0) {
    out.albedo = vec4f(0.0);
    out.height = vec4f(select(-GLASS_DEPTH, -EDGE, d_body > 1.0), 0.0, 0.0, 1.0);
    return out;
  }

  // Rounded outer edge, worn down to the primer.
  var s = paint(q, size);
  let rim = clamp(1.0 + d_body / EDGE, 0.0, 1.0);
  s.height -= EDGE * (1.0 - sqrt(1.0 - rim * rim));
  let wear = smoothstep(0.3, 1.0, rim) * (0.3 + 0.7 * value_noise(q / 9.0, 31u));
  s.albedo = mix(s.albedo, PRIMER * 0.92, wear * 0.5);

  s = recess_frame(s, q);
  s = name_plate(s, q, position.xy);
  s = slots(s, slot_distance(q, ref_rect(C.vents), C.slots.x, C.slots.y / unit, 6.0, true));
  s = slots(s, slot_distance(q, ref_rect(C.speaker), C.slots.z, C.slots.w / unit, 6.0, false));
  for (var i = 0; i < 4; i++) {
    s = screw(s, q, ref_circle(C.screws[i]));
    s = lamp(s, q, ref_circle(C.leds[i]), C.led_colors[i].rgb, 0.42);
  }
  for (var i = 0; i < SWITCH_COUNT; i++) {
    s = switch_dial(s, q, i);
  }
  for (var i = 0; i < SWITCH_COUNT * SWITCH_LAMPS; i++) {
    if (C.switch_lamps[i].z > 0.0) {
      s = lamp(s, q, ref_circle(C.switch_lamps[i]), C.switch_colors[i].rgb, 0.10);
    }
  }
  for (var i = 0; i < 5; i++) {
    s = key_well(s, q, ref_rect(C.keys[i]));
  }
  for (var i = 0; i < 3; i++) {
    s = knob(s, q, ref_circle(C.knobs[i]));
  }
  s = legends(s, q, position.xy);

  out.albedo = vec4f(clamp(s.albedo, vec3f(0.0), vec3f(1.0)), clamp(s.gloss, 0.0, 1.0));
  out.height = vec4f(s.height, s.ink, 0.0, 1.0);
  return out;
}

// Every frame: lights the baked chassis and draws the parts that move or glow.
@group(0) @binding(0) var<uniform> C: Chassis;
@group(0) @binding(1) var<uniform> D: Dynamics;
@group(0) @binding(2) var albedo_map: texture_2d<f32>;
@group(0) @binding(3) var relief_map: texture_2d<f32>;
@group(0) @binding(4) var glow_map: texture_2d<f32>;
@group(0) @binding(5) var glow_sampler: sampler;
@group(0) @binding(6) var height_map: texture_2d<f32>;
@group(0) @binding(7) var label_atlas: texture_2d<f32>;

struct LightVarying {
  @builtin(position) position: vec4f,
  // The tube's light averaged over the whole screen: what it adds to the room.
  @location(0) @interpolate(flat) room: vec3f,
}

// What gets lit at one pixel.
struct Shade {
  albedo: vec3f,
  gloss: f32,
  normal: vec3f,
  sky: f32,
  lit: f32,
  emitted: vec3f,
}

const KEY_DIR = vec3f(-0.301, -0.622, 0.723);
const KEY_LIGHT = vec3f(1.16, 0.98, 0.76);
const FILL_DIR = vec3f(0.694, -0.397, 0.601);
const FILL_LIGHT = vec3f(0.99, 1.72, 2.07);
const SKY_LIGHT = vec3f(0.022, 0.025, 0.027);
const KEY_PLASTIC = vec3f(0.70, 0.67, 0.58);
const POINTER = vec3f(0.66, 0.62, 0.52);
const LEGEND = vec3f(0.90, 0.85, 0.74);
const GRIP = vec3f(0.200, 0.190, 0.162);
// The grip of a rotary switch: a drop between a round back and a narrow nose. Centres and radii of the two ends as
// shares of the switch's radius; height above the panel in reference px.
const GRIP_BACK = vec2f(-0.18, 0.31);
const GRIP_NOSE = vec2f(0.70, 0.055);
const GRIP_HEIGHT = 11.0;
const ROOM_BOUNCE = vec3f(0.40, 0.39, 0.35);
const GLASS_TINT = vec3f(0.80, 0.90, 1.00);
// How far along the glass, in screen sizes, a point of the frame gathers light from; weights of the centre tap and
// of each pair of taps either side of it, summing to 1.
const SPILL_REACH = 0.16;
// Reference px from the glass within which the frame gathers its light with all taps.
const SPILL_RANGE = 60.0;
const SPILL_WEIGHTS = array<f32, 4>(0.22, 0.17, 0.13, 0.09);

// Light leaving the glass at a point of the screen: the halo of the text plus the raster, which glows without any.
fn glow_at(uv: vec2f) -> vec3f {
  let c = uv * 2.0 - 1.0;
  let middle = clamp(1.0 - dot(c, c) * 0.5, 0.0, 1.0);
  let raster = mix(D.raster_edge.rgb, D.raster_centre.rgb, middle * middle);
  return max(textureSampleLevel(glow_map, glow_sampler, uv, 0.0).rgb, vec3f(0.0)) * D.raster_centre.w + raster;
}

@vertex
fn vs_light(@builtin(vertex_index) index: u32) -> LightVarying {
  var out: LightVarying;
  out.position = fullscreen_triangle(index);
  var sum = vec3f(0.0);
  for (var j = 0; j < 3; j++) {
    for (var i = 0; i < 4; i++) {
      sum += glow_at(vec2f((f32(i) + 0.5) / 4.0, (f32(j) + 0.5) / 3.0));
    }
  }
  out.room = sum / 12.0;
  return out;
}

// What the room leaves on the glass: a soft window high on the right, where the cold light comes from and where
// lines of text seldom reach; a sheen along the top; a thin rim.
fn glass_reflection(p: vec2f, d_screen: f32) -> vec3f {
  let unit = C.window.w;
  let uv = (p - C.screen.xy) / C.screen.zw;
  let pane = vec2f(uv.x - (uv.y - 0.14) * 0.25, uv.y) - vec2f(0.83, 0.14);
  let pane_d = length(max(abs(pane) - vec2f(0.07, 0.035), vec2f(0.0)));
  let pane_light = 1.0 - smoothstep(0.0, 0.13, pane_d);
  let sheen = exp(-uv.y * 6.0) * (0.35 + 0.65 * uv.x);
  let edge = max(-d_screen, 0.0);
  let rim = exp(-edge / (1.6 * unit)) + exp(-edge / (16.0 * unit)) * 0.22;
  return GLASS_TINT * (0.0030 * pane_light * pane_light + 0.0020 * sheen + 0.006 * rim);
}

// Signed distance to a key cap's shadow: the cap swept along the shadow direction.
fn swept_distance(p: vec2f, rect: vec4f, radius: f32, run: f32) -> f32 {
  var low = 0.0;
  var high = run;
  for (var i = 0; i < 7; i++) {
    let a = mix(low, high, 0.382);
    let b = mix(low, high, 0.618);
    if (sd_round_rect(p - SHADOW_DIR * a, rect, radius) < sd_round_rect(p - SHADOW_DIR * b, rect, radius)) {
      high = b;
    } else {
      low = a;
    }
  }
  return sd_round_rect(p - SHADOW_DIR * (low + high) * 0.5, rect, radius);
}

// The words above the keys, printed like the baked ones, and as worn.
fn draw_key_legends(base: Shade, p: vec2f) -> Shade {
  let ip = vec2i(floor(p));
  for (var i = KEY_LABELS; i < LABELS; i++) {
    let rect = vec4i(C.labels[i]);
    let local = ip - rect.xy;
    if (local.x < 0 || local.y < 0 || local.x >= rect.z || local.y >= rect.w) {
      continue;
    }
    let ink = textureLoad(label_atlas, vec2i(C.label_cells[i].xy) + local, 0).r;
    let kept = ink * (0.80 + 0.20 * value_noise((p - C.body.xy) / (3.0 * C.window.w), 91u));
    var s = base;
    s.albedo = mix(s.albedo, LEGEND, kept);
    s.lit = max(s.lit, INK_LIFT * kept);
    return s;
  }
  return base;
}

fn draw_keys(base: Shade, p: vec2f) -> Shade {
  let unit = C.window.w;
  let colour = D.key_color.rgb;
  var s = base;
  for (var i = 0; i < 5; i++) {
    let rect = C.keys[i];
    let state = D.keys[i];
    let rise = mix(5.6, 1.8, state.y) * unit;
    let radius = 1.3 * unit;

    // Cast shadow and the coloured light a lit key throws on the panel.
    let shadow = swept_distance(p, rect, radius, rise * SHADOW_RUN);
    s.lit *= mix(0.06, 1.0, smoothstep(-0.5 * unit, 1.5 * unit, shadow));
    let d_side = sd_round_rect(p, rect, radius);
    s.emitted += s.albedo * colour * state.x * 0.30 * exp(-max(d_side, 0.0) / (7.0 * unit));

    // The cap is seen slightly from above: its front side shows below the face, less when pressed in.
    let face = vec4f(rect.x, rect.y - rise * 0.22 + 1.0 * unit, rect.z, rect.w - 1.0 * unit);
    let d_face = sd_round_rect(p, face, radius);
    let on_side = clamp(0.5 - d_side, 0.0, 1.0);
    let on_face = clamp(0.5 - d_face, 0.0, 1.0);
    if (on_side <= 0.0 && on_face <= 0.0) {
      continue;
    }
    let centre = face.xy + face.zw * 0.5;
    let rel = (p - centre) / (face.zw * 0.5);
    let worn = value_noise(p / (2.5 * unit) + f32(i) * 37.0, 201u);
    let smudge = value_noise(p / (9.0 * unit) + f32(i) * 11.0, 202u);
    let edge = smoothstep(-2.2 * unit, 0.0, d_face);
    var cap = mix(KEY_PLASTIC * (0.82 + 0.14 * worn + 0.14 * smudge), colour * 0.55 + 0.004, state.x * 0.97);
    cap *= 1.0 + 0.25 * state.z;
    let outward = normalize(rel * vec2f(face.w, face.z) + vec2f(1e-4, 0.0));
    let face_normal = normalize(vec3f(outward * edge * 0.7 - rel * 0.05, 1.0));
    let glow = colour * state.x * (0.17 + 0.13 * (1.0 - dot(rel, rel) * 0.45)) * (1.0 - 0.5 * edge);

    let side_normal = normalize(vec3f(0.0, 0.85, 0.5));
    s.albedo = mix(s.albedo, cap * 0.62, on_side);
    s.normal = normalize(mix(s.normal, side_normal, on_side));
    s.gloss = mix(s.gloss, 0.3, on_side);
    s.sky = mix(s.sky, 0.7, on_side);
    s.lit = mix(s.lit, 1.0, on_side);
    s.emitted = mix(s.emitted, glow * 0.5, on_side);

    s.albedo = mix(s.albedo, cap, on_face);
    s.normal = normalize(mix(s.normal, face_normal, on_face));
    s.gloss = mix(s.gloss, 0.34, on_face);
    s.sky = mix(s.sky, 1.0, on_face);
    s.lit = mix(s.lit, 1.0, on_face);
    s.emitted = mix(s.emitted, glow + vec3f(0.012) * state.z, on_face);
  }
  return s;
}

fn draw_knobs(base: Shade, p: vec2f) -> Shade {
  let unit = C.window.w;
  var s = base;
  for (var i = 0; i < 3; i++) {
    let knob = C.knobs[i];
    let rel = p - knob.xy;
    let r = length(rel);
    if (r > knob.z * 1.5) {
      continue;
    }
    let dir = D.pointers[i].xy;
    let highlight = D.pointers[i].z;
    let line = sd_segment(rel, dir * knob.z * 0.34, dir * knob.z * 0.70) - 1.0 * unit;
    let on_line = clamp(0.5 - line, 0.0, 1.0);
    s.albedo = mix(s.albedo, POINTER, on_line);
    s.gloss = mix(s.gloss, 0.3, on_line);
    s.sky = mix(s.sky, 1.0, on_line * 0.5);

    // A thin warm ring around the skirt and a slightly lifted cap when the knob has the pointer or the focus.
    let ring = exp(-abs(r - knob.z * 1.04) / (2.2 * unit));
    s.emitted += vec3f(0.060, 0.052, 0.040) * ring * highlight;
    s.albedo *= 1.0 + 0.35 * highlight * (1.0 - smoothstep(knob.z * 0.9, knob.z, r));
  }
  return s;
}

// Light of a lamp on its own lens and, falling off with its size, on the metal around it.
fn lamp_light(albedo: vec3f, p: vec2f, lamp: vec4f, colour: vec3f, level: f32) -> vec3f {
  let r = length(p - lamp.xy);
  if (r > lamp.z * 9.0 || level <= 0.0) {
    return vec3f(0.0);
  }
  let lens = lamp.z * 0.80;
  let outside = max(r - lens, 0.0) / lamp.z;
  let halo = exp(-outside / 0.75) * 0.75 + exp(-outside / 2.33) * 0.25;
  let on_lens = clamp(0.5 - (r - lens), 0.0, 1.0);
  let core = 1.0 - clamp(r / lens, 0.0, 1.0);
  // Only a lamp at full light turns white in the middle.
  let body = colour * (0.43 + 0.33 * core) + vec3f(0.20) * core * core * level;
  return level * mix((albedo * 0.9 + 0.035) * colour * halo * 0.80, body, on_lens);
}

fn draw_lamps(base: Shade, p: vec2f) -> Shade {
  var s = base;
  for (var i = 0; i < 4; i++) {
    s.emitted += lamp_light(s.albedo, p, C.leds[i], C.led_colors[i].rgb, D.lamps[i]);
  }
  return s;
}

// Outline of the grip pointing along `dir`, device px. x: signed distance; y, z: the direction away from it.
fn grip_outline(rel: vec2f, dir: vec2f, radius: f32) -> vec3f {
  let side = vec2f(-dir.y, dir.x);
  let turned = select(-1.0, 1.0, dot(rel, side) >= 0.0);
  let q = vec2f(abs(dot(rel, side)), dot(rel, dir) - GRIP_BACK.x * radius);
  let long = (GRIP_NOSE.x - GRIP_BACK.x) * radius;
  let slant = (GRIP_BACK.y - GRIP_NOSE.y) * radius / long;
  let flank = vec2f(sqrt(1.0 - slant * slant), slant);
  let along = dot(q, vec2f(-flank.y, flank.x));
  var away = flank;
  var distance = dot(q, flank) - GRIP_BACK.y * radius;
  if (along < 0.0) {
    away = q / max(length(q), 1e-4);
    distance = length(q) - GRIP_BACK.y * radius;
  } else if (along > flank.x * long) {
    let tip = q - vec2f(0.0, long);
    away = tip / max(length(tip), 1e-4);
    distance = length(tip) - GRIP_NOSE.y * radius;
  }
  return vec3f(distance, side * away.x * turned + dir * away.y);
}

// Signed distance to the grip's shadow: the grip swept along the shadow direction.
fn swept_grip(rel: vec2f, dir: vec2f, radius: f32, run: f32) -> f32 {
  var low = 0.0;
  var high = run;
  for (var i = 0; i < 7; i++) {
    let a = mix(low, high, 0.382);
    let b = mix(low, high, 0.618);
    if (grip_outline(rel - SHADOW_DIR * a, dir, radius).x < grip_outline(rel - SHADOW_DIR * b, dir, radius).x) {
      high = b;
    } else {
      low = a;
    }
  }
  return grip_outline(rel - SHADOW_DIR * (low + high) * 0.5, dir, radius).x;
}

// The turning grip of a rotary switch, its shadow, and the light of the jewels around it.
fn draw_switch(base: Shade, p: vec2f, index: i32) -> Shade {
  let unit = C.window.w;
  let knob = C.switches[index];
  let rel = p - knob.xy;
  let r = length(rel);
  if (r > knob.z * 2.4) {
    return base;
  }
  var s = base;
  let dir = D.switches[index].xy;
  let highlight = D.switches[index].z;

  let ground = select(0.0, SWITCH_FOOT_HEIGHT, r < knob.z * SWITCH_FOOT);
  let shadow = swept_grip(rel, dir, knob.z, (GRIP_HEIGHT - ground) * 3.0 * unit);
  let ink = textureLoad(height_map, vec2i(p), 0).g;
  s.lit = max(s.lit * mix(0.06, 1.0, smoothstep(-0.5 * unit, 1.5 * unit, shadow)), INK_LIFT * ink);

  let outline = grip_outline(rel, dir, knob.z);
  let on_grip = clamp(0.5 - outline.x, 0.0, 1.0);
  if (on_grip > 0.0) {
    // Steep flanks, and a roof with its ridge along the pointer.
    let flank = smoothstep(-3.0 * unit, -0.6 * unit, outline.x);
    let across = dot(rel, vec2f(-dir.y, dir.x));
    let roof = clamp(across / (1.0 * unit), -1.0, 1.0) * vec2f(-dir.y, dir.x) * 0.42;
    let normal = normalize(vec3f(outline.yz * flank * 2.0 + roof * (1.0 - flank), 1.0));
    let grain = value_noise(p / (1.3 * unit), 221u);
    let line = sd_segment(rel, dir * knob.z * 0.18, dir * knob.z * 0.66) - 0.9 * unit;
    let on_line = clamp(0.5 - line, 0.0, 1.0);
    s.albedo = mix(s.albedo, mix(GRIP * (0.85 + 0.3 * grain), POINTER, on_line), on_grip);
    s.normal = normalize(mix(s.normal, normal, on_grip));
    s.gloss = mix(s.gloss, 0.36, on_grip);
    s.sky = mix(s.sky, 1.0 - 0.35 * flank, on_grip);
    s.lit = mix(s.lit, 1.0, on_grip);
  }

  let ring = exp(-abs(r - knob.z * 1.04) / (2.2 * unit));
  s.emitted += vec3f(0.060, 0.052, 0.040) * ring * highlight;
  s.albedo *= 1.0 + 0.35 * highlight * (1.0 - smoothstep(knob.z * 0.9, knob.z, r));
  let first = index * SWITCH_LAMPS;
  for (var i = first; i < first + SWITCH_LAMPS; i++) {
    s.emitted += lamp_light(s.albedo, p, C.switch_lamps[i], C.switch_colors[i].rgb, D.switch_lamps[i / 4][i % 4]);
  }
  return s;
}

// With sound on, a faint warm light sits behind the grille.
fn draw_speaker(base: Shade, p: vec2f) -> Shade {
  let unit = C.window.w;
  let rect = C.speaker;
  let d = sd_round_rect(p, rect, 2.0 * unit);
  if (d > 8.0 * unit) {
    return base;
  }
  var s = base;
  let on = D.speaker.x;
  let highlight = D.speaker.z;
  let pitch = C.slots.w;
  let first = (rect.w - (C.slots.z - 1.0) * pitch) * 0.5;
  let row = first + clamp(round((p.y - rect.y - first) / pitch), 0.0, C.slots.z - 1.0) * pitch;
  let hole = sd_round_rect(p, vec4f(rect.x, rect.y + row - 3.0 * unit, rect.z, 6.0 * unit), 1.3 * unit);
  let inside = clamp(0.5 - hole, 0.0, 1.0);
  let across = (p.x - rect.x) / rect.z;
  let cone = exp(-pow((across - 0.5) * 2.4, 2.0));
  let cloth = 0.75 + 0.25 * value_noise(p / (1.7 * unit), 211u);
  s.emitted += vec3f(0.105, 0.046, 0.011) * on * inside * cloth * (0.30 + 0.70 * cone);
  s.emitted += s.albedo * vec3f(0.05, 0.025, 0.008) * on * exp(-max(hole, 0.0) / (3.0 * unit)) * (1.0 - inside);
  s.albedo *= 1.0 + 0.30 * highlight * clamp(0.5 - d / (4.0 * unit), 0.0, 1.0);
  s.emitted += vec3f(0.010, 0.009, 0.007) * highlight * inside;
  return s;
}

// The name plate opens the settings. Under the pointer or the focus it lifts a little and its letters light up; pushed
// in, it lies in the shadow of its rim, and the letters stay lit for as long as the settings are open.
fn draw_plate(base: Shade, p: vec2f) -> Shade {
  let unit = C.window.w;
  let pushed = D.plate.y;
  let highlight = D.plate.z;
  let d = sd_round_rect(p, C.plate, 1.5 * unit);
  if (max(highlight, pushed) <= 0.0 || d > 1.0) {
    return base;
  }
  var s = base;
  let inside = clamp(0.5 - d, 0.0, 1.0);
  let ink = textureLoad(height_map, vec2i(p), 0).g * inside;
  s.albedo *= 1.0 + 0.22 * highlight * inside;
  let rim = sd_round_rect(p - SHADOW_DIR * 3.0 * unit, C.plate, 1.5 * unit);
  s.lit *= 1.0 - inside * pushed * mix(0.35, 0.85, smoothstep(-1.5 * unit, 1.0 * unit, rim));
  s.emitted += vec3f(0.20, 0.135, 0.05) * max(highlight, pushed) * ink;
  s.emitted += vec3f(0.17, 0.14, 0.09) * highlight * inside * exp(-abs(d) / (1.4 * unit));
  return s;
}

// Light of the tube landing on the frame around it and, weaker, on the metal near it.
fn screen_light(p: vec2f, normal: vec3f, d_screen: f32, room: vec3f) -> vec3f {
  let unit = C.window.w;
  let nearest = clamp(p, C.screen.xy, C.screen.xy + C.screen.zw);
  let uv = (nearest - C.screen.xy) / C.screen.zw;
  let core = clamp(p, C.screen.xy + C.radii.z, C.screen.xy + C.screen.zw - C.radii.z);
  let towards = normalize(core - p + vec2f(1e-3, 0.0));
  // A matt wall mixes the light of a long stretch of the picture: single letters must not show on it.
  let along = vec2f(-towards.y, towards.x);
  let inward = (vec2f(0.5) - uv) * 0.16;
  var edge_light = glow_at(uv + inward);
  // Far from the glass the light is too weak for the difference to show, and one tap will do.
  if (d_screen < SPILL_RANGE * unit) {
    edge_light *= SPILL_WEIGHTS[0];
    for (var i = 1; i < 4; i++) {
      let reach = along * (SPILL_REACH * f32(i) / 3.0);
      edge_light += (glow_at(uv + inward + reach) + glow_at(uv + inward * 1.6 - reach)) * SPILL_WEIGHTS[i];
    }
  }
  let facing = max(dot(normal, normalize(vec3f(towards, 0.55))), 0.0);
  // The lip hides the glass from the flat panel: out there only the wide, soft part of the light arrives.
  let hidden = smoothstep(-2.0 * unit, 3.0 * unit, sd_round_rect(p, C.recess, C.radii.y));
  let near = exp(-max(d_screen, 0.0) / (34.0 * unit)) * (1.0 - 0.9 * hidden);
  let far = exp(-max(d_screen, 0.0) / (150.0 * unit));
  // The glass also throws a little of the room's light back onto the walls of the recess.
  // Most of it goes up, onto the run that hangs over the glass.
  let bounce = (ROOM_BOUNCE * 0.6 + room * 4.0) * exp(-max(d_screen, 0.0) / (16.0 * unit)) * (1.0 + 1.6 * max(towards.y, 0.0) - 0.25 * max(-towards.y, 0.0));
  return (edge_light * (near * 1.9 + far * 0.24) + bounce) * facing + room * 0.17 * (0.35 + 0.65 * normal.z);
}

@fragment
fn fs_light(in: LightVarying) -> @location(0) vec4f {
  let p = in.position.xy;
  let unit = C.window.w;
  let d_body = sd_round_rect(p, C.body, C.radii.x);
  if (d_body > 0.5) {
    return vec4f(0.0);
  }
  let d_screen = sd_round_rect(p, C.screen, C.radii.z);
  let reflection = glass_reflection(p, d_screen);
  if (d_screen < -0.5) {
    return vec4f(reflection, 0.0);
  }

  let texel = vec2i(p);
  let material = textureLoad(albedo_map, texel, 0);
  let relief = textureLoad(relief_map, texel, 0);
  let tilt = relief.xy * 2.0 - 1.0;
  var s: Shade;
  s.albedo = material.rgb;
  s.gloss = material.a;
  s.normal = vec3f(tilt, sqrt(max(1.0 - dot(tilt, tilt), 0.0)));
  s.sky = relief.z;
  s.lit = relief.w;
  s.emitted = vec3f(0.0);

  if (p.y > C.recess.y + C.recess.w) {
    s = draw_key_legends(s, p);
    s = draw_keys(s, p);
    s = draw_knobs(s, p);
    s = draw_lamps(s, p);
    for (var i = 0; i < SWITCH_COUNT; i++) {
      s = draw_switch(s, p, i);
    }
    s = draw_speaker(s, p);
  }
  // At the top of the housing, but among the controls of the drawer.
  s = draw_plate(s, p);

  // A warm lamp above and to the left, strongest along the top edge; a cold one from the upper right.
  let at = (p - C.body.xy) / C.body.zw;
  let down = 0.20 + 0.80 * exp(-at.y * 3.6);
  let key = KEY_LIGHT * down * mix(1.0, 0.20, smoothstep(0.15, 1.0, at.x)) * s.lit;
  let fill = FILL_LIGHT * (0.15 + 0.85 * exp(-at.y * 4.2)) * pow(smoothstep(0.10, 1.0, at.x), 1.9) * mix(1.0, s.lit, 0.6);
  let tube = screen_light(p, s.normal, d_screen, in.room);

  var light = key * max(dot(s.normal, KEY_DIR), 0.0) + fill * max(dot(s.normal, FILL_DIR), 0.0);
  light += SKY_LIGHT * s.sky + tube * (0.45 + 0.55 * s.sky) * (0.55 + 0.45 * s.lit);
  let shine = pow(max(dot(s.normal, normalize(KEY_DIR + vec3f(0.0, 0.0, 1.0))), 0.0), mix(6.0, 70.0, s.gloss));
  let shine_fill = pow(max(dot(s.normal, normalize(FILL_DIR + vec3f(0.0, 0.0, 1.0))), 0.0), mix(6.0, 70.0, s.gloss));
  let colour = s.albedo * light + (key * shine + fill * shine_fill) * s.gloss * 0.22 + s.emitted;

  let on_body = clamp(0.5 - d_body, 0.0, 1.0);
  let on_metal = clamp(0.5 + d_screen, 0.0, 1.0);
  let alpha = on_body * on_metal;
  return vec4f(colour * alpha + reflection * (1.0 - on_metal), alpha);
}

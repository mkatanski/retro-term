// The degauss coil: an alternating field around the rim of the tube that dies away. Part of the composite shader.
//
// The beam draws one picture while the mains goes through most of a period, so the field bends the top of the picture
// one way and the bottom the other, and because the two rates differ the wave runs through the picture.
const TAU = 6.2831853;
const COIL_WAVES = 0.85;       // mains periods per picture
const COIL_BEAT = 8.5;         // Hz: difference between the two rates
// Slow enough for everything that changes brightness to stay below three flashes a second (NFR-08).
const COIL_DRIFT = 1.4;        // Hz
// Points from the middle of the glass to a corner up to which the wobble grows with the glass: about the default window.
// In a larger one the edges of a lit screen would sweep over so much of the field of view that it counts as flashing.
const COIL_REACH = 700.0;

struct CoilField {
  shift: vec2f,      // of the beam, device px
  strength: f32,     // of the disorder at this place, 0..1: it retreats to the corners as the field dies
  angle: f32,        // where in the cycle of colours or rings this place is, in turns
  light: f32,        // share of the light that reaches this place: near the rim the beam misses its holes in the mask
}

fn coil_field(n: vec2f, half_size: vec2f) -> CoilField {
  let age = frame.degauss_age;
  let q = n * half_size;
  // 0 in the middle, 1 in the corners.
  let r2 = dot(n, n) * 0.5;
  let near_rim = 0.18 + 0.82 * smoothstep(0.0, 0.85, r2);
  let phase = TAU * (COIL_WAVES * n.y * 0.5 - COIL_BEAT * age);
  // The field runs along the axis of the tube, which turns the picture; its stray parts squeeze and shear it.
  let turned = vec2f(-q.y, q.x) * (0.070 * sin(phase));
  let squeezed = q * (0.036 * cos(phase * 0.73 + 1.1));
  let sheared = vec2f(half_size.y * 0.026 * sin(TAU * (2.6 * n.y - 5.3 * age) + 2.0 * n.x), 0.0);

  let reach = min(1.0, COIL_REACH * frame.dpr / length(half_size));

  var out: CoilField;
  out.shift = (turned + squeezed + sheared) * (near_rim * reach * crt.coil);
  // The eye still sees a tenth of the field, hence the root.
  let front = 1.05 - 1.15 * sqrt(crt.coil);
  let r = length(q) / half_size.y;
  // The arms below have no direction in the middle, so there is nothing to see there either.
  out.strength = smoothstep(front - 0.35, front + 0.35, r2) * smoothstep(0.0, 0.12, crt.coil) * smoothstep(0.05, 0.75, r);
  // Arms that wind around the middle of the tube and turn.
  let bend = 0.10 * sin(TAU * (0.8 * n.x + 0.3 * age)) + 0.08 * sin(TAU * (0.9 * n.y - 0.4 * age) + 1.7);
  let x4y4 = n * n * n * n;
  let rim = smoothstep(0.2, 0.95, 1.0 - (1.0 - min(x4y4.x, 1.0)) * (1.0 - min(x4y4.y, 1.0)));
  out.light = 1.0 - 0.6 * rim * smoothstep(0.0, 0.35, crt.coil);
  out.angle = atan2(q.y, q.x) / TAU + 1.25 * r + bend - COIL_DRIFT * age;
  return out;
}

// The beams of a colour tube land on the wrong dots: magenta, green, blue and round again. No pure red (NFR-08).
fn purity_tint(turns: f32) -> vec3f {
  let magenta = vec3f(1.45, 0.22, 1.20);
  let green = vec3f(0.30, 1.30, 0.38);
  let blue = vec3f(0.30, 0.55, 2.10);
  let t = fract(turns) * 3.0;
  let f = smoothstep(0.15, 0.85, fract(t));
  if (t < 1.0) { return mix(magenta, green, f); }
  if (t < 2.0) { return mix(green, blue, f); }
  return mix(blue, magenta, f);
}

// Colour b seen instead of colour a, at the same luminance.
fn hue_step(from_color: vec3f, to_color: vec3f) -> vec3f {
  return to_color / max(from_color, vec3f(1e-4)) * (luminance(from_color) / max(luminance(to_color), 1e-4));
}

// The picture with its beams torn apart along the shift that the coil gives them. `split` is how far red and blue are
// apart without it, and `sharp` what that looks like: the picture must settle into it without a jump.
fn disturbed_light(s: vec2f, split: vec2f, sharp: vec3f, field: CoilField, size: vec2f) -> vec3f {
  let apart = field.shift * 0.38 / size;
  if (frame.monochrome < 0.5) {
    return vec3f(picture_light(s + split + apart).r, sharp.g, picture_light(s - split - apart).b);
  }
  // One phosphor has no colours to split: the picture doubles, one side a little paler and one a little deeper.
  let paler = mix(vec3f(1.0), hue_step(frame.text_color.rgb, frame.hot_color.rgb), 0.4);
  let deeper = mix(vec3f(1.0), hue_step(frame.text_color.rgb, frame.dim_color.rgb), 0.4);
  let doubled = picture_light(s) * 0.55 + picture_light(s + apart) * paler * 0.3 + picture_light(s - apart) * deeper * 0.3;
  return mix(sharp, doubled, smoothstep(0.0, 0.25, crt.coil));
}

// What the disorder does to the light of the beam: blotches of wrong colour, or on one phosphor rings of light and shade.
// The bare tube joins in with `veil`, a dark glow of its own, or an empty screen would show nothing.
fn coil_colors(beam: vec3f, raster: vec3f, veil: f32, field: CoilField) -> vec3f {
  if (frame.monochrome < 0.5) {
    let tint = mix(vec3f(1.0), purity_tint(field.angle), field.strength);
    return (beam + frame.text_color.rgb * (0.055 * veil * field.strength)) * tint;
  }
  let ring = cos(TAU * field.angle);
  return beam * (1.0 + 0.16 * ring * field.strength) + raster * ((0.75 + 0.95 * ring) * field.strength);
}

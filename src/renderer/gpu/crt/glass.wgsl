// The front of the glass, seen in the light that the room throws on it. Part of the composite shader.
const GLASS_COLOR = vec3f(0.80, 0.90, 1.00);
// Reference px from the edge of the glass within which its bright rim lies; the rim stays where it is.
const GLASS_RIM = 44.0;

// Light of the room at a point of the glass (0..1 each way): a window high on the right and what it spreads.
fn room_light(uv: vec2f) -> f32 {
  let away = (uv - vec2f(0.84, 0.10)) * vec2f(1.0, 0.62);
  let spread = exp(-dot(away, away) * 7.0);
  let from_above = exp(-uv.y * 5.0) * (0.25 + 0.75 * uv.x);
  let from_below = exp(-(1.0 - uv.y) * 9.0) * 0.22;
  return spread * 0.75 + from_above * 0.45 + from_below + 0.035;
}

// The panes of that window, as a soft shape on the glass.
fn window_light(uv: vec2f) -> f32 {
  let at = vec2f(uv.x - (uv.y - 0.13) * 0.22, uv.y) - vec2f(0.835, 0.135);
  let edge = max(abs(at) - vec2f(0.072, 0.062), vec2f(0.0));
  let bars = smoothstep(0.0015, 0.010, abs(at.x)) * smoothstep(0.0015, 0.010, abs(at.y * 0.62 + 0.006));
  return exp(-dot(edge, edge) * 2600.0) * mix(0.45, 1.0, bars);
}

// What the glass reflects at device pixel `p`: the still reflection of the chassis pass, moved, with the dirt it shows.
fn dirty_reflection(p: vec2f, depth_px: f32, still: vec3f) -> vec3f {
  let unit = frame.scale * frame.dpr;
  let slide = vec2f(crt.slide_x, crt.slide_y) * frame.screen.z;
  let inset = GLASS_RIM * unit;
  let from_px = clamp(p - slide, frame.screen.xy + inset, frame.screen.xy + frame.screen.zw - inset);
  let moved = textureLoad(chassis_tex, vec2i(from_px), 0);
  let deep = smoothstep(0.5 * inset, 1.5 * inset, depth_px);
  // Where the drawer lies there is metal and no reflection to be moved; its soft edge counts as metal.
  let base = mix(still, moved.rgb, deep * saturate(1.0 - 4.0 * moved.a));

  let uv = (p - slide - frame.screen.xy) / frame.screen.zw;
  let light = room_light(uv);
  let dirt = textureLoad(dirt_tex, vec2i(p - round(frame.screen.xy)), 0).rg;
  let shown = dirt.r * 0.065 * light + dirt.g * 0.012 * light * light + 0.0010 * window_light(uv) * (1.0 + 0.5 * dirt.g);
  return base + GLASS_COLOR * (shown * crt.dirt);
}

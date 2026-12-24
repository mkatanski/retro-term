// Twin of packFrame in frame-uniforms.ts. Field order and types must match FRAME_LAYOUT there.
struct Frame {
  window: vec2f,          // device px
  dpr: f32,
  scale: f32,             // chassis scale, CSS px per reference px
  screen: vec4f,          // x, y, width, height in device px
  screen_radius: f32,     // device px
  time: f32,              // seconds
  dt: f32,                // seconds
  frame_index: f32,
  brightness: f32,        // knob, 0..1
  glow: f32,              // knob, 0..1
  interference: f32,      // knob, 0..1
  effects: f32,           // 0 off, 0.5 subtle, 1 full
  curvature: f32,
  monochrome: f32,        // 0 or 1
  power: f32,
  collapse: f32,
  glitch: f32,
  roll: f32,
  noise: f32,
  flash: f32,
  flicker: f32,
  active_button: f32,     // 0..3
  pressed_button: f32,    // 0..3 or -1
  sound: f32,             // 0 or 1
  leds: vec4f,            // power, activity, fault, unused
  knobs: vec4f,           // brightness, glow, interference, unused; 0..1
  highlighted: f32,       // index into CONTROL_IDS or -1
  pad0: f32,
  pad1: f32,
  pad2: f32,
  text_color: vec4f,      // linear
  hot_color: vec4f,
  dim_color: vec4f,
  raster_centre: vec4f,
  raster_edge: vec4f,
  decay: vec4f,           // seconds per channel
}

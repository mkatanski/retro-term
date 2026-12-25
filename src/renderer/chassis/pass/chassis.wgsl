// Twin of packChassis in chassis-uniforms.ts: everything that changes only with the layout.
// Positions and sizes are device px with the origin at the window's top-left corner.
struct Chassis {
  window: vec4f,                  // width, height, dpr, unit (device px per reference px)
  body: vec4f,                    // x, y, width, height
  recess: vec4f,
  screen: vec4f,
  radii: vec4f,                   // body, recess, screen, unused
  plate: vec4f,
  vents: vec4f,
  speaker: vec4f,
  slots: vec4f,                   // vent count, vent pitch, speaker count, speaker pitch
  knobs: array<vec4f, 3>,         // centre x, centre y, radius, unused
  leds: array<vec4f, 4>,          // centre x, centre y, radius, unused
  buttons: array<vec4f, 5>,       // x, y, width, height
  screws: array<vec4f, 4>,        // centre x, centre y, radius, slot angle
  labels: array<vec4f, 10>,       // x, y, width, height, whole px
  label_cells: array<vec4f, 10>,  // atlas x, atlas y, style (0 plate, 1 legend), unused
  key_colors: array<vec4f, 5>,    // linear rgb of each lit key
  led_colors: array<vec4f, 4>,    // linear rgb of each lit lamp
  channel_knob: vec4f,            // centre x, centre y, radius, unused
  channel_lamps: array<vec4f, 8>, // centre x, centre y, radius, unused
  channel_color: vec4f,           // linear rgb of a lit channel lamp
}

// Twin of packDynamics in dynamics.ts: the parts that move or light up, rewritten every frame.
struct Dynamics {
  pointers: array<vec4f, 3>,      // pointer direction x, y (y down), highlight 0..1, unused
  keys: array<vec4f, 5>,          // lit 0..1, pressed 0..1, highlight 0..1, unused
  lamps: vec4f,                   // power, activity, fault, call; 0..1
  channel: vec4f,                 // direction of the switch's nose x, y (y down), highlight 0..1, unused
  channel_lamps: array<vec4f, 2>, // light of the eight lamps, 0..1, four to a vector
  speaker: vec4f,                 // sound on 0..1, unused, highlight 0..1, unused
  plate: vec4f,                   // unused, pushed in 0..1, highlight 0..1, unused
  raster_centre: vec4f,           // linear light of the bare tube in its middle; w: gain of the text's light
  raster_edge: vec4f,             // the same at its rim
}

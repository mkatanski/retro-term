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
  leds: array<vec4f, 3>,          // centre x, centre y, radius, unused
  buttons: array<vec4f, 4>,       // x, y, width, height
  screws: array<vec4f, 4>,        // centre x, centre y, radius, slot angle
  labels: array<vec4f, 8>,        // x, y, width, height, whole px
  label_cells: array<vec4f, 8>,   // atlas x, atlas y, style (0 plate, 1 legend), unused
  key_colors: array<vec4f, 4>,    // linear rgb of each lit key
  led_colors: array<vec4f, 3>,    // linear rgb of each lit lamp
}

// Twin of packDynamics in dynamics.ts: the parts that move or light up, rewritten every frame.
struct Dynamics {
  pointers: array<vec4f, 3>,      // pointer direction x, y (y down), highlight 0..1, unused
  keys: array<vec4f, 4>,          // lit 0..1, pressed 0..1, highlight 0..1, unused
  lamps: vec4f,                   // power, activity, fault, unused; 0..1
  speaker: vec4f,                 // sound on 0..1, highlight 0..1, unused, unused
  raster_centre: vec4f,           // linear light of the bare tube in its middle; w: gain of the text's light
  raster_edge: vec4f,             // the same at its rim
}

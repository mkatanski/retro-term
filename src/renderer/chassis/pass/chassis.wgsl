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
  keys: array<vec4f, 5>,          // x, y, width, height
  screws: array<vec4f, 4>,        // centre x, centre y, radius, slot angle
  labels: array<vec4f, 11>,       // x, y, width, height, whole px; plate, 5 fixed legends, 5 keys
  label_cells: array<vec4f, 11>,  // atlas x, atlas y, style (0 plate, 1 legend), unused
  led_colors: array<vec4f, 4>,    // linear rgb of each lit lamp
  switches: array<vec4f, 2>,      // channel, phosphor: centre x, centre y, radius, unused
  switch_lamps: array<vec4f, 16>, // eight for each switch: centre x, centre y, radius (0 for none), unused
  switch_colors: array<vec4f, 16>, // linear rgb of each of them when lit
}

const SWITCH_COUNT = 2;
const SWITCH_LAMPS = 8;
// Labels from here on belong to the keys. They change while the app runs, so they are not baked.
const KEY_LABELS = 6;
const LABELS = 11;

// Twin of packDynamics in dynamics.ts: the parts that move or light up, rewritten every frame.
struct Dynamics {
  pointers: array<vec4f, 3>,      // pointer direction x, y (y down), highlight 0..1, unused
  keys: array<vec4f, 5>,          // lit 0..1, pressed 0..1, highlight 0..1, unused
  lamps: vec4f,                   // power, activity, fault, call; 0..1
  switches: array<vec4f, 2>,      // direction of the switch's nose x, y (y down), highlight 0..1, unused
  switch_lamps: array<vec4f, 4>,  // light of the lamps, 0..1, four to a vector, two vectors to a switch
  key_color: vec4f,               // linear rgb of a lit key
  speaker: vec4f,                 // sound on 0..1, unused, highlight 0..1, unused
  plate: vec4f,                   // unused, pushed in 0..1, highlight 0..1, unused
  raster_centre: vec4f,           // linear light of the bare tube in its middle; w: gain of the text's light
  raster_edge: vec4f,             // the same at its rim
}

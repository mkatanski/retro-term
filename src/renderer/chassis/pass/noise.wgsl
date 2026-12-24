// Integer-hashed noise: the same input gives the same picture on every GPU.
fn pcg(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn hash_cell(cell: vec2i, seed: u32) -> u32 {
  return pcg(bitcast<u32>(cell.x) + pcg(bitcast<u32>(cell.y) + pcg(seed)));
}

fn rand(cell: vec2i, seed: u32) -> f32 {
  return f32(hash_cell(cell, seed) >> 8u) / 16777216.0;
}

fn rand2(cell: vec2i, seed: u32) -> vec2f {
  let h = hash_cell(cell, seed);
  return vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65535.0;
}

fn rand1(index: i32, seed: u32) -> f32 {
  return rand(vec2i(index, 0), seed);
}

fn value_noise(p: vec2f, seed: u32) -> f32 {
  let cell = vec2i(floor(p));
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let top = mix(rand(cell, seed), rand(cell + vec2i(1, 0), seed), u.x);
  let bottom = mix(rand(cell + vec2i(0, 1), seed), rand(cell + vec2i(1, 1), seed), u.x);
  return mix(top, bottom, u.y);
}

// 0..1, centred on 0.5.
fn fbm(p: vec2f, octaves: i32, seed: u32) -> f32 {
  var sum = 0.0;
  var amplitude = 0.5;
  var total = 0.0;
  var q = p;
  for (var i = 0; i < octaves; i++) {
    sum += amplitude * value_noise(q, seed + u32(i) * 17u);
    total += amplitude;
    amplitude *= 0.5;
    q = vec2f(q.x * 1.62 - q.y * 1.18, q.x * 1.18 + q.y * 1.62) + 7.3;
  }
  return sum / total;
}

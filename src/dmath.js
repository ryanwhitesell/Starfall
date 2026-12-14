// ============================================================================
// Geometry for the simulation. Browsers may round Math.sin, atan2 and hypot
// differently, which would pull online players apart. These use only + - * / and
// square root, which every machine rounds the same way.
// ============================================================================
const HALF_PI = Math.PI / 2;
const dlen = (x, z) => Math.sqrt(x * x + z * z);

function dsin(a) {
  let x = a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  if (x > HALF_PI) x = Math.PI - x;
  else if (x < -HALF_PI) x = -Math.PI - x;
  const q = x * x;
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - q / 110)))));
}
const dcos = (a) => dsin(a + HALF_PI);

function datan2(y, x) {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (!ax && !ay) return 0;
  let z = ay > ax ? ax / ay : ay / ax, angle = 0;
  // fold large ratios down so that a short series is enough
  if (z > 0.2679491924311227) { z = (z * 1.7320508075688772 - 1) / (1.7320508075688772 + z); angle = Math.PI / 6; }
  const q = z * z;
  angle += z * (1 - q * (1 / 3 - q * (1 / 5 - q * (1 / 7 - q * (1 / 9 - q / 11)))));
  if (ay > ax) angle = HALF_PI - angle;
  if (x < 0) angle = Math.PI - angle;
  return y < 0 ? -angle : angle;
}

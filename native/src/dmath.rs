//! Geometry for the simulation, the same arithmetic as the browser game's dmath.js,
//! so that both produce identical results from the same commands.
use std::f64::consts::PI;

pub const TAU: f64 = PI * 2.0;
const HALF_PI: f64 = PI / 2.0;

#[inline]
pub fn dlen(x: f64, z: f64) -> f64 {
    (x * x + z * z).sqrt()
}

#[inline]
pub fn dsin(a: f64) -> f64 {
    let mut x = a - 2.0 * PI * ((a + PI) / (2.0 * PI)).floor();
    if x > HALF_PI {
        x = PI - x;
    } else if x < -HALF_PI {
        x = -PI - x;
    }
    let q = x * x;
    x * (1.0 - (q / 6.0) * (1.0 - (q / 20.0) * (1.0 - (q / 42.0) * (1.0 - (q / 72.0) * (1.0 - q / 110.0)))))
}

#[inline]
pub fn dcos(a: f64) -> f64 {
    dsin(a + HALF_PI)
}

pub fn datan2(y: f64, x: f64) -> f64 {
    let ax = if x < 0.0 { -x } else { x };
    let ay = if y < 0.0 { -y } else { y };
    if ax == 0.0 && ay == 0.0 {
        return 0.0;
    }
    let mut z = if ay > ax { ax / ay } else { ay / ax };
    let mut angle = 0.0;
    // fold large ratios down so that a short series is enough
    if z > 0.2679491924311227 {
        z = (z * 1.7320508075688772 - 1.0) / (1.7320508075688772 + z);
        angle = PI / 6.0;
    }
    let q = z * z;
    angle += z * (1.0 - q * (1.0 / 3.0 - q * (1.0 / 5.0 - q * (1.0 / 7.0 - q * (1.0 / 9.0 - q / 11.0)))));
    if ay > ax {
        angle = HALF_PI - angle;
    }
    if x < 0.0 {
        angle = PI - angle;
    }
    if y < 0.0 {
        -angle
    } else {
        angle
    }
}

#[inline]
pub fn clamp(x: f64, a: f64, b: f64) -> f64 {
    if x < a {
        a
    } else if x > b {
        b
    } else {
        x
    }
}

#[inline]
pub fn wrap_angle(a: f64) -> f64 {
    a - TAU * ((a + PI) / TAU).floor()
}

/// JavaScript's Math.round: halves go up.
#[inline]
pub fn jround(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// The browser game's seeded random numbers.
#[derive(Clone)]
pub struct Rng(u32);

impl Rng {
    pub fn new(seed: f64) -> Self {
        Rng(seed as i64 as u32)
    }
    #[inline]
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B_79F5);
        let s = self.0;
        let mut t = (s ^ (s >> 15)).wrapping_mul(1 | s);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        (t ^ (t >> 14)) as f64 / 4294967296.0
    }
}

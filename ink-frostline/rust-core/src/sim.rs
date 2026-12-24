// Hot-path vehicle kinematics, trail collision & terrain height kernel executed in Rust/WASM.
use core::ptr::{addr_of, addr_of_mut};

#[inline(always)]
fn clampf(v: f32, a: f32, b: f32) -> f32 {
    if v < a { a } else if v > b { b } else { v }
}

// Persistent output buffer written by sim_step_driver so JS avoids object allocation.
// Layout: [x, z, angle, speed, steer, spin, reverse_hold, hp, reverse_flag, braking_flag, hit_wall_flag]
static mut SIM_OUT: [f32; 11] = [0.0; 11];

// Packed trail point buffer for zero-allocation batch trail collision checks: [x0, z0, x1, z1, ...]
const MAX_TRAIL_PTS: usize = 1024;
static mut TRAIL_BUF: [f32; MAX_TRAIL_PTS * 2] = [0.0; MAX_TRAIL_PTS * 2];

// Campus cricket bowl polygon buffer: [x0, z0, x1, z1, ...] + bounding box parameters
static mut CRICKET_POLY: [f32; 32] = [0.0; 32];
static mut CRICKET_META: [f32; 7] = [0.0; 7]; // [x0, x1, z0, z1, count, depth, ramp]

#[no_mangle]
pub extern "C" fn sim_out_ptr() -> *const f32 {
    addr_of!(SIM_OUT) as *const f32
}

#[no_mangle]
pub extern "C" fn trail_buf_ptr() -> *mut f32 {
    addr_of_mut!(TRAIL_BUF) as *mut f32
}

#[no_mangle]
pub extern "C" fn cricket_poly_ptr() -> *mut f32 {
    addr_of_mut!(CRICKET_POLY) as *mut f32
}

#[no_mangle]
pub extern "C" fn sim_set_cricket_bounds(
    x0: f32, x1: f32, z0: f32, z1: f32, count: i32, depth: f32, ramp: f32,
) {
    unsafe {
        let m = addr_of_mut!(CRICKET_META) as *mut f32;
        *m.add(0) = x0;
        *m.add(1) = x1;
        *m.add(2) = z0;
        *m.add(3) = z1;
        *m.add(4) = clampf(count as f32, 0.0, 16.0);
        *m.add(5) = depth;
        *m.add(6) = if ramp > 0.001 { ramp } else { 1.0 };
    }
}

/// Exact sunken cricket-bowl height sampling in Rust/WASM (point-in-polygon + edge smoothstep).
#[no_mangle]
pub extern "C" fn sim_cricket_height_at(x: f32, z: f32) -> f32 {
    unsafe {
        let m = addr_of!(CRICKET_META) as *const f32;
        let x0 = *m.add(0);
        let x1 = *m.add(1);
        let z0 = *m.add(2);
        let z1 = *m.add(3);
        let n = *m.add(4) as usize;
        if n < 3 || x <= x0 || x >= x1 || z <= z0 || z >= z1 {
            return 0.0;
        }
        let poly = addr_of!(CRICKET_POLY) as *const f32;
        let mut inside = false;
        let mut edge = f32::INFINITY;
        let mut j = n - 1;
        for i in 0..n {
            let ax = *poly.add(j * 2);
            let az = *poly.add(j * 2 + 1);
            let bx = *poly.add(i * 2);
            let bz = *poly.add(i * 2 + 1);
            if (az > z) != (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax {
                inside = !inside;
            }
            let dx = bx - ax;
            let dz = bz - az;
            let len2 = dx * dx + dz * dz;
            let t = clampf(((x - ax) * dx + (z - az) * dz) / (if len2 > 0.0 { len2 } else { 1.0 }), 0.0, 1.0);
            let d = (x - ax - dx * t).hypot(z - az - dz * t);
            if d < edge {
                edge = d;
            }
            j = i;
        }
        if !inside {
            return 0.0;
        }
        let depth = *m.add(5);
        let ramp = *m.add(6);
        let t = clampf(edge / ramp, 0.0, 1.0);
        -depth * t * t * (3.0 - 2.0 * t)
    }
}

#[no_mangle]
pub extern "C" fn sim_step_driver(
    dt: f32,
    mut x: f32,
    mut z: f32,
    mut angle: f32,
    mut speed: f32,
    mut steer: f32,
    mut spin: f32,
    mut reverse_hold: f32,
    mut hp: f32,
    turn: f32,
    gas: f32,
    spec_speed: f32,
    spec_lock: f32,
    boost_active: i32,
    weather: f32,
    ice: i32,
    map_grip: f32,
    arena_r: f32,
) {
    let grip = (if ice != 0 { 0.57 } else { 1.0 - weather * 0.18 }) * map_grip;
    let back = gas < -0.12;
    if !back {
        reverse_hold = 0.0;
    } else if speed <= 0.01 {
        reverse_hold += dt;
    }
    let reverse = back && (reverse_hold >= 0.16 || speed < -0.01);
    let road = 1.0 - 0.18 * weather;
    let limit = spec_speed * (if boost_active != 0 { 1.85 } else { 1.0 }) * road;
    let target_spd = if reverse {
        -6.3 * road * (0.55 - 0.45 * gas)
    } else if back {
        0.0
    } else {
        limit * (0.69 + 0.31 * gas)
    };
    let braking = (back && speed > 0.0) || (!back && speed < 0.0);
    let rate = if braking || speed.abs() > target_spd.abs() {
        25.0 * grip
    } else if reverse {
        9.0
    } else if boost_active != 0 {
        32.0
    } else {
        10.8
    };
    speed += clampf(target_spd - speed, -rate * dt, rate * dt);
    let s_rate = if ice != 0 { 5.0 } else { 12.0 };
    steer += (turn - steer) * (1.0 - (-dt * s_rate).exp());
    let wheel = spec_lock * steer * (1.0 - 0.29 * clampf((speed.abs() - 9.0) / 10.0, 0.0, 1.0));
    angle += clampf(grip * speed * wheel.tan() / 2.13, -3.6, 3.6) * dt;
    spin += speed * dt / 0.31;
    x += angle.cos() * speed * dt;
    z += angle.sin() * speed * dt;

    let mut hit_wall = 0.0f32;
    let max_r = arena_r - 2.2;
    let r_dist = (x * x + z * z).sqrt();
    if r_dist > max_r && r_dist > 0.0001 {
        let scale = max_r / r_dist;
        x *= scale;
        z *= scale;
        speed *= 0.4;
        hp = (hp - 5.0).max(0.0);
        hit_wall = 1.0;
    }

    unsafe {
        let out = addr_of_mut!(SIM_OUT) as *mut f32;
        *out.add(0) = x;
        *out.add(1) = z;
        *out.add(2) = angle;
        *out.add(3) = speed;
        *out.add(4) = steer;
        *out.add(5) = spin;
        *out.add(6) = reverse_hold;
        *out.add(7) = hp;
        *out.add(8) = if reverse { 1.0 } else { 0.0 };
        *out.add(9) = if braking { 1.0 } else { 0.0 };
        *out.add(10) = hit_wall;
    }
}

/// Fast zero-allocation batch trail collision check using TRAIL_BUF inside Rust/WASM.
#[no_mangle]
pub extern "C" fn sim_check_trail_hit_buf(px: f32, pz: f32, hit_r: f32, count: usize) -> i32 {
    let n = if count > MAX_TRAIL_PTS { MAX_TRAIL_PTS } else { count };
    sim_check_trail_hit(px, pz, hit_r, addr_of!(TRAIL_BUF) as *const f32, n)
}

/// Fast zero-allocation batch trail collision check in Rust/WASM.
/// `pts_ptr` points to packed [x0, z0, x1, z1, ...] f32 pairs (length = count * 2).
/// Returns 1 if point (px, pz) is within `hit_r` of any trail node, else 0.
#[no_mangle]
pub extern "C" fn sim_check_trail_hit(
    px: f32,
    pz: f32,
    hit_r: f32,
    pts_ptr: *const f32,
    count: usize,
) -> i32 {
    if count == 0 || pts_ptr.is_null() {
        return 0;
    }
    let r2 = hit_r * hit_r;
    unsafe {
        let mut i = 0usize;
        while i < count {
            let x = *pts_ptr.add(i * 2);
            let z = *pts_ptr.add(i * 2 + 1);
            let dx = px - x;
            let dz = pz - z;
            if dx * dx + dz * dz < r2 {
                return 1;
            }
            i += 1;
        }
    }
    0
}

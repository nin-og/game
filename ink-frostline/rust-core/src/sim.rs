// Hot-path vehicle kinematics & collision kernel executed in Rust/WASM.

#[inline(always)]
fn clampf(v: f32, a: f32, b: f32) -> f32 {
    if v < a { a } else if v > b { b } else { v }
}

// Persistent output struct written by sim_step_driver so JS avoids object allocation.
// Layout: [x, z, angle, speed, steer, spin, reverse_hold, hp, reverse_flag, braking_flag, hit_wall_flag]
static mut SIM_OUT: [f32; 11] = [0.0; 11];

#[no_mangle]
pub extern "C" fn sim_out_ptr() -> *const f32 {
    unsafe { SIM_OUT.as_ptr() }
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
    if r_dist > max_r {
        let scale = max_r / r_dist;
        x *= scale;
        z *= scale;
        speed *= 0.4;
        hp = (hp - 5.0).max(0.0);
        hit_wall = 1.0;
    }

    unsafe {
        SIM_OUT[0] = x;
        SIM_OUT[1] = z;
        SIM_OUT[2] = angle;
        SIM_OUT[3] = speed;
        SIM_OUT[4] = steer;
        SIM_OUT[5] = spin;
        SIM_OUT[6] = reverse_hold;
        SIM_OUT[7] = hp;
        SIM_OUT[8] = if reverse { 1.0 } else { 0.0 };
        SIM_OUT[9] = if braking { 1.0 } else { 0.0 };
        SIM_OUT[10] = hit_wall;
    }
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


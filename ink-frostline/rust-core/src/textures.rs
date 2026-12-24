// Fast zero-dependency Rust/WASM procedural texture, noise & normal-map synthesizer.
// Uses integer hashing (no libm sin!) and shared height buffers so each texture computes fbm once.

const MAX_PIX: usize = 512 * 512;
const MAX_RGBA: usize = MAX_PIX * 4;

static mut BUF_A: [u8; MAX_RGBA] = [0; MAX_RGBA]; // albedo
static mut BUF_B: [u8; MAX_RGBA] = [0; MAX_RGBA]; // normal
static mut BUF_C: [u8; MAX_RGBA] = [0; MAX_RGBA]; // roughness / displacement
static mut HEIGHT: [f32; MAX_PIX] = [0.0; MAX_PIX];

#[no_mangle]
pub extern "C" fn buf_a_ptr() -> *const u8 {
    core::ptr::addr_of!(BUF_A) as *const u8
}
#[no_mangle]
pub extern "C" fn buf_b_ptr() -> *const u8 {
    core::ptr::addr_of!(BUF_B) as *const u8
}
#[no_mangle]
pub extern "C" fn buf_c_ptr() -> *const u8 {
    core::ptr::addr_of!(BUF_C) as *const u8
}

#[inline(always)]
fn hash_f(x: i32, y: i32, s: u32) -> f32 {
    let mut n = (x as u32)
        .wrapping_mul(374761393)
        .wrapping_add((y as u32).wrapping_mul(668265263))
        .wrapping_add(s.wrapping_mul(1442695041));
    n = (n ^ (n >> 13)).wrapping_mul(1274126177);
    n ^= n >> 16;
    (n as f32) * (1.0 / 4294967295.0)
}

#[inline(always)]
fn vnoise(x: f32, y: f32, p: i32, s: u32) -> f32 {
    let xi = x.floor() as i32;
    let yi = y.floor() as i32;
    let xf = x - xi as f32;
    let yf = y - yi as f32;
    let u = xf * xf * (3.0 - 2.0 * xf);
    let v = yf * yf * (3.0 - 2.0 * yf);
    let x0 = xi.rem_euclid(p);
    let x1 = (xi + 1).rem_euclid(p);
    let y0 = yi.rem_euclid(p);
    let y1 = (yi + 1).rem_euclid(p);
    let a = hash_f(x0, y0, s);
    let b = hash_f(x1, y0, s);
    let c = hash_f(x0, y1, s);
    let d = hash_f(x1, y1, s);
    (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v
}

#[inline(always)]
fn fbm(u: f32, v: f32, base: i32, oct: u32, s: u32) -> f32 {
    let mut t = 0.0f32;
    let mut a = 0.5f32;
    let mut f = base;
    for i in 0..oct {
        t += a * vnoise(u * f as f32, v * f as f32, f, s + i);
        a *= 0.5;
        f *= 2;
    }
    t
}

#[inline(always)]
fn clamp_u8(v: f32) -> u8 {
    if v <= 0.0 { 0 } else if v >= 255.0 { 255 } else { v as u8 }
}

#[inline(always)]
fn write_rgba(buf: &mut [u8], i: usize, r: f32, g: f32, b: f32, a: f32) {
    let k = i * 4;
    buf[k] = clamp_u8(r);
    buf[k + 1] = clamp_u8(g);
    buf[k + 2] = clamp_u8(b);
    buf[k + 3] = clamp_u8(a);
}

fn normal_from_height(size: usize, strength: f32) {
    unsafe {
        let h = core::slice::from_raw_parts(core::ptr::addr_of!(HEIGHT) as *const f32, MAX_PIX);
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_B) as *mut u8, MAX_RGBA);
        let s = size as i32;
        for y in 0..size {
            let ym = ((y as i32 - 1).rem_euclid(s)) as usize * size;
            let yp = ((y as i32 + 1).rem_euclid(s)) as usize * size;
            let row = y * size;
            for x in 0..size {
                let xm = ((x as i32 - 1).rem_euclid(s)) as usize;
                let xp = ((x as i32 + 1).rem_euclid(s)) as usize;
                let dx = (h[row + xm] - h[row + xp]) * strength;
                let dy = (h[yp + x] - h[ym + x]) * strength;
                let inv = 1.0 / (dx * dx + dy * dy + 1.0).sqrt();
                write_rgba(
                    out,
                    row + x,
                    (dx * inv * 0.5 + 0.5) * 255.0,
                    (dy * inv * 0.5 + 0.5) * 255.0,
                    (inv * 0.5 + 0.5) * 255.0,
                    255.0,
                );
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_snow(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let n = fbm(u, v, 4, 4, 3);
                let grain = hash_f(x as i32, y as i32, 1);
                HEIGHT[row + x] = n + grain * 0.04;
                let sparkle = if hash_f(x as i32, y as i32, 2) > 0.992 { 18.0 } else { 0.0 };
                let k = 218.0 + n * 30.0 + sparkle;
                write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, k - 6.0, k - 1.0, k + 6.0, 255.0);
            }
        }
    }
    normal_from_height(size, 9.0);
}

#[no_mangle]
pub extern "C" fn gen_road(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let n = fbm(u, v, 6, 4, 21);
                let rut = (u - 0.3).abs().min((u - 0.7).abs());
                let edge = u.min(1.0 - u);
                let clear = (1.0 - rut / 0.13).max(0.0);
                let mut snow = ((0.2 - edge) * 9.0 + (n - 0.5) * 3.2).clamp(0.0, 1.0);
                let patch = ((fbm(u, v, 10, 3, 33) - 0.56) * 4.0).max(0.0) * (1.0 - clear);
                if patch > snow { snow = patch.min(1.0); }
                let g = hash_f(x as i32, y as i32, 5) * 26.0 - 13.0;
                let a = 56.0 + n * 22.0 - clear * 14.0 + g;
                let s = 190.0 + n * 44.0;
                write_rgba(
                    core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA),
                    row + x,
                    a + (s - a) * snow,
                    a + 3.0 + (s + 4.0 - a - 3.0) * snow,
                    a + 8.0 + (s + 12.0 - a - 8.0) * snow,
                    255.0,
                );
                HEIGHT[row + x] = snow * 0.5 + hash_f(x as i32, y as i32, 5) * 0.09 - clear * 0.12;
                let rk = if clear > 0.3 && snow < 0.3 { 95.0 + n * 60.0 } else { 225.0 };
                write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_C) as *mut u8, MAX_RGBA), row + x, rk, rk, rk, 255.0);
            }
        }
    }
    normal_from_height(size, 4.0);
}

#[no_mangle]
pub extern "C" fn gen_brick(size: usize, br: f32, bg: f32, bb: f32) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row_i = (v * 14.0).floor() as i32;
            let gap_v = (v * 14.0).fract() < 0.1;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let bx = u * 7.0 + if row_i % 2 != 0 { 0.5 } else { 0.0 };
                let gap = gap_v || bx.fract() < 0.05;
                let k = hash_f((bx.floor() as i32).rem_euclid(7), row_i, 4) * 44.0 - 22.0
                    + fbm(u, v, 8, 3, 2) * 34.0 - 17.0
                    + hash_f(x as i32, y as i32, 8) * 14.0 - 7.0;
                if gap {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 165.0 + k * 0.3, 158.0 + k * 0.3, 150.0 + k * 0.3, 255.0);
                } else {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, br + k, bg + k * 0.8, bb + k * 0.6, 255.0);
                }
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_brick_normal(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row_i = (v * 14.0).floor() as i32;
            let gap_v = (v * 14.0).fract() < 0.1;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let bx = u * 7.0 + if row_i % 2 != 0 { 0.5 } else { 0.0 };
                let gap = gap_v || bx.fract() < 0.05;
                HEIGHT[row + x] = (if gap { 0.0 } else { 0.5 }) + hash_f(x as i32, y as i32, 3) * 0.12;
            }
        }
    }
    normal_from_height(size, 3.0);
}

#[no_mangle]
pub extern "C" fn gen_plank(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let p = (u * 10.0).floor() as i32;
                let gap = (u * 10.0).fract() < 0.06;
                if gap {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 40.0, 28.0, 20.0, 255.0);
                } else {
                    let k = hash_f(p, 1, 6) * 30.0 - 15.0 + fbm(u, v * 0.15, 32, 3, 12) * 50.0 - 25.0;
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 126.0 + k, 86.0 + k * 0.8, 56.0 + k * 0.6, 255.0);
                }
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_stone(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row_i = (v * 8.0).floor() as i32;
            let gap_v = (v * 8.0).fract() < 0.1;
            let off = hash_f(row_i, 2, 2);
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let bx = u * 6.0 + off;
                let gap = gap_v || bx.fract() < 0.07;
                if gap {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 92.0, 94.0, 100.0, 255.0);
                } else {
                    let k = hash_f((bx.floor() as i32).rem_euclid(6), row_i, 9) * 40.0 - 20.0
                        + fbm(u, v, 8, 4, 14) * 50.0 - 25.0;
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 140.0 + k, 142.0 + k, 148.0 + k, 255.0);
                }
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_shingle(size: usize, br: f32, bg: f32, bb: f32) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row_i = (v * 10.0).floor() as i32;
            let vf = (v * 10.0).fract();
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let a = u * 10.0 + if row_i % 2 != 0 { 0.5 } else { 0.0 };
                let tx = (a.floor() as i32).rem_euclid(10);
                let gap = a.fract() < 0.06;
                HEIGHT[row + x] = vf * 0.8 - if gap { 0.3 } else { 0.0 };
                let tile_var = (hash_f(tx, row_i, 1) - 0.5) * 44.0;
                let hue_shift = (hash_f(tx, row_i, 7) - 0.5) * 20.0;
                let k = tile_var + vf * 28.0 - 14.0 - if gap { 32.0 } else { 0.0 } + fbm(u, v, 8, 3, 4) * 20.0 - 10.0;
                let f = ((fbm(u, v, 4, 4, 40) - 0.55) * 4.0).clamp(0.0, 1.0);
                write_rgba(
                    core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA),
                    row + x,
                    br + k + hue_shift + (225.0 - br) * f,
                    bg + k - hue_shift * 0.4 + (232.0 - bg) * f,
                    bb + k - hue_shift * 0.6 + (242.0 - bb) * f,
                    255.0,
                );
            }
        }
    }
    normal_from_height(size, 3.2);
}

#[no_mangle]
pub extern "C" fn gen_paving(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row_i = (v * 7.0).floor() as i32;
            let gap_v = (v * 7.0).fract() < 0.11;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let bx = u * 6.0 + if row_i % 2 != 0 { 0.5 } else { 0.0 };
                let tx = (bx.floor() as i32).rem_euclid(6);
                let gap = gap_v || bx.fract() < 0.08;
                if gap {
                    HEIGHT[row + x] = 0.0;
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 66.0, 70.0, 78.0, 255.0);
                } else {
                    let n = fbm(u, v, 10, 3, 27);
                    HEIGHT[row + x] = 0.65 + n * 0.2;
                    let tv = (hash_f(tx, row_i, 19) - 0.5) * 38.0;
                    let warm = (hash_f(tx, row_i, 23) - 0.5) * 18.0;
                    let k = n * 22.0 - 11.0;
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 118.0 + tv + warm + k, 118.0 + tv + k, 124.0 + tv - warm * 0.6 + k, 255.0);
                }
            }
        }
    }
    normal_from_height(size, 3.8);
}

#[no_mangle]
pub extern "C" fn gen_peeling(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let flake = fbm(u, v, 7, 3, 63);
                let g_raw = fbm(u * 2.0, v * 0.2, 24, 3, 65);
                let edge = if (flake - 0.52).abs() < 0.05 { 0.25 } else { 0.0 };
                HEIGHT[row + x] = (if flake > 0.52 { 0.8 } else { 0.2 }) + edge + g_raw * 0.12;
                let grain = g_raw * 24.0 - 12.0;
                if flake > 0.52 {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 192.0 + grain * 0.5, 198.0 + grain * 0.5, 206.0 + grain * 0.5, 255.0);
                } else {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 98.0 + grain, 74.0 + grain * 0.8, 56.0 + grain * 0.6, 255.0);
                }
            }
        }
    }
    normal_from_height(size, 4.2);
}

#[no_mangle]
pub extern "C" fn gen_rock(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let f = fbm(u, v, 6, 4, 95);
                let ridge = (f - 0.5).abs() * 2.0;
                let crack = if (fbm(u, v, 9, 3, 98) - 0.5).abs() < 0.04 { -0.35 } else { 0.0 };
                let h = (ridge * 0.85 + crack).clamp(0.0, 1.0);
                HEIGHT[row + x] = h;
                let k = 118.0 + (f - 0.5) * 150.0;
                write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, k - 4.0, k, k + 9.0, 255.0);
                let d = h * 255.0;
                write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_C) as *mut u8, MAX_RGBA), row + x, d, d, d, 255.0);
            }
        }
    }
    normal_from_height(size, 9.5);
}

#[no_mangle]
pub extern "C" fn gen_ice(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let n = fbm(u, v, 4, 5, 50);
                let crack = if (fbm(u, v, 5, 3, 61) - 0.5).abs() < 0.008 { 70.0 } else { 0.0 };
                let f = (n - 0.55).max(0.0) * 260.0;
                write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 92.0 + f + crack, 128.0 + f + crack, 156.0 + f + crack, 255.0);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_wave_normal(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                HEIGHT[row + x] = fbm(u, v, 6, 4, 88);
            }
        }
    }
    normal_from_height(size, 7.0);
}

#[no_mangle]
pub extern "C" fn gen_awning(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let stripe = ((u * 8.0).floor() as i32) % 2 == 0;
                let n = fbm(u, v, 8, 3, 21) * 28.0 - 14.0;
                HEIGHT[row + x] = fbm(u, v, 32, 2, 22);
                if stripe {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 168.0 + n, 40.0 + n * 0.6, 36.0 + n * 0.6, 255.0);
                } else {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 232.0 + n, 220.0 + n, 198.0 + n, 255.0);
                }
            }
        }
    }
    normal_from_height(size, 2.2);
}

#[no_mangle]
pub extern "C" fn gen_candy(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let diag = (u * 10.0 + v * 2.0).rem_euclid(1.0);
                let n = fbm(u, v, 8, 2, 101) * 14.0 - 7.0;
                if diag < 0.44 {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 210.0 + n, 28.0 + n * 0.5, 34.0 + n * 0.5, 255.0);
                } else if diag > 0.5 && diag < 0.57 {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 195.0 + n, 48.0 + n * 0.5, 48.0 + n * 0.5, 255.0);
                } else {
                    write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, 244.0 + n * 0.4, 240.0 + n * 0.4, 236.0 + n * 0.4, 255.0);
                }
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_brush(w: usize, h: usize) {
    let inv_w = 1.0 / (w.saturating_sub(1).max(1)) as f32;
    let inv_h = 1.0 / h as f32;
    unsafe {
        for y in 0..h {
            let v = y as f32 * inv_h;
            let row = y * w;
            for x in 0..w {
                let u = x as f32 * inv_w;
                let e = u.min(1.0 - u) - (fbm(u, v, 8, 3, 70) - 0.5) * 0.16;
                let mut a = ((e - 0.03) * 22.0).clamp(0.0, 1.0);
                let bristle = fbm(u, v * 0.06, 64, 2, 72);
                let dry = fbm(u, v, 3, 3, 75);
                let hair = vnoise(u * 48.0, v * 5.0, 48, 91);
                if bristle > 0.52 {
                    a *= (1.0 - (bristle - 0.52) * if dry > 0.46 { 7.0 } else { 2.0 }).max(0.35);
                }
                if hair > 0.7 && (u - 0.5).abs() > 0.22 {
                    a *= 0.45;
                }
                let edge = (1.0 - (e - 0.11).abs() / 0.07).max(0.0);
                let k = (1.0 - edge * 0.4 + (fbm(u, v, 5, 4, 77) - 0.5) * 0.9 + (bristle - 0.5) * 0.8).clamp(0.0, 1.0) * 255.0;
                write_rgba(core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA), row + x, k, k, k, a * (0.85 + edge * 0.15) * 255.0);
            }
        }
    }
}

// ---- IIIT Una Campus procedural textures (moved from JS fbm loops to Rust/WASM) ----

#[no_mangle]
pub extern "C" fn gen_speckled(size: usize, r: f32, g: f32, b: f32, blotch: f32, grain: f32, freq: i32, seed: u32) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let k = (fbm(u, v, freq, 5, seed) - 0.5) * blotch + (hash_f(x as i32, y as i32, seed.wrapping_add(17)) - 0.5) * grain;
                write_rgba(out, row + x, r + k, g + k, b + k * 0.85, 255.0);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_concrete(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            let seam_y = y % 256 < 2;
            for x in 0..size {
                let u = x as f32 * inv;
                let seam = if seam_y || x % 256 < 2 { 42.0 } else { 0.0 };
                let k = (fbm(u, v, 5, 5, 31) - 0.5) * 34.0 + (hash_f(x as i32, y as i32, 33) - 0.5) * 16.0 - seam;
                write_rgba(out, row + x, 178.0 + k, 174.0 + k, 165.0 + k, 255.0);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_paver(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row_idx = (v * 10.0).floor() as i32;
            let v_frac = (v * 10.0).fract();
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let bx = u * 10.0 + if row_idx % 2 != 0 { 0.5 } else { 0.0 };
                let gap = v_frac < 0.1 || bx.fract() < 0.08;
                let k = if gap {
                    -30.0
                } else {
                    (hash_f((bx.floor() as i32).rem_euclid(10), row_idx, 55) - 0.5) * 34.0
                        + (hash_f(x as i32, y as i32, 57) - 0.5) * 14.0
                };
                write_rgba(out, row + x, 176.0 + k, 140.0 + k, 122.0 + k, 255.0);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_wall(size: usize, r: f32, g: f32, b: f32, seed: u32) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row_idx = (v * 14.0).floor() as i32;
            let v_frac = (v * 14.0).fract();
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let bx = u * 7.0 + if row_idx % 2 != 0 { 0.5 } else { 0.0 };
                let gap = if v_frac < 0.1 || bx.fract() < 0.05 { 34.0 } else { 0.0 };
                let k = (hash_f((bx.floor() as i32).rem_euclid(7), row_idx, seed) - 0.5) * 30.0
                    + (fbm(u, v, 4, 5, seed.wrapping_add(3)) - 0.5) * 30.0
                    + (hash_f(x as i32, y as i32, seed.wrapping_add(7)) - 0.5) * 12.0
                    - gap;
                write_rgba(out, row + x, r + k, g + k, b + k * 0.85, 255.0);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_snowy_green(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let seam = if (u * 12.0).fract() < 0.08 { -28.0 } else { 0.0 };
                let k = (hash_f(x as i32, y as i32, 41) - 0.5) * 16.0 + seam;
                let f = ((fbm(u, v, 4, 5, 40) - 0.47) * 5.0).clamp(0.0, 1.0);
                write_rgba(
                    out,
                    row + x,
                    78.0 + k + (226.0 - 78.0) * f,
                    128.0 + k + (233.0 - 128.0) * f,
                    110.0 + k + (242.0 - 110.0) * f,
                    255.0,
                );
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_granite(size: usize) {
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let row = y * size;
            for x in 0..size {
                let k = (hash_f((x >> 1) as i32, (y >> 1) as i32, 83) - 0.5) * 80.0;
                write_rgba(out, row + x, 172.0 + k, 132.0 + k, 120.0 + k, 255.0);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_campus_asphalt(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let a = 56.0 + fbm(u, v, 6, 5, 21) * 22.0 + (hash_f(x as i32, y as i32, 23) - 0.5) * 26.0;
                write_rgba(out, row + x, a, a + 3.0, a + 8.0, 255.0);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_campus_noise(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                write_rgba(
                    out,
                    row + x,
                    fbm(u, v, 6, 5, 33) * 255.0,
                    fbm(u, v, 8, 4, 61) * 255.0,
                    fbm(u, v, 5, 4, 97) * 255.0,
                    255.0,
                );
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn gen_campus_ao_rough(size: usize) {
    let inv = 1.0 / size as f32;
    unsafe {
        let out = core::slice::from_raw_parts_mut(core::ptr::addr_of_mut!(BUF_A) as *mut u8, MAX_RGBA);
        for y in 0..size {
            let v = y as f32 * inv;
            let row = y * size;
            for x in 0..size {
                let u = x as f32 * inv;
                let macro_n = fbm(u, v, 5, 4, 141);
                let micro_n = fbm(u, v, 16, 3, 211);
                let ao = (0.76 + macro_n * 0.16 + micro_n * 0.10).clamp(0.55, 1.0) * 255.0;
                let rough = (0.68 + macro_n * 0.24 - micro_n * 0.12).clamp(0.35, 0.98) * 255.0;
                write_rgba(out, row + x, ao, rough, micro_n * 255.0, 255.0);
            }
        }
    }
}

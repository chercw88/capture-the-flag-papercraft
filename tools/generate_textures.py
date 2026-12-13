#!/usr/bin/env python3
"""
Procedural Paper-Craft Texture Generator for Capture the Flag.
Generates seamless cotton cardstock PBR maps, corrugated kraft cardboard,
layered die-cut arena ground art, organic glossy paintball splatters,
warm studio oak craft table grain, and soft contact shadow maps.
"""

import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "textures")
os.makedirs(OUT_DIR, exist_ok=True)


def tileable_value_noise_2d(size: int, grid_y: int, grid_x: int, seed: int = 0) -> np.ndarray:
    """Seamless 2D value noise with independent Y/X frequencies (ideal for anisotropic wood grain!)."""
    rng = np.random.default_rng(seed)
    base = rng.random((grid_y, grid_x), dtype=np.float32)
    y = np.linspace(0, grid_y, size, endpoint=False, dtype=np.float32)
    x = np.linspace(0, grid_x, size, endpoint=False, dtype=np.float32)
    yi = np.floor(y).astype(np.int32)
    xi = np.floor(x).astype(np.int32)
    yf = y - yi
    xf = x - xi
    # Smoothstep
    yf = yf * yf * (3.0 - 2.0 * yf)
    xf = xf * xf * (3.0 - 2.0 * xf)

    y0 = yi % grid_y
    y1 = (yi + 1) % grid_y
    x0 = xi % grid_x
    x1 = (xi + 1) % grid_x

    v00 = base[np.ix_(y0, x0)]
    v10 = base[np.ix_(y0, x1)]
    v01 = base[np.ix_(y1, x0)]
    v11 = base[np.ix_(y1, x1)]

    top = v00 * (1.0 - xf[None, :]) + v10 * xf[None, :]
    bot = v01 * (1.0 - xf[None, :]) + v11 * xf[None, :]
    return top * (1.0 - yf[:, None]) + bot * yf[:, None]


def tileable_value_noise(size: int, grid: int, seed: int = 0) -> np.ndarray:
    return tileable_value_noise_2d(size, grid, grid, seed=seed)


def fbm_tileable(size: int, octaves, seed: int = 42) -> np.ndarray:
    acc = np.zeros((size, size), dtype=np.float32)
    total_w = 0.0
    for idx, (grid, weight) in enumerate(octaves):
        acc += tileable_value_noise(size, grid, seed + idx * 17) * weight
        total_w += weight
    return acc / max(total_w, 1e-6)


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    # Seamless wrap gradients
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    nx /= length
    ny /= length
    nz /= length
    normal = np.stack([(nx * 0.5 + 0.5), (ny * 0.5 + 0.5), (nz * 0.5 + 0.5)], axis=-1)
    return np.clip(normal * 255.0, 0, 255).astype(np.uint8)


def add_paper_fibers(size: int, count: int, seed: int = 101) -> np.ndarray:
    """Draw short organic pulp fibers wrapped seamlessly across tile edges."""
    img = Image.new("L", (size, size), 128)
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(seed)
    for _ in range(count):
        x0 = rng.uniform(0, size)
        y0 = rng.uniform(0, size)
        angle = rng.uniform(0, 2.0 * math.pi)
        length = rng.uniform(size * 0.014, size * 0.052)
        bend = rng.uniform(-0.38, 0.38)
        xm = x0 + math.cos(angle) * length * 0.5 - math.sin(angle) * length * bend * 0.4
        ym = y0 + math.sin(angle) * length * 0.5 + math.cos(angle) * length * bend * 0.4
        x1 = x0 + math.cos(angle) * length
        y1 = y0 + math.sin(angle) * length
        val = int(rng.choice([88, 106, 150, 170]))
        width = int(rng.choice([1, 1, 1, 2]))
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                pts = [(x0 + ox, y0 + oy), (xm + ox, ym + oy), (x1 + ox, y1 + oy)]
                draw.line(pts, fill=val, width=width)
    img = img.filter(ImageFilter.GaussianBlur(radius=0.48))
    return (np.asarray(img, dtype=np.float32) - 128.0) / 128.0


def generate_cotton_paper():
    size = 512
    coarse = fbm_tileable(size, [(8, 0.42), (16, 0.30), (32, 0.18), (64, 0.10)], seed=11)
    fine = fbm_tileable(size, [(64, 0.48), (128, 0.34), (256, 0.18)], seed=23)
    fibers = add_paper_fibers(size, count=1850, seed=37)

    # Neutral bright cotton paper albedo (multiplied by tint in shader)
    # Slight warm handmade cotton rag speckle & subtle felt-press grain
    base = 0.938 + (coarse - 0.5) * 0.088 + (fine - 0.5) * 0.052 + fibers * 0.050
    rng = np.random.default_rng(77)
    flecks = (rng.random((size, size)) > 0.990).astype(np.float32) * 0.068
    r = np.clip((base + 0.012 - flecks * 0.78) * 255, 0, 255)
    g = np.clip((base + 0.004 - flecks * 1.08) * 255, 0, 255)
    b = np.clip((base - 0.012 - flecks * 1.38) * 255, 0, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "paper_grain_albedo.png"))

    # Tactile normal map from cold-press tooth + crisp cotton pulp fibers
    height = coarse * 0.32 + fine * 0.46 + fibers * 0.34
    normal = height_to_normal(height, strength=3.8)
    Image.fromarray(normal, "RGB").save(os.path.join(OUT_DIR, "paper_grain_normal.png"))

    # Seamless matte cotton paper roughness map in exact physical range [0.82 .. 0.96]
    # Raised pulp fibers & gentle pressed crests have subtle soft sheen (~0.83),
    # while recessed cold-press tooth pores stay deeply matte (~0.95)!
    rough_field = 1.0 - (coarse * 0.35 + fine * 0.45 + np.clip(fibers * 0.65 + 0.5, 0.0, 1.0) * 0.20)
    r_min, r_max = float(rough_field.min()), float(rough_field.max())
    rough_norm = (rough_field - r_min) / max(r_max - r_min, 1e-6)
    rough_val = 0.82 + rough_norm * 0.14  # Exact 0.82 .. 0.96 range
    rough_u8 = np.clip(np.round(rough_val * 255.0), 209, 245).astype(np.uint8)
    rough_rgb = np.stack([rough_u8, rough_u8, rough_u8], axis=-1)
    Image.fromarray(rough_rgb, "RGB").save(os.path.join(OUT_DIR, "paper_roughness.png"))
    print("Generated paper_grain_albedo.png, paper_grain_normal.png & paper_roughness.png (0.82..0.96)")


def generate_corrugated_cardboard():
    size = 512
    coarse = fbm_tileable(size, [(8, 0.38), (24, 0.34), (64, 0.28)], seed=51)
    fine = fbm_tileable(size, [(96, 0.6), (192, 0.4)], seed=59)
    fibers = add_paper_fibers(size, count=2100, seed=63)
    # Corrugation flute ribs along X (seamless 24 cycles across tile)
    x = np.linspace(0, 2.0 * math.pi * 24.0, size, endpoint=False, dtype=np.float32)
    flute = np.sin(x)[None, :] * 0.5 + 0.5
    flute_soft = np.power(flute, 1.30)

    # Organic recycled kraft wood-pulp flecks
    rng = np.random.default_rng(157)
    kraft_flecks = (rng.random((size, size)) > 0.985).astype(np.float32) * 0.11

    # Warm kraft brown cardboard palette
    val = 0.92 + (coarse - 0.5) * 0.14 + (fine - 0.5) * 0.05 + (flute_soft - 0.5) * 0.10 + fibers * 0.065 - kraft_flecks
    r = np.clip(val * 206, 0, 255)
    g = np.clip(val * 162, 0, 255)
    b = np.clip(val * 114, 0, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "cardboard_albedo.png"))

    height = flute_soft * 0.58 + coarse * 0.22 + fine * 0.12 + fibers * 0.26
    normal = height_to_normal(height, strength=4.5)
    Image.fromarray(normal, "RGB").save(os.path.join(OUT_DIR, "cardboard_normal.png"))
    print("Generated cardboard_albedo.png & cardboard_normal.png")


def generate_craft_table():
    size = 1024
    # Rich seamless warm studio walnut planks with crisp bevel seams & silky anisotropic grain
    y = np.linspace(0, 1.0, size, endpoint=False, dtype=np.float32)
    x = np.linspace(0, 1.0, size, endpoint=False, dtype=np.float32)

    num_planks = 6
    plank_idx = np.floor(y * num_planks).astype(np.int32)
    plank_local_y = (y * num_planks) - plank_idx

    rng = np.random.default_rng(191)
    plank_tone = rng.uniform(-0.085, 0.085, size=num_planks).astype(np.float32)
    plank_phase = rng.uniform(0.0, 2.0 * math.pi, size=num_planks).astype(np.float32)
    plank_shift_x = rng.uniform(0.0, 1.0, size=num_planks).astype(np.float32)

    warp = fbm_tileable(size, [(2, 0.55), (4, 0.30), (8, 0.15)], seed=91)
    fine = fbm_tileable(size, [(16, 0.45), (48, 0.35), (128, 0.20)], seed=95)
    # Full-resolution silky longitudinal walnut pore fibers (stretched smoothly along X, zero blockiness!)
    streaks = (
        tileable_value_noise_2d(size, grid_y=128, grid_x=12, seed=133) * 0.52
        + tileable_value_noise_2d(size, grid_y=256, grid_x=24, seed=149) * 0.32
        + tileable_value_noise_2d(size, grid_y=512, grid_x=48, seed=167) * 0.16
    )

    # Staggered wood grain per plank so planks feel genuinely milled & joined
    grain = np.zeros((size, size), dtype=np.float32)
    tone_map = np.zeros((size, size), dtype=np.float32)
    seam_mask = np.zeros((size, size), dtype=np.float32)

    for p in range(num_planks):
        rows = plank_idx == p
        shift_px = int(plank_shift_x[p] * size)
        w_shifted = np.roll(warp[rows, :], shift_px, axis=1)
        f_shifted = np.roll(fine[rows, :], shift_px, axis=1)
        s_shifted = np.roll(streaks[rows, :], shift_px, axis=1)
        yy = y[rows, None]
        # Subtle elongated studio walnut rings + crisp straight wood grain fibers
        cathedral = np.sin((yy * 24.0 + w_shifted * 1.15) * 2.0 * math.pi + plank_phase[p]) * 0.5 + 0.5
        grain[rows, :] = cathedral * 0.34 + s_shifted * 0.46 + f_shifted * 0.20
        tone_map[rows, :] = plank_tone[p]

        # Horizontal plank bevel groove
        ly = plank_local_y[rows]
        dist_edge = np.minimum(ly, 1.0 - ly)
        groove = np.clip(1.0 - dist_edge / 0.014, 0.0, 1.0)
        seam_mask[rows, :] = np.maximum(seam_mask[rows, :], groove[:, None])

        # Staggered vertical end-joint per plank
        joint_x = (0.17 + p * 0.37) % 1.0
        dx = np.abs(((x - joint_x + 0.5) % 1.0) - 0.5)
        v_groove = np.clip(1.0 - dx / 0.003, 0.0, 1.0)
        seam_mask[rows, :] = np.maximum(seam_mask[rows, :], v_groove[None, :] * 0.85)

    # Subtle satin studio walnut palette (rich deep amber-walnut that makes cream diorama pop!)
    shade = np.clip(grain + tone_map - seam_mask * 0.38, 0.0, 1.15)
    r = np.clip(68.0 + shade * 50.0, 22, 255)
    g = np.clip(45.0 + shade * 34.0, 14, 255)
    b = np.clip(29.0 + shade * 21.0, 10, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "craft_table_albedo.png"))

    height = grain * 0.65 - seam_mask * 0.55
    normal = height_to_normal(height, strength=2.8)
    Image.fromarray(normal, "RGB").save(os.path.join(OUT_DIR, "craft_table_normal.png"))
    print("Generated 1024x1024 walnut plank craft_table_albedo.png & craft_table_normal.png")


def generate_cutting_mat():
    """Generates a muted sage-slate craft cutting mat border texture placed beneath the diorama tray."""
    W, H = 1024, 1024
    # Classic matte self-healing studio cutting-mat slate-teal-green (rich framing contrast against walnut & cream!)
    canvas = Image.new("RGBA", (W, H), (56, 88, 79, 255))
    draw = ImageDraw.Draw(canvas)

    # Subtle mottled rubber mat micro-texture
    noise = fbm_tileable(W, [(16, 0.4), (64, 0.4), (192, 0.2)], seed=404)
    arr = np.asarray(canvas, dtype=np.float32)
    mod = 0.94 + (noise - 0.5) * 0.10
    arr[:, :, 0] = np.clip(arr[:, :, 0] * mod, 0, 255)
    arr[:, :, 1] = np.clip(arr[:, :, 1] * mod, 0, 255)
    arr[:, :, 2] = np.clip(arr[:, :, 2] * mod, 0, 255)
    canvas = Image.fromarray(arr.astype(np.uint8), "RGBA")
    draw = ImageDraw.Draw(canvas)

    # Outer crisp cream printed border frame
    pad = 30
    line_major = (212, 226, 214, 215)
    line_minor = (156, 184, 172, 130)
    draw.rectangle([pad, pad, W - pad, H - pad], outline=line_major, width=4)
    draw.rectangle([pad + 14, pad + 14, W - pad - 14, H - pad - 14], outline=line_minor, width=2)

    # Cutting-mat grid lines + ruler tick marks along edges
    step = 32
    for gx in range(pad + 14, W - pad - 13, step):
        draw.line([(gx, pad + 14), (gx, H - pad - 14)], fill=line_minor, width=1)
        # Edge ruler ticks
        draw.line([(gx, pad), (gx, pad + 14)], fill=line_major, width=2)
        draw.line([(gx, H - pad - 14), (gx, H - pad)], fill=line_major, width=2)
    for gy in range(pad + 14, H - pad - 13, step):
        draw.line([(pad + 14, gy), (W - pad - 14, gy)], fill=line_minor, width=1)
        draw.line([(pad, gy), (pad + 14, gy)], fill=line_major, width=2)
        draw.line([(W - pad - 14, gy), (W - pad, gy)], fill=line_major, width=2)

    # Diagonal 45-degree craft cutting guide ticks in outer corners
    for cx, cy, sx, sy in [(pad + 20, pad + 20, 1, 1), (W - pad - 20, pad + 20, -1, 1),
                           (pad + 20, H - pad - 20, 1, -1), (W - pad - 20, H - pad - 20, -1, -1)]:
        draw.line([(cx, cy), (cx + sx * 120, cy + sy * 120)], fill=line_major, width=2)
        draw.line([(cx, cy), (cx + sx * 85, cy + sy * 148)], fill=line_minor, width=2)

    canvas.convert("RGB").save(os.path.join(OUT_DIR, "craft_cutting_mat_albedo.png"))
    print("Generated craft_cutting_mat_albedo.png")


def draw_paper_cut_shape(
    canvas: Image.Image,
    points,
    fill_rgb,
    border_rgb=(250, 245, 234),
    shadow_offset=(7, 9),
    border_width=7,
    blur_radius=7.0,
    shadow_alpha=76,
):
    """Draws a tactile layered cardstock cut-out with soft cast drop-shadow and crisp white cut edge."""
    w, h = canvas.size
    # Soft drop shadow layer
    shadow_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow_layer)
    s_pts = [(px + shadow_offset[0], py + shadow_offset[1]) for px, py in points]
    sdraw.polygon(s_pts, fill=(42, 31, 22, shadow_alpha))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=blur_radius))
    canvas.alpha_composite(shadow_layer)

    # Crisp white cardstock rim + colored top layer
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.polygon(points, fill=(*fill_rgb, 255))
    if border_width > 0:
        for i in range(len(points)):
            p0 = points[i]
            p1 = points[(i + 1) % len(points)]
            draw.line([p0, p1], fill=(*border_rgb, 255), width=border_width)
    canvas.alpha_composite(layer)


def draw_dashed_line(draw: ImageDraw.ImageDraw, p0, p1, color, width=5, dash=26, gap=18):
    dx = p1[0] - p0[0]
    dy = p1[1] - p0[1]
    dist = math.hypot(dx, dy)
    if dist < 1e-4:
        return
    ux, uy = dx / dist, dy / dist
    cur = 0.0
    while cur < dist:
        nxt = min(cur + dash, dist)
        draw.line(
            [(p0[0] + ux * cur, p0[1] + uy * cur), (p0[0] + ux * nxt, p0[1] + uy * nxt)],
            fill=color,
            width=width,
        )
        cur += dash + gap


def draw_dashed_circle(draw: ImageDraw.ImageDraw, cx, cy, rx, ry, color, width=5, segments=36):
    for i in range(0, segments, 2):
        a0 = 2.0 * math.pi * i / segments
        a1 = 2.0 * math.pi * (i + 1.15) / segments
        p0 = (cx + math.cos(a0) * rx, cy + math.sin(a0) * ry)
        p1 = (cx + math.cos(a1) * rx, cy + math.sin(a1) * ry)
        draw.line([p0, p1], fill=color, width=width)


def draw_stitched_chevron(draw: ImageDraw.ImageDraw, cx, cy, direction: float, w: float, h: float, color, width=6):
    """Draws a crisp stitched directional lane chevron pointing along +X (direction=+1) or -X (direction=-1)."""
    p_top = (cx - direction * w * 0.5, cy - h * 0.5)
    p_tip = (cx + direction * w * 0.5, cy)
    p_bot = (cx - direction * w * 0.5, cy + h * 0.5)
    draw_dashed_line(draw, p_top, p_tip, color, width=width, dash=14, gap=9)
    draw_dashed_line(draw, p_tip, p_bot, color, width=width, dash=14, gap=9)


def draw_paper_flower(canvas: Image.Image, cx, cy, radius, petal_rgb, center_rgb=(248, 206, 74)):
    """Tiny handcrafted 5-petal die-cut meadow paper flower accent."""
    draw = ImageDraw.Draw(canvas)
    # Soft miniature drop shadow
    draw.ellipse([cx - radius + 2, cy - radius + 3, cx + radius + 2, cy + radius + 3], fill=(42, 34, 24, 52))
    for k in range(5):
        a = k * (2.0 * math.pi / 5.0) + (cx * 0.01)
        px = cx + math.cos(a) * radius * 0.55
        py = cy + math.sin(a) * radius * 0.55
        pr = radius * 0.52
        draw.ellipse([px - pr, py - pr, px + pr, py + pr], fill=(*petal_rgb, 255), outline=(250, 246, 238, 255), width=2)
    cr = radius * 0.36
    draw.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(*center_rgb, 255))


def generate_arena_ground():
    """
    2048x2048 handcrafted multi-layered die-cut cardstock arena floor!
    Maps cleanly onto the 43.2m x 29.2m playable diorama floor (UV 0..1 -> X: -21.6..21.6, Z: -14.6..14.6).
    """
    W, H = 2048, 2048
    # Base warm parchment cotton cardstock (rich mid-light tone so studio sunlight never clips it)
    canvas = Image.new("RGBA", (W, H), (221, 206, 178, 255))

    # Subtle watercolor paper wash variation across the base parchment sheet
    wash_warm = fbm_tileable(W, [(4, 0.55), (8, 0.30), (16, 0.15)], seed=211)
    wash_cool = fbm_tileable(W, [(6, 0.50), (14, 0.35), (28, 0.15)], seed=227)
    base_arr = np.asarray(canvas, dtype=np.float32)
    base_arr[:, :, 0] = np.clip(base_arr[:, :, 0] + (wash_warm - 0.5) * 16.0 - (wash_cool - 0.5) * 6.0, 0, 255)
    base_arr[:, :, 1] = np.clip(base_arr[:, :, 1] + (wash_warm - 0.5) * 11.0 + (wash_cool - 0.5) * 5.0, 0, 255)
    base_arr[:, :, 2] = np.clip(base_arr[:, :, 2] - (wash_warm - 0.5) * 8.0 + (wash_cool - 0.5) * 12.0, 0, 255)
    canvas = Image.fromarray(base_arr.astype(np.uint8), "RGBA")
    draw = ImageDraw.Draw(canvas)

    # Subtle cutting-mat craft grid lines (64px pitch at 2048 = matches 32px at 1024)
    grid_color = (196, 180, 151, 255)
    grid_sub = (206, 191, 163, 180)
    for gx in range(32, W, 32):
        col = grid_color if (gx % 64 == 0) else grid_sub
        draw.line([(gx, 0), (gx, H)], fill=col, width=2 if (gx % 64 == 0) else 1)
    for gy in range(32, H, 32):
        col = grid_color if (gy % 64 == 0) else grid_sub
        draw.line([(0, gy), (W, gy)], fill=col, width=2 if (gy % 64 == 0) else 1)

    def poly_ellipse(cx, cy, rx, ry, n=28, wobble=0.035, seed=1):
        rng = np.random.default_rng(seed)
        pts = []
        for i in range(n):
            a = 2.0 * math.pi * i / n
            r_mod = 1.0 + rng.uniform(-wobble, wobble)
            pts.append((cx + math.cos(a) * rx * r_mod, cy + math.sin(a) * ry * r_mod))
        return pts

    # 1. Multi-layered die-cut cardstock meadow borders (3 rich stepped green tiers, symmetric!)
    # Tier A (deep forest edge underlay)
    top_meadow_outer = [
        (0, 0), (W, 0), (W, 540),
        (1820, 560), (1560, 470), (1280, 548), (1024, 495),
        (768, 548), (488, 470), (228, 560), (0, 540),
    ]
    bot_meadow_outer = [(x, H - y) for (x, y) in top_meadow_outer]
    draw_paper_cut_shape(canvas, top_meadow_outer, (88, 136, 90), border_width=8, shadow_offset=(8, 10))
    draw_paper_cut_shape(canvas, bot_meadow_outer, (88, 136, 90), border_width=8, shadow_offset=(8, -10))

    # Tier B (mid sage-meadow scalloped cardstock shelf)
    top_meadow_mid = [
        (0, 0), (W, 0), (W, 435),
        (1740, 475), (1480, 395), (1220, 465), (1024, 415),
        (828, 465), (568, 395), (308, 475), (0, 435),
    ]
    bot_meadow_mid = [(x, H - y) for (x, y) in top_meadow_mid]
    draw_paper_cut_shape(canvas, top_meadow_mid, (108, 159, 104), border_width=7, shadow_offset=(6, 8))
    draw_paper_cut_shape(canvas, bot_meadow_mid, (108, 159, 104), border_width=7, shadow_offset=(6, -8))

    # Tier C (lighter mint-meadow cardstock hill pillows)
    for cx, cy, rx, ry, s in [
        (480, 275, 255, 130, 1),
        (1568, 275, 255, 130, 1),
        (480, 1773, 255, 130, 2),
        (1568, 1773, 255, 130, 2),
        (1024, 225, 290, 115, 3),
        (1024, 1823, 290, 115, 3),
    ]:
        draw_paper_cut_shape(canvas, poly_ellipse(cx, cy, rx, ry, n=22, wobble=0.045, seed=s), (134, 182, 122), border_width=6)

    # 2. Tactile kraft-paper tactical lane runners (softly connect both bases through north, mid & south routes!)
    for cy_lane in (660, 1388):
        lane_strip = [
            (470, cy_lane - 52), (1578, cy_lane - 52),
            (1610, cy_lane), (1578, cy_lane + 52),
            (470, cy_lane + 52), (438, cy_lane),
        ]
        draw_paper_cut_shape(
            canvas,
            lane_strip,
            (211, 193, 160),
            border_rgb=(244, 237, 224),
            shadow_offset=(4, 5),
            border_width=4,
            blur_radius=4.0,
            shadow_alpha=46,
        )

    # 3. Central warm kraft courtyard + stepped compass medallion
    center_courtyard = poly_ellipse(1024, 1024, 304, 460, n=24, wobble=0.015, seed=9)
    draw_paper_cut_shape(canvas, center_courtyard, (198, 172, 128), border_width=8)
    inner_ring = poly_ellipse(1024, 1024, 200, 296, n=24, wobble=0.0, seed=10)
    draw_paper_cut_shape(canvas, inner_ring, (217, 196, 158), border_width=6)

    # 4-point die-cut midfield compass star layered right under the center monument!
    compass_pts = []
    for k in range(8):
        a = k * (math.pi / 4.0)
        rx = 165 if (k % 2 == 0) else 66
        ry = 240 if (k % 2 == 0) else 96
        compass_pts.append((1024 + math.cos(a) * rx, 1024 + math.sin(a) * ry))
    draw_paper_cut_shape(
        canvas,
        compass_pts,
        (229, 204, 152),
        border_rgb=(250, 245, 232),
        shadow_offset=(5, 6),
        border_width=5,
        blur_radius=5.0,
        shadow_alpha=58,
    )

    # 4. Paper-cut stepping stones along central approaches (symmetric left & right!)
    stone_coords = [
        (608, 932, 26, 34), (608, 1116, 26, 34),
        (560, 770, 26, 32), (560, 1278, 26, 32),
        (788, 660, 28, 32), (788, 1388, 28, 32),
    ]
    for idx_s, (sx, sy, srx, sry) in enumerate(stone_coords):
        for mirror_x in (sx, W - sx):
            pts = poly_ellipse(mirror_x, sy, srx, sry, n=8, wobble=0.10, seed=50 + idx_s)
            draw_paper_cut_shape(
                canvas,
                pts,
                (234, 224, 202),
                border_rgb=(250, 247, 238),
                shadow_offset=(3, 4),
                border_width=3,
                blur_radius=3.0,
                shadow_alpha=55,
            )

    # 5. Coral (West/Left) Base Paper Territory Mat
    west_base = [
        (72, 580), (436, 580), (536, 760), (536, 1288), (436, 1468), (72, 1468)
    ]
    draw_paper_cut_shape(canvas, west_base, (224, 140, 124), border_width=8)
    west_inner = poly_ellipse(292, 1024, 152, 224, n=16, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, west_inner, (216, 72, 64), border_width=7)
    west_core = poly_ellipse(292, 1024, 92, 136, n=16, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, west_core, (238, 224, 200), border_width=6)

    # 6. Cobalt (East/Right) Base Paper Territory Mat
    east_base = [(W - x, y) for (x, y) in west_base]
    draw_paper_cut_shape(canvas, east_base, (120, 172, 218), border_width=8)
    east_inner = poly_ellipse(W - 292, 1024, 152, 224, n=16, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, east_inner, (42, 106, 198), border_width=7)
    east_core = poly_ellipse(W - 292, 1024, 92, 136, n=16, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, east_core, (238, 224, 200), border_width=6)

    # 7. Stitched thread markings: midfield compass ring, dividing seam, team lane chevrons & border frame
    stitch = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(stitch)
    # Center stitched dividing line
    draw_dashed_line(sdraw, (1024, 88), (1024, H - 88), (168, 142, 110, 220), width=7, dash=34, gap=24)
    # Stitched midfield compass circle
    draw_dashed_circle(sdraw, 1024, 1024, 248, 372, (164, 138, 106, 205), width=6, segments=48)
    # Coral & Cobalt base perimeter dashes
    draw_dashed_line(sdraw, (572, 720), (572, 1328), (218, 86, 76, 175), width=6, dash=24, gap=18)
    draw_dashed_line(sdraw, (W - 572, 720), (W - 572, 1328), (50, 118, 210, 175), width=6, dash=24, gap=18)

    # Team directional lane chevrons (Coral pointing East ->, Cobalt pointing West <-)
    coral_chev = (214, 84, 74, 170)
    cobalt_chev = (46, 114, 204, 170)
    for cy_c in (660, 1024, 1388):
        for cx_c in (636, 696):
            draw_stitched_chevron(sdraw, cx_c, cy_c, +1.0, 40, 68, coral_chev, width=6)
            draw_stitched_chevron(sdraw, W - cx_c, cy_c, -1.0, 40, 68, cobalt_chev, width=6)

    # Decorative stitched outer diorama frame
    margin = 48
    frame_col = (148, 126, 98, 200)
    draw_dashed_line(sdraw, (margin, margin), (W - margin, margin), frame_col, width=6, dash=32, gap=22)
    draw_dashed_line(sdraw, (margin, H - margin), (W - margin, H - margin), frame_col, width=6, dash=32, gap=22)
    draw_dashed_line(sdraw, (margin, margin), (margin, H - margin), frame_col, width=6, dash=32, gap=22)
    draw_dashed_line(sdraw, (W - margin, margin), (W - margin, H - margin), frame_col, width=6, dash=32, gap=22)
    canvas.alpha_composite(stitch)

    # 8. Tiny die-cut paper flowers scattered tastefully on the green meadow borders (symmetric!)
    flower_spots = [
        (240, 320, 22, (246, 222, 128)),
        (360, 220, 18, (244, 164, 146)),
        (680, 310, 20, (246, 240, 222)),
        (860, 210, 19, (246, 222, 128)),
        (540, 420, 17, (172, 206, 242)),
        (1024, 340, 21, (246, 240, 222)),
    ]
    for fx, fy, fr, fcol in flower_spots:
        draw_paper_flower(canvas, fx, fy, fr, fcol)
        draw_paper_flower(canvas, fx, H - fy, fr, fcol)
        if fx != 1024:
            draw_paper_flower(canvas, W - fx, fy, fr, fcol)
            draw_paper_flower(canvas, W - fx, H - fy, fr, fcol)

    # 9. Blend subtle cotton paper grain over the whole 2048x2048 arena map (tiled 4x4 so grain stays crisp!)
    paper_tile = np.asarray(Image.open(os.path.join(OUT_DIR, "paper_grain_albedo.png")), dtype=np.float32) / 255.0
    paper_tiled = np.tile(paper_tile, (W // paper_tile.shape[0], H // paper_tile.shape[1], 1))
    rgb = np.asarray(canvas.convert("RGB"), dtype=np.float32) / 255.0
    # Slight warm watercolor vignette toward outer edges for tabletop depth
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    nx = (xx / W - 0.5) * 2.0
    ny = (yy / H - 0.5) * 2.0
    vign = 1.0 - 0.055 * np.clip(nx * nx * 0.6 + ny * ny * 0.6, 0.0, 1.0)
    blended = np.clip(rgb * (0.34 + 0.70 * paper_tiled) * vign[:, :, None], 0.0, 1.0)
    Image.fromarray((blended * 255).astype(np.uint8), "RGB").save(os.path.join(OUT_DIR, "arena_ground_albedo.png"))
    print("Generated 2048x2048 arena_ground_albedo.png")


def generate_paint_splats():
    """Generates 3 organic high-contrast white RGBA paintball splatter textures (tinted by team color in shader)."""
    size = 256
    for idx in range(3):
        rng = np.random.default_rng(300 + idx * 41)
        yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
        cx, cy = size * 0.5, size * 0.5
        dx = (xx - cx) / (size * 0.5)
        dy = (yy - cy) / (size * 0.5)
        r = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)

        # Organic wavy radial main impact splat
        lobes = rng.integers(6, 10)
        phase1 = rng.uniform(0, 2 * math.pi)
        phase2 = rng.uniform(0, 2 * math.pi)
        phase3 = rng.uniform(0, 2 * math.pi)
        radius_profile = (
            0.46
            + 0.14 * np.sin(ang * lobes + phase1)
            + 0.08 * np.sin(ang * (lobes + 3) + phase2)
            + 0.05 * np.cos(ang * (lobes * 2 - 1) + phase3)
        )
        mask = np.clip((radius_profile - r) * 28.0 + 0.5, 0.0, 1.0)

        # Add streaky radial drips & satellite paint droplets
        img = Image.fromarray((mask * 255).astype(np.uint8), "L")
        draw = ImageDraw.Draw(img)
        for _ in range(14):
            a = rng.uniform(0, 2.0 * math.pi)
            d0 = rng.uniform(0.32, 0.48) * (size * 0.5)
            d1 = rng.uniform(0.55, 0.88) * (size * 0.5)
            rad_tip = rng.uniform(4.5, 11.5)
            x0, y0 = cx + math.cos(a) * d0, cy + math.sin(a) * d0
            x1, y1 = cx + math.cos(a) * d1, cy + math.sin(a) * d1
            draw.line([(x0, y0), (x1, y1)], fill=255, width=max(2, int(rad_tip * 0.65)))
            draw.ellipse([x1 - rad_tip, y1 - rad_tip, x1 + rad_tip, y1 + rad_tip], fill=255)
        for _ in range(18):
            a = rng.uniform(0, 2.0 * math.pi)
            dist = rng.uniform(0.52, 0.93) * (size * 0.5)
            rad = rng.uniform(2.5, 8.0)
            px, py = cx + math.cos(a) * dist, cy + math.sin(a) * dist
            draw.ellipse([px - rad, py - rad, px + rad, py + rad], fill=255)

        img = img.filter(ImageFilter.GaussianBlur(radius=1.1))
        alpha = np.clip((np.asarray(img, dtype=np.float32) - 96.0) * 3.5, 0, 255).astype(np.uint8)

        # Subtle bright wet highlight near center & rim variation
        shade = np.clip(235 + 20 * np.exp(-r * r * 6.0), 0, 255).astype(np.uint8)
        rgba = np.stack([shade, shade, shade, alpha], axis=-1)
        Image.fromarray(rgba, "RGBA").save(os.path.join(OUT_DIR, f"paint_splat_{idx}.png"))
    print("Generated paint_splat_0..2.png")


def generate_contact_shadow():
    size = 128
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    dx = (xx - size * 0.5) / (size * 0.5)
    dy = (yy - size * 0.5) / (size * 0.5)
    r2 = dx * dx + dy * dy
    alpha = np.clip(np.exp(-r2 * 3.6) * (1.0 - np.clip((r2 - 0.65) / 0.35, 0.0, 1.0)), 0.0, 1.0)
    rgba = np.zeros((size, size, 4), dtype=np.uint8)
    rgba[:, :, 0] = 36
    rgba[:, :, 1] = 28
    rgba[:, :, 2] = 24
    rgba[:, :, 3] = (alpha * 155).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(os.path.join(OUT_DIR, "contact_shadow.png"))
    print("Generated contact_shadow.png")


if __name__ == "__main__":
    generate_cotton_paper()
    generate_corrugated_cardboard()
    generate_craft_table()
    generate_cutting_mat()
    generate_arena_ground()
    generate_paint_splats()
    generate_contact_shadow()
    print("All procedural paper-craft textures generated successfully!")

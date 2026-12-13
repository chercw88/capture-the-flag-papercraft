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


def tileable_value_noise(size: int, grid: int, seed: int = 0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    base = rng.random((grid, grid), dtype=np.float32)
    y = np.linspace(0, grid, size, endpoint=False, dtype=np.float32)
    x = np.linspace(0, grid, size, endpoint=False, dtype=np.float32)
    yi = np.floor(y).astype(np.int32)
    xi = np.floor(x).astype(np.int32)
    yf = y - yi
    xf = x - xi
    # Smoothstep
    yf = yf * yf * (3.0 - 2.0 * yf)
    xf = xf * xf * (3.0 - 2.0 * xf)

    y0 = yi % grid
    y1 = (yi + 1) % grid
    x0 = xi % grid
    x1 = (xi + 1) % grid

    v00 = base[np.ix_(y0, x0)]
    v10 = base[np.ix_(y0, x1)]
    v01 = base[np.ix_(y1, x0)]
    v11 = base[np.ix_(y1, x1)]

    top = v00 * (1.0 - xf[None, :]) + v10 * xf[None, :]
    bot = v01 * (1.0 - xf[None, :]) + v11 * xf[None, :]
    return top * (1.0 - yf[:, None]) + bot * yf[:, None]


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
        length = rng.uniform(size * 0.015, size * 0.055)
        bend = rng.uniform(-0.35, 0.35)
        xm = x0 + math.cos(angle) * length * 0.5 - math.sin(angle) * length * bend * 0.4
        ym = y0 + math.sin(angle) * length * 0.5 + math.cos(angle) * length * bend * 0.4
        x1 = x0 + math.cos(angle) * length
        y1 = y0 + math.sin(angle) * length
        val = int(rng.choice([92, 108, 148, 166]))
        width = int(rng.choice([1, 1, 1, 2]))
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                pts = [(x0 + ox, y0 + oy), (xm + ox, ym + oy), (x1 + ox, y1 + oy)]
                draw.line(pts, fill=val, width=width)
    img = img.filter(ImageFilter.GaussianBlur(radius=0.55))
    return (np.asarray(img, dtype=np.float32) - 128.0) / 128.0


def generate_cotton_paper():
    size = 512
    coarse = fbm_tileable(size, [(8, 0.45), (16, 0.30), (32, 0.15), (64, 0.10)], seed=11)
    fine = fbm_tileable(size, [(64, 0.5), (128, 0.35), (256, 0.15)], seed=23)
    fibers = add_paper_fibers(size, count=1400, seed=37)

    # Neutral bright cotton paper albedo (multiplied by tint in shader)
    # Slight warm fiber speckle so white paper feels rich & handmade
    base = 0.935 + (coarse - 0.5) * 0.085 + (fine - 0.5) * 0.045 + fibers * 0.045
    rng = np.random.default_rng(77)
    flecks = (rng.random((size, size)) > 0.992).astype(np.float32) * 0.06
    r = np.clip((base + 0.012 - flecks * 0.8) * 255, 0, 255)
    g = np.clip((base + 0.004 - flecks * 1.1) * 255, 0, 255)
    b = np.clip((base - 0.012 - flecks * 1.4) * 255, 0, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "paper_grain_albedo.png"))

    # Tactile normal map from cold-press tooth + fibers
    height = coarse * 0.35 + fine * 0.45 + fibers * 0.30
    normal = height_to_normal(height, strength=3.4)
    Image.fromarray(normal, "RGB").save(os.path.join(OUT_DIR, "paper_grain_normal.png"))
    print("Generated paper_grain_albedo.png & paper_grain_normal.png")


def generate_corrugated_cardboard():
    size = 512
    coarse = fbm_tileable(size, [(8, 0.4), (24, 0.35), (64, 0.25)], seed=51)
    fibers = add_paper_fibers(size, count=1800, seed=63)
    # Corrugation flute ribs along X
    x = np.linspace(0, 2.0 * math.pi * 24.0, size, endpoint=False, dtype=np.float32)
    flute = (np.sin(x)[None, :] * 0.5 + 0.5)
    flute_soft = np.power(flute, 1.35)

    # Warm kraft brown cardboard palette
    val = 0.92 + (coarse - 0.5) * 0.14 + (flute_soft - 0.5) * 0.09 + fibers * 0.06
    r = np.clip(val * 204, 0, 255)
    g = np.clip(val * 161, 0, 255)
    b = np.clip(val * 114, 0, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "cardboard_albedo.png"))

    height = flute_soft * 0.55 + coarse * 0.25 + fibers * 0.25
    normal = height_to_normal(height, strength=4.2)
    Image.fromarray(normal, "RGB").save(os.path.join(OUT_DIR, "cardboard_normal.png"))
    print("Generated cardboard_albedo.png & cardboard_normal.png")


def generate_craft_table():
    size = 512
    # Warm honey-walnut wood grain for surrounding craft desk
    y = np.linspace(0, 1.0, size, endpoint=False, dtype=np.float32)
    x = np.linspace(0, 1.0, size, endpoint=False, dtype=np.float32)
    warp = fbm_tileable(size, [(4, 0.5), (8, 0.3), (16, 0.2)], seed=91)
    rings = np.sin((y[:, None] * 14.0 + warp * 2.2) * 2.0 * math.pi) * 0.5 + 0.5
    fine = fbm_tileable(size, [(32, 0.6), (96, 0.4)], seed=95)
    grain = rings * 0.65 + fine * 0.35

    r = np.clip((92 + grain * 36), 0, 255)
    g = np.clip((62 + grain * 26), 0, 255)
    b = np.clip((41 + grain * 18), 0, 255)
    albedo = np.stack([r, g, b], axis=-1).astype(np.uint8)
    Image.fromarray(albedo, "RGB").save(os.path.join(OUT_DIR, "craft_table_albedo.png"))
    normal = height_to_normal(grain, strength=1.8)
    Image.fromarray(normal, "RGB").save(os.path.join(OUT_DIR, "craft_table_normal.png"))
    print("Generated craft_table_albedo.png & craft_table_normal.png")


def draw_paper_cut_shape(canvas: Image.Image, points, fill_rgb, border_rgb=(250, 245, 234), shadow_offset=(4, 5)):
    """Draws a tactile layered cardstock cut-out with soft cast drop-shadow and crisp white cut edge."""
    w, h = canvas.size
    # Soft drop shadow layer
    shadow_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow_layer)
    s_pts = [(px + shadow_offset[0], py + shadow_offset[1]) for px, py in points]
    sdraw.polygon(s_pts, fill=(45, 34, 24, 68))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=4.0))
    canvas.alpha_composite(shadow_layer)

    # Crisp white cardstock rim + colored top layer
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.polygon(points, fill=(*fill_rgb, 255))
    # Thick cut-paper rim outline
    for i in range(len(points)):
        p0 = points[i]
        p1 = points[(i + 1) % len(points)]
        draw.line([p0, p1], fill=(*border_rgb, 255), width=4)
    canvas.alpha_composite(layer)


def draw_dashed_line(draw: ImageDraw.ImageDraw, p0, p1, color, width=3, dash=14, gap=10):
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


def generate_arena_ground():
    """
    1024x1024 handcrafted layered cardstock arena floor!
    Maps cleanly onto the 42m x 28m playable diorama floor (UV 0..1 -> X: -21..21, Z: -14..14).
    """
    W, H = 1024, 1024
    # Base warm parchment cotton cardstock (rich mid-light tone so studio sunlight never clips it)
    canvas = Image.new("RGBA", (W, H), (221, 207, 181, 255))
    draw = ImageDraw.Draw(canvas)

    # Subtle cutting-mat craft grid lines
    grid_color = (196, 180, 152, 255)
    for gx in range(32, W, 32):
        draw.line([(gx, 0), (gx, H)], fill=grid_color, width=1)
    for gy in range(32, H, 32):
        draw.line([(0, gy), (W, gy)], fill=grid_color, width=1)

    # Subtle sage meadow die-cut cardstock terrain patches (symmetric left/right for fair 3v3!)
    def poly_ellipse(cx, cy, rx, ry, n=24, wobble=0.04, seed=1):
        rng = np.random.default_rng(seed)
        pts = []
        for i in range(n):
            a = 2.0 * math.pi * i / n
            r_mod = 1.0 + rng.uniform(-wobble, wobble)
            pts.append((cx + math.cos(a) * rx * r_mod, cy + math.sin(a) * ry * r_mod))
        return pts

    # Outer meadow border islands (top & bottom flanks)
    top_meadow = [
        (0, 0), (W, 0), (W, 250),
        (870, 270), (740, 220), (610, 255), (512, 235),
        (414, 255), (284, 220), (154, 270), (0, 250)
    ]
    bot_meadow = [(x, H - y) for (x, y) in top_meadow]
    draw_paper_cut_shape(canvas, top_meadow, (104, 156, 102))
    draw_paper_cut_shape(canvas, bot_meadow, (104, 156, 102))

    # Secondary lighter mint-meadow cardstock hill shapes
    for cx, cy, rx, ry, s in [
        (240, 140, 125, 65, 1),
        (784, 140, 125, 65, 1),
        (240, 884, 125, 65, 2),
        (784, 884, 125, 65, 2),
        (512, 115, 145, 58, 3),
        (512, 909, 145, 58, 3),
    ]:
        draw_paper_cut_shape(canvas, poly_ellipse(cx, cy, rx, ry, n=18, wobble=0.05, seed=s), (132, 178, 122))

    # Central warm kraft courtyard & lane paths (connects both bases through 3 tactical lanes!)
    center_courtyard = poly_ellipse(512, 512, 148, 225, n=16, wobble=0.02, seed=9)
    draw_paper_cut_shape(canvas, center_courtyard, (201, 176, 134))
    inner_ring = poly_ellipse(512, 512, 96, 145, n=16, wobble=0.0, seed=10)
    draw_paper_cut_shape(canvas, inner_ring, (218, 198, 162))

    # Coral (West/Left) Base Paper Territory Mat
    west_base = [
        (36, 290), (218, 290), (268, 380), (268, 644), (218, 734), (36, 734)
    ]
    draw_paper_cut_shape(canvas, west_base, (226, 142, 126))
    west_inner = poly_ellipse(146, 512, 76, 112, n=12, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, west_inner, (218, 72, 64))
    west_core = poly_ellipse(146, 512, 46, 68, n=12, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, west_core, (238, 225, 202))

    # Cobalt (East/Right) Base Paper Territory Mat
    east_base = [(W - x, y) for (x, y) in west_base]
    draw_paper_cut_shape(canvas, east_base, (124, 174, 218))
    east_inner = poly_ellipse(W - 146, 512, 76, 112, n=12, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, east_inner, (42, 106, 198))
    east_core = poly_ellipse(W - 146, 512, 46, 68, n=12, wobble=0.0, seed=12)
    draw_paper_cut_shape(canvas, east_core, (238, 225, 202))

    # Stitched paper thread markings (center line & lane guides)
    stitch = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(stitch)
    # Center stitched dividing line
    draw_dashed_line(sdraw, (512, 44), (512, H - 44), (178, 154, 122, 210), width=4, dash=18, gap=14)
    # Coral side accent dashes
    draw_dashed_line(sdraw, (286, 360), (286, 664), (222, 92, 82, 155), width=3, dash=12, gap=10)
    # Cobalt side accent dashes
    draw_dashed_line(sdraw, (W - 286, 360), (W - 286, 664), (54, 122, 214, 155), width=3, dash=12, gap=10)
    # Decorative stitched outer diorama frame
    margin = 24
    draw_dashed_line(sdraw, (margin, margin), (W - margin, margin), (156, 134, 106, 190), width=3, dash=16, gap=12)
    draw_dashed_line(sdraw, (margin, H - margin), (W - margin, H - margin), (156, 134, 106, 190), width=3, dash=16, gap=12)
    draw_dashed_line(sdraw, (margin, margin), (margin, H - margin), (156, 134, 106, 190), width=3, dash=16, gap=12)
    draw_dashed_line(sdraw, (W - margin, margin), (W - margin, H - margin), (156, 134, 106, 190), width=3, dash=16, gap=12)
    canvas.alpha_composite(stitch)

    # Blend subtle cotton paper grain over the whole arena map so it feels printed & cut from real cardstock!
    paper = np.asarray(Image.open(os.path.join(OUT_DIR, "paper_grain_albedo.png")).resize((W, H)), dtype=np.float32) / 255.0
    rgb = np.asarray(canvas.convert("RGB"), dtype=np.float32) / 255.0
    blended = np.clip(rgb * (0.35 + 0.69 * paper), 0.0, 1.0)
    Image.fromarray((blended * 255).astype(np.uint8), "RGB").save(os.path.join(OUT_DIR, "arena_ground_albedo.png"))
    print("Generated arena_ground_albedo.png")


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
    generate_arena_ground()
    generate_paint_splats()
    generate_contact_shadow()
    print("All procedural paper-craft textures generated successfully!")

#!/usr/bin/env python3
"""生成 Android 启动图标与启动图（多分宝破解）。

用法：python tools/generate-android-assets.py
依赖：Python 3.9+、Pillow、numpy；启动图中的中文使用 Windows 自带的微软雅黑字体。
图标源文件：tools/icon-source.jpg（正方形，蓝底金色「多」+ 上升箭头 + 柱状图）。
生成结果直接写入 android/app/src/main/res/ 与 public/brand-icon.png（应用内图标/favicon），
已随仓库提交，云端构建 APK 时无需运行本脚本。
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RES_DIR = ROOT / "android" / "app" / "src" / "main" / "res"
PUBLIC_DIR = ROOT / "public"
SOURCE = ROOT / "tools" / "icon-source.jpg"
WEB_ICON_SIZE = 256

# 源图中圆角矩形图标的圆角半径（按 1254px 画布测量：260 / 1254）
CORNER_RATIO = 260.0 / 1254.0
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS

# 自适应图标：108dp 画布中，前景按 72dp 铺满可见区域，其余用边缘延伸补满
ADAPTIVE_FOREGROUND_RATIO = 72.0 / 108.0

DENSITIES = [
    ("mipmap-mdpi", 48, 108),
    ("mipmap-hdpi", 72, 162),
    ("mipmap-xhdpi", 96, 216),
    ("mipmap-xxhdpi", 144, 324),
    ("mipmap-xxxhdpi", 192, 432),
]

# 启动图配色（与图标蓝色背景一致）
SPLASH_GRADIENT = ((6, 27, 102), (10, 68, 200), (18, 101, 235))


def load_source() -> Image.Image:
    raw = Image.open(SOURCE).convert("RGB")
    if raw.width != raw.height:
        raise SystemExit(f"图标源文件必须是正方形：{SOURCE} 当前为 {raw.width}x{raw.height}")
    size = raw.width
    radius = size * CORNER_RATIO

    # 源图四角是透明转 JPG 后的黑色。圆角边缘有一圈 JPEG 压缩/抗锯齿造成的暗边，
    # 因此从圆角内 14px 的干净区域向外径向延展蓝色，再做轻微模糊；
    # 圆角内圈（半径 +40px）的清晰主体保持原样，两者合成一块无黑角、无暗缝的蓝色方图。
    a = np.asarray(raw).astype(np.float32)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    filled = a.copy()
    inner_r = radius - 14.0
    corners = [
        (xx < radius) & (yy < radius),
        (xx > size - 1 - radius) & (yy < radius),
        (xx < radius) & (yy > size - 1 - radius),
        (xx > size - 1 - radius) & (yy > size - 1 - radius),
    ]
    centers = [
        (radius, radius),
        (size - 1 - radius, radius),
        (radius, size - 1 - radius),
        (size - 1 - radius, size - 1 - radius),
    ]
    for cond, (cx, cy) in zip(corners, centers):
        dx = xx - cx
        dy = yy - cy
        dist = np.sqrt(dx * dx + dy * dy)
        outside = cond & (dist > inner_r - 1.0)
        scale = (inner_r - 2.0) / np.maximum(dist, 1e-6)
        sx = np.clip(np.round(cx + dx * scale), 0, size - 1).astype(int)
        sy = np.clip(np.round(cy + dy * scale), 0, size - 1).astype(int)
        filled[outside] = a[sy[outside], sx[outside]]

    filled_img = Image.fromarray(np.clip(filled + 0.5, 0, 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(max(1.0, size * 0.008))
    )
    inside = rounded_mask(size, radius + 40.0)
    return Image.composite(raw, filled_img, inside)


def rounded_mask(size: int, radius: float) -> Image.Image:
    ss = 4
    m = Image.new("L", (size * ss, size * ss), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [0, 0, size * ss - 1, size * ss - 1], radius=max(0.0, radius * ss), fill=255
    )
    return m.resize((size, size), LANCZOS)


def premul_resize(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    """按预乘 alpha 缩放 RGBA，避免透明边缘出现黑边/白边。"""
    arr = np.asarray(img).astype(np.float32) / 255.0
    alpha = arr[:, :, 3:4]
    pm = Image.fromarray(
        np.clip(np.concatenate([arr[:, :, :3] * alpha, alpha], axis=2) * 255.0 + 0.5, 0, 255).astype(
            np.uint8
        )
    )
    res = np.asarray(pm.resize(size, LANCZOS)).astype(np.float32) / 255.0
    out_alpha = res[:, :, 3:4]
    rgb = np.where(out_alpha > 1e-4, res[:, :, :3] / np.maximum(out_alpha, 1e-4), 0.0)
    out = np.clip(np.concatenate([rgb, out_alpha], axis=2) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return Image.fromarray(out)


def edge_extend(arr: np.ndarray, size: int) -> np.ndarray:
    """把正方形 arr 居中放进 size×size，四周用最近的边缘像素延伸补满。"""
    h, w = arr.shape[:2]
    top = (size - h) // 2
    left = (size - w) // 2
    ys = np.clip(np.arange(size) - top, 0, h - 1)
    xs = np.clip(np.arange(size) - left, 0, w - 1)
    return arr[ys][:, xs]


def make_legacy_icon(src: Image.Image, size: int, round_icon: bool) -> Image.Image:
    """传统图标（ic_launcher.png / ic_launcher_round.png）。"""
    ss = 4
    canvas = size * ss
    pad = canvas * 0.02

    if round_icon:
        # 略微缩小源图，让四个角的内容都落在圆形内；圆周外侧用边缘蓝色延伸补满
        w = int(round(canvas * 0.94))
        scaled = src.resize((w, w), LANCZOS)
        rgb = Image.fromarray(edge_extend(np.asarray(scaled), canvas))
        mask = Image.new("L", (canvas, canvas), 0)
        ImageDraw.Draw(mask).ellipse(
            [pad, pad, canvas - 1 - pad, canvas - 1 - pad], fill=255
        )
    else:
        box = int(round(canvas - 2 * pad))
        off = (canvas - box) // 2
        rgb = Image.new("RGB", (canvas, canvas), (0, 0, 0))
        rgb.paste(src.resize((box, box), LANCZOS), (off, off))
        mask = Image.new("L", (canvas, canvas), 0)
        mask.paste(rounded_mask(box, box * CORNER_RATIO), (off, off))

    rgba = rgb.convert("RGBA")
    rgba.putalpha(mask)
    return premul_resize(rgba, (size, size))


def make_foreground_icon(src: Image.Image, size: int) -> Image.Image:
    """自适应图标前景：源图铺满中央 72dp 可见区，外圈用边缘蓝色延伸补满到 108dp。"""
    ss = 4
    canvas = size * ss
    w = int(round(canvas * ADAPTIVE_FOREGROUND_RATIO))
    scaled = src.resize((w, w), LANCZOS)
    arr = edge_extend(np.asarray(scaled), canvas)
    return Image.fromarray(arr).resize((size, size), LANCZOS)


def splash_badge(src: Image.Image) -> Image.Image:
    """高分辨率启动图徽标（后续按实际尺寸缩放）。"""
    return make_legacy_icon(src, 512, False)


def make_splash_image(w: int, h: int, badge_src: Image.Image) -> Image.Image:
    """启动图：蓝色渐变 + 居中图标徽标 + 标题与副标题。"""
    ss = 2
    W, H = w * ss, h * ss
    min_side = min(W, H)

    # 斜向蓝色渐变
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    xx = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]
    t = np.clip(0.40 * xx + 0.60 * yy, 0.0, 1.0)[:, :, None]
    c0, c1, c2 = (np.array(c, dtype=np.float32) for c in SPLASH_GRADIENT)
    col = np.where(t < 0.55, c0 + (c1 - c0) * (t / 0.55), c1 + (c2 - c1) * ((t - 0.55) / 0.45))
    img = Image.fromarray(np.clip(col + 0.5, 0, 255).astype(np.uint8)).convert("RGBA")

    # 柔和光斑
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse(
        [W * 0.62, -H * 0.22, W * 0.62 + min_side * 0.85, -H * 0.22 + min_side * 0.85],
        fill=(120, 190, 255, 26),
    )
    gd.ellipse(
        [-min_side * 0.28, H * 0.72, -min_side * 0.28 + min_side * 0.95, H * 0.72 + min_side * 0.95],
        fill=(90, 160, 255, 22),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(min_side * 0.045))
    img.alpha_composite(glow)

    cx = W / 2.0
    cy = H * 0.43
    side = min_side * 0.26

    # 徽标下方的柔和光晕 + 投影
    halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hs = side * 1.5
    ImageDraw.Draw(halo).ellipse(
        [cx - hs / 2, cy - hs / 2, cx + hs / 2, cy + hs / 2], fill=(70, 150, 255, 55)
    )
    halo = halo.filter(ImageFilter.GaussianBlur(min_side * 0.06))
    img.alpha_composite(halo)

    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    off_y = min_side * 0.022
    ImageDraw.Draw(shadow).rounded_rectangle(
        [
            cx - side / 2,
            cy - side / 2 + off_y,
            cx + side / 2,
            cy + side / 2 + off_y,
        ],
        radius=side * 0.24,
        fill=(1, 6, 36, 150),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(min_side * 0.03))
    img.alpha_composite(shadow)

    # 徽标（沿用图标自身的圆角与透明边）
    badge_px = max(8, int(round(side)))
    badge = premul_resize(badge_src, (badge_px, badge_px))
    img.alpha_composite(badge, (int(round(cx - side / 2.0)), int(round(cy - side / 2.0))))

    # 标题与副标题
    fonts_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
    title_font = ImageFont.truetype(str(fonts_dir / "msyhbd.ttc"), max(8, int(min_side * 0.068)))
    sub_font = ImageFont.truetype(str(fonts_dir / "msyh.ttc"), max(6, int(min_side * 0.032)))
    draw = ImageDraw.Draw(img)
    draw.text(
        (cx, cy + side / 2 + min_side * 0.115),
        "多分宝破解",
        font=title_font,
        fill=(255, 255, 255, 255),
        anchor="mm",
    )
    draw.text(
        (cx, cy + side / 2 + min_side * 0.185),
        "成绩 · 排名 · 趋势 · 分数分布",
        font=sub_font,
        fill=(222, 236, 255, 228),
        anchor="mm",
    )
    return img.resize((w, h), LANCZOS)


def save_png(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp.png")
    img.save(tmp, format="PNG", optimize=True)
    tmp.replace(path)


def main() -> int:
    src = load_source()

    for directory, icon_size, foreground_size in DENSITIES:
        target_dir = RES_DIR / directory
        save_png(make_legacy_icon(src, icon_size, False), target_dir / "ic_launcher.png")
        save_png(make_legacy_icon(src, icon_size, True), target_dir / "ic_launcher_round.png")
        save_png(make_foreground_icon(src, foreground_size), target_dir / "ic_launcher_foreground.png")
        print(f"icon {directory}: {icon_size}px / foreground {foreground_size}px")

    # 应用内图标（顶栏 Logo、启动引导页、favicon）
    save_png(make_legacy_icon(src, WEB_ICON_SIZE, False), PUBLIC_DIR / "brand-icon.png")
    print(f"web brand-icon.png: {WEB_ICON_SIZE}px")

    badge = splash_badge(src)
    splash_files = sorted(RES_DIR.rglob("splash.png"))
    for path in splash_files:
        with Image.open(path) as existing:
            w, h = existing.size
        save_png(make_splash_image(w, h, badge), path)
        print(f"splash {path.parent.name}: {w}x{h}")

    print("Android 图标与启动图已生成。")
    return 0


if __name__ == "__main__":
    sys.exit(main())

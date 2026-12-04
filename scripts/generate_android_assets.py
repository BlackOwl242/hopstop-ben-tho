"""
Generate Android Launcher Icons (Adaptive + Legacy + Round), Splash Screens,
and Google Play Store Graphics (512x512 Icon & 1024x500 Feature Graphic)
for Hopstop: Bunny Jam.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICON_SRC = ROOT / "public" / "icons" / "hopstop-play-icon-512.png"
LOGO_EN_SRC = ROOT / "public" / "assets" / "ui" / "hopstop-logo-en.png"
LOGO_SRC = LOGO_EN_SRC if LOGO_EN_SRC.exists() else ROOT / "public" / "assets" / "ui" / "hopstop-logo.png"
RES_DIR = ROOT / "android" / "app" / "src" / "main" / "res"
STORE_DIR = ROOT / "store-assets" / "google-play"

CREAM_BG = (255, 251, 245, 255)  # #FFFBF5

MIPMAP_SIZES = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}

SPLASH_SIZES = {
    "drawable": (480, 800),
    "drawable-port-mdpi": (320, 480),
    "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280),
    "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920),
    "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480),
    "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960),
    "drawable-land-xxxhdpi": (1920, 1280),
}


def make_round_icon(img: Image.Image, size: int) -> Image.Image:
    big = size * 4
    resized = img.resize((big, big), Image.Resampling.LANCZOS)
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, big - 1, big - 1), fill=255)
    out = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    out.paste(resized, (0, 0), mask)
    return out.resize((size, size), Image.Resampling.LANCZOS)


def make_adaptive_foreground(img: Image.Image, canvas_size: int) -> Image.Image:
    # Android Adaptive Icon safe zone is inner ~66% diameter
    inner = int(round(canvas_size * 0.66))
    icon_resized = img.resize((inner, inner), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    offset = (canvas_size - inner) // 2
    canvas.paste(icon_resized, (offset, offset), icon_resized)
    return canvas


def main() -> None:
    if not ICON_SRC.exists():
        raise FileNotFoundError(f"Missing icon source: {ICON_SRC}")

    icon = Image.open(ICON_SRC).convert("RGBA")
    logo = Image.open(LOGO_SRC).convert("RGBA") if LOGO_SRC.exists() else icon

    # 1. Android mipmap launcher icons
    for density, (legacy_px, fg_px) in MIPMAP_SIZES.items():
        target_dir = RES_DIR / f"mipmap-{density}"
        target_dir.mkdir(parents=True, exist_ok=True)

        icon.resize((legacy_px, legacy_px), Image.Resampling.LANCZOS).save(
            target_dir / "ic_launcher.png", "PNG"
        )
        make_round_icon(icon, legacy_px).save(
            target_dir / "ic_launcher_round.png", "PNG"
        )
        make_adaptive_foreground(icon, fg_px).save(
            target_dir / "ic_launcher_foreground.png", "PNG"
        )

    # Update adaptive icon background color to Hopstop warm cream
    bg_xml = RES_DIR / "values" / "ic_launcher_background.xml"
    bg_xml.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '    <color name="ic_launcher_background">#FFFBF5</color>\n'
        "</resources>\n",
        encoding="utf-8",
    )

    # 2. Android Splash screens
    for folder, (w, h) in SPLASH_SIZES.items():
        d = RES_DIR / folder
        if not d.exists():
            continue
        splash = Image.new("RGBA", (w, h), CREAM_BG)
        max_logo_w = int(min(w, h) * 0.62)
        ratio = min(max_logo_w / logo.width, (h * 0.36) / logo.height)
        lw, lh = max(1, int(logo.width * ratio)), max(1, int(logo.height * ratio))
        logo_resized = logo.resize((lw, lh), Image.Resampling.LANCZOS)
        splash.paste(logo_resized, ((w - lw) // 2, (h - lh) // 2), logo_resized)
        splash.convert("RGB").save(d / "splash.png", "PNG")

    # 3. Google Play Store Assets (512x512 icon & 1024x500 feature graphic)
    STORE_DIR.mkdir(parents=True, exist_ok=True)
    icon.resize((512, 512), Image.Resampling.LANCZOS).save(
        STORE_DIR / "app-icon-512x512.png", "PNG"
    )

    fg = Image.new("RGBA", (1024, 500), CREAM_BG)
    draw = ImageDraw.Draw(fg)
    # Soft pastel hill & warm decorative ribbons
    draw.ellipse((-120, 320, 620, 680), fill=(255, 241, 206, 255))
    draw.ellipse((420, 300, 1180, 700), fill=(232, 249, 238, 255))
    draw.ellipse((780, -90, 1120, 230), fill=(255, 232, 239, 255))

    # Place rounded framed bunny app icon card on the left with cozy cocoa outline & drop shadow
    card_size = 300
    card_x, card_y = 88, 100
    radius = 64

    # Soft drop shadow
    shadow = Image.new("RGBA", fg.size, (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(shadow)
    s_draw.rounded_rectangle(
        (card_x, card_y + 12, card_x + card_size, card_y + card_size + 12),
        radius=radius,
        fill=(92, 59, 40, 52),
    )
    fg = Image.alpha_composite(fg, shadow)

    # Rounded clipped icon
    big = card_size * 4
    icon_big = icon.resize((big, big), Image.Resampling.LANCZOS)
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, big - 1, big - 1), radius=radius * 4, fill=255
    )
    rounded_big = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    rounded_big.paste(icon_big, (0, 0), mask)
    rounded_icon = rounded_big.resize((card_size, card_size), Image.Resampling.LANCZOS)
    fg.paste(rounded_icon, (card_x, card_y), rounded_icon)

    # Crisp cozy cocoa border ring
    border_layer = Image.new("RGBA", fg.size, (0, 0, 0, 0))
    ImageDraw.Draw(border_layer).rounded_rectangle(
        (card_x, card_y, card_x + card_size, card_y + card_size),
        radius=radius,
        outline=(92, 59, 40, 255),
        width=8,
    )
    fg = Image.alpha_composite(fg, border_layer)

    # Place Hopstop title logo on the right
    ratio_fg = min(500 / logo.width, 320 / logo.height)
    rw, rh = int(logo.width * ratio_fg), int(logo.height * ratio_fg)
    logo_fg = logo.resize((rw, rh), Image.Resampling.LANCZOS)
    fg.paste(logo_fg, (450 + (500 - rw) // 2, (500 - rh) // 2), logo_fg)

    fg.convert("RGB").save(STORE_DIR / "feature-graphic-1024x500.png", "PNG")
    print("Generated Android mipmaps, splash screens, and Google Play store assets successfully!")


if __name__ == "__main__":
    main()

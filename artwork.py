"""Shared portrait crop, expressed as percentages of available pan and zoom."""

from io import BytesIO

from PIL import Image, ImageOps


def fit_art(art, crop, size):
    with Image.open(BytesIO(art), formats=("JPEG", "PNG", "WEBP")) as src:
        if src.width * src.height > 32000000:
            raise ValueError("Please use an image under 32 megapixels.")
        img = ImageOps.exif_transpose(src).convert("RGBA")
    x, y, zoom = crop
    ratio = size[0] / size[1]
    width = min(img.width, img.height * ratio) / zoom
    height = width / ratio
    l, t = (img.width - width) * x / 100, (img.height - height) * y / 100
    img = img.resize(
        size,
        Image.Resampling.LANCZOS,
        box=(l, t, min(l + width, img.width), min(t + height, img.height)),
    )
    out = Image.new("RGB", size, "#0b2436")
    out.paste(img, mask=img.getchannel("A"))
    return out

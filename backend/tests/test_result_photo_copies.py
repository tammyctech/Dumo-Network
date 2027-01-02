import unittest
from io import BytesIO

from PIL import Image, ImageDraw

from app.routes.public_result_reports import _same_picture, _thumbnail


def sheet(seed: int) -> Image.Image:
    image = Image.new("RGB", (900, 1200), "#d9d6cc")
    draw = ImageDraw.Draw(image)
    for row in range(14):
        top = 90 + row * 74
        draw.rectangle((60, top, 840, top + 4), fill="#222222")
        draw.rectangle((90, top + 18, 120 + (row * seed * 53) % 620, top + 50), fill="#1b2a55")
    return image


def saved(image: Image.Image, quality: int) -> bytes:
    output = BytesIO()
    image.save(output, "JPEG", quality=quality)
    return output.getvalue()


class PhotoCopyTests(unittest.TestCase):
    def test_same_picture_saved_again_is_a_copy(self):
        first = _thumbnail(saved(sheet(3), 85))
        for copy in (saved(sheet(3), 50), saved(sheet(3), 70), saved(sheet(3).resize((600, 800)), 60)):
            self.assertTrue(_same_picture(first, _thumbnail(copy)))

    def test_another_photograph_is_not_a_copy(self):
        first = _thumbnail(saved(sheet(3), 85))
        moved = sheet(3).rotate(2, translate=(25, 30), fillcolor="#6b5a48")
        self.assertFalse(_same_picture(first, _thumbnail(saved(moved, 85))))
        self.assertFalse(_same_picture(first, _thumbnail(saved(sheet(7), 85))))


if __name__ == "__main__":
    unittest.main()

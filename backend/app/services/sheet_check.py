"""A check without AI that a photo is a result sheet at all, by reading its printed words."""
import logging
import re
from io import BytesIO

import pytesseract
from PIL import Image

logger = logging.getLogger(__name__)
# Words printed on an EC8A form. "Presidential" is left out on purpose: campaign posters carry it.
SHEET_WORDS = re.compile(r"POLLING|ELECTORAL|\bINEC\b|EC\s?8\s?A|ACCREDITED|REJECTED|BALLOT|PRESIDING|VALID VOTES|"
                         r"STATEMENT OF RESULT|REGISTERED VOTERS")


def looks_like_sheet(content: bytes) -> bool | None:
    """False when none of the form's words can be read. None when the words cannot be read at all."""
    try:
        with Image.open(BytesIO(content)) as source:
            image = source.convert("L")
        image.thumbnail((2000, 2000))
        # Sheets are often photographed sideways.
        for turn in (0, 90, 270, 180):
            page = image.rotate(turn, expand=True) if turn else image
            if SHEET_WORDS.search(pytesseract.image_to_string(page, timeout=20).upper()):
                return True
        return False
    except Exception:
        logger.warning("Could not read the words on a result sheet", exc_info=True)
        return None

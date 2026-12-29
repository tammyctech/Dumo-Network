"""Conservative EC8A cell OCR; normalized regions based on a framed form."""
import re
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
from io import BytesIO

# Coordinates are approximate and must be tested against photographed forms.
PARTIES = ("A","AA","AAC","ADC","ADP","APC","APGA","APM","APP","BP","LP","NNPP","NRM","PDP","SDP","YPP","ZLP")
WORDS = {"ZERO":0,"NIL":0,"ONE":1,"TWO":2,"THREE":3,"FOUR":4,"FIVE":5,"SIX":6,"SEVEN":7,"EIGHT":8,"NINE":9,"TEN":10,"ELEVEN":11,"TWELVE":12,"TWENTY":20,"THIRTY":30,"FORTY":40,"FOURTY":40,"FIFTY":50,"SIXTY":60,"SEVENTY":70,"EIGHTY":80,"NINETY":90,"HUNDRED":100}
def word_number(raw):
    tokens = re.findall(r"[A-Z]+", raw.upper())
    if not tokens or any(t not in WORDS for t in tokens):
        return None
    if len(tokens) == 1:
        return WORDS[tokens[0]]
    if len(tokens) == 2 and WORDS[tokens[0]] in range(20,100,10) and 1 <= WORDS[tokens[1]] <= 9:
        return WORDS[tokens[0]] + WORDS[tokens[1]]
    return None

def scan_cells(content, timeout=90):
    import pytesseract
    from time import monotonic
    deadline = monotonic() + timeout
    def remaining():
        left = deadline - monotonic()
        if left < 2:
            raise RuntimeError("OCR time budget exhausted")
        return left
    def crop(im, bounds):
        w,h=im.size
        return im.crop(tuple(int(v) for v in (bounds[0]*w,bounds[1]*h,bounds[2]*w,bounds[3]*h)))
    def read(im, digits=False):
        im = ImageOps.autocontrast(ImageOps.grayscale(im), cutoff=2)
        im.thumbnail((850,450))
        if im.width < 500:
            im=im.resize((im.width*2,im.height*2))
        im=ImageEnhance.Contrast(im).enhance(1.6).filter(ImageFilter.UnsharpMask(radius=1,percent=140))
        cfg="--oem 1 --psm 7"
        if digits: cfg += " -c tessedit_char_whitelist=0123456789"
        return pytesseract.image_to_string(im,config=cfg,timeout=min(remaining(),6)).strip()
    with Image.open(BytesIO(content)) as source:
        page=ImageOps.exif_transpose(source).convert("RGB")
        page.thumbnail((2000,2600))
        # Remove outer margins; layout still requires a roughly front-facing sheet.
        page=crop(page,(.06,.04,.94,.88))
        results={}
        raw=[]
        # Approximate party rows on this EC8A layout.
        for idx, party in enumerate(PARTIES):
            y=.390+idx*.028
            label=crop(page,(.15,y,.34,y+.028))
            fig=crop(page,(.34,y,.49,y+.028))
            words=crop(page,(.45,y,.72,y+.028))
            try:
                name=read(label)
                number=read(fig,True)
                word=read(words)
            except RuntimeError:
                break
            raw.append(f"{party}: {name} | {number} | {word}")
            if name.upper().strip() != party:
                continue
            n=int(number) if number.isdigit() and len(number)<=4 else None
            wn=word_number(word)
            if n is not None and n==wn:
                results[party]=n
            elif n is not None and wn is None:
                results[party]=n
            elif n is None and wn is not None:
                results[party]=wn
            # Conflicting or blank readings remain absent for manual review.
        return {"accredited_voters":None,"valid_votes":None,"rejected_votes":None,
                "party_results":results,"raw_text":"\n".join(raw),"needs_review":True}

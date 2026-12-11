"""A minimal, dependency-free PDF writer for receipts and statements.

Text only (plus rules), in the PDF base-14 fonts with WinAnsi encoding, so nothing is embedded
and no third-party library is needed. Characters outside Windows-1252 print as "?": callers write
money as "NGN 1,234.56" rather than with the naira sign.
"""

import unicodedata
from dataclasses import dataclass, field

PAGE_WIDTH = 595  # A4 in points
PAGE_HEIGHT = 842

FONTS = {"regular": "F1", "bold": "F2", "mono": "F3"}
_BASE_FONTS = {"F1": "Helvetica", "F2": "Helvetica-Bold", "F3": "Courier"}

# Average glyph widths (per 1pt of font size) for right-aligning numbers; good enough for digits.
_WIDTH = {"F1": 0.556, "F2": 0.556, "F3": 0.6}


def _to_cp1252(text: str) -> bytes:
    """Windows-1252 bytes; letters outside it lose their accents (Ọ -> O) before falling to "?"."""
    out = bytearray()
    for char in text:
        try:
            out += char.encode("cp1252")
        except UnicodeEncodeError:
            base = "".join(
                c for c in unicodedata.normalize("NFKD", char) if not unicodedata.combining(c)
            )
            out += base.encode("cp1252", errors="replace") if base else b"?"
    return bytes(out)


def _escape(text: str) -> bytes:
    raw = _to_cp1252(text)
    return raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")


@dataclass
class _Page:
    ops: list[bytes] = field(default_factory=list)


class PdfDocument:
    """Pages of positioned text. Coordinates are points from the top-left corner."""

    def __init__(self, title: str) -> None:
        self.title = title
        self.pages: list[_Page] = []
        self.new_page()

    def new_page(self) -> None:
        self.pages.append(_Page())

    @property
    def _ops(self) -> list[bytes]:
        return self.pages[-1].ops

    def text(
        self,
        x: float,
        y: float,
        value: str,
        *,
        size: float = 10,
        font: str = "regular",
        align: str = "left",
        gray: float = 0.0,
    ) -> None:
        name = FONTS[font]
        if align == "right":
            x -= len(value) * _WIDTH[name] * size
        self._ops.append(
            b"BT %.3f g /%s %.1f Tf %.2f %.2f Td (%s) Tj ET"
            % (gray, name.encode(), size, x, PAGE_HEIGHT - y, _escape(value))
        )

    def rule(
        self, x1: float, y: float, x2: float, *, gray: float = 0.8, width: float = 0.5
    ) -> None:
        self._ops.append(
            b"%.3f G %.2f w %.2f %.2f m %.2f %.2f l S"
            % (gray, width, x1, PAGE_HEIGHT - y, x2, PAGE_HEIGHT - y)
        )

    def box(self, x: float, y: float, w: float, h: float, *, gray: float = 0.95) -> None:
        """A filled rectangle (y is its top edge)."""
        self._ops.append(b"%.3f g %.2f %.2f %.2f %.2f re f" % (gray, x, PAGE_HEIGHT - y - h, w, h))

    def render(self) -> bytes:
        objects: list[bytes] = []

        def add(body: bytes) -> int:
            objects.append(body)
            return len(objects)

        catalog = add(b"")  # filled in once the page tree's number is known
        pages_obj = add(b"")
        font_ids = {
            name: add(
                b"<< /Type /Font /Subtype /Type1 /BaseFont /%s /Encoding /WinAnsiEncoding >>"
                % base.encode()
            )
            for name, base in _BASE_FONTS.items()
        }
        fonts = b" ".join(b"/%s %d 0 R" % (name.encode(), ref) for name, ref in font_ids.items())
        page_ids = []
        for page in self.pages:
            stream = b"\n".join(page.ops)
            content = add(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream))
            page_ids.append(
                add(
                    b"<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %d %d] "
                    b"/Resources << /Font << %s >> >> /Contents %d 0 R >>"
                    % (pages_obj, PAGE_WIDTH, PAGE_HEIGHT, fonts, content)
                )
            )
        objects[catalog - 1] = b"<< /Type /Catalog /Pages %d 0 R >>" % pages_obj
        kids = b" ".join(b"%d 0 R" % ref for ref in page_ids)
        objects[pages_obj - 1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, len(page_ids))
        info = add(b"<< /Title (%s) /Producer (PaySplit) >>" % _escape(self.title))

        out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets = []
        for number, body in enumerate(objects, start=1):
            offsets.append(len(out))
            out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
        xref = len(out)
        out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
        for offset in offsets:
            out += b"%010d 00000 n \n" % offset
        out += b"trailer\n<< /Size %d /Root %d 0 R /Info %d 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (
            len(objects) + 1,
            catalog,
            info,
            xref,
        )
        return bytes(out)

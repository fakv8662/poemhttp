from pathlib import Path
from pydantic import BaseModel

class Part(BaseModel):
    tick: float
    img: str | Path
    text: str
    quote: str | None = None

class ClipPart(BaseModel):
    parts: tuple[Part, ...]

class PartBuilder():
    @staticmethod
    def new(
        tick: float,
        img: str | Path,
        text: str,
        quote: str | None = None,
    ) -> Part:
        return Part(tick=tick, img=img, text=text, quote=quote)

class ClipFactory():
    def __init__(self):
        self.parts: list[Part | None] = []

    def add(self, part: Part):
        self.parts.append(part)

    def get(self) -> ClipPart:
        return ClipPart(parts=tuple(self.parts))
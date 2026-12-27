from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy import String, JSON

import poemhttp.tick_model as tmodel

class Base(DeclarativeBase):
    __table_args__ = {'schema': 'public'}

class Poem(Base):
    __tablename__ = "poem"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(length=128))
    audio_file: Mapped[str]
    tick_json: Mapped[tmodel.ClipPart] = mapped_column(JSON())
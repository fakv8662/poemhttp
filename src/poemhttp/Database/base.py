from typing import Sequence

from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy import select, Row

from poemhttp.Database import db_init
from poemhttp.Database import models
from poemhttp import tick_model as tmodel

engine = create_async_engine(db_init.get_dburl(), pool_size=20, max_overflow=40)
session_factory = async_sessionmaker(engine)


async def InitDatabase():
    async with engine.connect() as conn:
        await conn.run_sync(models.Base.metadata.create_all, checkfirst=True)
        await conn.commit()  

async def GetLyrics(id: int) -> tmodel.ClipPart | None:
    async with session_factory() as session:
        stmt = (
            select(models.Poem.tick_json)
            .where(models.Poem.id == id)
        )

        cur = await session.execute(stmt)
        return cur.scalar()

async def GetAudio(id: int) -> str | None:
    async with session_factory() as session:
        stmt = (
            select(models.Poem.audio_file)
            .where(models.Poem.id == id)
        )

        cur = await session.execute(stmt)
        return cur.scalar()

async def GetPoems() -> Sequence[Row[int, str]]:
    async with session_factory() as session:
        stmt = (
            select(models.Poem.id, models.Poem.name)
        )

        cur = await session.execute(stmt)
        row = cur.all()

        return row
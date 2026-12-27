import mimetypes
import pathlib
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from fastapi.requests import Request

import poemhttp.Database.base as db
import poemhttp.utils as uti

@asynccontextmanager
async def lifespan(app: FastAPI):
    #pre
    await db.InitDatabase()

    yield
    #after
    await db.engine.dispose()


#dirs yopta
BASE_DIR = pathlib.Path(__file__).resolve().parents[2]
STATIC_DIR = BASE_DIR / "static"
AUDIO_DIR = STATIC_DIR / "audio"

#app templ
app = FastAPI(lifespan=lifespan, title="PoemHTTP", description="API для чтения и прослушивания стихотворений")
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))

#mount
app.mount("/assets", StaticFiles(directory=str(STATIC_DIR)), name="assets")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

#routes

#emptyyy route
@app.get("/favicon.ico")
def favic():
    return ""

#template routessssss
@app.get("/")
def mpage(req: Request):
    return templates.TemplateResponse(req, "index.html")

@app.get("/poem/{id}")
def poempage(id: int, req: Request):
    return templates.TemplateResponse(req, "poem.html", context={"poem_id": id})

# from js routes
@app.get("/read/{id}", description="polychit timekodi")
async def readpoem(id: int):
    clip_part_cls = await db.GetLyrics(id)
    if clip_part_cls is None:
        raise HTTPException(404, detail="Lyrics not found")

    return clip_part_cls

@app.get("/audio/{id}", description="polychit audio")
async def getaudio(id: int):
    audio_file = await db.GetAudio(id)

    if not audio_file:
        raise HTTPException(404, detail="Audio not found")

    stored_path = pathlib.Path(audio_file)
    candidates = []
    if stored_path.is_absolute():
        candidates.append(stored_path)
        for prefix in (pathlib.Path("/static"), pathlib.Path("/assets")):
            try:
                relative = stored_path.relative_to(prefix)
                candidates.append(STATIC_DIR / relative)
            except ValueError:
                pass
    else:
        candidates.extend([
            BASE_DIR / stored_path,
            AUDIO_DIR / stored_path,
            STATIC_DIR / stored_path,
        ])
    audio_path = next((candidate.resolve() for candidate in candidates if candidate.is_file()), None)

    if audio_path is None:
        raise HTTPException(404, detail="Audio file does not exist")

    media_type, _ = mimetypes.guess_type(str(audio_path))
    return FileResponse(
        audio_path,
        media_type=media_type or "application/octet-stream",
        filename=audio_path.name,
    )

@app.get("/poem", description="polychit stixi")
async def getpoems():
    poems_raw = await db.GetPoems()
    poems = uti.get_poems_dict(poems_raw)

    return JSONResponse(poems)
    

#tochka vxoda aka entry point
if __name__ == "__main__":
    uvicorn.run(app)
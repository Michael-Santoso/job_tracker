import logging
from pathlib import Path

from fastapi import FastAPI

logging.basicConfig(level=logging.DEBUG)
logging.getLogger("httpx").setLevel(logging.INFO)
logging.getLogger("httpcore").setLevel(logging.INFO)
logging.getLogger("sqlalchemy").setLevel(logging.WARNING)
logging.getLogger("watchfiles").setLevel(logging.WARNING)
logging.getLogger("uvicorn").setLevel(logging.INFO)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.config import settings
from app.routes import auth, jobs, agent, integrations, insights, research, chat, cycles, notifications
from app.routes import settings as settings_router

app = FastAPI(title="Job Tracker API", version="1.0.0")

# Serve captured screenshots as static files
_screenshots_dir = Path(__file__).parent / "screenshots"
_screenshots_dir.mkdir(exist_ok=True)
app.mount("/screenshots", StaticFiles(directory=str(_screenshots_dir)), name="screenshots")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "chrome-extension://"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(jobs.router, prefix="/api/jobs", tags=["jobs"])
app.include_router(agent.router, prefix="/api/agent", tags=["agent"])
app.include_router(integrations.router, prefix="/api/integrations", tags=["integrations"])
app.include_router(insights.router, prefix="/api/insights", tags=["insights"])
app.include_router(research.router, prefix="/api/research", tags=["research"])
app.include_router(chat.router, prefix="/api/agent/chat", tags=["chat"])
app.include_router(cycles.router, prefix="/api/cycles", tags=["cycles"])
app.include_router(notifications.router, prefix="/api/notifications", tags=["notifications"])
app.include_router(settings_router.router, prefix="/api/settings", tags=["settings"])


@app.get("/health")
def health():
    return {"status": "ok"}

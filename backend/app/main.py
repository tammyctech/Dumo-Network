import asyncio
import logging
import os

from fastapi import FastAPI, Depends
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy import func, inspect, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session


# =====================================================
# DATABASE
# =====================================================

from .database import SessionLocal
from .models import PollingUnit
from .routes import check_in
from .services import inec_news, irev_status
from .routes.messages import router as messages_router
from .routes.irev_timing import router as irev_timing_router
from .services import irev_timing
from .services import election_day
from .routes.link_push import router as link_push_router
from .routes.inec_admin import router as inec_admin_router
from .services.rate_limit import TokenBucketMiddleware
from .services.security_headers import SecurityHeadersMiddleware


# =====================================================
# EXISTING API ROUTES
# =====================================================

from .routes import (
    polling_units,
    auth,
    monitoring,
    results,
    election_admin,
    result_uploads,
    agent_assignments,
    admin_options,
    user_management,
    assignment_management,
    dashboard_statistics,
    result_details,
    public_results,
    operations,
    agent_applications,
    admin_email,
    organization_settings,
    data_quality,
    phone_validation,
    admin_mfa,
    admin_sms,
    site_analytics,
    termii_webhooks,
    irev_comparisons,
    irev_monitoring,
    public_result_reports,
    trending,
    community,
    notifications,
)


# =====================================================
# AGENT MANAGEMENT AND ACTIVATION
# =====================================================

from .routers import (
    admin_agents,
    agent_activation,
)


# =====================================================
# WARD MANAGEMENT ROUTER
# =====================================================

from .wards import routes as ward_routes


# =====================================================
# BULK IMPORT ROUTER
# =====================================================

from .imports import routes as import_routes
from .imports import agent_routes


# =====================================================
# 1. CREATE FASTAPI APPLICATION
# =====================================================

app = FastAPI(
    title="PollEye Election Monitoring System API",
    description="PollEye Election Monitoring System",
    version="1.0.0",
)

app.add_middleware(TokenBucketMiddleware)
app.add_middleware(SecurityHeadersMiddleware)


async def _email_campaign_scheduler() -> None:
    while True:
        try:
            await asyncio.to_thread(admin_email.process_due_email_campaigns)
        except Exception:
            # Individual failures are recorded by the campaign sender; the
            # scheduler must stay alive for the next due run.
            pass
        await asyncio.sleep(300)


@app.on_event("startup")
async def start_email_campaign_scheduler() -> None:
    app.state.email_campaign_task = asyncio.create_task(_email_campaign_scheduler())


@app.on_event("shutdown")
async def stop_email_campaign_scheduler() -> None:
    task = getattr(app.state, "email_campaign_task", None)
    if task:
        task.cancel()


async def _irev_monitor_scheduler() -> None:
    while True:
        try:
            if os.getenv("IREV_MONITOR_ENABLED", "false").strip().lower() == "true":
                await asyncio.to_thread(irev_monitoring.check_due_sources)
        except Exception:
            pass
        await asyncio.sleep(60)


@app.on_event("startup")
async def start_irev_monitor_scheduler() -> None:
    app.state.irev_monitor_task = asyncio.create_task(_irev_monitor_scheduler())


@app.on_event("shutdown")
async def stop_irev_monitor_scheduler() -> None:
    task = getattr(app.state, "irev_monitor_task", None)
    if task:
        task.cancel()


async def _irev_status_scheduler() -> None:
    await asyncio.sleep(irev_status.FIRST_CHECK_SECONDS)
    news_due = 0.0
    while True:
        try:
            if irev_status.enabled():
                await asyncio.to_thread(irev_status.monitor.check)
                # News changes rarely, so the full page is read only every 5 minutes.
                if asyncio.get_running_loop().time() >= news_due:
                    news_due = asyncio.get_running_loop().time() + 300
                    await asyncio.to_thread(inec_news.watcher.check)
        except Exception:
            logging.getLogger(__name__).warning("INEC status check failed", exc_info=True)
        await asyncio.sleep(irev_status.CHECK_SECONDS)


@app.on_event("startup")
async def start_irev_status_scheduler() -> None:
    app.state.irev_status_task = asyncio.create_task(_irev_status_scheduler())


@app.on_event("shutdown")
async def stop_irev_status_scheduler() -> None:
    task = getattr(app.state, "irev_status_task", None)
    if task:
        task.cancel()


async def _election_day_scheduler() -> None:
    while True:
        await asyncio.sleep(30)
        try:
            await asyncio.to_thread(election_day.send_if_due)
        except Exception:
            logging.getLogger(__name__).warning("Election day greeting failed", exc_info=True)


@app.on_event("startup")
async def start_election_day_scheduler() -> None:
    app.state.election_day_task = asyncio.create_task(_election_day_scheduler())


@app.on_event("shutdown")
async def stop_election_day_scheduler() -> None:
    task = getattr(app.state, "election_day_task", None)
    if task:
        task.cancel()


async def _irev_timing_scheduler() -> None:
    while True:
        await asyncio.sleep(30)
        try:
            await asyncio.to_thread(irev_timing.run_if_due)
        except Exception:
            logging.getLogger(__name__).warning("IReV timing check failed", exc_info=True)


@app.on_event("startup")
async def start_irev_timing_scheduler() -> None:
    app.state.irev_timing_task = asyncio.create_task(_irev_timing_scheduler())


@app.on_event("shutdown")
async def stop_irev_timing_scheduler() -> None:
    task = getattr(app.state, "irev_timing_task", None)
    if task:
        task.cancel()


@app.get("/api/public/inec-status")
def public_inec_status():
    return irev_status.monitor.summary()


# =====================================================
# 2. CONFIGURE CORS
# =====================================================

# Local development frontend URLs
allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "https://dumo-network.vercel.app",
]


# Production frontend URL
# Configure FRONTEND_URL in Render environment variables.

frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")

if frontend_url and frontend_url not in allowed_origins:
    allowed_origins.append(frontend_url)


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =====================================================
# 3. DATABASE TABLE MANAGEMENT
# =====================================================

# Database tables are managed through Alembic migrations.
# Do not automatically create tables here.


# =====================================================
# 4. DATABASE SESSION DEPENDENCY
# =====================================================

def get_db():
    db = SessionLocal()

    try:
        yield db

    finally:
        db.close()


# =====================================================
# 5. REGISTER EXISTING API ROUTES
# =====================================================

# Polling Unit Management
from .routes.nearby_polling_units import router as nearby_polling_units_router
app.include_router(inec_admin_router)
app.include_router(messages_router)
app.include_router(irev_timing_router)
app.include_router(link_push_router)
app.include_router(nearby_polling_units_router)
app.include_router(polling_units.router)

# Authentication
app.include_router(auth.router)

# Election Monitoring
app.include_router(monitoring.router)

# Election Results
app.include_router(results.router)

# Election Administration
app.include_router(election_admin.router)

# Result Uploads
app.include_router(result_uploads.router)

# Agent Assignments
app.include_router(agent_assignments.router)

# Administrator Options
app.include_router(admin_options.router)

# User Management
app.include_router(user_management.router)

# Assignment Management
app.include_router(assignment_management.router)
app.include_router(check_in.router)

# Dashboard Statistics
app.include_router(dashboard_statistics.router)

# Result Details
app.include_router(result_details.router)


# Privacy-safe, read-only election overview for the public landing page.
app.include_router(public_results.router)
app.include_router(community.router)
app.include_router(notifications.router)
app.include_router(operations.router)
app.include_router(agent_applications.router)
app.include_router(admin_email.router)
app.include_router(organization_settings.router)
app.include_router(data_quality.router)
app.include_router(phone_validation.router)
app.include_router(admin_mfa.router)
app.include_router(admin_sms.router)
app.include_router(site_analytics.router)
app.include_router(termii_webhooks.router)
app.include_router(irev_comparisons.router)
app.include_router(irev_monitoring.router)
app.include_router(public_result_reports.router)
app.include_router(trending.router)


# =====================================================
# 7. AGENT MANAGEMENT
# =====================================================

# Administrators create and manage agent invitations.
app.include_router(admin_agents.router)

# Agents activate their accounts using invitation tokens.
app.include_router(agent_activation.router)


# =====================================================
# 8. WARD MANAGEMENT
# =====================================================

app.include_router(ward_routes.router)


# =====================================================
# 9. BULK IMPORT MANAGEMENT
# =====================================================

# Import ward registers and polling-unit records.
# Access restrictions are enforced by the import router.

from .routes import app_config
app.include_router(app_config.router)
app.include_router(import_routes.router)
app.include_router(agent_routes.router)


# =====================================================
# 10. HOME ENDPOINT
# =====================================================

@app.get("/")
def home():
    return {
        "application": "PollEye Election Monitoring System",
        "message": "Welcome to the PollEye Election Monitoring System",
        "status": "running",
    }


@app.get("/health")
def health(db: Session = Depends(get_db)):
    """Report API, database, and required workflow-schema readiness."""
    try:
        db.execute(text("SELECT 1"))
        schema = inspect(db.get_bind())
        tables = set(schema.get_table_names())
        result_columns = {
            column["name"]
            for column in schema.get_columns("result_submissions")
        } if "result_submissions" in tables else set()
        user_columns = {
            column["name"]
            for column in schema.get_columns("users")
        } if "users" in tables else set()
        application_link_columns = {
            column["name"]
            for column in schema.get_columns("agent_application_links")
        } if "agent_application_links" in tables else set()
        missing = sorted(
            {
                "result_reviews",
                "result_flags",
                "incidents",
                "notification_campaigns",
                "notification_events",
                "notification_reads",
                "agent_imports",
                "agent_import_rows",
                "agent_application_links",
                "agent_applications",
                "public_result_reports",
                "trending_videos",
            }
            - tables
        )
        if "verification_status" not in result_columns:
            missing.append("result_submissions.verification_status")
        for column in {"must_change_password", "session_version"} - user_columns:
            missing.append(f"users.{column}")
        if "election_id" in application_link_columns:
            missing.append("agent_application_links.election_id (obsolete)")
        if missing:
            return JSONResponse(
                status_code=503,
                content={
                    "status": "migration_required",
                    "database": "connected",
                    "missing_schema": missing,
                },
            )
        return {"status": "ready", "database": "connected"}
    except SQLAlchemyError:
        return JSONResponse(
            status_code=503,
            content={"status": "database_unavailable", "database": "unavailable"},
        )


# =====================================================
# 11. DASHBOARD ENDPOINT
# =====================================================

@app.get("/api/dashboard")
def get_dashboard(
    db: Session = Depends(get_db),
):
    # Count polling units stored in PostgreSQL.
    total_polling_units = db.query(
        func.count(PollingUnit.id)
    ).scalar()

    return {
        "total_polling_units": total_polling_units or 0,

        # These statistics are not yet available.
        "reported_polling_units": None,
        "verified_results": None,
        "pending_verification": None,

        "data_type": "partial_live",
        "message": "Polling unit count retrieved from PostgreSQL",
    }

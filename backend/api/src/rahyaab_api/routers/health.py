"""Liveness endpoint for Docker, Kubernetes and the external uptime monitor.

No version banner (docs/api/openapi.yaml `health`): the version would help an attacker match known flaws.
"""

from fastapi import APIRouter, Request

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/features")
def features(request: Request) -> dict[str, bool]:
    """Which optional paths this server offers, so the app shows only what works (individual sign-up)."""
    return {"individual_signup": request.app.state.settings.individual_on}

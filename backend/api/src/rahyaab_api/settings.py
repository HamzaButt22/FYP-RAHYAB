"""Configuration from environment variables (twelve-factor). Secrets never have defaults."""

from functools import lru_cache
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Fail closed: if APP_ENV is missing, production rules apply (a strong JWT key is required, docs are off).
    app_env: str = Field(default="production", pattern="^(development|test|staging|production)$")
    debug: bool = False
    database_url: str = ""  # required; there is no built-in default with a password
    # Exact origins only (SECURITY.md §5.1): never "*", never reflected.
    cors_allowed_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:5173"]
    )
    access_token_minutes: int = Field(default=15, ge=5, le=60)
    # 90 days covers the summer vacation (about June to mid-August), so a student who comes back after
    # the break is still signed in. Every refresh starts a new 90 days (ADR-0011).
    refresh_token_days: int = Field(default=90, ge=1, le=365)
    # A phone that lost a refresh response may retry with the old token for this long (ADR-0011).
    refresh_reuse_grace_seconds: int = Field(default=120, ge=0, le=900)
    jwt_signing_key: str = ""  # required outside test (at least 32 characters); checked at start-up
    # Key for the class and claim code hashes (codes.py): HMAC-SHA256, so a leaked database cannot be
    # reversed by trying every code. Required outside test (at least 32 characters). Changing it makes
    # every issued code stop working, so rotate it only together with new codes (codes.py).
    code_pepper: str = ""
    data_key_wrapper_file: str = "/run/secrets/data_key_wrapper"
    # Where staff emails point (invite and reset links): the dashboard's own address, no trailing slash.
    dashboard_url: str = "http://localhost:5173"
    # Where family links point (RFC-0004): the address that serves /p/<token>, no trailing slash.
    parent_link_base: str = "http://localhost:8000"
    # Individual sign-up with a family link (FR-03 individual path, RFC-0004 as built 10 Dec 2026). Unset: on
    # in development and test, off elsewhere, until the ethics office approves the method.
    individual_signup: bool | None = None

    @property
    def individual_on(self) -> bool:
        if self.individual_signup is not None:
            return self.individual_signup
        return self.app_env in ("development", "test")

    @field_validator("cors_allowed_origins", mode="before")
    @classmethod
    def _split_origins(cls, v: object) -> object:
        # CORS_ALLOWED_ORIGINS="https://a.pk,https://b.pk" in the environment
        if isinstance(v, str):
            return [o.strip() for o in v.split(",") if o.strip()]
        return v

    def validate_for_runtime(self) -> None:
        if self.app_env != "test":
            if not self.database_url:
                raise ValueError("DATABASE_URL must be set")
            # Development signs real tokens too, so it needs a key (tools/dev.py setup creates one).
            if len(self.jwt_signing_key) < 32:
                raise ValueError("JWT_SIGNING_KEY must be set (at least 32 characters)")
            if len(self.code_pepper) < 32:
                raise ValueError("CODE_PEPPER must be set (at least 32 characters)")
        if self.app_env in ("staging", "production"):
            if self.debug:
                raise ValueError("DEBUG must be false in staging and production")
            if any(o == "*" or not o.startswith("https://") for o in self.cors_allowed_origins):
                raise ValueError("CORS_ALLOWED_ORIGINS must be exact https origins")
            if not self.dashboard_url.startswith("https://"):
                raise ValueError("DASHBOARD_URL must be an https address")
            if not self.parent_link_base.startswith("https://"):
                raise ValueError("PARENT_LINK_BASE must be an https address")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.validate_for_runtime()
    return settings

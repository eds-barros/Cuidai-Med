from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "CuidaíMed API"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    environment: str = "development"

    database_url: str = (
        "postgresql://cuidaimed:cuidaimed_dev_password@localhost:5432/cuidaimed?schema=public"
    )
    # Somente para preview local quando PostgreSQL/Docker não estiverem instalados
    dev_inmemory_db: bool = False

    jwt_secret_key: str = (
        "dev-jwt-secret-key-trocar-em-producao-com-32-caracteres"
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7

    # RN-02: Criptografia AES-256-GCM em repouso (32 bytes em base64 urlsafe)
    data_encryption_key: str = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="
    blind_index_key: str = "dev-blind-index-key-trocar-em-producao"

    # RN-52: Adaptador de assinatura ICP-Brasil em nuvem
    signature_provider: str = "mock_icp_brasil"

    # RN-46: Adaptador de lembretes
    reminder_provider: str = "mock_reminder"

    backend_cors_origins: str = "http://localhost:3007,http://127.0.0.1:3007"
    next_public_app_url: str = "http://localhost:3007"
    rate_limit_enabled: bool = True

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() in ("production", "prod")

    def validate_production_security(self) -> None:
        """Bloqueia subida em produção com segredos de desenvolvimento ou banco em memória."""
        if not self.is_production:
            return
        errors: list[str] = []
        if self.dev_inmemory_db:
            errors.append("DEV_INMEMORY_DB não pode estar ativo em produção.")
        if "trocar-em-producao" in self.jwt_secret_key or len(self.jwt_secret_key) < 32:
            errors.append("JWT_SECRET_KEY deve ser uma chave forte (>= 32 chars) em produção.")
        if self.data_encryption_key == "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=":
            errors.append("DATA_ENCRYPTION_KEY padrão de desenvolvimento não é permitida em produção.")
        if "trocar-em-producao" in self.blind_index_key or len(self.blind_index_key) < 24:
            errors.append("BLIND_INDEX_KEY deve ser uma chave forte em produção.")
        if errors:
            raise RuntimeError("Configuração insegura em produção: " + " | ".join(errors))

    @property
    def cors_origins_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.backend_cors_origins.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()

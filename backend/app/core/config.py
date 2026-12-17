from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    APP_NAME: str = "IntelliLearn AI"
    APP_ENV: str = "development"
    GOOGLE_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    EMBEDDING_MODEL: str = "gemini-embedding-001"
    DATABASE_URL: str = "sqlite:///./intellilearn.db"
    UPLOAD_DIR: str = "storage/uploads"
    MAX_UPLOAD_MB: int = 25
    CHUNK_SIZE: int = 900
    CHUNK_OVERLAP: int = 150
    CORS_ORIGINS: list[str] = ["http://localhost:5173"]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

settings = Settings()

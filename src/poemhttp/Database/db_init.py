DB_HOST = "192.168.0.7"
DB_PORT = 5432
DB_USER = "qwe"
DB_PASSWORD = "12345"
DB_NAME = "qwe"

def get_dburl() -> str:
    return f"postgresql+asyncpg://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
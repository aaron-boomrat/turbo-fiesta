"""============================================================================
db.py — Couche de persistance SQLite pour les créatures du bac à sable

Sections :
1. Configuration & connexion : chemin vers weird.db et fabrique de connexion
2. Initialisation du schéma   : création de la table creatures si absente
3. Requêtes CRUD créatures    : lecture ordonnée et insertion d'un machin
============================================================================"""

# ============================================================================
# 1. Configuration & connexion
# ============================================================================
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "weird.db"


def get_connection() -> sqlite3.Connection:
    """Ouvre une connexion SQLite configurée pour retourner des lignes type dict."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


# ============================================================================
# 2. Initialisation du schéma
# ============================================================================
def init_db() -> None:
    """Crée la table creatures si elle n'existe pas encore."""
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS creatures (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                body TEXT NOT NULL,
                color TEXT NOT NULL,
                accessory TEXT NOT NULL DEFAULT 'none',
                x REAL NOT NULL DEFAULT 0,
                z REAL NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


# ============================================================================
# 3. Requêtes CRUD créatures
# ============================================================================
def list_creatures() -> list[dict]:
    """Retourne toutes les créatures enregistrées, triées par date de création."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, name, body, color, accessory, x, z, created_at
            FROM creatures
            ORDER BY created_at ASC
            """
        ).fetchall()
    return [dict(row) for row in rows]


def insert_creature(creature: dict) -> dict:
    """Insère une nouvelle créature en base et renvoie son enregistrement."""
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO creatures (id, name, body, color, accessory, x, z, created_at)
            VALUES (:id, :name, :body, :color, :accessory, :x, :z, :created_at)
            """,
            creature,
        )
        conn.commit()
    return creature
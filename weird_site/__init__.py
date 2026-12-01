"""============================================================================
__init__.py — Blueprint Flask et routes HTTP/API de weird_site

Sections :
1. Imports & blueprint : configuration du blueprint /weird et initialisation DB
2. Route page HTML     : rendu de la vue isométrique principale
3. Routes API REST     : liste (GET) et création (POST) des créatures
============================================================================"""

# ============================================================================
# 1. Imports & blueprint
# ============================================================================
from datetime import datetime, timezone
import uuid
from flask import Blueprint, jsonify, render_template, request

from .db import init_db, insert_creature, list_creatures

weird_bp = Blueprint(
    "weird_site",
    __name__,
    template_folder="templates",
    static_folder="static",
    url_prefix="/weird",
)

# S'assure que la table SQLite existe au chargement du blueprint
init_db()


# ============================================================================
# 2. Route page HTML
# ============================================================================
@weird_bp.route("/")
def index():
    """Affiche la page principale du bac à sable isométrique."""
    return render_template("weird_site/index.html")


# ============================================================================
# 3. Routes API REST
# ============================================================================
@weird_bp.get("/api/creatures")
def api_list_creatures():
    """Retourne la liste des créatures enregistrées en base."""
    return jsonify({"creatures": list_creatures()})


@weird_bp.post("/api/creatures")
def api_create_creature():
    """Valide, enregistre et retourne une nouvelle créature (statut 201)."""
    payload = request.get_json(silent=True) or {}

    raw_name = str(payload.get("name") or "").strip()
    name = raw_name[:40] if raw_name else "Machin"

    body = payload.get("body") if payload.get("body") in {"capsule", "cube", "cone"} else "capsule"
    color = str(payload.get("color") or "#ff9ebb")
    accessory = (
        payload.get("accessory")
        if payload.get("accessory") in {"none", "hat", "antenna", "halo"}
        else "none"
    )

    x = float(payload.get("x", 0.0))
    z = float(payload.get("z", 0.0))

    creature = {
        "id": str(uuid.uuid4()),
        "name": name,
        "body": body,
        "color": color,
        "accessory": accessory,
        "x": x,
        "z": z,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    insert_creature(creature)
    return jsonify(creature), 201
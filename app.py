import os
import sqlite3
import hashlib
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import requests
import random
import json
from pathlib import Path
from flask import Flask, render_template, request, flash, redirect, url_for, jsonify

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "dev-secret-key")
WEBHOOK_URL = os.environ.get("DISCORD_WEBHOOK_URL", "")

# --- --- --- Database --- --- ---

DB_PATH = "letters.db"

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with get_db() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS letters (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                author TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                likes INTEGER DEFAULT 0,
                dislikes INTEGER DEFAULT 0
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS votes (
                letter_id INTEGER NOT NULL,
                voter_hash TEXT NOT NULL,
                PRIMARY KEY (letter_id, voter_hash)
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS drawings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                author TEXT NOT NULL,
                color TEXT NOT NULL,
                image_data TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        """)
        conn.execute("""
        CREATE TABLE IF NOT EXISTS fish(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            author TEXT NOT NULL,
            template_key TEXT NOT NULL,
            color TEXT NOT NULL,
            born_at TEXT NOT NULL,
            last_fed_at TEXT NOT NULL,
            is_killed INTEGER DEFAULT 0,
            died_at TEXT
        )
        """)

        cols = [r["name"] for r in conn.execute("PRAGMA table_info(fish)").fetchall()]
        if "is_killed" not in cols:
            conn.execute("ALTER TABLE fish ADD COLUMN is_killed INTEGER DEFAULT 0")
        if "died_at" not in cols:
            conn.execute("ALTER TABLE fish ADD COLUMN died_at TEXT")

        conn.execute("""
        CREATE TABLE IF NOT EXISTS fish_comments(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            fish_id INTEGER,
            parent_id INTEGER,
            author TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """)

init_db()

# --- --- --- INDEX Page (Discord DM) --- --- ---

@app.route("/", methods=["GET", "POST"])
def index():
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip()
        message = request.form.get("message", "").strip()

        if not name or not message:
            flash("Please fill in your name and message.", "danger")
            return redirect(url_for("index"))

        email_display = email if email else "no email"
        now = datetime.now(ZoneInfo("Europe/Paris")).strftime("%d/%m/%Y %H:%M:%S")

        # Log message
        with open("messages.log", "a", encoding="utf-8") as f:
            f.write(f"[{now}] {name} ({email_display})\n{message}\n\n")

        # Send on discord
        if WEBHOOK_URL:
            payload = {
                "content": (
                    f"New message from {name} (`{email_display}`)\n"
                    f"Sent at: `{now}`\n"
                    f"Message:\n>>> {message}"
                )
            }
            requests.post(WEBHOOK_URL, json=payload, timeout=5)

        flash(f"Message sent at {now}: \"{message}\"", "success")
        return redirect(url_for("index"))

    return render_template("index.html")

# --- --- --- PUBLIC WALL : LEAVE A LETTER --- --- ---

@app.route("/letters", methods=["GET", "POST"])
def letters():
    if request.method == "POST":
        author = request.form.get("author", "").strip() or "Anonymous"
        content = request.form.get("content", "").strip()

        if not content:
            flash("Your letter cannot be empty.", "danger")
            return redirect(url_for("letters"))

        now = datetime.now(ZoneInfo("Europe/Paris")).strftime("%Y-%m-%d %H:%M:%S")

        with get_db() as conn:
            conn.execute(
                "INSERT INTO letters (author, content, created_at) VALUES (?, ?, ?)",
                (author[:40], content[:1000], now)
            )

        if WEBHOOK_URL:
            requests.post(
                WEBHOOK_URL,
                json={"content": f"New public letter by {author} (`{now}`)\n>>> {content}"},
                timeout=5
            )

        flash("Your letter has been posted!", "success")
        return redirect(url_for("letters"))

    sort = request.args.get("sort", "date")
    order_clause = "(likes - dislikes) DESC, id DESC" if sort == "popular" else "id DESC"

    with get_db() as conn:
        all_letters = conn.execute(f"SELECT * FROM letters ORDER BY {order_clause}").fetchall()

    return render_template("letters.html", letters=all_letters, sort=sort)

# LIKES / DISLIKES

@app.route("/letters/<int:letter_id>/vote/<action>", methods=["POST"])
def vote_letter(letter_id, action):
    if action not in ("like", "dislike"):
        return redirect(url_for("letters"))

    # Gets the cloudflare IP to hash it -anonymous)
    ip = request.headers.get("CF-Connecting-IP", request.remote_addr or "unknown")
    voter_hash = hashlib.sha256(f"{ip}:{app.secret_key}".encode()).hexdigest()

    column = "likes" if action == "like" else "dislikes"
    with get_db() as conn:
        try:
            conn.execute("INSERT INTO votes (letter_id, voter_hash) VALUES (?, ?)", (letter_id, voter_hash))
            conn.execute(f"UPDATE letters SET {column} = {column} + 1 WHERE id = ?", (letter_id,))
        except sqlite3.IntegrityError:
            flash("You already voted on this letter.", "warning")

    sort = request.args.get("sort", "date")
    return redirect(url_for("letters", sort=sort))

# --- --- --- DRAWINGS --- --- ---

# color palette (readable)
DRAW_COLORS = [
    "#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4",
    "#42d4f4", "#f032e6", "#bfef45", "#fabed4", "#469990",
    "#dcbeff", "#9a6324", "#800000", "#000075", "#e6beff"
]

@app.route("/drawing")
def drawing():
    with get_db() as conn:
        drawings_list = conn.execute("SELECT * FROM drawings ORDER BY id ASC").fetchall()

    used_colors = {d["color"].lower() for d in drawings_list}
    available_colors = [c for c in DRAW_COLORS if c.lower() not in used_colors]

    if available_colors:
        user_color = random.choice(available_colors)
    else:
        while True:
            user_color = f"#{random.randint(0x111111, 0xEEEEEE):06x}"
            if user_color.lower() not in used_colors:
                break

    return render_template(
        "drawing.html",
        drawings=drawings_list,
        user_color=user_color,
        remaining_colors=len(available_colors),
        total_colors=len(DRAW_COLORS)
    )

@app.route("/drawing/save", methods=["POST"])
def save_drawing():
    data = request.get_json()
    if not data or not data.get("image_data", "").startswith("data:image/png;base64,"):
        return {"status": "error", "message": "Invalid drawing data"}, 400

    author = (data.get("author") or "").strip() or "Anonymous"
    color = (data.get("color") or "#000000").strip()
    image_data = data["image_data"]
    now = datetime.now(ZoneInfo("Europe/Paris")).strftime("%Y-%m-%d %H:%M:%S")

    with get_db() as conn:
        already_used = conn.execute("SELECT 1 FROM drawings WHERE LOWER(color) = LOWER(?)", (color,)).fetchone()
        if already_used:
            return {"status": "error", "message": "This color was just taken! Refresh the page to get a new one."}, 409

        conn.execute(
            "INSERT INTO drawings (author, color, image_data, created_at) VALUES (?, ?, ?, ?)",
            (author[:40], color[:20], image_data, now)
        )

    if WEBHOOK_URL:
        requests.post(
            WEBHOOK_URL,
            json={"content": f"**New collaborative drawing layer by {author}** (`{color}`) at `{now}`"},
            timeout=5
        )

    return {"status": "ok"}

# --- --- --- FISH BOWL --- --- ---

HUNGER_LIMIT = timedelta(hours=24)

TEMPLATES_PATH = Path(__file__).with_name("fish_templates.json")

with TEMPLATES_PATH.open("r", encoding="utf-8") as f:
    raw_templates = json.load(f)

FISH_TEMPLATES = {}
for key, item in raw_templates.items():
    art_text = "\n".join(item.get("lines", [])) if "lines" in item else item.get("art", "")
    FISH_TEMPLATES[key] = {
        "label": item["label"],
        "color": item["color"],
        "description": item.get("description", ""),
        "art": art_text,
    }

def format_duration(delta: timedelta) -> str:
    total_seconds = max(0, int(delta.total_seconds()))
    hours, remainder = divmod(total_seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    if hours > 0:
        return f"{hours}h {minutes}m"
    if minutes > 0:
        return f"{minutes}m {seconds}s"
    return f"{seconds}s"

@app.route("/fishbowl")
def fishbowl():
    tz = ZoneInfo("Europe/Paris")
    now_dt = datetime.now(tz)
    fish_list = []
    fish_names_by_id = {}

    with get_db() as conn:
        rows = conn.execute("SELECT * FROM fish ORDER BY id DESC").fetchall()
        comment_rows = conn.execute("SELECT * FROM fish_comments ORDER BY id ASC").fetchall()

        for row in rows:
            born_dt = datetime.fromisoformat(row["born_at"])
            fed_dt = datetime.fromisoformat(row["last_fed_at"])
            time_since_fed = now_dt - fed_dt
            is_killed = bool(row["is_killed"])
            is_starved = (not is_killed) and (time_since_fed >= HUNGER_LIMIT)
            is_dead = is_killed or is_starved
            time_until_starve = HUNGER_LIMIT - time_since_fed

            died_dt = datetime.fromisoformat(row["died_at"]) if row["died_at"] else None
            if is_dead and died_dt is None:
                if is_starved:
                    died_dt = fed_dt + HUNGER_LIMIT
                else:
                    died_dt = now_dt
                conn.execute(
                    "UPDATE fish SET died_at = ? WHERE id = ?",
                    (died_dt.isoformat(), row["id"]),
                )

            end_dt = died_dt if (is_dead and died_dt is not None) else now_dt
            age = max(timedelta(0), end_dt - born_dt)

            tpl = FISH_TEMPLATES.get(row["template_key"], FISH_TEMPLATES["fish_1"])
            fish_names_by_id[row["id"]] = row["name"]

            if is_killed:
                status_label = "Killed"
            elif is_starved:
                status_label = "Dead of hunger"
            else:
                status_label = format_duration(time_until_starve)

            fish_list.append({
                "id": row["id"],
                "name": row["name"],
                "author": row["author"],
                "template_key": row["template_key"],
                "art": tpl["art"],
                "color": row["color"] or tpl["color"],
                "is_killed": is_killed,
                "is_starved": is_starved,
                "is_dead": is_dead,
                "age_label": format_duration(age),
                "age_seconds": max(0, int(age.total_seconds())),
                "hunger_label": status_label,
                "seconds_left": max(0, int(time_until_starve.total_seconds())),
            })

    # Coms section
    top_comments = []
    replies_by_parent = {}
    for c in comment_rows:
        item = {
            "id": c["id"],
            "fish_id": c["fish_id"],
            "fish_name": fish_names_by_id.get(c["fish_id"]) if c["fish_id"] else None,
            "parent_id": c["parent_id"],
            "author": c["author"],
            "content": c["content"],
            "created_at": c["created_at"],
            "replies": [],
        }
        if c["parent_id"] is None:
            top_comments.append(item)
        else:
            replies_by_parent.setdefault(c["parent_id"], []).append(item)

    for parent in top_comments:
        parent["replies"] = replies_by_parent.get(parent["id"], [])

    top_comments.reverse()

    return render_template(
        "fishbowl.html",
        fish_list=fish_list,
        templates=FISH_TEMPLATES,
        comments=top_comments,
    )


@app.route("/fishbowl/create", methods=["POST"])
def create_fish():
    name = request.form.get("name", "").strip()
    author = request.form.get("author", "").strip()
    template_key = request.form.get("template_key", "fish_1").strip()

    if not author:
        flash("What's your name ?", "danger")
        return redirect(url_for("fishbowl"))

    if not name:
        flash("Name your fish !", "danger")
        return redirect(url_for("fishbowl"))

    if template_key not in FISH_TEMPLATES:
        template_key = "fish_1"

    color = FISH_TEMPLATES[template_key]["color"]
    now_iso = datetime.now(ZoneInfo("Europe/Paris")).isoformat()

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO fish (name, author, template_key, color, born_at, last_fed_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (name[:30], author[:40], template_key, color, now_iso, now_iso),
        )

    flash(f"Fish '{name[:30]}' has joined the fishbowl !", "success")
    return redirect(url_for("fishbowl"))


@app.route("/fishbowl/<int:fish_id>/feed", methods=["POST"])
def feed_fish(fish_id):
    wants_json = request.headers.get("X-Requested-With") == "XMLHttpRequest" or "application/json" in request.headers.get("Accept", "")
    now_dt = datetime.now(ZoneInfo("Europe/Paris"))

    with get_db() as conn:
        row = conn.execute("SELECT id, name, last_fed_at, is_killed FROM fish WHERE id = ?", (fish_id,)).fetchone()
        if not row:
            if wants_json:
                return jsonify({"status": "error", "message": "Fish not found."}), 404
            flash("Fish not found.", "danger")
            return redirect(url_for("fishbowl"))

        fed_dt = datetime.fromisoformat(row["last_fed_at"])
        if row["is_killed"] or (now_dt - fed_dt >= HUNGER_LIMIT):
            if wants_json:
                return jsonify({"status": "error", "message": f"{row['name']} is no longer alive."}), 400
            flash(f"Too late, {row['name']} is no longer with us...", "warning")
            return redirect(url_for("fishbowl"))

        conn.execute(
            "UPDATE fish SET last_fed_at = ? WHERE id = ?",
            (now_dt.isoformat(), fish_id),
        )

    if wants_json:
        return jsonify({"status": "ok", "fish_id": fish_id, "seconds_left": int(HUNGER_LIMIT.total_seconds())})

    flash(f"You've fed {row['name']} !", "success")
    return redirect(url_for("fishbowl"))


@app.route("/fishbowl/kill-all", methods=["POST"])
def kill_all_fish():
    wants_json = request.headers.get("X-Requested-With") == "XMLHttpRequest" or "application/json" in request.headers.get("Accept", "")
    now_iso = datetime.now(ZoneInfo("Europe/Paris")).isoformat()

    with get_db() as conn:
        conn.execute(
            "UPDATE fish SET is_killed = 1, died_at = COALESCE(died_at, ?) WHERE is_killed = 0",
            (now_iso,),
        )

    if wants_json:
        return jsonify({"status": "ok"})

    flash("Surprise! All fish in the tank have been killed.", "warning")
    return redirect(url_for("fishbowl"))


@app.route("/fishbowl/comments", methods=["POST"])
def add_fish_comment():
    author = request.form.get("author", "").strip()
    content = request.form.get("content", "").strip()
    fish_id_raw = request.form.get("fish_id", "").strip()
    parent_id_raw = request.form.get("parent_id", "").strip()

    if not author:
        flash("What's your name ?", "danger")
        return redirect(url_for("fishbowl"))

    if not content:
        flash("Your comment cannot be empty.", "danger")
        return redirect(url_for("fishbowl"))

    fish_id = int(fish_id_raw) if fish_id_raw.isdigit() else None
    parent_id = int(parent_id_raw) if parent_id_raw.isdigit() else None
    now_str = datetime.now(ZoneInfo("Europe/Paris")).strftime("%d/%m/%Y %H:%M")

    with get_db() as conn:
        if fish_id is not None:
            exists = conn.execute("SELECT 1 FROM fish WHERE id = ?", (fish_id,)).fetchone()
            if not exists:
                fish_id = None

        if parent_id is not None:
            parent_row = conn.execute("SELECT id, fish_id FROM fish_comments WHERE id = ?", (parent_id,)).fetchone()
            if not parent_row:
                parent_id = None
            elif fish_id is None:
                fish_id = parent_row["fish_id"]

        conn.execute(
            """
            INSERT INTO fish_comments (fish_id, parent_id, author, content, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (fish_id, parent_id, author[:40], content[:600], now_str),
        )

    flash("Comment posted!", "success")
    return redirect(url_for("fishbowl"))

from weird_site import weird_bp

app.register_blueprint(weird_bp)

   
# --- --- --- --- --- ---

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
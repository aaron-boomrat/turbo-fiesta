import os
import sqlite3
import hashlib
from datetime import datetime
from zoneinfo import ZoneInfo
import requests
import random
from flask import Flask, render_template, request, flash, redirect, url_for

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


# --- --- --- --- --- ---

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
from flask import Blueprint, render_template

weird_bp = Blueprint(
    "weird_site",
    __name__,
    template_folder="templates",
    static_folder="static",
    url_prefix="/weird",
)


@weird_bp.route("/")
def index():
    return render_template("weird_site/index.html")
import os, sqlite3, json
from datetime import datetime, timedelta
from functools import wraps
from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify, send_from_directory
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "replace-this-with-a-long-random-secret")
DB = os.environ.get("DATABASE_PATH", "barnameyar.db")

def connect():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    return c

def init_db():
    with connect() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(
          id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS tasks(
          id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL,
          due_at TEXT, done INTEGER DEFAULT 0, notified INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS subscriptions(
          id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL,
          endpoint TEXT UNIQUE NOT NULL, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS feature_data(
          user_id INTEGER PRIMARY KEY, data TEXT NOT NULL DEFAULT '{}');
        """)
init_db()

def signed_in(fn):
    @wraps(fn)
    def inner(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login"))
        return fn(*args, **kwargs)
    return inner

@app.route("/")
@signed_in
def home():
    with connect() as c:
        tasks = c.execute("SELECT * FROM tasks WHERE user_id=? ORDER BY done, due_at",
                          (session["user_id"],)).fetchall()
    return render_template("home.html", tasks=tasks, username=session["username"],
                           vapid_public=os.environ.get("VAPID_PUBLIC_KEY", ""))

@app.route("/more")
@signed_in
def more():
    return render_template("more.html", username=session["username"])

@app.route("/api/features", methods=["GET", "POST"])
@signed_in
def feature_data():
    uid = session["user_id"]
    if request.method == "GET":
        with connect() as c:
            row = c.execute("SELECT data FROM feature_data WHERE user_id=?", (uid,)).fetchone()
        return jsonify(json.loads(row["data"]) if row else {})
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(ok=False, error="invalid data"), 400
    with connect() as c:
        c.execute("""INSERT INTO feature_data(user_id,data) VALUES(?,?)
                     ON CONFLICT(user_id) DO UPDATE SET data=excluded.data""",
                  (uid, json.dumps(data, ensure_ascii=False)))
    return jsonify(ok=True)

@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        username, password = request.form.get("username", "").strip(), request.form.get("password", "")
        if len(username) < 3 or len(password) < 8:
            flash("نام کاربری حداقل ۳ و رمز عبور حداقل ۸ نویسه باشد.")
        else:
            try:
                with connect() as c:
                    c.execute("INSERT INTO users(username,password_hash) VALUES(?,?)",
                              (username, generate_password_hash(password)))
                flash("حساب ساخته شد؛ حالا وارد شو.")
                return redirect(url_for("login"))
            except sqlite3.IntegrityError:
                flash("این نام کاربری قبلاً استفاده شده است.")
    return render_template("auth.html", mode="ثبت‌نام")

@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        with connect() as c:
            u = c.execute("SELECT * FROM users WHERE username=?",
                          (request.form.get("username", "").strip(),)).fetchone()
        if u and check_password_hash(u["password_hash"], request.form.get("password", "")):
            session.clear()
            session["user_id"], session["username"] = u["id"], u["username"]
            return redirect(url_for("home"))
        flash("نام کاربری یا رمز عبور درست نیست.")
    return render_template("auth.html", mode="ورود")

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))

@app.route("/tasks", methods=["POST"])
@signed_in
def add_task():
    title = request.form.get("title", "").strip()
    due = request.form.get("due_at", "").strip() or None
    if title:
        with connect() as c:
            c.execute("INSERT INTO tasks(user_id,title,due_at) VALUES(?,?,?)",
                      (session["user_id"], title, due))
    return redirect(url_for("home"))

@app.route("/tasks/<int:task_id>/toggle", methods=["POST"])
@signed_in
def toggle_task(task_id):
    with connect() as c:
        c.execute("UPDATE tasks SET done=1-done, notified=0 WHERE id=? AND user_id=?",
                  (task_id, session["user_id"]))
    return redirect(url_for("home"))

@app.route("/tasks/<int:task_id>/delete", methods=["POST"])
@signed_in
def delete_task(task_id):
    with connect() as c:
        c.execute("DELETE FROM tasks WHERE id=? AND user_id=?", (task_id, session["user_id"]))
    return redirect(url_for("home"))

@app.route("/api/push/subscribe", methods=["POST"])
@signed_in
def subscribe():
    data = request.get_json(force=True)
    endpoint = data.get("endpoint")
    if not endpoint:
        return jsonify(ok=False), 400
    with connect() as c:
        c.execute("INSERT OR REPLACE INTO subscriptions(user_id,endpoint,data) VALUES(?,?,?)",
                  (session["user_id"], endpoint, json.dumps(data)))
    return jsonify(ok=True)

@app.route("/sw.js")
def service_worker():
    return send_from_directory("static", "sw.js", mimetype="application/javascript")

def send_due_pushes():
    try:
        from pywebpush import webpush
    except ImportError:
        return
    private = os.environ.get("VAPID_PRIVATE_KEY")
    if not private:
        return
    now = datetime.utcnow()
    with connect() as c:
        due = c.execute("SELECT * FROM tasks WHERE done=0 AND notified=0 AND due_at IS NOT NULL").fetchall()
        for task in due:
            try:
                when = datetime.fromisoformat(task["due_at"])
                if not (when <= now <= when + timedelta(hours=24)):
                    continue
            except ValueError:
                continue
            subs = c.execute("SELECT data FROM subscriptions WHERE user_id=?", (task["user_id"],)).fetchall()
            for sub in subs:
                try:
                    webpush(subscription_info=json.loads(sub["data"]),
                            data=json.dumps({"title":"یادآوری برنامه‌یار 🌈","body":task["title"]}),
                            vapid_private_key=private,
                            vapid_claims={"sub":os.environ.get("VAPID_CLAIM_SUB","mailto:admin@example.com")})
                except Exception:
                    pass
            c.execute("UPDATE tasks SET notified=1 WHERE id=?", (task["id"],))

if os.environ.get("ENABLE_PUSH_SCHEDULER") == "1":
    from apscheduler.schedulers.background import BackgroundScheduler
    scheduler = BackgroundScheduler(daemon=True)
    scheduler.add_job(send_due_pushes, "interval", seconds=60, max_instances=1)
    scheduler.start()

if __name__ == "__main__":
    app.run(debug=True)

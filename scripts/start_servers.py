"""Start the local API and storefront quietly and only once."""

import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

os.environ["DISABLE_SQLALCHEMY_CEXT"] = "1"

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API_DIR = os.path.join(BASE_DIR, "apps", "api")
WEB_DIR = os.path.join(BASE_DIR, "apps", "web")
NEXT_CACHE_DIR = os.path.join(WEB_DIR, ".next")

venv_python = os.path.join(BASE_DIR, ".venv", "Scripts", "python.exe")
if not os.path.exists(venv_python):
    venv_python = os.path.join(BASE_DIR, ".venv", "bin", "python")
python_bin = venv_python if os.path.exists(venv_python) else sys.executable


def port_is_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.25)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def frontend_ready(timeout: int = 30) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen("http://127.0.0.1:3000/", timeout=2) as response:
                if response.status == 200:
                    return True
        except Exception:
            time.sleep(0.5)
    return False


hidden_process = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
quiet = {
    "stdout": subprocess.DEVNULL,
    "stderr": subprocess.DEVNULL,
    "creationflags": hidden_process,
}

# Only clean generated Next cache when this launcher owns port 3000.
if not port_is_open(3000) and os.path.isdir(NEXT_CACHE_DIR):
    try:
        shutil.rmtree(NEXT_CACHE_DIR)
    except OSError:
        pass

api_proc = None
web_proc = None

if not port_is_open(8000):
    api_proc = subprocess.Popen(
        [python_bin, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000"],
        cwd=API_DIR,
        **quiet,
    )

if not port_is_open(3000):
    web_proc = subprocess.Popen("npm run dev", shell=True, cwd=WEB_DIR, **quiet)

if frontend_ready():
    webbrowser.open("http://localhost:3000")

try:
    while True:
        time.sleep(1)
except KeyboardInterrupt:
    if api_proc:
        api_proc.terminate()
    if web_proc:
        if sys.platform == "win32":
            subprocess.run(f"taskkill /F /T /PID {web_proc.pid}", shell=True, capture_output=True)
        else:
            web_proc.terminate()

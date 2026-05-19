import threading
import time
import os
import sys
import webview
from web.app import create_app
from version import VERSION
from updater import check_for_updates_async

app = create_app()

# Resource paths — works both in dev (script) and after PyInstaller bundling
if getattr(sys, 'frozen', False):
    BASE_DIR = sys._MEIPASS  # PyInstaller unpacks bundled files here at runtime
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ICON_PATH = os.path.join(BASE_DIR, 'logo.ico')


def start_flask():
    app.run(host='127.0.0.1', port=5173, use_reloader=False, debug=False)


if __name__ == '__main__':
    t = threading.Thread(target=start_flask, daemon=True)
    t.start()
    time.sleep(1)
    # Check for updates in background — no-op in dev, downloads & restarts in built exe
    check_for_updates_async(VERSION)
    webview.create_window(
        f'Cyber Gaming  v{VERSION}',
        'http://127.0.0.1:5173',
        width=1400,
        height=900,
        min_size=(1024, 700),
    )
    webview.start(icon=ICON_PATH)

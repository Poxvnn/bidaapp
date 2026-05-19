"""Self-update via GitHub Releases.

Flow:
1. Hit GitHub API /releases/latest, compare `tag_name` (e.g. "v1.0.1") with VERSION.
2. If newer: download the `BidaManager.exe` asset to a temp file beside the
   running exe.
3. Spawn an updater .bat that waits for the running PID to exit, replaces the
   exe, and relaunches.
4. Current process exits — the .bat takes over.

Only runs when frozen by PyInstaller (i.e. as an installed exe). In dev mode
the entire module is a no-op.
"""
import json
import os
import sys
import threading
import urllib.request
import urllib.error

REPO_OWNER = "Poxvnn"
REPO_NAME  = "bidaapp"
ASSET_NAME = "BidaManager.exe"

API_URL = f"https://api.github.com/repos/{REPO_OWNER}/{REPO_NAME}/releases/latest"
CHECK_TIMEOUT = 8   # seconds


def _parse_version(v):
    """'v1.2.3' or '1.2.3' → (1, 2, 3). Returns (0,0,0) on garbage."""
    v = str(v or '').lstrip('vV').strip()
    parts = []
    for p in v.split('.'):
        try:
            parts.append(int(''.join(c for c in p if c.isdigit())))
        except ValueError:
            parts.append(0)
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])


def _is_newer(remote, current):
    return _parse_version(remote) > _parse_version(current)


def _fetch_latest_release():
    req = urllib.request.Request(API_URL, headers={
        'User-Agent': f'BidaManager-Updater/1',
        'Accept': 'application/vnd.github+json',
    })
    with urllib.request.urlopen(req, timeout=CHECK_TIMEOUT) as r:
        return json.loads(r.read().decode('utf-8'))


def _download_asset(url, dest_path):
    """Stream download to dest_path. Returns True on success."""
    req = urllib.request.Request(url, headers={
        'User-Agent': 'BidaManager-Updater/1',
        'Accept': 'application/octet-stream',
    })
    with urllib.request.urlopen(req, timeout=120) as r, open(dest_path, 'wb') as f:
        while True:
            chunk = r.read(64 * 1024)
            if not chunk:
                break
            f.write(chunk)
    return os.path.getsize(dest_path) > 0


def _spawn_replace_script(current_exe, new_exe):
    """Write a .bat that waits for current exe to exit, replaces, relaunches."""
    pid = os.getpid()
    bat_path = os.path.join(os.path.dirname(current_exe), '_bida_update.bat')
    bat = f"""@echo off
rem Wait up to 30s for the current BidaManager process (PID {pid}) to exit
set /a tries=0
:waitloop
tasklist /FI "PID eq {pid}" 2>NUL | find "{pid}" >NUL
if errorlevel 1 goto :replace
set /a tries+=1
if %tries% GEQ 30 goto :replace
timeout /t 1 /nobreak >NUL
goto :waitloop

:replace
rem Best-effort delete + rename
del /F /Q "{current_exe}" >NUL 2>&1
move /Y "{new_exe}" "{current_exe}" >NUL
if errorlevel 1 (
  rem Move failed (file still locked?). Try once more after a beat.
  timeout /t 2 /nobreak >NUL
  del /F /Q "{current_exe}" >NUL 2>&1
  move /Y "{new_exe}" "{current_exe}" >NUL
)
rem Launch updated exe and exit script (self-delete via start)
start "" "{current_exe}"
(goto) 2>nul & del "%~f0"
"""
    with open(bat_path, 'w', encoding='ascii', errors='replace') as f:
        f.write(bat)
    return bat_path


def _run_check(current_version, on_progress=None):
    """Returns True if an update has been kicked off (caller should exit)."""
    try:
        release = _fetch_latest_release()
    except Exception:
        return False

    tag = release.get('tag_name')
    if not tag or not _is_newer(tag, current_version):
        return False

    # Find BidaManager.exe asset
    asset = next(
        (a for a in release.get('assets', []) if a.get('name') == ASSET_NAME),
        None,
    )
    if not asset:
        return False
    url = asset.get('browser_download_url')
    if not url:
        return False

    current_exe = sys.executable  # path of running BidaManager.exe
    target_dir  = os.path.dirname(current_exe)
    new_exe     = os.path.join(target_dir, ASSET_NAME + '.new')

    if on_progress:
        try: on_progress(f'Đang tải bản {tag}...')
        except Exception: pass

    try:
        ok = _download_asset(url, new_exe)
    except Exception:
        if os.path.exists(new_exe):
            try: os.remove(new_exe)
            except Exception: pass
        return False

    if not ok:
        return False

    # Spawn replacer and exit current process — `Auto khởi động lại`
    try:
        bat = _spawn_replace_script(current_exe, new_exe)
        # detached so the .bat survives our exit
        os.startfile(bat)   # nosec — local file we just wrote
    except Exception:
        return False

    # Schedule our own exit shortly after so the bat's tasklist sees us gone
    import threading as _t
    _t.Timer(0.5, lambda: os._exit(0)).start()
    return True


def check_for_updates_async(current_version, on_progress=None):
    """Fire-and-forget. Runs only when frozen (real exe), not in dev."""
    if not getattr(sys, 'frozen', False):
        return
    threading.Thread(
        target=_run_check,
        args=(current_version, on_progress),
        daemon=True,
    ).start()

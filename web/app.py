import os
import sys
from flask import Flask, session
from flask.json.provider import DefaultJSONProvider
from bson import ObjectId
from datetime import datetime, timezone
import config
from models.settings_model import SettingsModel

# Resolve template/static dirs — works in dev and after PyInstaller bundling
if getattr(sys, 'frozen', False):
    _ASSET_ROOT = sys._MEIPASS
else:
    _ASSET_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # repo root
_TEMPLATE_DIR = os.path.join(_ASSET_ROOT, 'web', 'templates')
_STATIC_DIR   = os.path.join(_ASSET_ROOT, 'web', 'static')


class BidaJSONProvider(DefaultJSONProvider):
    def default(self, o):
        if isinstance(o, ObjectId):
            return str(o)
        if isinstance(o, datetime):
            if o.tzinfo is None:
                o = o.replace(tzinfo=timezone.utc)
            return o.isoformat()
        return super().default(o)


def create_app():
    app = Flask(__name__, template_folder=_TEMPLATE_DIR, static_folder=_STATIC_DIR)
    app.secret_key = config.SECRET_KEY
    app.json_provider_class = BidaJSONProvider
    app.json = BidaJSONProvider(app)
    # Cache static files in WebView2 for 1 year (CSS/JS/images do not change at runtime)
    app.send_file_max_age_default = 31536000
    app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 31536000

    # Cache-busting: thêm ?v=<process-start-ts> vào url_for('static', ...) để
    # mỗi lần restart Flask, browser tải lại CSS/JS mới (file thay đổi giữa các dev cycles)
    import time as _time
    _cache_bust = str(int(_time.time()))

    @app.url_defaults
    def add_static_cache_bust(endpoint, values):
        if endpoint == 'static':
            values.setdefault('v', _cache_bust)

    @app.template_filter('isoutc')
    def _isoutc(dt):
        """Naive datetimes come back from MongoDB as UTC — tag them so that
        `new Date(...)` in the browser does not read them as local time."""
        if not dt:
            return ''
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()

    @app.context_processor
    def inject_globals():
        current_user = session.get('user')
        shop_id = current_user.get('shop_id') if current_user else None
        try:
            sm = SettingsModel(shop_id=shop_id)
            shop_name = sm.get('shop_name') or (current_user.get('shop_name') if current_user else None) or 'Bida Manager'
            staff_inv_in  = sm.get('staff_inv_in',  True)
            staff_inv_out = sm.get('staff_inv_out', True)
            low_stock_threshold = int(sm.get('low_stock_threshold', 5) or 5)
        except Exception:
            shop_name = (current_user.get('shop_name') if current_user else None) or 'Bida Manager'
            staff_inv_in = staff_inv_out = True
            low_stock_threshold = 5

        is_admin = bool(current_user and current_user.get('role') == 'admin')
        perms = {
            'inv_in':  is_admin or bool(staff_inv_in),
            'inv_out': is_admin or bool(staff_inv_out),
        }
        return {
            'current_user': current_user,
            'cfg_shop_name': shop_name,
            'perms': perms,
            'low_stock_threshold': low_stock_threshold,
        }

    # Cache auto-close check (it does MongoDB I/O — only run at most every 5 minutes)
    _last_auto_close_check = [0.0]

    @app.before_request
    def auto_close_period():
        import time
        now = time.time()
        if now - _last_auto_close_check[0] < 300:  # 5 minutes
            return
        _last_auto_close_check[0] = now
        try:
            from models.pay_period import PayPeriodModel
            PayPeriodModel().check_and_auto_close()
        except Exception:
            pass

    from web.routes import pages_bp
    from web.api import api_bp
    app.register_blueprint(pages_bp)
    app.register_blueprint(api_bp, url_prefix='/api')

    return app

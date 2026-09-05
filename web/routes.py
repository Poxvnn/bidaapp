from functools import wraps
from flask import Blueprint, render_template, session, redirect, url_for, request
from bson import ObjectId
from models.table import TableModel
from models.combo import ComboModel
from models.session import SessionModel
from models.menu_item import MenuItemModel
from models.settings_model import SettingsModel


def _route_shop_id():
    sid = session.get('user', {}).get('shop_id')
    return ObjectId(sid) if sid else None

pages_bp = Blueprint('pages', __name__)


# ─── Auth decorators ──────────────────────────────────────────────────────────

def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user' not in session:
            return redirect(url_for('pages.login'))
        return f(*args, **kwargs)
    return decorated


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user' not in session:
            return redirect(url_for('pages.login'))
        if session['user'].get('role') != 'admin':
            return redirect(url_for('pages.dashboard'))
        return f(*args, **kwargs)
    return decorated


def checkin_required(f):
    """Staff must have an active shift. Admins bypass."""
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user' not in session:
            return redirect(url_for('pages.login'))
        user = session['user']
        if user.get('role') != 'admin':
            from models.shift import ShiftModel
            active = ShiftModel().get_active(user['id'])
            if not active:
                return redirect(url_for('pages.checkin'))
        return f(*args, **kwargs)
    return decorated


# ─── Auth routes ──────────────────────────────────────────────────────────────

@pages_bp.route('/login', methods=['GET', 'POST'])
def login():
    if 'user' in session:
        u = session['user']
        if u.get('role') == 'admin':
            return redirect(url_for('pages.dashboard'))
        return redirect(url_for('pages.checkin'))
    error = None
    if request.method == 'POST':
        from services.auth import AuthService
        username = request.form.get('username', '').strip()
        password = request.form.get('password', '')
        staff = AuthService().verify(username, password)
        if staff:
            from models.shop import ShopModel
            shop_id = staff.get('shop_id')
            shop_doc = ShopModel().get_by_id(str(shop_id)) if shop_id else ShopModel().get_default()
            if not shop_doc:
                error = 'Tài khoản chưa được gán cửa hàng.'
            else:
                session['user'] = {
                    'id': str(staff['_id']),
                    'username': staff['username'],
                    'full_name': staff.get('full_name', ''),
                    'role': staff.get('role', 'staff'),
                    'commission_rate': staff.get('commission_rate', 0.0),
                    'shop_id': str(shop_doc['_id']),
                    'shop_name': shop_doc.get('name', ''),
                    'is_default_shop': bool(shop_doc.get('is_default', False)),
                }
                if staff.get('role') == 'admin':
                    return redirect(url_for('pages.dashboard'))
                return redirect(url_for('pages.checkin'))
        if not error:
            error = 'Tên đăng nhập hoặc mật khẩu không đúng'
    return render_template('login.html', error=error)


@pages_bp.route('/logout')
def logout():
    role = session.get('user', {}).get('role', '')
    if role == 'staff':
        return redirect(url_for('pages.checkout_shift'))
    session.clear()
    return redirect(url_for('pages.login'))


# ─── Check-in / Check-out (staff shift) ──────────────────────────────────────

@pages_bp.route('/checkin')
@login_required
def checkin():
    if session['user'].get('role') == 'admin':
        return redirect(url_for('pages.dashboard'))
    from models.shift import ShiftModel
    from datetime import timedelta
    staff_id = session['user']['id']
    active_shift = ShiftModel().get_active(staff_id)
    checkin_str = None
    if active_shift and active_shift.get('checkin_at'):
        dt_local = active_shift['checkin_at'] + timedelta(hours=7)
        checkin_str = dt_local.strftime('%H:%M — %d/%m/%Y')
    return render_template('checkin.html', active_shift=active_shift, checkin_str=checkin_str)


@pages_bp.route('/checkout-shift')
@login_required
def checkout_shift():
    if session['user'].get('role') == 'admin':
        session.clear()
        return redirect(url_for('pages.login'))
    from models.shift import ShiftModel
    from datetime import timedelta
    staff_id = session['user']['id']
    sm = ShiftModel()
    active_shift = sm.get_active(staff_id)
    if not active_shift:
        session.clear()
        return redirect(url_for('pages.login'))

    # Skip checkout page entirely if the shift had zero transactions —
    # auto-close with cash_end = cash_start (nothing was collected so expected = 0)
    try:
        summary = sm.get_summary(str(active_shift['_id']))
        no_txns = (summary.get('session_count', 0) == 0
                   and summary.get('retail_count', 0) == 0
                   and summary.get('revenue', 0) == 0)
        if no_txns:
            sm.checkout(str(active_shift['_id']),
                        cash_end=int(active_shift.get('cash_start', 0)),
                        revenue=0,
                        expected_cash=int(active_shift.get('cash_start', 0)),
                        shortage=0,
                        shortage_reason='')
            session.clear()
            return redirect(url_for('pages.login'))
    except Exception:
        pass  # fall through to manual checkout if anything goes wrong

    checkin_str = None
    if active_shift.get('checkin_at'):
        dt_local = active_shift['checkin_at'] + timedelta(hours=7)
        checkin_str = dt_local.strftime('%H:%M — %d/%m/%Y')
    return render_template('checkout.html', active_shift=active_shift, checkin_str=checkin_str)


@pages_bp.route('/do-logout', methods=['POST'])
@login_required
def do_logout():
    session.clear()
    return redirect(url_for('pages.login'))


# ─── Main pages ───────────────────────────────────────────────────────────────

@pages_bp.route('/')
@pages_bp.route('/dashboard')
@checkin_required
def dashboard():
    shop_id = _route_shop_id()
    combos = ComboModel().get_all(shop_id=shop_id)
    return render_template('dashboard.html', combos=combos)


@pages_bp.route('/session/<id>')
@checkin_required
def session_page(id):
    sess = SessionModel().get_by_id(id)
    if not sess or sess['status'] not in ('active', 'paused'):
        return redirect(url_for('pages.dashboard'))
    shop_id = _route_shop_id()
    menu = MenuItemModel().get_all(shop_id=shop_id)
    combos = ComboModel().get_all(shop_id=shop_id)
    categories = list({item['category'] for item in menu})
    categories.sort()
    return render_template('session.html', sess=sess, menu=menu, combos=combos, categories=categories)


@pages_bp.route('/retail')
@checkin_required
def retail():
    shop_id = _route_shop_id()
    menu = MenuItemModel().get_all(shop_id=shop_id)
    categories = list({item['category'] for item in menu})
    categories.sort()
    return render_template('retail.html', menu=menu, categories=categories)


@pages_bp.route('/debts')
@checkin_required
def debts():
    return render_template('debts.html')


@pages_bp.route('/inventory')
@checkin_required
def inventory():
    items = MenuItemModel().get_all(shop_id=_route_shop_id())
    return render_template('inventory.html', items=items)


@pages_bp.route('/shift')
@checkin_required
def shift():
    from models.shift import ShiftModel
    staff_id = session['user']['id']
    active_shift = ShiftModel().get_active(staff_id)
    # Admin sees all history; staff sees only theirs
    if session['user'].get('role') == 'admin':
        history = ShiftModel().get_history(limit=50)
    else:
        history = ShiftModel().get_history(staff_id=staff_id)
    return render_template('shift.html', active_shift=active_shift, history=history)


@pages_bp.route('/report')
@admin_required
def report():
    return render_template('report.html')


@pages_bp.route('/settings')
@admin_required
def settings():
    sm = SettingsModel()
    cfg = sm.get_all()
    return render_template('settings.html', cfg=cfg)


@pages_bp.route('/my-report')
@checkin_required
def my_report():
    return render_template('my_report.html')


@pages_bp.route('/admin')
@admin_required
def admin():
    from models.table import TableModel
    from models.menu_item import MenuItemModel
    from models.combo import ComboModel
    from models.staff import StaffModel
    shop_id = _route_shop_id()
    tables = TableModel().get_all(shop_id=shop_id)
    menu = MenuItemModel().get_all(shop_id=shop_id)
    combos = ComboModel().get_all(shop_id=shop_id)
    staff_list = StaffModel().get_all(shop_id=shop_id)
    categories = MenuItemModel().get_categories()
    sm = SettingsModel()
    cfg = sm.get_all()
    return render_template('admin.html', tables=tables, menu=menu, combos=combos,
                           staff_list=staff_list, categories=categories, cfg=cfg)

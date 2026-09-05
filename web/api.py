from flask import Blueprint, jsonify, request, session
from datetime import datetime, timezone, timedelta
from bson import ObjectId

api_bp = Blueprint('api', __name__)

TZ7 = timezone(timedelta(hours=7))

def _iso(dt):
    """Return ISO string with UTC timezone for naive datetimes from MongoDB."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()

def _now_vn():
    return datetime.now(TZ7)


def _paused_secs_since(sess, since):
    """Paused seconds already banked (pause→resume pairs) at or after `since`.

    `since=None` means the whole session, i.e. the stored `paused_secs`. An
    open pause is not counted — callers freeze their reference time at
    `paused_at` instead.
    """
    if not sess:
        return 0
    if not since:
        return int(sess.get('paused_secs', 0) or 0)
    if since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    total = 0
    for e in (sess.get('events') or []):
        if e.get('type') != 'resume':
            continue
        pa, at = e.get('paused_at'), e.get('at')
        if not pa or not at:
            continue
        if pa.tzinfo is None:
            pa = pa.replace(tzinfo=timezone.utc)
        if at.tzinfo is None:
            at = at.replace(tzinfo=timezone.utc)
        start = max(pa, since)
        if at > start:
            total += int((at - start).total_seconds())
    return total

def _midnight_vn(dt_vn):
    """Return UTC datetime representing midnight of dt_vn's date in UTC+7."""
    return dt_vn.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def _user():
    return session.get('user', {})


def _shop_id():
    """ObjectId của shop hiện tại của user đang đăng nhập."""
    sid = session.get('user', {}).get('shop_id')
    return ObjectId(sid) if sid else None


def _effective_shop_id():
    """
    Super-admin (is_default_shop=True): trả None = không filter (xem tất cả),
    hoặc ObjectId nếu có ?shop_id= param.
    Shop thường: luôn trả shop_id của họ.
    """
    user = _user()
    if user.get('is_default_shop'):
        req = request.args.get('shop_id') or (request.get_json(silent=True) or {}).get('shop_id')
        return ObjectId(req) if req else None
    return _shop_id()


def _ok(data=None, **kwargs):
    payload = {'ok': True}
    if data is not None:
        payload['data'] = data
    payload.update(kwargs)
    return jsonify(payload)


def _err(msg, code=400):
    return jsonify({'ok': False, 'error': msg}), code


# ─── Dashboard ────────────────────────────────────────────────────────────────

@api_bp.route('/dashboard/data')
def dashboard_data():
    from models.table import TableModel
    from models.session import SessionModel
    from datetime import datetime, timezone

    shop_id = _shop_id()
    tables = TableModel().get_all(shop_id=shop_id)
    sm = SessionModel()

    today_start = _midnight_vn(_now_vn())
    today_end = today_start + timedelta(days=1)
    today_sessions = sm.get_revenue_by_date(today_start, today_end, shop_id=shop_id)
    today_revenue = sum(s.get('total', 0) for s in today_sessions)

    # Lấy tất cả active sessions trong 1 query thay vì N+1
    active_by_table = sm.get_all_active(shop_id=shop_id)

    result = []
    for t in tables:
        tid = str(t['_id'])
        active = active_by_table.get(tid)
        service_fee = 0
        combo_price = 0
        if active:
            service_fee = sum(o.get('subtotal', 0) for o in active.get('orders', []))
            combo_price = active.get('combo_price') or 0
        entry = {
            '_id': tid,
            'name': t['name'],
            'type': t.get('type', 'standard'),
            'status': t.get('status', 'empty'),
            'hourly_rate': t.get('hourly_rate', 0),
            'special_hours': t.get('special_hours', []),
            'session_id': str(active['_id']) if active else None,
            'session_type': active.get('type') if active else None,
            'start_time': _iso(active['start_time']) if active and active.get('start_time') else None,
            'service_fee': service_fee,
            'combo_price': combo_price,
            'combo_name': active.get('combo_name') if active else None,
            'combo_duration_min': active.get('combo_duration_min') if active else None,
            'combo_start_time': _iso(active['combo_start_time']) if active and active.get('combo_start_time') else None,
            'combo_history': [
                {**h, 'at': _iso(h['at']) if h.get('at') else None}
                for h in (active.get('combo_history') or [])
            ] if active else [],
            'pre_combo_secs': active.get('pre_combo_secs', 0) if active else 0,
            'session_status': active.get('status', 'active') if active else None,
            'paused_secs': active.get('paused_secs', 0) if active else 0,
            'paused_at': _iso(active['paused_at']) if active and active.get('paused_at') else None,
            'combo_paused_secs': _paused_secs_since(active, active.get('combo_start_time'))
                                 if active and active.get('type') == 'combo' else 0,
        }
        result.append(entry)

    playing = sum(1 for t in result if t['status'] == 'playing')
    empty = sum(1 for t in result if t['status'] == 'empty')

    return _ok({
        'tables': result,
        'stats': {
            'total': len(result),
            'playing': playing,
            'empty': empty,
            'today_revenue': today_revenue,
        }
    })


# ─── Session ──────────────────────────────────────────────────────────────────

@api_bp.route('/session/start', methods=['POST'])
def session_start():
    from models.table import TableModel
    from models.session import SessionModel
    from models.combo import ComboModel
    data = request.json or {}
    table_id = data.get('table_id')
    session_type = data.get('type', 'hourly')
    combo_id = data.get('combo_id')

    if not table_id:
        return _err('Thiếu table_id')

    tm = TableModel()
    table = tm.get_by_id(table_id)
    if not table:
        return _err('Bàn không tồn tại')
    if table['status'] == 'playing':
        return _err('Bàn đang có người chơi')

    sm = SessionModel()
    combo_name = combo_price = combo_duration_min = None
    if combo_id and session_type == 'combo':
        combo = ComboModel().get_by_id(combo_id)
        if combo:
            combo_name = combo['name']
            combo_price = combo['price']
            combo_duration_min = combo.get('duration')

    # Optional custom start time (HH:MM today, VN time)
    start_time = None
    start_time_str = data.get('start_time')
    if start_time_str:
        try:
            from zoneinfo import ZoneInfo
            vn_tz = ZoneInfo('Asia/Ho_Chi_Minh')
            today_vn = datetime.now(vn_tz).date()
            h, m = map(int, start_time_str.split(':'))
            dt_vn = datetime(today_vn.year, today_vn.month, today_vn.day, h, m, tzinfo=vn_tz)
            start_time = dt_vn.astimezone(timezone.utc)
        except Exception:
            pass

    sess_id = sm.create(
        table_id=table_id,
        table_name=table['name'],
        session_type=session_type,
        combo_id=combo_id,
        combo_name=combo_name,
        combo_price=combo_price,
        combo_duration_min=combo_duration_min,
        staff_id=_user().get('id'),
        shop_id=_shop_id(),
        start_time=start_time,
    )
    tm.set_status(table_id, 'playing')
    return _ok({'session_id': sess_id})


@api_bp.route('/session/<id>/data')
def session_data(id):
    from models.session import SessionModel
    sess = SessionModel().get_by_id(id)
    if not sess:
        return _err('Không tìm thấy phiên', 404)
    sess['combo_paused_secs'] = (_paused_secs_since(sess, sess.get('combo_start_time'))
                                 if sess.get('type') == 'combo' else 0)
    return _ok(sess)


@api_bp.route('/session/<id>/add-service', methods=['POST'])
def session_add_service(id):
    from models.session import SessionModel
    from models.menu_item import MenuItemModel
    data = request.json or {}
    item_id = data.get('item_id')
    qty = int(data.get('qty', 1))
    if qty <= 0:
        return _err('Số lượng không hợp lệ')

    mim = MenuItemModel()
    item = mim.get_by_id(item_id)
    if not item:
        return _err('Sản phẩm không tồn tại')

    # Block if not enough stock
    current_stock = int(item.get('stock', 0))
    if current_stock < qty:
        return _err(f'Kho không đủ — chỉ còn {current_stock} sản phẩm "{item["name"]}"')

    sm = SessionModel()
    sess = sm.get_by_id(id)
    if not sess:
        return _err('Phiên không tồn tại')

    item_oid = ObjectId(item_id)
    existing = next((o for o in sess.get('orders', []) if o.get('item_id') == item_oid), None)
    if existing:
        new_qty = existing['qty'] + qty
        sm.col.update_one(
            {'_id': ObjectId(id)},
            {'$set': {'orders.$[elem].qty': new_qty, 'orders.$[elem].subtotal': item['price'] * new_qty}},
            array_filters=[{'elem.item_id': item_oid}]
        )
    else:
        sm.add_order(id, {
            'item_id': item_oid,
            'name': item['name'],
            'qty': qty,
            'price': item['price'],
            'subtotal': item['price'] * qty,
        })

    # Decrement stock — order is now part of the session
    mim.adjust_stock(item_id, -qty)
    return _ok({'remaining_stock': current_stock - qty})


@api_bp.route('/session/<id>/order/<item_id>', methods=['PUT'])
def update_order_item(id, item_id):
    from models.session import SessionModel
    from models.menu_item import MenuItemModel
    data = request.json or {}
    delta = int(data.get('delta', 0))

    sm = SessionModel()
    sess = sm.get_by_id(id)
    if not sess:
        return _err('Phiên không tồn tại')

    item_oid = ObjectId(item_id)
    existing = next((o for o in sess.get('orders', []) if o.get('item_id') == item_oid), None)
    if not existing:
        return _err('Không tìm thấy món')

    # If increasing: validate stock
    if delta > 0:
        mim = MenuItemModel()
        it = mim.get_by_id(item_id)
        if not it:
            return _err('Sản phẩm không tồn tại')
        if int(it.get('stock', 0)) < delta:
            return _err(f'Kho không đủ — chỉ còn {int(it.get("stock", 0))}')

    new_qty = existing['qty'] + delta
    if new_qty <= 0:
        # Removing the row entirely — return whatever quantity was on the order
        removed_qty = existing['qty']
        sm.col.update_one({'_id': ObjectId(id)}, {'$pull': {'orders': {'item_id': item_oid}}})
        MenuItemModel().adjust_stock(item_id, removed_qty)   # return all of it
    else:
        price = existing.get('price', 0)
        sm.col.update_one(
            {'_id': ObjectId(id)},
            {'$set': {'orders.$[elem].qty': new_qty, 'orders.$[elem].subtotal': price * new_qty}},
            array_filters=[{'elem.item_id': item_oid}]
        )
        # Mirror delta into stock: +1 ordered → −1 stock; −1 ordered → +1 stock
        MenuItemModel().adjust_stock(item_id, -delta)
    return _ok()


@api_bp.route('/session/<id>/apply-combo', methods=['POST'])
def session_apply_combo(id):
    """Apply a time-based combo to a running session. Pauses hourly billing for combo duration."""
    from models.session import SessionModel
    from models.combo import ComboModel
    data = request.json or {}
    combo_id = data.get('combo_id')
    combo = ComboModel().get_by_id(combo_id)
    if not combo:
        return _err('Combo không tồn tại')

    sm = SessionModel()
    sess = sm.get_by_id(id)
    if not sess or sess.get('status') != 'active':
        return _err('Phiên không hợp lệ')

    now = datetime.now(timezone.utc)
    start = sess['start_time']
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)

    prev_was_combo = sess.get('type') == 'combo' and sess.get('combo_start_time') and sess.get('combo_duration_min')
    if prev_was_combo:
        # Push the expiring combo into combo_history so billing stays accurate
        prev_combo_entry = {
            'name': sess.get('combo_name'),
            'price': sess.get('combo_price', 0),
            'duration_min': sess.get('combo_duration_min', 0),
            'at': sess['combo_start_time'],
        }
        sm.col.update_one({'_id': ObjectId(id)}, {'$push': {'combo_history': prev_combo_entry}})
        # Only charge overtime (time after previous combo expired), not the full combo duration
        prev_combo_start = sess['combo_start_time']
        if prev_combo_start.tzinfo is None:
            prev_combo_start = prev_combo_start.replace(tzinfo=timezone.utc)
        from datetime import timedelta
        prev_combo_end = prev_combo_start + timedelta(minutes=sess['combo_duration_min'])
        overtime_secs = max(0, int((now - prev_combo_end).total_seconds()))
        # Add to existing pre_combo_secs (from original hourly period before first combo)
        pre_combo_secs = int(sess.get('pre_combo_secs', 0)) + overtime_secs
    else:
        # Pure hourly session switching to combo — charge all elapsed active time
        already_paused = int(sess.get('paused_secs', 0))
        paused_at = sess.get('paused_at')
        if paused_at:
            if paused_at.tzinfo is None:
                paused_at = paused_at.replace(tzinfo=timezone.utc)
            already_paused += int((now - paused_at).total_seconds())
        total_secs = int((now - start).total_seconds())
        pre_combo_secs = max(0, total_secs - already_paused)

    sm.col.update_one({'_id': ObjectId(id)}, {'$set': {
        'type':              'combo',
        'combo_id':          ObjectId(combo_id),
        'combo_name':        combo['name'],
        'combo_price':       combo['price'],
        'combo_duration_min': combo.get('duration'),
        'combo_start_time':  now,
        'pre_combo_secs':    pre_combo_secs,
    }})
    return _ok()


@api_bp.route('/session/<id>/add-combo', methods=['POST'])
def session_add_combo(id):
    from models.session import SessionModel
    from models.combo import ComboModel
    data = request.json or {}
    combo_id = data.get('combo_id')
    combo = ComboModel().get_by_id(combo_id)
    if not combo:
        return _err('Combo không tồn tại')

    order_item = {
        'item_id': ObjectId(combo_id),
        'name': combo['name'],
        'qty': 1,
        'price': combo['price'],
        'subtotal': combo['price'],
        'is_combo': True,
    }
    SessionModel().add_order(id, order_item)
    return _ok()


@api_bp.route('/session/<id>/edit-time', methods=['PUT'])
def session_edit_time(id):
    from models.session import SessionModel
    data = request.json or {}
    start_time_str = data.get('start_time')
    if not start_time_str:
        return _err('Thiếu start_time')
    try:
        from datetime import datetime, timezone
        start_time = datetime.fromisoformat(start_time_str.replace('Z', '+00:00'))
        if start_time.tzinfo is None:
            start_time = start_time.replace(tzinfo=timezone.utc)
    except Exception:
        return _err('Định dạng thời gian không hợp lệ')

    now = datetime.now(timezone.utc)
    sm = SessionModel()
    sess = sm.get_by_id(id)
    update = {'start_time': start_time}
    old_start_logged = sess.get('start_time') if sess else None

    # Adjust combo fields when editing start_time
    if sess and sess.get('type') == 'combo' and sess.get('combo_start_time'):
        old_start = sess.get('start_time')
        if old_start:
            if old_start.tzinfo is None:
                old_start = old_start.replace(tzinfo=timezone.utc)
            delta = old_start - start_time
            combo_st = sess['combo_start_time']
            if combo_st.tzinfo is None:
                combo_st = combo_st.replace(tzinfo=timezone.utc)
            direct_combo = abs((combo_st - old_start).total_seconds()) < 5
            if direct_combo:
                update['combo_start_time'] = combo_st - delta
            else:
                new_pre = max(0, int(sess.get('pre_combo_secs', 0)) + int(delta.total_seconds()))
                update['pre_combo_secs'] = new_pre

    sm.update(id, update)
    sm.col.update_one({'_id': ObjectId(id)}, {
        '$push': {'events': {
            'type': 'edit_time',
            'at': now,
            'old_start': old_start_logged,
            'new_start': start_time,
        }}
    })
    return _ok()


@api_bp.route('/session/<id>/end', methods=['POST'])
def session_end(id):
    from models.session import SessionModel
    from models.table import TableModel
    from models.shift import ShiftModel
    data = request.json or {}
    subtotal = int(data.get('subtotal', 0))
    discount = int(data.get('discount', 0))
    total = int(data.get('total', 0))
    payment_method = data.get('payment_method', 'cash')
    note = data.get('note', '')
    discount_reason = data.get('discount_reason', '')
    cash_amount = int(data.get('cash_amount', 0))
    transfer_amount = int(data.get('transfer_amount', 0))

    sess = SessionModel().get_by_id(id)
    if not sess:
        return _err('Không tìm thấy phiên')

    if payment_method == 'debt':
        from models.debt import DebtModel
        customer_name = data.get('customer_name', 'Khách')
        phone = data.get('phone', '')
        debt_note = (data.get('debt_note') or '').strip()
        base = f'Phiên {sess["table_name"]}'
        full_note = f'{base} — {debt_note}' if debt_note else base
        DebtModel().create(customer_name, phone, total, note=full_note, created_by=_user().get('id'))

    staff_id = _user().get('id')
    active_shift = ShiftModel().get_active(staff_id) if staff_id else None
    shift_id = str(active_shift['_id']) if active_shift else None

    SessionModel().end_session(id, subtotal, discount, total, payment_method, note,
                               shift_id=shift_id, cash_amount=cash_amount, transfer_amount=transfer_amount,
                               discount_reason=discount_reason)
    TableModel().set_status(str(sess['table_id']), 'empty')
    return _ok()


@api_bp.route('/session/<id>/pause', methods=['POST'])
def session_pause(id):
    from models.session import SessionModel
    sess = SessionModel().get_by_id(id)
    if not sess or sess.get('status') != 'active':
        return _err('Phiên không thể tạm dừng')
    SessionModel().pause_session(id)
    return _ok()


@api_bp.route('/session/<id>/resume', methods=['POST'])
def session_resume(id):
    from models.session import SessionModel
    sess = SessionModel().get_by_id(id)
    if not sess or sess.get('status') != 'paused':
        return _err('Phiên không đang tạm dừng')
    SessionModel().resume_session(id)
    return _ok()


# ─── Retail ───────────────────────────────────────────────────────────────────

@api_bp.route('/retail/menu')
def retail_menu():
    from models.menu_item import MenuItemModel
    items = MenuItemModel().get_all(shop_id=_shop_id())
    return _ok(items)


@api_bp.route('/retail/checkout', methods=['POST'])
def retail_checkout():
    from models.retail_sale import RetailSaleModel
    from models.menu_item import MenuItemModel
    from models.debt import DebtModel
    from models.shift import ShiftModel
    data = request.json or {}
    items = data.get('items', [])
    subtotal = int(data.get('subtotal', 0))
    discount = int(data.get('discount', 0))
    total = int(data.get('total', 0))
    payment_method = data.get('payment_method', 'cash')
    debt_customer = data.get('debt_customer', '')
    debt_phone = data.get('debt_phone', '')
    cash_amount = int(data.get('cash_amount', 0))
    transfer_amount = int(data.get('transfer_amount', 0))

    for it in items:
        if it.get('item_id'):
            MenuItemModel().adjust_stock(it['item_id'], -int(it.get('qty', 1)))

    staff_id = _user().get('id')
    active_shift = ShiftModel().get_active(staff_id) if staff_id else None
    shift_id = str(active_shift['_id']) if active_shift else None

    shop_id = _shop_id()
    sale_id = RetailSaleModel().create(
        items=items, subtotal=subtotal, discount=discount, total=total,
        payment_method=payment_method, staff_id=staff_id,
        debt_customer=debt_customer, debt_phone=debt_phone,
        shift_id=shift_id, cash_amount=cash_amount, transfer_amount=transfer_amount,
        shop_id=shop_id,
    )

    if payment_method == 'debt' and debt_customer:
        debt_note_in = (data.get('debt_note') or '').strip()
        full_note = f'Bán lẻ — {debt_note_in}' if debt_note_in else 'Bán lẻ'
        DebtModel().create(debt_customer, debt_phone, total, note=full_note, created_by=staff_id, shop_id=shop_id)

    return _ok({'sale_id': sale_id})


# ─── Debts ────────────────────────────────────────────────────────────────────

@api_bp.route('/debts', methods=['GET', 'POST'])
def debts():
    from models.debt import DebtModel
    from models.staff import StaffModel
    dm = DebtModel()
    shop_id = _shop_id()
    if request.method == 'GET':
        status = request.args.get('status', 'all')
        items = dm.get_all(status if status != 'all' else None, shop_id=shop_id)
        # Resolve created_by → staff display name (one batch lookup)
        staff_ids = {d.get('created_by') for d in items if d.get('created_by')}
        name_map = {}
        if staff_ids:
            for sid in staff_ids:
                try:
                    s = StaffModel().get_by_id(sid)
                    if s:
                        name_map[sid] = s.get('full_name') or s.get('username') or '?'
                except Exception:
                    pass
        for d in items:
            d['created_by_name'] = name_map.get(d.get('created_by'), '')
        return _ok(items)
    data = request.json or {}
    id = dm.create(
        customer_name=data.get('customer_name', ''),
        phone=data.get('phone', ''),
        amount=data.get('amount', 0),
        note=data.get('note', ''),
        created_by=_user().get('id'),
        shop_id=shop_id,
    )
    return _ok({'id': id})


@api_bp.route('/debts/stats')
def debts_stats():
    from models.debt import DebtModel
    dm = DebtModel()
    shop_id = _shop_id()
    return _ok({'stats': dm.get_stats(shop_id=shop_id), 'top': dm.get_top_debtors(shop_id=shop_id)})


@api_bp.route('/debts/<id>/pay', methods=['POST'])
def debts_pay(id):
    from models.debt import DebtModel
    data = request.json or {}
    result = DebtModel().pay(id, data.get('amount', 0), data.get('note', ''))
    return _ok(result)


@api_bp.route('/debts/<id>', methods=['DELETE'])
def debts_delete(id):
    from models.debt import DebtModel
    DebtModel().delete(id)
    return _ok()


# ─── Inventory ────────────────────────────────────────────────────────────────

def _check_inv_perm(action):
    """Returns error message if current user cannot perform `action` ('in' or 'out'). None if OK."""
    user = _user()
    if user.get('role') == 'admin':
        return None
    from models.settings_model import SettingsModel
    sm = SettingsModel(shop_id=_shop_id())
    if action == 'in'  and not sm.get('staff_inv_in',  True): return 'Bạn không có quyền nhập kho'
    if action == 'out' and not sm.get('staff_inv_out', True): return 'Bạn không có quyền xuất kho'
    return None


@api_bp.route('/inventory/adjust', methods=['POST'])
def inventory_adjust():
    from models.menu_item import MenuItemModel
    from models.inventory import InventoryModel
    data = request.json or {}
    item_id = data.get('item_id')
    action = data.get('action', 'in')
    qty = int(data.get('qty', 0))
    note = data.get('note', '')

    err = _check_inv_perm(action)
    if err: return _err(err, 403)

    item = MenuItemModel().get_by_id(item_id)
    if not item:
        return _err('Sản phẩm không tồn tại')

    delta = qty if action == 'in' else -qty
    MenuItemModel().adjust_stock(item_id, delta)
    InventoryModel().log(item_id, item['name'], action, qty, note, _user().get('id'), shop_id=_shop_id())
    return _ok()


@api_bp.route('/inventory/bulk-adjust', methods=['POST'])
def inventory_bulk_adjust():
    from models.menu_item import MenuItemModel
    from models.inventory import InventoryModel
    data = request.json or {}
    items = data.get('items', [])
    note = data.get('note', '')

    if not items:
        return _err('Không có thao tác nào')

    # Permission check up-front for any disallowed action
    for it in items:
        err = _check_inv_perm(it.get('action', 'in'))
        if err: return _err(err, 403)

    mim = MenuItemModel()
    inv = InventoryModel()
    staff_id = _user().get('id')
    done = 0
    for it in items:
        item_id = it.get('item_id')
        action = it.get('action', 'in')
        qty = int(it.get('qty', 0))
        if qty <= 0: continue
        doc = mim.get_by_id(item_id)
        if not doc: continue
        delta = qty if action == 'in' else -qty
        mim.adjust_stock(item_id, delta)
        inv.log(item_id, doc['name'], action, qty, note, staff_id, shop_id=_shop_id())
        done += 1
    return _ok({'done': done})


@api_bp.route('/inventory/logs')
def inventory_logs():
    from models.inventory import InventoryModel
    logs = InventoryModel().get_logs(shop_id=_shop_id())
    return _ok(logs)


# ─── Shift ────────────────────────────────────────────────────────────────────

@api_bp.route('/shift/active')
def shift_active():
    from models.shift import ShiftModel
    staff_id = _user().get('id')
    active = ShiftModel().get_active(staff_id)
    return _ok(active)


@api_bp.route('/shift/checkin', methods=['POST'])
def shift_checkin():
    from models.shift import ShiftModel
    data = request.json or {}
    staff_id = _user().get('id')
    staff_name = _user().get('full_name', '')
    active = ShiftModel().get_active(staff_id)
    if active:
        return _err('Bạn đang có ca làm việc')
    id = ShiftModel().checkin(staff_id, staff_name, data.get('cash_start', 0), shop_id=_shop_id())
    return _ok({'id': id})


@api_bp.route('/shift/checkout', methods=['POST'])
def shift_checkout():
    from models.shift import ShiftModel
    data = request.json or {}
    staff_id = _user().get('id')
    sm = ShiftModel()
    active = sm.get_active(staff_id)
    if not active:
        return _err('Không có ca làm việc đang hoạt động')

    shift_id = str(active['_id'])
    summary = sm.get_summary(shift_id)
    cash_end = int(data.get('cash_end', 0))
    expected = int(summary.get('cash_revenue', 0))   # số tiền mặt hệ thống ghi nhận trong ca
    shortage = expected - cash_end  # >0 = thiếu, ≤0 = đủ/dư
    reason = (data.get('shortage_reason') or '').strip()
    if shortage > 0 and not reason:
        return _err('Thiếu tiền mặt — vui lòng nhập lý do')
    sm.checkout(shift_id, cash_end, summary['revenue'],
                expected_cash=expected, shortage=shortage, shortage_reason=reason)
    return _ok(summary)


@api_bp.route('/shift/summary')
def shift_summary():
    from models.shift import ShiftModel
    staff_id = _user().get('id')
    active = ShiftModel().get_active(staff_id)
    if not active:
        return _err('Không có ca làm việc', 404)
    summary = ShiftModel().get_summary(str(active['_id']))
    return _ok(summary)


@api_bp.route('/staff/my-report')
def staff_my_report():
    """Returns the current logged-in staff's personal report.
    Query: ?range=current|all  (default current — only the active shift)
    """
    from models.shift import ShiftModel
    from models.session import SessionModel
    from models.retail_sale import RetailSaleModel
    from models.debt import DebtModel
    from models.pay_period import PayPeriodModel
    from bson import ObjectId as _OID
    staff_id = _user().get('id')
    if not staff_id:
        return _err('Chưa đăng nhập', 401)

    sm = ShiftModel()
    active = sm.get_active(staff_id)
    current = None
    transactions = []
    range_param = request.args.get('range', 'current')

    if active:
        shift_id = str(active['_id'])
        try:
            summary = sm.get_summary(shift_id)
        except Exception:
            summary = {}
        current = {
            'id':         shift_id,
            'checkin_at': active.get('checkin_at'),
            'cash_start': active.get('cash_start', 0),
            'summary':    summary,
        }

    def _wrap_sess(s):
        return {
            'id':       str(s.get('_id', '')),
            'type':     'session',
            'when':     s.get('end_time') or s.get('start_time'),
            'label':    f"Bàn {s.get('table_name', '?')}",
            'total':    s.get('total', 0),
            'method':   s.get('payment_method', 'cash'),
            'note':     s.get('note', ''),
        }
    def _wrap_retail(r):
        return {
            'id':       str(r.get('_id', '')),
            'type':     'retail',
            'when':     r.get('created_at'),
            'label':    'Bán lẻ',
            'total':    r.get('total', 0),
            'method':   r.get('payment_method', 'cash'),
            'note':     r.get('note', ''),
        }

    if range_param == 'all':
        # All shifts ever for this staff → all their sessions + retail sales
        shift_ids = [s['_id'] for s in sm.col.find({'staff_id': staff_id}, {'_id': 1})]
        if shift_ids:
            sess_docs = list(SessionModel().col.find({'shift_id': {'$in': shift_ids}, 'status': 'ended'}))
        else:
            sess_docs = []
        retail_docs = list(RetailSaleModel().col.find({'staff_id': staff_id}))
        transactions = [_wrap_sess(s) for s in sess_docs] + [_wrap_retail(r) for r in retail_docs]
    elif active:
        for s in SessionModel().get_by_shift(current['id']):
            transactions.append(_wrap_sess(s))
        for r in RetailSaleModel().get_by_shift(current['id']):
            transactions.append(_wrap_retail(r))

    transactions.sort(key=lambda t: t.get('when') or 0, reverse=True)

    # Period hours
    last_period = PayPeriodModel().get_last()
    if last_period and last_period.get('closed_at'):
        period_start = last_period['closed_at']
    else:
        now_vn = _now_vn()
        period_start = datetime(now_vn.year, now_vn.month, 1, tzinfo=TZ7).astimezone(timezone.utc)
    period_min = sm.get_hours_since_period(staff_id, period_start)

    # Pending debts this staff created
    all_debts = DebtModel().get_all(shop_id=_shop_id())
    pending = [d for d in all_debts if d.get('created_by') == staff_id and d.get('status') != 'paid']
    pending.sort(key=lambda d: d.get('created_at') or 0, reverse=True)

    # Last 10 closed shifts with summary
    history_raw = sm.get_history(staff_id=staff_id, limit=10)
    history = []
    for h in history_raw:
        sid = str(h['_id'])
        try:
            ss = sm.get_summary(sid)
            hours = 0
            ci = h.get('checkin_at'); co = h.get('checkout_at')
            if ci and co:
                if ci.tzinfo is None: ci = ci.replace(tzinfo=timezone.utc)
                if co.tzinfo is None: co = co.replace(tzinfo=timezone.utc)
                hours = round((co - ci).total_seconds() / 3600, 1)
            history.append({
                'id':           sid,
                'checkin_at':   h.get('checkin_at'),
                'checkout_at':  h.get('checkout_at'),
                'hours':        hours,
                'cash_start':   h.get('cash_start', 0),
                'cash_end':     h.get('cash_end', 0),
                'revenue':      ss.get('revenue', 0),
                'cash_revenue': ss.get('cash_revenue', 0),
                'transfer_revenue': ss.get('transfer_revenue', 0),
                'shortage':     h.get('cash_shortage', 0),
                'shortage_reason': h.get('shortage_reason', ''),
            })
        except Exception:
            pass

    return _ok({
        'current':      current,
        'transactions': transactions,
        'period_min':   period_min,
        'pending_debts': pending,
        'history':      history,
    })


@api_bp.route('/staff/transaction/<txn_type>/<txn_id>')
def staff_transaction_detail(txn_type, txn_id):
    """Transaction detail for the staff's report drill-down."""
    from bson import ObjectId as _OID
    from models.session import SessionModel
    from models.retail_sale import RetailSaleModel
    try:
        oid = _OID(txn_id)
    except Exception:
        return _err('ID không hợp lệ')

    if txn_type == 'session':
        doc = SessionModel().col.find_one({'_id': oid})
        if not doc: return _err('Không tìm thấy giao dịch', 404)
        return _ok({
            'type':       'session',
            'id':         str(doc['_id']),
            'table_name': doc.get('table_name', '?'),
            'start_time': doc.get('start_time'),
            'end_time':   doc.get('end_time'),
            'session_type': doc.get('type', 'hourly'),
            'combo_name':   doc.get('combo_name'),
            'combo_price':  doc.get('combo_price', 0),
            'combo_duration_min': doc.get('combo_duration_min', 0),
            'hourly_rate':  doc.get('hourly_rate', 0),
            'table_fee':    doc.get('table_fee', 0),
            'orders':       doc.get('orders', []),
            'subtotal':     doc.get('subtotal', 0),
            'discount':     doc.get('discount', 0),
            'total':        doc.get('total', 0),
            'payment_method':  doc.get('payment_method', 'cash'),
            'cash_amount':     doc.get('cash_amount', 0),
            'transfer_amount': doc.get('transfer_amount', 0),
            'note':            doc.get('note', ''),
        })
    elif txn_type == 'retail':
        doc = RetailSaleModel().col.find_one({'_id': oid})
        if not doc: return _err('Không tìm thấy giao dịch', 404)
        return _ok({
            'type':            'retail',
            'id':              str(doc['_id']),
            'created_at':      doc.get('created_at'),
            'items':           doc.get('items', []),
            'subtotal':        doc.get('subtotal', 0),
            'discount':        doc.get('discount', 0),
            'total':           doc.get('total', 0),
            'payment_method':  doc.get('payment_method', 'cash'),
            'cash_amount':     doc.get('cash_amount', 0),
            'transfer_amount': doc.get('transfer_amount', 0),
            'debt_customer':   doc.get('debt_customer', ''),
            'debt_phone':      doc.get('debt_phone', ''),
            'note':            doc.get('note', ''),
        })
    return _err('Loại không hợp lệ')


@api_bp.route('/staff/status')
def staff_status():
    from models.shift import ShiftModel
    from models.pay_period import PayPeriodModel
    staff_id = _user().get('id')
    if not staff_id:
        return _err('Chưa đăng nhập', 401)

    sm = ShiftModel()
    active = sm.get_active(staff_id)

    current_min = 0
    cash_revenue = 0
    transfer_revenue = 0
    total_revenue = 0
    if active and active.get('checkin_at'):
        checkin = active['checkin_at']
        if checkin.tzinfo is None:
            checkin = checkin.replace(tzinfo=timezone.utc)
        current_min = int((datetime.now(timezone.utc) - checkin).total_seconds() / 60)
        # Tổng doanh thu trong ca
        try:
            summary = sm.get_summary(str(active['_id']))
            cash_revenue = summary.get('cash_revenue', 0)
            transfer_revenue = summary.get('transfer_revenue', 0)
            total_revenue = summary.get('revenue', 0)
        except Exception:
            pass

    # Default period_start = đầu tháng hiện tại (theo VN) nếu chưa từng chốt
    last_period = PayPeriodModel().get_last()
    if last_period and last_period.get('closed_at'):
        period_start = last_period['closed_at']
    else:
        now_vn = _now_vn()
        period_start = datetime(now_vn.year, now_vn.month, 1, tzinfo=TZ7).astimezone(timezone.utc)
    period_min = sm.get_hours_since_period(staff_id, period_start)

    return _ok({
        'current_min': current_min,
        'period_min': period_min,
        'cash_revenue': cash_revenue,
        'transfer_revenue': transfer_revenue,
        'total_revenue': total_revenue,
        'has_active_shift': bool(active),
    })


# ─── Report helpers ───────────────────────────────────────────────────────────

def _parse_report_range():
    """Returns (start, end) UTC datetimes from request args. Day boundaries use UTC+7."""
    start_str = request.args.get('start')
    end_str   = request.args.get('end')
    if start_str and end_str:
        def _p(s):
            dt = datetime.fromisoformat(s.replace('Z', '+00:00'))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        return _p(start_str), _p(end_str)
    now_vn = _now_vn()
    range_type = request.args.get('range', 'today')
    if range_type == 'yesterday':
        start = _midnight_vn(now_vn - timedelta(days=1))
        end   = start + timedelta(days=1)
    elif range_type == '7days':
        start = _midnight_vn(now_vn - timedelta(days=6))
        end   = _midnight_vn(now_vn) + timedelta(days=1)
    elif range_type == '30days':
        start = _midnight_vn(now_vn - timedelta(days=29))
        end   = _midnight_vn(now_vn) + timedelta(days=1)
    else:  # today (default)
        start = _midnight_vn(now_vn)
        end   = start + timedelta(days=1)
    return start, end


# ─── Report ───────────────────────────────────────────────────────────────────

@api_bp.route('/report')
def report():
    from models.session import SessionModel
    from models.retail_sale import RetailSaleModel
    start, end = _parse_report_range()
    shop_id = _effective_shop_id()

    sessions     = SessionModel().get_revenue_by_date(start, end, shop_id=shop_id)
    retail_sales = RetailSaleModel().get_by_date(start, end, shop_id=shop_id)

    session_revenue = sum(s.get('total', 0) for s in sessions)
    retail_revenue  = sum(s.get('total', 0) for s in retail_sales)

    by_table = {}
    for s in sessions:
        tn = s.get('table_name', 'Unknown')
        by_table[tn] = by_table.get(tn, 0) + s.get('total', 0)

    by_payment = {'cash': 0, 'transfer': 0, 'debt': 0}
    for s in sessions + retail_sales:
        pm = s.get('payment_method', 'cash') or 'cash'
        if pm in by_payment:
            by_payment[pm] += s.get('total', 0)

    item_sales = {}
    for s in sessions:
        for o in s.get('orders', []):
            n = o.get('name', '')
            item_sales[n] = item_sales.get(n, 0) + o.get('qty', 0)
    for s in retail_sales:
        for o in s.get('items', []):
            n = o.get('name', '')
            item_sales[n] = item_sales.get(n, 0) + o.get('qty', 0)

    return _ok({
        'total_revenue':    session_revenue + retail_revenue,
        'session_revenue':  session_revenue,
        'retail_revenue':   retail_revenue,
        'session_count':    len(sessions),
        'retail_count':     len(retail_sales),
        'by_table':   [{'name': k, 'revenue': v} for k, v in sorted(by_table.items(), key=lambda x: x[1], reverse=True)],
        'by_payment': by_payment,
        'top_items':  [{'name': k, 'qty': v} for k, v in sorted(item_sales.items(), key=lambda x: x[1], reverse=True)[:10]],
    })


@api_bp.route('/report/transactions')
def report_transactions():
    from models.session import SessionModel
    from models.retail_sale import RetailSaleModel
    from models.staff import StaffModel
    start, end = _parse_report_range()

    shop_id      = _effective_shop_id()
    sessions     = SessionModel().get_revenue_by_date(start, end, shop_id=shop_id)
    retail_sales = RetailSaleModel().get_by_date(start, end, shop_id=shop_id)
    staff_map    = {str(s['_id']): s.get('full_name', '?') for s in StaffModel().get_all(shop_id=shop_id)}

    txns = []
    for s in sessions:
        dur = None
        if s.get('start_time') and s.get('end_time'):
            mins = int((s['end_time'] - s['start_time']).total_seconds() / 60)
            dur = f"{mins // 60}g{mins % 60:02d}p"
        txns.append({
            '_id':     str(s['_id']),
            'type':    'bida',
            'time':    _iso(s['end_time']) if s.get('end_time') else None,
            'desc':    s.get('table_name', '?'),
            'duration': dur,
            'total':   s.get('total', 0),
            'subtotal': s.get('subtotal', 0),
            'discount': s.get('discount', 0),
            'payment': s.get('payment_method', ''),
            'staff':   staff_map.get(str(s.get('staff_id', '')), '—'),
            'note':    s.get('note', ''),
            'discount_reason': s.get('discount_reason', ''),
            'orders':  s.get('orders', []),
            'start_time': _iso(s['start_time']) if s.get('start_time') else None,
            'end_time':   _iso(s['end_time']) if s.get('end_time') else None,
            'combo_name': s.get('combo_name'),
            'combo_price': s.get('combo_price'),
            'events': [
                {**e, 'at': _iso(e['at']), 'paused_at': _iso(e['paused_at']) if e.get('paused_at') else None,
                 'old_start': _iso(e['old_start']) if e.get('old_start') else None,
                 'new_start': _iso(e['new_start']) if e.get('new_start') else None}
                for e in s.get('events', [])
            ],
        })
    for s in retail_sales:
        qty = sum(i.get('qty', 1) for i in s.get('items', []))
        txns.append({
            '_id':     str(s['_id']),
            'type':    'retail',
            'time':    _iso(s['created_at']) if s.get('created_at') else None,
            'desc':    f"Bán lẻ {qty} sản phẩm",
            'duration': None,
            'total':   s.get('total', 0),
            'subtotal': s.get('subtotal', s.get('total', 0)),
            'discount': s.get('discount', 0),
            'payment': s.get('payment_method', ''),
            'staff':   staff_map.get(str(s.get('staff_id', '')), '—'),
            'note':    s.get('debt_customer', ''),
            'orders':  s.get('items', []),
            'start_time': None,
            'end_time':   _iso(s['created_at']) if s.get('created_at') else None,
        })
    txns.sort(key=lambda x: x['time'] or '', reverse=True)
    return _ok({'transactions': txns})


@api_bp.route('/report/shifts')
def report_shifts():
    from models.shift import ShiftModel
    start, end = _parse_report_range()
    sm = ShiftModel()
    shop_id = _effective_shop_id()
    shift_q = {'$or': [
        {'checkout_at': {'$gte': start, '$lte': end}},
        {'checkin_at':  {'$gte': start, '$lte': end}, 'status': 'active'},
    ]}
    if shop_id:
        shift_q['shop_id'] = shop_id
    shifts = list(sm.col.find(shift_q).sort('checkin_at', -1))

    result = []
    for sh in shifts:
        ci = sh.get('checkin_at')
        co = sh.get('checkout_at')
        dur = None
        if ci and co:
            dur = int((co - ci).total_seconds() / 60)
        elif ci:
            dur = int((datetime.now(timezone.utc) - ci).total_seconds() / 60)
        result.append({
            'staff':       sh.get('staff_name', '?'),
            'checkin_at':  _iso(ci),
            'checkout_at': _iso(co),
            'duration_min': dur,
            'cash_start':  sh.get('cash_start', 0),
            'cash_end':    sh.get('cash_end', 0),
            'revenue':     sh.get('revenue', 0),
            'status':      sh.get('status', 'ended'),
        })
    return _ok({'shifts': result})


@api_bp.route('/report/hours')
def report_hours():
    from models.shift import ShiftModel
    start, end = _parse_report_range()
    sm = ShiftModel()
    shop_id = _effective_shop_id()
    hours_q = {'status': 'ended', 'checkout_at': {'$gte': start, '$lte': end}}
    if shop_id:
        hours_q['shop_id'] = shop_id
    shifts = list(sm.col.find(hours_q))

    by_staff = {}
    for sh in shifts:
        name = sh.get('staff_name', 'Unknown')
        ci, co = sh.get('checkin_at'), sh.get('checkout_at')
        mins = int((co - ci).total_seconds() / 60) if ci and co else 0
        if name not in by_staff:
            by_staff[name] = {'shifts': 0, 'duration_min': 0, 'revenue': 0}
        by_staff[name]['shifts']      += 1
        by_staff[name]['duration_min'] += mins
        by_staff[name]['revenue']      += sh.get('revenue', 0)

    result = sorted([{'name': k, **v} for k, v in by_staff.items()],
                    key=lambda x: x['duration_min'], reverse=True)
    return _ok({'staff_hours': result})


# ─── Pay Period ──────────────────────────────────────────────────────────────

@api_bp.route('/pay-period/last')
def pay_period_last():
    from models.pay_period import PayPeriodModel
    last = PayPeriodModel(shop_id=_shop_id()).get_last()
    if not last:
        return _ok({'last': None})
    return _ok({'last': _iso(last['closed_at'])})


@api_bp.route('/pay-period/close', methods=['POST'])
def pay_period_close():
    from models.pay_period import PayPeriodModel
    user = _user()
    if user.get('role') != 'admin':
        return _err('Chỉ admin', 403)
    PayPeriodModel(shop_id=_shop_id()).close(closed_by=user.get('full_name', 'admin'))
    return _ok()


@api_bp.route('/pay-period/config', methods=['GET', 'PUT'])
def pay_period_config():
    from models.pay_period import PayPeriodModel
    pm = PayPeriodModel(shop_id=_shop_id())
    if request.method == 'GET':
        cfg = pm.get_config()
        return _ok({'auto_enabled': cfg.get('auto_enabled', False), 'auto_day': cfg.get('auto_day', 1)})
    data = request.json or {}
    pm.set_config(data.get('auto_enabled', False), data.get('auto_day', 1))
    return _ok()


# ─── Admin: Tables ────────────────────────────────────────────────────────────

@api_bp.route('/admin/tables', methods=['GET', 'POST'])
def admin_tables():
    from models.table import TableModel
    tm = TableModel()
    shop_id = _shop_id()
    if request.method == 'GET':
        return _ok(tm.get_all(shop_id=shop_id))
    data = request.json or {}
    id = tm.create(
        name=data.get('name', ''),
        shop_id=shop_id,
        type=data.get('type', 'standard'),
        hourly_rate=data.get('hourly_rate', 0),
        special_hours=data.get('special_hours', []),
    )
    return _ok({'id': id})


@api_bp.route('/admin/tables/<id>', methods=['PUT', 'DELETE'])
def admin_table(id):
    from models.table import TableModel
    tm = TableModel()
    if request.method == 'DELETE':
        tm.delete(id)
        return _ok()
    data = request.json or {}
    tm.update(id, data)
    return _ok()


# ─── Menu (for staff) ─────────────────────────────────────────────────────────

@api_bp.route('/menu')
def get_menu():
    from models.menu_item import MenuItemModel
    from models.combo import ComboModel
    shop_id = _shop_id()
    return _ok({
        'menu':   MenuItemModel().get_all(shop_id=shop_id),
        'combos': ComboModel().get_all(shop_id=shop_id),
    })


# ─── Admin: Menu ──────────────────────────────────────────────────────────────

@api_bp.route('/admin/menu', methods=['GET', 'POST'])
def admin_menu():
    from models.menu_item import MenuItemModel
    mm = MenuItemModel()
    shop_id = _shop_id()
    if request.method == 'GET':
        return _ok(mm.get_all(shop_id=shop_id))
    data = request.json or {}
    id = mm.create(
        name=data.get('name', ''),
        price=data.get('price', 0),
        category=data.get('category', ''),
        stock=data.get('stock', 0),
        image_url=data.get('image_url', ''),
        sku=data.get('sku', ''),
        shop_id=shop_id,
    )
    return _ok({'id': id})


@api_bp.route('/admin/menu/<id>', methods=['PUT', 'DELETE'])
def admin_menu_item(id):
    from models.menu_item import MenuItemModel
    mm = MenuItemModel()
    if request.method == 'DELETE':
        mm.delete(id)
        return _ok()
    data = request.json or {}
    mm.update(id, data)
    return _ok()


# ─── Admin: Combos ────────────────────────────────────────────────────────────

@api_bp.route('/admin/combos', methods=['GET', 'POST'])
def admin_combos():
    from models.combo import ComboModel
    cm = ComboModel()
    shop_id = _shop_id()
    if request.method == 'GET':
        return _ok(cm.get_all(shop_id=shop_id))
    data = request.json or {}
    id = cm.create(data.get('name', ''), data.get('duration', 60), data.get('price', 0), data.get('description', ''), shop_id=shop_id)
    return _ok({'id': id})


@api_bp.route('/admin/combos/<id>', methods=['PUT', 'DELETE'])
def admin_combo(id):
    from models.combo import ComboModel
    cm = ComboModel()
    if request.method == 'DELETE':
        cm.delete(id)
        return _ok()
    data = request.json or {}
    cm.update(id, data)
    return _ok()


# ─── Admin: Users ─────────────────────────────────────────────────────────────

@api_bp.route('/admin/users', methods=['GET', 'POST'])
def admin_users():
    from models.staff import StaffModel
    sm = StaffModel()
    shop_id = _shop_id()
    if request.method == 'GET':
        return _ok(sm.get_all(shop_id=shop_id))
    data = request.json or {}
    id = sm.create(
        username=data.get('username', ''),
        password=data.get('password', ''),
        full_name=data.get('full_name', ''),
        role=data.get('role', 'staff'),
        commission_rate=data.get('commission_rate', 0),
        shop_id=shop_id,
    )
    return _ok({'id': id})


@api_bp.route('/admin/users/<id>', methods=['PUT', 'DELETE'])
def admin_user(id):
    from models.staff import StaffModel
    sm = StaffModel()
    if request.method == 'DELETE':
        sm.delete(id)
        return _ok()
    data = request.json or {}
    sm.update(id, data)
    return _ok()


# ─── Admin: Report ────────────────────────────────────────────────────────────

@api_bp.route('/admin/report')
def admin_report():
    return report()


# ─── Settings ─────────────────────────────────────────────────────────────────

@api_bp.route('/settings/shop', methods=['POST'])
def settings_shop():
    from models.settings_model import SettingsModel
    data = request.json or {}
    sm = SettingsModel(shop_id=_shop_id())
    for key in ['shop_name', 'shop_address', 'shop_phone', 'hourly_rate', 'low_stock_threshold', 'print_enabled']:
        if key in data:
            sm.set(key, data[key])
    SettingsModel.invalidate(shop_id=_shop_id())
    return _ok()


@api_bp.route('/inventory/low-stock')
def inventory_low_stock():
    """Returns items at or below the low-stock threshold."""
    from models.menu_item import MenuItemModel
    from models.settings_model import SettingsModel
    try:
        threshold = int(SettingsModel(shop_id=_shop_id()).get('low_stock_threshold', 5) or 5)
    except Exception:
        threshold = 5
    items = MenuItemModel().get_all(shop_id=_shop_id())
    low = [i for i in items if int(i.get('stock', 0)) <= threshold]
    low.sort(key=lambda i: int(i.get('stock', 0)))
    return _ok({'threshold': threshold, 'items': low})


@api_bp.route('/settings/permissions', methods=['POST'])
def settings_permissions():
    user = _user()
    if user.get('role') != 'admin':
        return _err('Chỉ admin được sửa quyền', 403)
    from models.settings_model import SettingsModel
    data = request.json or {}
    sm = SettingsModel()
    for key in ['staff_inv_in', 'staff_inv_out']:
        if key in data:
            sm.set(key, bool(data[key]))
    return _ok()


@api_bp.route('/settings/r2', methods=['POST'])
def settings_r2():
    from models.settings_model import SettingsModel
    data = request.json or {}
    sm = SettingsModel()
    for key in ['r2_account_id', 'r2_access_key', 'r2_secret_key', 'r2_bucket', 'r2_public_url']:
        if key in data:
            sm.set(key, data[key])
    return _ok()

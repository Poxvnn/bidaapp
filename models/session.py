from bson import ObjectId
from datetime import datetime, timezone
from database.connection import DatabaseConnection


class SessionModel:
    COLLECTION = 'sessions'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def get_active_by_table(self, table_id):
        return self.col.find_one({'table_id': ObjectId(table_id), 'status': 'active'})

    def get_all_active(self, shop_id=None):
        """Returns {str(table_id): session_doc} for active/paused sessions, optionally filtered by shop."""
        q = {'status': {'$in': ['active', 'paused']}}
        if shop_id:
            q['shop_id'] = shop_id
        return {str(s['table_id']): s for s in self.col.find(q)}

    def get_all_ended(self, start=None, end=None, shop_id=None):
        q = {'status': 'ended'}
        if start and end:
            q['end_time'] = {'$gte': start, '$lte': end}
        if shop_id:
            q['shop_id'] = shop_id
        return list(self.col.find(q).sort('end_time', -1))

    def create(self, table_id, table_name, session_type, combo_id=None, combo_name=None,
               combo_price=None, combo_duration_min=None, staff_id=None, shop_id=None, start_time=None):
        now = datetime.now(timezone.utc)
        start = start_time or now
        doc = {
            'table_id': ObjectId(table_id),
            'table_name': table_name,
            'start_time': start,
            'end_time': None,
            'type': session_type,
            'combo_id': ObjectId(combo_id) if combo_id else None,
            'combo_name': combo_name,
            'combo_price': combo_price,
            'combo_duration_min': combo_duration_min,
            'combo_start_time': start if session_type == 'combo' else None,
            'combo_history': [],
            'pre_combo_secs': 0,
            'paused_secs': 0,
            'paused_at': None,
            'orders': [],
            'subtotal': 0,
            'discount': 0,
            'total': 0,
            'payment_method': None,
            'staff_id': staff_id,
            'shop_id': shop_id,
            'status': 'active',
            'events': [],
        }
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def update(self, id, data):
        self.col.update_one({'_id': ObjectId(id)}, {'$set': data})

    def add_order(self, id, item):
        self.col.update_one(
            {'_id': ObjectId(id)},
            {'$push': {'orders': item}}
        )

    def end_session(self, id, subtotal, discount, total, payment_method, note='',
                    shift_id=None, cash_amount=None, transfer_amount=None, discount_reason=''):
        fields = {
            'end_time': datetime.now(timezone.utc),
            'subtotal': subtotal,
            'discount': discount,
            'discount_reason': discount_reason,
            'total': total,
            'payment_method': payment_method,
            'note': note,
            'status': 'ended',
        }
        if shift_id:
            fields['shift_id'] = ObjectId(shift_id)
        if payment_method == 'mixed':
            fields['cash_amount'] = int(cash_amount or 0)
            fields['transfer_amount'] = int(transfer_amount or 0)
        self.col.update_one({'_id': ObjectId(id)}, {'$set': fields})

    def pause_session(self, id):
        now = datetime.now(timezone.utc)
        self.col.update_one({'_id': ObjectId(id)}, {
            '$set': {'paused_at': now, 'status': 'paused'},
            '$push': {'events': {'type': 'pause', 'at': now}},
        })

    def resume_session(self, id):
        now = datetime.now(timezone.utc)
        sess = self.get_by_id(id)
        if not sess or not sess.get('paused_at'):
            return
        paused_at = sess['paused_at']
        if paused_at.tzinfo is None:
            paused_at = paused_at.replace(tzinfo=timezone.utc)
        extra = int((now - paused_at).total_seconds())
        new_paused_secs = int(sess.get('paused_secs', 0)) + extra
        self.col.update_one({'_id': ObjectId(id)}, {
            '$set': {'paused_at': None, 'paused_secs': new_paused_secs, 'status': 'active'},
            '$push': {'events': {'type': 'resume', 'at': now, 'paused_at': paused_at, 'secs': extra}},
        })

    def get_by_shift(self, shift_id):
        return list(self.col.find({'shift_id': ObjectId(shift_id), 'status': 'ended'}))

    def get_revenue_by_date(self, start, end, shop_id=None):
        q = {'status': 'ended', 'end_time': {'$gte': start, '$lte': end}}
        if shop_id:
            q['shop_id'] = shop_id
        return list(self.col.find(q))

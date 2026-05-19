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

    def get_all_active(self):
        """Returns {str(table_id): session_doc} for all currently-active sessions (1 query, no N+1)."""
        return {str(s['table_id']): s for s in self.col.find({'status': 'active'})}

    def get_all_ended(self, start=None, end=None):
        q = {'status': 'ended'}
        if start and end:
            q['end_time'] = {'$gte': start, '$lte': end}
        return list(self.col.find(q).sort('end_time', -1))

    def create(self, table_id, table_name, session_type, combo_id=None, combo_name=None,
               combo_price=None, combo_duration_min=None, staff_id=None):
        now = datetime.now(timezone.utc)
        doc = {
            'table_id': ObjectId(table_id),
            'table_name': table_name,
            'start_time': now,
            'end_time': None,
            'type': session_type,
            'combo_id': ObjectId(combo_id) if combo_id else None,
            'combo_name': combo_name,
            'combo_price': combo_price,
            'combo_duration_min': combo_duration_min,
            'combo_start_time': now if session_type == 'combo' else None,
            'pre_combo_secs': 0,
            'orders': [],
            'subtotal': 0,
            'discount': 0,
            'total': 0,
            'payment_method': None,
            'staff_id': staff_id,
            'status': 'active',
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
                    shift_id=None, cash_amount=None, transfer_amount=None):
        fields = {
            'end_time': datetime.now(timezone.utc),
            'subtotal': subtotal,
            'discount': discount,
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

    def get_by_shift(self, shift_id):
        return list(self.col.find({'shift_id': ObjectId(shift_id), 'status': 'ended'}))

    def get_revenue_by_date(self, start, end):
        return list(self.col.find({
            'status': 'ended',
            'end_time': {'$gte': start, '$lte': end}
        }))

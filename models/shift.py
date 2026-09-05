from bson import ObjectId
from datetime import datetime, timezone
from database.connection import DatabaseConnection


class ShiftModel:
    COLLECTION = 'shifts'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_active(self, staff_id):
        return self.col.find_one({'staff_id': staff_id, 'status': 'active'})

    def get_history(self, staff_id=None, shop_id=None, limit=20):
        q = {'status': 'ended'}
        if staff_id:
            q['staff_id'] = staff_id
        if shop_id:
            q['shop_id'] = shop_id
        return list(self.col.find(q).sort('checkin_at', -1).limit(limit))

    def checkin(self, staff_id, staff_name, cash_start, shop_id=None):
        doc = {
            'staff_id': staff_id,
            'staff_name': staff_name,
            'checkin_at': datetime.now(timezone.utc),
            'checkout_at': None,
            'cash_start': int(cash_start),
            'cash_end': 0,
            'revenue': 0,
            'shop_id': shop_id,
            'status': 'active',
        }
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def checkout(self, id, cash_end, revenue, expected_cash=0, shortage=0, shortage_reason=''):
        self.col.update_one(
            {'_id': ObjectId(id)},
            {'$set': {
                'checkout_at': datetime.now(timezone.utc),
                'cash_end': int(cash_end),
                'expected_cash': int(expected_cash),
                'cash_shortage': int(shortage),
                'shortage_reason': shortage_reason,
                'revenue': int(revenue),
                'status': 'ended',
            }}
        )

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def get_summary(self, shift_id):
        """Returns cash_revenue, transfer_revenue, items_sold, items_remaining for a shift."""
        from models.session import SessionModel
        from models.retail_sale import RetailSaleModel
        from models.menu_item import MenuItemModel

        sessions = SessionModel().get_by_shift(shift_id)
        retail   = RetailSaleModel().get_by_shift(shift_id)

        cash_rev = 0
        transfer_rev = 0
        for doc in sessions + retail:
            pm = doc.get('payment_method', 'cash')
            total = doc.get('total', 0)
            if pm == 'cash':
                cash_rev += total
            elif pm == 'transfer':
                transfer_rev += total
            elif pm == 'mixed':
                cash_rev += doc.get('cash_amount', 0)
                transfer_rev += doc.get('transfer_amount', 0)

        items_sold = sum(o.get('qty', 0) for s in sessions for o in s.get('orders', []))
        items_sold += sum(i.get('qty', 1) for r in retail for i in r.get('items', []))

        items_remaining = sum(m.get('stock', 0) for m in MenuItemModel().get_all())

        revenue = sum(d.get('total', 0) for d in sessions + retail)
        return {
            'cash_revenue':     cash_rev,
            'transfer_revenue': transfer_rev,
            'items_sold':       items_sold,
            'items_remaining':  items_remaining,
            'revenue':          revenue,
            'session_count':    len(sessions),
            'retail_count':     len(retail),
        }

    def get_hours_since_period(self, staff_id, period_start):
        """Total minutes worked since last pay period close."""
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)
        shifts = list(self.col.find({
            'staff_id': staff_id,
            '$or': [
                {'checkin_at': {'$gte': period_start}},
                {'checkout_at': {'$gte': period_start}},
            ]
        }))
        def _tz(dt):
            return dt.replace(tzinfo=timezone.utc) if dt and dt.tzinfo is None else dt

        if period_start and period_start.tzinfo is None:
            period_start = period_start.replace(tzinfo=timezone.utc)

        total_min = 0
        for sh in shifts:
            ci = _tz(sh.get('checkin_at'))
            if not ci:
                continue
            co = _tz(sh.get('checkout_at')) or now
            start = max(ci, period_start)
            total_min += max(0, int((co - start).total_seconds() / 60))
        return total_min

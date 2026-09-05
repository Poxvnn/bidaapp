from bson import ObjectId
from datetime import datetime, timezone
from database.connection import DatabaseConnection


class PayPeriodModel:
    COLLECTION = 'pay_periods'

    def __init__(self, shop_id=None):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]
        self.cfg_col = DatabaseConnection.get_instance().db['settings']
        self.shop_id = ObjectId(shop_id) if shop_id and not isinstance(shop_id, ObjectId) else shop_id

    def get_last(self):
        q = {'shop_id': self.shop_id} if self.shop_id else {}
        return self.col.find_one(q, sort=[('closed_at', -1)])

    def close(self, closed_by='system'):
        doc = {'closed_at': datetime.now(timezone.utc), 'closed_by': closed_by}
        if self.shop_id:
            doc['shop_id'] = self.shop_id
        return str(self.col.insert_one(doc).inserted_id)

    def get_config(self):
        q = {'key': 'pay_period_config'}
        if self.shop_id:
            q['shop_id'] = self.shop_id
        cfg = self.cfg_col.find_one(q)
        return cfg if cfg else {'auto_enabled': False, 'auto_day': 1}

    def set_config(self, auto_enabled, auto_day):
        q = {'key': 'pay_period_config'}
        if self.shop_id:
            q['shop_id'] = self.shop_id
        update = {'$set': {'auto_enabled': bool(auto_enabled), 'auto_day': int(auto_day)}}
        if self.shop_id:
            update['$set']['shop_id'] = self.shop_id
        self.cfg_col.update_one(q, update, upsert=True)

    def check_and_auto_close(self):
        """Called on each request. Returns True if auto-close was triggered."""
        from datetime import timedelta
        TZ7 = timezone(timedelta(hours=7))
        cfg = self.get_config()
        if not cfg.get('auto_enabled'):
            return False
        auto_day = int(cfg.get('auto_day', 1))
        now_vn = datetime.now(TZ7)
        if now_vn.day < auto_day:
            return False
        period_start = now_vn.replace(day=auto_day, hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
        last = self.get_last()
        if last and last['closed_at'] >= period_start:
            return False
        self.close('auto')
        return True

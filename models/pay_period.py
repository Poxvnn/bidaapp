from bson import ObjectId
from datetime import datetime, timezone
from database.connection import DatabaseConnection


class PayPeriodModel:
    COLLECTION = 'pay_periods'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]
        self.cfg_col = DatabaseConnection.get_instance().db['settings']

    def get_last(self):
        return self.col.find_one({}, sort=[('closed_at', -1)])

    def close(self, closed_by='system'):
        doc = {'closed_at': datetime.now(timezone.utc), 'closed_by': closed_by}
        return str(self.col.insert_one(doc).inserted_id)

    def get_config(self):
        cfg = self.cfg_col.find_one({'key': 'pay_period_config'})
        return cfg if cfg else {'auto_enabled': False, 'auto_day': 1}

    def set_config(self, auto_enabled, auto_day):
        self.cfg_col.update_one(
            {'key': 'pay_period_config'},
            {'$set': {'auto_enabled': bool(auto_enabled), 'auto_day': int(auto_day)}},
            upsert=True
        )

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
        # Most recent occurrence of auto_day this month
        period_start = now_vn.replace(day=auto_day, hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
        last = self.get_last()
        if last and last['closed_at'] >= period_start:
            return False
        self.close('auto')
        return True

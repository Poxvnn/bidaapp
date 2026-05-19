import time
from database.connection import DatabaseConnection


class SettingsModel:
    COLLECTION = 'settings'

    # In-process cache: settings rarely change but get read on every request
    _cache = {}
    _cache_ts = 0.0
    _CACHE_TTL = 60  # seconds

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def _ensure_cache(self):
        if time.time() - SettingsModel._cache_ts > SettingsModel._CACHE_TTL:
            # Some legacy docs may be missing 'key' or 'value' — skip those silently
            SettingsModel._cache = {
                d['key']: d.get('value')
                for d in self.col.find()
                if 'key' in d
            }
            SettingsModel._cache_ts = time.time()

    def get(self, key, default=None):
        self._ensure_cache()
        return SettingsModel._cache.get(key, default)

    def set(self, key, value):
        self.col.update_one({'key': key}, {'$set': {'key': key, 'value': value}}, upsert=True)
        SettingsModel._cache[key] = value  # update local cache immediately

    def get_all(self):
        self._ensure_cache()
        return dict(SettingsModel._cache)

    @classmethod
    def invalidate(cls):
        cls._cache_ts = 0.0

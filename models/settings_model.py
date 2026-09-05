import time
from bson import ObjectId
from database.connection import DatabaseConnection


class SettingsModel:
    COLLECTION = 'settings'

    # Per-shop cache: { shop_id_str -> {key: value} }
    _cache = {}
    _cache_ts = {}
    _CACHE_TTL = 60  # seconds

    def __init__(self, shop_id=None):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]
        # Accept ObjectId or string; None = global (no shop scope)
        self.shop_id = ObjectId(shop_id) if shop_id and not isinstance(shop_id, ObjectId) else shop_id
        self._cache_key = str(self.shop_id) if self.shop_id else '__global__'

    def _ensure_cache(self):
        ts = SettingsModel._cache_ts.get(self._cache_key, 0.0)
        if time.time() - ts > SettingsModel._CACHE_TTL:
            q = {'shop_id': self.shop_id} if self.shop_id else {'shop_id': {'$exists': False}}
            SettingsModel._cache[self._cache_key] = {
                d['key']: d.get('value')
                for d in self.col.find(q)
                if 'key' in d
            }
            SettingsModel._cache_ts[self._cache_key] = time.time()

    def get(self, key, default=None):
        self._ensure_cache()
        val = SettingsModel._cache.get(self._cache_key, {}).get(key)
        # Fallback to global settings when shop-specific key not found
        if val is None and self.shop_id:
            global_cache = SettingsModel._cache.get('__global__')
            if global_cache is None:
                SettingsModel('__global__-probe')._load_global()
                global_cache = SettingsModel._cache.get('__global__', {})
            val = global_cache.get(key)
        return val if val is not None else default

    def _load_global(self):
        SettingsModel._cache['__global__'] = {
            d['key']: d.get('value')
            for d in self.col.find({'shop_id': {'$exists': False}})
            if 'key' in d
        }
        SettingsModel._cache_ts['__global__'] = time.time()

    def set(self, key, value):
        q = {'key': key, 'shop_id': self.shop_id} if self.shop_id else {'key': key, 'shop_id': {'$exists': False}}
        update = {'$set': {'key': key, 'value': value}}
        if self.shop_id:
            update['$set']['shop_id'] = self.shop_id
        self.col.update_one(q, update, upsert=True)
        cache = SettingsModel._cache.setdefault(self._cache_key, {})
        cache[key] = value

    def get_all(self):
        self._ensure_cache()
        return dict(SettingsModel._cache.get(self._cache_key, {}))

    @classmethod
    def invalidate(cls, shop_id=None):
        key = str(shop_id) if shop_id else '__global__'
        cls._cache_ts[key] = 0.0

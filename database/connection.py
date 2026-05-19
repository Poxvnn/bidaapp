from pymongo import MongoClient
import config


class DatabaseConnection:
    _instance = None

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            # Tuned for remote MongoDB (high-latency link):
            # - large connection pool to avoid reconnect cost
            # - zlib compression to cut payload over the wire
            # - generous server-selection timeout to prevent stalls on transient hiccups
            client = MongoClient(
                config.MONGO_URI,
                maxPoolSize=50,
                minPoolSize=5,
                maxIdleTimeMS=120000,
                serverSelectionTimeoutMS=8000,
                connectTimeoutMS=8000,
                socketTimeoutMS=15000,
                compressors='zlib',
                zlibCompressionLevel=6,
                retryWrites=True,
                appname='bida-manager',
            )
            inst = cls.__new__(cls)
            inst.client = client
            inst.db = client[config.DB_NAME]
            cls._instance = inst
        return cls._instance

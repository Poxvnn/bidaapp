from bson import ObjectId
from database.connection import DatabaseConnection
import bcrypt


class StaffModel:
    COLLECTION = 'staff'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_all(self):
        return list(self.col.find({}, {'password_hash': 0}).sort('full_name', 1))

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def get_by_username(self, username):
        return self.col.find_one({'username': username})

    def create(self, username, password, full_name, role='staff', commission_rate=0.0):
        pw_hash = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
        doc = {
            'username': username,
            'password_hash': pw_hash,
            'full_name': full_name,
            'role': role,
            'commission_rate': float(commission_rate),
        }
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def update(self, id, data):
        if 'password' in data and data['password']:
            data['password_hash'] = bcrypt.hashpw(
                data.pop('password').encode(), bcrypt.gensalt()
            ).decode()
        else:
            data.pop('password', None)
        if 'commission_rate' in data:
            data['commission_rate'] = float(data['commission_rate'])
        self.col.update_one({'_id': ObjectId(id)}, {'$set': data})

    def delete(self, id):
        self.col.delete_one({'_id': ObjectId(id)})

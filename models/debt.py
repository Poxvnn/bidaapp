from bson import ObjectId
from datetime import datetime, timezone
from database.connection import DatabaseConnection


class DebtModel:
    COLLECTION = 'debts'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def get_all(self, status=None, shop_id=None):
        q = {}
        if status and status != 'all':
            q['status'] = status
        if shop_id:
            q['shop_id'] = shop_id
        return list(self.col.find(q).sort('created_at', -1))

    def get_by_id(self, id):
        return self.col.find_one({'_id': ObjectId(id)})

    def create(self, customer_name, phone, amount, note='', created_by=None, shop_id=None):
        amount = int(amount)
        doc = {
            'customer_name': customer_name,
            'phone': phone,
            'amount': amount,
            'paid': 0,
            'remaining': amount,
            'status': 'unpaid',
            'note': note,
            'created_by': created_by,
            'shop_id': shop_id,
            'created_at': datetime.now(timezone.utc),
            'updated_at': datetime.now(timezone.utc),
            'payments': [],
        }
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def pay(self, id, pay_amount, note=''):
        debt = self.get_by_id(id)
        if not debt:
            return None
        pay_amount = int(pay_amount)
        new_paid = debt['paid'] + pay_amount
        new_remaining = debt['amount'] - new_paid
        status = 'paid' if new_remaining <= 0 else 'partial'
        payment = {
            'amount': pay_amount,
            'note': note,
            'paid_at': datetime.now(timezone.utc),
        }
        self.col.update_one(
            {'_id': ObjectId(id)},
            {'$set': {
                'paid': new_paid,
                'remaining': max(0, new_remaining),
                'status': status,
                'updated_at': datetime.now(timezone.utc),
            }, '$push': {'payments': payment}}
        )
        return self.get_by_id(id)

    def delete(self, id):
        self.col.delete_one({'_id': ObjectId(id)})

    def get_stats(self, shop_id=None):
        pipeline = []
        if shop_id:
            pipeline.append({'$match': {'shop_id': shop_id}})
        pipeline.append({'$group': {
                '_id': None,
                'total_amount': {'$sum': '$amount'},
                'total_remaining': {'$sum': '$remaining'},
                'total_paid': {'$sum': '$paid'},
                'count_unpaid': {'$sum': {'$cond': [{'$eq': ['$status', 'unpaid']}, 1, 0]}},
                'count_partial': {'$sum': {'$cond': [{'$eq': ['$status', 'partial']}, 1, 0]}},
                'count_paid': {'$sum': {'$cond': [{'$eq': ['$status', 'paid']}, 1, 0]}},
            }})
        result = list(self.col.aggregate(pipeline))
        return result[0] if result else {
            'total_amount': 0, 'total_remaining': 0, 'total_paid': 0,
            'count_unpaid': 0, 'count_partial': 0, 'count_paid': 0
        }

    def get_top_debtors(self, limit=20, shop_id=None):
        q = {'status': {'$in': ['unpaid', 'partial']}}
        if shop_id:
            q['shop_id'] = shop_id
        return list(self.col.find(
            q,
            {'customer_name': 1, 'phone': 1, 'remaining': 1, 'amount': 1, 'paid': 1}
        ).sort('remaining', -1).limit(limit))

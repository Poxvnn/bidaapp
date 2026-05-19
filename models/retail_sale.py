from bson import ObjectId
from datetime import datetime, timezone
from database.connection import DatabaseConnection


class RetailSaleModel:
    COLLECTION = 'retail_sales'

    def __init__(self):
        self.col = DatabaseConnection.get_instance().db[self.COLLECTION]

    def create(self, items, subtotal, discount, total, payment_method, staff_id,
               debt_customer='', debt_phone='', shift_id=None,
               cash_amount=None, transfer_amount=None):
        doc = {
            'items': items,
            'subtotal': int(subtotal),
            'discount': int(discount),
            'total': int(total),
            'payment_method': payment_method,
            'staff_id': staff_id,
            'debt_customer': debt_customer,
            'debt_phone': debt_phone,
            'created_at': datetime.now(timezone.utc),
        }
        if shift_id:
            from bson import ObjectId
            doc['shift_id'] = ObjectId(shift_id)
        if payment_method == 'mixed':
            doc['cash_amount'] = int(cash_amount or 0)
            doc['transfer_amount'] = int(transfer_amount or 0)
        result = self.col.insert_one(doc)
        return str(result.inserted_id)

    def get_by_shift(self, shift_id):
        from bson import ObjectId
        return list(self.col.find({'shift_id': ObjectId(shift_id)}))

    def get_by_date(self, start, end):
        return list(self.col.find({
            'created_at': {'$gte': start, '$lte': end}
        }).sort('created_at', -1))

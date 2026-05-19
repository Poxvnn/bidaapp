import bcrypt
from models.staff import StaffModel


class AuthService:
    def __init__(self):
        self.staff_model = StaffModel()

    def verify(self, username, password):
        staff = self.staff_model.get_by_username(username)
        if not staff:
            return None
        pw_hash = staff.get('password_hash', '')
        if isinstance(pw_hash, str):
            pw_hash = pw_hash.encode()
        if bcrypt.checkpw(password.encode(), pw_hash):
            return staff
        return None

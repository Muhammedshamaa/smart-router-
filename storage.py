"""التخزين المحلي: قاعدة الإعدادات + الخزنة المشفرة.

- كل الملفات بتتحفظ في مجلد بيانات التطبيق (على الأندرويد: FLET_APP_STORAGE_DATA).
- الكتابة ذرّية (ملف مؤقت ثم os.replace) فمفيش ملف يتلف لو التطبيق اتقفل فجأة.
- لو ملف الإعدادات اتلف بيتنقل لنسخة .corrupt بدل ما يتمسح بصمت.
- الخزنة: مفتاح مشتق من باسورد رئيسي (scrypt) + AES-256-GCM.
"""

import functools
import json
import os
import shutil
import threading
import time

from Crypto.Cipher import AES
from Crypto.Protocol.KDF import scrypt
from Crypto.Random import get_random_bytes

APP_DIR_NAME = "smart_router_manager"
DEVICES_DB_FILE = "devices_db.json"
VAULT_FILE = "isp_vault.enc"

_VAULT_MAGIC = b"SRV2"
_SALT_LEN = 16
_NONCE_LEN = 12
_TAG_LEN = 16
_SCRYPT_N = 2 ** 14
_SCRYPT_R = 8
_SCRYPT_P = 1

# مفتاح النسخة القديمة (كان مكتوب في الكود) — بنستخدمه فقط لقراءة الخزنة القديمة وترقيتها.
_LEGACY_SECRET = "VR600_Local_Vault_Key"

_db_lock = threading.RLock()


# ==========================================
# المسارات
# ==========================================
@functools.lru_cache(maxsize=4)
def _resolve_dir(env_value) -> str:
    base = env_value or os.path.join(os.path.expanduser("~"), "." + APP_DIR_NAME)
    try:
        os.makedirs(base, exist_ok=True)
        probe = os.path.join(base, ".write_test")
        with open(probe, "w", encoding="utf-8") as f:
            f.write("ok")
        os.remove(probe)
        return base
    except OSError:
        # آخر حل: مجلد مؤقت حتى لا يقع التطبيق
        import tempfile

        fallback = os.path.join(tempfile.gettempdir(), APP_DIR_NAME)
        os.makedirs(fallback, exist_ok=True)
        return fallback


def data_dir() -> str:
    """مجلد بيانات التطبيق (قابل للكتابة ودائم). على الأندرويد: FLET_APP_STORAGE_DATA."""
    return _resolve_dir(os.environ.get("FLET_APP_STORAGE_DATA"))


def _path(name: str) -> str:
    return os.path.join(data_dir(), name)


def migrate_legacy_files() -> None:
    """لو فيه ملفات من النسخة القديمة في مجلد التشغيل، ننقلها لمجلد البيانات مرة واحدة."""
    for name in (DEVICES_DB_FILE, VAULT_FILE):
        old = os.path.join(os.getcwd(), name)
        new = _path(name)
        try:
            if os.path.isfile(old) and not os.path.exists(new):
                shutil.copy2(old, new)
        except OSError:
            pass


def _atomic_write(path: str, data: bytes) -> None:
    tmp = f"{path}.tmp"
    with open(tmp, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


# ==========================================
# قاعدة الإعدادات والأجهزة
# ==========================================
def _default_db() -> dict:
    return {"lang": "ar", "global_speed": 30, "devices": {}, "last": {"brand": "tplink", "url": ""}, "ssid": {}}


def _normalize_db(data) -> dict:
    base = _default_db()
    if not isinstance(data, dict):
        return base
    base.update({k: v for k, v in data.items() if k in base})
    if not isinstance(base["devices"], dict):
        base["devices"] = {}
    if not isinstance(base["last"], dict):
        base["last"] = {"brand": "tplink", "url": ""}
    if not isinstance(base["ssid"], dict):
        base["ssid"] = {}
    # النسخة القديمة كانت بتخزن باسوردات الواي فاي بنص صريح — نحتفظ بأسماء الشبكات فقط.
    legacy_wifi = data.get("wifi")
    if isinstance(legacy_wifi, dict):
        if legacy_wifi.get("ssid_2g"):
            base["ssid"].setdefault("2g", str(legacy_wifi["ssid_2g"]))
        if legacy_wifi.get("ssid_5g"):
            base["ssid"].setdefault("5g", str(legacy_wifi["ssid_5g"]))
    base["devices"] = _normalize_devices(base["devices"])
    if base["lang"] not in ("ar", "en"):
        base["lang"] = "ar"
    try:
        base["global_speed"] = int(base["global_speed"])
    except (TypeError, ValueError):
        base["global_speed"] = 30
    return base


_JUNK_NAMES = ("unknown", "network device")


def _normalize_devices(devices: dict) -> dict:
    """يوحّد شكل سجل الأجهزة (يشمل ترحيل بيانات النسخة القديمة)."""
    out = {}
    for key, entry in devices.items():
        if not isinstance(entry, dict):
            continue
        mac = normalize_mac(entry.get("mac") or key)
        if not mac:
            continue
        name = str(entry.get("name") or "").strip()
        if name.lower() in _JUNK_NAMES:
            name = ""
        prio = entry.get("priority")
        if prio not in ("low", "medium", "high"):
            prio = "high" if entry.get("high_priority") else "medium"
        out[mac] = {
            "name": name,
            "ip": str(entry.get("ip") or ""),
            "mac": mac,
            "blocked": bool(entry.get("blocked", False)),
            "priority": prio,
            "online": bool(entry.get("online", False)),
        }
    return out


def load_db() -> dict:
    with _db_lock:
        path = _path(DEVICES_DB_FILE)
        if not os.path.exists(path):
            return _default_db()
        try:
            with open(path, "r", encoding="utf-8") as f:
                return _normalize_db(json.load(f))
        except (json.JSONDecodeError, UnicodeDecodeError):
            # ملف تالف: نحتفظ بنسخة منه بدل ما نضيعه
            try:
                os.replace(path, f"{path}.corrupt-{int(time.time())}")
            except OSError:
                pass
            return _default_db()
        except OSError:
            return _default_db()


def save_db(data: dict) -> None:
    with _db_lock:
        payload = json.dumps(_normalize_db(data), ensure_ascii=False, indent=2).encode("utf-8")
        _atomic_write(_path(DEVICES_DB_FILE), payload)


def update_db(mutator) -> dict:
    """قراءة → تعديل → حفظ بشكل آمن بين الخيوط."""
    with _db_lock:
        db = load_db()
        mutator(db)
        save_db(db)
        return db


def sync_devices(live_devices) -> dict:
    """يدمج الأجهزة الحالية مع السجل المحلي ويرجع القاعدة المحدّثة."""

    def _mut(db: dict) -> None:
        live_macs = set()
        for dev in live_devices:
            mac = normalize_mac(dev.macaddr)
            if not mac:
                continue
            live_macs.add(mac)
            name = (dev.hostname or "").strip()
            if not name or name.lower() in ("unknown", "network device"):
                name = ""
            entry = db["devices"].get(mac)
            if entry is None:
                db["devices"][mac] = {
                    "name": name,
                    "ip": str(dev.ipaddr),
                    "mac": mac,
                    "blocked": False,
                    "priority": "medium",
                    "online": True,
                }
            else:
                if name:
                    entry["name"] = name
                entry["ip"] = str(dev.ipaddr)
                entry["online"] = True
        for mac, entry in db["devices"].items():
            if mac not in live_macs:
                entry["online"] = False

    return update_db(_mut)


def normalize_mac(mac) -> str:
    return str(mac or "").strip().upper().replace("-", ":")


# ==========================================
# الخزنة المشفرة
# ==========================================
class VaultError(Exception):
    """باسورد خطأ أو ملف تالف."""


def vault_format() -> str:
    """none | v2 | legacy"""
    path = _path(VAULT_FILE)
    if not os.path.exists(path):
        return "none"
    try:
        with open(path, "rb") as f:
            head = f.read(len(_VAULT_MAGIC))
    except OSError:
        return "none"
    return "v2" if head == _VAULT_MAGIC else "legacy"


def _derive_key(password: str, salt: bytes) -> bytes:
    return scrypt(password.encode("utf-8"), salt, 32, N=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P)


def save_vault(password: str, data: dict) -> None:
    salt = get_random_bytes(_SALT_LEN)
    nonce = get_random_bytes(_NONCE_LEN)
    cipher = AES.new(_derive_key(password, salt), AES.MODE_GCM, nonce=nonce)
    ct, tag = cipher.encrypt_and_digest(json.dumps(data, ensure_ascii=False).encode("utf-8"))
    _atomic_write(_path(VAULT_FILE), _VAULT_MAGIC + salt + nonce + tag + ct)


def load_vault(password: str) -> dict:
    try:
        with open(_path(VAULT_FILE), "rb") as f:
            raw = f.read()
    except OSError as ex:
        raise VaultError("unreadable") from ex
    head = len(_VAULT_MAGIC)
    if raw[:head] != _VAULT_MAGIC or len(raw) < head + _SALT_LEN + _NONCE_LEN + _TAG_LEN:
        raise VaultError("corrupt")
    salt = raw[head: head + _SALT_LEN]
    nonce = raw[head + _SALT_LEN: head + _SALT_LEN + _NONCE_LEN]
    tag = raw[head + _SALT_LEN + _NONCE_LEN: head + _SALT_LEN + _NONCE_LEN + _TAG_LEN]
    ct = raw[head + _SALT_LEN + _NONCE_LEN + _TAG_LEN:]
    try:
        cipher = AES.new(_derive_key(password, salt), AES.MODE_GCM, nonce=nonce)
        plain = cipher.decrypt_and_verify(ct, tag)
        data = json.loads(plain.decode("utf-8"))
    except (ValueError, KeyError, UnicodeDecodeError) as ex:
        raise VaultError("wrong_password") from ex
    return data if isinstance(data, dict) else {}


def load_legacy_vault() -> dict:
    """قراءة الخزنة القديمة (AES-CBC بمفتاح ثابت) لترقيتها."""
    import hashlib

    from Crypto.Util.Padding import unpad

    try:
        with open(_path(VAULT_FILE), "rb") as f:
            raw = f.read()
        iv, ct = raw[:16], raw[16:]
        key = hashlib.sha256(_LEGACY_SECRET.encode()).digest()
        plain = unpad(AES.new(key, AES.MODE_CBC, iv).decrypt(ct), AES.block_size)
        data = json.loads(plain.decode("utf-8"))
    except (OSError, ValueError, KeyError, UnicodeDecodeError) as ex:
        raise VaultError("corrupt") from ex
    return data if isinstance(data, dict) else {}


def reset_vault() -> None:
    """يحتفظ بنسخة من الملف القديم باسم .bak بدل ما يمسحه نهائياً."""
    path = _path(VAULT_FILE)
    if os.path.exists(path):
        os.replace(path, f"{path}.bak-{int(time.time())}")


def empty_vault() -> dict:
    return {"isp_user": "", "isp_pass": "", "notes": ""}

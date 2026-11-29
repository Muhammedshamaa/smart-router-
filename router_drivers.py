"""محركات الراوتر.

كل محرك بيعرّف `capabilities` عشان الواجهة تعرض الميزات المدعومة بس.
كل نداء للراوتر محمي بقفل (Lock) لأن جلسة الراوتر لا تتحمل طلبات متوازية،
وأي خطأ بيتحول لـ RouterError بنوع واضح (network / auth / unsupported / router / input / other).
"""

import re
import socket
import struct
import subprocess
import threading
from dataclasses import dataclass, field
from typing import List, Optional
from urllib.parse import urlparse

import requests
from tplinkrouterc6u import (
    AuthorizeError,
    ClientError,
    ClientException,
    TplinkRouterProvider,
)

CAP_WIFI = "wifi"
CAP_BLOCK = "block"
CAP_SPEED = "speed"
CAP_PRIORITY = "priority"
CAP_TRAFFIC = "traffic"
CAP_DSL = "dsl"
CAP_IPV4 = "ipv4"
CAP_REBOOT = "reboot"

_ZERO_MAC = "00:00:00:00:00:00"
_BROADCAST_MAC = "FF:FF:FF:FF:FF:FF"


class RouterError(Exception):
    """kind: network | auth | unsupported | router | input | other"""

    def __init__(self, kind: str, detail: str = ""):
        super().__init__(detail or kind)
        self.kind = kind
        self.detail = detail


# ==========================================
# نماذج بيانات موحدة لكل أنواع الراوترات
# ==========================================
@dataclass
class UnifiedDevice:
    hostname: str
    ipaddr: str
    macaddr: str


@dataclass
class UnifiedStatus:
    clients_total: int = 0
    wifi_2g_enable: bool = True
    wifi_5g_enable: bool = True
    devices: List[UnifiedDevice] = field(default_factory=list)


@dataclass
class UnifiedIPv4:
    wan_ipv4_ipaddr: str = "-"
    wan_ipv4_pridns: str = "-"
    wan_ipv4_snddns: str = "-"


# ==========================================
# أدوات الشبكة
# ==========================================
def normalize_url(url: str) -> str:
    url = (url or "").strip()
    if not url:
        raise RouterError("input", "empty url")
    if "://" not in url:
        url = "http://" + url
    parsed = urlparse(url)
    if not parsed.hostname:
        raise RouterError("input", "bad url")
    return url.rstrip("/")


def get_local_ip() -> Optional[str]:
    """عنوان هذا الجهاز على الشبكة المحلية (بدون إرسال أي بيانات فعلية)."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.settimeout(1)
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        return ip if ip and not ip.startswith("127.") else None
    except OSError:
        return None
    finally:
        sock.close()


def guess_gateway() -> Optional[str]:
    """تخمين عنوان الراوتر (البوابة الافتراضية) لتعبئته تلقائياً."""
    try:
        with open("/proc/net/route", "r", encoding="utf-8") as f:
            next(f, None)
            for line in f:
                parts = line.split()
                if len(parts) >= 4 and parts[1] == "00000000" and int(parts[3], 16) & 2:
                    return socket.inet_ntoa(struct.pack("<L", int(parts[2], 16)))
    except (OSError, ValueError, struct.error):
        pass
    ip = get_local_ip()
    if ip and ip.count(".") == 3:
        return ".".join(ip.split(".")[:3] + ["1"])
    return None


def _convert_error(ex: Exception) -> RouterError:
    if isinstance(ex, RouterError):
        return ex
    if isinstance(ex, NotImplementedError):
        return RouterError("unsupported", str(ex))
    if isinstance(ex, AuthorizeError):
        return RouterError("auth", str(ex))
    if isinstance(ex, (ClientError, ClientException)):
        text = str(ex)
        low = text.lower()
        if "login" in low or "password" in low or "authoriz" in low or "unauthor" in low:
            return RouterError("auth", text)
        return RouterError("router", text)
    if isinstance(ex, (requests.exceptions.RequestException, socket.timeout, TimeoutError, ConnectionError, OSError)):
        return RouterError("network", str(ex))
    return RouterError("other", f"{type(ex).__name__}: {ex}")


class _LockedDriver:
    """أساس مشترك: قفل + تحويل الأخطاء."""

    capabilities: frozenset = frozenset()
    name = "base"

    def __init__(self):
        self._lock = threading.RLock()

    def _do(self, fn, *args, **kwargs):
        with self._lock:
            try:
                return fn(*args, **kwargs)
            except Exception as ex:  # noqa: BLE001 - نحول كل الأخطاء لنوع واضح
                raise _convert_error(ex) from ex

    def supports(self, cap: str) -> bool:
        return cap in self.capabilities


def _parse_gl_blocks(raw_text) -> list:
    blocks = []
    current_stack = None
    current_data = {}
    for line in str(raw_text).splitlines():
        line = line.strip()
        if not line or line.startswith("[error]"):
            continue
        if line.startswith("[") and "]" in line:
            if current_stack is not None:
                blocks.append((current_stack, current_data))
            current_stack = line.split("]")[0].lstrip("[")
            current_data = {}
        elif "=" in line and current_stack is not None:
            k, v = line.split("=", 1)
            current_data[k.strip()] = v.strip()
    if current_stack is not None:
        blocks.append((current_stack, current_data))
    return blocks


# ==========================================
# 1. محرك TP-Link (VR600 / Archer / MR)
# ==========================================
class TpLinkDriver(_LockedDriver):
    name = "tplink"

    def __init__(self, url: str, password: str, username: str = "admin"):
        super().__init__()
        self.url = normalize_url(url)
        self.password = password
        self.username = username or "admin"
        self.client = None
        self.capabilities = frozenset()

    # ---- الاتصال ----
    def authorize(self):
        def _go():
            self.client = TplinkRouterProvider.get_client(
                self.url, self.password, self.username, timeout=10
            )
            self.client.authorize()
            self._detect_capabilities()

        self._do(_go)

    def _has_raw(self) -> bool:
        return hasattr(self.client, "req_act") and hasattr(self.client, "ActItem")

    def _detect_capabilities(self):
        caps = {CAP_WIFI, CAP_IPV4, CAP_REBOOT, CAP_TRAFFIC}
        if self._has_raw():
            caps.update({CAP_BLOCK, CAP_SPEED, CAP_PRIORITY})
        elif hasattr(self.client, "block_mac"):
            caps.add(CAP_BLOCK)
        if hasattr(self.client, "get_dsl_status"):
            caps.add(CAP_DSL)
        self.capabilities = frozenset(caps)

    # ---- القراءة ----
    def get_status(self):
        return self._do(self.client.get_status)

    def get_ipv4_status(self):
        return self._do(self.client.get_ipv4_status)

    def get_dsl_status(self):
        if not hasattr(self.client, "get_dsl_status"):
            raise RouterError("unsupported", "dsl")
        return self._do(self.client.get_dsl_status)

    def get_devices_traffic(self, status=None) -> dict:
        """يرجع {MAC: {"down": int, "up": int, "cumulative": bool}}.

        cumulative=False: سرعة لحظية بالبايت/ثانية.  cumulative=True: عدّاد تراكمي بالبايت.
        """

        def _go():
            traffic = {}
            try:
                st = status if status is not None else self.client.get_status()
                for dev in getattr(st, "devices", []) or []:
                    mac = str(getattr(dev, "macaddr", "")).strip().upper().replace("-", ":")
                    down = getattr(dev, "down_speed", None)
                    up = getattr(dev, "up_speed", None)
                    if mac and (down is not None or up is not None):
                        traffic[mac] = {"down": int(down or 0), "up": int(up or 0), "cumulative": False}
            except (ClientException, requests.exceptions.RequestException):
                raise
            except Exception:  # noqa: BLE001
                traffic = {}

            if not traffic and self._has_raw():
                try:
                    act = self.client.ActItem
                    raw, _ = self.client.req_act([act(act.GL, "STAT_ENTRY")])
                    if "9804" not in str(raw):
                        for _, d in _parse_gl_blocks(raw):
                            mac = d.get("macAddress", d.get("mac", "")).strip().upper().replace("-", ":")
                            if mac:
                                down = int(d.get("currBytes", d.get("rxBytes", d.get("downBytes", 0))) or 0)
                                up = int(d.get("txBytes", d.get("upBytes", 0)) or 0)
                                traffic[mac] = {"down": down, "up": up, "cumulative": True}
                except (ValueError, KeyError, AttributeError):
                    pass
            return traffic

        return self._do(_go)

    # ---- التحكم ----
    def set_wifi(self, band, enable: bool):
        self._do(self.client.set_wifi, band, enable)

    def reboot(self):
        self._do(self.client.reboot)

    def logout(self):
        if self.client is not None:
            self._do(self.client.logout)

    def _exec_checked(self, items, step_name):
        raw, _ = self.client.req_act(items)
        raw_str = str(raw)
        if "[error]0" not in raw_str:
            raise RuntimeError(f"{step_name} failed: {raw_str.strip()}")
        return raw_str

    def set_device_block(self, mac: str, block: bool):
        self._do(self._set_device_block, mac, block)

    def _set_device_block(self, mac: str, block: bool):
        if hasattr(self.client, "block_mac") and block:
            self.client.block_mac(mac)
            return
        if hasattr(self.client, "unblock_mac") and not block:
            self.client.unblock_mac(mac)
            return

        if not self._has_raw():
            raise NotImplementedError("block is not supported by this router model")

        ActItem = self.client.ActItem
        mac_upper = mac.strip().upper().replace("-", ":")
        mac_flat = mac_upper.replace(":", "")
        entry_name = f"BLK_{mac_flat}"

        raw_hosts, _ = self.client.req_act([ActItem(ActItem.GL, "INTERNAL_HOST")])
        hosts = _parse_gl_blocks(raw_hosts)
        raw_rules, _ = self.client.req_act([ActItem(ActItem.GL, "RULE")])
        rules = _parse_gl_blocks(raw_rules)

        matched_hosts = [
            (stk, d) for stk, d in hosts
            if d.get("mac", "").upper().replace("-", ":") == mac_upper
            or d.get("entryName", "") == entry_name
        ]
        matched_names = {entry_name} | {d.get("entryName", "") for _, d in matched_hosts if d.get("entryName")}
        matched_rules = [
            (stk, d) for stk, d in rules
            if d.get("ruleName", "") in matched_names
            or d.get("internalHostRef", "") in matched_names
            or mac_flat in d.get("ruleName", "").upper()
        ]

        if block:
            self._exec_checked([
                ActItem(ActItem.SET, "FIREWALL", "0,0,0,0,0,0", attrs=[
                    "enable=1",
                    "defaultAction=0",
                    "firewallMode=1",
                ])
            ], "enable firewall")

            if not matched_hosts:
                self._exec_checked([
                    ActItem(ActItem.ADD, "INTERNAL_HOST", "0,0,0,0,0,0", attrs=[
                        "type=1",
                        f"entryName={entry_name}",
                        f"mac={mac_upper}",
                    ])
                ], "add host")
                host_ref = entry_name
            else:
                host_ref = matched_hosts[0][1].get("entryName", entry_name)

            if matched_rules:
                for stk, _ in matched_rules:
                    self._exec_checked([
                        ActItem(ActItem.SET, "RULE", stk, attrs=["enable=1", "action=1"])
                    ], "enable block rule")
            else:
                try:
                    self._exec_checked([
                        ActItem(ActItem.ADD, "RULE", "0,0,0,0,0,0", attrs=[
                            "enable=1",
                            "action=1",
                            f"ruleName={host_ref}",
                            "direction=1",
                            f"internalHostRef={host_ref}",
                        ])
                    ], "add block rule")
                except RuntimeError:
                    self._exec_checked([
                        ActItem(ActItem.ADD, "RULE", "0,0,0,0,0,0", attrs=[
                            "enable=1",
                            "action=1",
                            f"ruleName={host_ref}",
                            "description=",
                            "isParentCtrl=0",
                            "direction=1",
                            "serviceType=0",
                            "protocol=3",
                            f"internalHostRef={host_ref}",
                            "externalHostRef=",
                            "scheduleRef=",
                        ])
                    ], "add block rule")
        else:
            for stk, _ in matched_rules:
                try:
                    self._exec_checked([ActItem(ActItem.DEL, "RULE", stk)], "delete block rule")
                except RuntimeError:
                    self._exec_checked([ActItem(ActItem.SET, "RULE", stk, attrs=["enable=0"])], "disable block rule")
            for stk, _ in matched_hosts:
                try:
                    self._exec_checked([ActItem(ActItem.DEL, "INTERNAL_HOST", stk)], "delete host")
                except RuntimeError:
                    pass

    def set_global_speed(self, mbps: int):
        self._do(self._set_global_speed, mbps)

    def _set_global_speed(self, mbps: int):
        if not self._has_raw():
            raise NotImplementedError("global speed limit is not supported by this router model")
        ActItem = self.client.ActItem
        raw, _ = self.client.req_act([
            ActItem(ActItem.SET, "IQOS", "0,0,0,0,0,0", attrs=[
                "enable=1",
                "downUnit=1",
                f"downTotalBW={int(mbps)}",
            ])
        ])
        if "[error]0" not in str(raw):
            raise RuntimeError(f"global speed failed: {str(raw).strip()}")

    def set_device_priority(self, mac: str, level: str = "medium"):
        self._do(self._set_device_priority, mac, level)

    def _set_device_priority(self, mac: str, level: str = "medium"):
        """مستوى الترافيك للجهاز عبر IQOS_RULE: low=1, medium=2, high=4"""
        if not self._has_raw():
            raise NotImplementedError("device priority is not supported by this router model")

        level_map = {"low": "1", "medium": "2", "high": "4"}
        if isinstance(level, bool):
            level = "high" if level else "medium"
        cls_val = level_map.get(str(level).lower(), "2")

        ActItem = self.client.ActItem
        mac_upper = mac.strip().upper().replace("-", ":")

        self.client.req_act([ActItem(ActItem.SET, "IQOS", "0,0,0,0,0,0", attrs=["enable=1"])])

        raw_rules, _ = self.client.req_act([ActItem(ActItem.GL, "IQOS_RULE")])
        rules = _parse_gl_blocks(raw_rules)
        matched = [
            (stk, d) for stk, d in rules
            if d.get("macAddress", "").upper().replace("-", ":") == mac_upper
        ]

        if matched:
            for stk, _ in matched:
                raw, _ = self.client.req_act([ActItem(ActItem.SET, "IQOS_RULE", stk, attrs=[f"class={cls_val}"])])
                if "[error]0" not in str(raw):
                    raise RuntimeError(f"device priority failed: {str(raw).strip()}")
        else:
            raw, _ = self.client.req_act([
                ActItem(ActItem.ADD, "IQOS_RULE", "0,0,0,0,0,0", attrs=[
                    f"macAddress={mac_upper}",
                    f"class={cls_val}",
                    "type=11",
                ])
            ])
            if "[error]0" not in str(raw):
                raw2, _ = self.client.req_act([
                    ActItem(ActItem.ADD, "IQOS_RULE", "0,0,0,0,0,0", attrs=[
                        "srcPort=0",
                        "endPort=0",
                        f"macAddress={mac_upper}",
                        f"class={cls_val}",
                        "type=11",
                        "confId=0",
                        "appName=Unknown",
                        "appId=0",
                    ])
                ])
                if "[error]0" not in str(raw2):
                    raise RuntimeError(f"add device priority failed: {str(raw2).strip()}")


# ==========================================
# 2. الوضع العام (Universal Mode - لأي راوتر)
# ==========================================
class UniversalRouterDriver(_LockedDriver):
    """فحص الاتصال + قراءة الأجهزة من جدول الجيران (لو النظام بيسمح) + فتح صفحة الراوتر."""

    name = "universal"
    capabilities = frozenset()

    _MAC_RE = re.compile(r"([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})")
    _IP_RE = re.compile(r"\b(\d{1,3}(?:\.\d{1,3}){3})\b")

    def __init__(self, url: str, password: str = "", username: str = "admin"):
        super().__init__()
        self.url = normalize_url(url)
        self.password = password
        self.username = username

    def authorize(self):
        parsed = urlparse(self.url)
        host = parsed.hostname
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        try:
            sock = socket.create_connection((host, port), timeout=4)
            sock.close()
        except OSError as ex:
            raise RouterError("network", f"{host}:{port} - {ex}") from ex

    @staticmethod
    def _valid_entry(ip: str, mac: str) -> bool:
        if not ip or not mac:
            return False
        if mac in (_ZERO_MAC, _BROADCAST_MAC):
            return False
        first = ip.split(".")[0]
        if not first.isdigit() or ip.endswith(".255") or 224 <= int(first) <= 239:
            return False
        return True

    def _read_proc_arp(self, found: dict):
        try:
            with open("/proc/net/arp", "r", encoding="utf-8") as f:
                next(f, None)
                for line in f:
                    parts = line.split()
                    if len(parts) >= 4 and parts[2] != "0x0":
                        mac = parts[3].upper()
                        if self._valid_entry(parts[0], mac):
                            found.setdefault(mac, parts[0])
        except OSError:
            pass

    def _read_command(self, cmd: list, found: dict):
        try:
            out = subprocess.run(cmd, capture_output=True, text=True, timeout=4, errors="ignore").stdout
        except (OSError, subprocess.SubprocessError):
            return
        for line in out.splitlines():
            low = line.lower()
            if "failed" in low or "incomplete" in low or " static" in low:
                continue
            ip_m = self._IP_RE.search(line)
            mac_m = self._MAC_RE.search(line)
            if ip_m and mac_m:
                mac = mac_m.group(1).replace("-", ":").upper()
                if self._valid_entry(ip_m.group(1), mac):
                    found.setdefault(mac, ip_m.group(1))

    def _scan_local_devices(self) -> List[UnifiedDevice]:
        found: dict = {}
        self._read_proc_arp(found)
        if not found:
            self._read_command(["ip", "neigh"], found)
        if not found:
            self._read_command(["arp", "-a"], found)
        return [UnifiedDevice(hostname="", ipaddr=ip, macaddr=mac) for mac, ip in sorted(found.items(), key=lambda kv: kv[1])]

    def get_status(self):
        devs = self._do(self._scan_local_devices)
        return UnifiedStatus(clients_total=len(devs), devices=devs)

    def get_devices_traffic(self, status=None) -> dict:
        return {}

    def get_ipv4_status(self):
        return UnifiedIPv4()

    def set_wifi(self, band, enable: bool):
        raise RouterError("unsupported", "wifi")

    def set_device_block(self, mac: str, block: bool):
        raise RouterError("unsupported", "block")

    def set_global_speed(self, mbps: int):
        raise RouterError("unsupported", "speed")

    def set_device_priority(self, mac: str, level: str = "medium"):
        raise RouterError("unsupported", "priority")

    def get_dsl_status(self):
        raise RouterError("unsupported", "dsl")

    def reboot(self):
        raise RouterError("unsupported", "reboot")

    def logout(self):
        return None


# ==========================================
# المصنع الموحد لاختيار المحرك المناسب
# ==========================================
class RouterDriverFactory:
    @staticmethod
    def create(brand: str, url: str, password: str, username: str = "admin"):
        if brand == "tplink":
            return TpLinkDriver(url, password, username)
        # أي شركة تانية (Huawei / ZTE / ...) بتستخدم الوضع العام لحد ما يتضاف محركها
        return UniversalRouterDriver(url, password, username)

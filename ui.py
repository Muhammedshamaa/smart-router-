"""واجهة مدير الراوتر الذكي (Flet).

مبادئ التصميم:
- كل اتصال بالراوتر بيتنفذ في خيط خلفي (asyncio.to_thread) فالواجهة عمرها ما بتتجمد.
- كل تبويب بيتبني مرة واحدة والتحديثات الجزئية بتتم من غير إعادة بناء الصفحة (السكرول بيفضل مكانه).
- شريط تنقل سفلي، أزرار بارتفاع 48، وعناصر بتتمدد حسب عرض الشاشة.
- أي ميزة الراوتر مش بيدعمها بتختفي بدل ما تدّي خطأ.
"""

import asyncio
import contextlib
import logging
import struct
import time
import zlib

import flet as ft
import qrcode
import qrcode.constants
from tplinkrouterc6u import Connection

import storage
from router_drivers import (
    CAP_BLOCK,
    CAP_DSL,
    CAP_IPV4,
    CAP_PRIORITY,
    CAP_REBOOT,
    CAP_SPEED,
    CAP_TRAFFIC,
    CAP_WIFI,
    RouterDriverFactory,
    RouterError,
    get_local_ip,
    guess_gateway,
)
from strings import TRANSLATIONS

log = logging.getLogger("smart_router")

# ==========================================
# الألوان والستايل
# ==========================================
BG = "#FFF8E7"
INK = "#232323"
MUTED = "#5A5A5A"
YELLOW = "#FFD166"
MINT = "#06D6A0"
CORAL = "#EF476F"
SKY = "#4CC9F0"
PURPLE = "#C77DFF"
GRAY = "#D9D9D9"
WHITE = "#FFFFFF"
BLUE = "#0B5FC4"

BOLD = ft.FontWeight.BOLD
W600 = ft.FontWeight.W_600

TAB_ICONS = [
    (ft.Icons.HOME_OUTLINED, ft.Icons.HOME_ROUNDED, "tab_home"),
    (ft.Icons.DEVICES_OTHER, ft.Icons.DEVICES, "tab_devices"),
    (ft.Icons.WIFI_OUTLINED, ft.Icons.WIFI, "tab_wifi"),
    (ft.Icons.CABLE, ft.Icons.CABLE, "tab_line"),
    (ft.Icons.LOCK_OUTLINED, ft.Icons.LOCK, "tab_vault"),
]

DNS_PRESETS = [
    ("Google", "8.8.8.8", WHITE),
    ("Cloudflare", "1.1.1.1", WHITE),
    ("dns_family", "1.1.1.3", YELLOW),
]


# ==========================================
# أدوات مساعدة (بدون واجهة)
# ==========================================
def fmt_rate(value) -> str:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return "0 B/s"
    if v >= 1024 * 1024:
        return f"{v / (1024 * 1024):.1f} MB/s"
    if v >= 1024:
        return f"{v / 1024:.1f} KB/s"
    return f"{int(v)} B/s"


def _wifi_escape(text: str) -> str:
    text = text.replace("\\", "\\\\")
    for ch in (";", ",", '"', ":"):
        text = text.replace(ch, "\\" + ch)
    return text


def wifi_payload(ssid: str, password: str, hidden: bool) -> str:
    sec = "WPA" if password else "nopass"
    out = f"WIFI:T:{sec};S:{_wifi_escape(ssid)};"
    if password:
        out += f"P:{_wifi_escape(password)};"
    if hidden:
        out += "H:true;"
    return out + ";"


def qr_png(text: str, scale: int = 8, border: int = 4) -> bytes:
    """QR كصورة PNG بدون أي مكتبة صور (zlib فقط) عشان يشتغل على الأندرويد بسهولة."""
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=1, border=border)
    qr.add_data(text)
    qr.make(fit=True)
    matrix = qr.get_matrix()
    size = len(matrix) * scale
    raw = bytearray()
    for row in matrix:
        line = bytearray([0])
        for cell in row:
            line.extend((0 if cell else 255).to_bytes(1, "big") * scale)
        raw.extend(bytes(line) * scale)

    def chunk(tag: bytes, data: bytes) -> bytes:
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 0, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


# ==========================================
# مكونات الواجهة الكرتونية
# ==========================================
def txt(value, size=14, weight=None, color=INK, **kw) -> ft.Text:
    return ft.Text(value, size=size, weight=weight, color=color, **kw)


def card(content, bg=WHITE, padding=14, on_click=None) -> ft.Container:
    return ft.Container(
        content=content,
        bgcolor=bg,
        padding=padding,
        border_radius=18,
        border=ft.Border.all(2, INK),
        shadow=ft.BoxShadow(spread_radius=0, blur_radius=0, color=INK, offset=ft.Offset(3, 3)),
        on_click=on_click,
        ink=on_click is not None,
    )


def icon_badge(icon, bg=SKY, size=22, pad=8) -> ft.Container:
    return ft.Container(
        content=ft.Icon(icon, color=INK, size=size),
        bgcolor=bg,
        padding=pad,
        border_radius=12,
        border=ft.Border.all(2, INK),
    )


def pill(text, bg=MINT, color=INK, size=11) -> ft.Container:
    return ft.Container(
        content=txt(text, size, BOLD, color),
        bgcolor=bg,
        padding=ft.Padding.symmetric(horizontal=10, vertical=4),
        border_radius=10,
        border=ft.Border.all(2, INK),
    )


def section_title(icon, text, bg=SKY) -> ft.Row:
    return ft.Row(
        spacing=10,
        vertical_alignment=ft.CrossAxisAlignment.CENTER,
        controls=[icon_badge(icon, bg, size=18, pad=6), txt(text, 16, BOLD, expand=True)],
    )


def btn(text, on_click=None, bg=YELLOW, fg=INK, icon=None, expand=False, disabled=False) -> ft.FilledButton:
    return ft.FilledButton(
        content=text,
        icon=icon,
        on_click=on_click,
        disabled=disabled,
        expand=expand,
        height=48,
        style=ft.ButtonStyle(
            bgcolor={ft.ControlState.DEFAULT: bg, ft.ControlState.DISABLED: GRAY},
            color={ft.ControlState.DEFAULT: fg, ft.ControlState.DISABLED: MUTED},
            icon_color={ft.ControlState.DEFAULT: fg, ft.ControlState.DISABLED: MUTED},
            side=ft.BorderSide(2, INK),
            shape=ft.RoundedRectangleBorder(radius=14),
            padding=ft.Padding.symmetric(horizontal=14, vertical=10),
            text_style=ft.TextStyle(size=14, weight=BOLD),
        ),
    )


def input_border() -> ft.OutlineInputBorder:
    return ft.OutlineInputBorder(border_radius=14, side=ft.BorderSide(2, INK))


def field(label, value="", password=False, on_change=None, on_submit=None, keyboard=None, hint=None) -> ft.TextField:
    return ft.TextField(
        label=label,
        value=value,
        password=password,
        can_reveal_password=password,
        border=input_border(),
        bgcolor=WHITE,
        text_size=15,
        on_change=on_change,
        on_submit=on_submit,
        keyboard_type=keyboard,
        hint_text=hint,
        content_padding=ft.Padding.symmetric(horizontal=14, vertical=14),
    )


# ==========================================
# التطبيق
# ==========================================
class RouterApp:
    LIVE_INTERVAL = 4.0

    def __init__(self, page: ft.Page):
        self.page = page
        storage.migrate_legacy_files()
        self.db = storage.load_db()
        self.lang = self.db["lang"]
        self.router = None
        self.caps = frozenset()
        self.tab = 0
        self.nav_token = 0
        self.status = None
        self.status_ts = 0.0
        self.my_ip = None
        self.vault_password = None
        self.busy_count = 0
        # الأجهزة
        self.live = {}
        self.traffic_prev = {}
        self.traffic_ok = True
        self.dev_filter = "all"
        self.dev_query = ""
        self.dev_start = 0
        self.chips_row = ft.Row(spacing=8, wrap=True)
        self.speed_text = None
        # عناصر ثابتة
        self.clipboard = ft.Clipboard()
        self.launcher = ft.UrlLauncher()
        self.progress = ft.ProgressBar(visible=False, color=INK, bgcolor=BG)
        self.header_slot = ft.Container(padding=ft.Padding.symmetric(horizontal=14, vertical=6))
        self.body = ft.ListView(expand=True, spacing=12, padding=ft.Padding.only(left=14, right=14, top=8, bottom=24))

    # ---------- نصوص ----------
    def t(self, key, **kw):
        s = TRANSLATIONS[self.lang].get(key) or TRANSLATIONS["en"].get(key) or key
        return s.format(**kw) if kw else s

    def supports(self, cap) -> bool:
        return cap in self.caps

    # ---------- تشغيل ----------
    def start(self):
        p = self.page
        p.title = self.t("app_title")
        p.bgcolor = BG
        p.padding = 0
        p.rtl = self.lang == "ar"
        p.theme_mode = ft.ThemeMode.LIGHT
        p.services.extend([self.clipboard, self.launcher])
        if p.platform in (ft.PagePlatform.WINDOWS, ft.PagePlatform.LINUX, ft.PagePlatform.MACOS):
            p.window.width = 440
            p.window.height = 820
        p.add(
            ft.SafeArea(
                expand=True,
                avoid_intrusions_bottom=False,
                content=ft.Column(expand=True, spacing=0, controls=[self.header_slot, self.progress, self.body]),
            )
        )
        self.show_login()

    # ---------- مساعدات الواجهة ----------
    def set_body(self, controls):
        self.body.controls = list(controls)
        self.page.update()

    def show_loading(self):
        self.set_body([
            ft.Container(
                content=ft.ProgressRing(color=INK, stroke_width=4),
                alignment=ft.Alignment(0, 0),
                padding=60,
            )
        ])

    @contextlib.asynccontextmanager
    async def busy(self):
        self.busy_count += 1
        self.progress.visible = True
        self.page.update()
        try:
            yield
        finally:
            self.busy_count = max(0, self.busy_count - 1)
            if self.busy_count == 0:
                self.progress.visible = False
            self.page.update()

    def toast(self, text, kind="ok"):
        colors = {"ok": (MINT, INK), "warn": (YELLOW, INK), "err": (CORAL, WHITE), "info": (SKY, INK)}
        bg, fg = colors.get(kind, colors["ok"])
        self.page.show_dialog(
            ft.SnackBar(
                content=txt(text, 14, BOLD, fg),
                bgcolor=bg,
                behavior=ft.SnackBarBehavior.FLOATING,
                duration=3500,
            )
        )

    def confirm(self, title, body, on_yes, danger=False, on_no=None):
        def _no(e):
            self.page.pop_dialog()
            if on_no:
                on_no()

        async def _yes(e):
            self.page.pop_dialog()
            await on_yes()

        self.page.show_dialog(
            ft.AlertDialog(
                modal=True,
                bgcolor=WHITE,
                shape=ft.RoundedRectangleBorder(radius=18, side=ft.BorderSide(2, INK)),
                title=txt(title, 17, BOLD),
                content=txt(body, 14),
                actions=[
                    ft.TextButton(content=self.t("cancel"), on_click=_no, style=ft.ButtonStyle(color=INK)),
                    btn(self.t("confirm"), _yes, bg=CORAL if danger else MINT, fg=WHITE if danger else INK),
                ],
            )
        )

    def open_sheet(self, controls):
        self.page.show_dialog(
            ft.BottomSheet(
                bgcolor=BG,
                show_drag_handle=True,
                use_safe_area=True,
                scrollable=True,
                maintain_bottom_view_insets_padding=True,
                content=ft.Container(
                    padding=ft.Padding.only(left=20, right=20, top=4, bottom=24),
                    content=ft.Column(
                        tight=True,
                        spacing=12,
                        horizontal_alignment=ft.CrossAxisAlignment.STRETCH,
                        controls=controls,
                    ),
                ),
            )
        )

    async def copy(self, text, label=None):
        await self.clipboard.set(text)
        self.toast(self.t("copied", what=label or text), "info")

    def err_text(self, ex) -> str:
        kind = getattr(ex, "kind", "other")
        key = {
            "network": "err_network",
            "auth": "err_auth",
            "unsupported": "err_unsupported",
            "router": "err_router",
            "input": "err_input",
        }.get(kind, "err_other")
        msg = self.t(key)
        detail = (getattr(ex, "detail", "") or "").strip()
        if kind in ("router", "other") and detail:
            msg += f"\n{detail[:140]}"
        return msg

    def report(self, ex):
        if isinstance(ex, RouterError):
            if ex.kind == "auth" and self.router is not None:
                self.to_login(self.t("session_expired"))
                return
            self.toast(self.err_text(ex), "err")
        else:
            log.exception("unexpected error", exc_info=ex)
            self.toast(f"{self.t('err_other')}\n{type(ex).__name__}: {ex}"[:200], "err")

    async def rcall(self, fn, *args, **kwargs):
        """نداء للراوتر في خيط خلفي."""
        return await asyncio.to_thread(fn, *args, **kwargs)

    # ---------- الرأس والتنقل ----------
    def build_header(self):
        self.header_slot.content = ft.Row(
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            vertical_alignment=ft.CrossAxisAlignment.CENTER,
            controls=[
                ft.Row(
                    spacing=10,
                    expand=True,
                    controls=[icon_badge(ft.Icons.ROUTER, SKY, size=20, pad=6), txt(self.t("app_title"), 17, BOLD, expand=True)],
                ),
                ft.TextButton(
                    content=self.t("lang_btn"),
                    icon=ft.Icons.LANGUAGE,
                    on_click=self.toggle_lang,
                    style=ft.ButtonStyle(
                        color=INK,
                        side=ft.BorderSide(2, INK),
                        shape=ft.RoundedRectangleBorder(radius=12),
                        padding=ft.Padding.symmetric(horizontal=12, vertical=8),
                    ),
                ),
            ],
        )

    def build_nav(self):
        self.page.navigation_bar = ft.NavigationBar(
            selected_index=self.tab,
            bgcolor=WHITE,
            indicator_color=YELLOW,
            label_behavior=ft.NavigationBarLabelBehavior.ALWAYS_SHOW,
            on_change=self.on_nav,
            destinations=[
                ft.NavigationBarDestination(icon=icon, selected_icon=sel, label=self.t(label))
                for icon, sel, label in TAB_ICONS
            ],
        )

    async def on_nav(self, e):
        await self.goto(int(e.control.selected_index))

    async def toggle_lang(self, e):
        self.lang = "en" if self.lang == "ar" else "ar"

        def _mut(db):
            db["lang"] = self.lang

        self.db = await asyncio.to_thread(storage.update_db, _mut)
        self.page.rtl = self.lang == "ar"
        self.page.title = self.t("app_title")
        self.build_header()
        if self.router is not None:
            self.build_nav()
            await self.goto(self.tab)
        else:
            self.show_login()

    def to_login(self, message=None):
        self.router = None
        self.caps = frozenset()
        self.nav_token += 1
        self.status = None
        self.vault_password = None
        self.page.navigation_bar = None
        self.show_login(message)

    async def goto(self, idx, force=False):
        if self.router is None:
            return
        if self.tab == 4 and idx != 4:
            self.vault_password = None  # قفل الخزنة تلقائياً عند الخروج منها
        self.tab = idx
        self.nav_token += 1
        token = self.nav_token
        loaders = [self.render_home, self.render_devices, self.render_wifi, self.render_line, self.render_vault]
        try:
            await loaders[idx](token, force)
        except RouterError as ex:
            if token == self.nav_token:
                if ex.kind == "auth":
                    self.to_login(self.t("session_expired"))
                else:
                    self.show_error_view(ex)
        except Exception as ex:  # noqa: BLE001 - لا نسمح بانهيار التطبيق
            log.exception("render failed")
            if token == self.nav_token:
                self.show_error_view(ex)

    def show_error_view(self, ex):
        async def retry(e):
            await self.goto(self.tab, force=True)

        async def logout(e):
            await self.do_logout()

        self.set_body([
            card(
                ft.Column(
                    horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                    spacing=12,
                    controls=[
                        icon_badge(ft.Icons.ERROR_OUTLINE, CORAL, size=34, pad=14),
                        txt(self.err_text(ex) if isinstance(ex, RouterError) else f"{self.t('err_other')}\n{ex}", 14, W600, text_align=ft.TextAlign.CENTER),
                        ft.Row(controls=[
                            btn(self.t("retry"), retry, bg=MINT, icon=ft.Icons.REFRESH, expand=True),
                            btn(self.t("logout"), logout, bg=WHITE, icon=ft.Icons.LOGOUT, expand=True),
                        ]),
                    ],
                ),
                bg=WHITE,
                padding=20,
            )
        ])

    # ---------- حالة الراوتر ----------
    def _stale(self) -> bool:
        return self.status is None or time.monotonic() - self.status_ts >= 8

    async def fetch_status(self, force=False):
        if not force and not self._stale():
            return self.status
        st = await self.rcall(self.router.get_status)
        self.db = await asyncio.to_thread(storage.sync_devices, st.devices)
        self.status = st
        self.status_ts = time.monotonic()
        return st

    # ==========================================
    # شاشة الدخول
    # ==========================================
    def show_login(self, message=None):
        self.page.navigation_bar = None
        self.build_header()
        last = self.db.get("last", {})
        brand = ft.Dropdown(
            label=self.t("router_brand"),
            value=last.get("brand", "tplink") if last.get("brand") in ("tplink", "universal", "huawei", "zte") else "tplink",
            border=input_border(),
            bgcolor=WHITE,
            expand=True,
            options=[
                ft.DropdownOption(key="tplink", text="TP-Link (VR600 / Archer / MR)"),
                ft.DropdownOption(key="universal", text=self.t("brand_universal")),
                ft.DropdownOption(key="huawei", text=self.t("brand_huawei")),
                ft.DropdownOption(key="zte", text=self.t("brand_zte")),
            ],
        )
        url_f = field(self.t("router_url"), last.get("url") or f"http://{guess_gateway() or '192.168.1.1'}", keyboard=ft.KeyboardType.URL)
        pass_f = field(self.t("router_pass"), password=True)
        status = txt(message or "", 13, BOLD, CORAL if message else INK)
        login_btn = btn(self.t("login_btn"), None, bg=MINT, icon=ft.Icons.LOCK_OPEN)

        async def do_login(e):
            brand_v = brand.value or "tplink"
            if brand_v == "tplink" and not pass_f.value:
                status.value = self.t("enter_pass_warn")
                status.color = CORAL
                self.page.update()
                return
            login_btn.disabled = True
            status.value = self.t("connecting")
            status.color = INK
            self.progress.visible = True
            self.page.update()
            try:
                router = await asyncio.to_thread(self._connect, brand_v, url_f.value, pass_f.value)
            except RouterError as ex:
                status.value = self.err_text(ex)
                status.color = CORAL
                login_btn.disabled = False
                self.progress.visible = False
                self.page.update()
                return
            except Exception as ex:  # noqa: BLE001
                log.exception("login failed")
                status.value = f"{self.t('err_other')}\n{ex}"
                status.color = CORAL
                login_btn.disabled = False
                self.progress.visible = False
                self.page.update()
                return

            self.progress.visible = False
            self.router = router
            self.caps = router.capabilities
            self.my_ip = await asyncio.to_thread(get_local_ip)
            self.tab = 0
            self.status = None

            def _mut(db):
                db["last"] = {"brand": brand_v, "url": router.url}

            self.db = await asyncio.to_thread(storage.update_db, _mut)
            self.build_nav()
            await self.goto(0)

        login_btn.on_click = do_login
        pass_f.on_submit = do_login

        self.set_body([
            card(
                ft.Column(
                    horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                    spacing=8,
                    controls=[
                        icon_badge(ft.Icons.ROUTER, SKY, size=44, pad=16),
                        txt(self.t("app_title"), 21, BOLD),
                        txt(self.t("login_sub"), 13, text_align=ft.TextAlign.CENTER),
                    ],
                ),
                bg=YELLOW,
                padding=20,
            ),
            card(
                ft.Column(
                    spacing=14,
                    horizontal_alignment=ft.CrossAxisAlignment.STRETCH,
                    controls=[ft.Row(controls=[brand]), url_f, pass_f, status, login_btn, txt(self.t("login_hint"), 12, color=MUTED)],
                )
            ),
        ])

    @staticmethod
    def _connect(brand, url, password):
        router = RouterDriverFactory.create(brand, url, password)
        router.authorize()
        return router

    async def do_logout(self):
        router = self.router
        if router is not None:
            try:
                await asyncio.to_thread(router.logout)
            except Exception:  # noqa: BLE001 - الخروج لازم ينجح دايماً
                pass
        self.to_login()

    # ==========================================
    # تبويب 0: الرئيسية
    # ==========================================
    async def render_home(self, token, force=False):
        if force or self._stale():
            self.show_loading()
        st = await self.fetch_status(force)
        if token != self.nav_token:
            return

        controls = [
            card(
                ft.Row(
                    alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    vertical_alignment=ft.CrossAxisAlignment.CENTER,
                    controls=[
                        ft.Column(
                            spacing=4,
                            expand=True,
                            controls=[
                                txt(self.t("router_ok"), 18, BOLD),
                                txt(f"{self.t('connected_now')}{st.clients_total}", 14),
                                pill(self.t("mode_universal") if not self.caps else self.t("mode_full"), WHITE),
                            ],
                        ),
                        icon_badge(ft.Icons.CHECK_CIRCLE, MINT, size=34, pad=12),
                    ],
                ),
                bg=SKY,
            )
        ]

        if not self.caps:
            controls.append(card(
                ft.Column(spacing=10, controls=[
                    txt(self.t("universal_note"), 13),
                    btn(self.t("open_router_page"), self.open_router_page, bg=WHITE, icon=ft.Icons.OPEN_IN_BROWSER),
                ]),
                bg=YELLOW,
            ))

        if self.supports(CAP_WIFI):
            controls.append(card(
                ft.Column(spacing=6, controls=[
                    section_title(ft.Icons.WIFI, self.t("wifi_toggle_title"), MINT),
                    self.wifi_row(self.t("wifi_2g"), Connection.HOST_2G, getattr(st, "wifi_2g_enable", True)),
                    self.wifi_row(self.t("wifi_5g"), Connection.HOST_5G, getattr(st, "wifi_5g_enable", True)),
                ]),
                bg=YELLOW,
            ))

        actions = [btn(self.t("refresh"), self.on_refresh, bg=MINT, icon=ft.Icons.REFRESH, expand=True)]
        if self.supports(CAP_REBOOT):
            actions.append(btn(self.t("reboot"), self.on_reboot, bg=CORAL, fg=WHITE, icon=ft.Icons.POWER_SETTINGS_NEW, expand=True))
        actions.append(btn(self.t("logout"), self.on_logout, bg=WHITE, icon=ft.Icons.LOGOUT, expand=True))
        controls.append(ft.Row(spacing=8, controls=actions))

        online = [d for d in self.db["devices"].values() if d.get("online")]
        online.sort(key=lambda d: (d.get("name") or "~").lower())
        controls.append(section_title(ft.Icons.DEVICES, f"{self.t('devices_now')} ({len(online)})", SKY))
        if online:
            for d in online[:5]:
                controls.append(self.device_mini(d))
            if len(online) > 5:
                async def see_all(e):
                    self.build_nav_selected(1)
                    await self.goto(1)

                controls.append(btn(self.t("see_all", n=len(online)), see_all, bg=WHITE, icon=ft.Icons.ARROW_FORWARD))
        else:
            controls.append(card(txt(self.t("no_devices_universal" if not self.caps else "no_devices"), 13, color=MUTED), bg=WHITE))

        self.set_body(controls)

    def build_nav_selected(self, idx):
        nav = self.page.navigation_bar
        if nav is not None:
            nav.selected_index = idx

    async def on_refresh(self, e):
        await self.goto(self.tab, force=True)

    async def on_logout(self, e):
        await self.do_logout()

    async def on_reboot(self, e):
        async def go():
            try:
                async with self.busy():
                    await self.rcall(self.router.reboot)
            except RouterError as ex:
                if ex.kind != "network":  # انقطاع الاتصال أثناء الريستارت طبيعي
                    self.report(ex)
                    return
            self.toast(self.t("reboot_msg"), "warn")
            self.to_login()

        self.confirm(self.t("reboot_title"), self.t("reboot_body"), go, danger=True)

    async def open_router_page(self, e):
        try:
            await self.launcher.launch_url(self.router.url)
        except Exception:  # noqa: BLE001
            self.toast(self.t("err_other"), "err")

    def wifi_row(self, label, band, enabled) -> ft.Row:
        sw = ft.Switch(value=bool(enabled), active_color=MINT)

        async def on_change(e):
            want = bool(sw.value)

            async def apply():
                sw.disabled = True
                self.page.update()
                try:
                    async with self.busy():
                        await self.rcall(self.router.set_wifi, band, want)
                    self.status_ts = 0.0
                    self.toast(self.t("done"), "ok")
                except RouterError as ex:
                    sw.value = not want
                    self.report(ex)
                finally:
                    sw.disabled = False
                    self.page.update()

            if want:
                await apply()
            else:
                def revert():
                    sw.value = True
                    self.page.update()

                self.confirm(self.t("wifi_off_title"), self.t("wifi_off_body"), apply, danger=True, on_no=revert)

        sw.on_change = on_change
        return ft.Row(
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            vertical_alignment=ft.CrossAxisAlignment.CENTER,
            controls=[txt(label, 14, W600, expand=True), sw],
        )

    def device_mini(self, d) -> ft.Container:
        name = d.get("name") or self.t("unknown_dev")
        return card(
            ft.Row(
                spacing=10,
                vertical_alignment=ft.CrossAxisAlignment.CENTER,
                controls=[
                    icon_badge(ft.Icons.PHONE_ANDROID, MINT, size=20, pad=6),
                    ft.Column(spacing=2, expand=True, controls=[
                        txt(name, 14, BOLD, max_lines=1, overflow=ft.TextOverflow.ELLIPSIS),
                        txt(f"{d.get('ip', '')}", 12, color=MUTED),
                    ]),
                    pill(self.t("online"), MINT),
                ],
            ),
            padding=10,
        )

    # ==========================================
    # تبويب 1: الأجهزة
    # ==========================================
    async def render_devices(self, token, force=False):
        if force or self._stale():
            self.show_loading()
        st = await self.fetch_status(force)
        if token != self.nav_token:
            return

        self.live = {}
        self.traffic_prev = {}
        self.traffic_ok = False
        self.chips_row = ft.Row(spacing=8, wrap=True)
        initial = {}
        if self.supports(CAP_TRAFFIC):
            try:
                initial = await self.rcall(self.router.get_devices_traffic, st)
            except RouterError:
                initial = {}
            self.traffic_ok = bool(initial)
        if token != self.nav_token:
            return

        header = []
        if self.supports(CAP_SPEED):
            header.append(self.global_speed_card())
        search = field(self.t("search_hint"), self.dev_query, on_change=self.on_search)
        search.prefix_icon = ft.Icons.SEARCH
        header.append(search)
        header.append(self.chips_row)
        self.dev_start = len(header)

        self.rebuild_chips()
        self.set_body(header + self.device_cards())
        if self.traffic_ok:
            self.apply_traffic(initial)
            self.page.update()
            self.page.run_task(self._live_loop, token)

    def filtered_devices(self):
        q = self.dev_query
        out = []
        for d in self.db["devices"].values():
            if self.dev_filter == "online" and not d.get("online"):
                continue
            if self.dev_filter == "blocked" and not d.get("blocked"):
                continue
            if q and q not in f"{d.get('name', '')} {d.get('ip', '')} {d.get('mac', '')}".lower():
                continue
            out.append(d)
        out.sort(key=lambda d: (not d.get("online"), (d.get("name") or "~").lower()))
        return out

    def rebuild_chips(self):
        devs = self.db["devices"].values()
        counts = {
            "all": len(self.db["devices"]),
            "online": sum(1 for d in devs if d.get("online")),
            "blocked": sum(1 for d in devs if d.get("blocked")),
        }
        chips = []
        for key in ("all", "online", "blocked"):
            if key == "blocked" and not self.supports(CAP_BLOCK):
                continue
            active = self.dev_filter == key

            def make(k):
                def _click(e):
                    self.dev_filter = k
                    self.refresh_device_list()

                return _click

            chips.append(
                ft.Container(
                    content=txt(f"{self.t('filter_' + key)} ({counts[key]})", 13, BOLD),
                    bgcolor=YELLOW if active else WHITE,
                    padding=ft.Padding.symmetric(horizontal=14, vertical=10),
                    border_radius=14,
                    border=ft.Border.all(2, INK),
                    on_click=make(key),
                    ink=True,
                )
            )
        self.chips_row.controls = chips

    def on_search(self, e):
        self.dev_query = (e.control.value or "").strip().lower()
        self.refresh_device_list()

    def refresh_device_list(self):
        self.live = {}
        self.body.controls[self.dev_start:] = self.device_cards()
        self.rebuild_chips()
        self.page.update()

    def device_cards(self):
        devs = self.filtered_devices()
        if not devs:
            key = "no_match" if (self.dev_query or self.dev_filter != "all") else ("no_devices" if self.caps else "no_devices_universal")
            return [card(txt(self.t(key), 13, color=MUTED), bg=WHITE)]
        return [self.device_card(d) for d in devs]

    def device_card(self, d) -> ft.Container:
        mac = d["mac"]
        online = bool(d.get("online"))
        blocked = bool(d.get("blocked"))
        is_me = bool(self.my_ip) and d.get("ip") == self.my_ip
        name = d.get("name") or self.t("unknown_dev")
        if is_me:
            name = f"{name} ({self.t('this_device')})"
        if blocked:
            badge = pill(self.t("blocked"), CORAL, WHITE)
        elif online:
            badge = pill(self.t("online"), MINT)
        else:
            badge = pill(self.t("offline"), GRAY)

        info = [txt(name, 14, BOLD, max_lines=1, overflow=ft.TextOverflow.ELLIPSIS)]
        if self.traffic_ok and online and not blocked:
            tr = txt("↓ … | ↑ …", 12, BOLD, BLUE)
            self.live[mac] = tr
            info.append(tr)
        info.append(txt(f"{d.get('ip', '')} · {mac}", 11, color=MUTED, max_lines=1, overflow=ft.TextOverflow.ELLIPSIS))

        trailing = [badge]
        prio = d.get("priority", "medium")
        if self.supports(CAP_PRIORITY) and prio in ("low", "high"):
            trailing.append(pill(self.t("prio_" + prio), YELLOW if prio == "low" else SKY))

        clickable = self.supports(CAP_BLOCK) or self.supports(CAP_PRIORITY)
        return card(
            ft.Row(
                spacing=10,
                vertical_alignment=ft.CrossAxisAlignment.CENTER,
                controls=[
                    icon_badge(ft.Icons.PHONE_ANDROID, CORAL if blocked else (MINT if online else GRAY), size=20, pad=7),
                    ft.Column(spacing=2, expand=True, controls=info),
                    ft.Column(spacing=4, horizontal_alignment=ft.CrossAxisAlignment.END, controls=trailing),
                ],
            ),
            bg=WHITE if online else "#F2F2F2",
            padding=12,
            on_click=(lambda e, m=mac: self.open_device_sheet(m)) if clickable else None,
        )

    # ---- الترافيك المباشر ----
    def apply_traffic(self, traffic) -> bool:
        now = time.monotonic()
        changed = False
        for mac, s in traffic.items():
            if s.get("cumulative"):
                prev = self.traffic_prev.get(mac)
                self.traffic_prev[mac] = (s["down"], s["up"], now)
                if prev is None:
                    continue
                dt = max(now - prev[2], 0.001)
                down = max(0.0, (s["down"] - prev[0]) / dt)
                up = max(0.0, (s["up"] - prev[1]) / dt)
            else:
                down, up = s["down"], s["up"]
            ctrl = self.live.get(mac)
            if ctrl is None:
                continue
            new = f"↓ {fmt_rate(down)} | ↑ {fmt_rate(up)}"
            if ctrl.value != new:
                ctrl.value = new
                changed = True
        return changed

    async def _live_loop(self, token):
        fails = 0
        while True:
            await asyncio.sleep(self.LIVE_INTERVAL)
            if token != self.nav_token or self.tab != 1 or self.router is None:
                return
            try:
                traffic = await asyncio.to_thread(self.router.get_devices_traffic)
            except RouterError:
                fails += 1
                if fails >= 3:
                    if token == self.nav_token:
                        self.toast(self.t("live_stopped"), "warn")
                    return
                continue
            except Exception:  # noqa: BLE001
                return
            fails = 0
            if token != self.nav_token:
                return
            if self.apply_traffic(traffic):
                self.page.update()

    # ---- ورقة التحكم في جهاز ----
    def open_device_sheet(self, mac):
        d = self.db["devices"].get(mac)
        if not d:
            return
        is_me = bool(self.my_ip) and d.get("ip") == self.my_ip
        blocked = bool(d.get("blocked"))
        name = d.get("name") or self.t("unknown_dev")
        controls = [
            txt(name, 19, BOLD),
            txt(f"IP: {d.get('ip', '')}\nMAC: {mac}", 12, color=MUTED),
        ]

        if self.supports(CAP_PRIORITY):
            cur = d.get("priority", "medium")

            async def on_prio(e):
                sel = list(e.control.selected)
                lvl = sel[0] if sel else cur
                if lvl == cur:
                    return
                self.page.pop_dialog()
                await self.apply_priority(mac, lvl)

            controls.append(txt(self.t("prio_title"), 14, BOLD))
            controls.append(
                ft.SegmentedButton(
                    selected=[cur],
                    allow_empty_selection=False,
                    show_selected_icon=False,
                    on_change=on_prio,
                    segments=[
                        ft.Segment(value="low", label=txt(self.t("prio_low"), 13)),
                        ft.Segment(value="medium", label=txt(self.t("prio_medium"), 13)),
                        ft.Segment(value="high", label=txt(self.t("prio_high"), 13)),
                    ],
                )
            )
            controls.append(txt(self.t("prio_help"), 12, color=MUTED))

        if self.supports(CAP_BLOCK):
            async def on_block(e):
                self.page.pop_dialog()
                if is_me and not blocked:
                    self.toast(self.t("cant_block_self"), "warn")
                    return
                if blocked:
                    await self.apply_block(mac, False)
                else:
                    async def go():
                        await self.apply_block(mac, True)

                    self.confirm(self.t("block_title"), self.t("block_body", name=name), go, danger=True)

            controls.append(
                btn(
                    self.t("unblock") if blocked else self.t("block"),
                    on_block,
                    bg=SKY if blocked else CORAL,
                    fg=INK if blocked else WHITE,
                    icon=ft.Icons.LOCK_OPEN if blocked else ft.Icons.BLOCK,
                )
            )
        self.open_sheet(controls)

    async def apply_priority(self, mac, lvl):
        try:
            async with self.busy():
                await self.rcall(self.router.set_device_priority, mac, lvl)
        except RouterError as ex:
            self.report(ex)
            return

        def _mut(db):
            if mac in db["devices"]:
                db["devices"][mac]["priority"] = lvl

        self.db = await asyncio.to_thread(storage.update_db, _mut)
        if self.tab == 1:
            self.refresh_device_list()
        self.toast(self.t("prio_set", level=self.t("prio_" + lvl)), "ok")

    async def apply_block(self, mac, block):
        try:
            async with self.busy():
                await self.rcall(self.router.set_device_block, mac, block)
        except RouterError as ex:
            self.report(ex)
            return

        def _mut(db):
            if mac in db["devices"]:
                db["devices"][mac]["blocked"] = block

        self.db = await asyncio.to_thread(storage.update_db, _mut)
        if self.tab == 1:
            self.refresh_device_list()
        self.toast(self.t("done"), "ok")

    # ---- حد السرعة العام ----
    def global_speed_card(self) -> ft.Container:
        self.speed_text = txt(f"{self.db['global_speed']} {self.t('mbps')}", 24, BOLD)
        return card(
            ft.Row(
                alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                vertical_alignment=ft.CrossAxisAlignment.CENTER,
                controls=[
                    ft.Column(spacing=2, expand=True, controls=[txt(self.t("global_speed_title"), 14, BOLD), self.speed_text]),
                    btn(self.t("edit"), self.open_speed_sheet, bg=WHITE, icon=ft.Icons.TUNE),
                ],
            ),
            bg=YELLOW,
        )

    def open_speed_sheet(self, e):
        saved = int(self.db.get("global_speed", 30))
        label = txt(f"{saved} {self.t('mbps')}", 22, BOLD)
        slider = ft.Slider(min=1, max=100, divisions=99, value=min(max(saved, 1), 100), active_color=MINT, label="{value}")
        manual = field(self.t("manual_speed"), str(saved), keyboard=ft.KeyboardType.NUMBER)
        manual.input_filter = ft.NumbersOnlyInputFilter()

        def on_slider(ev):
            val = int(round(slider.value))
            manual.value = str(val)
            manual.error = None
            label.value = f"{val} {self.t('mbps')}"
            self.page.update()

        def on_manual(ev):
            try:
                val = int(manual.value)
            except (TypeError, ValueError):
                return
            manual.error = None
            label.value = f"{val} {self.t('mbps')}"
            if 1 <= val <= 100:
                slider.value = val
            self.page.update()

        slider.on_change = on_slider
        manual.on_change = on_manual

        async def save(ev):
            try:
                val = int(manual.value)
            except (TypeError, ValueError):
                val = 0
            if not 1 <= val <= 1000:
                manual.error = self.t("invalid_number")
                self.page.update()
                return
            self.page.pop_dialog()
            try:
                async with self.busy():
                    await self.rcall(self.router.set_global_speed, val)
            except RouterError as ex:
                self.report(ex)
                return

            def _mut(db):
                db["global_speed"] = val

            self.db = await asyncio.to_thread(storage.update_db, _mut)
            if self.speed_text is not None:
                self.speed_text.value = f"{val} {self.t('mbps')}"
            self.toast(self.t("speed_applied", val=val, unit=self.t("mbps")), "ok")

        def cancel(ev):
            self.page.pop_dialog()

        self.open_sheet([
            section_title(ft.Icons.SPEED, self.t("global_speed_title"), CORAL),
            label,
            slider,
            manual,
            ft.Row(spacing=8, controls=[
                btn(self.t("save_apply"), save, bg=MINT, icon=ft.Icons.CHECK_CIRCLE, expand=True),
                btn(self.t("cancel"), cancel, bg=WHITE, icon=ft.Icons.CLOSE, expand=True),
            ]),
        ])

    # ==========================================
    # تبويب 2: الواي فاي
    # ==========================================
    async def render_wifi(self, token, force=False):
        st = None
        if self.supports(CAP_WIFI):
            if force or self._stale():
                self.show_loading()
            st = await self.fetch_status(force)
            if token != self.nav_token:
                return

        controls = []
        if self.supports(CAP_WIFI) and st is not None:
            controls.append(card(
                ft.Column(spacing=6, controls=[
                    section_title(ft.Icons.WIFI, self.t("wifi_toggle_title"), MINT),
                    self.wifi_row(self.t("wifi_2g"), Connection.HOST_2G, getattr(st, "wifi_2g_enable", True)),
                    self.wifi_row(self.t("wifi_5g"), Connection.HOST_5G, getattr(st, "wifi_5g_enable", True)),
                ]),
                bg=YELLOW,
            ))
        else:
            controls.append(card(txt(self.t("wifi_unsupported"), 13), bg=YELLOW))

        controls.append(self.qr_card())
        self.set_body(controls)

    def qr_card(self) -> ft.Container:
        saved = self.db.get("ssid", {})
        band = {"v": "2g"}
        ssid_f = field(self.t("ssid_label"), saved.get("2g", ""))
        pass_f = field(self.t("wifi_password"), password=True)
        hidden = ft.Switch(value=False, active_color=CORAL)
        qr_box = ft.Container(alignment=ft.Alignment(0, 0))

        def on_band(e):
            sel = list(e.control.selected)
            if sel:
                band["v"] = sel[0]
                ssid_f.value = self.db.get("ssid", {}).get(band["v"], "")
                self.page.update()

        async def gen(e):
            ssid = (ssid_f.value or "").strip()
            if not ssid:
                ssid_f.error = self.t("ssid_required")
                self.page.update()
                return
            ssid_f.error = None
            pw = pass_f.value or ""
            try:
                png = await asyncio.to_thread(qr_png, wifi_payload(ssid, pw, bool(hidden.value)))
            except Exception as ex:  # noqa: BLE001
                log.exception("qr failed")
                self.toast(f"{self.t('err_other')}\n{ex}", "err")
                return

            def _mut(db):
                db["ssid"][band["v"]] = ssid

            self.db = await asyncio.to_thread(storage.update_db, _mut)

            col = [
                txt(self.t("scan_qr"), 13, BOLD, text_align=ft.TextAlign.CENTER),
                ft.Container(
                    content=ft.Image(src=png, width=230, height=230, fit=ft.BoxFit.CONTAIN),
                    bgcolor=WHITE,
                    padding=10,
                    border_radius=14,
                    border=ft.Border.all(2, INK),
                ),
                txt(ssid, 13, color=MUTED),
            ]
            if pw:
                async def copy_pw(ev):
                    await self.copy(pw, self.t("wifi_password"))

                col.append(btn(self.t("copy_password"), copy_pw, bg=WHITE, icon=ft.Icons.CONTENT_COPY))
            qr_box.content = ft.Column(horizontal_alignment=ft.CrossAxisAlignment.CENTER, spacing=10, controls=col)
            self.page.update()

        return card(
            ft.Column(
                spacing=12,
                horizontal_alignment=ft.CrossAxisAlignment.STRETCH,
                controls=[
                    section_title(ft.Icons.QR_CODE_2, self.t("qr_title"), SKY),
                    txt(self.t("qr_help"), 12, color=MUTED),
                    ft.SegmentedButton(
                        selected=["2g"],
                        allow_empty_selection=False,
                        show_selected_icon=False,
                        on_change=on_band,
                        segments=[ft.Segment(value="2g", label=txt("2.4GHz", 13)), ft.Segment(value="5g", label=txt("5GHz", 13))],
                    ),
                    ssid_f,
                    pass_f,
                    ft.Row(
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                        vertical_alignment=ft.CrossAxisAlignment.CENTER,
                        controls=[txt(self.t("hidden_network"), 14, W600, expand=True), hidden],
                    ),
                    btn(self.t("gen_qr"), gen, bg=MINT, icon=ft.Icons.QR_CODE_2),
                    qr_box,
                    txt(self.t("qr_privacy"), 11, color=MUTED),
                ],
            ),
            bg=WHITE,
        )

    # ==========================================
    # تبويب 3: الخط والـ DNS
    # ==========================================
    async def render_line(self, token, force=False):
        self.show_loading()
        wan, dns = "-", "-"
        if self.supports(CAP_IPV4):
            try:
                ipv4 = await self.rcall(self.router.get_ipv4_status)
                wan = str(getattr(ipv4, "wan_ipv4_ipaddr", None) or "-")
                dns = f"{getattr(ipv4, 'wan_ipv4_pridns', None) or '-'} / {getattr(ipv4, 'wan_ipv4_snddns', None) or '-'}"
            except RouterError as ex:
                if ex.kind == "auth":
                    raise
        dsl_cards = []
        if self.supports(CAP_DSL):
            try:
                dsl = await self.rcall(self.router.get_dsl_status)
                dsl_cards = self.build_dsl_cards(dsl)
            except RouterError as ex:
                if ex.kind == "auth":
                    raise
                dsl_cards = [card(txt(self.err_text(ex), 13, color=CORAL), bg=WHITE)]
        if token != self.nav_token:
            return

        controls = []
        if self.supports(CAP_IPV4):
            def copier(value):
                async def _c(e):
                    await self.copy(value)

                return _c

            controls.append(card(
                ft.Column(spacing=6, controls=[
                    section_title(ft.Icons.PUBLIC, self.t("conn_info"), SKY),
                    ft.Row(vertical_alignment=ft.CrossAxisAlignment.CENTER, controls=[
                        txt(f"{self.t('wan_ip')}{wan}", 14, W600, expand=True, selectable=True),
                        ft.IconButton(icon=ft.Icons.CONTENT_COPY, tooltip=self.t("copy"), on_click=copier(wan)),
                    ]),
                    txt(f"{self.t('dns_servers')}{dns}", 13, color=MUTED, selectable=True),
                ]),
                bg=SKY,
            ))
        if dsl_cards:
            controls.extend(dsl_cards)
        elif not self.supports(CAP_DSL):
            controls.append(card(
                ft.Column(spacing=10, controls=[
                    txt(self.t("line_unsupported"), 13),
                    btn(self.t("open_router_page"), self.open_router_page, bg=WHITE, icon=ft.Icons.OPEN_IN_BROWSER),
                ]),
                bg=YELLOW,
            ))

        controls.append(self.dns_card())
        controls.append(btn(self.t("refresh_line"), self.on_refresh, bg=MINT, icon=ft.Icons.REFRESH))
        self.set_body(controls)

    def build_dsl_cards(self, dsl):
        def num(v):
            try:
                return float(v)
            except (TypeError, ValueError):
                return 0.0

        down_curr = round(num(dsl.downstream_curr_rate) / 1000, 1)
        up_curr = round(num(dsl.upstream_curr_rate) / 1000, 1)
        down_max = round(num(dsl.downstream_max_rate) / 1000, 1)
        up_max = round(num(dsl.upstream_max_rate) / 1000, 1)
        snr_d, snr_u = num(dsl.downstream_noise_margin), num(dsl.upstream_noise_margin)
        att_d, att_u = num(dsl.downstream_attenuation), num(dsl.upstream_attenuation)
        hrs, mins = divmod(int(num(dsl.uptime)) // 60, 60)

        if snr_d >= 10 and att_d <= 25:
            msg, col, icon = self.t("diag_excellent"), MINT, ft.Icons.STAR
        elif snr_d >= 6 and att_d <= 35:
            msg, col, icon = self.t("diag_good"), YELLOW, ft.Icons.CHECK_CIRCLE
        else:
            msg, col, icon = self.t("diag_bad"), CORAL, ft.Icons.WARNING_AMBER_ROUNDED

        def row(icon_name, color, text, size=13):
            return ft.Row(spacing=8, vertical_alignment=ft.CrossAxisAlignment.CENTER, controls=[
                ft.Icon(icon_name, color=color, size=20),
                txt(text, size, W600, expand=True),
            ])

        modulation = getattr(dsl, "modulation", "") or ""
        title = self.t("line_status") + (f" ({modulation})" if modulation else "")
        info = card(
            ft.Column(spacing=10, controls=[
                section_title(ft.Icons.CABLE, title, YELLOW),
                row(ft.Icons.ARROW_DOWNWARD, MINT, f"{self.t('down_speed')}{down_curr} {self.t('mbps')} ({self.t('max_lbl')}{down_max})"),
                row(ft.Icons.ARROW_UPWARD, SKY, f"{self.t('up_speed')}{up_curr} {self.t('mbps')} ({self.t('max_lbl')}{up_max})"),
                ft.Divider(color=INK, height=1),
                row(ft.Icons.SHOW_CHART, INK, f"{self.t('snr_lbl')}↓ {snr_d} dB | ↑ {snr_u} dB", 12),
                row(ft.Icons.SPEED, INK, f"{self.t('att_lbl')}↓ {att_d} dB | ↑ {att_u} dB", 12),
                row(ft.Icons.ACCESS_TIME, MUTED, f"{self.t('uptime_lbl')}{hrs}h {mins}m", 12),
            ]),
            bg=WHITE,
        )
        diag = card(row(icon, INK, msg, 14), bg=col)
        return [info, diag]

    def dns_card(self) -> ft.Container:
        rows = []
        for name, addr, bg in DNS_PRESETS:
            label = self.t(name) if name.startswith("dns_") else name

            def make(a):
                async def _c(e):
                    await self.copy(a)

                return _c

            rows.append(card(
                ft.Row(vertical_alignment=ft.CrossAxisAlignment.CENTER, controls=[
                    ft.Column(spacing=0, expand=True, controls=[txt(label, 14, BOLD), txt(addr, 13, color=MUTED)]),
                    ft.Icon(ft.Icons.CONTENT_COPY, color=INK, size=20),
                ]),
                bg=bg,
                padding=10,
                on_click=make(addr),
            ))
        return card(
            ft.Column(spacing=10, controls=[
                section_title(ft.Icons.SHIELD, self.t("dns_title"), MINT),
                txt(self.t("dns_help"), 12, color=MUTED),
                *rows,
            ]),
            bg=WHITE,
        )

    # ==========================================
    # تبويب 4: الخزنة
    # ==========================================
    async def render_vault(self, token, force=False):
        fmt = storage.vault_format()
        if fmt == "none":
            self.set_body(self.vault_setup_view(upgrade=False))
        elif fmt == "legacy":
            self.set_body(self.vault_setup_view(upgrade=True))
        elif self.vault_password is None:
            self.set_body(self.vault_unlock_view())
        else:
            try:
                data = await asyncio.to_thread(storage.load_vault, self.vault_password)
            except storage.VaultError:
                self.vault_password = None
                self.set_body(self.vault_unlock_view(self.t("vault_wrong_pass")))
                return
            self.set_body(self.vault_form_view(data))

    def vault_setup_view(self, upgrade: bool):
        pw1 = field(self.t("vault_master"), password=True)
        pw2 = field(self.t("vault_master_confirm"), password=True)
        err = txt("", 13, BOLD, CORAL)
        create_btn = btn(self.t("vault_upgrade_btn" if upgrade else "vault_create_btn"), None, bg=MINT, icon=ft.Icons.LOCK)

        async def create(e):
            if len(pw1.value or "") < 6:
                err.value = self.t("vault_pass_short")
                self.page.update()
                return
            if pw1.value != pw2.value:
                err.value = self.t("vault_pass_mismatch")
                self.page.update()
                return
            create_btn.disabled = True
            err.value = ""
            self.page.update()
            try:
                if upgrade:
                    data = await asyncio.to_thread(storage.load_legacy_vault)
                else:
                    data = storage.empty_vault()
                await asyncio.to_thread(storage.save_vault, pw1.value, data)
            except storage.VaultError:
                err.value = self.t("vault_corrupt")
                create_btn.disabled = False
                self.page.update()
                return
            self.vault_password = pw1.value
            self.toast(self.t("vault_ready"), "ok")
            await self.render_vault(self.nav_token)

        create_btn.on_click = create
        controls = [
            card(
                ft.Column(spacing=12, horizontal_alignment=ft.CrossAxisAlignment.STRETCH, controls=[
                    section_title(ft.Icons.LOCK, self.t("vault_title"), PURPLE),
                    txt(self.t("vault_upgrade_info" if upgrade else "vault_setup_info"), 13),
                    pw1,
                    pw2,
                    err,
                    create_btn,
                    txt(self.t("vault_warn_forget"), 12, color=MUTED),
                ]),
                bg=WHITE,
            )
        ]
        if upgrade:
            controls.append(self.vault_reset_button())
        return controls

    def vault_unlock_view(self, error=""):
        pw = field(self.t("vault_master"), password=True)
        err = txt(error, 13, BOLD, CORAL)
        unlock_btn = btn(self.t("vault_unlock_btn"), None, bg=MINT, icon=ft.Icons.LOCK_OPEN)

        async def unlock(e):
            unlock_btn.disabled = True
            err.value = ""
            self.page.update()
            try:
                await asyncio.to_thread(storage.load_vault, pw.value or "")
            except storage.VaultError:
                err.value = self.t("vault_wrong_pass")
                unlock_btn.disabled = False
                self.page.update()
                return
            self.vault_password = pw.value
            await self.render_vault(self.nav_token)

        unlock_btn.on_click = unlock
        pw.on_submit = unlock
        return [
            card(
                ft.Column(spacing=12, horizontal_alignment=ft.CrossAxisAlignment.STRETCH, controls=[
                    section_title(ft.Icons.LOCK, self.t("vault_title"), PURPLE),
                    txt(self.t("vault_locked_info"), 13),
                    pw,
                    err,
                    unlock_btn,
                ]),
                bg=WHITE,
            ),
            self.vault_reset_button(),
        ]

    def vault_reset_button(self):
        async def do_reset():
            await asyncio.to_thread(storage.reset_vault)
            self.vault_password = None
            self.toast(self.t("vault_reset_done"), "warn")
            await self.render_vault(self.nav_token)

        def ask(e):
            self.confirm(self.t("vault_reset_title"), self.t("vault_reset_body"), do_reset, danger=True)

        return ft.TextButton(
            content=self.t("vault_forgot"),
            on_click=ask,
            style=ft.ButtonStyle(color=CORAL),
        )

    def vault_form_view(self, data):
        user_f = field(self.t("isp_user"), data.get("isp_user", ""))
        pass_f = field(self.t("isp_pass"), data.get("isp_pass", ""), password=True)
        notes_f = field(self.t("isp_notes"), data.get("notes", ""))

        def copier(control, label):
            async def _c(e):
                if control.value:
                    await self.copy(control.value, label)

            return _c

        async def save(e):
            payload = {"isp_user": user_f.value or "", "isp_pass": pass_f.value or "", "notes": notes_f.value or ""}
            try:
                await asyncio.to_thread(storage.save_vault, self.vault_password, payload)
            except Exception as ex:  # noqa: BLE001
                self.report(ex)
                return
            self.toast(self.t("vault_saved"), "ok")

        async def lock(e):
            self.vault_password = None
            await self.render_vault(self.nav_token)

        return [
            card(
                ft.Column(spacing=12, horizontal_alignment=ft.CrossAxisAlignment.STRETCH, controls=[
                    section_title(ft.Icons.LOCK_OPEN, self.t("vault_title"), PURPLE),
                    txt(self.t("vault_sub"), 12, color=MUTED),
                    ft.Row(vertical_alignment=ft.CrossAxisAlignment.CENTER, controls=[
                        ft.Container(content=user_f, expand=True),
                        ft.IconButton(icon=ft.Icons.CONTENT_COPY, tooltip=self.t("copy"), on_click=copier(user_f, self.t("isp_user"))),
                    ]),
                    ft.Row(vertical_alignment=ft.CrossAxisAlignment.CENTER, controls=[
                        ft.Container(content=pass_f, expand=True),
                        ft.IconButton(icon=ft.Icons.CONTENT_COPY, tooltip=self.t("copy"), on_click=copier(pass_f, self.t("isp_pass"))),
                    ]),
                    notes_f,
                    ft.Row(spacing=8, controls=[
                        btn(self.t("save_vault"), save, bg=MINT, icon=ft.Icons.CHECK_CIRCLE, expand=True),
                        btn(self.t("vault_lock_btn"), lock, bg=WHITE, icon=ft.Icons.LOCK, expand=True),
                    ]),
                ]),
                bg=PURPLE,
            )
        ]

import flet as ft

from ui import RouterApp


def main(page: ft.Page):
    RouterApp(page).start()


ft.run(main)

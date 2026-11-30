from pathlib import Path
import runpy
import sys

from playwright.sync_api import Browser


script = Path(sys.argv[1]).resolve()
original = Browser.new_context
attempts = []


def isolated(self, **options):
    options["service_workers"] = "block"
    context = original(self, **options)

    def block(socket):
        attempts.append("WebSocket")
        socket.close()

    context.route_web_socket("**/*", block)
    return context


Browser.new_context = isolated
sys.argv = [str(script)]
runpy.run_path(str(script), run_name="__main__")
if attempts:
    raise RuntimeError("Unexpected WebSocket in a packaged Preview check")

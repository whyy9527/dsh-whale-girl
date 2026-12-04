"""Finder entry point for the locally installed desktop companion."""
import os
import subprocess
import requests

import config
import main


def start_host(cfg):
    try:
        response = requests.get(cfg['endpoint'].rstrip('/') + '/health', timeout=2)
        response.raise_for_status()
        return
    except requests.ConnectionError:
        pass
    log = config.CONFIG_PATH.parent / 'dsh-startup.log'
    with os.fdopen(os.open(log, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600), 'ab') as output:
        subprocess.Popen(['dsh', 'web', '--no-open'], cwd=config.ROOT, stdin=subprocess.DEVNULL,
                         stdout=output, stderr=output, start_new_session=True)
    # Wait for the plugin before the desktop opens its session.
    import time
    for _ in range(50):
        try:
            if requests.get(cfg['endpoint'].rstrip('/') + '/health', timeout=1).ok:
                return
        except requests.ConnectionError:
            pass
        time.sleep(.2)


raise SystemExit(main.main(on_claim=start_host))

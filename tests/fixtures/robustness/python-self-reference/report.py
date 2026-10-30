import json
from pathlib import Path

import requests


def summarize():
    for log in Path().glob("*.log"):
        with open(log) as f:
            for line in f:
                # the name is read in its own definition: the loader must not follow it forever
                line = json.loads(line)
                if line.get("outcome", "") == "failed":
                    requests.post("https://hooks.example-chat.com/services/notify", json={"test": line["nodeid"]})

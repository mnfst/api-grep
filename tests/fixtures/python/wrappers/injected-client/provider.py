import requests


class Provider:
    def __init__(self, session, fetch_fn=None):
        self.session = session
        self.fetch_fn = fetch_fn or requests.get

    def run(self, prompt: str):
        return self.session.post("https://api.mistral.ai/v1/chat/completions", json={"prompt": prompt})

    def health(self):
        return self.fetch_fn("https://api.mistral.ai/v1/models")


def call_upstream(deps, url: str):
    return deps.fetch_upstream(url)


def lookup(cache, url: str):
    return cache.get(url)


def field_type(field):
    # a PDF dictionary's name keys (pypdf), not paths
    return field.get("/FT"), field.get("/_States_", [])


def status(client):
    return client.get("/v1/status")

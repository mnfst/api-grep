import requests


class Base:
    def __init__(self, hparams):
        self.hparams = hparams


class TextModel(Base):
    def __init__(self, hparams):
        super().__init__(hparams)
        # merged into itself: a key read goes back through the same dict
        self.hparams = {**self.hparams, **self.hparams["text_config"]}


class Mpt(TextModel):
    def upload(self):
        if self.hparams["attn_config"]["clip_qkv"] is not None:
            requests.post("https://hub.example-models.com/v1/models", json={"clip": self.hparams["attn_config"]["clip_qkv"]})

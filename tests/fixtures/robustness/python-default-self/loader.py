import requests


def weights(dtype=dtype(), url="https://hub.example-models.com/v1/weights"):
    return requests.get(url, params={"dtype": str(dtype)})

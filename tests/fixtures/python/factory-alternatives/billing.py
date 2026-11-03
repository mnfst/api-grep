import os

import requests

BILLING_API = "https://api.example-billing.com"


class FakeBilling:
    """Used in development: charges nothing."""

    def charge(self, customer, amount):
        return {"ok": True}


class Billing:
    def charge(self, customer, amount):
        return requests.post(f"{BILLING_API}/v1/charges", json={"customer": customer, "amount": amount})


def billing_client():
    if os.environ.get("BILLING_FAKE"):
        return FakeBilling()
    return Billing()


def checkout(customer):
    client = billing_client()
    return client.charge(customer, 1200)

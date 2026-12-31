import os

from cerebras.cloud.sdk import AsyncCerebras, Cerebras

client = Cerebras(api_key=os.environ.get("CEREBRAS_API_KEY"))
gateway = AsyncCerebras(base_url="https://llm.example-gateway.com")


def answer(question):
    return client.chat.completions.create(
        model="llama3.1-8b",
        messages=[{"role": "user", "content": question}],
        max_completion_tokens=256,
    )


def continue_text(prefix):
    return client.completions.create(model="llama3.1-8b", prompt=prefix, max_tokens=32)


def available():
    return client.models.list()


def describe(model_id):
    return client.models.retrieve(model_id, format="openrouter")


def raw(question):
    return client.with_raw_response.chat.completions.create(model="llama3.1-8b", messages=[{"role": "user", "content": question}])


async def relay(question):
    return await gateway.chat.completions.create(model="llama3.1-70b", messages=[{"role": "user", "content": question}], stream=True)

import os

from together import AsyncTogether, Together

client = Together(api_key=os.environ["TOGETHER_API_KEY"])
proxy = AsyncTogether(base_url="https://llm.example-gateway.com/v1")


def summarize(text):
    return client.chat.completions.create(model="meta-llama/Llama-3.3-70B-Instruct-Turbo", messages=[{"role": "user", "content": text}])


def embed(chunks):
    return client.embeddings.create(model="BAAI/bge-base-en-v1.5", input=chunks)


def rank(query, documents):
    return client.rerank.create(model="Salesforce/Llama-Rank-V1", query=query, documents=documents)


def draw(prompt):
    return client.images.generate(model="black-forest-labs/FLUX.1-schnell", prompt=prompt, steps=4)


async def complete(prompt):
    return await proxy.completions.create(model="mistralai/Mixtral-8x7B-v0.1", prompt=prompt, max_tokens=64)

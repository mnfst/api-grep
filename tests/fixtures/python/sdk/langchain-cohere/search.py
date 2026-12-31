import os

from langchain_cohere import ChatCohere, CohereEmbeddings, CohereRerank

chat = ChatCohere(model="command-a-03-2025", temperature=0.2, cohere_api_key=os.environ["COHERE_API_KEY"])

proxied = ChatCohere(model="command-r7b-12-2024", base_url="https://llm.example-gateway.com")

embedder = CohereEmbeddings(model="embed-english-v3.0")

reranker = CohereRerank(model="rerank-v3.5", top_n=5)


def answer(question):
    return chat.invoke(question).content


async def stream(question):
    async for part in proxied.astream(question):
        print(part.content)

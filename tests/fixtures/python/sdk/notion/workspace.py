import os

from notion_client import AsyncClient, Client

notion = Client(auth=os.environ["NOTION_TOKEN"])
staging = AsyncClient(auth="secret_demo", base_url="https://notion-proxy.example-gateway.com")


def new_task(db_id, title):
    return notion.pages.create(
        parent={"data_source_id": db_id},
        properties={"Name": {"title": [{"text": {"content": title}}]}},
    )


def open_tasks(source_id):
    return notion.data_sources.query(data_source_id=source_id, filter={"property": "Done", "checkbox": {"equals": False}}, page_size=50)


def rename(page_id, title):
    return notion.pages.update(page_id, properties={"Name": {"title": [{"text": {"content": title}}]}})


def page(page_id):
    return notion.pages.retrieve(page_id, filter_properties=["title"])


def children(block_id):
    return notion.blocks.children.list(block_id, page_size=100)


def add_text(block_id, text):
    return notion.blocks.children.append(block_id, children=[{"object": "block", "type": "paragraph", "paragraph": {"rich_text": [{"text": {"content": text}}]}}])


def find(text):
    return notion.search(query=text, filter={"property": "object", "value": "page"})


def remove(block_id):
    return notion.blocks.delete(block_id)


async def whoami():
    return await staging.users.me()

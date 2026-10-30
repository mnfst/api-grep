from mcp.server.fastmcp import FastMCP
from mcp.types import TextContent

app = FastMCP("notes")


@app.tool()
def note(text: str) -> TextContent:
    return TextContent(type="text", text=text)

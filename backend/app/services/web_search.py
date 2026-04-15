from tavily import TavilyClient
from app.config import settings


def search_web(query: str) -> str:
    if not settings.tavily_api_key:
        return f"Web search not configured. Query was: {query}"

    client = TavilyClient(api_key=settings.tavily_api_key)
    response = client.search(query=query, search_depth="basic", max_results=5)

    results = response.get("results", [])
    snippets = [f"• {r['title']}: {r.get('content', '')}" for r in results]
    return "\n".join(snippets) if snippets else "No results found."

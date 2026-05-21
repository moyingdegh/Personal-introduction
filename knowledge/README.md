# 知识库使用说明

将你的 Markdown 文档放到本目录下。然后在 `knowledge/index.json` 中按照下面格式添加文档配置：

```json
[
  {
    "title": "独立站搭建指南",
    "path": "knowledge/independent-site.md"
  },
  {
    "title": "Obsidian 知识管理",
    "path": "knowledge/obsidian-knowledge.md"
  }
]
```

问答机器人会读取 `index.json` 中的配置，加载对应 Markdown 内容，并基于文档内容返回检索结果。

如果不想配置外部 Markdown，机器人也会自动回退到当前页面的文本内容作为知识库。

> 注意：如果你直接用 `file://` 打开页面，浏览器通常会阻止 `fetch` 读取本地 Markdown。请通过本地 HTTP 服务器访问，例如：
>
> - VS Code Live Server
> - `python -m http.server`
> - `npx serve .`
>
> 这样页面才能正常加载外部知识库内容。

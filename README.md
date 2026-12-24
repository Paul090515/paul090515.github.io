# Paul 的 AI 书架

**[打开在线书架](https://paul090515.github.io/)**

按书名、产品或任务搜索，手机和电脑都能直接打开阅读页。

## 发布一本新书

在 Paul090515 账号下公开发布项目并启用 GitHub Pages。等 `https://paul090515.github.io/仓库名/` 能直接打开 HTML 正文，书架就能收录。无需在导航仓库里手工添加卡片。

**不需要为书架填写颜色、图标或分类。** 正常写书名和简介、做好阅读页即可。例如，书名为「Muse 使用白皮书」，页面封面带有 Muse 标识时，书架会使用白色封面和已有的标识，归入「对话与研究」。即使副标题提到团队协作，Mira 也会保留在「编程开发」。

| 书卡内容 | 自动识别方式 |
| --- | --- |
| 标题 | 读取阅读页的 `<title>`，缺少时尝试网页分享标题和主标题。 |
| 简介 | 同步仓库 About 的 Description。清空后书卡也会清空简介。 |
| 封面 | 先识别书名、主标题、仓库名和简介里的颜色词，例如「白皮书」和 `whitepaper`。没有颜色词时，尝试网页的 `theme-color` 颜色名或三位、六位十六进制色值，再按分类配色。支持黑、白、蓝、绿、橙、红、紫、黄、粉、灰。 |
| 品牌图标 | 优先找阅读页带有 logo 或 brand 标识的图片，其次找网页图标或带品牌标识的分享图。优先使用同一项目内的文件。浏览器还会尝试 `assets/brand.svg`、`assets/brand.png`、`assets/brand.webp` 和页面内嵌的品牌图片。仍未找到时使用书架缓存的图标，最后回退到通用书本图案。 |
| 分类 | 先看书名中的产品和用途，再参考仓库名、Topics、网页和仓库简介及正文开头。归入「对话与研究」「办公协作」「编程开发」或「实用工具」。线索不足时归入「其他」。 |
| 编号 | 同批新书按仓库创建时间顺延。已分配的编号保存在书架中，改名、换分类或重新上架均保留。原有工具的 11、12 号仍保留，普通工具不占用新书号。 |

书架通常读取网页开头 16 KiB。若常规图标文件都不可用，浏览器可从页面开头 256 KiB 中寻找内嵌的 Base64 图标。书架会跳过没有品牌标识的普通正文插图。

## 说明书里没有图标时

1. **照常写书名。** 例如「Obsidian 使用白皮书」。书架从主标题提取完整产品名。副标题或正文里提到的其他产品不参与匹配。
2. **检查已有来源。** 书架优先使用书中的图标，其次查找[预先核对的来源](.github/official-icons.mjs)和[自动核验名单](.github/verified-sites.json)。遇到缺图的新产品，后台先按完整产品名检索 [Homebrew 软件目录](https://formulae.brew.sh/docs/api/)。
3. **查找 Homebrew 没有收录的产品。** 后台按完整产品名检索 [Simple Icons 品牌目录](https://github.com/simple-icons/simple-icons/blob/master/data/simple-icons.json)和 [2FA Directory 网站目录](https://2fa.directory/api)，也会查看书中已有的 `sources.json` 里标为「官网」的链接。网站目录的域名和品牌资料或书内官网一致时，直接核对该站。只有一条域名线索时，后台会用公开产品名搜索 [Wikidata 的官方网站字段](https://www.wikidata.org/wiki/Property:P856)。只采纳有中文或英文维基百科条目、且现用官网与线索一致的结果。不会把说明书正文、简介或仓库地址作为搜索词。
4. **核对官网。** 书架不会直接访问书中给出的外部链接。缺少书内官网链接时，域名还须与产品名或目录中的别名吻合。官网页面须能确认产品名，图标须来自该站，格式为 PNG 或 ICO，最大 256 KiB。页面未声明图标时会尝试同站的 `/favicon.ico`。
5. **登记和缓存。** 图标通过检查后，后台将产品名、核验来源、官网和图标地址写入自动核验名单。图标保存在书架内，读者无需连接产品官网。后续同步会复用缓存，书里补上的图标始终优先。

网站名称和域名数据来自 [2factorauth](https://github.com/2factorauth) 维护的 [2FA Directory](https://2fa.directory/)。书架只读取公开目录，不涉及个人账号或验证码。

预先核对过的官网来源包括 Muse、Mira、Orca、Notion、Cursor、Kimi、千问办公、豆包工作、DeepSeek、Gemini、Claude、OpenAI、ChatGPT、Figma、NotebookLM、Canva、Antigravity 和 Perplexity。Claude Code、Codex、Grok 和 WorkBuddy 沿用书架已有的品牌图。

新书可以先上架，官网图标可能要到下一次后台同步才显示。来源不足、同名产品对应多个官网、资料互相矛盾或找不到合适图标时，书架会保留通用书本图案，后续同步会重试。已经登记的产品不会自动换到另一个域名。

## 更新与校正

打开或刷新书架时，浏览器会检查公开项目。GitHub Actions 计划在每小时第 17 分钟检查并保存有变化的目录，实际运行时间可能稍有延迟。也可以在[更新在线书架](https://github.com/Paul090515/paul090515.github.io/actions/workflows/shelf.yml)中选择 **Run workflow**。接口不可用时仍可阅读上次发布的目录。某本书的页面暂时不可用或标题为空时，保留已有标题与封面，简介仍可独立更新。

仅在识别结果需要纠正时使用以下选项。需要指定分类时，可在仓库 Topics 中加入 `shelf-talk`、`shelf-office`、`shelf-dev`、`shelf-tools` 或 `shelf-other`。该设置优先于阅读页和关键词匹配。加入 `shelf-hide` 可隐藏自动收录的项目。最初的 12 个固定入口保留。

也可以在阅读页的 `<head>` 开头、长脚本和内嵌图片之前，按需加入以下任意一行。图标使用项目内的相对路径。

```html
<meta name="shelf-category" content="dev">
<meta name="shelf-color" content="black">
<meta name="shelf-icon" content="assets/brand.svg">
```

`shelf-category` 的取值为 `talk`、`office`、`dev`、`tools` 或 `other`。`shelf-color` 的取值为 `black`、`white`、`blue`、`green`、`orange`、`red`、`purple`、`yellow`、`pink` 或 `gray`。

自动收录仅面向公开、启用 Pages、未归档且未停用的个人仓库。跳过导航仓库、下载附件和重定向页面。单独修改 README 不会改变书卡，除非它同时改变了阅读页或仓库简介。

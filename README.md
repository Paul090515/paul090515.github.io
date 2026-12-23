# Paul 的 AI 书架

**[打开在线书架](https://paul090515.github.io/)**

按书名、产品或任务搜索，手机和电脑都能直接打开阅读页。

## 发布一本新书

在 Paul090515 账号下公开发布项目并启用 GitHub Pages。等 `https://paul090515.github.io/仓库名/` 能直接打开 HTML 正文，书架就能收录。无需在导航仓库里手工添加卡片。

例如，阅读页标题为「极光使用说明黑皮书」，仓库简介写着「用极光完成代码开发」，项目在 `assets/brand.svg` 放了产品图标。书架会显示带品牌图标的黑色封面，归入「编程开发」，并自动分配编号。

| 书卡内容 | 自动匹配规则 |
| --- | --- |
| 标题 | 读取已发布阅读页的 `<title>`。修改后需要重新发布该项目的 Pages。 |
| 简介 | 读取仓库首页 About 的 Description。清空简介会移除相应文字。 |
| 封面 | 优先识别书名，再看仓库名和简介。例如「白皮书」和 `whitepaper` 都使用白色系。支持黑、白、蓝、绿、橙、红、紫、黄、粉、灰。缺少颜色信息时使用分类配色。 |
| 品牌图标 | 优先使用阅读页指定的图标或项目内的网页图标。新书也会依次尝试 `assets/brand.svg`、`assets/brand.png`、`assets/brand.webp`。缺图时显示书本图案。原有书籍保留本地图标备份。 |
| 编号 | 沿用原有 01–14 号，两款工具的 11、12 号保留且不显示。新书从 15 号起顺延，同批按仓库创建时间分配。后台把编号保存到 `index.html`，改标题、调整分类、暂时隐藏后再上架均沿用已保存的编号。普通工具不占用新书号。 |
| 分类 | 根据产品、标题、仓库名、Topics 和简介匹配「对话与研究」「办公协作」「编程开发」「实用工具」。无法判断时归入「其他」。 |

## 更新与校正

打开或刷新书架时，浏览器会检查公开项目。GitHub Actions 计划在每小时第 17 分钟检查并保存有变化的目录，实际运行时间可能稍有延迟。也可以在[更新在线书架](https://github.com/Paul090515/paul090515.github.io/actions/workflows/shelf.yml)中选择 **Run workflow**。接口不可用时仍可阅读上次发布的目录。某本书的页面暂时不可用或标题为空时，保留已有标题与封面，简介仍可独立更新。

一般无需额外配置。需要指定分类时，可在仓库 Topics 中加入 `shelf-talk`、`shelf-office`、`shelf-dev`、`shelf-tools` 或 `shelf-other`。该设置优先于阅读页和关键词匹配。加入 `shelf-hide` 可隐藏自动收录的项目。最初的 12 个固定入口保留。

也可以在阅读页的 `<head>` 开头、长脚本和内嵌图片之前，按需加入以下任意一行。书架只读取页面前 16 KiB。图标使用项目内的相对路径。

```html
<meta name="shelf-category" content="dev">
<meta name="shelf-color" content="black">
<meta name="shelf-icon" content="assets/brand.svg">
```

`shelf-category` 的取值为 `talk`、`office`、`dev`、`tools` 或 `other`。`shelf-color` 的取值为 `black`、`white`、`blue`、`green`、`orange`、`red`、`purple`、`yellow`、`pink` 或 `gray`。

自动收录仅面向公开、启用 Pages、未归档且未停用的个人仓库。跳过导航仓库、下载附件和重定向页面。单独修改 README 不会改变书卡，除非它同时改变了阅读页或仓库简介。

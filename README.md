# Paul 的 AI 书架

**[打开在线书架](https://paul090515.github.io/)**

按书名、工具或任务搜索，手机和电脑均可直接在线阅读。

## 发布或更新项目

在 Paul090515 账号下公开发布项目并启用 GitHub Pages。等默认的 `https://paul090515.github.io/仓库名/` 能直接打开 HTML 正文，书架就能收录。新项目和已收录的项目都使用以下两个来源。

| 书卡内容 | 修改位置 |
| --- | --- |
| 标题 | 项目阅读页 HTML 的 `<title>`，修改后需重新发布该项目的 Pages |
| 简介 | GitHub 仓库首页 About 里的 Description，保存后即可同步 |

首次收录后，书卡的封面、分类和原链接保持不变。更新标题和简介后，搜索也会使用新文字。单独改 README 或正文里的标题不会改变书卡，除非它同时改变了网页的 `<title>`。

打开或刷新书架时，浏览器会检查新项目和已有书卡的标题、简介。GitHub Actions 每小时第 17 分钟也会检查一次，实际运行时间可能稍有延迟。若某个阅读页暂时无法加载或标题为空，保留它上次的标题，仓库简介仍可独立更新。清空仓库简介会移除对应文字。GitHub 接口不可用时，读者仍可查看上次发布的静态目录。也可以在 [更新在线书架](https://github.com/Paul090515/paul090515.github.io/actions/workflows/shelf.yml) 选择 **Run workflow** 手动同步。

<details>
<summary>收录与分类规则</summary>

- 自动跳过书架自身、私有、已归档、已停用和未启用 Pages 的仓库。首次收录需要页面可匿名访问，不接受下载附件或重定向。
- 新项目按标题、仓库名、简介和 Topics 分类，无法判断时放在「其他」。可在首次收录前添加 `shelf-talk`、`shelf-office`、`shelf-dev`、`shelf-tools` 或 `shelf-other` 指定分类。
- 如不希望自动收录，请在仓库 Topics 中加上 `shelf-hide`。已自动收录的项目会在下一次静态同步时移出。原有 12 张书卡始终保留，符合收录条件时同步标题和简介。

</details>

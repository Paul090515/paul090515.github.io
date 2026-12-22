# Paul 的 AI 书架

**[打开在线书架](https://paul090515.github.io/)**

按书名、工具或任务搜索，手机和电脑均可直接在线阅读。

## 发布新项目

在 Paul090515 账号下公开发布项目并启用 GitHub Pages。等默认的 `https://paul090515.github.io/仓库名/` 能直接打开 HTML 正文，书架就能收录。标题取自网页的 `<title>`，简介取自 GitHub 仓库的 Description。

打开书架时，浏览器会检查新项目。GitHub Actions 每小时第 17 分钟也会检查一次，实际运行时间可能稍有延迟。查询失败时，读者仍可查看已发布的静态书架。也可以在 [更新在线书架](https://github.com/Paul090515/paul090515.github.io/actions/workflows/shelf.yml) 选择 **Run workflow** 手动同步。

<details>
<summary>收录与分类规则</summary>

- 自动跳过书架自身、私有、已归档、已停用和未启用 Pages 的仓库。首次收录需要页面可匿名访问，不接受下载附件或重定向。
- 新项目按标题、仓库名、简介和 Topics 分类，无法判断时放在「其他」。可在首次收录前添加 `shelf-talk`、`shelf-office`、`shelf-dev`、`shelf-tools` 或 `shelf-other` 指定分类。
- 如不希望自动收录，请在仓库 Topics 中加上 `shelf-hide`。已自动收录的项目会在下一次静态同步时移出。手工编辑的原始书卡始终保留。

</details>

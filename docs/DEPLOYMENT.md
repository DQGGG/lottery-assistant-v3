部署指南 · Deployment Guide

本文档介绍如何部署自己的彩票助手 3.0 项目。

1. 项目地址

- GitHub 仓库： https://github.com/DQGGG/lottery-assistant-v3
- GitHub Pages： https://dqggg.github.io/lottery-assistant-v3/
- 双色球页面： https://dqggg.github.io/lottery-assistant-v3/
- 大乐透页面： https://dqggg.github.io/lottery-assistant-v3/dlt.html

2. GitHub Pages 自动部署

本项目已经配置 GitHub Actions 工作流：

".github/workflows/pages.yml"

部署步骤：

1. 登录 GitHub，打开 "DQGGG/lottery-assistant-v3" 仓库。
2. 进入 Settings → Pages。
3. 在 Build and deployment 中，将 Source 设置为 GitHub Actions。
4. 保存设置。
5. 向 "main" 分支提交代码后，工作流会自动部署网站。

也可以进入仓库的 Actions 页面，手动运行 Deploy to GitHub Pages 工作流。

部署完成后访问：

https://dqggg.github.io/lottery-assistant-v3/

注意：工作流配置了部分路径忽略规则，修改文档、测试文件等内容时，不一定触发网页部署。

3. 历史开奖数据自动更新

本项目配置了：

".github/workflows/update-data.yml"

自动更新任务：

- 每天北京时间 22:30 运行。
- 分别更新双色球和大乐透历史开奖数据。
- 如果没有新开奖数据，脚本不会产生无意义的提交。
- 数据有变化时，自动提交更新到 "main" 分支。

也可以在 GitHub Actions 中手动运行 Update Lottery Data 工作流。

4. 本地运行

环境要求

- Node.js 18 或更高版本。
- Python 3.10 或更高版本。

克隆仓库：

git clone https://github.com/DQGGG/lottery-assistant-v3.git
cd lottery-assistant-v3

启动本地服务器：

npm run serve

打开：

http://localhost:5173/

5. 运行测试

运行 JavaScript 测试：

npm test

运行 Python 数据处理测试：

npm run test:py

6. 数据更新命令

更新双色球和大乐透：

npm run update-data

只更新双色球：

npm run update:ssq

只更新大乐透：

npm run update:dlt

7. 部署说明

本项目是静态网站，GitHub Pages 部署不需要额外的前端构建步骤。

请保留 ".github/workflows/" 中的工作流配置，以及数据目录和项目运行所需的文件。

8. 版权与来源

本项目基于开源项目 "wanghao137/ssq-data-lab" (https://github.com/wanghao137/ssq-data-lab) 进行二次开发。

原项目采用 MIT License。本仓库保留原作者版权声明和许可证文本。使用、修改和分发时，请遵守仓库根目录 "LICENSE" 文件中的条款。

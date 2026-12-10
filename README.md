彩票助手 3.0 · Lottery Assistant

""GitHub Pages" (https://img.shields.io/badge/在线体验-GitHub%20Pages-brightgreen?style=flat-square&logo=github)" (https://dqggg.github.io/lottery-assistant-v3/)
""License: MIT" (https://img.shields.io/badge/License-MIT-blue?style=flat-square)" (./LICENSE)
""Tests" (https://img.shields.io/badge/测试-项目测试-success?style=flat-square)" (./tests)
""PWA" (https://img.shields.io/badge/PWA-支持安装-635bff?style=flat-square)" (./manifest.webmanifest)

中文 · "English" (./README.en.md)

一个集双色球、大乐透历史数据分析、智能随机选号、号码管理和开奖核对于一体的个人彩票数据分析工具。

本项目以公开历史开奖数据为基础，提供数据可视化、统计分析、随机号码生成和选号记录管理功能。

本工具不预测开奖号码，不承诺中奖，也不提高彩票理论中奖概率。

---

在线体验

- 软件首页（双色球）： https://dqggg.github.io/lottery-assistant-v3/
- 大乐透： https://dqggg.github.io/lottery-assistant-v3/dlt.html
- GitHub 项目仓库： https://github.com/DQGGG/lottery-assistant-v3
- 项目问题反馈： https://github.com/DQGGG/lottery-assistant-v3/issues

3.0 版本介绍

彩票助手 3.0 是在原有双色球 / 大乐透数据分析项目基础上继续开发的独立版本。

3.0 以保留原项目数据分析能力为基础，增加号码生成、选号记录管理和开奖核对等实用功能，目标是形成一个完整、易用的双色球与大乐透辅助分析工具。

主要功能

1. 双色球数据分析

- 历史开奖数据展示。
- 历史号码走势分析。
- 红球、蓝球冷热与遗漏统计。
- 奇偶、大小、和值、跨度等分布分析。
- 历史数据查询与统计图表。

2. 大乐透数据分析

- 大乐透独立数据分析页面。
- 前区、后区号码走势。
- 前区和后区冷热、遗漏分析。
- 号码分布与统计分析。
- 历史开奖数据查询。

3. 智能随机选号

- 支持双色球和大乐透号码生成。
- 提供不同随机采样与组合策略。
- 支持多注号码生成。
- 结合历史数据进行统计分析。
- 号码生成结果仅供娱乐和研究参考。

4. 选号历史管理

- 保存生成的号码组合。
- 双色球与大乐透记录分开管理。
- 查看已保存的号码。
- 支持删除任意单注号码。
- 保留其他号码记录，不必整批删除。

5. 开奖号码核对

- 支持输入指定开奖期号。
- 将保存的号码与对应期开奖号码进行核对。
- 显示命中号码及中奖等级信息。
- 双色球和大乐透分别核对。

6. 手机端使用

- 响应式页面布局。
- 支持手机浏览器访问。
- 支持 PWA 安装能力。
- 页面采用本地存储管理选号记录。

---

技术特点

- 原生 JavaScript ES Modules。
- HTML、CSS、SVG。
- 静态网页架构，无需传统前端构建流程。
- 历史数据采用 JSON 文件管理。
- 使用 GitHub Actions 自动化处理数据更新和项目部署。
- 使用 Node.js 和 Python 测试项目功能。

项目尽量保持轻量化，避免不必要的运行时依赖。

项目目录

lottery-assistant-v3/
├── index.html                 # 双色球首页
├── dlt.html                   # 大乐透页面
├── assets/
│   ├── styles.css             # 双色球页面样式
│   ├── dlt-styles.css         # 大乐透页面样式
│   └── js/                    # JavaScript 功能模块
├── data/                      # 历史开奖数据
├── docs/                      # 项目文档
├── tests/                     # 自动化测试
├── tools/                     # 数据处理工具
├── manifest.webmanifest       # PWA 配置
├── sw.js                      # Service Worker
├── package.json               # 项目脚本配置
└── LICENSE                    # MIT 许可证

本地运行

环境要求

- Node.js 18 或更高版本。
- Python 3.10 或更高版本。

克隆项目

git clone https://github.com/DQGGG/lottery-assistant-v3.git

cd lottery-assistant-v3

启动本地服务

npm run serve

打开：

http://localhost:5173/

运行测试

npm test

Python 数据处理测试：

npm run test:py

更新历史数据

双色球和大乐透：

npm run update-data

只更新双色球：

npm run update:ssq

只更新大乐透：

npm run update:dlt

项目部署

本项目使用 GitHub Pages 部署。

仓库地址：

https://github.com/DQGGG/lottery-assistant-v3

在线访问：

https://dqggg.github.io/lottery-assistant-v3/

向 "main" 分支提交更新后，由项目配置的 GitHub Actions 工作流执行相应部署任务。

项目来源与版权说明

本项目基于开源项目 "wanghao137/ssq-data-lab" (https://github.com/wanghao137/ssq-data-lab) 进行二次开发。

感谢原项目作者及贡献者提供的数据分析架构、统计模块、页面设计和基础功能。

本项目在原项目基础上进行了功能扩展、界面调整和独立版本开发。

原项目采用 MIT License。本仓库保留原项目的 "LICENSE" 文件及原作者版权声明。

本项目新增的代码和功能也遵循仓库中适用的许可证要求。

免责声明

1. 彩票开奖结果具有随机性，历史开奖数据不能预测未来结果。
2. 本软件提供的号码仅为随机组合及统计分析参考，不保证中奖。
3. 任何统计算法、随机采样方法或历史频率分析，都不能改变彩票开奖结果的理论概率。
4. 本软件仅供成年人学习、研究和娱乐使用。
5. 请理性对待彩票，不要超出个人经济承受能力参与投注。
6. 本项目不提供购彩服务，也不从用户购彩行为中获取收益。

参与项目

欢迎通过 GitHub Issues 反馈问题或提出改进建议。

- "提交问题" (https://github.com/DQGGG/lottery-assistant-v3/issues)
- "查看源代码" (https://github.com/DQGGG/lottery-assistant-v3)
- "查看原始开源项目" (https://github.com/wanghao137/ssq-data-lab)

License

本项目遵循 MIT License，具体内容请查看 "LICENSE" (./LICENSE)。使用、修改和分发时请遵守许可证中的版权声明及相关条件。

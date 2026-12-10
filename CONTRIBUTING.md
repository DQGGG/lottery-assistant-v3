贡献指南 · Contributing Guide

欢迎为彩票助手 3.0 提交 Issue 和 Pull Request。

本项目基于 "wanghao137/ssq-data-lab" (https://github.com/wanghao137/ssq-data-lab) 开发，并在此基础上持续扩展双色球和大乐透功能。提交贡献前，请阅读以下规范。

一、项目原则

1. 本项目不是彩票预测工具。 不接受任何声称能够预测下一期开奖或提高中奖概率的功能、模型和宣传内容。
2. 不接受涉及未成年人购彩引导的功能。
3. 数据来源应当透明、可替换。 不接受封闭式爬虫；数据获取失败时应提供清晰日志。
4. 避免不必要的依赖。 前端尽量保持原生 JavaScript 和零构建流程；数据抓取脚本尽量使用 Python 标准库。
5. 尊重开源许可。 修改和分发时必须保留原项目要求的版权声明及许可证内容。

二、开发环境

- Node.js ≥ 18
- Python ≥ 3.10
- 任意静态 HTTP 服务器

启动本地服务器：

npm run serve

访问：

http://localhost:5173/

运行测试：

npm test
npm run test:py

三、提交 Pull Request 前

- [ ] 为相关功能补充必要的测试。
- [ ] "npm test" 和 "npm run test:py" 均通过。
- [ ] 在本地服务器中手动检查修改涉及的页面和功能。
- [ ] 如果修改数据源逻辑，使用 fixture 测试离线路径。
- [ ] 不要手动修改由数据抓取脚本自动生成的数据文件。
- [ ] 不要提交无关文件、个人密钥或敏感信息。
- [ ] 保持代码改动清晰，避免引入不必要的依赖。

Commit message 建议使用：

feat(scope): add feature
fix(scope): fix issue
docs(scope): update documentation
chore(scope): maintenance

四、代码风格

- 前端使用原生 JavaScript ES Modules。
- 不随意引入构建工具或运行时依赖。
- 保持模块职责清晰，避免重复实现已有功能。
- 变量和函数使用清晰的英文命名。
- 用户界面文案保持中文风格一致。
- 不破坏双色球和大乐透现有功能。

五、欢迎参与的方向

欢迎围绕以下方向提交改进：

- 双色球和大乐透历史数据分析与可视化。
- 走势图、号码分布和统计图表优化。
- 随机选号及选号记录管理。
- 历史开奖核对和数据准确性检查。
- 手机端页面布局与操作体验。
- 数据采集、校验和自动更新可靠性。
- 测试覆盖、性能和代码维护性。

新增分析功能必须明确区分历史统计与未来随机结果，不得暗示能够提高中奖概率。

六、报告问题

请通过 GitHub Issues 提交问题：

https://github.com/DQGGG/lottery-assistant-v3/issues

建议提供：

1. 问题复现步骤。
2. 预期结果和实际结果。
3. 浏览器及操作系统信息。
4. 如果涉及开奖数据，请提供对应期号。
5. 如有必要，附上截图。

七、联系与安全问题

- 普通问题和功能建议：使用 GitHub Issues。
- 代码改进：欢迎提交 Pull Request。
- 安全漏洞：请使用 GitHub 提供的私有 Security Advisory 渠道。

八、项目来源与许可证

本项目基于：

https://github.com/wanghao137/ssq-data-lab

原项目采用 MIT License。本仓库保留原作者版权声明及许可证文本。所有贡献者均应遵守根目录 "LICENSE" 文件中的许可要求。

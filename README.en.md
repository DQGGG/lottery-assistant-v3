Lottery Assistant 3.0

""GitHub Pages" (https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-brightgreen?style=flat-square&logo=github)" (https://dqggg.github.io/lottery-assistant-v3/)
""License: MIT" (https://img.shields.io/badge/License-MIT-blue?style=flat-square)" (./LICENSE)

"中文" (./README.md) · English

Lottery Assistant 3.0 is an open-source tool for exploring historical lottery data, generating random number combinations, managing saved tickets, and checking results for China's two lottery games: Double Color Ball (双色球) and Super Lotto (大乐透).

It combines historical data analysis with practical number-management tools.

This project does not predict lottery results, guarantee winnings, or increase the mathematical probability of winning.

---

Live Demo

- Main page — Double Color Ball: https://dqggg.github.io/lottery-assistant-v3/
- Super Lotto: https://dqggg.github.io/lottery-assistant-v3/dlt.html
- Source repository: https://github.com/DQGGG/lottery-assistant-v3
- Bug reports and suggestions: https://github.com/DQGGG/lottery-assistant-v3/issues

Features

1. Double Color Ball Analysis

- Historical draw records.
- Number trend visualisations.
- Hot, cold, and missing-number statistics.
- Odd/even, high/low, sum, and span analysis.
- Historical draw lookup and statistical charts.

2. Super Lotto Analysis

- A dedicated Super Lotto analysis page.
- Front-area and back-area number trends.
- Frequency and missing-number statistics.
- Number distribution analysis.
- Historical draw lookup.

3. Random Number Generation

- Generate combinations for both lottery games.
- Multiple random sampling and combination strategies.
- Generate multiple tickets.
- Use historical data for statistical analysis.
- Generated combinations are for entertainment and research only.

4. Saved Ticket Management

- Save generated number combinations.
- Keep Double Color Ball and Super Lotto records separate.
- View previously saved tickets.
- Delete individual tickets without deleting the entire history.

5. Draw Result Checking

- Enter a specific draw issue number.
- Compare saved tickets with the corresponding official results.
- Display matched numbers and prize-tier information.
- Separate checking workflows for both lottery games.

6. Mobile Experience

- Responsive interface for mobile and desktop.
- Accessible through mobile browsers.
- PWA installation support.
- Local storage for saved ticket records.

---

Technology

- HTML, CSS, and vanilla JavaScript ES modules.
- SVG-based visualisations.
- Static website architecture.
- JSON-based historical data.
- GitHub Actions for automated data updates and deployment.
- Node.js and Python for project testing and data tools.

The project aims to remain lightweight and avoid unnecessary runtime dependencies.

Quick Start

Requirements

- Node.js 18 or later.
- Python 3.10 or later.

Clone this repository

git clone https://github.com/DQGGG/lottery-assistant-v3.git
cd lottery-assistant-v3

Start the local server

npm run serve

Open:

http://localhost:5173/

Run tests

npm test

Python tests:

npm run test:py

Update historical data

Update both lottery datasets:

npm run update-data

Update Double Color Ball only:

npm run update:ssq

Update Super Lotto only:

npm run update:dlt

Deployment

This project is deployed using GitHub Pages.

- Repository: https://github.com/DQGGG/lottery-assistant-v3
- Live website: https://dqggg.github.io/lottery-assistant-v3/

Changes pushed to the "main" branch are handled by the configured GitHub Actions workflows.

Original Project and Attribution

This project is based on the open-source project:

"wanghao137/ssq-data-lab" (https://github.com/wanghao137/ssq-data-lab)

Thanks to the original author and contributors for the data-analysis architecture, statistical modules, interface design, and foundational functionality.

Lottery Assistant 3.0 extends and modifies the original project with additional features, interface adjustments, and independent development.

The original MIT License and copyright notices are retained in this repository. Please refer to "LICENSE" (./LICENSE) for the applicable license terms.

Disclaimer

1. Lottery draws are random events. Historical results cannot predict future outcomes.
2. Generated number combinations are random suggestions for entertainment and research, not winning predictions.
3. Statistical analysis, historical frequencies, and sampling strategies do not change the mathematical probability of winning.
4. This project is intended for adults and educational or recreational use only.
5. Please use lottery products responsibly and never spend beyond your financial means.
6. This project does not provide lottery purchasing services or earn revenue from users' lottery purchases.

Contributing

Bug reports and suggestions are welcome through GitHub Issues.

- "Report an issue" (https://github.com/DQGGG/lottery-assistant-v3/issues)
- "View source code" (https://github.com/DQGGG/lottery-assistant-v3)
- "View the original project" (https://github.com/wanghao137/ssq-data-lab)

Please read "CONTRIBUTING.md" (./CONTRIBUTING.md) before submitting contributions.

License

This project is distributed under the MIT License. See "LICENSE" (./LICENSE) for details.

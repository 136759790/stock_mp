---
name: mini-program-ui
description: UI implementation guidance for the 口袋库管大师 WeChat mini-program.
---

# Mini Program UI

- Prefer existing Vant Weapp components from `src/wxcomponents/vant` for UI controls and interactions.
- Register each used Vant component in the page's `usingComponents` section in `src/pages.json`.
- Use native uni-app elements or custom styling when Vant has no suitable component or the design specifically requires it.

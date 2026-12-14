---
name: mini-program-ui
description: UI implementation guidance for the 口袋库管大师 WeChat mini-program.
---

# Mini Program UI

- Prefer existing Vant Weapp components from `src/wxcomponents/vant` for UI controls and interactions.
- Register each used Vant component in the page's `usingComponents` section in `src/pages.json`.
- Use native uni-app elements or custom styling when Vant has no suitable component or the design specifically requires it.
- Use rectangular rounded buttons, not pills or circles. Prefer a 12rpx border radius for compact actions and 16rpx for large primary actions.
- Do not use Vant `round` on action buttons. Search, chips, tags, and input containers may retain their own appropriate shapes.

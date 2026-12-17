---
name: mini-program-ui
description: UI implementation guidance for the 口袋库管大师 WeChat mini-program.
---

# Mini Program UI

- Prefer existing Vant Weapp components from `src/wxcomponents/vant` for UI controls and interactions.
- Register each used Vant component in the page's `usingComponents` section in `src/pages.json`.
- Use native uni-app elements or custom styling when Vant has no suitable component or the design specifically requires it.
- For blocking page-level loading (such as silent login or an initial list load), use a fixed full-screen translucent mask with a centered white panel, spinner, and short status message. Use `van-loading` and register it in `pages.json`; avoid placing the only loading indicator inline in the page content.
- For non-blocking refreshes after a page is already visible, keep the current content on screen and refresh it in the background instead of replacing the page with a full-screen loading state.
- Use rectangular rounded buttons, not pills or circles. Prefer a 12rpx border radius for compact actions and 16rpx for large primary actions.
- Do not use Vant `round` on action buttons. Search, chips, tags, and input containers may retain their own appropriate shapes.
- After code changes, run the smallest relevant check. Once it passes, finish the task; do not run a build unless the user explicitly requests one.
- Whenever implementation introduces a new database table or CloudBase collection, do not assume it is automatically created. Stop to tell the user the exact collection name, purpose, and key fields, so the user can create or configure it manually before deployment.
- Known collections in this workspace include `st_contacts` for unified customer/supplier records (`tenantId`, `type`, `name`, `phone`, `address`), `st_warehouses` for warehouse records (`tenantId`, `name`, `contact`, `description`), and `st_inbound_records` for inbound documents. Any implementation that adds more collections must be reported explicitly before deployment.
- Whenever a persisted record has `createdBy`, also persist `createdByName` from the creator's profile; derive it in the backend rather than trusting a client-supplied name.
- Store timestamps as milliseconds since the Unix epoch (for example, `Date.now()`), never seconds. Keep date-only business fields such as production, expiry, and document dates as `YYYY-MM-DD`.

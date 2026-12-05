# FlowForge AI — UI/UX Architecture & Design System

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Design Direction:** Precision Node Studio — High-craft visual orchestration workspace blending clean canvas contrast, crisp color-coded node ports, and dense JSON step inspection without visual clutter.

---

## 1. Visual Identity, Color Palette & Typography

- **Typography:**
  - **UI & Canvas Headers:** `Space Grotesk` (`500`, `600`, `700`) — technical precision with modern studio personality.
  - **Body & Controls:** `Inter` (`400`, `500`, `600`).
  - **JSON Inspector, Expressions & Metrics:** `JetBrains Mono` (`tabular-nums`) for `{{trigger.body.email}}`, HTTP codes, and execution ms.
- **Color Palette (Studio Dark-Canvas Default + Crisp Light UI Option):**
  - **Canvas Dot Grid Surface:** `#0F172A` (Slate 900 with `#1E293B` 20px grid dots) / Light mode: `#F8FAFC` (dots `#CBD5E1`)
  - **Node Card Surface:** `#1E293B` (border `#334155`) / Light: `#FFFFFF` (border `#E2E8F0`)
  - **Primary Studio Accent (Electric Cyan-Blue):** `#0EA5E9` (Active selection glow `#38BDF8`)
  - **Node Category Header Stripes:**
    - `Trigger` (`webhook`, `cron`, `manual`): `#F97316` (Amber-Orange)
    - `Logic & Validation` (`validate_schema`, `condition_branch`, `delay_retry`): `#3B82F6` (Cobalt Blue)
    - `AI Intelligence` (`ai_classify_draft`): `#8B5CF6` (Violet)
    - `Actions & Integrations` (`http_request`, `crm_lead_action`, `notify_email_slack`, `respond_webhook`): `#10B981` (Emerald)
  - **Execution & Port Semantics:**
    - `Success / Out Port`: `#10B981`
    - `Error Port (output 1)`: `#EF4444` (Dashed red bezier edge when wired!)
    - `Running Node`: Animated cyan pulse ring
    - `Waiting Human Approval`: `#F59E0B` Amber badge

---

## 2. Reusable Studio Components (`web/src/components/`)

1. **`BaseWorkflowNode`:** Custom `@xyflow/react` node component (`240px` width) displaying category accent bar, icon, custom verb-noun label, status ring (`idle`, `running`, `succeeded`, `failed`, `waiting_approval`), duration badge (`142ms`), and labeled output handles (`out` / `err` or `true` / `false`).
2. **`ExpressionInput`:** Input field supporting `{{...}}` syntax highlighting + autocomplete dropdown listing upstream node output paths (`{{trigger.body.email}}`, `{{nodes.ai_qualify_1.output.leadScore}}`).
3. **`NodeInspectorDrawer`:** Slide-over right panel (`400px`) with 3 clean tabs: **Parameters**, **Error Handling** (`retryOnFail`, `maxTries`, `waitBetweenTries`, `onError`), and **Pinned Test JSON**.
4. **`JsonTreeViewer`:** Collapsible syntax-highlighted JSON viewer with copy-path button (`Copy {{nodes.ai_1.output.leadScore}}`).
5. **`ValidationChecklistBanner`:** Top status bar displaying pre-publish graph status (`0 Errors · 1 Warning`) with click-to-focus on problematic nodes.

---

## 3. Page-by-Page Screen Layouts

### 3.1 Visual DAG Workflow Canvas (`/workflows/[id]`) — Primary Studio

```text
+---------------------------------------------------------------------------------------------------+
| [< Workflows]  Qualify inbound website leads  [DRAFT v4]   [Validate] [Test Run] [Publish] [n8n]  |
+-------------------+-------------------------------------------------------+-----------------------+
| Node Palette(220) | React Flow Canvas (@xyflow/react)                     | Inspector Drawer(380) |
|                   |                                                       | Node: AI Qualify      |
| TRIGGERS          |  +-----------+    +------------+    +-------------+ | [Params|Error|Pinned] |
| [Webhook]         |  | Webhook   |--->| Validate   |-o->| AI Qualify  | |                       |
| [Cron Schedule]   |  | /lead     |    | Schema     |    | (Gemini)    | | Prompt Ver: v1.2      |
| [Manual Run]      |  +-----------+    +-----+------+    +------+------+ | [x] Require Approval  |
|                   |                         | (err)            | (out)  |                       |
| LOGIC & AI        |                         v                  v        | Error Handling:       |
| [Validate Schema] |                   +-----------+    +-------------+  | [x] Retry on Fail (3) |
| [Condition/If]    |                   | Respond   |    | CRM Upsert  |  | On Error:             |
| [AI Classify]     |                   | HTTP 400  |    | Lead Stage  |  | (o) Error Output Port |
| [Delay / Wait]    |                   +-----------+    +-------------+  |                       |
|                   |                                                       | [Test This Step]      |
| ACTIONS           |  [Zoom +/-] [Fit] [Auto-Layout] [Minimap]             +-----------------------+
| [HTTP Request]    +-------------------------------------------------------------------------------+
| [CRM Lead Action] | Execution Trace Strip: [SUCCEEDED 640ms | 380 tokens | $0.0004] [View Logs]   |
| [Email / Slack]   +-------------------------------------------------------------------------------+
| [Respond Webhook] |
+-------------------+
```

### 3.2 Human Approval Inbox (`/approvals`)
- Split list of `PENDING` AI pause gates alongside proposed CRM fields (`intentCategory`, `leadScore`) and editable email draft form. Clicking **Approve & Resume** immediately triggers SSE resumption of remaining workflow nodes.

### 3.3 Execution History & Step-Level Replay (`/executions`, `/executions/[id]`)
- Filterable runs table (`ALL`, `FAILED`, `WAITING_APPROVAL`, `SUCCEEDED`) with correlation IDs, trigger type badges, duration, and AI cost.
- Execution Detail view renders read-only canvas overlaid with step statuses alongside a side-by-side **Input JSON vs. Output/Error JSON** inspector and a prominent **"Retry from Failed Step"** button.

### 3.4 Built-in CRM Leads (`/leads`) & Templates (`/templates`)
- **Leads:** Sortable table & stage pills (`NEW`, `QUALIFIED`, `CONTACTED`, `WON`) linking each lead directly back to the `WorkflowExecution` that created it!
- **Templates:** 3 rich workflow template cards with miniature graph preview, description, and `"Use Template"` 1-click clone.

### 3.5 Credentials Vault (`/credentials`) & Analytics (`/analytics`)
- **Credentials:** Add/delete masked secrets (`sk_****81a2`), never revealing raw plaintext after save.
- **Analytics:** Recharts visualizations for Daily Execution Volume (Success vs. Failed), Average Workflow Latency, Failure Rate by Node Type, and AI Token/Cost Trend.

---

## 4. Responsive Breakpoints

| Breakpoint | Width | Studio & Navigation Adaptation |
|---|---|---|
| **Desktop** | `>= 1280px` | Full 3-pane Studio (Palette + React Flow Canvas + Inspector Drawer) |
| **Tablet** | `768px – 1279px` | Node Palette collapses into floating "+ Add Node" popover; Inspector slides over canvas |
| **Mobile** | `< 768px` | Read-only canvas preview + full interactive access to Approvals, Executions, Retry Failed Step, Leads, and Analytics |

---

## 5. UI States (Loading, Empty, Error, Success)

- **Loading:** Canvas skeleton grid + animated spinner inside individual executing nodes during live SSE stream.
- **Empty:** New workspace shows `"Start faster with a Lead Automation Template"` cards alongside `"Blank Workflow"` CTA; empty execution list suggests `"Click Test Run to execute with sample data"`.
- **Error:** Invalid graph save or validation issue displays clickable error chips jumping directly to the offending node (`fitView({ nodes: [{ id }] })`); failed HTTP/AI steps turn node border `#EF4444` with concise error summary.
- **Success:** Toast confirming `"Workflow v4 published live — Webhook URL copied to clipboard"` or `"Execution resumed from step 'Notify Sales'"`.

---

## 6. Accessibility (WCAG 2.1 AA)

- Keyboard shortcuts on canvas (`Backspace/Delete` remove selected node, `Cmd/Ctrl+S` save draft, `Cmd/Ctrl+Z` undo, `Space+Drag` pan), plus full Tab-accessible node config forms and `+ Add Node` menu alternative to drag-and-drop so keyboard-only users can construct complete workflows!
- High-contrast text (`>= 4.5:1`) on both dark studio nodes and light surfaces, `aria-label` on all canvas handles (`Success output port`, `Error output port`).

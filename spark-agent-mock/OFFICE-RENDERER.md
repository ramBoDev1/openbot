# Office web workspace

Visual reference: OpenBot 0.87.0, commit `9282027f8f843577d21db687d53a312b65c6be91`. The reference is the official connected browser fixture in `src/renderer/stories/WebWorkspace.stories.tsx`, rendered at 1280 × 800 and 390 × 844.

| Upstream reference | Office implementation |
| --- | --- |
| `src/renderer/src/features/web-client/WebWorkspace.tsx`, `web-client.css` and `src/renderer/src/styles/app-shell.css` | Workspace rail, independently scrolling sidebar and chat, compact header, bottom mobile Chat/Workspace navigation at 720 pixels |
| `packages/ui/src/features/sidebar/SidebarTopbar.tsx` and `SidebarTabs.tsx` | Search, create menu, filtered chat list, selected conversation and collapsible desktop pane |
| `packages/ui/src/features/conversation/ConversationHeader.tsx`, `styles/messages.css`, `styles/composer.css` | Real agent and channel headers, timestamped timeline, right-aligned user messages, native task status and confirmed assignment actions |

Names, roles, channels, replies and timestamps come from the scoped Office API. Search and filtering stay in the browser. The selected chat is restored from a URL fragment only after checking the authenticated workspace list. Opening a profile, creating an agent, or advancing an assignment uses the existing Office confirmation flow. Internal inference tickets are removed from displayed native prompts.

The office client uses original initials, filter tabs for its available record types, and a bounded assignment control. It omits unsupported tools, unlocked free-text sending and promotional surfaces. The upstream renderer and its assets are excluded from this change.

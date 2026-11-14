---
name: Valtry WhatsApp AI Console
description: Clean Minimalist Enterprise SaaS Design System for WhatsApp AI Bridge
colors:
  primary: "#1d4ed8"
  primary-hover: "#1e40af"
  primary-subtle: "#eff6ff"
  bg-page: "#f8fafc"
  bg-surface: "#ffffff"
  bg-subtle: "#f1f5f9"
  border-subtle: "#e2e8f0"
  border-strong: "#cbd5e1"
  text-main: "#0f172a"
  text-muted: "#475569"
  text-dim: "#64748b"
  success: "#047857"
  success-subtle: "#ecfdf5"
  warning: "#b45309"
  warning-subtle: "#fffbeb"
  danger: "#b91c1c"
  danger-subtle: "#fef2f2"
typography:
  display:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 1.2
  h2:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.25
  h3:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "'Albert Sans', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  code:
    fontFamily: "'JetBrains Mono', ui-monospace, monospace"
    fontSize: "0.775rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.bg-subtle}"
    textColor: "{colors.text-main}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  button-danger:
    backgroundColor: "{colors.danger-subtle}"
    textColor: "{colors.danger}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.bg-surface}"
    rounded: "{rounded.md}"
    padding: "24px 24px"
---

## Overview

The Valtry WhatsApp AI Console design system adheres to a **Clean Minimalist Enterprise SaaS** direction in **Operate** mode. It balances operational rigor, dense data display, high WCAG AA contrast (≥ 4.5:1), and instant actionability across desktop and mobile browsers.

The console provides single-pane-of-glass management for:
- WhatsApp multi-device Baileys WebSocket lifecycle & QR code authentication.
- Privacy-preserving contact triage & allowlist management.
- Dynamic Groq model routing, fallback chains, and circuit-breaker telemetry.
- Encrypted conversation memory inspection (AES-256-GCM).
- Real-time Socket.IO event streaming & security audit trails.

## Colors

The palette employs a restrained, functional scheme where colors perform unambiguous operational tasks rather than acting as decorative background tints:

- **Primary (`#1d4ed8` / Dark `#2563eb`)**: High-contrast cobalt blue for active nav tabs, primary actions, and user speech bubbles. Meets WCAG 2.1 AA against white and dark surfaces.
- **Success (`#047857` / Dark `#34d399`)**: Deep emerald for verified states: active WhatsApp connection, approved contact status, healthy model routing, and successful API pings.
- **Warning (`#b45309` / Dark `#fbbf24`)**: Warm amber for pending triage queues, QR code scan countdowns, and reconnecting sockets.
- **Danger (`#b91c1c` / Dark `#f87171`)**: Crimson for rejected/revoked access, memory wipe actions, and inference failures.
- **Neutrals (`#f8fafc` to `#090d16`)**: Pure, un-tinted slate scales with high legibility across light and dark user system preferences.

## Typography

Typography prioritizes scanability, numerical alignment, and clear visual hierarchy without generic AI-slop fonts:

- **Primary Interface**: `Albert Sans`, a geometric grotesque with open apertures, high legibility at 12–14px, and clean tabular numerals.
- **Monospace Telemetry**: `JetBrains Mono` for cryptographic HMAC-SHA-256 identifiers (`chat_...`), phone numbers (`+123***456`), timestamps, and raw JSON audit payloads.
- **Scale Hierarchy**: Clear 1.25× to 1.33× ratio steps between adjacent heading ranks (`h1`: 36px, `h2`: 28px, `h3`: 21px, `body`: 14px), refusing flat, ambiguous text sizing.

## Layout

- **Shell Architecture**: 16px top navigation header with persistent brand badge, real-time WebSocket connection pill, service version, dry-run emergency switch, and session profile menu.
- **Main Viewport**: Centered 1280px (`max-w-7xl`) responsive canvas with adaptive grid columns (1-column on mobile, 2 to 3-column split on desktop).
- **Tabbed Views**: 7 dedicated functional surfaces (Overview, WhatsApp, Contacts, AI Models, Memory Explorer, Telemetry, Settings).

## Elevation & Depth

- **Zero Hard Block Shadows**: Eliminates harsh, gimmicky 4px neo-brutalist offset shadows.
- **Soft Diffuse Borders**: Surfaces utilize 1px solid borders (`var(--border-subtle)`) with subtle 0 1px 3px box shadows.
- **Modals**: High-depth backdrop blur (`backdrop-blur-sm`) with soft 20px ambient elevation.

## Shapes

- **Base Radius (`rounded-md` / 8px)**: Standardized corner radius for content cards, form inputs, and buttons.
- **Pill Radius (`rounded-full` / 9999px)**: Reserved strictly for status badges (APPROVED, PENDING, REJECTED) and live connection indicators.
- **Modal Dialogs (`rounded-xl` / 12px)**: Used for overlay dialogs and prompt sandboxes.

## Components

### Buttons
- **Primary**: Solid cobalt fill, white text, bold weight, 6px radius.
- **Secondary**: Subtle slate background, border outline, dark text.
- **Danger**: Soft rose tint at rest, deep crimson on hover with white text.
- **Success**: Soft emerald tint at rest, deep emerald on hover with white text.

### Badges
- Strict uppercase typography (`0.75rem`), letter-spaced (`0.04em`), pill shaped with matching border and high-contrast text.

### Telemetry Stream
- Dedicated monospace terminal view with color-coded log levels (cyan for events, green for success, amber for warnings, red for errors) and auto-scroll.

### Conversation Inspector
- Dual-bubble message viewer: User messages aligned right in solid cobalt, assistant messages aligned left in soft slate, with vision payload omit badges.

## Do's and Don'ts

### Do
- Always use masked phone numbers and pseudonymous HMAC-SHA-256 IDs in client displays.
- Keep urgent operational actions (pairing QR code, approving pending sender, emergency dry-run switch) accessible within 1 click.
- Show live feedback for every background transition via Socket.IO events.
- Adhere to the strict type scale hierarchy.

### Don't
- Never use decorative gradient text or zero-blur hard offset shadows.
- Never place cards inside cards; flatten secondary containers with clean divider rules and padding.
- Never use decorative pulsing animations on static indicators.
- Never render emoji or unstyled characters as functional icons.

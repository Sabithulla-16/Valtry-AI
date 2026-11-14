# Design System Specification

<!-- impeccable:design-schema 1 -->

## Name
Valtry Dark Claymorphic Console

## Philosophy & Aesthetic
A tactical, high-performance Dark Claymorphic interface designed for mission-critical personal AI observability. It combines soft, tactile dual-inset lighting with deep charcoal backgrounds, vibrant state badges, and crisp monospace telemetry.

---

## Color Tokens

```yaml
background:
  page: "#090d16"         # Deepest obsidian canvas
  surface: "#111827"      # Raised card background
  surface-hover: "#1e293b"# Hovered element surface
  subtle: "#1f2937"       # Secondary container surface

borders:
  subtle: "rgba(255, 255, 255, 0.08)"
  medium: "rgba(255, 255, 255, 0.14)"
  strong: "rgba(255, 255, 255, 0.22)"
  focus: "#6366f1"

accents:
  primary: "#6366f1"       # Indigo glow
  primary-hover: "#4f46e5"
  primary-subtle: "rgba(99, 102, 241, 0.15)"
  
status:
  emerald: "#10b981"       # Connected / Approved / Active
  emerald-subtle: "rgba(16, 185, 129, 0.15)"
  amber: "#f59e0b"         # Connecting / Reconnecting / Pending
  amber-subtle: "rgba(245, 158, 11, 0.15)"
  rose: "#f43f5e"          # Disconnected / Blocked / Error
  rose-subtle: "rgba(244, 63, 94, 0.15)"

typography:
  primary: "#f8fafc"       # Pure crisp white text
  secondary: "#94a3b8"     # Soft muted gray
  tertiary: "#64748b"      # Subdued timestamps and hints
```

---

## Claymorphic Depth & Shadows

Valtry uses soft, extruded depth tokens simulating tactile matte surfaces:

```css
:root {
  --clay-shadow-card: 0 10px 25px -5px rgba(0, 0, 0, 0.5), 
                      0 8px 10px -6px rgba(0, 0, 0, 0.5),
                      inset 0 1px 1px 0 rgba(255, 255, 255, 0.1);
  --clay-shadow-button: 0 4px 6px -1px rgba(0, 0, 0, 0.3), 
                        inset 0 1px 0 rgba(255, 255, 255, 0.15);
  --clay-shadow-inset: inset 0 2px 4px 0 rgba(0, 0, 0, 0.4);
}
```

---

## Typography & Hierarchy

- **UI & Prose:** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
  - High legibility, neutral metric proportion, optimized for dense dashboard grids.
- **Data, Tokens & Identifiers:** `'JetBrains Mono', 'Fira Code', ui-monospace, monospace`
  - Used for HMAC IDs (`chat_<64-hex>`), model identifiers, latencies, and setup secrets.

---

## Component Standards

### 1. Cards (`.clay-card`)
- Smooth rounded corners (`rounded-2xl`).
- Background: `#111827` with subtle boundary border (`border border-white/8`).
- Dual depth shadow with top-edge ambient specular highlight.

### 2. Status Badges (`.clay-badge`)
- Pill shape (`rounded-full`) with uppercase monospace label.
- Color-matched translucent background with high-contrast text and glowing border:
  - `CONNECTED`: Emerald
  - `PENDING`: Amber
  - `DISCONNECTED` / `BLOCKED`: Rose
  - `MULTI-MODEL` / `ZERO-TRUST`: Indigo

### 3. Tactile Buttons (`.clay-btn-*`)
- `.clay-btn-primary`: Indigo solid fill with subtle top inset highlight and drop glow.
- `.clay-btn-secondary`: Translucent dark button with border and hover brightness.
- `.clay-btn-danger`: Rose fill for irreversible operations (deleting memory, blocking senders).

### 4. Inputs & Form Fields (`.clay-input`)
- Inset shadow depth (`--clay-shadow-inset`) with subtle background.
- Left-aligned contextual Lucide icon with focus transitions.
- Interactive password toggle buttons with keyboard accessibility and focus indicators.

---

## Responsive Breakpoints & Mobile Optimization

- **Desktop (1024px+):** Full multi-column dashboard with side-by-side drawer panels.
- **Tablet (768px - 1023px):** Adaptive 2-column card layouts with stacked transcript drawers.
- **Mobile (< 768px):**
  - Minimum touch targets: 44x44px.
  - Horizontally scrollable navigation tabs with fade indicators.
  - Adaptive 2x2 metric banners.
  - Full-width modal overlays with touch-friendly actions.

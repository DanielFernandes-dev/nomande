---
name: Quiet Intelligence
colors:
  surface: '#101415'
  surface-dim: '#101415'
  surface-bright: '#363a3b'
  surface-container-lowest: '#0b0f10'
  surface-container-low: '#191c1e'
  surface-container: '#1d2022'
  surface-container-high: '#272a2c'
  surface-container-highest: '#323537'
  on-surface: '#e0e3e5'
  on-surface-variant: '#c5c6cd'
  inverse-surface: '#e0e3e5'
  inverse-on-surface: '#2d3133'
  outline: '#8f9097'
  outline-variant: '#45474c'
  surface-tint: '#b8c7e4'
  primary: '#b8c7e4'
  on-primary: '#223148'
  primary-container: '#1a2940'
  on-primary-container: '#8190ac'
  inverse-primary: '#505f78'
  secondary: '#c3c0ff'
  on-secondary: '#272377'
  secondary-container: '#3e3c8f'
  on-secondary-container: '#afadff'
  tertiary: '#4edea3'
  on-tertiary: '#003824'
  tertiary-container: '#00301e'
  on-tertiary-container: '#00a472'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#d5e3ff'
  primary-fixed-dim: '#b8c7e4'
  on-primary-fixed: '#0b1c32'
  on-primary-fixed-variant: '#38475f'
  secondary-fixed: '#e2dfff'
  secondary-fixed-dim: '#c3c0ff'
  on-secondary-fixed: '#100563'
  on-secondary-fixed-variant: '#3e3c8f'
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#101415'
  on-background: '#e0e3e5'
  surface-variant: '#323537'
typography:
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  label-caps:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.05em
  meta-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  unit: 4px
  container-max: 1200px
  gutter: 24px
  margin-mobile: 16px
  margin-desktop: 40px
  stack-sm: 8px
  stack-md: 16px
  stack-lg: 32px
---

## Brand & Style
The design system is built on the philosophy of "Quiet Productivity." It targets knowledge workers and modern nomads who require a high-signal, low-noise environment to organize thoughts. The aesthetic is a hybrid of **Modern Minimalism** and **Systematic Utility**, drawing inspiration from the efficiency of messaging interfaces while maintaining the structural integrity of a knowledge base.

The emotional response should be one of immediate calm and clarity. By utilizing deep slate backgrounds in this dark mode configuration, the UI recedes to the background, allowing the user's content to take center stage. Every interaction is designed to feel intentional, avoiding unnecessary ornamentation in favor of precision and functional elegance.

## Colors
The palette is architectural and professional, optimized for a high-clarity dark mode environment.
- **Primary (Muted Slate Blue):** Used for core branding elements and primary navigation states to establish trust without causing visual fatigue.
- **Secondary (Deep Indigo):** Provides depth for structural lines and secondary interactive states, offering a rich, scholarly feel.
- **Tertiary (Vibrant Emerald):** Reserved exclusively for "organized" actions—success states, completion toggles, and active knowledge nodes.
- **Neutral:** A range of cool greys and deep slates used for surface layering and background contrast.

The system prioritizes high-contrast ratios (WCAG AAA) for all text elements to ensure legibility during extended research sessions in low-light environments.

## Typography
The typography utilizes **Inter** for its neutral, highly legible character, making it ideal for information-dense knowledge management. To introduce a technical, organized feel, **JetBrains Mono** is used for small labels and metadata, providing a "developer-tool" precision to the UI.

- **Headlines:** Use tight letter-spacing and bold weights to anchor pages.
- **Body:** Generous line-height (1.6x) is maintained for the `body-lg` role to facilitate comfortable reading of long-form notes.
- **Captions:** Metadata (timestamps, file sizes) should use `meta-sm` in a medium-grey to remain secondary in the visual hierarchy.

## Layout & Spacing
The design system employs a **Fluid-to-Fixed Grid**. On mobile, it uses a single-column layout with 16px margins. On desktop, content is centered within a 1200px container to prevent line lengths from becoming unreadable.

Spacing follows a strict 4px base unit. 
- **The Messaging Model:** Content blocks (chat-like entries) are separated by `stack-sm` to feel related, while distinct sections or dates are separated by `stack-lg`.
- **Sidebars:** A persistent 280px left sidebar is used for navigation, utilizing a "collapsible drawer" behavior on smaller screens.
- **Safe Zones:** Always maintain a minimum of 24px padding within cards and summary containers to preserve the "Calm" aesthetic.

## Elevation & Depth
Depth is communicated through **Tonal Layering** rather than traditional shadows. This keeps the interface feeling "flat" and modern, even in dark mode where depth is achieved by brightening the surface colors of elevated elements.

- **Level 0 (Background):** The darkest slate surface (`surface`). The canvas.
- **Level 1 (Cards/Sidebar):** A slightly lighter slate surface (`surface-container`) with a 1px solid border to define boundaries. No shadow.
- **Level 2 (Active/Hover):** A subtle, extra-diffused shadow is applied only to interactive elements when hovered to provide tactile feedback against the dark background.
- **Floating Action Buttons:** Use a distinct 2px border of the primary color or a solid primary fill to denote the highest level of the Z-axis.

## Shapes
This design system uses a **Soft (0.25rem)** roundedness approach. This strikes a balance between the clinical sharp corners of traditional databases and the overly friendly, rounded corners of social apps.

- **Standard Elements:** Inputs, buttons, and small cards use the base 4px radius.
- **Large Containers:** Main content areas or modal overlays use `rounded-lg` (8px).
- **Chat Bubbles:** To maintain the messaging inspiration, bubbles use a slightly higher radius on three corners (8px) and a sharper radius on the leading corner (2px) to indicate the source of the message/note.

## Components
- **Chat-Note Bubbles:** These are the core data entry points. They feature a darkened surface background, 1px border, and a bottom-aligned metadata row using `meta-sm` typography. 
- **Tag Chips:** Small, pill-shaped elements with a subtle emerald background and high-contrast emerald text. They should have no border.
- **Summary Cards:** Used for "Knowledge Previews." These feature a bold `headline-md` title, a 2-line snippet of `body-md`, and a footer containing 2-3 tag chips.
- **Navigation Header:** Dark translucent background that blurs on scroll (Backdrop Filter). It contains the page title in `headline-md` and ghost-style icon buttons for actions.
- **Checkboxes:** Custom-styled as squares with the base 4px radius. When checked, they fill with the Emerald tertiary color and show a white checkmark.
- **Input Fields:** Minimalist design with only a bottom border that transitions to the Primary Slate Blue color on focus.
- **Breadcrumbs:** Use `label-caps` typography separated by a forward slash, providing a clear path within deep knowledge hierarchies.
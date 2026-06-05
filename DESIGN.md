---
name: Obsidian Cinematics
colors:
  surface: '#131313'
  surface-dim: '#131313'
  surface-bright: '#393939'
  surface-container-lowest: '#0e0e0e'
  surface-container-low: '#1c1b1b'
  surface-container: '#201f1f'
  surface-container-high: '#2a2a2a'
  surface-container-highest: '#353534'
  on-surface: '#e5e2e1'
  on-surface-variant: '#e9bcb6'
  inverse-surface: '#e5e2e1'
  inverse-on-surface: '#313030'
  outline: '#af8782'
  outline-variant: '#5e3f3b'
  surface-tint: '#ffb4aa'
  primary: '#ffb4aa'
  on-primary: '#690003'
  primary-container: '#e50914'
  on-primary-container: '#fff7f6'
  inverse-primary: '#c0000c'
  secondary: '#ffb4aa'
  on-secondary: '#51221d'
  secondary-container: '#6f3a33'
  on-secondary-container: '#efa69c'
  tertiary: '#eac34a'
  on-tertiary: '#3d2f00'
  tertiary-container: '#cda730'
  on-tertiary-container: '#4f3e00'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#ffdad5'
  primary-fixed-dim: '#ffb4aa'
  on-primary-fixed: '#410001'
  on-primary-fixed-variant: '#930007'
  secondary-fixed: '#ffdad5'
  secondary-fixed-dim: '#ffb4aa'
  on-secondary-fixed: '#360e0a'
  on-secondary-fixed-variant: '#6c3831'
  tertiary-fixed: '#ffe08a'
  tertiary-fixed-dim: '#eac249'
  on-tertiary-fixed: '#241a00'
  on-tertiary-fixed-variant: '#574400'
  background: '#131313'
  on-background: '#e5e2e1'
  surface-variant: '#353534'
typography:
  display-hero:
    fontFamily: Geist
    fontSize: 72px
    fontWeight: '800'
    lineHeight: 80px
    letterSpacing: -0.04em
  headline-lg:
    fontFamily: Geist
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Geist
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  body-lg:
    fontFamily: Geist
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  label-bold:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Geist
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.05em
  display-hero-mobile:
    fontFamily: Geist
    fontSize: 40px
    fontWeight: '800'
    lineHeight: 44px
  headline-lg-mobile:
    fontFamily: Geist
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 34px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  container-max: 1440px
  gutter: 24px
  margin-desktop: 64px
  margin-mobile: 20px
  stack-sm: 8px
  stack-md: 16px
  stack-lg: 32px
  row-gap: 48px
---

## Brand & Style

The design system is engineered for a premium, cinematic streaming experience. It prioritizes content immersion by utilizing a "lights-out" philosophy, where the interface recedes into the background to let high-quality imagery lead. 

The aesthetic is a blend of **Cinematic Minimalism** and **Glassmorphism**. It evokes the feeling of a modern theater: dark, focused, and high-contrast. The emotional response is one of exclusivity and sophistication, targeting an audience that values high-fidelity visuals and a frictionless discovery process. Visual hierarchy is strictly enforced through dramatic scale and the strategic use of vibrant red accents against deep, achromatic surfaces.

## Colors

The palette is built on a foundation of deep blacks and layered grays to create a sense of infinite depth. 

- **Primary Accent (#e50914):** Reserved for critical calls to action (Play, Subscribe) and active states. It provides the "pulse" of the brand.
- **Light Accent (#ffb4aa):** Used sparingly for secondary highlights, subtle progress bars, or hover interactions that require a softer touch than the primary red.
- **Gold (#ffd65b):** Specifically designated for utility-based prestige, such as IMDb ratings, "Top 10" badges, or premium tier indicators.
- **Neutral Layers:** The system uses four tiers of dark neutrals to define space without relying on heavy lines. `Background Base` is the canvas; `Surface` is for content containers; `Elevated` is for hover states; and `Highest` is for structural dividers.

## Typography

This design system utilizes **Geist** for its technical precision and exceptional legibility on high-resolution displays. 

The typographic hierarchy is designed for "scannability." Large display styles are used for movie titles in hero sections to establish immediate impact. Body text remains clean and understated to prevent visual noise during long reading sessions (e.g., plot synopses). All caps are used exclusively for small labels and metadata (e.g., "ADULT CONTENT," "4K ULTRA HD") to provide a functional, utilitarian contrast to the bold headlines.

## Layout & Spacing

The layout follows a **Fluid Grid** model with fixed maximum widths for content readability. 

- **Desktop:** A 12-column grid with 24px gutters. Hero sections often break the grid to bleed edge-to-edge, while movie carousels align to the column structure.
- **Horizontal Scrolling:** Content rows use "overflow peek," where the last visible card is partially cut off to indicate further content.
- **Spacing Rhythm:** An 8px base unit is used. 48px or 64px gaps are used between major content sections to provide breathing room and maintain a "premium" feel.
- **Side Navigation:** A fixed-width (280px) or collapsed (80px) sidebar provides persistent access to global categories without obscuring content.

## Elevation & Depth

Elevation is achieved through a combination of **Tonal Layering** and **Glassmorphism**, rather than traditional high-opacity shadows.

1.  **Surfaces:** Background colors shift from `Base` (#131313) to `Surface` (#1c1b1b) to define content areas.
2.  **Backdrop Blur:** Navigation bars and modal overlays utilize a 20px - 40px backdrop blur with 70% opacity of the `Surface` color. This maintains the "immersive" feel by allowing colors from the content behind to bleed through.
3.  **Glow Effects:** Hovering over a primary card or button triggers a subtle "Bingo Red" outer glow (spread 20px, opacity 15%) to simulate the light of a projector.
4.  **Outlines:** Interactive elements use a subtle 1px border of `Background Highest` (#353534) to define edges against the deep black background.

## Shapes

The shape language is modern and refined. A **Rounded (0.5rem)** base is applied to almost all interactive elements to soften the high-contrast aesthetic and make the interface feel approachable.

- **Movie Posters/Cards:** Use `rounded-lg` (1rem) to create a soft, window-like frame for cinematography.
- **Buttons:** Use `rounded-xl` (1.5rem) or full pill-shape for primary actions to distinguish them from content cards.
- **Search Inputs:** Full pill-shaped to denote a different functional category than content or navigation.

## Components

### Buttons
- **Primary:** Background `#e50914`, Text `#e5e2e1`, Bold weight. On hover, increase brightness by 10%.
- **Ghost:** Border 1px `#353534`, Text `#e5e2e1`. On hover, background becomes `#201f1f`.

### Movie Cards
- **Aspect Ratio:** Typically 2:3 (Posters) or 16:9 (Backdrops).
- **Interactive State:** On hover, the card scales by 1.05x. A subtle gradient overlay appears at the bottom of the card to host the title and "Add to List" (+) button.

### Navigation Sidebar
- **Visuals:** Semi-transparent with backdrop blur. Icons use `Text Muted` (#888888).
- **Active State:** The active icon and text switch to `Text Main` (#e5e2e1) with a vertical 4px red bar on the left edge.

### Inputs
- **Search:** Background `#1c1b1b`, pill-shaped, with `Text Muted` placeholder. On focus, the border turns `#e50914`.

### Progress Bars
- Used for "Continue Watching." A 4px thick bar at the bottom of the card. Background: `#353534`, Fill: `#e50914`.

### Chips/Badges
- Small, uppercase labels for genres or video quality. Background `#201f1f`, border 1px `#353534`, `label-sm` typography.
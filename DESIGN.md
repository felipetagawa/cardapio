---
name: Japa Pastel
description: The customer ordering link for Japa Pastel, built as the shop's printed menu plus a kitchen comanda.
colors:
  ground: "#0d0b0a"
  panel: "#171311"
  line: "#2c2622"
  ink: "#f4ede3"
  muted: "#a99d8e"
  red: "#e2332e"
  red-deep: "#8f1b17"
  red-ink: "#a3221c"
  gold: "#dcab4c"
  paper: "#f3eee5"
  paper-ink: "#1d1916"
  paper-muted: "#6d625a"
  paper-line: "#c9bfb2"
  paper-field: "#ffffff"
  paper-field-line: "#b3a797"
  error: "#b3261e"
  ok: "#4fb46a"
typography:
  display:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "34px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "23px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.375
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
  price:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    fontFeature: "tnum"
rounded:
  md: "6px"
  field: "10px"
  xl: "12px"
  sheet: "16px"
  full: "9999px"
spacing:
  xs: "8px"
  gutter: "14px"
  md: "16px"
  lg: "24px"
  section: "32px"
components:
  button-primary:
    backgroundColor: "{colors.red}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    height: "48px"
  button-add:
    backgroundColor: "{colors.red}"
    textColor: "#ffffff"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "0 18px"
    height: "40px"
  button-outline-paper:
    backgroundColor: "{colors.paper-field}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.field}"
    height: "52px"
  pill-category:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "8px 15px"
  pill-category-active:
    backgroundColor: "{colors.red}"
    textColor: "#ffffff"
    rounded: "{rounded.full}"
  version-button:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "12px 12px 10px"
    height: "76px"
  input-search:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: "48px"
  input-paper:
    backgroundColor: "{colors.paper-field}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.field}"
    padding: "0 12px"
    height: "48px"
  order-slip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
    padding: "14px 16px"
---

# Design System: Japa Pastel

Scope: the public customer link only (`app/(site)`, the menu, the order slip, checkout and order-received pages, all under `max-w-xl`). The staff panel (`app/admin`) is a separate surface still on Poppins and the Tailwind stone palette. It is not covered here and must not borrow from or be held to these tokens.

## Overview

**Creative North Star: "The Comanda"**

The link is the shop's own printed menu, a black ground with the red neon script logo, gold prices and red pills, paired with the kitchen order slip: warm paper with a torn top edge. Browsing happens on the dark menu. Committing happens on paper. The order builds up on a paper slip fixed to the bottom of the screen, and checkout is printed entirely on paper. The move from dark to paper is the system's main signal for "this is your order now".

Density is phone-first and generous. Every control is a large rounded target sized for one thumb, text never drops below 15px, and names are set in a warm serif in sentence case so the menu reads like a menu, not an app. Photo slots are real frames waiting for the shop's own photos. Until those arrive, each slot shows a dark ember gradient with a gold crimp mark, never a stand-in image.

**Key Characteristics:**
- Two materials: a near-black menu ground and a paper order surface, with nothing in between.
- Red is the action color. Gold is only for prices and the pastel-crimp mark.
- Newsreader semibold for names and headings, Figtree for everything you read or tap.
- Tabular figures wherever money appears.
- Lucide line icons only, 16-18px, always next to a word or inside a round button.

## Colors

A three-voice palette on warm near-black: red to act, gold to price, paper to confirm.

### Primary
- **Neon Pill Red** (`red`): every action. Add buttons, the + inside version buttons, stepper plus, the active category pill, "Pedir de novo", the send button on checkout, and the full-width "Fechado agora" banner. White text on it.
- **Slip Red Ink** (`red-ink`): red as text on paper. "Ver pedido" on the slip, "Turbinar" chips, the "add more" link in checkout. It replaces `red` wherever red sits on paper as text.
- **Ember Red** (`red-deep`): the focus ring on paper fields (at 60%). It is also the source hue of the photo-slot ember.

### Secondary
- **Price Gold** (`gold`): price figures on the dark menu, the crimp stripes in photo slots, and the search field's focus border and ring.

### Neutral
- **Menu Black** (`ground`): page ground of the menu and the sticky search bar.
- **Menu Panel** (`panel`): raised dark surfaces such as version buttons, the reorder card and the search field.
- **Menu Rule** (`line`): 1px borders and rules on the dark ground.
- **Warm Ink** (`ink`): primary text on dark.
- **Smoke** (`muted`): secondary text on dark, including descriptions, hours, placeholder text and result counts.
- **Comanda Paper** (`paper`): the order slip, the undo toast, the extras sheet and the whole checkout and order-received pages.
- **Paper Ink** / **Paper Muted** (`paper-ink`, `paper-muted`): text on paper.
- **Paper Rule** (`paper-line`): dashed rules between slip sections and line items.
- **Field White** / **Field Line** (`paper-field`, `paper-field-line`): inputs, payment choices and summary boxes on paper, with a 1.5px warm-grey border.
- **Error Red** (`error`): field errors and the form error box on paper. Always paired with a text message.
- **Open Green** (`ok`): only the "Aberto agora" dot.

### Named Rules
**The Gold Is Money Rule.** Gold text is a price and nothing else. The only non-text uses are the crimp mark and the search focus ring.

**The Paper Means Yours Rule.** Anything that holds the customer's own order (the slip, the toast, the extras sheet, checkout) is on paper. Menu content stays on the dark ground.

## Typography

**Display Font:** Newsreader (with Georgia, serif), optical size axis, normal and italic
**Body Font:** Figtree (with system-ui, sans-serif)

**Character:** Newsreader gives a printed, hand-set menu feel to food names and headings. Figtree keeps prices, buttons and forms plain and legible for customers of all ages.

### Hierarchy
- **Display** (600, 34px, 1.0, -0.02em): the filling name on the wide photo slot ("Carne moída"). The order-received headline goes larger (42px, 1.02) and has an italic line.
- **Headline** (600, 30px, 1.05, -0.015em): menu section headings and empty-state headings. Balanced wrapping.
- **Title** (600, 22-23px, tight): single-product names, checkout section titles, the "Seu último pedido" card and the extras sheet title.
- **Body** (400, 15px, 1.375): descriptions, notes and helper text. 16px is the floor for inputs. Pretty wrapping.
- **Label** (600, 15-16px): pills, version names, buttons and field labels. Primary actions go bold at 16-19px.
- **Price** (600, tabular figures): gold on dark. On paper it is ink, with totals bold at 20-23px.

### Named Rules
**The Sentence Case Rule.** Names and headings use sentence case in Newsreader. Do not uppercase display text.

**The Tabular Money Rule.** Every price, total and quantity uses tabular figures.

## Layout

The layout is a single column capped at 576px (`max-w-xl`) and centered. Desktop shows the same phone column on a wider black field, with no added side layout. The horizontal gutter is 14px on the menu and 16px on paper. Menu sections start 32px apart, and filling cards are separated by a 1px rule with 14-16px above. Versions sit in a 2×2 grid with 8px gaps. Single products are rows with a 72px photo column and a 14px gap. The search field and category pills are sticky at the top, and the pills scroll horizontally with the scrollbar hidden. The order slip is fixed at the bottom with a 10px side inset and respects `safe-area-inset-bottom`. A spacer reserves its height so content is never covered. The page has one scroll and no nested scroll areas, except the extras sheet, which is capped at 85vh.

## Elevation & Depth

The menu is flat. Depth comes from tone (ground, then panel, then paper), not from shadows. Shadows appear only on paper that floats over the dark menu.

### Shadow Vocabulary
- **Slip lift** (`drop-shadow(0 -6px 18px rgba(0,0,0,.6))`): the fixed order slip. A drop-shadow is used so the torn edge casts a shadow too.
- **Toast lift** (`box-shadow: 0 10px 24px rgba(0,0,0,.55)`): the undo toast above the slip.
- **Status halo** (`box-shadow: 0 0 0 3px rgba(79,180,106,.2)`): only the open-status dot.

### Named Rules
**The Only Paper Floats Rule.** Dark surfaces never carry shadows. A shadow means paper resting above the menu.

## Shapes

Shapes are softly rounded. Cards, photo slots, primary buttons and boxes use 12px. Fields and payment choices on paper use a slightly tighter 10px. Pills, the search field, steppers and the small + buttons are full circles or capsules. The extras sheet has 16px top corners on mobile. The torn edge is the signature shape: a 14px-period sawtooth, 8px tall, cut into the top of the order slip. Borders are 1px on dark. On paper they are 1.5px, rising to 2px for selected or invalid state. Slip and receipt sections are divided by dashed rules, and the total sits under a solid 1.5px ink rule, like a printed receipt.

## Components

### Buttons
- **Shape:** 12px for block actions, full capsule for inline add buttons.
- **Primary:** red with bold white text, at least 48px tall. Full-width block actions ("Pedir de novo", "Enviar pedido") are 48-58px. The send button puts the label on the left and the total on the right.
- **Add (inline):** a red capsule 40px tall with 18px side padding and the label "Adicionar".
- **Press:** pressing scales to 0.97-0.99 (`transition-transform`). There is no hover-only state, because this is a touch-first surface.
- **Outline:** a capsule with a 1px red border on dark ("Limpar busca"), or a 1.5px field-line border on paper.
- **Disabled:** the send button turns warm grey (#8d847b) while sending or when the shop is closed.

### Chips
- **Category pill:** a capsule with 15px semibold text and a red border at 75%. The active pill is filled red with white text, and it follows scroll position (`aria-current`).
- **Turbinar chip (paper):** a capsule with a 1.5px red-ink border at 40% and red-ink text. It opens the extras sheet.

### Cards / Containers
- **Filling card:** a wide 16:7 photo slot with the filling name in Display at the bottom-left, then the 2×2 version grid. Cards are separated by a top rule.
- **Version button:** a panel surface with a 1px rule border, 12px radius and a minimum height of 76px. The version name in label weight sits over the gold price, with a 28px red + disc in the bottom-right corner. Once it has a quantity, the border turns red, the fill turns a dark red tint (#211110) and a full-width stepper replaces the +.
- **Reorder card:** a panel with a rule border, 12px radius and 16px padding. It shows a Title, up to three muted lines and a full-width primary button.

### Inputs / Fields
- **Search:** a 48px capsule on panel with a rule border, a left search icon and 16px text. Focus turns the border gold at 70% and adds a 2px gold ring at 30%. A round clear button appears while typing.
- **Paper field:** 48px, white, with a 1.5px field-line border and 10px radius. Focus adds a 2px `red-deep` ring at 60%. In an error state the border turns into a 2px `error` border and a bold 15px error message appears below.

### Navigation
The sticky top bar on the menu holds search and category pills. Checkout has a sticky paper header with a back chevron and the Title "Seu pedido". The order slip is the only path to checkout.

### Order Slip (signature)
The slip is fixed paper at the bottom with a torn top edge, and the whole slip is the link. Row one shows the "Seu pedido" label and the item count in muted text. Row two shows the bold tabular total at 23px and "Ver pedido" with a Lucide arrow in red-ink. It is hidden when the cart is empty and on checkout.

### Photo Slot (signature)
The photo slot is a dark ember radial gradient (#3a1411 to #120b09) with a gold crimp stripe at 55% opacity. It comes in 16:7 wide and 72px square sizes. A real photo replaces the gradient and gets a bottom scrim (black 75% to transparent) so the overlaid name stays legible.

### Quantity Stepper
Two 36px round buttons, minus and plus, around a bold tabular count. On dark the minus is outlined red. On paper it is outlined in ink at 60%. The plus is always filled red.

### Undo Toast
A paper capsule (12px radius) above the slip. It rises 16px over 0.2s ease-out, only under `motion-safe`. Short text sits beside a red "Desfazer" button (44px). It dismisses after 3.5-4.5s.

## Do's and Don'ts

### Do:
- **Do** move the customer onto paper (`paper`) the moment content is about their own order.
- **Do** use `red` for every tappable action on dark and `red-ink` for red text on paper.
- **Do** set prices in tabular figures, gold on dark and ink on paper.
- **Do** keep tap targets at 36px or more (main actions 44-58px) and input text at 16px.
- **Do** leave a photo slot on every filling card and single product, showing the ember gradient and crimp until a real photo exists.
- **Do** keep prices visible when the shop is closed and hide only the add controls.

### Don't:
- **Don't** put stock or AI-generated food photos, or placeholder letters or initials, in photo slots. The only text on a slot is the filling name.
- **Don't** use gold for anything other than prices, the crimp mark and the search focus.
- **Don't** add shadows to dark surfaces.
- **Don't** use icons other than Lucide line icons, and don't use emoji or glyph characters as icons.
- **Don't** nest scroll areas inside the page.
- **Don't** apply these tokens to `app/admin`. It is a separate surface.

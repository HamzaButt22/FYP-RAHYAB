# Responsive rules

The student app is for phones and tablets only (Android, iOS, iPadOS); there is no desktop layout. One design adapts to five tiers. Get the rules from `getLayout(width, height)` in `design/tokens/theme.ts` (the same breakpoints are in `tokens.json` as `bp-*`). Widths are logical units: dp on Android, pt on iOS.

| Tier (`sizeClass`) | Width | Example screens | Layout |
|---|---|---|---|
| Compact phone (`compactPhone`) | under 390 | 360 × 800 (baseline) | One column, 16 gutter, bottom tabs. Under 360, display type × 0.85. No horizontal overflow. |
| Standard phone (`phone`) | 390–411 | 390 × 844 to 402 × 874 | One column, 16 gutter, bottom tabs. |
| Large phone (`largePhone`) | 412–599 | 412 × 915 to 440 × 956 | One column, 20 gutter, bottom tabs. |
| Compact tablet / foldable (`compactTablet`) | 600–819 | 600 × 960 to 744 × 1133 | Two columns of cards, 24 gutter, content max 840 (reading max 640), bottom tabs. |
| Tablet (`tablet`) | 820 and up | 820 × 1180 to 1024 × 1366 | Side tab rail on the left, 32 gutter, content max 1120 (reading max 720). Two columns, three at 1024 and up. |

**A tablet is a device whose shortest side is at least 600.** The two tablet tiers need both width and height of 600 or more; anything shorter uses a phone layout, whatever its width (including a tablet app in split screen).

| Layout (`sizeClass`) | Size | Example screens | Layout |
|---|---|---|---|
| Phone on its side (`phoneLandscape`) | 600 or wider, under 600 tall | 915 × 412, 800 × 360 | No side rail. A slim bottom tab bar (label beside the icon, 48 tall). Card screens in two columns that scroll; reading and form screens in a centred column, max 600. 24 gutter. |

The teacher web dashboard (`frontend/dashboard`) is separate: it keeps `bp-desktop` (1024 and up), side navigation and content up to 1200.

## Rules for every screen

1. **Single column first.** Design at 360, then let wider tiers add room, not new content. Use the house `Columns` component for cards; it falls back to one column on phones.
2. **Lock to the viewport width, scroll vertically.** Nothing scrolls sideways. `Screen` scrolls vertically, so any screen height works. Side gutters come from `getLayout()`. Respect safe areas (notches, Dynamic Island, home indicator, and the left and right edges in landscape) with `react-native-safe-area-context`; `Screen` always pads the left and right safe areas.
3. **Max width:** phones use the full width. On tablets, list and card screens (`Screen wide`) stop at the content max; forms and reading screens stop at the reading max. Both are centred.
4. **Touch:** every control is at least 48 × 48 (48dp on Android, which also meets the 44pt iOS minimum), with 8 or more between targets.
5. **Text scaling:** support the OS font size up to 200%.
   - Body text simply grows.
   - Display styles (`display-xl`, `display-l`) cap their scale at 1.3 with `maxFontSizeMultiplier`, so headings don't push content off screen.
   - Nothing truncates important text; it wraps instead.
6. **Compact phones (under 360px):**
   - display type is multiplied by `displayScale` (0.85);
   - Dil and Duniya cards stack vertically;
   - the mascot strip hides the bird and keeps the line.
7. **Orientation (WCAG 1.3.4):** the app is not locked (`orientation: "default"` in `app.json`; iPad support is on with `ios.supportsTablet`). The tier follows the current width, so turning a device changes the layout: a tablet in landscape gets more columns, and a phone in landscape gets the `phoneLandscape` layout (never the side rail, because height is short). Games open full screen over the tabs, so the tab bar never takes game space. In landscape, reading and story screens use the tablet two-pane layout (scene on the left, choices on the right); task screens keep their board centred and letterboxed with controls beside it. Games may lock their own orientation while they run and give it back on exit. Rotation is tested on every screen in usability round 1.
8. **Text direction:** English only, left to right (ADR-0016). Layouts are not mirrored and `I18nManager.forceRTL` is not used.
9. **Dark mode:** follow the system setting by default, with an override in You → Look.
   - Use `getColors(scheme)`.
   - Swap `branch-light` ↔ `branch-dark` and `hudhud` ↔ `hudhud-dark`.
10. **Images:**
    - use SVG for the logo and mascot (`react-native-svg`);
    - use the PNG @1x/@2x/@3x exports only where SVG is not possible (notifications, share images).

## Device test list

| Device | Width (portrait) | Tier |
|---|---|---|
| Small Android (e.g. Galaxy A03) | 320–360 | compact phone, 720p, low RAM |
| Typical Android (e.g. Redmi Note) | 393 | standard phone, the main target |
| iPhone 15 / 16 Pro | 393–402 | standard phone, Dynamic Island and home indicator |
| Pixel 7 Pro / iPhone 16 Pro Max | 412–440 | large phone |
| Foldable unfolded / iPad mini | 600–744 | compact tablet |
| iPad Air / Android tablet | 820–834 | tablet, side tab rail |
| iPad Pro 13" | 1024 (1366 in landscape) | tablet, three columns |

Check each in portrait, and the tablets also in landscape.

`design/previews/home.html` shows the sample Home screen at each of these widths.

**Choice cards:** side by side only when the window is at least 400px wide and the font scale is at most 1.15; otherwise stacked (components.md).

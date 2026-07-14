# Home Finance Favicon — Design Spec

**Date:** 2026-07-14

## Goal

Replace the abstract Home Intelligence monogram favicon with a compact mark that communicates household finance while preserving the app’s Swiss-inspired visual language.

## Approved Direction

The favicon is a rounded-square house mark with three ascending balance bars:

- The house is one clean outline with no separate, overlaid roof element.
- The three bars sit fully within the house body, separated from each other and from the house edges.
- The geometry must remain recognizable at 16 px and 32 px.
- The sidebar’s existing `H` mark is out of scope and remains unchanged.

## Color System

Ink and cream remain the foundation; burgundy is an accent only.

| System color scheme | Background | House outline | Balance bars |
|---|---|---|---|
| Light | `#0a0a0a` ink | `#f5efe0` cream | `#8b2e2e` burgundy |
| Dark | `#f5efe0` cream | `#0a0a0a` ink | `#8b2e2e` burgundy |

This is the app’s current adaptive favicon behavior, updated with the new mark rather than a burgundy-dominant tile.

## Asset Architecture

Create one SVG master in `public/icon.svg`. It contains the complete geometry and media-query color definitions for light and dark system schemes.

Derive the raster files from that master so all platform variants match:

| File | Size | Role |
|---|---:|---|
| `public/icon.svg` | scalable | Adaptive browser favicon |
| `public/icon-light-32x32.png` | 32 × 32 | Light-scheme raster favicon |
| `public/icon-dark-32x32.png` | 32 × 32 | Dark-scheme raster favicon |
| `public/apple-icon.png` | 180 × 180 | Apple touch icon, using the light-scheme treatment |

`app/layout.tsx` already references these paths with the correct media conditions, so it requires no metadata change.

## Rendering and Error Handling

The icon is static and has no runtime data, loading state, or fallback logic. Browser favicon fallback behavior remains unchanged: if a raster asset is unavailable, the SVG URL in the existing metadata is still available.

## Verification

1. Inspect the master SVG and each PNG at 16 px, 32 px, and 180 px against light and dark backgrounds.
2. Confirm there are no overlapping or touching interior shapes and that burgundy bars remain visible in both themes.
3. Run `pnpm build` to validate the existing metadata and static-asset integration.

## Out of Scope

- New brand naming or wordmark work.
- Changes to the sidebar or authentication-page `H` marks.
- Changes to theme tokens or metadata paths.

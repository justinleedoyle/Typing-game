# Wren at the bellows

The built-in image_gen tool used `art/wren/wren-idle-right.png` as its reference. This additional pose keeps the original intact. The game uses the transparent WebP next to this file. The private source archive contains the original PNG.

## Generation prompt

Use case: identity-preserve
Asset type: a single full-body illustrated transparent character sprite for The Portalwright's Almanac.
Reference image 1 is our character Wren. Preserve the same young child, exact proportions and skin, oversized peaked olive hood, round brass clasp, tan leaf embroidery on wide sleeves, leather belt, brown trousers, cream wraps and worn brown boots. Same hand painted storybook gouache, subdued earth tones, simple planes and thin broken ink edges. Ensure Wren's small face is in shadow beneath the forward hood as in the reference, nose and chin barely lit.
Change only the pose. Side view facing screen right, bracing the weight of a lever. Feet planted apart at the same ground line, one boot slightly behind, leaning into the action, a little bend at the knees. Both sleeved arms reach forward and slightly upward to the RIGHT exactly at shoulder height. The two small hands are curled gently downwards, nearly side by side, poised as if pressing the top of a thin horizontal handle. Hands empty and visible in profile extending clearly past the hood's rightmost edge. The game will draw the handle underneath the hands. Clear triangular silhouette between arms and legs. A concentrated, helpful demeanor. A single standing figure with an unclipped hood, fingertips and boots framed with small empty margins. No actual handle, tools, lights, shadows, floor, machinery, props, vignette, background texture, text, or other art. Neutral daylight, genuine alpha transparency. No grid, no character sheet, only this single isolated character.

## Runtime encoding

`cwebp -crop 0 190 864 1416 -resize 0 708 -q 94 -m 6 wren-press-right-v1.png -o wren-press-right-v1.webp`

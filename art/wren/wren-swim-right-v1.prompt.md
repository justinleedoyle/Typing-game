# Wren at the cathedral lanterns

The built-in image_gen tool used `art/wren/wren-idle-right.png` as its reference. This additional pose keeps the original intact. The game uses the transparent WebP next to this file. The private source archive contains the original PNG.

## Generation prompt

Use case: identity-preserve
Asset type: one transparent full-body 2D illustrated game sprite for The Portalwright’s Almanac.
Reference image 1 is our existing Wren's design. Preserve exactly the age, skin tone, slim child proportions with oversized peaked olive hood, the shadowed eye and tiny nose visible in right profile, tan vine and leaf embroidery on the bell sleeves, round brass clasp, brown tunic, trousers, cream ankle wraps and small boots. Match this watercolor and opaque gouache storybook painting with fine irregular dark contours, subdued earth colors, simple cel-like planes and light brush texture.
Change only Wren's pose. Wren is entirely submerged, gliding weightlessly towards screen RIGHT, eyes forward, calm and reaching to light a lantern just beyond the hand. Side view, almost horizontal with head very slightly higher than feet, like the middle of a gentle underwater swimming stroke. One arm extended forward to the right with relaxed open fingers, a second arm lower, bent at elbow and sweeping slightly back. Boots kicking gently behind on the left, one leg bent more than the other. Cloak lifts and streams behind in the current. Whole silhouette reads clearly at small size. Preserve the roundness of the head and the original cloak and hood. Keep costume fully on.
Single sprite centered in a wide landscape frame with narrow clear margins on all four sides. Every fingertip, corner of hood, cloak hem and both boots inside the frame. No other art. Neutral soft lighting for in-game tint. True transparent background with alpha. Exclude water, bubbles, trails, scenery, cast shadow, lantern, glow, blue overlay, border, text, checkerboard, sheets and extra poses.

## Runtime encoding

`cwebp -resize 800 0 -q 94 -m 6 wren-swim-right-v1.png -o wren-swim-right-v1.webp`

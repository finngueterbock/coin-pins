"""coin pins icon: the coin audio pixel coin recoloured gold, face removed,
with a glossy red map pin (ball head, steel needle) in the middle. Spark kept.

Works on the 5 px pixel-art grid (offset 1,3) of the 432 px adaptive-icon foreground.
"""
import math
import sys
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
CELL, OX, OY = 5, 1, 3

# Original coin audio palette
G_OLD = (46, 196, 92, 255)    # coin face
M_OLD = (30, 156, 70, 255)    # face line art
D_OLD = (22, 122, 54, 255)    # edge crescent
K_OLD = (10, 22, 14, 255)     # outline (same as icon background)
W = (255, 255, 255, 255)      # spark

# Gold palette
GOLD = (247, 196, 38, 255)
GOLD_SHADE = (214, 152, 22, 255)
GOLD_EDGE = (163, 104, 14, 255)
BROWN = (33, 21, 7, 255)
BG_HEX = "#FF211507"

RECOLOUR = {G_OLD: GOLD, M_OLD: GOLD, D_OLD: GOLD_EDGE, K_OLD: BROWN}

# Red ball shades, dark to light, plus highlight
RED = [(110, 8, 14, 255), (168, 16, 22, 255), (214, 30, 34, 255), (238, 70, 66, 255)]
SHINE = [(255, 170, 160, 255), W]
STEEL = [(70, 70, 76, 255), (128, 128, 136, 255), (190, 190, 198, 255)]

im = Image.open(SRC).convert("RGBA")
px = im.load()
cols, rows = (432 - OX) // CELL, (432 - OY) // CELL


def get(gx, gy):
    return px[OX + gx * CELL, OY + gy * CELL]


def put(gx, gy, colour):
    x0, y0 = OX + gx * CELL, OY + gy * CELL
    for y in range(y0, y0 + CELL):
        for x in range(x0, x0 + CELL):
            px[x, y] = colour


# 1. Recolour, wiping the old face into plain gold.
for gy in range(rows):
    for gx in range(cols):
        c = get(gx, gy)
        if c in RECOLOUR:
            put(gx, gy, RECOLOUR[c])

# Pin geometry (grid cells). Ball centre sits left of the spark.
CX, CY, R = 42.0, 37.5, 7.6
NEEDLE_TOP, NEEDLE_TIP = 45, 57


def in_ball(gx, gy, cx=CX, cy=CY, r=R):
    return (gx + 0.5 - cx) ** 2 + (gy + 0.5 - cy) ** 2 <= r * r


# 2. Cast shadow on the coin, down and to the left of the ball.
for gy in range(rows):
    for gx in range(cols):
        if in_ball(gx, gy, CX - 2.0, CY + 2.5, R) and get(gx, gy) == GOLD:
            put(gx, gy, GOLD_SHADE)
for gy in range(NEEDLE_TOP, NEEDLE_TIP + 1):
    for gx in (40, 41):
        if get(gx, gy + 1) == GOLD:
            put(gx, gy + 1, GOLD_SHADE)

# 3. Needle: two cells wide, lit on the right, tapering to a one-cell tip.
for gy in range(NEEDLE_TOP, NEEDLE_TIP - 1):
    put(41, gy, STEEL[1])
    put(42, gy, STEEL[2])
put(41, NEEDLE_TIP - 1, STEEL[1])
put(41, NEEDLE_TIP, STEEL[0])

# 4. Ball: Lambert shading from the upper right (same side as the spark),
#    quantised into the red bands, with a dark rim and a hard highlight.
L = (0.55, -0.6, 0.58)
norm = math.sqrt(sum(v * v for v in L))
L = tuple(v / norm for v in L)
for gy in range(int(CY - R) - 1, int(CY + R) + 2):
    for gx in range(int(CX - R) - 1, int(CX + R) + 2):
        if not in_ball(gx, gy):
            continue
        dx, dy = (gx + 0.5 - CX) / R, (gy + 0.5 - CY) / R
        dz = math.sqrt(max(0.0, 1 - dx * dx - dy * dy))
        lam = dx * L[0] + dy * L[1] + dz * L[2]
        if not in_ball(gx, gy, r=R - 1.0):
            colour = RED[0]                      # rim
        elif lam > 0.93:
            colour = SHINE[1]
        elif lam > 0.85:
            colour = SHINE[0]
        elif lam > 0.6:
            colour = RED[3]
        elif lam > 0.25:
            colour = RED[2]
        else:
            colour = RED[1]
        put(gx, gy, colour)

im.save(f"{OUT}/ic_launcher_foreground.png")

# 5. Monochrome themed-icon layer: coin face and spark opaque, the pin cut out.
mono = Image.new("RGBA", im.size, (0, 0, 0, 0))
mp = mono.load()
for y in range(im.height):
    for x in range(im.width):
        if px[x, y] in (GOLD, GOLD_SHADE, W) and not (
            # keep the ball's white highlight out of the coin silhouette
            px[x, y] == W and in_ball((x - OX) // CELL, (y - OY) // CELL)
        ):
            mp[x, y] = (0, 0, 0, 255)
mono.save(f"{OUT}/ic_launcher_monochrome.png")

# 6. Previews on the new background.
bg = Image.new("RGBA", im.size, BROWN)
bg.alpha_composite(im)
bg.save(f"{OUT}/preview_full.png")
bg.resize((108, 108), Image.LANCZOS).resize((216, 216), Image.NEAREST).save(f"{OUT}/preview_small.png")
print("background", BG_HEX)

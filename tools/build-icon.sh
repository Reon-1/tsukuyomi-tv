#!/bin/sh
set -eu
project=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
source="$project/tools/sharingan.svg"
output="$project/app/tsukuyomi-icon-v131.png"
mask=$(mktemp)
trap 'rm -f "$mask"' EXIT HUP INT TERM
magick -background none -density 384 "$source" -resize 117x117 -strip PNG32:"$mask"
bounds=$(magick "$mask" -alpha extract -threshold 50% -format '%@' info:)
test "$bounds" = "87x87+15+15"
magick "$mask" -alpha extract -threshold 50% -depth 8 gray:- | python3 -c '
import math
import sys

side = 117
mask = sys.stdin.buffer.read()
assert len(mask) == side * side
area = sum(pixel != 0 for pixel in mask)
assert abs(area - math.pi * 43.5**2) < 65, area
mirrored = sum(mask[y*side+x] != mask[y*side+side-1-x]
               for y in range(side) for x in range(side))
transposed = sum(mask[y*side+x] != mask[x*side+y]
                 for y in range(side) for x in range(side))
assert max(mirrored, transposed) < 24, (mirrored, transposed)
print(f"Disc area: {area} px, mirror/transpose differences: {mirrored}/{transposed} px")
'
magick "$mask" -background '#110d15' -alpha remove -alpha off -strip PNG24:"$output"
printf 'Circular emblem mask: %s\n' "$bounds"
magick identify -format '%f %wx%h %[channels]\n' "$output"

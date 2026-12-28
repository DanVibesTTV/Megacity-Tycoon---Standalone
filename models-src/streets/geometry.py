"""Generate the surface groups for Streets.glb. Requires Shapely 2.1+."""
from pathlib import Path
from math import cos, sin, pi, hypot
import json
from shapely import (LineString, Polygon, Point, box, union_all, set_precision,
                     constrained_delaunay_triangles, get_parts)
from shapely.ops import substring

plan = json.loads(Path(__file__).with_name('street-plan.json').read_text())
paving, asphalt, kerb, paint = 'Slate', 'Asphalt', 'Kerb', 'Lane'
faces = {key: [] for key in (paving, asphalt, kerb, paint)}
deck, street, walk = .003, .008, .024
lane = .114  # driveable half-width, wheel paths at +/-0.06


def emit(material, vertices):
    faces[material].append(vertices)


def surface(material, shape, height):
    for tri in get_parts(constrained_delaunay_triangles(set_precision(shape, 1e-6))):
        pts = [(x, height, z) for x, z in list(tri.exterior.coords)[:3]]
        if tri.exterior.is_ccw:
            pts.reverse()
        emit(material, pts)


def wall(a, b, low_a, low_b, high_a, high_b):
    emit(kerb, [(a[0], low_a, a[1]), (b[0], low_b, b[1]),
                (b[0], high_b, b[1]), (a[0], high_a, a[1])])


def edge(shape, low, high, inward=False):
    for poly in get_parts(shape):
        for i, ring in enumerate([poly.exterior, *poly.interiors]):
            points = list(ring.coords)
            if ring.is_ccw == ((i == 0) != inward):
                points.reverse()
            for a, b in zip(points, points[1:]):
                # The ramps share this cross section with the level street.
                if abs(a[1]-join_z) < 1e-6 and abs(b[1]-join_z) < 1e-6:
                    continue
                wall(a, b, low, low, high, high)


def section(p, q):
    dx, dz = q[0]-p[0], q[2]-p[2]
    length = hypot(dx, dz)
    return -dz/length, dx/length


def ramp(line, width):
    # A miter at each sample keeps every cross section centred on its XYZ point.
    rows = []
    for i, p in enumerate(line):
        a = section(line[i-1], p) if i else (1, 0)
        b = section(p, line[i+1]) if i+1 < len(line) else (1, 0)
        dx, dz = (a[0]+b[0], a[1]+b[1])
        scale = 2/(dx*dx+dz*dz)
        if i in (0, len(line)-1):
            dx, dz, scale = 1, 0, 1
        rows.append(([(p[0]+w*dx*scale, p[2]+w*dz*scale)
                      for w in (-width, -lane, -.012, .012, lane, width)], p[1]))
    for (a, y), (b, h) in zip(rows, rows[1:]):
        for j, mat in enumerate((kerb, asphalt, paint, asphalt, kerb)):
            offset = walk-street if mat == kerb else 0
            quad = [(p[0], v+offset, p[1]) for p, v in
                    [(a[j], y), (a[j+1], y), (b[j+1], h), (b[j], h)]]
            # Split the twisted quads so both normals follow the local slope.
            emit(mat, quad[:3])
            emit(mat, [quad[0], quad[2], quad[3]])
        for j in (0, 1, 4, 5):
            ya, yb = (deck, deck) if j in (0, 5) else (y, h)
            if j in (1, 5):
                wall(a[j], b[j], ya, yb, y+walk-street, h+walk-street)
            else:
                wall(b[j], a[j], yb, ya, h+walk-street, y+walk-street)


def stripe(path, s, e, width):
    part = substring(path, s, e)
    surface(paint, part.buffer(width/2, cap_style='flat', join_style='mitre'), street+.0035)


outer, inner = [], []
for road in plan['streets']:
    line = [plan['nodes'][road['from']], *road['points'], plan['nodes'][road['to']]]
    half = road['width']/2
    if road['to'] in plan['portals']:
        join_z = line[1][2]
        ramp(line[1:], half)
        # Extend past the seam during corner rounding. Clip both pavements
        # and carriageway back to the exact first cross section afterwards.
        line = [line[0], (line[1][0], line[1][1], join_z-.12)]
    path = LineString([(x, z) for x, y, z in line])
    for group, radius in [(outer, half), (inner, lane)]:
        group.append(path.buffer(radius, cap_style='flat', join_style='mitre'))
    if path.length < .5:
        continue
    # Keep intersections clear. A short crossing beside each market block.
    crossing = road['from'].endswith('mid') and not road['points']
    start = .60 if crossing else .32
    if crossing:
        for i in range(-2, 3):
            p = path.interpolate(.402+i*.041)
            surface(paint, box(p.x-.011, p.y-.102, p.x+.011, p.y+.102), street+.0035)
    n = round((path.length-start-.32)/.235)
    for i in range(n):
        pos = start+(path.length-start-.32)*(i+.5)/n
        stripe(path, pos-.056, pos+.056, .019)
    for t, sign in ((.264, 1), (path.length-.264, -1)):
        line_end = substring(path, t-.011, t+.011)
        surface(paint, line_end.offset_curve(-sign*.059).buffer(.043, cap_style='flat'),
                street+.0035)

# Union before triangulating. Sidewalks and carriageway share a rounded boundary.
def joined(pieces, radius):
    network = union_all(pieces)
    rounded = network.buffer(radius, quad_segs=4).buffer(
        -radius, quad_segs=4)
    return set_precision(rounded.intersection(box(-4.6, join_z, 4.6, 1.65)).simplify(.001), 1e-6)


outline, drive = joined(outer, .037), joined(inner, .091)
assert outline.covers(drive)
surface(asphalt, drive, street)
surface(kerb, outline.difference(drive), walk)
edge(outline, deck, walk)
edge(drive, street, walk, True)

# Flush inlays in the plaza. Cut these from the paving, including the roll zones,
# instead of stacking translucent decals under the coin or the dice.
floor = Polygon([(-1.9,-4.6), (1.9,-4.6), (4.6,-1.9), (4.6,1.65),
                 (-4.6,1.65), (-4.6,-1.9)])
hub = Point(0, -.85)
ring = hub.buffer(.915, 10).difference(hub.buffer(.75, 10))
ticks = []
for k in range(12):
    a = k*pi/6
    ticks.append(LineString([(r*sin(a), r*cos(a)-.85) for r in (.79, .87)]).buffer(
        .022, cap_style='flat'))
# Recess the clock ticks in the outer ring.
inlay = [ring.difference(union_all(ticks)), hub.buffer(.31, 2).difference(hub.buffer(.255, 2))]
for s in (-1, 1):
    for x, z in [(1.26, .21), (1.26, 1.10)]:
        t = 1 if z < .5 else -1
        inlay.append(LineString([(s*(x-.35), z), (s*(x-.09), z), (s*x, z+t*.09),
                                 (s*x, z+t*.25)]).buffer(.028, cap_style='flat', join_style='mitre'))
    for i in range(3):
        x = s*(.16+.135*i)
        inlay.append(box(x-.04, 1.07, x+.04, 1.135))
tiles = union_all(inlay)
surface(paving, floor.difference(tiles), deck)
surface(asphalt, tiles, deck)
print(json.dumps(faces, separators=(',', ':')))

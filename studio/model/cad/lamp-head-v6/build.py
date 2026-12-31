import math, os, sys
import cadquery as cq
from params import *

V = cq.Vector
AX0, AX1 = V(0, 0, ZC), V(1, 0, ZC)
def rev(pts):
    w = cq.Wire.makePolygon([V(x, 0, ZC + r) for x, r in pts], close=True)
    return cq.Solid.revolve(cq.Face.makeFromWires(w), 360.0, AX0, AX1)
def prism(pts3, vec):
    w = cq.Wire.makePolygon([V(*p) for p in pts3], close=True)
    return cq.Solid.extrudeLinear(cq.Face.makeFromWires(w), V(*vec))
def box(x0, x1, y0, y1, z0, z1): return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))
def cyl(r, p, d, h): return cq.Solid.makeCylinder(r, h, V(*p), V(*d))
def polar(shape, theta): return shape.rotate(AX0, AX1, theta - 90.0)
def slot_x(L, H, x0, x1, zc=ZC):
    return cq.Workplane("YZ").slot2D(L, H, 0).extrude(x1 - x0).val().translate(V(x0, 0, zc))
def rrect_x(hy, hz, rad, x0, x1, zc=ZC):
    return cq.Workplane("YZ").rect(2 * hy, 2 * hz).extrude(x1 - x0).edges("|X").fillet(rad).val().translate(V(x0, 0, zc))
def fuse(*shapes):
    out = shapes[0]
    for s in shapes[1:]: out = out.fuse(s)
    return out.clean()
def cut(base, *tools):
    for t in tools: base = base.cut(t)
    return base.clean()
def pol_pt(r, theta):
    t = math.radians(theta); return (r * math.cos(t), ZC + r * math.sin(t))
def diamond(cx, cy, z0, z1, d=6.36):
    return prism([(cx + d, cy, z0), (cx, cy + d, z0), (cx - d, cy, z0), (cx, cy - d, z0)], (0, 0, z1 - z0))

parts, dummies = {}, {}
DT = DECK_Z0 + DECK_T                       # deck top = tray underside
xs0 = XS - SPIGOT_LEN

# ================================================================= 1. MAIN SHELL
XH = XF + HOOD
def grid(a, c, step=4.0, extra=()):
    n = max(1, int(round(abs(c - a) / step)))
    return sorted(set([round(a + (c - a) * i / n, 4) for i in range(n + 1)] + [e for e in extra if min(a, c) < e < max(a, c)]))
gx = grid(XS + 6, XH, extra=(X_STRAIGHT, X_LED0, X_LED1, XF))
prof_in = [(xs0, sp_i(xs0)), (XS, sp_i(XS))] + [(x, Ri_front(x)) for x in gx]
gxo = grid(XS + 1.75, XH, extra=(X_STRAIGHT,))
wall = rev([(x, Ro(x)) for x in gxo[::-1]] + [(XS, sp_o(XS)), (xs0, sp_o(xs0))] + prof_in)
mid_f = rev([(xs0 - 1, 0), (xs0 - 1, sp_o(xs0 - 1) - 0.6), (XS, sp_o(XS) - 0.6)] + [(x, Ro(x) - 0.7) for x in grid(XS + 6, XH + 1, extra=(X_STRAIGHT,))] + [(XH + 1, 0)])
# hood: the rim is cut on a slant so the top runs HOOD mm further forward than the bottom
_k = HOOD / (2 * RF)
hood_cut = prism([(XF - 20 * _k, -90, ZC - RF - 20), (XF + HOOD + 20 * _k, -90, ZC + RF + 20), (XF + HOOD + 90, -90, ZC + RF + 20), (XF + HOOD + 90, -90, ZC - RF - 20)], (0, 180, 0))
wall = wall.cut(hood_cut)

# underside opening: round hole about the yaw axis + entry slot + notch for the bearing block
hole = cyl(HOLE_R, (YAW_AXIS_X, 0, 60), (0, 0, 1), 85)
slot = box(YAW_AXIS_X, SLOT['x1'], -SLOT['y'], SLOT['y'], 60, 145)
notch = box(NOTCH['x0'], NOTCH['x1'], -NOTCH['y'], NOTCH['y'], 60, 131)
wall = cut(wall, hole, slot, notch)

# deck: chord wall just above the mount. Open in the middle (45 deg arch so it prints front-up).
deck = box(xs0, DECK_X1, -80, 80, DECK_Z0, DT).intersect(mid_f)
oy = DECK_OPEN_Y
my = MOUNT_BLOCK['y'] + 1.1
zc_, hc_ = DECK_Z0 - 1, DECK_T + 2
deck = deck.cut(prism([(-10, -oy, zc_), (52 - (oy - my), -oy, zc_), (52, -my, zc_), (DECK_X1 + 1, -my, zc_), (DECK_X1 + 1, my, zc_), (52, my, zc_), (52 - (oy - my), oy, zc_), (-10, oy, zc_)], (0, 0, hc_)))
for s in (1, -1):                      # lightening windows with 45 deg roofs (printable front-up)
    for xa, xb, y0, y1 in [(-34, 2, 38.5, 46.0), (12, 48, 38.5, 49.0), (58, 92, 38.5, 51.0)]:
        h = (y1 - y0) / 2
        deck = deck.cut(prism([(xa, s * y0, zc_), (xb - h, s * y0, zc_), (xb, s * (y0 + h), zc_), (xb - h, s * y1, zc_), (xa, s * y1, zc_)], (0, 0, hc_)))
rails = []
zr0, zr1 = DT + TRAY_T + 0.3, DT + TRAY_T + 0.3 + 1.6
for s in (1, -1):
    y0, y1 = sorted((s * RAIL_Y, s * (RAIL_Y + 2.2))); rails.append(box(xs0, RAIL_X1, y0, y1, DT - 0.5, zr1))
    y0, y1 = sorted((s * (RAIL_Y - 2.5), s * (RAIL_Y + 2.2))); rails.append(box(xs0, RAIL_X1, y0, y1, zr0, zr1))
mboss = [diamond(x, y, MOUNT_FACE_Z, DECK_Z0 + 0.5).intersect(box(0, DECK_X1, -80, 80, 0, 400)) for x, y in MOUNT_HOLES]
mholes = [cyl(INSERT_D / 2, (x, y, MOUNT_FACE_Z - 0.01), (0, 0, 1), 6.2) for x, y in MOUNT_HOLES]
lboss = diamond(TRAY_LOCK[0], TRAY_LOCK[1], DECK_Z0 - 6, DECK_Z0 + 0.5).intersect(box(xs0, 0, -80, 80, 0, 400))
lhole = cyl(INSERT_D / 2, (TRAY_LOCK[0], TRAY_LOCK[1], DT + 0.01), (0, 0, -1), 7.0)
bholes = [cyl(M3_CLEAR / 2, (x, y, DECK_Z0 - 1), (0, 0, 1), DECK_T + 2) for x, y in BLOCK_SCREWS]

x_lug = XF - U_CARRIER - CARRIER_T
lugs, lug_holes = [], []
for th in LUG_ANGLES:
    g = prism([(x_lug, -5, ZC + LUG_RIN), (x_lug, -5, ZC + 76), (x_lug - (76 - LUG_RIN) - 6, -5, ZC + 76), (x_lug - 6, -5, ZC + LUG_RIN)], (0, 10, 0))
    lugs.append(polar(g, th).intersect(mid_f))
    lug_holes.append(polar(cyl(INSERT_D / 2, (x_lug + 0.01, 0, ZC + LUG_R), (-1, 0, 0), 6.5), th))
pads, pad_holes = [], []
for th in SEAM_ANGLES:
    p = box(xs0, XS, -4.5, 4.5, ZC + sp_o(SEAM_SCREW_X) - 5.5, ZC + 80)
    pads.append(polar(p, th).intersect(mid_f))
    pad_holes.append(polar(cyl(INSERT_D / 2, (SEAM_SCREW_X, 0, ZC + 40), (0, 0, 1), 40), th))

# ledges along the slot edges that the belly cover screws to
LX0 = 50.0
ledges, ledge_holes, cover_holes = [], [], []
band1 = rev([(LX0, Ro(LX0) - 5.4), (LX0, Ro(LX0) - 1.4), (SLOT['x1'], Ro(SLOT['x1']) - 1.4), (SLOT['x1'], Ro(SLOT['x1']) - 5.4)])
band2 = rev([(LX0, Ro(LX0) - 1.6), (LX0, Ro(LX0) - 0.6), (SLOT['x1'], Ro(SLOT['x1']) - 0.6), (SLOT['x1'], Ro(SLOT['x1']) - 1.6)])
for s in (1, -1):
    ya, yb = sorted((s * 37.0, s * 47.0)); yc, yd = sorted((s * (SLOT['y'] + 0.4), s * 47.0))
    l = band1.intersect(box(LX0 - 1, SLOT['x1'] + 1, ya, yb, 60, ZC - 10)).fuse(band2.intersect(box(LX0 - 1, SLOT['x1'] + 1, yc, yd, 60, ZC - 10)))
    l = l.cut(prism([(LX0 - 1, s * 47.5, 60), (LX0, s * 47.5, 60), (LX0 + 11, s * 36.5, 60), (LX0 - 1, s * 36.5, 60)], (0, 0, 120)))
    ledges.append(l)
    for x in COVER_SCREWS_X:
        r0 = Ro(x) - 3.4
        th = 270 + s * math.degrees(math.asin(COVER_SCREW_Y / r0))
        ledge_holes.append(polar(cyl(INSERT_D / 2, (x, 0, ZC + r0 - 4), (0, 0, 1), 8), th))
        cover_holes.append(polar(cyl(M3_CLEAR / 2, (x, 0, ZC + r0 - 2), (0, 0, 1), 10), th))

# ---- antenna sockets: the servo drops in from outside and screws down by its tabs, like any 9 g servo mount
AZ = ZC + ANT['zrel']; AXC = ANT['xc']; AXS = AXC + SERVO['shaft_off']          # shaft position
YS = ANT['y_seat']                                                               # seat under the servo tabs
y_tabtop = YS + SERVO['tab_t']; y_top = y_tabtop + SERVO['above_tab']; y_boss = y_top + SERVO['boss_h']
HX, HZ = SERVO['tab_len'] / 2 + 2.25, SERVO['W'] / 2 + 0.45                      # recess half sizes
pods, pod_cuts = [], []
for s in (1, -1):
    def ybox(x0, x1, ya, yb, z0, z1):
        ya, yb = sorted((s * ya, s * yb)); return box(x0, x1, ya, yb, z0, z1)
    blk = ybox(AXC - HX - 1.5, AXC + HX + 1.5, YS - 8.0, 75.0, AZ - HZ - 1.5, AZ + HZ + 1.5).intersect(mid_f)
    proud = ybox(AXC - HX - 1.5, AXC + HX + 1.5, YS - 8.0, YS, AZ - HZ - 1.5, AZ + HZ + 1.5)
    xw = AXC - HX - 1.5                                                         # 45 deg lead-in below the block so it prints front-up
    wedge = prism([(xw + 0.01, s * (YS - 8.0), AZ - HZ - 1.5), (xw + 0.01, s * 75.0, AZ - HZ - 1.5), (xw - 83.0, s * 75.0, AZ - HZ - 1.5)], (0, 0, 2 * HZ + 3.0)).intersect(mid_f)
    pods += [blk, proud, wedge]
    pod_cuts.append(ybox(AXC - HX, AXC + HX, YS, 90.0, AZ - HZ, AZ + HZ))                                                   # recess for tabs
    pod_cuts.append(ybox(AXC - SERVO['L'] / 2 - 0.25, AXC + SERVO['L'] / 2 + 0.25, 15.0, 90.0, AZ - SERVO['W'] / 2 - 0.25, AZ + SERVO['W'] / 2 + 0.25))   # body pocket
    pod_cuts += [cyl(0.85, (AXC + dx, s * (YS + 0.1), AZ), (0, -s, 0), 7.0) for dx in (-SERVO['hole_sp'] / 2, SERVO['hole_sp'] / 2)]   # M2 pilots
main = fuse(wall, deck, *rails, *mboss, lboss, *lugs, *pads, *ledges, *pods)
xg = XF - 13.0
groove = rev([(xg - 0.8, Ri_front(xg) - 0.05), (xg, Ri_front(xg) + 0.6), (xg + 0.8, Ri_front(xg) - 0.05)])
main = cut(main, groove, lhole, *mholes, *bholes, *lug_holes, *pad_holes, *ledge_holes, *pod_cuts)
# ---- colour accents: separate bodies that sit flush in pockets, so a slicer can give them their own filament
INLAY = 0.8                                   # two 0.4 mm perimeters deep
def skin(x0, x1):
    g_ = grid(x0, x1, step=3.0, extra=(X_STRAIGHT,))
    return rev([(x, Ro(x) - INLAY) for x in g_] + [(x, Ro(x) + 1.5) for x in g_[::-1]])
lip = main.intersect(hood_cut.translate(V(-3.2, 0, 0)))                      # hood rim, full wall thickness
bands = skin(103.0, 108.5).fuse(skin(110.0, 111.5))                          # band + pinstripe behind the face
fl = []
for s in (1, -1):
    y0, y1 = sorted((s * 15.0, s * 90.0))
    for poly in ([(-24, ZC + 5), (-17, ZC + 19), (80, ZC + 14.2), (80, ZC + 12.2)], [(-6, ZC - 7), (-2.5, ZC - 0.5), (46, ZC - 2.6), (46, ZC - 3.6)]):
        fl.append(skin(-26, 82).intersect(prism([(x, y0, z) for x, z in poly], (0, y1 - y0, 0))))
flash = fuse(*fl)
bands_p, flash_p = main.intersect(bands).clean(), main.intersect(flash).clean()
main = cut(main, hood_cut.translate(V(-3.2, 0, 0)), bands, flash)
parts['lamp_shell_main'] = main
parts['accent_hood_lip'] = lip.clean()
parts['accent_front_bands'] = bands_p
parts['accent_side_flashes'] = flash_p

# ================================================================= 2. BELLY COVER
cx0, cx1 = 40.0, SLOT['x1'] - 0.3
_gc = grid(cx0, cx1, extra=(X_STRAIGHT,))
cover = rev([(x, Ro(x) - 1.2) for x in _gc] + [(x, Ro(x)) for x in _gc[::-1]]).intersect(box(cx0 - 1, cx1, -(SLOT['y'] - 0.3), SLOT['y'] - 0.3, 60, ZC - 10))
parts['lamp_belly_cover'] = cut(cover, cyl(HOLE_R + 0.3, (YAW_AXIS_X, 0, 60), (0, 0, 1), 85), *cover_holes)

# ================================================================= 3. ROLL BEARING BLOCK
bx_lip, bx_seat, bx_front = BEARING['x0'] - 3.2, BEARING['x0'] - 0.2, BEARING['x0'] + BEARING['w'] - 0.6
RB = BEARING['od'] / 2 + 3.4
ztop = DECK_Z0 - 0.2
web = prism([(bx_lip, -RB, ROLL_AXIS_Z), (bx_lip, -27, 160), (bx_lip, -27, ztop), (bx_lip, 27, ztop), (bx_lip, 27, 160), (bx_lip, RB, ROLL_AXIS_Z)], (bx_seat - bx_lip, 0, 0))
block = fuse(web, cyl(RB, (bx_lip, 0, ROLL_AXIS_Z), (1, 0, 0), bx_front - bx_lip), box(bx_lip, -12.0, -27, 27, ztop - 4.0, ztop))
block = cut(block, cyl(BEARING['od'] / 2 + 0.1, (bx_seat, 0, ROLL_AXIS_Z), (1, 0, 0), 20), cyl(14.0, (bx_lip - 1, 0, ROLL_AXIS_Z), (1, 0, 0), 10),
            *[cyl(INSERT_D / 2, (x, y, ztop + 0.1), (0, 0, -1), 4.3) for x, y in BLOCK_SCREWS])
parts['lamp_bearing_block'] = block

# ================================================================= 4. REAR SHELL
gr = grid(XC, XS)
rear = rev([(x, Ro(x)) for x in gr[::-1]] + [(x, Ri_rear(x)) for x in gr])
rh = [polar(cyl(M3_CLEAR / 2, (SEAM_SCREW_X, 0, ZC + 30), (0, 0, 1), 50), th) for th in SEAM_ANGLES]
rh += [polar(cyl(M3_CLEAR / 2, (CAP_SCREW_X, 0, ZC + 20), (0, 0, 1), 50), th) for th in CAP_ANGLES]
rings = skin(-61.0, -59.0).fuse(skin(-67.0, -65.0)).fuse(skin(-73.0, -71.0))
rear = cut(rear, *rh)
parts['accent_tail_rings'] = rear.intersect(rings).clean()
parts['lamp_shell_rear'] = cut(rear, rings)

# ================================================================= 5. TAIL CAP (speaker grille in its underside)
N = 40
xs_c = [XC - CAP_DEPTH * math.sin(math.radians(90 * i / N)) for i in range(N + 1)]
outer_pts = [(x, Ro(x)) for x in xs_c]; outer_pts[-1] = (X_TIP, 0.0)
inner_pts = [(x, Ro(x) - T_CAP) for x in xs_c if x >= X_TIP + 2.5 and Ro(x) - T_CAP > 2.0]
x_close = X_TIP + 1.5
dome = rev(outer_pts + [(x_close, 0.0)] + inner_pts[::-1])
xa, xb = XC - 1.2, XC + 7.0
cap_sp = rev([(xa, Ri_rear(xa) - FIT), (xb, Ri_rear(xb) - FIT), (xb, Ri_rear(xb) - FIT - 1.4), (xa, Ri_rear(xa) - FIT - 1.4)])
cap_join = rev([(xa, Ri_rear(xa) - FIT - 1.4), (xa, Ro(xa) - 0.4), (XC, Ro(XC) - 0.4), (XC, Ri_rear(XC) - FIT - 1.4)])
cap_sp_solid = rev([(XC - 1, 0), (XC - 1, Ri_rear(XC - 1) - FIT - 0.6), (xb + 1, Ri_rear(xb + 1) - FIT - 0.6), (xb + 1, 0)])
cpads, choles = [], []
for th in CAP_ANGLES:
    p = box(XC, xb, -4.5, 4.5, ZC + Ri_rear(CAP_SCREW_X) - FIT - 5.5, ZC + 80)
    cpads.append(polar(p, th).intersect(cap_sp_solid))
    choles.append(polar(cyl(INSERT_D / 2, (CAP_SCREW_X, 0, ZC + 20), (0, 0, 1), 50), th))
g = GRILLE; ngr = 0
rows = int(g['r'] / (g['pitch'] * 0.866)) + 1
for j in range(-rows, rows + 1):
    for i in range(-5, 6):
        gy = i * g['pitch'] + (g['pitch'] / 2 if j % 2 else 0); gz = j * g['pitch'] * 0.866
        if math.hypot(gy, gz) <= g['r'] + 0.01:
            choles.append(cyl(g['d'] / 2, (X_TIP - 5, gy, ZC + g['zrel'] + gz), (1, 0, 0), XC - X_TIP + 3)); ngr += 1
parts['lamp_rear_cap'] = cut(fuse(dome, cap_sp, cap_join, *cpads), *choles)

# ================================================================= 6. FACE
xf = XF - U_FACE; xb_disc = XF - U_FACE - FACE_T; x_car = XF - U_CARRIER
x_board = XF - U_BOARD                      # camera PCB front face
x_clamp = XF - U_POST                       # clamp plane
disc = rev([(xf, 0), (xf, FACE_R), (xf - 0.4, FACE_R), (xb_disc, FACE_R + FACE_T - 0.4), (xb_disc, 0)])
drum = rev([(xb_disc + 0.3, DRUM_RO - DRUM_T), (xb_disc + 0.3, DRUM_RO), (x_car, DRUM_RO), (x_car, DRUM_RO - DRUM_T)])
hb = CAM['L'] / 2 + CAM_CLR                 # board half length + clearance
ends = []
for s in (1, -1):
    for sz in (1, -1):                      # posts beside the board ends (above and below it)
        y0, y1 = sorted((s * 36.0, s * 43.0)); z0, z1 = sorted((sz * 13.2, sz * 20.5))
        ends.append(box(x_clamp, xb_disc + 0.3, y0, y1, ZC + z0, ZC + z1))
    y0, y1 = sorted((s * (hb - 1.5 - CAM_CLR), s * 43.5))          # stop ledge: 1.5 mm under each end of the PCB
    ends.append(box(x_board, xb_disc + 0.3, y0, y1, ZC - 13.3, ZC + 13.3))
bosses = [cyl(4.0, (x_car, *pol_pt(BOSS_R, th)), (1, 0, 0), U_CARRIER - U_FACE - FACE_T + 0.3) for th in BOSS_ANGLES]
face = fuse(disc, drum, *ends, *bosses)
fholes = [cyl(INSERT_D / 2, (x_clamp - 0.01, y, ZC + z), (1, 0, 0), 6.5) for y, z in CLAMP_POSTS]
fholes += [cyl(INSERT_D / 2, (x_car - 0.01, *pol_pt(BOSS_R, th)), (1, 0, 0), 6.5) for th in BOSS_ANGLES]
for s in (1, -1):                           # lens openings, flared at the front so the 83 deg view is not clipped
    yl = s * CAM['base'] / 2
    fholes.append(cyl(LENS_HOLE / 2, (xb_disc - 1, yl, ZC), (1, 0, 0), FACE_T + 2))
    fholes.append(cq.Solid.makeCone(LENS_HOLE / 2, LENS_HOLE / 2 + 1.4, 1.4, V(xf - 1.39, yl, ZC), V(1, 0, 0)))
parts['lamp_face'] = cut(face, *fholes)

# ================================================================= 7. CARRIER (closes the back of the LED channel)
xc0 = x_car - CARRIER_T
CAR_RO, CAR_RI = Ri_front(xc0) - 0.35, 48.0
car = rev([(xc0, CAR_RI), (xc0, CAR_RO), (x_car, CAR_RO), (x_car, CAR_RI)])
ears = [polar(box(xc0, x_car, -5, 5, ZC + 38.5, ZC + CAR_RI + 0.5), th) for th in BOSS_ANGLES]
ch_ = [cyl(M3_CLEAR / 2, (xc0 - 1, *pol_pt(BOSS_R, th)), (1, 0, 0), CARRIER_T + 2) for th in BOSS_ANGLES]
for th in LUG_ANGLES:
    y, z = pol_pt(LUG_R, th)
    ch_.append(cyl(M3_CLEAR / 2, (xc0 - 1, y, z), (1, 0, 0), CARRIER_T + 2))
    ch_.append(cq.Solid.makeCone(1.7, 3.1, 1.4, V(x_car - 1.39, y, z), V(1, 0, 0)))      # countersink, heads flush
ch_ += [polar(box(xc0 - 1, x_car + 1, -4.0, 4.0, ZC + DRUM_RO + 0.3, ZC + DRUM_RO + 3.8), th) for th in (90, 270)]   # strip wires
parts['lamp_led_carrier'] = cut(fuse(car, *ears), *ch_)

# ================================================================= 8. DIFFUSER
xd0 = xf - DIFF_T
sk_o = lambda x: Ri_front(x) - 0.2
x_sk_end = XF - (U_CARRIER - 0.2)
dface = rev([(xf, FACE_R + 0.3), (xf, Ri_front(xf) - 0.15), (xd0, Ri_front(xd0) - 0.15), (xd0, FACE_R + 0.3 + (U_FACE + DIFF_T - 1.0)), (xf - 0.4, FACE_R + 0.3)])
skirt = rev([(xd0 + 0.6, sk_o(xd0 + 0.6)), (x_sk_end, sk_o(x_sk_end)), (x_sk_end, sk_o(x_sk_end) - SKIRT_T), (xd0 + 0.6, sk_o(xd0 + 0.6) - SKIRT_T)])
_ro = sk_o(xg)
bumps = [polar(prism([(xg - 1.2, -1.5, ZC + _ro - 0.5), (xg - 0.3, -1.5, ZC + _ro + 0.45), (xg + 0.3, -1.5, ZC + _ro + 0.45), (xg + 1.2, -1.5, ZC + _ro - 0.5)], (0, 3.0, 0)), th) for th in range(30, 360, 60)]
parts['lamp_diffuser'] = fuse(dface, skirt, *bumps)

# ================================================================= 9. CAMERA CLAMP (frame pressing on the two ends of the PCB)
fr = box(x_clamp - CLAMP_T, x_clamp, -43.0, 43.0, ZC - 20.5, ZC + 20.5).cut(box(x_clamp - CLAMP_T - 1, x_clamp + 1, -36.0, 36.0, ZC - 15.5, ZC + 15.5))
parts['lamp_camera_clamp'] = cut(fr, *[cyl(M3_CLEAR / 2, (x_clamp - CLAMP_T - 1, y, ZC + z), (1, 0, 0), CLAMP_T + 2) for y, z in CLAMP_POSTS])

# ================================================================= 10. TRAY (slides on the deck rails from the rear)
zt0, zt1 = DT, DT + TRAY_T
SZ = ZC + SPK_ZREL                          # speaker centre height
SP = dict(x0=SPK_X - 1.5, x1=SPK_X + SPK['rim'], r=21.5)      # speaker plate (transverse), recess opens to the front
FOOT = dict(x1=SP['x1'] + 12.5, y=13.0, z0=DT - 4.0, screws=[(SP['x1'] + 7.0, 7.5), (SP['x1'] + 7.0, -7.5)])
ext = dict(x0=SP['x0'], y=14.0)
outline = [(57, TRAY_HALF), (xs0, TRAY_HALF), (xs0, ext['y']), (ext['x0'], ext['y']), (ext['x0'], -ext['y']), (xs0, -ext['y']), (xs0, -TRAY_HALF), (57, -TRAY_HALF)]
plate = prism([(x, y, zt0) for x, y in outline], (0, 0, TRAY_T))
pi_holes = [(PI_X_SD - 3.5, PI_Y0 + 24.5), (PI_X_SD - 3.5, PI_Y0 - 24.5), (PI_X_SD - 61.5, PI_Y0 + 24.5), (PI_X_SD - 61.5, PI_Y0 - 24.5)]
zero_holes = [(PI_X_SD - 3.5, PI_Y0 + 24.5 - 23.0), (PI_X_SD - 61.5, PI_Y0 + 24.5 - 23.0)]
stand = [cyl(3.25, (x, y, zt1 - 0.2), (0, 0, 1), STANDOFF_H + 0.2) for x, y in pi_holes]
tcuts = [cyl(1.1, (x, y, zt0 - 1), (0, 0, 1), 20) for x, y in pi_holes]
tcuts += [cyl(1.4, (x, y, zt0 - 1), (0, 0, 1), 20) for x, y in zero_holes]
tcuts.append(cyl(M3_CLEAR / 2, (TRAY_LOCK[0], TRAY_LOCK[1], zt0 - 1), (0, 0, 1), 20))
tcuts += [cyl(3.75, (x, y, zt0 - 1), (0, 0, 1), 20) for x, y in BLOCK_SCREWS]
tcuts.append(cq.Workplane("XY").rect(44, 34).extrude(10).edges("|Z").fillet(6).val().translate(V(24, PI_Y0, zt0 - 3)))
tcuts += [cyl(M3_CLEAR / 2, (x, y, zt0 - 1), (0, 0, 1), 20) for x, y in FOOT['screws']]
parts['lamp_tray'] = cut(fuse(plate, *stand), *tcuts)

# ================================================================= 11. SPEAKER PLATE (hangs under the tray tail) + 12. STRAP
POSTS = [(24.2, SZ), (-24.2, SZ)]
x_back = SP['x1'] - SPK['rim'] + SPK['depth'] + 0.0          # magnet back (towards the front of the head)
sp = fuse(cyl(SP['r'], (SP['x0'], 0, SZ), (1, 0, 0), SP['x1'] - SP['x0']),
          box(SP['x0'], SP['x1'], -FOOT['y'], FOOT['y'], SZ, DT - 0.2),
          box(SP['x0'], FOOT['x1'], -FOOT['y'], FOOT['y'], FOOT['z0'], DT - 0.2),
          *[cyl(3.5, (SP['x0'], y, z), (1, 0, 0), x_back - SP['x0']) for y, z in POSTS],
          *[cyl(4.5, (SP['x0'], y, z), (1, 0, 0), SP['x1'] - SP['x0']) for y, z in POSTS])
sp = cut(sp, cyl(18.0, (SP['x0'] - 1, 0, SZ), (1, 0, 0), 10), cyl(SPK['d'] / 2 + 0.3, (SPK_X, 0, SZ), (1, 0, 0), 40),
         *[cyl(1.35, (x_back + 0.01, y, z), (-1, 0, 0), 13.0) for y, z in POSTS],
         *[cyl(INSERT_D / 2, (x, y, DT - 0.19), (0, 0, -1), 4.2) for x, y in FOOT['screws']])
parts['lamp_speaker_plate'] = sp
strap = cut(box(x_back, x_back + 3.0, -28.5, 28.5, SZ - 4.5, SZ + 4.5), *[cyl(M3_CLEAR / 2, (x_back - 1, y, z), (1, 0, 0), 6) for y, z in POSTS])
parts['lamp_speaker_strap'] = strap

# ================================================================= ANTENNAS
# antenna: hub that takes the servo horn, tapered blade, round tip. Same part both sides.
def antenna(s):
    y0 = y_boss + 0.5; HUB_T = 5.2; BL_T = 3.0
    ya, yb = sorted((s * y0, s * (y0 + HUB_T)))
    hub = cyl(7.0, (AXS, ya, AZ), (0, 1, 0), HUB_T)
    yc, yd = sorted((s * (y0 + HUB_T - BL_T), s * (y0 + HUB_T)))
    blade = prism([(AXS - 3.8, yc, AZ), (AXS + 3.8, yc, AZ), (AXS + 2.6, yc, AZ + ANT['len']), (AXS - 2.6, yc, AZ + ANT['len'])], (0, BL_T, 0))
    tip = cyl(5.5, (AXS, yc, AZ + ANT['len']), (0, 1, 0), BL_T)
    a = fuse(hub, blade, tip)
    ye, yf = sorted((s * (y0 - 0.1), s * (y0 + 3.2)))
    return cut(a, cyl(3.9, (AXS, ye, AZ), (0, 1, 0), yf - ye), box(AXS - 3.0, AXS + 3.0, ye, yf, AZ, AZ + 17.0),
               cyl(1.2, (AXS, ya - 1, AZ), (0, 1, 0), HUB_T + 2))
parts['lamp_antenna_left'] = antenna(1)
parts['lamp_antenna_right'] = antenna(-1)

parts['pi_zero_spacer'] = cyl(3.25, (0, 0, 0), (0, 0, 1), STANDOFF_H).cut(cyl(1.4, (0, 0, -1), (0, 0, 1), 10))

# ================================================================= reference components (not printed)
pcb = box(x_board - CAM['pcb'], x_board, -CAM['L'] / 2, CAM['L'] / 2, ZC - CAM['H'] / 2, ZC + CAM['H'] / 2)
lens = [cyl(CAM['lens_d'] / 2, (x_board - 0.1, s * CAM['base'] / 2, ZC), (1, 0, 0), CAM['lens_h']) for s in (1, -1)]
fpc = [box(x_board - 0.1, x_board + 2.5, s * 27 - 8.5, s * 27 + 8.5, ZC - 11.5, ZC - 6.0) for s in (1, -1)]
dummies['ref_camera_imx219_83'] = fuse(pcb, *lens, *fpc)
dummies['ref_led_strip'] = rev([(XF - 14.5, DRUM_RO + 0.05), (XF - 14.5, DRUM_RO + STRIP['t']), (XF - 4.5, DRUM_RO + STRIP['t']), (XF - 4.5, DRUM_RO + 0.05)])
zp = zt1 + STANDOFF_H
def pib(px0, px1, py0_, py1_, h0, h1): return box(PI_X_SD - px1, PI_X_SD - px0, PI_Y0 + 28 - py1_, PI_Y0 + 28 - py0_, zp + h0, zp + h1)
dummies['ref_raspberry_pi_5'] = fuse(pib(0, 85, 0, 56, 0, 1.6), pib(67.5, 87.5, 2.0, 15.5, 1.6, 17.6), pib(67.5, 87.5, 20.0, 33.5, 1.6, 17.6),
                                     pib(66.0, 87.5, 37.5, 53.5, 1.6, 15.1), pib(7.0, 58.0, 49.9, 55.0, 1.6, 10.1), pib(18, 60, 10, 46, 1.6, 12.0), pib(6.7, 15.7, -1.2, 6.2, 1.6, 4.8))
dummies['ref_speaker_40mm'] = fuse(cyl(SPK['d'] / 2, (SPK_X, 0, SZ), (1, 0, 0), SPK['rim']),
                                   cq.Solid.makeCone(19.0, 13.0, 9.0, V(SPK_X + SPK['rim'], 0, SZ), V(1, 0, 0)),
                                   cyl(13.0, (SPK_X + SPK['rim'] + 9.0, 0, SZ), (1, 0, 0), SPK['depth'] - SPK['rim'] - 9.0))
def servo_dummy(s):
    yt = s * y_tabtop
    def bx(x0, x1, y0, y1, z0, z1):
        y0, y1 = sorted((y0, y1)); return box(x0, x1, y0, y1, z0, z1)
    body = bx(AXC - SERVO['L'] / 2, AXC + SERVO['L'] / 2, yt - s * (SERVO['tab_t'] + SERVO['below_tab']), yt + s * SERVO['above_tab'], AZ - SERVO['W'] / 2, AZ + SERVO['W'] / 2)
    tabs = bx(AXC - SERVO['tab_len'] / 2, AXC + SERVO['tab_len'] / 2, yt - s * SERVO['tab_t'], yt, AZ - SERVO['W'] / 2, AZ + SERVO['W'] / 2)
    yb0 = min(yt + s * SERVO['above_tab'], yt + s * (SERVO['above_tab'] + SERVO['boss_h']))
    boss = cyl(SERVO['boss_d'] / 2, (AXS, yb0, AZ), (0, 1, 0), SERVO['boss_h'])
    ys0 = min(yt + s * (SERVO['above_tab'] + SERVO['boss_h']), yt + s * (SERVO['above_tab'] + SERVO['boss_h'] + SERVO['spline_h']))
    spl = cyl(2.4, (AXS, ys0, AZ), (0, 1, 0), SERVO['spline_h'])
    return fuse(body, tabs, boss, spl)
dummies['ref_servo_antenna_left'] = servo_dummy(1)
dummies['ref_servo_antenna_right'] = servo_dummy(-1)
dummies['ref_bearing_6804'] = cyl(BEARING['od'] / 2, (BEARING['x0'], 0, ROLL_AXIS_Z), (1, 0, 0), BEARING['w']).cut(cyl(BEARING['id'] / 2, (BEARING['x0'] - 1, 0, ROLL_AXIS_Z), (1, 0, 0), 20))
# approximate servo envelopes (STS3215, 45.2 x 24.7 x 35) -- positions inferred from the bracket geometry
dummies['ref_servo_roll'] = box(64.1, 95.8, -12.35, 12.35, 118.5, 163.4)
dummies['ref_servo_pitch'] = box(PITCH_AXIS[0] - 12.35, PITCH_AXIS[0] + 12.35, -16.0, 16.0, 57.0, 102.0)

def clean_stl(path):
    import trimesh
    m = trimesh.load(path); m.merge_vertices(); m.update_faces(m.nondegenerate_faces()); m.remove_unreferenced_vertices()
    if not m.is_watertight: trimesh.repair.fill_holes(m)
    trimesh.repair.fix_normals(m)
    assert m.is_watertight and m.volume > 0, path
    m.export(path)

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'out'
    os.makedirs(out + '/assembly', exist_ok=True); os.makedirs(out + '/ref', exist_ok=True)
    for n, s in parts.items():
        assert s.isValid(), n
        s.exportStl(f'{out}/assembly/{n}.stl', 0.02, 0.08); clean_stl(f'{out}/assembly/{n}.stl')
        bb = s.BoundingBox()
        print(f'{n:22s} vol {s.Volume()/1000:7.2f} cm3  x[{bb.xmin:.1f},{bb.xmax:.1f}] y[{bb.ymin:.1f},{bb.ymax:.1f}] z[{bb.zmin:.1f},{bb.zmax:.1f}]  solids={len(s.Solids())}')
    for n, s in dummies.items():
        s.exportStl(f'{out}/ref/{n}.stl', 0.05, 0.15)
    print('grille holes per side', ngr)

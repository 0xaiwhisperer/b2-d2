"""Lamp head v2 for Open Duck Mini v2 -- neck mechanism INSIDE the lamp.
All dimensions in mm, Open Duck assembly frame (+X forward, +Y left, +Z up)."""
import math

# ---------- Open Duck Mini interface (measured from the repo STLs) ----------
MOUNT_HOLES = [(65.0, 27.37), (65.0, -27.37), (95.0, 27.37), (95.0, -27.37)]
MOUNT_FACE_Z = 159.01
MOUNT_BLOCK = dict(x0=60.0, x1=100.0, y=19.37, z1=167.11)
ROLL_AXIS_Z = 129.07
YAW_AXIS_X = 20.0
PITCH_AXIS = (20.0, 91.11)
YAW_RING = dict(r=40.0, z0=107.0, z1=113.0)       # head_yaw_to_roll ring (stock head leaves a 100 mm hole for it)
BEARING = dict(id=20.0, od=32.0, w=7.0, x0=-27.0)  # 6804 bearing on the rear boss of head_yaw_to_roll (as in the stock head)
INSERT_D = 4.0
M3_CLEAR = 3.4

# ---------- Lamp envelope ----------
ZC = 168.0
XF = 126.0
XS = -38.0
XC = -84.0
X_TIP = -114.0                # tail tip
HOOD = 18.0                   # how far the top of the front rim runs forward of the face
CAP_DEPTH = XC - X_TIP
RF = 60.5
X_STRAIGHT = 58.0             # body is a straight cylinder ahead of this
TAIL_P = 3.5                  # teardrop exponent (higher = blunter tail)
T_FRONT = 1.2
T_FRONT_LED = 1.6
X_LED0, X_LED1 = 96.0, 100.0     # wall thickens between these
T_REAR = 1.2
T_CAP = 1.2
FIT = 0.15
SPIGOT_LEN = 8.0
SPIGOT_T = 1.6

def Ro(x):
    if x >= X_STRAIGHT: return RF
    t = min(1.0, (X_STRAIGHT - x) / (X_STRAIGHT - X_TIP))
    return RF * math.sqrt(max(0.0, 1.0 - t ** TAIL_P))
def Ri_front(x):
    if x >= X_LED1: t = T_FRONT_LED
    elif x <= X_LED0: t = T_FRONT
    else: t = T_FRONT + (T_FRONT_LED - T_FRONT) * (x - X_LED0) / (X_LED1 - X_LED0)
    return Ro(x) - t
def Ri_rear(x): return Ro(x) - T_REAR
def sp_o(x): return Ri_rear(x) - FIT
def sp_i(x): return sp_o(x) - SPIGOT_T

# ---------- Underside opening ----------
HOLE_R = 49.0                  # round opening about the yaw axis (stock: 49.9)
SLOT = dict(x1=102.0, y=42.0)  # slot ahead of the hole so the assembled mechanism can enter from below; closed by the belly cover
NOTCH = dict(x0=-32.0, x1=-20.0, y=20.5)   # room for the bearing block

# ---------- Deck ----------
DECK_Z0 = 167.5                # underside (0.4 above the mount's servo block)
DECK_T = 2.0
DECK_X1 = 102.0
RAIL_Y = 33.3                  # inner face of the tray rails
DECK_OPEN_Y = 27.0             # deck is open between +-this (tray rides on the 6 mm ledges either side)
TRAY_HALF = 33.0
TRAY_T = 2.4
RAIL_X1 = 58.0

# ---------- Components ----------
CAM = dict(L=85.0, H=24.0, pcb=1.6, base=60.0, lens_d=14.0, lens_h=15.0)   # Waveshare IMX219-83 stereo board
CAM_CLR = 0.2
STRIP = dict(w=10.0, t=1.8, len=311.0)      # COB strip wrapped on the baffle
RING = dict(od=120.0, id=102.0, pcb=1.6, led_h=1.6, n=45, pitch_r=55.5)
PI = dict(L=85.0, W=56.0, hole_dx=58.0, hole_dy=49.0, hole_off=3.5, zero_dy=23.0)
PI_Y0 = 0.0
PI_X_SD = 55.0
STANDOFF_H = 4.0
SPK = dict(d=40.0, depth=20.0, rim=2.0)
SPK_X = -64.5                # x of the speaker rim seat (speaker now fires rearwards out of the tail)
SPK_ZREL = -23.5              # speaker centre below the lamp axis
SPK_PLATE_Y = (-40.5, -37.0)
SPK_EARS = [(18.0, 16.0), (-18.0, 16.0)]      # (dx, dz) from speaker centre

# ---------- Face cartridge (u = distance behind front rim) ----------
U_FACE = 0.6
FACE_T = 1.8
FACE_R = 50.5
U_BOARD = 16.0               # front face of the camera PCB
LENS_HOLE = 16.5
U_CARRIER = 17.0
CARRIER_T = 2.0
DRUM_RO, DRUM_T = 49.5, 1.2
U_POST = U_BOARD + 1.6 + 0.4   # clamp plane (0.4 for a foam pad)
CLAMP_T = 2.4
CLAMP_POSTS = [(39.5, 17.0), (-39.5, 17.0), (39.5, -17.0), (-39.5, -17.0)]
BOSS_R = 44.0
BOSS_ANGLES = [45, 135, 225, 315]
LUG_R = 54.0
LUG_RIN = 51.3
LUG_ANGLES = [20, 160, 200, 340]
DIFF_T = 1.2
SKIRT_T = 1.0

SEAM_SCREW_X = XS - 4.0
SEAM_ANGLES = [60, 120, 250, 290]
CAP_SCREW_X = XC + 3.5
CAP_ANGLES = [90, 210, 330]
GRILLE = dict(zrel=-17.0, r=13.0, pitch=4.4, d=2.4)      # in the tail cap
COVER_SCREWS_X = [72.0, 96.0]
COVER_SCREW_Y = 39.6
BLOCK_SCREWS = [(-18.0, 21.0), (-18.0, -21.0)]
TRAY_LOCK = (-42.0, 0.0)

# ---------- Antennas (Feetech SCS0009, 23.2 x 12.1 x 25.25; tab and shaft positions assumed to match a standard 9 g servo) ----------
SERVO = dict(L=23.2, W=12.1, tab_len=32.3, tab_t=2.5, hole_sp=27.8, below_tab=15.9, above_tab=4.3, boss_h=4.0, boss_d=11.8, spline_h=3.2, shaft_off=5.5)
ANT = dict(xc=-4.0, zrel=36.0, y_seat=44.0, len=62.0)     # servo body centre x, shaft height above the lamp axis, y of the seat under the tabs, antenna length
